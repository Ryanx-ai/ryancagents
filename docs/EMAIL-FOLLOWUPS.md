# Email follow-ups on the private board

The source is Outreach's explicit READY display projection. Readiness was confirmed before the adapter was run. The publisher still requires `ready: true` on every invocation; a partial or non-ready projection cannot replace the last good board.

The board displays Outreach's existing task schedule. It does not schedule, resume, send, cancel, or change an email task. A board acknowledgement is independent of the source task's completed/held state and survives source refreshes using a stable source-task identity.

## Source boundary

- Consume only the complete approved display projection whose envelope explicitly has `ready: true` after Outreach confirms readiness.
- Do not read the shared task database from the browser, create a polling worker, infer a schedule from contact identity, or calculate a new due date for an unknown/held task.
- A scheduled task requires an actual timezone-qualified `dueAt`. Held or proposed tasks can have `dueAt: null`; they remain visibly undated rather than appearing on today's date.
- Keep only the authorized display fields: stable task identity, company/contact display label, actual due time, source state, reason, and source-check provenance. Keep private SQLite keys, automation internals, and local paths out of rendered UI.
- A completed source task is labeled as completed by the source. It is not automatically marked Done on the board and is not evidence that any new send occurred.

## Display and persistence

Email follow-ups have a Mail icon/type and a separate peach/pink treatment. Dated items sort by the actual instant, with Singapore dates and times shown. Undated/on-hold items have their own clearly labeled section.

Calendar's existing 14-day coverage and source freshness remain unchanged. The upcoming list may show a later, explicitly dated email task without claiming that Google Calendar was checked for that later date. The Calendar picker continues to represent Calendar's verified range.

An optional email projection in the existing private board object has its own source observation and acknowledgement ledger. Calendar and manual-note writes preserve it through the existing conditional-write transaction. A complete successful email projection can replace only its own source rows; failed or partial source reads retain the previous projection and show its age.

Publishing uses a dedicated bridge-authenticated board endpoint, invoked once by the existing Outreach cycle. It has a private, bounded input, content coalescing and backoff; no new daemon or browser source query. The existing board GET and polling cadence deliver it to the dashboard.

## Producer and publisher contract

The accepted envelope is `schemaVersion: 1`, `ready: true`, `generatedAt`, `timezone: "Asia/Singapore"`, a bounded scope description, `readOnly: true`, `boardDoneCancelsSource: false`, and `tasks`. Each task carries `taskId`, `kind` (`followup_email` or `availability_review`), `company`, `contactDisplay`, nullable `dueAt`, `timezone`, `status` (`scheduled`, `proposed`, `held`, or `completed`), `reason`, `sourceCheckedAt`, an HTTPS `sourceRef`, `sourceScheduler` identity, `conditional: true`, and `boardDoneCancelsSource: false`.

At most 200 rows are accepted. Times require an explicit timezone, and a source check must be recent; the publisher does not restamp an old file. Scheduled rows must have a real due time. The identity join uses the source's stable task ID within the Outreach namespace, never company names or inferred contact matches. Raw scheduler keys and the producer's scope text are not included in browser notes. Safe source-email links are preserved.

```sh
node scripts/publish-followups.mjs --input /path/to/approved-projection.json --dry-run
node scripts/publish-followups.mjs --input /path/to/approved-projection.json
```

The dry run validates and prints counts only. The real invocation makes one `PUT /api/board/followups`, using the existing ignored bridge configuration. It never changes the producer file or reads SQLite. A separate ignored publication journal and process lock prevent duplicate overlapping publications, coalesce identical content for 15 minutes, and back off failed requests. No credential, company, contact, task text or source URL is printed. Call it after the existing Outreach cycle has refreshed its read-only projection, including cycles where sending is held but source checking remains authorized.

The board source becomes visibly stale after 25 minutes without a successful projection. Source-completed undated tasks remain available in Post-its for independent board review; they do not appear as upcoming pending tasks. Open held/proposed rows without dates remain in the agenda's Undated section. An availability-review row is explicitly a review, not an email send.

The optional `followups` storage field is readable alongside legacy board objects. Once populated, a server rollback must retain the updated reader: older strict readers reject unknown fields rather than overwrite them.

New clients request `GET /api/board?followups=1&day=…`. Without that opt-in, the response contains only Calendar/manual notes with their original string dates, so an older open browser does not encounter nullable email dates. The two representations have distinct validators; neither can produce a 304 for the other's body. Existing manual/Calendar mutations still return only their changed note, never the full new projection. The new email acknowledgement returns only the explicitly selected email note.

## Required verification

Test actual due-time ordering across timezone/date boundaries, null-date preservation, source-completed versus board-Done separation, stable acknowledgements across rescheduling, concurrent Calendar/manual/email writes, rejection of partial or non-ready projections, and unchanged Calendar coverage. Use synthetic contacts and dates in fixtures. Do not publish a real projection as a test.
