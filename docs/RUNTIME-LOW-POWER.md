# Runtime low power

This is separate from browser Low power and Codex automation scheduling. No model, send authority, customer data, UI or connector permission changes.

## Manager command entrypoint

After Ryan says “Low Power mode On” or “Low Power mode Off”, Manager can run:

```sh
node '/Users/ryanc/Documents/ChatGPT/Vertical Institute/ryancagents/scripts/runtime-power-control.mjs' on
node '/Users/ryanc/Documents/ChatGPT/Vertical Institute/ryancagents/scripts/runtime-power-control.mjs' off
node '/Users/ryanc/Documents/ChatGPT/Vertical Institute/ryancagents/scripts/runtime-power-control.mjs' status
```

These are explicit local commands, not a new phrase-parsing agent. The policy lives in `~/Library/Application Support/RyanHQ/.local/runtime-power.json`, mode0600. First write captures the current fixed-code baseline; subsequent changes preserve it. Malformed policy files are not overwritten. The running bridge retains its last valid policy and reports a diagnostic. Local reads occur at most every5seconds; cloud cadence transitions take up to the previous30second wait. No restart is needed for mode changes. No automatic reset-date restoration.

Default working window: Monday–Friday09:00 inclusive to18:00 exclusive, Asia/Singapore. Policy weekdays(1–7), startHour and endHour are configurable and validated; no holiday calendar is assumed.

| Runtime operation | Standard / Off | Low / On |
|---|---|---|
| Queue check while active | 2s | 2s |
| Idle queue, working hours | 2s | 15s |
| Idle queue, nights/weekends | 2s | 30s |
| Local incremental log sampling | 1s | 1s active /5s idle |
| Changed snapshot minimum spacing | 3s | 3s active /5s idle |
| Unchanged snapshot heartbeat | 60s | 120s |

Active means recent observed work within2minutes or a pending delivery younger than10minutes. This prevents old stuck records forcing fast polling forever. Manual remote requests can take up to15/30seconds to be picked up from idle, then return to fast handling. Existing retry/backoff can increase delays on service failure. Offline work remains in the existing server queue; no new overnight queue or worker exists. Critical finite jobs and appointment actions are not controlled by this switch. Source automation schedules remain Manager-owned.

## Actual deterministic preflight and limits

Before a Codex invocation, the existing relay performs a conditional cloud queue GET, checks unchanged/revision state and filters actual pending message IDs. An unchanged response does no model work. Existing persisted dispatch IDs prevent replay; current history/reply reconciliation, one-hour ordinary request expiry, operational alert expiry and ambiguous-dispatch protection remain unchanged. Failed reads retain recoverable pending state.

This queue carries manual prompts and approved operational alerts; it is not a Gmail/Calendar background queue. These requests remain eligible after hours. The supported Codex heartbeat interface exposes no external connector precondition: putting “check for changes” in its prompt still wakes the model. True Gmail/Calendar delta gating would need a separately authorized connector-capable runtime and source cursors/deadline handling. It is not implemented or claimed here. Manager separately restricts automation schedules; source-owned durable queues retain background work.

The UI's existing150second bridge-presence threshold remains unchanged. Only successful publication advances the bridge timestamp; source timestamps are unchanged. `status` reports observed publication age and last observed queue success/failure, not a fabricated healthy timestamp. Failed publishing logs and backoff remain active. A304 saves response bytes, not necessarily hosting operations. No guaranteed spending cap or total percentage saving.

Off restores only the captured runtime cadences. It does not approve mass sends, resume development, resume Jenn, or modify automation schedules. Existing local archive backfill still runs on process restart, not on mode switches.

## Paired Mac control in HQ

The Low usage panel separates browser preferences, paired Mac runtime control and read-only automation schedules. Unlock HQ, choose **Check Mac**, then **Turn On/Off**. This uses the existing loopback listener on port 4175; it adds no worker. The signed request is limited to status/on/off, bound to the installation and browser origin, and expires after one minute. A signed response distinguishes saved from applied mode. Pending changes can take up to the current wait interval; use Check Mac again to verify. Last checked is an observation, not continuous health monitoring.

The control works only on the paired Mac. A phone or another computer cannot reach that Mac through its own loopback address and shows unavailable. Browser detection alone never confirms availability. Tickets require the authenticated viewer, same-origin request and bot check. Invalid, superseded and out-of-order requests cannot change policy; receipts cannot authorize Studio launch. No arbitrary shell command or path is accepted. CLI mode changes also supersede older browser requests.

Calendar's verified daily 00:00, 08:00, 12:00, 15:00 and 18:00 SGT checks apply with runtime On or Off. Neither runtime control changes app automations or resumes paused Jenn/public development.
