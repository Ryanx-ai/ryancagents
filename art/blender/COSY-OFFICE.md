# Cosy HQ — Bucky 1.0.2 — 2 December 2026

Native Blender 4.5.17 / Cycles scene. Ryan approved Jenn's cosy art direction,
then explicitly revised the layout to **four desks downstairs, two upstairs,
Manager's glass room on the left, and fullscreen without top/bottom bands**.
That later instruction supersedes the original ten-desk concept.

## Art and occupancy

Warm charcoal #373530, honey oak #b78851, walnut #67482e, aged brass #b58b4c and
olive upholstery #727653. Original procedural furniture, architecture, city and
materials; no downloaded models/textures or baked UI/characters. Existing HQ
fonts, translucent panels and original character assets stay.

Manager occupies the upper-left glass suite with books, fireplace, rug and
coffee table. Jenn idles in front of its couch using her existing idle/RBF and
wardrobe; no invented seated pose or walking. Designer has the upper-right desk,
with Research standing beside him. Inbox, Outreach, Network and Proposal each
have a downstairs desk. Exactly six desks and eight existing actors. No new
workers, chats, or vacant-desk actors are created.

## Reproduction

```sh
.local/tools/blender-4.5.17/Blender.app/Contents/MacOS/Blender \
  --background --factory-startup --disable-autoexec -t 4 --python-exit-code 1 \
  --python art/blender/render_cosy.py
node art/blender/publish_plates.mjs --source .local/cosy-six-renders --cosy
```

Append `-- --preview --output .local/cosy-six-preview` for 1100×800 previews;
`--day-only` / `--night-only` selects one mode. Final is 2200×1600, 24 adaptive
maximum samples, 6 minimum, denoised, four CPU threads. No online render service
or additional production model calls. Primitive and skyline helpers come from
`render_perspective.py`, which no longer renders on import.

`cosy-layout.json` is shared by the native scene and live overlays: desk/standing
anchors, feet y300/y600, clock, sign and blackboard. Camera is 45mm perspective,
horizon(550,100), distance 13.75. Blender checks desk/screen projection. Day/night
share geometry/camera/props; lighting/materials and the moon vary. Publisher
rejects preview dimensions, stale renders, layout mismatch and unequal geometry.
Editable .blend files and checksums are retained with the source.

Actual exterior sun/moon sources shine through real window apertures into a
bounded scattering volume. Frames, desks and slabs occlude light. Day has warm
window-grid patches; night has cool streaks with amber practicals/fireplace.
The transom is excluded from primary camera rays to avoid a distracting reflected
pendant in the frontal cutaway; its geometry remains.

## Fullscreen behavior and limits

Restores the established HQ 2D camera: full viewport height and width with a
1100px minimum horizontal map on narrow screens. The architecture adapts to
viewport aspect ratio; percentage anchors keep live monitors and actor feet
registered. Sprite proportions and hit targets use the existing independent
height-responsive sizing. There are no letterbox bands. Phones pan sideways;
very short screens retain both floors, smaller sprites and a lower dock.

This is pre-rendered 2.5D scenery, not interactive 3D navigation. Fire and window
streaks are static in each plate; the existing agents animate. Only the selected
immutable WebP is loaded. No new poller, Blob writes, model calls or client WebGL.
Low Power, independent motion, auth, source cadence and send permissions remain
unchanged. The named rework advances Bucky to 1.0.2 ALPHA; Settings can show the
update and existing draft/access-key protections remain.

## Provenance and rollback

Art-direction reference: Jenn's approved `ryan-hq-cosy-concept-v1.png`, SHA256
`5703dc0bcc9b735cfea61405824265f39cc1221bee0a4458534e40924ba5f4d5`, under
`pangea-office-art/concepts/2026-12-02-cosy-hq`. Six-desk/fullscreen revision is
Ryan's subsequent direct instruction. The earlier ten-desk candidate was not
shipped. Jenn's bounded six-desk visual review is in that concept directory.

Pre-remodel code, plates and Blender sources remain in Git at
`3c9380f4ebf9585fb1419979e45f4bdb78e784f7`. Revert this remodel as one unit to
restore previous scenery and registration. Do not revert earlier opportunities,
auth or backend changes.

## Validation before publication

- 466 automated tests passed; production build and TypeScript passed.
- Matched final geometry hash and 12 native desk/screen projection checks; maximum
  error 0.000113 logical pixels. Final WebPs 155,256 bytes day / 163,016 bytes night.
- Jenn reviewed revised six-desk previews and final daylight stair clearance.
  Both final PNGs were visually inspected; no old ten-desk render is published.
- Local browser fixture: 1440×900,390×844,320×740,844×390. Art bounds fill every
  viewport vertically and cover its width; phones retain horizontal pan. All
  eight actors, six monitors, original sprite size 112 and clear actor lanes.
- Final narrow-phone label bottom 593px versus dock top 604px; short-landscape
  label bottom 323.5px versus dock top 326px. Short-screen board stays above Jenn.
- Original Manager/Jenn chat targets, Research profile, day/night controls,
  blackboard/opportunities and Bucky 1.0.2 notes checked. Low Power with animations
  enabled checked. No console errors in the final browser check.
- Fixture data only; no client messages, calendar writes, tag edits or sends.
  API routes, agent model/mappings, board storage, bridge and motion preference
  controller are unchanged by this commit. Production asset readback follows
  the Git-triggered deployment.
