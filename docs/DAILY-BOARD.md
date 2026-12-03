# Daily board — 3 December 2026

The office quick view uses the existing authenticated board read. Its three shortcuts open Calendar, Active deals or Tasks. It adds no polling loop. The full Post-its view retains calendar, email follow-ups and manual notes.

The display clock defaults to Singapore. Device/Auto follows the browser's timezone and saves only that display preference locally. Calendar dates, source schedules and automatic office lighting remain Asia/Singapore. The clock stops ticking in hidden tabs and catches up on return.

## Manager tasks

`node scripts/publish-daily-tasks.mjs --input <private-daily-task-snapshot.json> --dry-run`

Remove `--dry-run` to publish explicitly through the existing configured bridge key. The endpoint is `PUT /api/board/tasks`; it accepts only a bounded snapshot prepared for the current Singapore date. Stable source IDs become ordinary editable private notes. Existing notes always win: republishing does not reset Done, overwrite edits or remove omitted tasks. Errors leave the whole list unchanged. Snapshot date/prepared time and Waiting status remain visible in note details.

This is manual snapshot publication, not live task synchronization. No automation or new worker was added. A future Manager briefing can explicitly reuse this publisher under its own authorization. Board Done never resolves an email, appointment, CRM record or send queue.

## Opportunities

Manual additions, field overrides and deletion markers live separately from the Manager snapshot in the existing private board object. Conditional storage updates and per-record versions reject conflicting saves. Deleted records do not reappear on a later snapshot. Edits retained after a source row disappears are labelled as prior-snapshot information. Source emails and CRM data are unchanged. Deletion currently has no in-product undo; stored deletion markers are retained.

## Deferred

No credit meter is shown: supported Codex usage data exists, but runtime synchronization through this Mac's current control socket could not be verified. No new poller, service or model call was added. Desktop feasibility only is recorded in `MAC-PACKAGING.md`; packaging and public development remain paused.
