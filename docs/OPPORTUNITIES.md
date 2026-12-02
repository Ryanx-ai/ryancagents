# Blackboard opportunities

Today To do keeps the existing Post-its and Calendar. Active opportunities defaults to active_direct plus active_joint; outcome checks, referrals, deferred accounts and verification holds are separate views. This is a Manager snapshot, not a live CRM connection or authority to send. The date, source cutoff and per-record qualifications remain visible. Reload fetches the existing published snapshot only.

## Private publication

After Manager confirms the source is ready, from this checkout:

```sh
node scripts/publish-opportunities.mjs --input ../manager-2026-12-02/ACTIVE-LEADS.json --dry-run
node scripts/publish-opportunities.mjs --input ../manager-2026-12-02/ACTIVE-LEADS.json
```

No new automation, worker or model invocation. Future publication is explicit; no unattended source refresh was installed. The adapter projects only display fields and approved Google source links, omitting local artifact paths, raw evidence and extra fields. Data is stored in the existing private board object and is available only through authenticated reads. No customer records are committed or bundled. The source date/cutoff describe evidence freshness; artifactModifiedAt orders source file revisions and publishedAt describes publication, neither substitutes for a new source read.

Stable IDs hash trimmed, lowercase account identity rather than ordinal source IDs or sheet rows. Renaming or merging an account needs an explicit identity migration to carry its tags; reorderings preserve them. The 100-record projection and 500 retained tag identities are bounded and fail closed at capacity. Current input distinguishes HFG's scoping approach and local draft from delivery of a completed proposal.

Star (priority) and Bell (needs my attention) are manual board-only tags, initially off. They do not send, schedule, create notifications, resolve tasks or write the CRM. Per-record versions and existing Blob compare-and-swap retries preserve unrelated board updates and detect stale conflicting tags. Identical retries are idempotent; source replacement preserves tags. Failed writes are reported, never shown as saved. Private tags are shared across devices after their existing board refresh; offline devices cannot save them.

Browser PATCH requires viewer authentication, same origin and BotID. PUT publication is restricted to the existing bridge credential. Rollback must retain the board reader accepting the optional opportunities field; do not deploy an older strict reader after first publication.

## Workspace preview

The top-left menu always labels Ryan’s HQ as current. New Workspace is a coming-soon preview only. It creates no workspace, storage, isolation, auth scope or worker. Escape/outside click dismiss the menu.
