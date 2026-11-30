# Office update — 30 November 2026

## Calendar and responsiveness

Released in b9f5400: visible office refreshes the board every two minutes, accelerated to 30 seconds while open, with focus/reconnect catch-up and hidden-tab pauses. Source freshness is shown separately: the existing Scheduler reads Calendar about every 15 minutes while the Mac is available. This is not instant Google push. Existing evidence places the John meeting in the source before 15:00; the exact earlier user-visible gap is unestablished.

Removed the redundant review polling request, memoized stable scene inputs, bounded coloured atlas cache, and paginated archived rows without limiting bulk acknowledgement or deleting unfinished work. Settings show named Bucky releases; loading is explicit and preserves the two-key sign-in requirement. Small fixes do not trigger automatic reload.

## Designer images

Up to four still PNG/JPEG/WebP files, 3 MiB each, can be selected, dropped or pasted into Designer's composer. Previews can be removed/retried; history images load only when opened. Private files are verified and downloaded by the existing Mac bridge, then referenced in the existing Codex queue prompt with an explicit inspect instruction. This is not native multimodal queue input. See IMAGE-ATTACHMENTS.md for the contract and retention.

A lost POST receipt is reconciled with authenticated history. Edited text and another agent's pending request survive that reconciliation. No automatic resend after ambiguous Codex dispatch.

## Jenn

Durable exact-time reminders use Singapore time with create, cancel and acknowledge. They appear while HQ is open and visible; overdue reminders remain on return. There is no closed-browser/OS push and no execution of the reminder text. Separate Codex-chat nudges remain separate.

Athleisure uses a charcoal sports bra and plum leggings. Dress artwork is preserved. Both outfits have dedicated eight-frame walking atlases; reduced-motion and paused states remain still.

## Follow-ups

The blackboard consumes Outreach's complete READY projection through its existing cycle. Scheduled email dates, availability reviews, undated holds and source completions remain distinct. Peach Mail labels distinguish them from Calendar meetings. Board Done acknowledges only the display; it cannot send, cancel or reschedule the source task. Old open clients receive the legacy Calendar/manual representation until reloaded. See EMAIL-FOLLOWUPS.md for publication and rollback compatibility.

## Verification

Full suite: 434 tests passed at concurrency four, including the final reminder controls. Production build passed. Isolated tests cover upload validation, queue capability gates, delivery integrity, draft recovery, reminder auth/CAS/time conversion, source projection/old-client compatibility, and existing bridge lifecycle behavior. Browser checks passed desktop and390px layouts, image upload/preview/send/history, Jenn reminder create/cancel, separate review/hold follow-up labels, and fixed month placement. They use synthetic local data without real sends. Production release receipt and final test count are reported separately after deployment.

The shared tethr favicon uses the supplied original HUDL geometry. SVG and Apple icon match the verified handoff. ICO PNG entries were converted to RGBA for Next image decoding, without redesigning their pixels; Ryan HQ title remains unchanged.
