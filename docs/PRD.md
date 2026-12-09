# Product Requirements Document — EazePay Intelligence

## 1. Document control

| Field            | Value                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------- |
| **Title**        | EazePay Intelligence — Product Requirements Document                                       |
| **Version**      | 1.0                                                                                        |
| **Status**       | Living document                                                                           |
| **Owner**        | Brodie · `brodie@amalafinance.com.au`                                                      |
| **Last updated** | 2026-06-02                                                                                |
| **Production**   | <https://eaze-intelligence.up.railway.app>                                                |
| **Repository**   | `EazePay Intelligence` (proprietary, `UNLICENSED`)                                         |

> This is the **canonical PRD** for EazePay Intelligence. It supersedes the
> product framing scattered across `README.md`, `docs/PLATFORM_V2.md`,
> `docs/architecture/data-warehouse-overview.md`, and the governance docs.
> Those remain the authoritative deep references for their respective domains
> (roadmap, system mental model, controls); this document is the single place
> that answers *what the product is, who it's for, what it must do, and how we
> know it works*. Where this PRD and a deep doc disagree, the deep doc wins on
> implementation detail and this PRD wins on product intent — and the conflict
> is a bug to reconcile.

---

## Table of contents

1. [Document control](#1-document-control)
2. [Executive summary](#2-executive-summary)
3. [Problem statement](#3-problem-statement)
4. [Goals & non-goals](#4-goals--non-goals)
5. [Target users / personas](#5-target-users--personas)
6. [Scope — the portfolio](#6-scope--the-portfolio)
7. [System overview](#7-system-overview)
8. [Functional requirements](#8-functional-requirements)
9. [Non-functional requirements](#9-non-functional-requirements)
10. [Data & privacy](#10-data--privacy)
11. [Architecture summary](#11-architecture-summary)
12. [Release status & roadmap](#12-release-status--roadmap)
13. [Known risks & open items](#13-known-risks--open-items)
14. [Success metrics](#14-success-metrics)
15. [Appendix](#15-appendix)

---

## 2. Executive summary

**EazePay Intelligence** is a multi-tenant data warehouse, intelligence layer,
reconciliation engine, and operator command center that sits on top of EazePay's
consumer-financing (BNPL) flow across a seven-business portfolio. It ingests
every signal that touches a financed application — application lifecycle events,
per-application credit enrichment, lender loan-performance data, and payment-
processing fees — normalises and attributes that data across three revenue-share
streams, and surfaces it to operators and (read-only, scoped) investors through
a Next.js operator console.

It is, by deliberate product definition, a **read-only analytics and
observability plane**. It originates no loans, renders no underwriting
decisions, and moves no money. Third-party lenders carry the credit book on
their own balance sheets; EazePay Intelligence mirrors the outcomes read-only so
the operator audience can answer revenue, risk, reconciliation, and compliance
questions across the whole portfolio from one audited, encrypted, tenant-isolated
surface.

---

## 3. Problem statement

### Before

A portfolio operator running BNPL across MedPay, TradePay, and CoachPay — plus
the Aurean Holdings businesses and the MiCamp / HighSale payments-infrastructure
businesses — has the data they need to run the business, but it is scattered:

- **Revenue** is split across MiCamp processing reports, HighSale enrichment
  billing, and per-lender commission statements, each in a different portal or
  spreadsheet, each in its own format and cadence.
- **Applications** live in the EazePay App orchestration layer; **credit
  profiles** live in HighSale; **funded-loan performance** lives in each
  lender's reporting portal.
- **Reconciliation** — does the revenue we recognised match what actually
  settled? — is a manual, multi-day spreadsheet exercise run after the fact.
- There is **no single view** of revenue per stream, revenue per business,
  funnel health, delinquency/arrears, or webhook/integration health.
- Answering an investor or auditor question ("how is the book performing per
  vertical?", "who touched this customer's PII?") means DM-ing whoever owns the
  relevant portal and stitching exports together by hand.

### After

One platform. Every inbound signal is HMAC-signed, deduped, persisted to an
append-only event store, normalised into typed tables, re-modelled by dbt, and
attributed to the correct revenue stream and business. Operators get a real-time,
multi-tenant, audit-grade console where:

- Revenue is one ledger, attributed across three streams and seven businesses.
- Application funnel, credit profile, and loan performance join on a single
  application id.
- Reconciliation is a live surface (rollup vs append-only ledger; settlement vs
  recognised revenue), not a month-end spreadsheet.
- Every PII access and every mutation writes an immutable audit row, so "who
  touched this data" and "where did this number come from" are queryable, not
  tribal knowledge.

The target is to collapse reconciliation from **days to minutes** and the answer
to a portfolio question from **a chain of DMs to a single page**.

---

## 4. Goals & non-goals

### Goals

| #  | Goal                                                                                                                                  |
| -- | ----------------------------------------------------------------------------------------------------------------------------------- |
| G1 | A single, multi-tenant warehouse landing data from all four inbound planes across the seven-business portfolio.                      |
| G2 | Revenue attributed correctly across the three rev-share streams (HighSale, Lender commission, MiCamp) and rolled up per business.    |
| G3 | An operator command center that answers revenue, funnel, risk, reconciliation, and integration-health questions in real time.       |
| G4 | Audit-grade defensibility: append-only audit log, PII access logging, exportable evidence for auditors and DSAR requests.           |
| G5 | Strict tenant isolation enforced at both the application and database layers (defence in depth).                                     |
| G6 | A security and compliance posture able to survive a SOC 2 Type II audit, a Series-B technical due diligence, and a hostile pentest. |
| G7 | Read-only mirroring of lender loan performance for cross-vertical book analytics, without ever holding the credit book.             |

### Non-goals (firm — these are product-defining boundaries)

> **EazePay Intelligence NEVER originates loans, renders underwriting decisions,
> or moves money.** It carries no balance sheet and runs no operational financing
> flow. Third-party lenders carry the credit book. The platform is a read-only
> analytics + observability plane. This is not a current limitation to be
> "fixed later" — it is the product definition, and it constrains the security,
> compliance, and data-governance model throughout.

| #   | Non-goal                                                                                                                                              |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| N1  | **No loan origination.** The platform never creates, prices, or issues a credit product.                                                            |
| N2  | **No underwriting / decisioning.** It renders no approve/decline decision and runs no credit policy. It mirrors decisions made elsewhere.           |
| N3  | **No money movement.** No disbursement, no repayment collection, no settlement execution. It observes settlement; it does not perform it.           |
| N4  | **Protected-class data never feeds decisioning.** Demographic fields are captured for disparate-impact monitoring only and are read-gated.          |
| N5  | **No consumer-facing surface.** The platform is operator-only (and read-only, scoped investor) by definition. No end-borrower ever logs in.         |
| N6  | **No microservices, no GraphQL, no second charting library.** Deliberate architectural constraints (modular monolith; REST + Zod; Recharts).        |

---

## 5. Target users / personas

EazePay Intelligence is an internal/operator product (plus a scoped external
investor read). The role model maps to four authorization levels granted
per-organisation via `Membership` — **ADMIN, OPERATOR, INVESTOR, VIEWER** — plus
a platform-level capability (**STAFF / SUPER**) that crosses tenant boundaries
for the holdco operator. Personas below map a real job-to-be-done to the surface
the user lives in.

| Persona                              | Job to be done                                                                                  | Primary surface(s)                                                | Typical role        |
| ------------------------------------ | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------- |
| **CFO / Finance Controller**         | Know revenue per stream, per business, MTD/TTM; trust the books reconcile.                      | `/revenue`, `/revenue/streams`, `/revenue/ledger`, `/portfolio`   | ADMIN / OPERATOR    |
| **Settlements / Reconciliation Ops** | Confirm recognised revenue matches what settled; chase drift to its source.                     | `/revenue/reconciliation`, `/platform/reconciliation`, `/micamp`  | OPERATOR            |
| **Lender Relations Manager**         | Track each lender's funded-loan volume, approval mix, arrears, commission owed.                  | `/lenders`, `/lenders/[name]`, `/lenders/adapters`                | OPERATOR            |
| **Merchant / Account Manager**       | See a partner's application volume, funnel conversion, and revenue contribution.                | `/partners`, `/partners/[id]`, `/applications`                    | OPERATOR            |
| **Risk / Underwriting (audit consumer)** | Read the credit-band distribution and the per-application credit profile as an evidence trail (not to decide). | `/risk`, `/highsale`, `/highsale/[id]`, `/propensity`             | OPERATOR            |
| **Compliance / BSA Officer**         | Demonstrate who accessed PII, run protected-class disparate-impact monitoring, hold the audit line. | `/audit`, `/audit/pii`, `/audit/logins`, `/security`              | ADMIN               |
| **Operations Manager**               | Keep ingestion healthy: webhook success rates, queue depth, replication lag, alerts.            | `/ops/health`, `/ops/queues`, `/ops/webhooks`, `/alerts`, `/status` | OPERATOR / ADMIN    |
| **CEO / Founder (portfolio rollup)** | One-glance holdco health across all seven businesses; cross-tenant rollup.                       | `/overview`, `/portfolio`, `/platform/orgs`                       | SUPER (platform)    |
| **Customer Support**                 | Look up a customer by hash/email, read their application + case history (PII reveal audited).    | `/search`, `/customers/[hash]`, `/applications/[id]`              | OPERATOR / VIEWER   |
| **External Investor (read-only)**    | A scoped, non-PII read of portfolio performance for diligence/reporting.                         | Scoped read of `/overview`, `/portfolio` (PII + sensitive fields suppressed) | INVESTOR            |

> **Note on investor mode.** The `INVESTOR` `OrgRole` and the server-side
> `denyInvestorScope` route gating exist in the codebase. The investor-specific
> *UI* was removed in a design pass and is currently dead/dormant on the
> front-end (the middleware remains). Investor delivery is therefore **planned/
> partially-built**: the authorization scaffold is real; the dedicated console
> view needs re-surfacing before this persona is fully served. See
> §13 and `KNOWN_ISSUES.md`.

---

## 6. Scope — the portfolio

The launch scope is **seven businesses across three verticals**. Each is seeded
as a tenant `Organization` (`dataRegion = 'au'`) with an admin membership, a
per-org PII Data Encryption Key, and a scoped ingestion token.

| Slug                 | Business             | Vertical                  | Data category                                                   |
| -------------------- | -------------------- | ------------------------- | -------------------------------------------------------------- |
| `medpay`             | MedPay               | Point-of-sale BNPL        | Medical/dental BNPL applications, funding, clawbacks            |
| `tradepay`           | TradePay             | Point-of-sale BNPL        | Trade-services BNPL applications, funding, processing          |
| `coachpay`           | CoachPay             | Point-of-sale BNPL        | Coaching BNPL applications, lender decisions, funding/clawbacks |
| `aurean-ai`          | Aurean AI            | Aurean Holdings           | AI ops revenue, model inference usage, scoring metrics         |
| `aurean-recruitment` | Aurean Recruitment   | Aurean Holdings           | Candidate placements, rep performance, commissions            |
| `micamp-processing`  | MiCamp Processing    | Payments infrastructure   | Settlement events, processing fees, chargeback/reversal ledger |
| `highsale`           | HighSale (EZ Check)  | Payments infrastructure   | Pre-qual inquiries, risk-band assignments, snapshot lifecycle  |

**Vertical vs business is a deliberate distinction.** The three point-of-sale
BNPL businesses (`medpay`, `tradepay`, `coachpay`) are the ones where all four
inbound planes converge per application — App orchestration, a HighSale credit
pull, a lender decision/funding, and MiCamp processing. The other four
businesses feed their own data through native ingestion paths and do not sit on
the application-orchestration pipeline.

> Source: `docs/runbooks/portfolio-business-ingestion.md`. Note: `aurean-ai`
> was renamed from `aurean-os` during the seven-business launch
> (`CHANGELOG.md`, 2026-05-14). The retired `BuzzPay` business and its revenue
> stream have been removed (Phase A + B); the Prisma enum value persists until
> the Phase C cleanup migration drops it (`docs/cuts/buzzpay-removal.md`).

---

## 7. System overview

EazePay Intelligence lands data from **four inbound planes**, attributes it
across **three revenue-share streams**, persists it to an append-only warehouse
core, and serves it to operator + investor surfaces. This section is the
product-level mental model; the engineering depth lives in
`docs/architecture/data-warehouse-overview.md` and
`docs/ENGINEERING_REFERENCE.md`.

### The four inbound planes

Each plane has its own ingestion surface and its own auth — they never share
plumbing, so a change to one cannot break the other three.

| # | Plane                       | Surface                                              | Transport / auth                          | Status (2026-06-02)                                  |
| - | --------------------------- | ---------------------------------------------------- | ----------------------------------------- | ---------------------------------------------------- |
| 1 | **EazePay App** (lifecycle) | `POST /api/v1/integration/eazepay-app/events`        | HMAC (`EAZEPAY_APP_WEBHOOK_SECRET`)       | **Stub only** — contract + envelope + route stub; drain handlers + App-side platform-sink pending |
| 2 | **HighSale** (credit enrichment) | `POST /api/v1/integration/highsale/snapshots`   | HMAC (`HIGHSALE_WEBHOOK_SECRET`)          | **Live** — typed `CreditEnrichment` model (~70 fields), HMAC route, dbt staging + protected-class view |
| 3 | **Lender reporting** (loan performance) | background pull adapter, one per lender   | per-lender (OAuth client-creds / API key) | **Planned** — adapter scaffold + polling worker; per-lender adapters tracked PLATFORM_V2 Phase 2.7 |
| 4 | **MiCamp + Pixie** (processing + pre-qual usage) | `POST /api/v1/webhooks/{micamp\|pixie}/{event}` | per-source HMAC                    | **Live** since Phase 0                               |

> Plane statuses are deliberately honest: **HighSale, MiCamp, and Pixie are
> live**; the **EazePay App plane is stub-only**; the **lender adapters are
> planned**. A generic PAT-authenticated ingestion endpoint
> (`POST /api/v1/ingestion/events`) is the live bridge for the in-house
> businesses until their dedicated planes land.

### The three revenue-share streams

Every dollar on the income statement is a share of someone else's transaction —
the platform lends nothing, processes nothing itself, and collects no
repayments.

| Stream       | What we share in                                  | Per-vertical attribution                              | Source plane                     |
| ------------ | ------------------------------------------------- | ----------------------------------------------------- | -------------------------------- |
| **HighSale** | Margin on credit-data pulls (per-application fee) | Application → vertical via `Partner` / brand          | Plane 2                          |
| **Lender**   | Commission per funded loan                        | Which lender funded → which vertical routed           | Plane 1 + Plane 3 reconciliation |
| **MiCamp**   | Share of processing fee per transaction           | Transaction → application → vertical                  | Plane 4                          |

All three roll up to the append-only `revenue_events` ledger. The stream is
`RevenueEvent.stream`; the source plane is `RevenueEvent.source`; the vertical/
org is resolved at staging time via the application↔org join. (The schema also
defines additional `RevenueStream` values — `EAZEPAY_APP`, `HIGHSALE`,
`AUREAN_AI`, `AUREAN_RECRUITMENT` — to carry business-unit revenue for the four
non-BNPL businesses as their planes mature.)

### Warehouse core → marts → consumers

```
[4 inbound planes] ──HMAC/PAT──► verify → dedupe → webhook_events (durable)
                                              │
                                              ├─ outbox_events (same tx)
                                              ▼
                                   outbox sweeper → BullMQ
                                              ▼
                            workers normalise → typed tables
                            (applications, lender_decisions,
                             revenue_events, pixie_metrics,
                             credit_enrichments)
                                              ▼
                            dbt → analytics_staging → analytics_marts
                                              ▼
                  operator console (Next.js)  +  scoped investor read
```

---

## 8. Functional requirements

Each capability area below states the requirement and its acceptance criteria.
"Acceptance" is what a reviewer checks to call the requirement met. Status flags
(Live / Partial / Planned) reflect the codebase as of 2026-06-02.

### 8.1 Ingestion — Live

**Requirement.** Every inbound payload across all planes is authenticated,
replay-protected, deduplicated, and durably persisted before any processing.

**Acceptance criteria.**
- Webhook planes verify an **HMAC-SHA-256 signature** with a **±300 s timestamp
  tolerance**; unsigned or stale requests are rejected.
- **Two-layer idempotency:** Redis `SETNX` hot path + Postgres `UNIQUE(orgId,
  source, idempotency_key)` cold fallback. A replay returns the original
  processing result, not a duplicate row.
- Each receipt writes a durable `webhook_events` row **and** an `outbox_events`
  row in the **same transaction** (transactional outbox) — there is no window
  where the DB commit succeeds but enqueue fails.
- The PAT-authenticated `POST /api/v1/ingestion/events` (+ `/bulk`, ≤ 500/call)
  resolves the token → user + org, writes the event with `signatureValid =
  true`, and emits an `INGESTION_REQUEST` audit row.

### 8.2 Normalization — Live (worker fleet)

**Requirement.** Raw events are drained from the queue into typed, query-ready
tables by a fleet of background workers, at-least-once, with poison-pill
handling.

**Acceptance criteria.**
- The outbox sweeper drains `outbox_events WHERE published_at IS NULL` via `FOR
  UPDATE SKIP LOCKED` and enqueues BullMQ jobs; after `OUTBOX_MAX_ATTEMPTS` a
  row is DLQ'd (`dlqed_at`) and operator-replayable.
- The webhook worker materialises known event types into `Application`,
  `LenderDecision`, `RevenueEvent`, `PixieMetric`; unknown types persist raw and
  operator-reviewable.
- The worker fleet (13 workers) covers: `outbox`, `webhook`, `revenue`,
  `aggregation`, `alert`, `export`, `lifecycle`, `webhook-delivery`,
  `lender-polling`, `correlation-linker`, `pii-reencryption`, `retention`,
  `scheduled-report`.

### 8.3 Revenue attribution — Live (BNPL + MiCamp/Pixie); Partial (other streams)

**Requirement.** Every revenue event is attributed to exactly one stream and one
business, and projects onto an append-only ledger.

**Acceptance criteria.**
- `revenue_events` is **append-only** (UPDATE/DELETE revoked at the
  `eazepay_app` Postgres role). Clawbacks/reversals arrive as new
  negative-amount rows, never edits.
- Each row carries `stream`, `source`, `orgId`, `partnerId`, `effectiveAt`,
  `currency`, and a per-org-unique `idempotency_key`.
- Aggregations roll `revenue_events` into `revenue_aggregations` (monthly
  per-partner); daily buckets use a TimescaleDB continuous aggregate.

> **Currency note (to reconcile).** `RevenueEvent.currency` and
> `PortfolioBusiness.currency` both **default to `USD`** in the schema, while
> the dbt marts declare **AUD** as the reporting currency and the FX service
> converts to a configured `REPORTING_CURRENCY`. The portfolio is Australian
> (`dataRegion = 'au'`). This default-vs-reporting mismatch is a **known
> inconsistency to confirm** with the owner — it does not block attribution
> (FX normalises at the mart layer) but the column default should be reviewed.

### 8.4 Operator dashboard surfaces — Live

**Requirement.** A Next.js operator console exposes the warehouse through
purpose-built surfaces, each answering a real operator question. Surfaces are
organised into eight data-warehouse-first groups (Overview · Holdco · Customers
& applications · Revenue · Data sources · Operations · Governance · Admin &
workspace · Reference).

**Acceptance criteria.** The following routes exist and render live data (all
under the authenticated `(app)` segment):

| Group                     | Surfaces (routes)                                                                                   |
| ------------------------- | --------------------------------------------------------------------------------------------------- |
| Overview                  | `/overview` (warehouse landscape, hero KPI, data-flow), `/live` (event stream), `/status`           |
| Holdco / portfolio        | `/portfolio`, `/portfolio/[vertical]`, `/kpis/{aurean-ai,aurean-recruitment,highsale}`              |
| Customers & applications  | `/customers/[hash]`, `/applications`, `/applications/[id]`, `/applications/by-status`, `/search`     |
| Revenue                   | `/revenue`, `/revenue/streams`, `/revenue/ledger`, `/revenue/reconciliation`, `/income`             |
| Risk & propensity         | `/risk`, `/propensity`, `/funnel`                                                                    |
| Data sources              | `/highsale` (+ `/highsale/[id]`, `/highsale/schema`), `/micamp`, `/pixie` (+ `/pixie/pricing`), `/lenders` (+ `/lenders/[name]`, `/lenders/adapters`, `/lenders/submit`), `/data-sources`, `/partners` (+ `/partners/[id]`) |
| Operations                | `/ops/health`, `/ops/queues`, `/ops/webhooks`, `/ops/sessions`, `/alerts`, `/subscriptions`         |
| Governance                | `/audit`, `/audit/pii`, `/audit/logins`, `/security`, `/exports`, `/reports`                         |
| Platform (cross-tenant)   | `/platform/orgs`, `/platform/reconciliation`, `/platform/quarantine`                                 |
| Admin & workspace         | `/admin` (+ `/admin/pricing`, `/admin/secrets`), `/tokens`, `/tags`, `/settings/sessions`           |
| Reference                 | `/changelog`                                                                                         |

> `/funnel` resolves but is not currently in the sidebar nav (removed in a
> design pass; `KNOWN_ISSUES.md`). Listed here because the route is live.

### 8.5 Reconciliation — Live (rollup vs ledger); Planned (settlement vs ledger depth)

**Requirement.** Operators can confirm that recognised revenue is internally
consistent and matches what actually settled, and chase any drift to its source.

**Acceptance criteria.**
- `/revenue/reconciliation` shows, per month, the **aggregation rollup total vs
  the append-only ledger `SUM`**, the drift, and a `drifted` flag; clean books =
  zero drift. (Backed by `GET /admin/reconciliation`.)
- `/platform/reconciliation` provides the cross-tenant operator view.
- **Settlement-vs-ledger** reconciliation (MiCamp settlement events matched
  against recognised `revenue_events`) is the intended depth: MiCamp processing
  events are live (Plane 4), so the inputs exist; the dedicated settlement-match
  surface is **planned** alongside the lender-adapter work. The current
  reconciliation surface proves *internal* consistency (rollup vs ledger);
  full *external* settlement matching is the next increment.

### 8.6 Customer book + risk / propensity — Live

**Requirement.** Operators can browse the application book, look up a customer,
and read credit-band distribution and per-application credit profile as an
evidence trail — never as a decisioning input.

**Acceptance criteria.**
- `/customers/[hash]` resolves a customer by hashed identifier; PII is masked by
  default and revealed only via an explicit, **audited** action.
- `/risk` renders the credit-band distribution (PRIME / NEAR_PRIME / SUBPRIME /
  DEEP_SUBPRIME / UNSCORED) with average income + propensity per bucket
  (`GET /analytics/risk-distribution`).
- `/highsale/[id]` shows the full per-application credit snapshot; the
  demographics (protected-class) block is read-gated (§10).

### 8.7 Exports — Live (async, audited); Partial (DSAR JSON)

**Requirement.** Operators can export any major dataset asynchronously, with
every export audited; auditors and data subjects can be served evidence-grade
extracts.

**Acceptance criteria.**
- `POST /api/v1/exports` enqueues an export job (types: `CUSTOMERS`,
  `APPLICATIONS`, `LENDER_DECISIONS`, `REVENUE_LEDGER`, `PARTNERS`, `AUDIT_LOG`,
  `CREDIT_ENRICHMENTS`; formats CSV / JSON / XLSX). The worker runs as a
  long-statement-timeout role, streams in batches, writes to disk or **S3** per
  `EXPORT_STORAGE_DRIVER`, and returns a presigned URL with configurable TTL.
- Every export writes a `DATA_EXPORTED` audit row; the audit-log export type
  gives auditors a self-serve evidence pull.
- **DSAR JSON export is partial:** `GET /customers/:hash` returns most subject
  data, but a portable single-call DSAR JSON export endpoint is **planned**
  (today a manual operator process — `KNOWN_ISSUES.md`).

### 8.8 Real-time updates — Live

**Requirement.** The console reflects warehouse changes in near-real-time.

**Acceptance criteria.**
- A WebSocket channel fans events to the client; auth is via a single-use,
  30-second `kind=ws_ticket` JWT (cookie + CSRF gated, `GETDEL` from Redis so it
  is truly single-use), embedding `userId, scope, orgId`.
- Redis pub/sub is the fan-out backbone; key surfaces poll on a 30 s interval as
  a resilient fallback. (The Overview live-ticker panel was simplified in a
  layout pass; the full feed lives at `/live` and the heartbeat indicator
  remains in the top bar.)

### 8.9 Multi-tenant isolation (RLS) — Partial (live on core tables; rollout in progress)

**Requirement.** A tenant can never read or write another tenant's data, and the
boundary is enforced at both the application and database layers.

**Acceptance criteria.**
- Every tenant-owned table carries `org_id`; the app resolves the active org and
  scopes every query.
- **Postgres Row-Level Security** policies enforce tenant isolation at the
  database layer, with an integration test proving — connected as the runtime
  `eazepay_app` role — default-deny without the GUC, per-org filtering with it,
  cross-org reads only under the platform-staff GUC, and `INSERT ... WITH CHECK`
  rejection.
- **Current state (Phase 1, in progress):** RLS is **live on 6 infrastructure
  tables** (`memberships`, `user_invitations`, `api_tokens`, `audit_logs`,
  `webhook_credentials`, `tenant_encryption_keys`). `org_id` is present on the
  remaining domain tables in the Prisma schema, but the migrations that add
  `org_id NOT NULL` + RLS to the core finance/operational tables are **written
  and staged, not yet applied** (`prisma/migrations-staged/`), pending the
  route-handler retrofit that supplies `orgId` on every write. Until promotion,
  full table-by-table RLS is **partial**. (`PLATFORM_V2.md` Phase 1.)

### 8.10 Authentication & session management — Live

**Requirement.** Access is authenticated, role-and-org-scoped, MFA-capable, and
session-revocable in real time.

**Acceptance criteria.**
- Access JWTs embed `org / orgRole / platformRole / sid`; bearer (PAT) auth
  re-validates pinned-org membership on **every** call and 401s on revocation.
- Cookie sessions are `HttpOnly` + `Secure` always; `SameSite=None` in
  production (cross-subdomain on `*.up.railway.app`), `Strict` in dev; CSRF via
  a constant-time double-submit token on every state-changing route.
- Refresh tokens are a per-session family with rotation on every refresh; reuse
  triggers family revoke; a Redis deny-list (`denyJti` / `denySession`) revokes
  outstanding access tokens within one request. `/auth/sessions` enumerates and
  revokes live sessions.
- MFA (TOTP) is supported (`users.mfa_enabled` / `mfa_secret`). Local accounts
  use argon2id password hashing; Google OAuth is supported via stable `google_sub`.

### 8.11 Audit logging (append-only) — Live

**Requirement.** Every state-changing action and every PII access writes an
immutable audit row.

**Acceptance criteria.**
- `audit_logs` is **append-only at the database role level** (UPDATE/DELETE
  revoked on the runtime role), not merely by convention.
- Each row records principal (`userId`), `orgId`, action, resource type/id,
  metadata, IP, and user-agent.
- Commitments: **100 % of decrypt operations and 100 % of mutations are
  audit-logged; 0 % silent fallthrough** (any decryption failure throws and
  writes a FAILURE audit row). Integration tests assert audit-row creation on
  every revealing endpoint.
- Protected-class reads write a dedicated `PROTECTED_CLASS_READ` row; cross-
  tenant platform reads write `PLATFORM_CROSS_TENANT_ACCESS`. Surfaced at
  `/audit`, `/audit/pii`, `/audit/logins`.

### 8.12 Alerting — Live (in-app + webhook); Partial (email/Slack)

**Requirement.** Operators are notified when ingestion or business-health
thresholds breach.

**Acceptance criteria.**
- The alert engine evaluates every active rule on a 30 s cadence against a
  metric DSL, fires, dispatches, and audits.
- `IN_APP` and `WEBHOOK` delivery work; **`EMAIL` and `SLACK` are stubbed**
  (recorded as `dispatched: false, reason: integration_pending`) pending a
  delivery-vendor decision — **partial** (`KNOWN_ISSUES.md`).

---

## 9. Non-functional requirements

### 9.1 Security

| Requirement                                                                                                               | Status  |
| ------------------------------------------------------------------------------------------------------------------------ | ------- |
| PII encrypted at rest with **AES-256-GCM, per-message random IV, version-byte envelope** (`[ver][algo][keyId][iv][ct][tag]`). | Live    |
| **Per-org Data Encryption Key (DEK)** wrapped by a KMS Key Encryption Key; plaintext DEK never persisted.                 | Live (provisioning, rotate, cryptoshred); production KMS provisioning is an operator-track item — see §13 |
| **TLS 1.3** in transit (edge-managed cert).                                                                               | Live (edge) |
| Tenant isolation enforced at **both** app and DB layers (RLS).                                                            | Partial (see §8.9) |
| Append-only audit + ledger via Postgres role REVOKE.                                                                      | Live    |
| Defence-in-depth ingress: Helmet, CORS allowlist, per-IP + per-(IP,email) rate limits, CSRF double-submit, webhook HMAC + timestamp + idempotency. | Live    |
| Dependency + container + static scanning gate every PR (`pnpm audit`, Trivy fs + image, CodeQL `security-extended`); CycloneDX SBOM artifact. | Live    |

> **Rate-limiter failure mode (documented design choice):** the per-route rate
> limiter **fails open** on a Redis error, after a 2026-05-24 incident where
> fail-closed wedged `/auth/login` into a 503 on every Redis flap. This is a
> deliberate availability-over-strictness trade for the limiter specifically;
> auth correctness is independently enforced.

### 9.2 Compliance

| Framework                              | Posture                                                                                                          |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **SOC 2 (Common Criteria + Confidentiality + Privacy)** | Controls mapped to code in `docs/governance/SOC2_CONTROLS.md`; many ✅ implemented-and-evidenced, some 🟡 evidence-pending. **SOC 2 Type II is in progress** (evidence automation Phase 8); audit not yet scheduled. |
| **GDPR Art. 32 (security of processing)** | Encryption at rest + in transit, access controls, audit, RTBF/cryptoshred. DSAR JSON export partial.            |
| **Australian Privacy Principles (APP)** | Data classification + retention model (`DATA_CLASSIFICATION.md`), `dataRegion = 'au'`, RTBF.                     |
| **FCRA / ECOA (fair-lending evidence trail)** | The platform renders no decisions; protected-class data is segregated, read-gated, audited, and barred from decisioning. Its role is **disparate-impact monitoring** evidence, not credit policy. |

### 9.3 Reliability — graceful degradation

**Requirement.** The platform degrades gracefully rather than failing hard when a
non-critical dependency flaps.

**Acceptance criteria.**
- `/health` returns **`degraded` (not `down`) when Redis or the read replica is
  unhealthy** — **only a Postgres-primary outage returns 503**. Replica lag over
  budget surfaces as `lag: degraded` without taking the service down.
- Redis is initialised so the app can degrade around it rather than wedging
  Fastify; the rate limiter fails open (§9.1).
- Health probes: `/health`, `/health/live`, `/health/ready` (replica + lag).

### 9.4 Performance

**Requirement.** Operator surfaces feel real-time.

**Acceptance criteria (targets to instrument — not yet load-validated).**
- Dashboard surfaces refetch on a 30 s interval and should render initial data
  well within an operator's attention span (target p95 dashboard data load
  < 1.5 s on seeded volumes).
- Analytical reads should not destabilise the operational plane; the
  reader/long Prisma split isolates heavy reads, and TimescaleDB hypertables +
  continuous aggregates back the time-series surfaces.

> **Honest caveat:** there is **no load-test harness** yet (`COMPUTE_LIMITS.md`
> documents target capacity; no k6/Artillery script exercises it). Performance
> numbers above are **targets to track**, not measured results. Dev runs on
> stock Postgres (TimescaleDB is enabled in production via `init-timescale.sql`),
> so dev/prod analytics performance differs.

### 9.5 Observability

| Requirement                                                                                  | Status |
| -------------------------------------------------------------------------------------------- | ------ |
| **Pino structured logs** with request IDs and a **PII redaction** path list.                 | Live   |
| **Prometheus `/metrics`** (Prisma pool + query metrics, namespaced by `db` role).            | Live   |
| **OpenTelemetry** traces across HTTP → Fastify → Postgres → Redis → BullMQ (W3C trace-context), when `OTEL_ENABLED`. | Live   |
| Per-tenant cost observability, SLOs + error budgets, synthetic monitoring.                   | Planned (PLATFORM_V2 Phase 9) |

### 9.6 Scalability

- **Modular monolith** (deliberate — no microservices). Operational and
  analytical planes are separated at the query layer today (reader/long split);
  full CDC → object-storage warehouse is the Phase 2 increment.
- UUID v7 PKs, per-org partitionable data model, Timescale hypertables for the
  high-cardinality time-series (`revenue_events`, `pixie_metrics`,
  `revenue_aggregations`).
- The tenant model is the unit of horizontal scale; `dataRegion` is a
  forward-compatibility hook for multi-region (Phase 7) data residency.

---

## 10. Data & privacy

### Data classification

The platform classifies every persisted field (`docs/governance/DATA_CLASSIFICATION.md`):

| Class            | Meaning                                                            | Examples                                                       |
| ---------------- | ----------------------------------------------------------------- | ------------------------------------------------------------- |
| **PUBLIC**       | Displayable in any context                                        | tier names, system status                                     |
| **INTERNAL**     | Operational identifiers, not for external sharing                 | UUIDs, external ids, hashes                                    |
| **CONFIDENTIAL** | Commercial / business-sensitive                                   | contract values, revenue figures, partner names               |
| **PII**          | Personal info about an identified individual                      | consumer name, email, phone, DOB, address                     |
| **SENSITIVE** (sPII / credit) | Financial info about an identified individual        | credit score, income, propensity, funding estimate            |

Plus the special category surfaced by HighSale: **protected-class** demographics
(ethnicity, ethnic_group, gender, marital_status, language) and proxies
(estimated income band, education, occupation, net worth).

### Encryption model

| Protection            | Algorithm                              | Key                                  |
| --------------------- | -------------------------------------- | ------------------------------------ |
| PII at rest           | AES-256-GCM (per-message IV, versioned envelope) | **per-org DEK** (v2) / legacy global key (v1), KMS-wrapped |
| PII lookup hash       | HMAC-SHA-256 (separate pepper)         | `PII_HASH_SECRET`                    |
| Password storage      | argon2id (m=64MB, t=3, p=4)            | per-row salt                         |
| Refresh-token storage | HMAC-SHA-256                           | `JWT_REFRESH_SECRET`                 |
| Webhook signature     | HMAC-SHA-256                           | per-source `*_WEBHOOK_SECRET`        |
| TLS in transit        | TLS 1.3                                | edge-managed cert                    |

PII columns are stored as **ciphertext (Bytes)** plus a **deterministic HMAC
hash (Bytes)** for analytical join — the plaintext is never exposed to the
analytics layer. Hashed email/phone surface as `consumer_email_hash` /
`consumer_phone_hash`; dbt staging models expose the hashes, never the plaintext.

### Protected-class governance (HighSale demographics)

This is the most sensitive data category and is governed strictly
(`data-warehouse-overview.md` § Plane 2):

1. **Faithful capture** — every field HighSale sends is stored (deciding
   unilaterally what to drop weakens compliance posture).
2. **Segregated read surface** — the standard `stg_credit_enrichments` model
   **excludes** demographics; a separate, separately-tagged
   `stg_credit_enrichments_protected` model is the only downstream path.
3. **Permission gate** — surfacing these fields requires the
   `protected_class_read` permission, default-deny, reviewed quarterly.
4. **No decisioning** — these fields MUST NOT feed any underwriting /
   approval-optimisation / lender-routing analytics. Permitted uses are
   disparate-impact monitoring (reviewed by compliance before publication) and
   aggregate market-sizing (n ≥ 50 cells).
5. **Audit trail** — every read writes `PROTECTED_CLASS_READ` with principal,
   snapshot id, and stated use case; reviewed quarterly.

### RTBF / cryptoshred, retention, redaction

- **Right-to-be-forgotten** (`RtbfRequest` + lifecycle worker): finds every
  `Application` (and, as the cross-table scrub lands, `CreditEnrichment`)
  carrying the subject's email hash and **overwrites the encrypted PII columns
  with zero buffers in one transaction**. Because the AES-GCM IV+tag are part of
  the ciphertext bytes, zeroing makes the PII cryptographically unrecoverable.
- **Why rows survive scrub:** `lender_decisions`, `revenue_events`, and
  `audit_logs` reference applications under a 7-year regulatory retention.
  Hard-delete would orphan a financial record. Cryptoshred + keep-row + audit is
  the GDPR/APP-aligned compromise — the subject's PII is gone, the financial
  trail survives.
- **Org-level cryptoshred (RTBF Mode B):** platform staff can deactivate every
  DEK + schedule KMS KEK deletion for a whole tenant (`POST
  /platform/orgs/:id/cryptoshred`, gated by super-role + CSRF + slug
  confirmation + must-be-soft-deleted), audited as `PLATFORM_ORG_CRYPTOSHRED`.
- **Retention:** webhook payloads scrubbed at 90 days (metadata kept for audit);
  refresh tokens purged 30 days post-expiry; financial + audit rows retained
  7 years, append-only. (The 7-year *sweep* for application/revenue rows is a
  v1.1+ concern — those tables are append-only by REVOKE today.)
- **Log redaction:** Pino redacts all known PII paths; raw webhook payloads
  carry plaintext PII for only the milliseconds between receipt and encryption.

Full privacy framing: `docs/governance/PRIVACY.md` and `DATA_CLASSIFICATION.md`.

---

## 11. Architecture summary

PRD-level only; depth in `docs/ENGINEERING_REFERENCE.md`,
`docs/ARCHITECTURE.md` (index), and `docs/architecture/`.

| Layer            | Technology                                                                                          |
| ---------------- | --------------------------------------------------------------------------------------------------- |
| **Web**          | Next.js 14 App Router operator console — `apps/web` (Railway). React Query, Recharts, ⌘K palette.   |
| **API**          | Fastify + Prisma — `apps/api` (Railway). Modular monolith; one folder per business domain.           |
| **Workers**      | **13 BullMQ workers** (outbox, webhook, revenue, aggregation, alert, export, lifecycle, webhook-delivery, lender-polling, correlation-linker, pii-reencryption, retention, scheduled-report). |
| **Database**     | PostgreSQL 16 + **TimescaleDB** hypertables for `revenue_events` / `pixie_metrics` / `revenue_aggregations`; UUID v7 PKs; append-only ledger + audit via role REVOKE; RLS on tenant tables. |
| **Cache / queue / pub-sub** | Redis 7 — cache, BullMQ queues, WebSocket pub/sub, idempotency hot path, session deny-list.    |
| **Object storage** | **S3** — export artifacts (presigned URLs) and KMS-wrapped DEK envelope material.                  |
| **Analytics**    | **dbt** project (`data-warehouse/`) — staging + marts; AUD reporting currency; launch-business filter. |
| **Edge**         | Cloudflare in front of Railway (WAF, TLS termination, rate-limit assist).                            |

Deployment: `docs/runbooks/railway-deployment.md`. Data model:
`apps/api/prisma/schema.prisma`. Surface inventory:
`docs/ENGINEERING_REFERENCE.md`.

---

## 12. Release status & roadmap

### Current state (2026-06-02)

- **Live and operational** on Railway: <https://eaze-intelligence.up.railway.app>
  — API + Web + Postgres + Redis. Login is working; health returns green for DB
  + Redis.
- **Seeded:** 7 launch businesses (Organizations + admin memberships + per-org
  PII DEKs + ingestion PATs); holdco rollup rows; 10 mock HighSale applicants.
- **Inbound planes:** HighSale + MiCamp + Pixie **live**; EazePay App
  **stub-only**; lender adapters **planned**.
- **Phase 1 (multi-tenancy + envelope encryption):** in progress — RLS live on 6
  tables, per-org DEK lifecycle (provision / rotate / cryptoshred) done, core
  table `org_id`/RLS migrations staged pending route retrofit.

### Forward roadmap (from `docs/PLATFORM_V2.md`)

| Phase | Theme                                                              | Status            |
| ----- | ----------------------------------------------------------------- | ----------------- |
| 1     | Multi-tenancy retrofit + envelope encryption                       | **In progress**   |
| 2     | CDC + warehouse + dbt (analytical plane) — incl. **2.7 lender reporting adapters**, **2.8 HighSale enrichment** | Pending (2.1 dbt scaffold + 2.8 HighSale scaffold landed) |
| 3     | Enterprise auth — WorkOS SSO + SCIM                                | Pending           |
| 4     | Identity graph + consent ledger + PII vault (cross-vertical `master_person_id`) | Pending           |
| 5     | Data catalog + lineage + quality (DataHub + Soda + dbt tests)     | Pending           |
| 6     | Vault for secrets + KMS for keys (replace env vars)                | Pending           |
| 7     | Multi-region active-passive + DR drills                            | Pending           |
| 8     | SOC 2 + ISO 27001 evidence automation                              | Parallel from now |
| 9     | SLOs + synthetics + per-tenant cost observability                  | Pending           |
| 10    | Event mesh (Kafka/JetStream) + connector library                   | Pending           |
| 11    | Commercial readiness (metering, audit export, status page, SDK)    | Pending           |

**Near-term priority items** (highest operator value): promote the staged
Phase 1.2 migrations (full RLS on every table); land the EazePay App platform-
sink drain handlers (Plane 1 live); build the first lender reporting adapter
(Plane 3 live, enabling settlement-vs-commission reconciliation).

---

## 13. Known risks & open items

Pulled from `docs/KNOWN_ISSUES.md`, `docs/security-debt.md`, and
`docs/PLATFORM_V2.md`. Honest status of where the bodies are buried.

### SOC 2 / operator-track items (block production-at-scale, not demo)

| Item                                                                                                       | State    |
| ---------------------------------------------------------------------------------------------------------- | -------- |
| **Production KMS provisioning.** `AwsKmsClient` exists (ap-southeast-2); production KEK provisioning + the env-var→KMS cutover (Phase 6) not complete. PII keys + JWT secrets are still env-var-loaded in places. | Open     |
| **RLS runtime role enforcement.** RLS is live on 6 tables but not yet `FORCE RLS` everywhere; full enforcement waits on the route retrofit that threads `orgId` into every write so staged migrations can promote. | Open     |
| **Seven distinct production secrets.** PII key, hash pepper, JWT access/refresh, and per-source webhook secrets must each be distinct, strong, and rotated for production (`scripts/generate-prod-secrets.sh` exists). | Operator action |
| **`NODE_ENV=production`** and cookie/edge posture must be set correctly on the Railway deploy (SameSite=None+Secure cross-subdomain).                                                                              | Operator action |
| **Backups never restored.** Backup design exists (nightly `pg_dump` + WAL archive); first restore/DR drill is pre-fieldwork (Phase 7).                                                                            | Open     |

### Data / demo-state

| Item                                                                                                                  | State |
| ------------------------------------------------------------------------------------------------------------------- | ----- |
| **Demo seed data reverted.** Production currently carries the seeded launch orgs + 10 mock HighSale applicants, not real partner traffic. The platform is wired and live, but the *data* is demo/mock pending real plane connection. Rotate the demo admin credential (`admin@eazepay.local`) before any real customer sees it. | Open  |
| **MFA secret stored plaintext** (`users.mfa_secret`) — should be wrapped in the PII envelope. Low real-world risk in this deployment; fix is straightforward.                                                                               | Open  |
| **`PII_HASH_SECRET` rotation is expensive** — single static pepper; rotation requires re-hashing every PII row. A backfill plan/template must exist before rotation is attempted.                                                            | Open  |
| **DSAR JSON export missing** — `GET /customers/:hash` covers most of it; portable single-call export is a manual operator process today.                                                                                                    | Open  |

### Infrastructure / stability

| Item                                                                                                                  | State |
| ------------------------------------------------------------------------------------------------------------------- | ----- |
| **Redis stability on Railway.** A 2026-05-24 incident (rate limiter fail-closed → login 503 on Redis flap) was mitigated by switching the limiter to fail-open and degrading gracefully around Redis. Redis remains a dependency whose stability on Railway should be watched. | Mitigated / watch |
| **EMAIL / SLACK alert dispatch stubbed** — IN_APP + WEBHOOK work; vendor integration pending.                                                                                                                                              | Open  |
| **Aggregation worker has no scheduler** — runs jobs from the queue but no cron enqueues the daily/monthly rollups.                                                                                                                          | Open  |
| **OpenAPI codegen not running** — frontend mirrors backend response shapes by hand in `apps/web/src/lib/types.ts`; drift risk (Phase 11).                                                                                                   | Open  |

### Accepted security debt (tracked, with expiry)

`docs/security-debt.md` tracks transitive CVEs blocked behind next-major
dependency upgrades (Next 14→15, Fastify 4→5, OpenTelemetry SDK majors), each
with a documented mitigation (Cloudflare WAF / rate limits / downstream Zod
validation / localhost-bound scrape endpoint) and a hard expiry of **2026-08-01**.
Two `fast-uri` High CVEs were patched in-place via pnpm overrides. Entries must
be resolved or re-justified at expiry, never silently extended.

---

## 14. Success metrics

"This platform is working" is measurable. Where a real baseline does not yet
exist (demo/mock data, no load harness), the metric is stated as a **target to
track** rather than a fabricated number.

| Dimension                       | Metric                                                                                          | Target / definition                                                                 |
| ------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **Reconciliation time**         | Time to confirm recognised revenue matches settlement, end-to-end.                              | **Days → minutes.** Live rollup-vs-ledger surface today; settlement-match next.      |
| **Single-view coverage**        | % of portfolio revenue/applications/loan-performance answerable from one console without leaving for a portal. | Target 100% once all four planes are live; today: HighSale + MiCamp + Pixie covered; App + lender pending. |
| **Time-to-answer (operator)**   | Wall-clock to answer "revenue per stream / per business this month", "how is the book per lender", "who touched this PII". | From a chain of DMs to **a single page**. Instrument via session analytics post-launch. |
| **Audit-export defensibility**  | Can an auditor pull "who accessed this customer's data" and a complete evidence extract without engineering help? | **Yes** — `audit_logs` append-only + `AUDIT_LOG` export type. Commitment: 100% of PII access + mutations logged, 0% silent fallthrough. |
| **Tenant isolation integrity**  | Cross-tenant data leak incidents.                                                               | **Zero** (a cross-tenant leak is a P0 regardless of size). Proven by RLS integration tests on covered tables; extend as migrations promote. |
| **Ingestion durability**        | Events lost between receipt and processing.                                                     | **Zero** (transactional outbox guarantee: "if it's in the database, it WILL be processed"). DLQ surface for poison pills. |
| **Freshness**                   | Lag from event receipt to dashboard visibility.                                                 | Near-real-time via WS + 30 s polling fallback; target p95 < 60 s end-to-end (instrument post-launch). |

---

## 15. Appendix

### Glossary

Canonical terms (org, vertical, the four planes, the three streams, scopes,
roles, DEK/KEK, RTBF/cryptoshred, outbox) are defined in
`docs/GLOSSARY.md`.

### Deep references

| Topic                                              | Document                                                            |
| -------------------------------------------------- | ------------------------------------------------------------------ |
| System mental model (planes, streams, lifecycles)  | `docs/architecture/data-warehouse-overview.md`                     |
| Phased roadmap + operating principles              | `docs/PLATFORM_V2.md`                                              |
| Architecture index + ADRs                          | `docs/ARCHITECTURE.md`, `docs/architecture/adr/`                    |
| Full engineering surface inventory                 | `docs/ENGINEERING_REFERENCE.md`                                    |
| Security design (STRIDE, crypto, controls)         | `SECURITY.md`                                                      |
| Data classification (per-field)                    | `docs/governance/DATA_CLASSIFICATION.md`                           |
| Privacy framing (GDPR / APP / RTBF)                | `docs/governance/PRIVACY.md`                                       |
| SOC 2 controls map                                 | `docs/governance/SOC2_CONTROLS.md`                                 |
| Multi-tenancy blast radius                          | `docs/architecture/multi-tenancy-blast-radius.md`                  |
| Known issues / tech debt                           | `docs/KNOWN_ISSUES.md`, `docs/security-debt.md`                    |
| Day-one orientation                                | `docs/HANDOVER.md`                                                 |
| Cross-repo contracts (EazePay App, HighSale)       | `docs/integration/`                                               |
| Ops runbooks (deploy, ingestion, tenant deletion)  | `docs/runbooks/`                                                  |
| Data model                                         | `apps/api/prisma/schema.prisma`                                    |
| Change log                                         | `CHANGELOG.md`                                                    |

### Cross-references (agent/skill pairing)

- API design + reference — pairs with the api-designer track.
- DX surface — pairs with the dx-engineer track.
- Runbook quality — pairs with the reliability-engineer track.
- Positioning — pairs with the product-marketing-context skill.

---

*End of PRD v1.0. Living document — update on every material product or scope
change, and reconcile against the deep references when they move.*
