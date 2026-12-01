# Ryan HQ

A full-screen, playable-feeling office for Ryan’s Codex agents. Built with Next.js, React Flow and private Vercel Blob storage. Live at [ryancagents.app](https://www.ryancagents.app).

## The office

- **Inbox Ryan** — incoming email and calendar scheduling.
- **Outreach Ryan** — outbound campaigns.
- **Network Ryan** — contact research, deduplication and Contact Map rows for Ryan’s review. GoHighLevel sync is not verified in this dashboard.
- **Proposal Ryan** — creates, edits and maintains proposals in the existing Proposal Agent chat and local Proposal Studio.
- **Manager Ryan** — black suit, white polo; summarizes reported work and delegates requested tasks to the appropriate existing Codex chats.
- **Designer Ryan** — glasses, brown overshirt and ivory tee; design and development in this dashboard’s original Codex chat.
- **Secretary Jenn** — prepares Pangea's public-launch brief with Designer, with water, food and break nudges when requested. Uses the existing Secretary Jenn chat; joining the office does not start development or schedule reminders.

The two-storey office has four occupied worker desks downstairs and two upstairs for Manager and Designer. Secretary Jenn joins the upstairs team at the center of the office. Its background is rendered from original Blender geometry, with matched day/night plates driven by the Singapore clock. Existing Ryan sprites stay unchanged; Jenn has her own dress and athleisure atlases with a hands-on-hips RBF default. See [Blender source and projection](art/blender/README.md). Both floors fit the viewport; narrower screens retain horizontal scrolling. Proposal Ryan uses the fourth downstairs desk and the original Proposal Agent chat (`01a2171e-4186-74d2-a950-e074cd6f060b`). Proposal Studio shortcuts launch the fixed editor on the paired Mac through a signed local handshake, then open `http://127.0.0.1:4174`. Studio stays local and is not hosted by Ryan HQ or accessible from a phone. See [launcher setup and restart behavior](docs/STUDIO-LAUNCHER.md).

Click a Ryan to open their chat. Idle Ryans wander; working Ryans return to their desks. `!` marks a reported error or request for input. A newly observed completion gets a six-second `yay!` burst, then the Ryan resumes walking, blinking, waving and looking around. A quiet star remains until **Mark done** is clicked. Old completions do not replay on page load, reconnect or polling. Reviews are saved privately and survive reloads. New work takes priority over an older review badge. Quiet `DONT_NOTIFY` automation heartbeats return the agent to idle without generating review items or replacing the last actionable result. `NOTIFY` heartbeat messages render their human-readable content. Working agents show concise progress captions such as “Debugging…” or “Publishing update”, derived locally from their visible commentary. Only fixed caption labels cross the bridge; private reasoning, raw commentary and tool arguments do not. Captions reset between tasks and fall back to activity categories when no recent progress label is available. This adds no model calls or extra polling.

Activity, workflow map, reviews and settings live behind floating icon buttons. Activity shows completed tasks and current attention items with the relevant agent; running-task, tool and start events stay out of this feed. The stats sheet opens to pending reviews, attention items, and shortcuts for services, agents, workflows, and activity. Each completion can be marked done independently; a Done tab keeps acknowledged items accessible. Current results include their own email, calendar, and document links. Older retained outputs open directly in the chat’s Archive view; the original Codex chat remains available. Agent replies render readable Markdown with safe links; workflow steps display local service logos. Demo mode is opt-in, visibly labelled, and cannot dispatch real work. Pause affects animation only. The office pans horizontally on narrow screens; avatar shortcuts select the appropriate Ryan. Drag shortcuts to reorder them, or focus an avatar and press Alt+Left/Right. The left toggle shows > when expanded to collapse to the first three, and < when collapsed to show all agents. Order and collapse are saved in this browser without changing seats or agent mappings.

**Workflows** opens an agent roster, a documented process map and an inspector for step inputs/outputs, review gates, tool/account scope and recent bridge activity. Inbox triage branches by request type; Manager status questions can bypass delegation; Proposal follows meeting notes → saved editable draft → review/refinement → explicitly requested PDF. The map identifies where work happens, without claiming per-step execution or connector health. Manager links to all seven existing workers, including Secretary Jenn and Research Ryan; each map has its own branches, holds, review gates and refinement routes. On phones these appear as readable cards with labeled outgoing routes. All existing agent maps are locked. The previous map remains in **Saved map**, read-only and using the same saved browser data. Internal dotted paths move only when the corresponding agent reports working, the bridge is online and motion is not paused; reduced-motion settings stop them. Cross-agent handoffs, reported-result routes and Blackboard projections stay static because live transfers are not observed. Chat prompts, including Manager assignments, remain the execution entry point. See [workflow evidence and limits](docs/workflow-capabilities.md).

The **+** in the loadout opens **Create an agent**: enter a prompt, then select requested connectors and save an inactive brief. Name, outfit and other customisations come afterward. New briefs have no generated workflow; existing manually authored workflows remain preserved. Drafts can be reopened, edited and exported/imported as JSON. They are stored only in this browser; they do not add office seats or register live workers. AI generation, connector verification and activation are explicitly unavailable. No new polling, model calls, account grants or customer sends occur. The [agent-creation contract](docs/agent-creation-contract.md) defines the requirements for a future authorized backend.

## Blackboard and workflow practice

The blackboard beside Manager opens private post-it notes for Today, Open and Done. Create a manual note, edit its date/details/color, and mark it done or reopen it. Saved notes are shared across authenticated devices, with version conflicts surfaced instead of silently replacing another edit. The dock also opens the board on phones.

Today’s primary work Calendar supplies read-only event notes through the existing Scheduler cycle. Done/Reopen only changes the board; it never cancels an event or resolves Scheduler attention. New/changed source content publishes during an eligible cycle; unchanged data publishes at most hourly. The board displays its source timestamp and stale/error state. GHL-to-Calendar propagation is not independently verified. Private source data stays outside Git and public assets. See [publisher contract](docs/BOARD-PUBLISHER.md) and [board API](docs/BOARD-CONTRACT.md).

**Sandbox** is the editable practice canvas: browse apps/actions, configure example fields, add or insert nodes, connect them, duplicate, delete and undo. It stays in this browser and has no execution or account access. The [iPaaS research](docs/IPAAS-RESEARCH.md) records the n8n, Make and Zapier patterns adopted and the capabilities still absent. [Designer voice input](docs/VOICE-FEASIBILITY.md) is an optional browser dictation trial in Designer’s chat: start, stop, review, use the text, then send. Other agents have no voice control. Browser support varies; no HQ audio upload or transcription API is configured.

Mac installation options and requirements are documented in [Mac packaging assessment](docs/MAC-PACKAGING.md). This is research only; no downloadable package has been built.

## Prompt and manager behavior

Enter sends a chat prompt; Shift+Enter adds a new line. Input-method composition and held Enter keys do not submit accidentally. The authenticated dashboard queues a message in private storage. The Mac bridge uses the installed `codex queue --thread … --message … --resume` command to submit it to the mapped original chat. **Queued in Codex** means the CLI accepted it; **Delivered** appears only when its exact prompt is observed in the session. A subsequent final answer appears as the reply. If Codex cannot resume automatically, open the linked original chat. Failed/ambiguous dispatch is never automatically retried. Unclaimed messages expire after one hour. Queue polling runs independently of receipt uploads. Complete relay HTTP requests, including response decoding, have a 20-second deadline; a rejected individual receipt is retained for later retry without blocking other updates. CLI failures retain safe diagnostic categories, and a failed-resume warning stays unconfirmed until the original chat is observed.

Manager Ryan is linked on this Mac to the persistent **Agent Manager** chat (`01a216eb-566e-7dd1-ab32-f5adc3c57f89`). Its `manager` entry in `.local/bridge.json` routes dashboard prompts to that chat and reads its activity and final replies. The same mapping is installed in the running Mac bridge. Requests in the manager chat govern any delegation. The HQ Manager chatbox starts with eight resource links, including VI Dashboard for quotations. Its expanded/collapsed state stays saved until the user changes it. Add a pinned link, or right-click/use its options button to edit or remove it; removal offers Undo. Custom pins and display preferences stay in this browser, open only on click and add no backend polling. Proposal Studio remains clearly labeled Local Mac, with an explicit launch action and manual fallback; the quotation dashboard does not replace it. These pins belong to Ryan HQ, not the native Codex chat UI.

Without a mapped manager chat, the fallback is an ephemeral, read-only Codex planner using the Mac’s existing sign-in. It sees the configured workers’ current status, latest final answer, recent activity categories, and its last five conversations. Summary requests produce no assignments. Explicit work requests can produce up to three assignments to the known workers, including Designer, Proposal and Secretary Jenn when configured. Dependent work queues only the prerequisite. Existing agents retain their own instructions and approval requirements. The manager does not continuously invent or start tasks.

The bridge keeps heartbeats running during manager planning. Manager replies and assignments appear in its chat. An interrupted or uncertain manager request is marked for attention rather than silently submitted again.

## Run locally

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:3000. Unlock first to use the dashboard, including demo. Copy `.env.example` to `.env.local` and supply secrets for live mode. Set `OFFICE_PERSONAL_KEY` to your separate personal credential. Viewer and bridge keys must be different random secrets; use at least 32 random bytes. Never commit these files.

## Live Mac bridge

Create `.local/bridge.json` with filesystem mode 0600 (add the manager chat mapping when available):

```json
{
  "url": "https://your-project.vercel.app",
  "bridgeKey": "same value as OFFICE_BRIDGE_KEY on Vercel",
  "codexPath": "/absolute/path/to/codex",
  "agents": [
    { "id": "scheduler", "threadId": "existing-codex-thread-id", "file": "/absolute/path/to/scheduler-session.jsonl" },
    { "id": "outreach", "threadId": "existing-codex-thread-id", "file": "/absolute/path/to/outreach-session.jsonl" },
    { "id": "contacts", "threadId": "existing-codex-thread-id", "file": "/absolute/path/to/contacts-session.jsonl" },
    { "id": "manager", "threadId": "existing-codex-thread-id", "file": "/absolute/path/to/manager-session.jsonl" },
    { "id": "designer", "threadId": "existing-codex-thread-id", "file": "/absolute/path/to/designer-session.jsonl" },
    { "id": "proposal", "threadId": "existing-codex-thread-id", "file": "/absolute/path/to/proposal-session.jsonl" },
    { "id": "jenn", "threadId": "01a22a31-dc60-7601-8b09-be04257e19df", "file": "/absolute/path/to/jenn-session.jsonl" },
    { "id": "research", "threadId": "01a22cb5-b165-7ee2-8087-21fcc674d990", "file": "/absolute/path/to/research-session.jsonl" }
  ]
}
```

```sh
npm run bridge
node scripts/bridge.mjs --once
node scripts/install-bridge.mjs
```

The bridge reads only the configured agent JSONL files, initially up to 4 MiB from each tail, then incrementally. It samples session logs every second and checks the prompt queue every two seconds, publishes changed state at most once every three seconds, and retains a sixty-second heartbeat when nothing changes. The dashboard refreshes activity every ten seconds and polls messages every 1.5 seconds while a reply is pending (ten seconds idle). Hidden tabs suspend network polling. Unchanged reads use ETags and return body-free 304 responses. Storage failures use bounded exponential backoff and honor Retry-After; recovery restores normal polling. Latest 100 activity events are retained. A missing file becomes offline. A working session without a categorized event for ten minutes is labelled waiting (an inference). Heartbeats older than 150 seconds mark the bridge offline. The Mac must be awake, online and signed into Codex. New/forked chats require updating the mapping.

For Research Ryan’s eighth-agent mapping, see [Research integration](docs/RESEARCH-INTEGRATION.md). For Jenn's mapping and the safe rollout order, see [Secretary Jenn integration](docs/JENN-INTEGRATION.md). Older three-to-seven-agent snapshots remain valid while the Mac service is updated; absent agents remain offline instead of being shown as working.

**Data boundary:** activity labels are fixed categories. Dashboard prompts, replies, manager assignments and final agent outputs are stored privately on Vercel. The activity snapshot remains a bounded preview; durable chat history retains the full normalized final output. Raw tool arguments/results, reasoning and full session files are never uploaded. The public shell contains no real activity. The recent transcript shows the latest 20 messages across the whole office, counting each prompt and output. Older messages remain accessible in Archive. Archived messages expire 30 days after their timestamp only after their task is marked done; unfinished tasks and in-flight requests retain their prompt and output until explicit review. Each task has its own acknowledgement: marking one done leaves every other unfinished task highlighted. Legacy pre-migration objects remain untouched. Local dispatch journals remain on the Mac. `--dry-run` prints the private snapshot, including final answers; do not share its output.

Sent dashboard prompts have independent Collapse and Hide controls. Hidden prompts retain a Show prompt control; neither action deletes the prompt or its output. Only message IDs and display preferences are stored in the browser. Refresh still locks the office, and unlocking reloads private history from the server.

### Installed service

LaunchAgent `com.ryanc.agent-office` starts at login and restarts after failure. Its plist is `~/Library/LaunchAgents/com.ryanc.agent-office.plist`; runtime, config and logs are under `~/Library/Application Support/RyanHQ/`. Re-run the installer after updating bridge code/config. The runtime lives outside Documents to avoid macOS background-process restrictions.

```sh
launchctl print gui/$(id -u)/com.ryanc.agent-office
launchctl bootout gui/$(id -u)/com.ryanc.agent-office
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.ryanc.agent-office.plist
```

Unlock with `.local/access-key.txt` on this Mac. Every page load or refresh starts frozen and requires **both** the office key and personal key. The UI stores its signed session token only in React memory, never cookies or browser storage, and the token expires after eight hours. Legacy cookies no longer authorize APIs. Rotate either `OFFICE_ACCESS_KEY` or `OFFICE_PERSONAL_KEY` to invalidate tokens. The configured keys are required; missing configuration fails closed.

## Deploy

1. Connect this GitHub repository to Vercel as a Next.js project.
2. Create a **private** Vercel Blob store and connect it.
3. Set `OFFICE_ACCESS_KEY`, `OFFICE_PERSONAL_KEY` and `OFFICE_BRIDGE_KEY`; Vercel supplies `BLOB_READ_WRITE_TOKEN`.
4. Push production code and configure/install the Mac bridge.

All activity, messages and reviews require authentication and use `private, no-store` responses. Viewer writes check same-origin. Bridge ingest, receipts and manager assignment writes require a separate bearer key. Message IDs make retries idempotent; a local journal prevents duplicate CLI dispatch after a restart. Credentials, `.local`, `.env.local` and session files are excluded from Git.

## Verification

```sh
npm test
npm run build
```

Tests cover telemetry validation, review/completion states, bounded prompts, literal CLI arguments, duplicate/restarted/ambiguous dispatch, reply correlation, expired work, nonblocking summaries, manager assignment routing and concurrent journal persistence. Browser checks cover desktop/mobile office, floating panels, attention, review and manager chat. Real campaign/email/CRM mutations are not used as test fixtures.

See [research](docs/RESEARCH.md) and [asset provenance](docs/ASSETS.md). No MapleStory assets or Agent Quest code are copied.

## Bot protection

Vercel BotID Basic protects unlock, prompt submission and review writes. Browser instrumentation starts before hydration; server checks reject bots and fail closed when verification is unavailable. Both credentials are still required after a successful check. The separate bearer-authenticated Mac bridge retains machine access. Basic is the free tier; OIDC is enabled on the Vercel project. Local development follows BotID’s documented development behavior and is not evidence of a production bot check.

[Official BotID setup](https://vercel.com/docs/botid/get-started).

## Prompt latency

Prompt pickup, local log observation, receipts and snapshot uploads run independently. A 500ms receipt loop sends only dirty status changes, with one flush batch in flight at a time. Queue checks read the known private `office/state-v2.json` object with a conditional ETag; unchanged reads have no body. Queue membership and its revision commit atomically. Recovery uses the same object and never scans Blob listings. Receipts record Mac pickup, CLI queue acceptance, observed delivery and final-reply timestamps, separating transport delay from Codex generation time.

## Storage and migration

Commands, receipts and review acknowledgements share an authoritative private state object. ETag compare-and-swap writes merge concurrent updates, so one request cannot silently overwrite another. Routine APIs and bridge loops perform no Blob LIST operations. Missing/corrupt storage fails visibly and does not create an empty replacement.

The history update extends the existing v2 state with a completion archive, without replacing the prompt queue or acknowledgements. The upgraded Mac bridge imports final `task_complete` outputs from the configured chats, including requests for input but excluding quiet `DONT_NOTIFY` heartbeats. Import progress is checkpointed locally. Archive uploads happen for new or recovered outputs; unchanged activity heartbeats do not write the archive. Recovery is limited to the session files still available on the configured Mac. Previously deleted prompts and unavailable session files cannot be recreated.

The private state has an explicit 8 MiB capacity limit. Reviewed archive messages older than 30 days are eligible for expiry; the latest 20 messages and unfinished work are protected. Reaching the capacity limit returns an error and preserves protected records. A future storage migration is required before exceeding that limit. Prompt receipts are linked to outputs by their observed completion timestamp, not by similar text or proximity in time. Compact acknowledgement/expiry records prevent a bridge restart from restoring expired archive bodies.

For an existing v1 deployment, stop the old bridge, deploy the new API, then run `node --env-file=PATH_TO_PRIVATE_ENV scripts/migrate-storage.mjs --apply`. This is the only listing-based import. It copies recent legacy messages/receipts and all acknowledgements, creates the new object only when absent, verifies it, and preserves old objects. Re-running is a read-only check. Then reinstall the bridge. `scripts/verify-storage-cas.mjs` checks provider concurrency and conditional-read behavior using an isolated temporary object, never the real queue.

## Spending alerts

Ryan HQ has a native Vercel project usage budget of **US$10**, with notifications at **US$5, US$7.50 and US$10**. Project budgets measure usage before credits, separately from the Pro subscription. Automatic project pause is disabled; the existing team budget remains unchanged.

Vercel posts signed `budget.reached` events to `/api/spending`. Set the sensitive `OFFICE_SPENDING_WEBHOOK_SECRET` to the webhook secret in production. The endpoint verifies raw-body HMAC-SHA1, project/team scope, timestamps and bounded numeric values before queuing a deterministic Manager message. Duplicate events reuse the existing command. Alerts remain deliverable for seven days if the Mac is offline. Manager is asked to summarize the alert and suggest reductions; changing plans, budgets, credentials or availability requires a separate user request. The Mac must be awake for Manager to respond; native Vercel notifications remain independent.

[Official Vercel spend management documentation](https://vercel.com/docs/spend-management).

### Live updates and named releases

The visible office keeps agent history/reviews and calendar post-its current without a page reload. History and review flags share one conditional API read; focus/reconnect wakes single-flight polling and hidden tabs pause polling/ambient timers. The Calendar source still uses the existing 15-minute Scheduler cycle. The office checks the published board every two minutes, or every 30 seconds while the board is open; source checks older than 25 minutes are flagged. A sleeping Mac, failed source read or delayed Scheduler can leave meetings stale—use the original Google Calendar for time-critical confirmation.

Settings displays **Bucky 1.0.1 (ALPHA)**. `lib/release.mjs` is the named-release version: increment it only for a designated substantial release/rework. Minor fixes keep the same version. The existing activity response (including 304) advertises the version; there is no new version polling worker, Blob read, or forced reload. A newer named version offers **Load update** in Settings, blocked while any agent draft, voice capture or pending action remains. Loading it uses the normal two-key sign-in again.
