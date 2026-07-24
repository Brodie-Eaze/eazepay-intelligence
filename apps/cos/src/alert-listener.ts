/**
 * Alert listener — the event-driven entry point of the fleet.
 *
 *   pnpm --filter cos alerts:listen        # listens on COS_ALERT_PORT (default 3020)
 *
 * Receives alert webhooks (e.g. from the warehouse's webhook-delivery worker,
 * pointed at POST /alerts) and creates an autonomous incident-triager session
 * per alert. The triager investigates on Anthropic's infrastructure and writes
 * its verdict to the session outputs — this process only dispatches.
 *
 * Verification mirrors the warehouse's inbound convention
 * (apps/api/src/shared/middleware/webhook-signature.middleware.ts):
 * HMAC-SHA256 over `${timestamp}.${rawBody}` with COS_ALERT_WEBHOOK_SECRET,
 * hex digest in x-eazepay-signature, unix seconds in x-eazepay-timestamp,
 * ±300s tolerance, constant-time compare.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import Anthropic from '@anthropic-ai/sdk';
import { consoleUrl, optionalEnv, requireEnv } from './config.js';
import { loadState } from './state.js';

const SIG_HEADER = 'x-eazepay-signature';
const TS_HEADER = 'x-eazepay-timestamp';
const TOLERANCE_SECONDS = 300;
const MAX_BODY_BYTES = 256 * 1024;
const DEDUPE_TTL_MS = 15 * 60 * 1000;

function verify(secret: string, req: IncomingMessage, rawBody: string): boolean {
  const sig = req.headers[SIG_HEADER];
  const ts = req.headers[TS_HEADER];
  const sigStr = Array.isArray(sig) ? sig[0] : sig;
  const tsStr = Array.isArray(ts) ? ts[0] : ts;
  if (!sigStr || !tsStr) return false;

  const tsNum = Number.parseInt(tsStr, 10);
  if (!Number.isFinite(tsNum)) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - tsNum) > TOLERANCE_SECONDS) return false;

  const expected = createHmac('sha256', secret).update(`${tsStr}.${rawBody}`).digest();
  const provided = Buffer.from(sigStr, 'hex');
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        resolve(null);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// Delivery retries are expected (at-least-once): dedupe on the alert's own id.
const seen = new Map<string, number>();
function alreadySeen(key: string): boolean {
  const now = Date.now();
  for (const [k, at] of seen) {
    if (now - at > DEDUPE_TTL_MS) seen.delete(k);
  }
  if (seen.has(key)) return true;
  seen.set(key, now);
  return false;
}

async function dispatchTriage(client: Anthropic, rawBody: string): Promise<string> {
  const state = loadState();
  const triager = state.agents['incident-triager'];
  if (!triager || !state.environment_id) {
    throw new Error('incident-triager is not applied — run: pnpm --filter cos fleet:apply');
  }

  const session = await client.beta.sessions.create({
    agent: triager.id,
    environment_id: state.environment_id,
    title: 'Alert triage',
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
    initial_events: [
      {
        type: 'user.message',
        content: [
          {
            type: 'text',
            text:
              'An alert fired in the EazePay Intelligence warehouse. Triage it: real ' +
              'incident, data artefact, or noise — with evidence. The raw alert payload:\n\n' +
              '```json\n' +
              rawBody +
              '\n```',
          },
        ],
      },
    ],
  });
  return session.id;
}

async function main(): Promise<void> {
  requireEnv('ANTHROPIC_API_KEY');
  const secret = requireEnv('COS_ALERT_WEBHOOK_SECRET');
  const port = Number.parseInt(optionalEnv('COS_ALERT_PORT') ?? '3020', 10);
  const client = new Anthropic();

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    void (async () => {
      if (req.method === 'GET' && req.url === '/healthz') {
        res.writeHead(200).end('ok');
        return;
      }
      if (req.method !== 'POST' || req.url !== '/alerts') {
        res.writeHead(404).end();
        return;
      }

      const rawBody = await readBody(req);
      if (rawBody === null) {
        res.writeHead(413).end();
        return;
      }
      if (!verify(secret, req, rawBody)) {
        res.writeHead(401).end();
        return;
      }

      let dedupeKey: string;
      try {
        const payload = JSON.parse(rawBody) as { id?: string; alertId?: string };
        dedupeKey = payload.id ?? payload.alertId ?? rawBody;
      } catch {
        res.writeHead(400).end('body must be JSON');
        return;
      }
      if (alreadySeen(dedupeKey)) {
        res.writeHead(200).end('duplicate');
        return;
      }

      const sessionId = await dispatchTriage(client, rawBody);
      console.log(`alert → triage session ${sessionId}`);
      console.log(`         ${consoleUrl(sessionId)}`);
      res.writeHead(202, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ session_id: sessionId }));
    })().catch((error: unknown) => {
      console.error(error);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });

  server.listen(port, () => {
    console.log(`COS alert listener on :${port}`);
    console.log(`POST /alerts  — HMAC-verified (x-eazepay-signature / x-eazepay-timestamp)`);
    console.log(`GET  /healthz`);
  });
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
