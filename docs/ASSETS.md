# Character assets

`public/assets/maple-ryan.png` is Ryan’s supplied Maple Ryan pet atlas, preserved in its original 1536×2288 layout (8 columns, 11 rows, 192×208 cells).

`public/assets/manager-ryan-sheet.png` is the matching Manager Ryan costume atlas, created with the built-in OpenAI image generation edit tool on 26 November 2026. The original atlas was the sole edit reference. The generated alpha PNG was normalized with nearest-neighbor sampling to the same 1536×2288 runtime grid. Both characters share one sprite renderer, identical frame dimensions, scale, timing and state-to-row mappings. No separate bobbing or stretched manager image is used.

`public/assets/designer-ryan.png` is Designer Ryan’s costume atlas, created with the built-in OpenAI image generation edit tool on 26 November 2026. The clean original Maple Ryan atlas was the sole reference for the final edit: dark round glasses, a brown open overshirt, an ivory tee, charcoal trousers, and dark shoes. The selected generated source is `exec-37649921-5f40-424a-a5ac-26dfc48f7c67.png`. Earlier cleanup variants were discarded because the final edit matched the original poses and proportions more closely when composited against the office background.

The 73 generated frames were registered independently with Sharp to the original atlas: nearest-neighbor scaling to each original frame’s visible height, matching its top edge and horizontal center within half a pixel. Visible height differs by at most one pixel after resampling. The resulting PNG is 1536×2288 RGBA, with 192×208 cells and 15 fully transparent unused cells. No frame overflow, missing frames, or opaque red/green edge artifacts were found. The generated RGBA is retained within the registered frame crops; near-transparent RGB edge pixels were not repainted or recolored. Composite previews on the office background showed no visible colored fringe. Designer Ryan uses the same renderer, animation timing, frame counts, and state mapping as the other Ryans.

## Animation layout

| Row | Animation | Frames |
| --- | --- | --- |
| 0 | Idle / blink | 6 |
| 1 | Walk right | 8 |
| 2 | Walk left | 8 |
| 3 | Wave | 4 |
| 4 | Jump / celebrate | 5 |
| 5 | Error | 8 |
| 6 | Waiting / attention | 6 |
| 7 | Working | 6 |
| 8 | Review | 6 |
| 9 | Look up | 8 |
| 10 | Look down | 8 |

## Manager generation prompt

Use case: precise-object-edit. Edit target: supplied transparent Maple Ryan animation sprite atlas. Create Manager Ryan's COMPLETE animation sprite sheet by changing ONLY the clothing in EVERY EXISTING FRAME: black suit jacket and black trousers, WHITE POLO with a small open polo collar underneath, black shoes. Preserve the original character's EXACT head/body/limb proportions, face identity, hair, skin, expressions, pose sequence, pixel style, outline, positioning and size in EVERY frame. Do not make him taller or thinner. Do not make a new standalone character. This is a registered costume-swap atlas for a game: exact same canvas 1536 x 2288 pixels, exact same 8 columns by 11 rows, 192 x 208 pixel cell grid with no gaps. Preserve every original blank transparent cell and unused column. Preserve original transparent padding in each cell and all motion/effects. Rows in order: 0 idle/blink 6 frames; 1 walk right 8; 2 walk left 8; 3 wave 4; 4 jump/celebrate 5; 5 error 8; 6 waiting 6; 7 active working 6; 8 review 6; 9 look upward 8; 10 look downward 8. The source is the layout master: do not reorder, add, drop or shift frames. True alpha transparent background. No text, no grid lines, no extra props, no shadows outside sprites. Modify clothing colors and polo only; everything else must remain registered to source.

## Designer generation prompt

Use case: precise-object-edit. This reference is the CLEAN ORIGINAL Maple Ryan transparent animation atlas, the exact registration and appearance master. Make Designer Ryan by modifying ONLY two things in ALL 73 EXISTING frames: (1) add simple thin dark round spectacles following the eyes in each expression, (2) recolor the gray jacket into a warm medium-brown open overshirt, dark shirt into ivory tee, keep charcoal trousers and dark shoes. Everything else MUST be copied precisely: identical original head/body proportions, body height and width, jaw shape, smile, hair silhouette, warm skin, pixel-art rendering, poses, frame locations, and animation effects. Do not enlarge the head, shrink the body, round the character, smooth the artwork, or invent a different chibi character. This is a costume-and-eyewear edit of an existing game asset. EXACTLY 8 columns and 11 rows; rows have 6,8,8,4,5,8,6,6,6,8,8 active frames respectively. Preserve all remaining cells completely empty. Maintain 1536×2288 canvas and 192×208 cell boundaries. No labels, no visible grids, no margins changes. True transparent alpha outside each sprite, clean dark contour edges. Keep the original white/violet/gold ring effects only in the working row. No red/green pixels, no colorful speckles, no shoulder patches or shoulder triangles. No glow except the existing working ring. Each sprite must have a pristine clean alpha silhouette without stray pixels. Faithfully reproduce the original atlas and change only glasses, overshirt brown, and tee ivory.

The office background is rendered from original Blender geometry, with live SVG overlays. The look references side-view platformers and a warm Singapore office, without importing commercial game assets.

## Runtime wardrobe template

Workers share the original `maple-ryan.png` proportions and all eleven animation rows. Manager and Designer retain their registered suit and glasses/overshirt atlases. `lib/sprite-colors.mjs` describes per-pose clothing regions and material colors; the client recolors jacket, shirt and trousers while retaining alpha, shading and original head pixels. Original palette selections preserve the source pixels. These are runtime variations; the source PNGs are unchanged.

Wardrobe choices are local to this browser, keyed by the real agent ID. The character card opens Wardrobe; preview poses do not change live activity. Draft characters can carry an optional palette through the existing draft JSON contract. Static portraits use a single animation frame; moving office sprites reuse cached full sheets. New costumes should be registered to the same 8-column / 11-row, 192×208-cell layout and checked in every pose before expanding the material regions.


## Secretary Jenn

Jenn has separate dress and athleisure atlases at `public/assets/jenn-dress.png` and `public/assets/jenn-athleisure.png`, generated with the built-in image tool on 30 November 2026 from Ryan’s supplied Jenn reference and the existing Ryan atlas. Both contain all 73 frames across the same eleven animation roles above. Her default is hands on hips with an unimpressed RBF; the current outfits are a black sleeveless dress/flats and a charcoal sports bra/plum leggings/off-white sneakers. Existing Ryan images are unchanged.

The first generation was rejected for an oversized head and short torso/legs. The selected revision uses the Ryan atlas as the anatomical reference, reducing the head and lengthening the body/legs while retaining Jenn’s face and long dark hair. A same-height, same-baseline browser comparison against the original Ryan and desktop/mobile office checks verify the intended visual scale.

Original release outputs: dress `exec-5023fe96-d1e8-4b89-bcb9-3aea78cbdc04.png` (cleanup of corrected `exec-88c378a0-c417-4948-983b-4fc567435fca.png`); athleisure tank outfit `exec-85acef88-6099-445f-9d7f-13e8e7232bdf.png`. These native 1027×1532 source sheets established the accepted nonuniform frame layout and proportions. The dress atlas remains byte-for-byte unchanged. The sports-bra revision below replaces the athleisure source.

The current full athleisure atlas is built-in output `exec-3e4120a1-309f-4303-b4dd-6af28328fec3.png` at its native **1027×1531** pixels. Focused walking strips are `public/assets/jenn-athleisure-walk.png` (`exec-d67bcae1-8d54-4889-bc68-27263479c985.png`) and `public/assets/jenn-dress-walk.png` (`exec-387c866c-86a1-46c4-b0ba-f782465e3c5a.png`), both **2172×724**, eight frames facing right followed by eight facing left. All three selected PNGs are copied byte-for-byte from the built-in tool; there is no painted, resized, or composited production artwork. The full sheets retain all 73 poses; the renderer substitutes only walk rows 1 and 2 with these more legible contact/passing cycles. Eyes stay open during walking, and hands gently counter-swing. All other dress actions retain the original art.

`scripts/inspect-jenn-atlases.mjs` only reads alpha-connected bounds and writes `lib/jenn-atlases.json`, including each outfit’s `walk` atlas. It does not edit image pixels. `JennSprite` uses CSS frame clipping and one uniform scale, aligns feet to Ryan’s runtime baseline, and preserves jump offsets relative to each row. The walk rows have independent median reference heights so changing direction does not change the character’s visible height. The walk loop takes 850ms, idle 2400ms, and other actions 1200ms. Its local animation timer stops for hidden tabs, reduced motion and paused/static portraits. Automated checks cover all main/walk bounds, transparent gutters, scale consistency, all eight walk frames, direction/outfit changes, and timer/listener cleanup. The generated walk-strip red/green edge speckles occur only at very low alpha; the original RGBA pixels are retained rather than repainted.

Jenn’s complete outfit is stored in the existing browser wardrobe envelope as `outfits.jenn`. Ryan’s palette masks never recolor her. The character card saves Dress/Athleisure immediately; Wardrobe stages changes until Apply. Preview poses do not alter actual agent status.

### Final prompt direction

Corrected dress: Regenerate Secretary Jenn’s complete sprite atlas using Ryan’s original anatomical proportions, spacing and scale. Preserve Jenn’s warm skin, brown eyes, dark eyebrows, long wavy dark hair, black dress and flats, RBF, and hands-on-hips default. Reduce the oversized head/hair cap and lengthen the torso and visible legs. Keep all 73 frames in eleven rows with counts 6,8,8,4,5,8,6,6,6,8,8: idle/blink, walking right/left, wave, celebration, exasperation, attention, clipboard work/review, look up/down. True alpha transparency, crisp outlines, no text or grid. Cleanup removes stray outside-silhouette noise and unintended swish effects without changing proportions, poses or costume.

Athleisure edit: Change only the corrected Jenn atlas’s clothing to a fitted charcoal sleeveless athletic tank, muted plum high-waisted full-length leggings and off-white sneakers. Preserve the corrected anatomy, character identity, hands-on-hips RBF, all frames and their positions, and clipboard actions. No skirt remnants, jacket, glasses, text or background; preserve transparency.

Sports-bra revision: Edit the established full athleisure atlas, replacing the tank consistently in all 73 frames with a supportive charcoal sports bra, broad straps, a modest neckline and a small natural midriff above the existing high-waisted muted-plum full-length leggings. Preserve face, hair, adult identity, proportions, poses, clipboard actions and off-white sneakers. True alpha transparency, no background, text, grid or new accessories.

Walking revision: Generate two rows of eight full-body sprites of this exact Jenn, right-facing then left-facing, with explicit alternating-foot contact, recoil, passing and rise poses. Keep eyes open, torso upright, head/hair volume consistent, arms gently counter-swinging, tiny natural bob and a seamless loop. Preserve sports bra/plum leggings/sneakers and established proportions. A second built-in edit changes only that strip’s clothing to the existing black sleeveless dress/black flats. Both outputs retain full head-to-shoe gutters and original transparency.
