/**
 * Ad-hoc fleet session runner.
 *
 *   pnpm --filter cos session "Why did MedPay revenue dip this week?"
 *   pnpm --filter cos session --agent portfolio-analyst "Deep dive on TradePay arrears"
 *
 * Runs against the fleet state written by `fleet:apply` (see fleet.ts).
 * Defaults to the chief-of-staff coordinator, which may spawn roster
 * agents as parallel session threads — thread activity shows up in the
 * Console trace linked below.
 */
import Anthropic from '@anthropic-ai/sdk';
import { consoleUrl, optionalEnv, requireEnv } from './config.js';
import { loadState } from './state.js';

function parseArgs(): { agentName: string; prompt: string } {
  const args = process.argv.slice(2);
  let agentName = 'chief-of-staff';
  const agentFlag = args.indexOf('--agent');
  if (agentFlag !== -1) {
    const value = args[agentFlag + 1];
    if (!value) {
      console.error('--agent requires a fleet agent name (e.g. portfolio-analyst)');
      process.exit(1);
    }
    agentName = value;
    args.splice(agentFlag, 2);
  }
  return { agentName, prompt: args.join(' ').trim() };
}

async function main(): Promise<void> {
  const { agentName, prompt } = parseArgs();
  if (!prompt) {
    console.error('Usage: pnpm --filter cos session [--agent <name>] "<what you need>"');
    process.exit(1);
  }

  requireEnv('ANTHROPIC_API_KEY');
  const state = loadState();
  const agent = state.agents[agentName];
  if (!agent || !state.environment_id) {
    console.error(`Fleet agent "${agentName}" is not applied. Run: pnpm --filter cos fleet:apply`);
    process.exit(1);
  }

  const client = new Anthropic();

  const session = await client.beta.sessions.create({
    agent: agent.id,
    environment_id: state.environment_id,
    title: `[${agentName}] ${prompt}`.slice(0, 80),
    ...(state.vault_id ? { vault_ids: [state.vault_id] } : {}),
    ...(state.memory_store_id
      ? {
          resources: [
            {
              type: 'memory_store' as const,
              memory_store_id: state.memory_store_id,
              access: 'read_write' as const,
            },
          ],
        }
      : {}),
  });
  console.error(`Session: ${session.id} (${agentName})`);
  console.error(`Trace:   ${consoleUrl(session.id)}\n`);

  // Stream-first: open the stream before sending the kickoff so no events are missed.
  const stream = await client.beta.sessions.events.stream(session.id);
  await client.beta.sessions.events.send(session.id, {
    events: [{ type: 'user.message', content: [{ type: 'text', text: prompt }] }],
  });

  for await (const event of stream) {
    switch (event.type) {
      case 'agent.message':
        for (const block of event.content) {
          if (block.type === 'text') process.stdout.write(block.text);
        }
        process.stdout.write('\n');
        break;
      case 'agent.tool_use':
        console.error(`[tool: ${event.name}]`);
        break;
      case 'session.thread_created':
        console.error(`[thread spawned: ${event.agent_name}]`);
        break;
      case 'session.thread_status_terminated':
        console.error(`[thread finished: ${event.agent_name}]`);
        break;
      case 'session.error':
        console.error(`\n[session error] ${JSON.stringify(event)}`);
        break;
      case 'session.status_idle':
        // requires_action means the agent is waiting on a client-side event
        // (this fleet defines none, so treat it as unexpected and keep reading).
        if (event.stop_reason?.type === 'requires_action') {
          console.error('[waiting on client action — unexpected for this fleet]');
          continue;
        }
        console.error('\n[done]');
        return;
      case 'session.status_terminated':
        console.error('\n[session terminated]');
        return;
    }
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
