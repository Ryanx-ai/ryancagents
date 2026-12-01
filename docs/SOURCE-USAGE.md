# Verified source-usage receipts

The browser Low power switch changes only local animation and idle polling. Source automation cadence is separate read-only evidence from Manager. It is not a spending cap or an automation control.

## Publication and privacy

Manager first changes and reads back the authorized source settings using supported automation controls. A local receipt can then be validated and published explicitly:

```sh
node scripts/publish-usage.mjs --input /path/to/verified-manager-receipt.json --dry-run
node scripts/publish-usage.mjs --input /path/to/verified-manager-receipt.json
```

The dry run validates locally and reports only mode, status, cadence and exception count. The real invocation makes one bounded, bridge-authenticated `PUT /api/board/usage`. It does not alter automations, start a worker, add polling, or modify the receipt. There is no automatic retry; reusing the same receipt is idempotent after a lost response. Run the publisher from the repository checkout with its helper dependencies, using the existing ignored bridge configuration. Do not copy it alone into an older installed runtime.

The local adapter accepts Manager's bounded readback envelope, validates its source-record shape, and strips automation names, IDs, thread IDs, RRULEs, scope text and operational instructions. It maps only known exception meanings to canonical codes. Unrecognized exceptions require explicit adapter review rather than silently disappearing. The authenticated API accepts only the normalized shape, never the richer source list.

The normalized `usage` field lives in the existing private board object:

- `schemaVersion: 1`, `mode: low_usage | normal`, `status: partial | verified`.
- Actual `appliedAt` and `verifiedAt` timestamps, with nullable `expiresAt` and `restoresAt`.
- `restorePolicy: manual`; a non-null `restoresAt` records an already verified normal-mode restoration, never a future instruction.
- `cadenceMinutes.outreach` and `.calendar`.
- Known exceptions: `calendar_unchanged`, `daily_briefing_unchanged`, `finite_followups_unchanged`, `manual_tasks_available`.

Updates are monotonic by verification and application time. Exact replay writes nothing; conflicting content at one verification time and older receipts fail without changing the board. Other board mutations preserve this optional field through the same CAS transaction. Browser note mutations cannot change it.

## Current partial low usage

The verified receipt reports Outreach at 45 minutes and Calendar at 15 minutes. Daily briefing, finite follow-up jobs and active manual work remain unchanged. This is **partial** low usage. Both expiry and restoration are null: there is no authorized automatic Monday restoration. Only a later verified Manager receipt can describe a normal-mode change.

Existing board reads expose only normalized metadata plus a derived `expired` flag. There is no extra HTTP or Blob read. An unexpired low-usage receipt gives Outreach freshness its verified interval plus ten minutes of grace (currently 55 minutes). Calendar keeps its existing 25-minute freshness limit, source error status and date checks. Old source timestamps are never refreshed by publishing usage metadata; already overdue evidence stays overdue.

When a receipt expires, it remains visible as historical partial/verified metadata, but its extended Outreach grace no longer applies. This does not assert that source automations were restored. Calendar remains unaffected. Minute-bucket board ETags include the receipt expiry deadline and current expiry phase, so even a same-minute expiry forces a fresh representation without a timer write or additional storage call.

## Compatibility and rollback

Legacy board objects without `usage` remain readable. Older browser clients ignore this optional metadata, keep the original Calendar/manual string-date representation unless they opt into follow-ups, and continue receiving individual-note mutation receipts. Old validator formats trigger a fresh response once; the follow-up representation boundary stays separate.

After first publication, server rollback must retain the updated board reader, which understands `usage`. Earlier strict readers fail closed on unknown stored fields. Do not delete the receipt to conceal it or roll back by overwriting the board. Publish a newer, accurately verified receipt when source settings change.
