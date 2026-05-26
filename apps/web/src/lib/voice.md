# Eaze Intelligence — copy + voice

Single source of truth for product copy. Read this before writing any user-facing string.

The voice is **precise, calm, technical-but-human**. Think Stripe Dashboard meets Linear. Customers trust this UI with their money and their book — every word should earn that.

---

## Principles

### 1. Direct

Say the thing. Don't pad.

- "Export ready" — not "Your export has been successfully generated and is now available for download"
- "12 customers added this week" — not "Your business is growing"

### 2. Calm

No exclamation marks. No "Awesome!", "Great!", "Oops!". No emojis in UI copy. The product is a financial dashboard, not a consumer app.

### 3. Specific

Numbers, names, units. Vague phrases hide problems.

- "3 deliveries failed in the last hour" — not "Some deliveries had issues"
- "Verify the 6-digit code from your authenticator app" — not "Enter your code"

### 4. Active voice

The system did something, or the user did something. Name the actor.

- "We couldn't reach the API" — not "An error has occurred"
- "Couldn't load lender data" — not "Failed to load lender data" _(both work; prefer first if subject is clear)_

### 5. Sentence case for titles

Page titles, section titles, button labels — all sentence case. Brand names, abbreviations and proper nouns stay capitalised (EazePay, HighSale, Pixie, MFA, API, DLQ, HMAC, MiCamp, CSV, JSON).

- "Active sessions" — not "Active Sessions"
- "Submit to lender" — not "Submit To Lender"
- "MFA step-up required" — MFA stays capitalised

### 6. No "please"

The product asks, it doesn't beg.

- "Try again" — not "Please try again"
- "Enter the 6-digit code" — not "Please enter the 6-digit code"

### 7. Numbers as numerals

Functional numbers use digits, including small ones.

- "12 rows", "1 session", "3 schedules"
- Spell out only in marketing copy (login hero, etc.)

### 8. Brand naming

"Eaze Intelligence" on first reference per page (page title or hero); then "Eaze" or no reference. Don't repeat the full name in body copy.

### 9. Error messages

Three-part shape: **what happened · why if known · what to do next**.

- "Couldn't revoke session — try again, or reload the page if it persists."
- "We couldn't reach the API. Check your connection and retry."

Don't apologise. Don't use "Sorry". Don't blame the user.

### 10. Empty states (Sprint C's scope)

Don't write empty state copy here. See `EmptyState*.tsx`.

---

## Reference table — before / after

Drawn from this codebase.

| Surface                        | Before                                                                                        | After                                                                                                |
| ------------------------------ | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| MFA modal title                | "MFA step-up required"                                                                        | **kept** — already on-voice                                                                          |
| MFA modal body                 | "This action requires a fresh MFA proof. Enter the 6-digit code from your authenticator app." | "Verify the 6-digit code from your authenticator app to continue. The proof is valid for 5 minutes." |
| MFA verify error               | "Failed to verify MFA. Try again."                                                            | "Couldn't verify that code. Try again."                                                              |
| MFA input error                | "Enter the 6-digit code from your authenticator app."                                         | "Enter the 6-digit code from your authenticator app." _(kept)_                                       |
| MFA step-up prompt             | "MFA step-up required. Verify your TOTP in Settings → MFA, then retry."                       | "Verify your TOTP in Settings → MFA, then retry."                                                    |
| Login subtitle                 | "Sign in to continue to the dashboard."                                                       | "Sign in to continue."                                                                               |
| Login error fallback           | "Login failed"                                                                                | "Couldn't sign in. Check your credentials and try again."                                            |
| Login OAuth cancelled          | "Sign-in was cancelled."                                                                      | "Sign-in cancelled."                                                                                 |
| Loading state                  | "Loading…"                                                                                    | **kept** — already minimal                                                                           |
| Saving state                   | "Saving…"                                                                                     | **kept**                                                                                             |
| Submit failure                 | "Submission failed."                                                                          | "Couldn't submit. Try again."                                                                        |
| Revoke failure                 | "Failed to revoke session."                                                                   | "Couldn't revoke session. Try again."                                                                |
| Tag delete confirm             | `confirm('Delete "X"? Removes all assignments.')`                                             | "Delete \"X\"? This removes all assignments."                                                        |
| Report delete confirm          | `confirm('Delete "X"?')`                                                                      | "Delete schedule \"X\"?"                                                                             |
| User delete confirm            | "Soft-delete X? Sessions revoked. Audit log preserved."                                       | "Soft-delete X? Active sessions are revoked. The audit log is preserved."                            |
| Invite revoke confirm          | "Revoke invitation for X?"                                                                    | "Revoke the invitation for X?"                                                                       |
| Sub delete confirm             | "Delete subscription? In-flight retries continue."                                            | "Delete this subscription? In-flight retries will continue."                                         |
| Reveal-once dismiss            | "I've saved it"                                                                               | "I've saved it" _(kept — first-person + apostrophe is fine here)_                                    |
| KPI hint                       | "all green"                                                                                   | "no failures"                                                                                        |
| KPI hint                       | "inspect & replay"                                                                            | "inspect and replay"                                                                                 |
| Quarantine empty               | "Nothing in quarantine — all events drained cleanly."                                         | "Quarantine is empty. All events drained cleanly."                                                   |
| DLQ empty                      | "Outbox DLQ empty."                                                                           | "Outbox DLQ is empty."                                                                               |
| Invite hint                    | "they'll receive an email with a one-time link to set their password"                         | "They receive a one-time link to set their password."                                                |
| Last-invite subtitle           | "expires in 7 days · the user will receive an email shortly"                                  | "Expires in 7 days. Email is on its way."                                                            |
| Last-invite subtitle (no SMTP) | "no email provider configured · share this link with the user"                                | "No email provider configured. Share this link with the user."                                       |
| Org load error                 | "Failed to load org."                                                                         | "Couldn't load org."                                                                                 |
| KPI load error                 | "Failed to load KPIs."                                                                        | "Couldn't load KPIs."                                                                                |
| Lender data load error         | "Failed to load lender data."                                                                 | "Couldn't load lender data."                                                                         |
| Recon load error               | "Failed to load reconciliation snapshot."                                                     | "Couldn't load reconciliation snapshot."                                                             |
| Export error fallback          | "Export failed."                                                                              | "Couldn't export. Try again."                                                                        |
| MFA error fallback             | "Failed to issue token."                                                                      | "Couldn't issue the token. Try again."                                                               |
| Offboard error                 | "Failed to offboard."                                                                         | "Couldn't offboard. Try again."                                                                      |
| Invitation error               | "Failed to accept invitation"                                                                 | "Couldn't accept the invitation. Try again or request a fresh link."                                 |

---

## Adding new copy

1. Read this doc.
2. If your string is a common action label ("Cancel", "Save", "Try again"), use `lib/strings.ts`.
3. Run your draft past the principles. If it pads, apologises, exclaims, or hedges — cut.
4. When in doubt, shorter wins.
