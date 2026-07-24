# COS — agent fleet orchestration

A multi-agent orchestration layer for the EazePay group, built on [Claude Managed Agents](https://platform.claude.com/docs/en/managed-agents/overview). The fleet is **declarative**: every agent is a YAML file in `agents/`, applied to your Anthropic account with one command, versioned immutably on every change. Anthropic supplies the hard parts of orchestration — the agent loop, per-session sandbox isolation, crash recovery/rescheduling, parallel session threads, context compaction — so this package stays thin: definitions plus three small clients.

## The fleet

Two coordinators sharing one environment, vault, and memory store.

**Portfolio ops** — internal monitoring:

| Agent (`agents/*.agent.yaml`) | Role                                                                                                              |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `chief-of-staff`              | **Coordinator.** Front door. Delegates to the roster below as parallel session threads; synthesises; owns memory. |
| `portfolio-analyst`           | Deep dive on one business or metric. Separates real movement from ingestion artefacts.                            |
| `incident-triager`            | Investigates a fired alert: REAL / ARTEFACT / NOISE verdict with evidence.                                        |

**Distribution** — the growth loop (source → create → distribute → measure → reallocate). See [`DISTRIBUTION.md`](./DISTRIBUTION.md):

| Agent (`agents/*.agent.yaml`) | Role                                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------------ |
| `growth-lead`                 | **Coordinator.** Runs the distribution loop; decides reallocation.                   |
| `merchant-prospector`         | SOURCE — finds & qualifies merchant/partner targets.                                 |
| `campaign-strategist`         | DISTRIBUTE (paid) — plans Meta demand, proposes reallocation.                        |
| `content-studio`              | CREATE — ad/landing/email copy + Canva creative.                                     |
| `lifecycle-operator`          | DISTRIBUTE (owned) — CRM (GHL) + email (Gmail) sequences.                            |
| `channel-analyst`             | MEASURE — ties channels to funded loans in the warehouse. True CAC / ROI. Read-only. |

Coordinator rosters use `{ref: <fleet-name>}` entries in YAML; `fleet:apply` resolves them to real agent IDs (two-pass: specialists first). Distribution agents declare `channels:` (MCP surfaces) wired from env — see [`DISTRIBUTION.md`](./DISTRIBUTION.md). Add an agent by adding a YAML file and re-running apply.

All agents are read-only on every external system. They share one memory store (cross-session learning: baselines, preferences, false-positive patterns) and one vault (the intelligence-API PAT as an egress-substituted credential — the sandbox never sees the real token).

## Commands

```bash
cp apps/cos/.env.example apps/cos/.env   # fill in ANTHROPIC_API_KEY (+ EAZE_INTEL_PAT)

pnpm --filter cos fleet:apply            # sync agents/ → Anthropic (idempotent)
pnpm --filter cos fleet:status           # fleet state vs live versions

pnpm --filter cos session "What needs my attention today?"
pnpm --filter cos session --agent portfolio-analyst "Deep dive on TradePay arrears"

pnpm --filter cos session --agent growth-lead "What are our best distribution bets right now?"

pnpm --filter cos fleet:apply:brief      # + scheduled weekday morning brief (opt-in)
pnpm --filter cos fleet:apply:growth     # + weekly distribution review (opt-in)
pnpm --filter cos alerts:listen          # event-driven: alert webhook → triage session
```

Name → ID state lands in `.fleet.json` (gitignored — account-specific). Definitions are the only source of truth: edit YAML, re-run `fleet:apply`, and the agent gets a new immutable version while running sessions keep the version they pinned. Roll back by pinning a previous version at session create.

## The three entry points

1. **Ad-hoc** (`session`) — creates a session, streams the answer, prints a Console trace URL where you can watch tool calls and spawned threads live.
2. **Scheduled** (`fleet:apply:brief`) — a deployment fires a coordinator session every weekday (`COS_BRIEF_CRON` / `COS_BRIEF_TIMEZONE`); runs entirely server-side.
3. **Event-driven** (`alerts:listen`) — an HTTP listener that turns warehouse alert webhooks into autonomous triage sessions. Signature convention mirrors the warehouse's own inbound webhooks (HMAC-SHA256 over `${timestamp}.${rawBody}`, `x-eazepay-signature` / `x-eazepay-timestamp`, ±300 s tolerance), secret in `COS_ALERT_WEBHOOK_SECRET`. Point the API's webhook-delivery worker (or the alert worker directly) at `POST /alerts`; deploy the listener anywhere with the repo, `pnpm`, and the two env vars — Railway alongside the API is the natural home.

## Notes

- **Where things run:** definitions and clients live here; the agents themselves execute on Anthropic's infrastructure (sandboxed per session), observable at `platform.claude.com` per-session trace pages.
- **Extending trust:** agents are read-only by design. To let the fleet act (post briefs to Slack, draft emails), add an MCP server to the relevant YAML plus an `mcp_toolset` tool entry, store the OAuth credential in the vault, and prefer `always_ask` permission policies on outward-facing tools until earned.
- **Blind-spot warning:** the fleet needs a READ-capable PAT for the analytics routes. The existing ingestion PATs are WRITE-scoped; if the analytics surface is cookie-session-only, a read-token surface in `apps/api` is the prerequisite for the fleet to see real data.
