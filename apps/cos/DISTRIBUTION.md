# Distribution fleet

A distribution-focused agent orchestration for the EazePay group, built on the
same Managed Agents fleet pattern as the rest of `apps/cos`. Distribution is the
moat — and for a BNPL group the moat is specifically **the closed loop**, not
any single channel:

```
        ┌─────────────────────────────────────────────────────────────┐
        │                     growth-lead (coordinator)                 │
        └───────┬───────────┬───────────┬────────────┬─────────────────┘
                │           │           │            │
   SOURCE ──────┤  CREATE ──┤  DISTRIBUTE (paid) ─┤  DISTRIBUTE (owned) ─┐
                │           │           │            │                   │
        merchant-prospector content-studio campaign-strategist  lifecycle-operator
                │           │           │            │                   │
                └───────────┴─────┬─────┴────────────┴───────────────────┘
                                  │
                          MEASURE │  channel-analyst
                                  ▼
              Eaze Intelligence warehouse — which channel drove FUNDED LOANS
                                  │
                                  └──────────► REALLOCATE (growth-lead decides)
```

Anyone can run ads. The advantage is knowing, per channel and per business,
what produced **funded loans and revenue** — and moving spend toward it. The
`channel-analyst` closes that loop against this repo's own attribution plane;
that join is the defensible part.

## The agents

| Agent (`agents/*.agent.yaml`) | Step in the loop   | What it does                                                                                   |
| ----------------------------- | ------------------ | ---------------------------------------------------------------------------------------------- |
| `growth-lead`                 | orchestrates       | Coordinator. Runs the loop, delegates to the roster as parallel threads, decides reallocation. |
| `merchant-prospector`         | SOURCE             | Finds & qualifies merchant/partner targets (for BNPL the merchant _is_ the channel).           |
| `campaign-strategist`         | DISTRIBUTE (paid)  | Plans Meta demand, reads performance, proposes reallocation.                                   |
| `content-studio`              | CREATE             | Ad/landing/email copy + Canva creative, on brief and compliant.                                |
| `lifecycle-operator`          | DISTRIBUTE (owned) | CRM (GHL) + email (Gmail) sequences for merchant activation & consumer retention.              |
| `channel-analyst`             | MEASURE            | Ties channel activity to funded loans in the warehouse. True CAC / channel ROI. Read-only.     |

`growth-lead` is a second coordinator alongside `chief-of-staff`; both share the
one environment, vault, and memory store. Portfolio ops namespace memory under
`/portfolio`, distribution under `/growth`.

## Draft-and-gate (read this before wiring a send/spend channel)

Every agent **plans, drafts, and recommends. None spends, sends, publishes, or
launches on its own.** This is enforced two ways:

1. **Prompt** — each agent is told drafting is its deliverable and outward
   actions are gated.
2. **Tool policy** — every wired channel is injected as an `mcp_toolset` with
   `permission_policy: always_ask`, so any outward tool call pauses the session
   for a human confirmation that an autonomous run will never auto-grant.

This is the safe posture and the correct product posture: quality distribution
beats spray-and-pray, and BNPL is **regulated credit**. Compliance surface the
agents are told to flag rather than cross — AU: ASIC/AFSL marketing rules, Spam
Act 2003, Privacy Act APPs; US: CAN-SPAM/TCPA, truth-in-lending framing. Nothing
here sends cold mail or launches spend by itself; promoting a draft to a live
action is always a human step.

## Run it

```bash
pnpm --filter cos fleet:apply                       # applies the whole fleet (COS + distribution)
pnpm --filter cos session --agent growth-lead "What are our best distribution bets right now?"
pnpm --filter cos session --agent channel-analyst "True CAC by channel for TradePay, last 30 days"
pnpm --filter cos fleet:apply:growth                # weekly autonomous distribution review (Mon 8am)
```

The weekly review runs the whole loop server-side and writes
`growth-review.md` to its session outputs — draft only, decisions surfaced for you.

## Wiring a channel

Channels start unwired; the fleet applies fine without them (agents still
research, plan, and draft using web + files). To light one up:

1. **URL** — set `COS_MCP_<NAME>_URL` in `apps/cos/.env` (e.g.
   `COS_MCP_META_ADS_URL`). `fleet:apply` then injects the MCP server + a gated
   toolset into every agent that declares that channel.
2. **Credential** — add the channel's OAuth credential to the fleet vault
   (`.fleet.json` → `vault_id`), keyed by the same URL. Hosted MCP servers use
   OAuth bearer tokens, _not_ the service's raw API key — see
   `client.beta.vaults.credentials.create(...)` with `auth.type: "mcp_oauth"`.
   The sandbox never sees the token; Anthropic injects it at egress.
3. **Reachability** — the environment is `unrestricted` egress by default, so
   the wired MCP host is reachable. If you switch to `limited`, allow the host.
4. **Gate** — the toolset defaults to `always_ask`. For a **read-only** channel
   (e.g. Meta _insights_ for the analyst) you can relax it to `always_allow` so
   autonomous reads don't block; keep `always_ask` on anything that spends,
   sends, or publishes.

Channel name → env var mapping is uppercase-snake: `meta-ads` →
`COS_MCP_META_ADS_URL`, `ghl` → `COS_MCP_GHL_URL`.

> **Note on MCP servers:** the servers connected to your local Claude session
> are not automatically reachable from Managed Agents sessions running on
> Anthropic's infrastructure. A wired channel needs a **hosted, URL-addressable**
> MCP endpoint plus its vault credential. Add channels you have a hosted server
> for; the rest stay in draft-via-research mode until you do.

## The prerequisite that gates real value

The `channel-analyst` — the moat piece — needs **read** access to the warehouse's
analytics/attribution routes. The existing PATs are `WRITE`-scoped for ingestion.
Until `apps/api` exposes a read-scoped token surface for the analytics routes,
the analyst can plan the attribution but can't pull the numbers. That API change
is the highest-leverage next step to make this loop real.
