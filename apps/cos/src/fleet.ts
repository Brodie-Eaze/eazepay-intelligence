/**
 * Fleet CLI — declarative orchestration for the COS + distribution fleet.
 *
 *   pnpm --filter cos fleet:apply            # sync agents/*.agent.yaml → Anthropic
 *   pnpm --filter cos fleet:apply:brief      # …and create the scheduled morning brief
 *   pnpm --filter cos fleet:apply:growth     # …and create the weekly growth review
 *   pnpm --filter cos fleet:status           # show fleet state vs live
 *
 * Every YAML in agents/ is one agent. Apply is idempotent and two-pass:
 * specialists first, then coordinators, whose `multiagent.agents` roster may
 * use `{ref: <fleet-name>}` entries that resolve to real agent IDs at apply
 * time. Existing agents are updated in place (a new immutable version — the
 * definition changes, the ID doesn't, and running sessions keep the version
 * they pinned). Name → ID state lives in .fleet.json (see state.ts).
 *
 * Fleet-local YAML extensions (resolved here, not sent raw to the API):
 *   multiagent.agents[].ref  — a fleet agent name → its applied agent ID
 *   channels: [name, ...]    — an MCP distribution channel. Each name resolves
 *                              to COS_MCP_<NAME>_URL from the environment; when
 *                              set, an `mcp_servers` entry + a gated
 *                              `mcp_toolset` tool are injected. Channels with no
 *                              URL configured are skipped, so the fleet applies
 *                              cleanly before any channel is wired.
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
const BRIEF_COORDINATOR = 'chief-of-staff';
const GROWTH_COORDINATOR = 'growth-lead';

/** YAML-side roster entry: fleet-local `{ref}` or API-native `{type: self}`. */
type RosterEntry = { ref: string } | { type: 'self' };

interface FleetAgentDefinition extends Omit<AgentCreateParams, 'multiagent'> {
  channels?: string[];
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

const channelEnvVar = (channel: string): string =>
  `COS_MCP_${channel.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_URL`;

/**
 * Resolve fleet-local `channels` to MCP server declarations + gated tools.
 * A channel with no configured URL is skipped (logged), so the fleet applies
 * before any channel is wired. Injected tools default to `always_ask` — no
 * outward action (spend, send, publish) runs without a human confirmation.
 */
function resolveChannels(
  fleetName: string,
  channels: string[],
): { servers: unknown[]; tools: unknown[] } {
  const servers: unknown[] = [];
  const tools: unknown[] = [];
  for (const channel of channels) {
    const envVar = channelEnvVar(channel);
    const url = optionalEnv(envVar);
    if (!url) {
      console.log(`    · ${fleetName}: channel "${channel}" declared, ${envVar} not set — skipped`);
      continue;
    }
    servers.push({ type: 'url', name: channel, url });
    tools.push({
      type: 'mcp_toolset',
      mcp_server_name: channel,
      default_config: { permission_policy: { type: 'always_ask' } },
    });
    console.log(`    · ${fleetName}: channel "${channel}" wired (gated) → ${url}`);
  }
  return { servers, tools };
}

function toCreateParams(loaded: LoadedDefinition, state: FleetState): AgentCreateParams {
  const { multiagent, channels, ...rest } = loaded.definition;
  const base = rest as AgentCreateParams;
  const { servers, tools } = resolveChannels(loaded.fleetName, channels ?? []);

  const merged = {
    ...base,
    ...(servers.length
      ? { mcp_servers: [...((base.mcp_servers as unknown[]) ?? []), ...servers] }
      : {}),
    ...(tools.length ? { tools: [...((base.tools as unknown[]) ?? []), ...tools] } : {}),
    ...(multiagent
      ? {
          multiagent: {
            type: 'coordinator' as const,
            agents: resolveRoster(loaded.fleetName, multiagent.agents, state),
          },
        }
      : {}),
  } as AgentCreateParams;

  return merged;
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
        'Shared memory for the fleet. Portfolio ops namespace under /portfolio, ' +
        'distribution under /growth: ICPs, per-channel CAC-to-funded ratios, ' +
        'experiments, brand voice, activation rates. Check before starting; ' +
        'update after every run.',
    });
    state.memory_store_id = store.id;
    saveState(state);
    console.log(`+ memory store: ${store.id}`);
  }
}

interface DeploymentSpec {
  key: string;
  name: string;
  coordinator: string;
  cronEnv: string;
  cronDefault: string;
  tzEnv: string;
  kickoff: string;
  memoryInstructions: string;
}

async function ensureDeployment(
  client: Anthropic,
  state: FleetState,
  spec: DeploymentSpec,
): Promise<void> {
  if (state.deployments[spec.key]) {
    console.log(`= deployment ${spec.key}: ${state.deployments[spec.key]}`);
    return;
  }
  const coordinator = state.agents[spec.coordinator];
  if (!coordinator || !state.environment_id || !state.vault_id || !state.memory_store_id) {
    throw new Error(`Fleet must be applied before creating deployment "${spec.key}".`);
  }
  const cron = optionalEnv(spec.cronEnv) ?? spec.cronDefault;
  const timezone =
    optionalEnv(spec.tzEnv) ?? optionalEnv('COS_BRIEF_TIMEZONE') ?? 'Australia/Sydney';
  const deployment = await client.beta.deployments.create({
    name: spec.name,
    agent: coordinator.id,
    environment_id: state.environment_id,
    vault_ids: [state.vault_id],
    resources: [
      {
        type: 'memory_store',
        memory_store_id: state.memory_store_id,
        access: 'read_write',
        instructions: spec.memoryInstructions,
      },
    ],
    initial_events: [{ type: 'user.message', content: [{ type: 'text', text: spec.kickoff }] }],
    schedule: { type: 'cron', expression: cron, timezone },
  });
  state.deployments[spec.key] = deployment.id;
  saveState(state);
  console.log(`+ deployment ${spec.key}: ${deployment.id} (${cron} ${timezone})`);
}

const MORNING_BRIEF: DeploymentSpec = {
  key: 'morning-brief',
  name: 'COS morning brief',
  coordinator: BRIEF_COORDINATOR,
  cronEnv: 'COS_BRIEF_CRON',
  cronDefault: '0 7 * * 1-5',
  tzEnv: 'COS_BRIEF_TIMEZONE',
  memoryInstructions: 'Check before starting; update open threads and lessons after the brief.',
  kickoff:
    'Produce the morning brief: overnight webhook/ingestion health, revenue movement ' +
    'across the 7 businesses, alerts fired, and anything needing a decision. Delegate ' +
    'per-business deep dives to the Portfolio Analyst where movement warrants it. Write ' +
    'the brief to /mnt/session/outputs/brief.md.',
};

const GROWTH_REVIEW: DeploymentSpec = {
  key: 'growth-review',
  name: 'COS weekly growth review',
  coordinator: GROWTH_COORDINATOR,
  cronEnv: 'COS_GROWTH_CRON',
  cronDefault: '0 8 * * 1',
  tzEnv: 'COS_GROWTH_TIMEZONE',
  memoryInstructions:
    'Check /growth before starting; update per-channel CAC-to-funded ratios and ' +
    'experiment outcomes after the review.',
  kickoff:
    'Run the weekly distribution review. Close the loop: have the Channel Analyst pull ' +
    'true CAC and channel ROI against funded loans from the warehouse; have the Campaign ' +
    'Strategist and Lifecycle Operator report what ran and what it produced. Synthesise ' +
    'the one to three reallocation decisions the evidence justifies, with the numbers ' +
    'behind each. Write the review to /mnt/session/outputs/growth-review.md. Draft only — ' +
    'do not launch, send, or spend.',
};

async function apply(client: Anthropic, flags: { brief: boolean; growth: boolean }): Promise<void> {
  const state = loadState();
  await ensureInfrastructure(client, state);
  await applyAgents(client, state);
  if (flags.brief) await ensureDeployment(client, state, MORNING_BRIEF);
  if (flags.growth) await ensureDeployment(client, state, GROWTH_REVIEW);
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

  if (command === 'apply') {
    await apply(client, {
      brief: process.argv.includes('--with-brief'),
      growth: process.argv.includes('--with-growth-review'),
    });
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
