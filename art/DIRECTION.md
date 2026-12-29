# The cabin: art direction

**One sentence.** Grandma's cabin at blue hour in snow: cold blue outside, firelight and brass inside, and the one thing you should touch is always the best lit thing in view.

Minimal, chic, polished, realistic. Cosy enough for two, never cute. Fewer, better objects: if a prop neither tells the story, balances the room nor carries the puzzle, cut it.

## Interior design rules
1. **60-30-10.** 60 % warm cream plaster and oak. 30 % deep forest green (kitchen joinery, living room textiles). 10 % aged brass, with a single rust accent.
2. **One focal point per room**, on the axis from the spawn point. Kitchen: the range cooker under its hood. Living room: fireplace, with the breaker panel beside it on its own picture light.
3. **Three layers of light**: ambient (blue dusk), task (hood, panel lamp), accent (lantern, fire). Lights are warm 2200-2900 K against 9000 K windows; that contrast does the wow.
4. **Work triangle** in the kitchen: sink, range, fridge, all within three steps.
5. **Rule of three** for styling: odd groups, varied heights. Leave at least half of every surface empty.
6. **Clear circulation**: 90 cm walkways, nothing to snag on.
7. **Real dimensions**: worktop 90 cm, table 75, seat 45, switch height 140, wall cabinets from 145, door 205 x 85.
8. **Age, not grime**: soft edges, brass a little dull, wood waxed.

## Guiding the eye
Brightest + warmest + highest contrast = interactive. Everything else is mid-value and matt. No outlines or arrows; hovering warms the object slightly and shows its name.

## Palette (sRGB)
plaster tint #efe4d2 · oak natural · forest green #2f4238 (satin, rough .45) · enamel cream #efe6d3 (rough .25, coat .5) · aged brass #b08d57 (metal 1, rough .32) · blackened iron #1d1c1a (metal 1, rough .55) · rust #a4502f · paper #f1e7cf · soapstone worktop #3a3d3c (rough .4)
Light: fire/lantern #ff9a4a · lamps #ffc58a · hood #ffd9a8 · dusk #7f9fe0

## Coordinates
Blender: metres, Z up, room centred on origin, floor at 0. "North" = +Y. In three.js this becomes x, z=-Y, y=Z.

## Kitchen (4.8 x 4.0 x 2.6). `art/kitchen.py`
Spawn at (0,-1.3), eyes 1.6, looking north.
- North wall: centred cream enamel range cooker (90 wide) with curved-front hood above; green base units and soapstone top either side; open oak shelf left of the hood, wall clock right of it; zellige-like splashback (floor.tile, small scale, cream).
- West wall: window over the sink, dusk snow and pines beyond, base units under it, kettle and toaster near the range corner.
- East wall: free-standing cream retro fridge (rounded), then the plain oak door to the living room.
- Centre-south: small round table with two chairs, pendant above it, radio on a sideboard or shelf at eye level on the east side, oil lantern on the table (always lit).
- Sticky note on the hood/range front at eye level, tilted slightly, the only yellow in the room.

## Living room (6.0 x 5.0 x 2.8, exposed beams). `art/living.py`
Spawn at (0,-1.7), looking north.
- North wall: whitewashed brick chimney breast with a lit fire, thick oak mantel. **Breaker panel** right of it, centre at (1.75, wall, 1.45), about 75 x 55 cm, under a brass picture light. Nothing else on that wall.
- West wall: large window with the dusk, plant, slim bench.
- East wall: book shelf, oak door to the kitchen.
- Centre: leather sofa angled to the fire, armchair, round table, wool rug, oil lantern. Clear path from spawn to the panel.

## Naming contract between Blender and the game
Objects tagged `dyn()` keep their name and appear in the GLB; custom properties appear in `userData`.
Clickable things have `action`: `switch` (with `index`), `note`. Hover text is `label`. Interactive meshes must be single objects with their pivot where they move.
Powered parts are named `<appliance>.<part>`; ids: radio, lights, fridge, stove, kettle, fan, clock, toaster.

| node | how the game uses it |
|---|---|
| `switch.0` ... `switch.N` | lever, pivot on its hinge; the game rotates local X: -25 deg off, +25 deg on. Built at rotation 0 (straight out) |
| `switch.led.0` ... | optional small lens by each switch |
| `fuse.handle` | main handle, pivot on hinge; up (0) normally, rotates 80 deg about local X down when tripped |
| `note` | sticky note plane, action `note` |
| `lights.bulb`, `stove.glow`, `stove.pilot`, `fan.lamp`, `fridge.lamp`, `kettle.lamp`, `radio.dial`, `toaster.glow` | parts whose emission is on only when powered. Give each its OWN material. Author with emission ON at the look you want |
| `fan.blades` | spins on local Z |
| `clock.hour`, `clock.minute`, `clock.second` | pivot at clock centre, rotate on the axis facing out of the wall |
| `flame.*` | plane at the flame's base centre, pivot at bottom; the game draws the animated flame, so export an empty-looking quad (w x h real size) tagged nolm |
| `anchor.<name>` | tiny object (1 cm box, nolm) marking a position for sound or steam: anchor.kettle.spout, anchor.radio, anchor.fire ... |
| `window.*` | glass or backdrop planes, nolm |

Light groups (one lightmap each, added together at runtime): kitchen `base` (dusk + lantern), `lights` (pendant), `fan` (hood lamp), `stove` (burner glow, on the solved moment). Living `base` (dusk + lantern), `fire` (flickers), `panel` (picture light).

`meta` passed to finish(): `spawn: {position:[x,y,z] three.js, yaw}`, `colliders: [[minX,minZ,maxX,maxZ],...]` in three.js coordinates (furniture and walls; keep them simple), `bounds`.
Budget per room: under 250k triangles, under 7 MB total.

## Added in the browser, not in Blender
The forest outside is `art/forest.py`, rendered once to `public/assets/forest.webp` and shown by `src/scene/outside.ts`; the painted backdrops in the room files are hidden. The gauge, plate, notes, switch numbers and stove knob are in `src/scene/props.ts`. The stove-hood clue is a small note on the tiles, not a sign, because Eddie found the sign too obvious.
On-screen prompts show once and then go away. Wind, fire and clock are background only.
