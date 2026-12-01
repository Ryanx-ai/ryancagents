# Research Ryan

Research Ryan is the eighth real HQ agent, ID `research`, mapped to the existing Research chat `01a22cb5-b165-7ee2-8087-21fcc674d990`. The existing brief concerns industry shifts, nostalgia revival, AI disruption and Singapore comparisons, with sourced findings reported to Manager. This integration creates no chat, recurring worker or research task.

Research uses public primary sources, retains dates and definitions, and distinguishes evidence from inference. Missing or conflicting evidence remains visible. Adding the role grants no customer sends, contact-map writes or private-account access. A recommendation is not authorization for downstream work. The workflow and Rules tab describe these boundaries; static Manager handoff links do not dispatch messages or implement automatic result collection.

The roster, prompt validator, telemetry, durable outputs, individual and bulk reviews, and fallback Manager schema recognize `research`. Manager's fallback still permits at most three requested assignments and resolves prerequisites first. Existing chat instructions and user authorization govern execution. The other seven IDs and chat mappings are unchanged.

## Position and wardrobe

Research is stationary upstairs, immediately left of Designer. The standard Ryan atlas is reused with a white jacket, muted teal shirt and charcoal trousers. The original idle pose is used unchanged. His caption sits below his nameplate to clear the clock. The sprite remains selectable, with real status, progress and review indicators. Wardrobe can override the colors and Reset restores this default. Research, Designer and Jenn are spaced at 55%, 72% and 89%. Manager and worker desk anchors are unchanged; bounded walking ranges keep actors and captions apart.

## Existing bridge rollout

1. Deploy eighth-agent server support first. Older three-to-seven-agent snapshots remain valid; a missing Research row stays offline.
2. Append exactly one agent object to the existing private bridge configuration, preserving every other entry and setting:

   ```json
   {"id":"research","threadId":"01a22cb5-b165-7ee2-8087-21fcc674d990","file":"/absolute/path/to/existing-research-session.jsonl"}
   ```

   Resolve the actual local session filename from that chat ID. Do not create another chat, replace another mapping, or commit runtime configuration/session content. Preserve mode `0600`.
3. Run the existing `scripts/install-bridge.mjs` after deployment is ready. Its manifest already copies the changed telemetry, command, completion, archive, Manager and prompt-relay modules. No new runtime import, storage migration, worker or polling interval is needed.
4. Check the fresh eight-ID heartbeat, original Research thread mapping and observed lifecycle metadata without printing private results. Do not send a task just to produce a working animation. Existing history is archived through the current completion pipeline; ordinary authentication, exact receipts, review independence and retention apply.

Tests use synthetic records and injected dispatch only. A passing fixture proves routing/validation behavior, not a live prompt delivery. Live installation and heartbeat verification are a separate release step.
