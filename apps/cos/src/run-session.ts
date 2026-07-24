/**
 * Ad-hoc Chief-of-Staff session runner.
 *
 *   pnpm --filter cos session "Why did MedPay revenue dip this week?"
 *
 * Creates a session against the stored agent, streams the agent's output to
 * stdout, and exits when the turn completes. Requires COS_AGENT_ID and
 * COS_ENVIRONMENT_ID (from `pnpm --filter cos setup`); the vault and memory
 * store are attached when their IDs are present.
 */
import Anthropic from '@anthropic-ai/sdk';
import { consoleUrl, optionalEnv, requireEnv } from './config.js';

async function main(): Promise<void> {
  const prompt = process.argv.slice(2).join(' ').trim();
  if (!prompt) {
    console.error('Usage: pnpm --filter cos session "<what you need>"');
    process.exit(1);
  }

  requireEnv('ANTHROPIC_API_KEY');
  const agentId = requireEnv('COS_AGENT_ID');
  const environmentId = requireEnv('COS_ENVIRONMENT_ID');
  const vaultId = optionalEnv('COS_VAULT_ID');
  const memoryStoreId = optionalEnv('COS_MEMORY_STORE_ID');

  const client = new Anthropic();

  const session = await client.beta.sessions.create({
    agent: agentId,
    environment_id: environmentId,
    title: prompt.slice(0, 80),
    ...(vaultId ? { vault_ids: [vaultId] } : {}),
    ...(memoryStoreId
      ? {
          resources: [
            {
              type: 'memory_store' as const,
              memory_store_id: memoryStoreId,
              access: 'read_write' as const,
            },
          ],
        }
      : {}),
  });
  console.error(`Session: ${session.id}`);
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
      case 'session.error':
        console.error(`\n[session error] ${JSON.stringify(event)}`);
        break;
      case 'session.status_idle':
        // requires_action means the agent is waiting on a client-side event
        // (this agent defines none, so treat it as unexpected and keep reading).
        if (event.stop_reason?.type === 'requires_action') {
          console.error('[waiting on client action — unexpected for this agent]');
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
