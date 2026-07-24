/**
 * Fleet CLI — declarative orchestration for the COS agent fleet.
 *
 *   pnpm --filter cos fleet:apply          # sync agents/*.agent.yaml → Anthropic
 *   pnpm --filter cos fleet:apply:brief    # …and create the scheduled morning brief
 *   pnpm --filter cos fleet:status         # show fleet state vs live
 *
 * Every YAML in agents/ is one agent. Apply is idempotent and two-pass:
 * specialists first, then coordinators, whose `multiagent.agents` roster may
 * use `{ref: <fleet-name>}` entries that resolve to real agent IDs at apply
 * time. Existing agents are updated in place (a new immutable version — the
 * definition changes, the ID doesn't, and running sessions keep the version
 * they pinned). Name → ID state lives in .fleet.json (see state.ts).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import type { AgentCreateParams } from '@anthropic-ai/sdk/resources/beta/agents/agents';
import type { BetaManagedAgentsMultiagentParams } from '@anthropic-ai/sdk/resources/beta/sessions/sessions';
import { parse } from 'yaml';
import { optionalEnv, requireEnv } from './config.js';
import { loadState, saveState, statePath, type FleetState } from './state.js';

const AGENTS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'agents');
const COORDINATOR = 'chief-of-staff';

/** YAML-side roster entry: fleet-local `{ref}` or API-native `{type: self}`. */
type RosterEntry = { ref: string } | { type: 'self' };

interface FleetAgentDefinition extends Omit<AgentCreateParams, 'multiagent'> {
  multiagent?: { type: 'coordinator'; agents: RosterEntry[] } | null;
}

interface LoadedDefinition {
  fleetName: string;
  definition: FleetAgentDefinition;
}

function loadDefinitions(): LoadedDefinition[] {
  const files = readdirSync(AGENTS_DIR)
    .filter((f) => f.endsWith('.agent.yaml'))
    .sort();
  return files.map((file) => ({
    fleetName: basename(file, '.agent.yaml'),
    definition: parse(readFileSync(join(AGENTS_DIR, file), 'utf8')) as FleetAgentDefinition,
  }));
}

function resolveRoster(
  fleetName: string,
  roster: RosterEntry[],
  state: FleetState,
): BetaManagedAgentsMultiagentParams['agents'] {
  return roster.map((entry) => {
    if ('type' in entry && entry.type === 'self') return entry;
    if ('ref' in entry) {
      const target = state.agents[entry.ref];
      if (!target) {
        throw new Error(
          `${fleetName}: roster ref "${entry.ref}" has no applied agent. ` +
            `Expected agents/${entry.ref}.agent.yaml to exist and apply first.`,
        );
      }
      return target.id;
    }
    throw new Error(`${fleetName}: roster entries must be {ref: <name>} or {type: self}.`);
  });
}

function toCreateParams(loaded: LoadedDefinition, state: FleetState): AgentCreateParams {
  const { multiagent, ...rest } = loaded.definition;
  if (!multiagent) return rest as AgentCreateParams;
  return {
    ...(rest as AgentCreateParams),
    multiagent: {
      type: 'coordinator',
      agents: resolveRoster(loaded.fleetName, multiagent.agents, state),
    },
  };
}

async function applyAgents(client: Anthropic, state: FleetState): Promise<void> {
  const definitions = loadDefinitions();
  if (definitions.length === 0) {
    throw new Error(`No *.agent.yaml files found in ${AGENTS_DIR}`);
  }
  // Two passes: specialists (no roster) first so coordinators can resolve refs.
  const ordered = [
    ...definitions.filter((d) => !d.definition.multiagent),
    ...definitions.filter((d) => d.definition.multiagent),
  ];

  for (const loaded of ordered) {
    const params = toCreateParams(loaded, state);
    const existing = state.agents[loaded.fleetName];
    if (existing) {
      const updated = await client.beta.agents.update(existing.id, params);
      state.agents[loaded.fleetName] = { id: existing.id, version: updated.version };
      console.log(`~ ${loaded.fleetName}: updated → version ${updated.version}`);
    } else {
      const created = await client.beta.agents.create(params);
      state.agents[loaded.fleetName] = { id: created.id, version: created.version };
      console.log(`+ ${loaded.fleetName}: created ${created.id} (version ${created.version})`);
    }
    saveState(state);
  }
}

async function ensureInfrastructure(client: Anthropic, state: FleetState): Promise<void> {
  if (!state.environment_id) {
    const environment = await client.beta.environments.create({
      name: 'cos-fleet-env',
      config: { type: 'cloud', networking: { type: 'unrestricted' } },
    });
    state.environment_id = environment.id;
    saveState(state);
    console.log(`+ environment: ${environment.id}`);
  }

  if (!state.vault_id) {
    const vault = await client.beta.vaults.create({ display_name: 'cos-fleet-credentials' });
    state.vault_id = vault.id;
    saveState(state);
    console.log(`+ vault: ${vault.id}`);
  }

  const pat = optionalEnv('EAZE_INTEL_PAT');
  const intelHost = optionalEnv('EAZE_INTEL_HOST') ?? 'eaze-intelligence.up.railway.app';
  if (pat) {
    try {
      await client.beta.vaults.credentials.create(state.vault_id, {
        display_name: 'Eaze Intelligence read-only PAT',
        auth: {
          type: 'environment_variable',
          secret_name: 'EAZE_INTEL_PAT',
          secret_value: pat,
          networking: { type: 'limited', allowed_hosts: [intelHost] },
        },
      });
      console.log(`+ credential: EAZE_INTEL_PAT (egress limited to ${intelHost})`);
    } catch (error) {
      if (error instanceof Anthropic.APIError && error.status === 409) {
        console.log('= credential: EAZE_INTEL_PAT already in vault');
      } else {
        throw error;
      }
    }
  } else {
    console.log('! EAZE_INTEL_PAT not set — fleet runs, but is blind to the warehouse.');
  }

  if (!state.memory_store_id) {
    const store = await client.beta.memoryStores.create({
      name: 'COS fleet memory',
      description:
        'Shared memory for the COS fleet: portfolio context, operator preferences, ' +
        'open threads, alert false-positive patterns, lessons learned. Check before ' +
        'starting any task; update after every run.',
    });
    state.memory_store_id = store.id;
    saveState(state);
    console.log(`+ memory store: ${store.id}`);
  }
}

async function ensureBrief(client: Anthropic, state: FleetState): Promise<void> {
  if (state.deployments['morning-brief']) {
    console.log(`= deployment morning-brief: ${state.deployments['morning-brief']}`);
    return;
  }
  const coordinator = state.agents[COORDINATOR];
  if (!coordinator || !state.environment_id || !state.vault_id || !state.memory_store_id) {
    throw new Error('Fleet must be applied before creating the morning brief.');
  }
  const cron = optionalEnv('COS_BRIEF_CRON') ?? '0 7 * * 1-5';
  const timezone = optionalEnv('COS_BRIEF_TIMEZONE') ?? 'Australia/Sydney';
  const deployment = await client.beta.deployments.create({
    name: 'COS morning brief',
    agent: coordinator.id,
    environment_id: state.environment_id,
    vault_ids: [state.vault_id],
    resources: [
      {
        type: 'memory_store',
        memory_store_id: state.memory_store_id,
        access: 'read_write',
        instructions: 'Check before starting; update open threads and lessons after the brief.',
      },
    ],
    initial_events: [
      {
        type: 'user.message',
        content: [
          {
            type: 'text',
            text:
              'Produce the morning brief: overnight webhook/ingestion health, revenue ' +
              'movement across the 7 businesses, alerts fired, and anything needing a ' +
              'decision. Delegate per-business deep dives to the Portfolio Analyst where ' +
              'movement warrants it. Write the brief to /mnt/session/outputs/brief.md.',
          },
        ],
      },
    ],
    schedule: { type: 'cron', expression: cron, timezone },
  });
  state.deployments['morning-brief'] = deployment.id;
  saveState(state);
  console.log(`+ deployment morning-brief: ${deployment.id} (${cron} ${timezone})`);
}

async function apply(client: Anthropic, withBrief: boolean): Promise<void> {
  const state = loadState();
  await ensureInfrastructure(client, state);
  await applyAgents(client, state);
  if (withBrief) await ensureBrief(client, state);
  console.log(`\nFleet state: ${statePath()}`);
}

async function status(client: Anthropic): Promise<void> {
  const state = loadState();
  console.log(`environment:  ${state.environment_id ?? '(not applied)'}`);
  console.log(`vault:        ${state.vault_id ?? '(not applied)'}`);
  console.log(`memory store: ${state.memory_store_id ?? '(not applied)'}`);
  for (const [name, id] of Object.entries(state.deployments)) {
    console.log(`deployment ${name}: ${id}`);
  }
  console.log('');
  for (const [name, ref] of Object.entries(state.agents)) {
    const live = await client.beta.agents.retrieve(ref.id);
    const drift = live.version === ref.version ? '' : `  (state has ${ref.version} — drift)`;
    console.log(`${name}: ${ref.id}  live version ${live.version}${drift}`);
  }
  if (Object.keys(state.agents).length === 0) {
    console.log('No agents applied yet — run: pnpm --filter cos fleet:apply');
  }
}

async function main(): Promise<void> {
  requireEnv('ANTHROPIC_API_KEY');
  const client = new Anthropic();
  const command = process.argv[2] ?? 'apply';
  const withBrief = process.argv.includes('--with-brief');

  if (command === 'apply') {
    await apply(client, withBrief);
  } else if (command === 'status') {
    await status(client);
  } else {
    console.error(`Unknown command: ${command} (expected "apply" or "status")`);
    process.exit(1);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
