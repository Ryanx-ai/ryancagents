# Pipeline Ryan → private HQ tracker

Pipeline Ryan is the existing Proposal agent: runtime ID `proposal`, chat `01a2171e-4186-74d2-a950-e074cd6f060b`. Its history, seat and Proposal Studio remain intact. The tracker is a **read-only source projection**, not a quotation sender, invoice issuer, payment processor or programme booking system.

## Ownership and source coverage

The existing Pipeline agent owns the facts and private input artifact, using verified quotation files in `/Users/ryanc/Desktop/VI Quotations/` and the existing shared Sales Pipeline Ryan tab. It publishes after authorised user-directed updates and its existing/supported scheduled checks. Manager owns any automation setup and cadence; this code creates none. Manager created and natively verified the ACTIVE `pipeline-ryan-monday-wednesday-friday-review` heartbeat in the same Pipeline chat on 3 December 2026 at 14:14 SGT. It runs Monday, Wednesday and Friday at 09:00 Asia/Singapore (`RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;BYHOUR=9;BYMINUTE=0;BYSECOND=0`). The exact prompt, target, status and rule were read back; private receipt: `../manager-2026-12-03/pipeline-schedule-readback.json`. The first scheduled run has not yet been observed; the next scheduled slot is 4 December 2026 at 09:00 SGT. The unrelated 27 November migration remains paused.

Scheduled checks use changed sources where available, validate/publish/read back the projection, and return a short next-actions summary even when unchanged, as Ryan requested. This is distinct from silent unchanged publisher retries. Manual-send, prime-only and financial-submission restrictions remain in force; the schedule does not grant execution or sending authority.

Read only the necessary current source records, compare stable identities and retain evidence. Customer/company/contact fields are private. Keep snapshots in an ignored/restricted private folder, never in public assets or Git. No new connector grant, customer email, shared-sheet write, Calendar write or financial transaction is authorised by this display publisher.

The grid uses the existing authenticated board read and existing refresh loop. Manual Refresh reloads the **last published tracker**; it does not wake the Pipeline agent or read quotation files itself. When the Mac/app or source tools are unavailable, the last successful source time remains visible. Publication does not imply real-time synchronization.

## Snapshot contract

The TypeScript contract is exported from `lib/pipeline.d.mts`; the authoritative runtime validator is `validatePipelineSnapshot` in `lib/pipeline.mjs`.

```ts
type PipelineSnapshot = {
  schemaVersion: 1;
  generatedAt: string;       // actual artifact assembly time, ISO + timezone
  sourceCheckedAt: string;   // actual latest source check, not a wake timestamp
  sourceStatus: 'current' | 'partial';
  limitations: string[];
  records: PipelineRecord[];
};
type PipelineRecord = {
  id: string;               // stable source-owned identity, never row position
  company: string;
  contact: string | null;
  email: string | null;
  stage: string;            // human-readable factual lifecycle
  quote: {
    status: 'unknown' | 'draft' | 'review' | 'sent' | 'accepted' | 'declined' | 'superseded';
    reference: string | null;
    sentAt: string | null;
    followUpAt: string | null;
    tcv: number | null;
    customerPayable: number | null;
    currency: string | null;
  };
  invoice: {
    status: 'unknown' | 'not_issued' | 'draft' | 'issued' | 'part_paid' | 'paid' | 'cancelled';
    reference: string | null;
    dueAt: string | null;
    outstanding: number | null;
    currency: string | null;
  };
  nextAction: {text: string; owner: string | null; dueAt: string | null};
  details: string;
  sourceCheckedAt: string;
  sources: {
    kind: 'sheet' | 'file' | 'email' | 'user_report';
    label: string;
    ref: string;            // exact native/document reference; local path is text only
    url: string | null;     // safe HTTPS link, or null for local-only source
    checkedAt: string;
  }[];
};
```

All fields are required. Unknown values are `null`, not blank strings or zero. Amounts are finite, nonnegative numbers in an explicit three-letter currency whenever a numeric amount is present. Preserve a verified zero as zero; never invent it from missing data. Keep total contract value and customer payable distinct; describe GST/subsidy/amount-basis limitations in `details` or `limitations` when source interpretation is incomplete. The user's illustrative amounts must not become source facts.

The grid groups programme proposals and formal quotations under **Proposal / quotation**. A verified programme-proposal send may use `quote.sentAt` and `quote.status`, but `quote.reference` and `details` must explicitly identify it as a programme proposal. It does not establish a formal quotation or monetary value; planning estimates belong in details, not confirmed TCV/customer payable.

Quotation does not mean invoice; issued does not mean paid; zero outstanding does not automatically mark an invoice paid. Do not derive an invoice date or amount from a quotation. Status/date fields must reflect verified evidence. Review dates and next-action dates are display facts, not scheduled emails or appointments.

Dates may be `YYYY-MM-DD` or a complete ISO timestamp with explicit timezone; check timestamps require ISO seconds and timezone. Source timestamps must not exceed the record check time, which must not exceed the snapshot source check, which must not exceed assembly time. No future verification timestamps. Keep stable IDs (3–120 letters/digits/underscore/dot/colon/hyphen, beginning with a letter/digit), even if a Sheet row moves. Do not merge separate legal entities merely because a parent or contact is shared.

Bounds: 150 records, 384,000 input bytes, 8 source references per record, 12 limitation notes. Company/stage max240 characters, contact/email320, details4,000, next-action text1,500. Source label160/ref2,000; quotation/invoice reference160. No credentials, bank details, raw mail bodies or unrelated sensitive fields belong in the input. Additional keys are rejected.

## Complete, partial and failed checks

- `current` means the source owner verified **complete coverage for this tracker scope**. It replaces the source-owned Pipeline rows, including removing rows no longer in that scope. It never touches Opportunities, manual board notes, chats or their deletion/Done state.
- `partial` requires an explicit non-empty limitation. It upserts only fully checked included rows, retaining absent prior rows and their original record timestamps. Omit unread/unverified old rows instead of replacing their known values with null placeholders. A new partial record may have genuinely unknown fields with the limitation stated. The resulting grid remains labelled partial.
- A failed attempt uses a separate health input `{attemptedAt, error}` and leaves all prior source values, source check time and publication time intact. There must be a first published snapshot before error health can be stored; an unpublished tracker stays visibly empty until a source-backed snapshot exists.
- Older source checks/changed record facts and older failure attempts are rejected. Repeating the same snapshot is idempotent. A replay of an older successful snapshot cannot conceal a newer source failure. Corrupt storage fails closed and is not reset.

## Exact publisher commands

Run from `/Users/ryanc/Documents/ChatGPT/Vertical Institute/ryancagents`. Quote the actual private source filename; never print its content or the bridge credentials.

```sh
node scripts/publish-pipeline.mjs --input '/Users/ryanc/Documents/ChatGPT/Vertical Institute/pipeline-agent/pipeline-hq.json' --dry-run
node scripts/publish-pipeline.mjs --input '/Users/ryanc/Documents/ChatGPT/Vertical Institute/pipeline-agent/pipeline-hq.json'
node scripts/publish-pipeline.mjs --readback
```

Dry-run validates locally without reading bridge config or making network calls. Publication uses the existing scoped bridge key from `.local/bridge.json` (or the existing `OFFICE_BRIDGE_CONFIG` override), HTTPS only with redirects rejected. The script PUTs `/api/board/pipeline`, GETs an authenticated private readback, checks the accepted revision and exact input records, and then emits only a compact receipt. Do not claim success from file creation, dry-run or an HTTP attempt alone.

For a verified failed source attempt, write a concise private JSON containing an actual `attemptedAt` and a safe error reason (max500 characters), then:

```sh
node scripts/publish-pipeline.mjs --error-input '/absolute/private/pipeline-failure.json' --dry-run
node scripts/publish-pipeline.mjs --error-input '/absolute/private/pipeline-failure.json'
```

No arbitrary shell path or browser mutation endpoint is exposed. GET/PUT/POST on the publisher route require the bridge credential; authenticated viewers receive the projection through `/api/board`. There are no viewer financial-write methods. All responses are private/no-store.

Successful receipts are retained at ignored `.local/pipeline-sync/readback.json` and `last-publication.json` (directory0700, files0600). The public result includes revision, count, actual source check and status, not customer fields. Failure preserves recoverable source artifacts and the last good board. If the network response is ambiguous, retry the same snapshot or read back before claiming publication; never send or execute customer work as a retry side effect.

## Verification

Synthetic tests cover null versus zero, financial-state separation, strict timestamps/bounds/links, complete/partial behavior, failure retention, rollback prevention, idempotent publication, board CAS coexistence, anonymous/viewer rejection and publisher dry-run without credentials. The production owner must verify the deployed revision and source publication readback before announcing live data. No test sends mail, writes customer sources or executes a financial transaction.
