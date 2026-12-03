# Pipeline stage and company requests

This is a user-triggered, durable **Contact Map** edit queue. It uses the existing authenticated private office object, Mac relay and **Network / `contacts`** chat. It does not write the separate shared Sales Pipeline workbook, send customer messages or grant payment/scheduling authority. No new worker, model poller or connector is introduced.

## Browser contract

`POST /api/board/pipeline/edits` requires the current viewer session, same-origin request and BotID. Only these structured inputs are accepted:

```json
{"requestId":"20261203-00000000-0000-4000-8000-000000000001","kind":"stage","recordId":"existing-stable-id","expectedStage":"Quotation review","expectedSourceCheckedAt":"2026-12-03T06:00:00.000Z","stage":"Quotation"}
```

```json
{"requestId":"20261203-00000000-0000-4000-8000-000000000002","kind":"add_company","company":"Company name","contact":null,"email":null,"website":null,"stage":"Scheduled"}
```

Stages are exactly `Scheduled`, `Proposal`, `Negotiation`, `Quotation`, `Invoice`, `Handover`. Stage input's expected stage/check time must match the current published row. Source-owner verification on the Mac is an additional requirement before any source write. Another unfinished stage request for the same record is rejected. An ambiguous relay/reply alone keeps that protection; a trusted explicit `needs_review` source receipt closes the old attempt and permits a fresh user request. Network must not continue source writes after closing that attempt. The browser must retain the same request ID and identical payload after an uncertain HTTP response; retries return the original operation, not another model invocation. Optional company website must be HTTPS. Source deduplication and legal-entity identity remain Network's responsibility.

The readback operation includes `inputDigest`: SHA256 over the UTF-8 JSON of validated input with alphabetically sorted keys, no whitespace, optional add fields normalized to null. Python equivalent: `hashlib.sha256(json.dumps(input, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode('utf-8')).hexdigest()`. Record this digest in the native source execution journal; same ID with different input is a conflict.

Responses are `{ok:true,created,edit}`. The existing `/api/messages` viewer response includes `pipelineEdits`; use that existing polling flow, not another poller. Sanitized views contain request ID, kind, record ID, company, chosen stage, requested time, status, safe reason, source URL and `retryAllowed`. States are `queued`, `processing`, `needs_review`, `applied`. `retryAllowed` is true only after a trusted explicit review receipt closes the old attempt, not merely when dispatch is uncertain. A normal agent reply or marking its output done **cannot** turn a source request into applied.

## Offline and at-most-once behavior

The office CAS commits the durable operation and generated Network instruction together even when the Mac is offline. Unlike ordinary chat's one-hour command lifetime, a validated `pipeline-edit` request has no dispatch expiry. The existing relay must first successfully read the authenticated cloud queue; failed/offline reads do not invoke Network. Low-power runtime cadence determines when the Mac next checks. Manual operation processing still needs the Mac awake, online, paired and Codex available.

The server delivers these commands only to a relay advertising `X-Office-Pipeline-Edits: contact-map-v1`. Install the updated existing bridge through its normal installer before enabling UI delivery. Old bridges leave them queued. The relay's existing durable dispatch journal is at-most-once: a crash/timeout after attempting `codex queue` is **uncertain**, never replayed automatically. Review the original chat and native source before any manual reconciliation. A successful dispatch can be queued inside Codex; it is not evidence of a source write.

The compact private `office.pipelineEdits` ledger retains original IDs and receipt state across ordinary reviewed-chat expiry. Unresolved associated messages cannot be expired by the 30-day archive rule. Message bodies with an applied or explicit review receipt can expire under normal policy only after Ryan also marks their output done; their compact operation ledger prevents replay. Capacity is bounded at 1,000 operations and fails explicitly without eviction. No cancellation or reset endpoint is provided.

## Source owner and deterministic publication

Owner: existing Network chat / runtime `contacts`, Contact Map spreadsheet `18EkrmHEdCp-XMJt1r2Xp1POWAYsJYluzNaJY9brhWnM`. Exact sheet columns and source adapter are documented by Network; do not guess columns from these instructions. Existing Pipeline source owner supplies the deterministic private projection adapter so this operation does not wake a second agent just to publish display data.

For a request:

1. `node scripts/receipt-pipeline-edit.mjs --readback <requestId>` fetches the durable input and writes a restricted private readback under `.local/pipeline-edits/`. Before source mutation, inspect that operation, its receipt, exact identity and fresh native source values. If already applied, stop successfully. If delivery/source mutation is ambiguous, reconcile instead of replaying.
2. Fresh-read Contact Map, check expected source identity/stage, deduplicate additions and preserve other facts. Only perform the explicit user change and populate already-verified details. Unknown values remain unknown; stage changes alone never prove money paid, invoices issued or a programme handed over. Stop with a `needs_review` receipt for conflicts or unresolved identity.
3. After native source readback, run the agreed deterministic projection adapter, validate and publish using the existing `scripts/publish-pipeline.mjs`, then read it back. The changed row must have the requested exact six-value stage, stable record ID and a source entry:

```json
{"kind":"sheet","label":"Contact Map — user stage change","ref":"hq-pipeline-edit:<requestId>","url":"https://docs.google.com/spreadsheets/d/18EkrmHEdCp-XMJt1r2Xp1POWAYsJYluzNaJY9brhWnM/edit?gid=1702#gid=1702","checkedAt":"<native source readback ISO time>"}
```

4. Save a private receipt JSON and submit/read back it with `node scripts/receipt-pipeline-edit.mjs --input <private receipt JSON>`. The API accepts this only with existing bridge authentication. The applied receipt's revision, row ID, exact stage, source ref/URL/time must match actual current published HQ data. Stage edits must preserve the original row ID. Source time must be at/after the request. No bridge-reported text alone can mark applied.

```json
{"requestId":"<requestId>","status":"applied","reason":"Contact Map saved and HQ source readback confirmed.","recordId":"<published stable ID>","sourceUrl":"<exact published Contact Map URL>","sourceCheckedAt":"<exact source checkedAt>","publishedRevision":"<64-character published SHA256 revision>"}
```

```json
{"requestId":"<requestId>","status":"needs_review","reason":"The source stage changed before this request was applied. Review the current row."}
```

`--dry-run` validates an input without networking. CLI stdout prints only IDs/status/private readback location, not customer details or credentials. Receipt upload failure must not lead to repeating a source mutation. Retry the same receipt after checking readback; changed publication revisions need reconciliation. Applied receipts are terminal and idempotent.

## Scope and remaining limits

The server validates against published source evidence; it cannot independently read Google Sheets with the Mac's native connector. The Network owner must perform the source readback honestly before publication. Until the Mac successfully receives the request and that proof chain finishes, HQ keeps queued/processing/review status. An interrupted source write is not automatically retried. Source schedules, customer sends, financial transactions and public tethr remain unchanged.

## Installed private source components

Network owns the sibling `contact-map-user-edits/WORKER.md`, `run.mjs` and `source-executor.mjs`. The one-time append-only Contact Map J:O schema adds a separate six-choice Pipeline stage; the main sheet's outreach-status field is unchanged. `schema-readback.json` records the exact native migration comparison. Network's helper fetches the authenticated request itself, journals/arms exact native connector writes, verifies unchanged protected cells, and holds ambiguous writes for reconciliation. It is invoked by the existing Network chat, not a new background service.

Pipeline owns `../pipeline-agent/HQ-EDIT-CONTRACT.md` and `apply-contact-map-receipt.mjs`. After native verification it saves a single-account partial projection, preserving evidence stage and financial facts while attributing Ryan's selected stage. Use the immutable per-request projection path returned by that adapter with `scripts/publish-pipeline.mjs`, then run `--verify-publication` and submit its server receipt. Keep publication-only recovery separate from source mutation. Shared Sales Pipeline is read-only for this feature.

## Internal refresh

Refresh HQ in the dock or Settings wakes the four existing live-data pollers and tracks actual response receipts. It retains the in-memory sign-in, open chat and unsent text, and reports delayed or failed checks honestly. It does not reload JavaScript or change source check times. A browser/address-bar reload and session expiry still lock HQ; no token is stored in browser storage or a cookie.
