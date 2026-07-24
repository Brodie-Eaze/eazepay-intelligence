# COS — Chief of Staff agent

An AI Chief of Staff for the EazePay group, built on [Claude Managed Agents](https://platform.claude.com/docs/en/managed-agents/overview). Anthropic supplies the harness (agent loop, sandbox, compaction, prompt caching) and the deployment; this package holds only the agent definition and two thin scripts.

It reads the portfolio through the Eaze Intelligence API — read-only by design, matching the warehouse's own guarantee — keeps cross-session context in a memory store, and can produce a scheduled weekday morning brief.

## Layout

| File                 | What it is                                                                                            |
| -------------------- | ----------------------------------------------------------------------------------------------------- |
| `cos.agent.yaml`     | The agent definition (model, system prompt, tools). Version-controlled source of truth.               |
| `src/setup.ts`       | One-time provisioning: agent, environment, vault, memory store, optional scheduled brief. Idempotent. |
| `src/run-session.ts` | Ad-hoc session runner: streams the agent's answer for a one-off question.                             |

## Setup (once)

```bash
cp apps/cos/.env.example apps/cos/.env
# fill in ANTHROPIC_API_KEY (and EAZE_INTEL_PAT for API access)

pnpm --filter cos setup          # creates agent + environment + vault + memory store
# paste the printed COS_* IDs into apps/cos/.env

pnpm --filter cos setup:brief    # optional: 7am weekday morning brief (spends tokens daily)
```

Re-running `setup` is safe: existing `COS_*` IDs are reused, and the definition in `cos.agent.yaml` is re-applied to the existing agent as a new immutable version (running sessions keep their pinned version). To change the agent's behaviour, edit the YAML and re-run setup — don't create a second agent.

The `EAZE_INTEL_PAT` is stored as a vault `environment_variable` credential with egress limited to the API host. The sandbox only ever sees an opaque placeholder; Anthropic substitutes the real token after the request leaves the sandbox, so nothing running in the session — including the agent itself — can read or exfiltrate it. Use a READ-scoped PAT.

## Ad-hoc sessions

```bash
pnpm --filter cos session "Why did MedPay revenue dip this week?"
```

Prints a Console trace URL (watch tool calls live), streams the answer, exits when the turn completes. Conversation state, sandbox, and memory persist per session server-side; each invocation is a fresh session that shares the same memory store.

## Morning brief

`setup:brief` creates a scheduled deployment (`COS_BRIEF_CRON`, default `0 7 * * 1-5` in `COS_BRIEF_TIMEZONE`, default `Australia/Sydney`). Each firing creates a fresh session that writes `brief.md` to its session outputs. To fetch a run's output: list the deployment's runs to get the `session_id`, then download files scoped to that session via the Files API. Pause with `client.beta.deployments.pause(id)`; manual test run with `client.beta.deployments.run(id)`.

## Notes

- The agent is **not** given write access to anything except its memory store and session outputs. Extending it (e.g. a Slack MCP server for posting the brief) means adding the server to `cos.agent.yaml` under `mcp_servers` + an `mcp_toolset` tool entry, and storing its OAuth credential in the vault.
- Prefer updating this package's YAML + re-running setup over editing the agent in the Console, so the definition stays version-controlled.
- If you adopt the Anthropic CLI, `ant beta:agents update --agent-id $COS_AGENT_ID < cos.agent.yaml` applies the same file from CI.
