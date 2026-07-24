/**
 * One-time provisioning for the Chief-of-Staff Managed Agent.
 *
 * Creates (or updates in place) the persistent resources — agent, environment,
 * vault, memory store, and optionally the scheduled morning brief — then prints
 * the IDs to store in apps/cos/.env. Re-running is safe: any COS_* ID already
 * present in the environment is reused instead of recreated, and the agent
 * definition in cos.agent.yaml is re-applied as a new agent version.
 *
 *   pnpm --filter cos setup               # agent + environment + vault + memory
 *   pnpm --filter cos setup:brief         # additionally create the 7am weekday brief
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import type { AgentCreateParams } from '@anthropic-ai/sdk/resources/beta/agents/agents';
import { parse } from 'yaml';
import { optionalEnv, requireEnv } from './config.js';

const here = dirname(fileURLToPath(import.meta.url));

async function main(): Promise<void> {
  requireEnv('ANTHROPIC_API_KEY');
  const client = new Anthropic();
  const withBrief = process.argv.includes('--with-brief');
  const output: Record<string, string> = {};

  // ── Agent — created once, then updated in place (new immutable version) ──
  const definition = parse(
    readFileSync(join(here, '..', 'cos.agent.yaml'), 'utf8'),
  ) as AgentCreateParams;

  let agentId = optionalEnv('COS_AGENT_ID');
  if (agentId) {
    const updated = await client.beta.agents.update(agentId, definition);
    console.log(`Agent updated: ${agentId} (version ${updated.version})`);
  } else {
    const agent = await client.beta.agents.create(definition);
    agentId = agent.id;
    output['COS_AGENT_ID'] = agentId;
    console.log(`Agent created: ${agentId} (version ${agent.version})`);
  }

  // ── Environment — reusable sandbox template ──
  let environmentId = optionalEnv('COS_ENVIRONMENT_ID');
  if (!environmentId) {
    const environment = await client.beta.environments.create({
      name: 'cos-env',
      config: { type: 'cloud', networking: { type: 'unrestricted' } },
    });
    environmentId = environment.id;
    output['COS_ENVIRONMENT_ID'] = environmentId;
    console.log(`Environment created: ${environmentId}`);
  }

  // ── Vault — holds the read-only intelligence-API PAT, substituted at egress ──
  let vaultId = optionalEnv('COS_VAULT_ID');
  if (!vaultId) {
    const vault = await client.beta.vaults.create({ display_name: 'cos-credentials' });
    vaultId = vault.id;
    output['COS_VAULT_ID'] = vaultId;
    console.log(`Vault created: ${vaultId}`);
  }

  const pat = optionalEnv('EAZE_INTEL_PAT');
  const intelHost = optionalEnv('EAZE_INTEL_HOST') ?? 'eaze-intelligence.up.railway.app';
  if (pat) {
    try {
      await client.beta.vaults.credentials.create(vaultId, {
        display_name: 'Eaze Intelligence read-only PAT',
        auth: {
          type: 'environment_variable',
          secret_name: 'EAZE_INTEL_PAT',
          secret_value: pat,
          networking: { type: 'limited', allowed_hosts: [intelHost] },
        },
      });
      console.log(`Credential stored: EAZE_INTEL_PAT (egress limited to ${intelHost})`);
    } catch (error) {
      if (error instanceof Anthropic.APIError && error.status === 409) {
        console.log('Credential EAZE_INTEL_PAT already exists in vault — skipped.');
        console.log('To rotate it, update the credential in the Console or archive and re-run.');
      } else {
        throw error;
      }
    }
  } else {
    console.log('EAZE_INTEL_PAT not set — skipping API credential. The agent will');
    console.log('still run, but cannot query the intelligence API until you re-run');
    console.log('setup with a READ-scoped PAT (epi_pk_…) in EAZE_INTEL_PAT.');
  }

  // ── Memory store — persistent cross-session context ──
  let memoryStoreId = optionalEnv('COS_MEMORY_STORE_ID');
  if (!memoryStoreId) {
    const store = await client.beta.memoryStores.create({
      name: 'COS memory',
      description:
        'Portfolio context, operator preferences, open threads, and lessons learned. ' +
        'Check before starting any task; update after every run.',
    });
    memoryStoreId = store.id;
    output['COS_MEMORY_STORE_ID'] = memoryStoreId;
    console.log(`Memory store created: ${memoryStoreId}`);
  }

  // ── Scheduled morning brief (opt-in — this spends tokens every weekday) ──
  if (withBrief && !optionalEnv('COS_DEPLOYMENT_ID')) {
    const cron = optionalEnv('COS_BRIEF_CRON') ?? '0 7 * * 1-5';
    const timezone = optionalEnv('COS_BRIEF_TIMEZONE') ?? 'Australia/Sydney';
    const deployment = await client.beta.deployments.create({
      name: 'COS morning brief',
      agent: agentId,
      environment_id: environmentId,
      vault_ids: [vaultId],
      resources: [
        {
          type: 'memory_store',
          memory_store_id: memoryStoreId,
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
                'decision. Write it to /mnt/session/outputs/brief.md.',
            },
          ],
        },
      ],
      schedule: { type: 'cron', expression: cron, timezone },
    });
    output['COS_DEPLOYMENT_ID'] = deployment.id;
    console.log(`Deployment created: ${deployment.id} (${cron} ${timezone})`);
  } else if (withBrief) {
    console.log('COS_DEPLOYMENT_ID already set — skipping deployment creation.');
  }

  if (Object.keys(output).length > 0) {
    console.log('\nAdd these to apps/cos/.env (they are reused on the next run):\n');
    for (const [key, value] of Object.entries(output)) {
      console.log(`${key}=${value}`);
    }
  } else {
    console.log('\nNothing new created — all COS_* IDs were already set.');
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
