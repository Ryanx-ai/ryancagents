# Workflow builder research and implementation

Reviewed 27 November 2026 against official n8n, Make and Zapier documentation. This research concerns editor interactions. Ryan’s Office remains a dashboard for existing Codex chats; Sandbox is a browser-local practice canvas.

## What “create a node” means

There are two different jobs: adding an instance of an existing integration to a canvas, and implementing a new integration. n8n’s node-development guidance requires JavaScript/TypeScript, packaging, understanding its data model and testing. A card with a logo does not supply those capabilities. [n8n node development](https://docs.n8n.io/connect/create-nodes/overview.md)

Make describes modules by their actual API behavior: actions, searches, polling triggers, instant triggers and other specialized types. Zapier’s action implementation similarly combines input fields, API requests and structured outputs. Sandbox’s templates implement none of those execution contracts. [Make module development](https://developers.make.com/custom-apps-documentation/app-components/modules), [Zapier action development](https://docs.zapier.com/integrations/build/action)

## Editor patterns compared

| Product | Discovery and placement | Configuration | Relevant design choice |
| --- | --- | --- | --- |
| n8n | Search or browse from the initial step or a node’s add connector; choose a service and operation. | Open a node to inspect or change its parameters; rename, duplicate and delete are explicit operations. | Searchable app/action picker, contextual next-step control, separate inspector. |
| Make | Select an app, then an appropriate module type. Routers can be inserted between modules or appended with a plus control. | Module inputs are configured and, in a functioning scenario, mapped from prior output bundles. | Insert on an existing connection; distinguish a trigger, action, review and output. |
| Zapier | Search for an app and select its action event. The graph remains visible alongside the selected step’s sidebar. | Setup, Configure and Test are separate stages; publish changes the live workflow. | Keep discovery separate from example settings, preserve the canvas context and provide Undo. |

Sources: [n8n node controls](https://docs.n8n.io/build/understand-workflows/workflow-components/work-with-nodes.md), [Make module types](https://help.make.com/types-of-modules), [Make router placement](https://help.make.com/step-2-add-a-router), [Zapier action setup](https://help.zapier.com/hc/en-us/articles/8496257774221-Set-up-your-Zap-action), [Zapier editor](https://help.zapier.com/hc/en-us/articles/16722578092429-Use-the-editor-to-build-and-view-your-Zap-workflows).

n8n makes connections discoverable through output-to-input dragging. Its lines route real data; Sandbox uses the same spatial gesture only to describe a proposed sequence. A second, labeled From/To form supports users who cannot comfortably drag small handles. [n8n connections](https://docs.n8n.io/build/understand-workflows/workflow-components/connect-nodes-together.md)

Make’s mapping interface uses fields from actual module output bundles. There are no sampled execution outputs in this dashboard, so the implementation deliberately uses plain example settings rather than invented variables, successful test records or data mappings. [Make mapping](https://help.make.com/mapping)

Zapier’s Test action can perform the action in the connected application. A cosmetic test button would misrepresent what this dashboard can do. Sandbox therefore has no Test, Run, Publish, Connect account or credential controls. [Zapier action testing](https://help.zapier.com/hc/en-us/articles/8496257774221-Set-up-your-Zap-action)

## Implemented in Sandbox

1. **Discover.** Add step opens a focused, searchable picker. Browse All, Triggers, Apps or Flow tools; choose an app, then its action. Search matches app names, action names, descriptions and step types. The picker is a native modal with Escape, backdrop dismissal and focus restoration.
2. **Place.** A node-side plus adds a connected next step. If that node already has a successor, the new step creates another outgoing branch and preserves the existing one. A plus on a connection inserts a step between its endpoints. These are separate gestures because branching and insertion have different effects.
3. **Configure.** Selecting a step opens its name, template identity, example fields and notes. Fields are specific to the chosen action: for example, a draft email has an example recipient, subject and body. All valid edits save locally; a temporarily blank name keeps the last valid saved name and displays a message.
4. **Revise.** Duplicate copies a step’s settings under a new identity without duplicating connections. Delete removes incident connections. Undo restores a whole insertion, deletion, drag or grouped inspector edit. Clear canvas is also undoable during the current session.
5. **Connect.** Drag output to input, or use the From/To form. Self-connections are rejected, duplicate connections are a no-op, and cycles are permitted as diagrams. No branch condition is evaluated.

The base templates cover manual and scheduled starts; Gmail discovery, search, drafting and sending; Calendar availability and events; Sheets lookups and rows; contact research; a GHL contact update; a Codex brief; a Proposal Studio handoff; condition, wait, review and output steps. These names describe possible designs. GHL is explicitly unconnected; Codex templates do not call a model; Studio templates do not create a proposal; wait and schedule templates do not register timers.

## AI Agent diagram refinement

n8n distinguishes a cluster’s root node from sub-nodes that supply services or resources. Its functioning AI Agent connects a chat model and tools. This supports a clearer visual distinction than drawing every dependency as another sequential step. [n8n cluster nodes](https://docs.n8n.io/integrations/builtin/cluster-nodes), [n8n AI Agent](https://docs.n8n.io/integrations/builtin/cluster-nodes/root-nodes/n8n-nodes-langchain.agent)

Sandbox now starts new, unsaved canvases with a compact manual trigger → AI Agent → draft-email path. A circular Chat Model, a memory node and a smaller tool node sit below the agent. Dedicated bottom ports label Chat Model, Memory and Tool; solid lines indicate the main sequence and dashed curves indicate attachments. These shapes explain a proposed architecture; they do not indicate authentication, execution, stored conversations or a configured model. There are no success checks or simulated results.

The AI & tools picker adds seven diagram templates: AI Agent, Chat Model, Simple Memory, Custom Tool, Gmail lookup tool, Sheets lookup tool and Calendar tool. An attachment-port plus filters the picker to the matching role. Existing main-path next-step and insertion controls exclude attachment templates. The From/To form remains a keyboard alternative: selecting an attachment offers only AI Agent targets and chooses the matching port.

Graph version 1 is retained. Node roles derive from known template IDs rather than arbitrary imported role claims. Only attachment edges gain an optional `attachment` value. Validation requires matching model/memory/tool source roles and an AI Agent target, allows one model and one memory per agent, and permits multiple tools. These are intentionally bounded diagram rules, not a promise to reproduce every n8n execution feature. Attachment edges cannot be split by a main-path action. Removing an agent removes its edges but keeps orphaned attachment nodes available for reuse.

Saved diagrams are never replaced automatically. The AI example button appends a fresh six-node cluster and can be undone as one change; capacity failures leave the original graph untouched. The initial AI example refinement changed only the real guides' node styling. Their subsequent explicit route update is documented below; existing saved diagrams remain untouched.

## Real-agent route meanings

The seven guides now use explicit positions and typed routes from [`lib/workflow-graphs.ts`](../lib/workflow-graphs.ts), with stage details and evidence in [`lib/workflow-catalog.ts`](../lib/workflow-catalog.ts). These are explanatory maps of existing behavior, not executable workflows. Opening a Ryan card navigates to that worker's guide; it does not dispatch an assignment. Desktop connections and mobile route lists describe the same topology.

Manager connects to all six existing workers as eligible destinations for requested work. Status questions can return directly, and a queued handoff can be reported before workers finish. Static reported-result links mean available context, not a wait-for-all collector or automatic dependency scheduler. The three-assignment limit belongs to the unmapped Manager fallback, not a new rule for the persistent Manager chat.

Inbox branches among scheduling, opt-outs and unresolved meeting changes. Selected-meeting RSVP reminders retain their separate authorization and eligibility checks. Calendar-to-Blackboard is an independent read-only projection; acknowledging a board note does not change Calendar or resolve Scheduler attention. Network's reviewed/held research handoff does not release rejected rows. Outreach separately depicts the newer standing eligible-prospect cycle and its single unanswered follow-up after five Monday–Friday business days, alongside specifically released audiences. Both entry paths pass provider, shared-lease and fresh eligibility checks. A retained hold is not a resend instruction.

Proposal retains the review/refinement loop and explicit PDF export; no automatic Calendar-description intake or outbound send is implied. Designer retains validation/refinement and a reviewable handoff, with explicit authorized GitHub publishing, Vercel deployment and exact-revision/live-UI verification stages. See [the capability evidence and scope decisions](./workflow-capabilities.md) for the underlying local contracts.

Secretary Jenn’s later authorized Pangea demo work supersedes her initial priming-only hold. Her guide now includes scoped implementation, checks, existing release authority, GitHub commit/push, Vercel build/deploy, exact-revision/live-UI verification and Ryan review. Both publishing guides return push, deployment and verification issues to checks/fixes; no stage displays invented success. GitHub/Vercel links identify the respective repositories/projects and operations through Codex, not persistent authentication or new account grants. Optional Designer/Manager links still require scoped requests and stay static. Wellness nudges form a separate conversational branch, with no scheduled automation.

Motion remains an **agent-level activity signal**. Eligible internal paths move only when that agent is online and working with animation enabled; this does not identify the branch being executed. Handoff, reported-context and projection routes remain static. There is no per-node success state, external-delivery proof or connector-health check. Reduced motion disables animation. Existing chats, worker schedules, authorizations, APIs and dispatch behavior are unchanged by this diagram update.

## Boundaries and compatibility

The seven real-agent guides and the previous saved map are read-only. Users can inspect documented stages, tools, history and chat links. Dragging, connecting, reconnecting, renaming, deleting and saving changes to those maps are disabled. Legacy map data is read without rewriting it.

Eligible internal dotted connections move only when the bridge is online, the corresponding agent reports `working`, and animation is not paused. Reduced-motion preferences stop the animation. This signals agent-level activity; individual stage execution is unknown because the bridge has no per-node execution telemetry. Cross-agent links in the saved map remain still because no transfer is tracked. Sandbox’s edges are always static. In Demo mode, the existing runtime badge says `Demo` and displayed states/history are demo data; any working animation follows those simulated states and is not evidence of a live agent task.

Sandbox storage keeps the existing `ryan-workflow-sandbox-v1` key and graph version 1. Old generic nodes retain their exact label, kind, notes and geometry. New template nodes add optional `templateId` and allowlisted string `config` fields; they do not add execution state. Unknown versions, unsupported templates or corrupt saved data are preserved without being overwritten. Graphs remain bounded to 40 nodes, 80 edges and a serialized storage limit.

Insertion validates the entire new graph before committing it, so a capacity error cannot disconnect an existing graph. Undo stores local snapshots; the sandbox does not use dashboard APIs, cloud storage, account credentials, business-agent prompts or execution requests. Example settings are ordinary browser storage, so the inspector asks for sample data.

## Verification

The explicit real-agent route update passes ten contract tests for stage/position coverage, Manager's six destinations and non-blocking handoff, independent Inbox board projection, guarded research handoff, standing/scoped Outreach entry and single follow-up, Proposal/Designer review loops, Jenn’s scope/implementation/release gates and independent wellness branch, scoped project links, publishing/verification/failure routes, and static handoff/context/projection routes. An independent read-only source audit found no release-blocking mismatch. These tests and source checks do not execute business actions or verify live connector access.

The AI diagram refinement adds four regression cases for cluster append/save, matching attachment ports, slot limits, invalid role changes, separation of main paths and attachments, and atomic example failures. All 18 sandbox tests pass. Attachment-specific desktop/mobile browser verification remains a release check after the refinement.

`tests/workflow-sandbox.test.mjs` covers immutable editing, incident-edge cleanup, existing-v1 round trips, supported and rejected template settings, append versus insert behavior, atomic insertion failure at capacity, independent duplicate settings, bounds and storage preservation. All 14 tests pass. TypeScript and whitespace checks pass. Release browser checks passed for app/action selection, sample settings, search, edge insertion, duplicate/delete/undo, saved graph restoration, and the locked real-agent guide. The picker and canvas were checked at desktop width and 320px phone width. Activity motion is guarded by online + working + not paused, and reduced-motion CSS. No claim of per-step execution is made.

Release follow-up: desktop and320px phone browser checks passed for Prompt → Connect saving, optional customization, the AI example, model deletion/replacement, filtered Tool selection, and the keyboard attachment form. Existing saved canvas nodes survived the update.
