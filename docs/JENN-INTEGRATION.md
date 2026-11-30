# Secretary Jenn

Jenn is a seventh real office agent with ID `jenn`, linked to the existing **Secretary Jenn** Codex chat `01a22a31-dc60-7601-8b09-be04257e19df`. Do not create or substitute another chat. Her primary brief is to prepare Pangea for public launch with Designer; secondary requests may cover water, food and break nudges. Joining the office does not start development, publish a product, enable subscriptions or schedule a reminder. Her existing chat instructions and the user's approvals continue to govern work.

The roster, prompt validator, activity validator, completion acknowledgements and fallback Manager assignment schema recognize `jenn`. The persistent Manager continues to receive its prompts through its original mapped chat. Fallback Manager plans remain limited to three assignments, with prerequisites handled before dependent work. A route in a workflow diagram does not send a message by itself.

## Configure the existing Mac service

1. Deploy the seventh-agent API/roster support before enabling its live snapshot. Older three-to-six-agent snapshots remain accepted; a missing Jenn entry stays offline in the UI.
2. Add one `jenn` entry to the existing ignored `.local/bridge.json`, preserving every other agent and all existing credentials/settings. Use the chat ID above and its actual local session JSONL path. Keep the file mode `0600`; never copy credentials or session contents into repository files.
3. Run `node scripts/install-bridge.mjs` from this checkout. It copies the updated telemetry/command/Manager/relay modules and config into the existing `~/Library/Application Support/RyanHQ` runtime, then restarts the same LaunchAgent. No second daemon or automation is needed. No storage migration is required for this roster addition.
4. Verify only the fresh heartbeat, seven distinct agent IDs, Jenn's lifecycle status and original chat mapping. Do not send a task merely to make her appear active. A priming turn completed before installation is idle/completed evidence, not new work; the initial avatar observation does not replay a celebration. Missing/unreadable session data remains offline.

Prompt dispatch continues to use the fixed `codex queue --thread … --message … --resume` path. A local journal prevents duplicate submission. Jenn replies are correlated only to her own mapped chat and the observed matching prompt, as for the other agents. The same office authentication, bridge bearer checks, approval boundaries and private storage apply.

`node scripts/bridge.mjs --dry-run` includes private final answers in its output. For verification, capture that output privately and report only IDs/status/timestamps/counts. Do not print or share the full snapshot. No new source polling, calendar writes or customer messages are part of this integration.
