# Small office patch — 1 December 2026

## Research and branding

Connect the existing Research chat to one visible Research Ryan upstairs to Designer’s left. Reuse the standard Ryan artwork with a white lab-coat palette and original idle pose; no generated artwork or office changes. Preserve all existing chat mappings. Keep upstairs agents separated and restrict walking to non-overlapping ranges. The top-left identity uses the existing tethr mark and `Ryan's HQ`.

## Browser low power

The top-right control changes this browser only. On: ambient office motion pauses and idle activity/history reads slow from 10 to 60 seconds. Opening a chat restores 10-second activity/history checks. Manual sends still submit immediately; pending prompt replies keep the existing fast polling. Calendar/blackboard refresh and Jenn's local due timer stay unchanged to protect meeting and reminder visibility. Hidden-tab polling remains paused. The preference persists locally; no automatic Monday reset or spending-cap claim.

## Source automation status

A separate read-only section shows Manager's verified receipt: Outreach checks every 45 minutes; Scheduler remains every 15 minutes; daily briefing and finite follow-up jobs remain unchanged. Status is partial low usage, with a verification timestamp. The browser switch does not rewrite automations. Changes require Manager's supported automation controls and a new receipt.

Store only the normalized receipt in the existing private board state via a bridge-authorized publication endpoint. Return it through existing board reads; no new polling worker or read request. Existing clients remain compatible. Only Outreach freshness changes to its verified interval plus 10 minutes of grace (55 minutes); Calendar remains 25 minutes. Never change actual source/evidence timestamps, and show overdue/error data honestly. Null expiry/restoration is valid: there is no authorized automatic Monday restoration.

## Verification

Use targeted roster/queue/routing, source-status/freshness and browser polling checks, plus desktop/mobile visual checks. Publish using the existing Git/Vercel workflow, update the installed bridge mapping safely, and verify actual Research presence without sending test research work.
