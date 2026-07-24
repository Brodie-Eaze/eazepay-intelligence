/**
 * Fleet state — the name → ID mapping between the version-controlled agent
 * definitions in agents/ and the persistent resources they create in your
 * Anthropic account. Lives in apps/cos/.fleet.json (gitignored: the IDs are
 * account-specific, the definitions are not).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface FleetAgentState {
  id: string;
  version: number;
}

export interface FleetState {
  environment_id?: string;
  vault_id?: string;
  memory_store_id?: string;
  agents: Record<string, FleetAgentState>;
  deployments: Record<string, string>;
}

const STATE_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', '.fleet.json');

export function loadState(): FleetState {
  if (!existsSync(STATE_PATH)) {
    return { agents: {}, deployments: {} };
  }
  const parsed = JSON.parse(readFileSync(STATE_PATH, 'utf8')) as Partial<FleetState>;
  return {
    ...parsed,
    agents: parsed.agents ?? {},
    deployments: parsed.deployments ?? {},
  };
}

export function saveState(state: FleetState): void {
  writeFileSync(STATE_PATH, `${JSON.stringify(state, null, 2)}\n`);
}

export function statePath(): string {
  return STATE_PATH;
}
