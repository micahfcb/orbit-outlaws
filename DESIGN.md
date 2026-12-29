# Orbit Outlaws

Build a landscape-first 3D arcade vehicle combat game for a tablet. The player starts in Nova, a compact rocket car with twin exhausts and a thick wraparound bumper. Ram rivals from the side or rear, dodge the edge and keep the last working car on your side.

## Game rules

- Eight cars. Offer 4v4 and eight-way free-for-all. Switch between a chase camera and a driver's seat view.
- Drive forward automatically. No reverse or tilt controls. Wheel on the left, turbo at bottom right, separate power directly above turbo. Support simultaneous steering and button presses.
- Every 14 seconds the three squares fill automatically, awarding up to 20 seconds of turbo and a random power. Hits do not charge the meter. Tap for a burst or hold for sustained thrust.
- Powers are shield, magnet, shockwave, freeze, repair and ghost. Ghost makes the car invisible to rivals and lets it pass through them. No jumping.
- The hit location on the victim determines damage. An armored ram protects the front. The rear is most vulnerable. Speed, turbo, combos and car size give no damage bonus.
- At zero health the car is permanently wrecked for this round. Keep driving slowly with normal steering and reduced damage. Disable turbo and repair. Show dents, cracks, missing parts, smoke, sparks and flames. Falling out ends participation until the next round.
- Only working cars count toward victory. A wrecked teammate can still help while a teammate is working. Reset all cars next round.
- Double Danger has open edges and damage. Wreck It has barriers and damage. Use Moon League's space theme with neon accents and comic impacts.

## Proposed defaults for playtesting

- One human and seven computer drivers. Open on a rotating Nova with a single Play button. Default to 4v4, Double Danger, Lava Loop and chase view. Keep mode, arena and camera choices locally. Offer sound, reduced motion and instant rematch. No account or grind.
- Stage the first view low behind Nova. Frame a huge ringed planet above a dark violet horizon. Use pearl ceramic panels, dark rubber, cyan engine rings, hot coral opponents, and distinct team symbols. Keep rear target lights visible. Reserve short hand-drawn starbursts and directional sparks for contact. Add stereo engine pitch, a charge chime, and distinct impact sounds.
- Lava Loop is a broad basalt ring above molten rock with a glowing inner rim. Ice Rink has low lateral grip and crystal banks outside the drive line. Crumble Zone telegraphs tile loss with amber cracks and a warning tone before the outer rings fall. In Wreck It, guard all drops and keep the floor intact. Change cracked tiles to rough patches.
- Start at 100 health. Classify contact in the victim's local coordinates. A front ram deals 40 damage to the rear or 25 to the side. The attacker takes no damage. Head-on collisions and glancing contacts without a ram cause a bounce only. Damage once per contact until separation. Wrecks deal half. No friendly damage. Speed affects shove only. A simultaneous final wreck is a draw.
- Each 14-second tick tops up turbo to 20 seconds without stacking, and fills an empty power slot. Keep unused powers. Tap spends up to one second. Hold drains in real time until release. Show fuel independently of the three charging squares. Wrecks retain utility powers but lose repair and cannot roll it again.
- Shield blocks damage briefly. Magnet pulls nearby rivals. Shockwave pushes them outward. Freeze briefly stops the nearest rival in view. Repair restores health only to a working car. Ghost passes through cars but still falls through holes. Telegraph active effects. Keep a faint local silhouette for the ghost driver.
- Keep controls inside safe areas with at least 64 CSS pixel targets. Release steering smoothly to center. Pause on loss of focus. Keep HUD clear of the driving line. Verify wheel plus turbo, wheel plus power, interrupted touches, camera switch, and both handed grips on a landscape tablet.

## Technical vocabulary for the build, in priority order

1. [Fixed timestep](https://gafferongames.com/post/fix_your_timestep/) advances physics at regular intervals. Run collisions and power timers at 60 ticks per second and interpolate visible motion.
2. [Pointer capture](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events) keeps each touch assigned to its control when a thumb slips outside. Track separate pointer IDs and clear canceled touches.
3. [Perspective projection](https://threejs.org/docs/pages/PerspectiveCamera.html) makes distant cars look smaller. Keep depth readable in both driving views.
4. [Field of view](https://threejs.org/docs/pages/PerspectiveCamera.html) sets how much of the arena fits on screen. Tune each view independently so threats remain visible.
5. [Physically based rendering](https://threejs.org/docs/pages/MeshStandardMaterial.html) gives materials a consistent reaction to light. Separate rubber, painted metal and glass through roughness and metalness.
6. [Bloom](https://threejs.org/docs/pages/UnrealBloomPass.html) creates halos around bright areas. Limit it to engines, pickups if any, and rim lights. Disable the extra pass on slower devices.
7. [Luminance threshold](https://threejs.org/docs/pages/UnrealBloomPass.html) sets which highlights glow. Keep the ice floor and car paint below it so silhouettes stay sharp.
8. [Instanced rendering](https://threejs.org/docs/pages/InstancedMesh.html) draws repeated shapes together. Batch floor tiles and arena lights to reduce draw calls.

## Borrowed design techniques

- Cinematography uses framing and lead room to show where action is going. Leave room ahead of Nova, but never cut away from live steering for a cinematic hit.
- Sports broadcasts use team markings and a score bug. Count working cars on each side in a compact overlay. Keep wrecks visibly distinct because they remain in play.
- Comic artists use lines of action and impact bursts. Align a burst with the collision normal and fade it within a fraction of a second so the next threat is visible.

## Shared implementation contract

The current contract lives in code: `src/sim/types.ts` (simulation) and `src/scene/contract.ts` (scene). The text below is the first version, kept for its reasons. Where they differ, the code and "Third release" win.

One authoritative simulation. The UI owns the RAF, controls, sound, screens and persistence. Scene owns all 3D assets, game VFX, menu diorama and camera. Simulation owns types below, rules, bots, arena shape and tests. Agree changes with manager first.

src/game.ts exports these types and functions (no TS enums or parameter properties, node:test strips types). Dimensions in metres and seconds. Planar x,z. Heading a=0 faces world -Z, positive turns RIGHT, forward=(sin(a),-cos(a)). Car radius 1.5, body width ~2.8 length ~3.6. y=0 floor. IDs match array indices, 0 = human. Team 0 blue, 1 red, FFA team=id. All clocks in seconds, effect values are seconds remaining.

```ts
type Arena =
  | "lava"
  | "ice"
  | "crumble"
  | "solar"
  | "glacier"
  | "meteor"
  | "reactor"
  | "comet"
  | "eclipse"
  | "core"
  | "frost"
  | "void";
type Power = "shield" | "magnet" | "shockwave" | "freeze" | "repair" | "ghost";
type Config = {
  arena: Arena;
  teams: boolean;
  walls: boolean;
  vehicle?: number;
}; // true = 4v4, true = Wreck It
type Car = {
  id: number;
  team: number;
  x: number;
  z: number;
  a: number;
  vx: number;
  vz: number;
  hp: number;
  fallen: boolean;
  fuel: number;
  boosting: boolean;
  power: Power | null;
  shield: number;
  ghost: number;
  freeze: number;
  hit: number;
}; // hp 0 wreck, hit flash starts .3
type GameEvent = {
  kind: "hit" | "wreck" | "fall" | "power" | "charge";
  id: number;
  x: number;
  z: number;
  power?: Power;
  damage?: number;
  sourceId?: number;
};
type Game = {
  config: Config;
  cars: Car[];
  time: number;
  winner: number | null;
  events: GameEvent[];
}; // winner team, -1 draw, null ongoing. events cleared each step.
type Input = { steer: number; turbo: boolean; tap: boolean; power: boolean }; // steer -1 left, +1 right, turbo held, tap and power one-tick flags
function createGame(config: Config): Game;
function step(game: Game, input: Input): void; // mutates one 1/60 s tick. UI collects events after every step.
function getStage(arena: Arena): Stage; // outline, height, ledges, solids, pads, lanes of the floor
function floorState(game: Game): { fallen: number; warning: number }; // collapses so far, and the phase that shakes now (0 = none). In walls mode nothing falls.
```

src/scene.ts exports createScene(canvas:HTMLCanvasElement) returning {render(game:Game,view:'menu'|'chase'|'cockpit',focus:number,events:GameEvent[],dt:number,reduced:boolean):void;dispose():void}. Scene handles resize including DPR itself. UI calls render every RAF with elapsed seconds (0 paused), events accumulated across ticks for frame, and car index to follow. Throw on WebGL init failure so UI shows retry message. In menu compose hero Nova centered at 70% across, 49% down, filling right half on landscape. Face 3/4 towards viewer and left. Left 43% and bottom 21% reserved for UI. Menu time independent from simulation. In match show team-colored indicators on cars. No other UI in renderer.

## Art direction and navigation, December 21 2026

Open to pilot Nova within 5 seconds. Cinematic, playful, kinetic. Landscape tablet first. Both themes use deep navy #070921, text #f6f8ff, cyan #46faff, watermelon #ff466e, yellow #ffda37. Use very heavy slanted racing display lettering for the original two-line title and bold condensed sans for labels. Strong outline and offset extrusion for title. Give the O an orbital swoosh. Designed illustrated iconography (no emoji), aggressive skew cuts, white and electric yellow masthead. One yellow primary Play with graphic arrow. No generic cards. All art must be original. The hero is a detailed big twin turbine race car with real bumper, cockpit, fins, vents and decals on a glowing sci-fi launch platform. Add a giant textured ringed planet, nebula and star depth, with dark calm left for logo. Full bleed.

- Garage start screen: big Play, arena, team and rules choices, settings. No scroll. Persist choices, sound, wins and best streak locally. Show progression via victories. First run preselected. Settings carries build label. Loading message if needed, useful recovery if WebGL fails. Keep landscape playable on short phones. (Replaced on December 29: an upright device shows the game turned to landscape.)
- Battle: short countdown, wheel, power above turbo, working team counts, camera, pause. Instant feedback. Fallen human watches a surviving car. Pause allows resume or garage. No jump, no paid upgrades, no online multiplayer.
- Result: victory, defeat or draw, match stats, rematch or garage. Charged power can never be overwritten. If a screen is tight, shorten labels or adapt layout.
- Tier 2. Shared contract above is definitive. No additional data files required. Standard config {arena:'lava',teams:true,walls:false}. Initial player {id:0,team:0,hp:100,fallen:false,fuel:0,power:null} with all timers zero. Keep time to first fall forgiving, allow learning and charge before most rounds finish. No unattended stalemates. Use original synthesized sound.

## Second release expansion

Eight distinct body designs, equal performance. Config.vehicle?: number is index 0..7, default 0. Model by car id = (id + (config.vehicle ?? 0)) % 8. UI exposes car choice in garage with 3D preview. Names in order: Nova (twin rockets), Comet (sleek fins), Titan (armored truck), Orbit (round saucer), Viper (low wedge), Volt (electric buggy), Phantom (stealth racer), Blaze (hot rod). Keep cyan team and red rival cues, individual paint, silhouettes and rear views must vary. Original instrumental arcade synth music after first interaction, settings for music and all sound. Nova normal speed about 12, wrecks ~1.65. Keep full steering while wrecked.

12 selectable levels with distinct themes. Simulation owns Arena union and handling, renderer reads getStage and floorState for the floor and uses these theme directives. UI owns display names and level select. Keep original first 3. All modes work on every level, Wreck It prevents falling and collapsing. Numbers below are the outer/inner radii of the round floors of the first releases; the stages in src/sim/stages replaced them.

- lava Lava Loop, orange volcanic spires, 38/11
- ice Ice Rink, blue crystals, low grip 38/0
- crumble Crumble Zone, yellow industrial, collapsing 38/0
- solar Solar Flare, golden corona, wide lava hole 42/16
- glacier Glacier Run, mint ice with central opening, sliding 42/10
- meteor Meteor Belt, copper asteroid field, small high grip brawl 30/0
- reactor Reactor Ring, glowing acid green energy pit, tight 33/12
- comet Comet Trail, luminous pink speedway, extra-fast with wide lanes 46/0
- eclipse Eclipse, dark purple neon rims, shrinking ring 44/10
- core Star Core, white hot pink pit, high speed 46/15
- frost Frostbite, lavender ice, slippery shrinking 40/0
- void Void Collapse, red hazard abyss, aggressive rapid crumbling 36/0

## Playtest revisions

The first critic could win the default round without input. Vary bot interception and peel-away routes. Fade edge assistance gradually after the first charge so steering decisions matter. Keep contact damage independent of speed. Use a heading-relative radar, highlight the car the player hit and show the player's own hits in results. Show warning cracks across collapsing rings before they fall. (Replaced in the third release: high and mid now use a small bloom chain. Low still renders directly.) All levels and cars are available immediately.

## Third release, December 21 2026: a big-studio look, fairer rounds, less waiting

The goal was a much richer picture in the same art style, smooth on a tablet, with roughly the same gameplay. The player is about 5 to 8 and may not read yet.

### Rules that changed (all numbers: `src/sim/rules.ts`)

- Grip: ice and glacier 1.9, frost 1.7 (were 1.35 and 1.2). Turbo turns wider: 1.5 instead of 1.6 rad/s. Every car drives at 12.
- Shield lasts 7 s, and ramming a shielded car throws the attacker back. Shockwave reaches 18 m with force 26 and a lasting shove.
- Repair at full health and Freeze with no rival in view stay in the slot. The button shows a picture that says "not now".
- The start is seeded: rotation, direction and seats vary, so no two openings are the same.
- A fall or wreck within 2.5 s of a rival's shove is credited to that rival. A ring-out counts like a wreck.
- After the winner is known, cars roll for 3.5 s and the round clock stands still.
- Unchanged: damage 25 and 40 by hit location, speeds 12, 21 and 1.65, the 14 s charge, 20 s of fuel, magnet, freeze and ghost times, collapse timing.

### Rivals follow the child

- `challenge` runs from 0 to 1 and starts at 0.15. It changes only rival behaviour and the edge guide. Damage, speed and powers are the same for every car.
- Up 0.05 after a win with the car still working, 0.09 from the third win in a row on. Down 0.04 after a win in which the child fell. Down 0.1 after a loss, 0.16 after two in a row (`src/match/progress.ts`).
- The edge guide (`src/sim/guide.ts`) works like bowling bumpers. When the child's own driving would leave the floor, it steers along the edge. It is full to 0.2 and gone at 0.6. Steering inward always works, and shoves still knock the car off. It lets go some seconds after the wheel is released, so a hands-off car does not win.
- Reason: scripted beginners fell in over 90% of open rounds. With the guide they fall in 11 to 19%.
- Up to 0.2, only one rival targets the child at a time, with a 5 s breather after a hit.

### Learning by playing

- Three picture goals, the same in every round: win, ram a rival's rear, still be driving at the end. The best set per arena is saved. No locks and no currency.
- The rear target on rivals is the main skill cue. It lights up most when the child is lined up behind.
- Coach pictures appear once each in play: steer, aim for the rear, turbo, power. They never pause the game.
- Status is shown with pictures. Power names are also spoken when the device has a voice.

### Never make a child wait

- The camera stays on the child's fall for 1.5 s, then cuts to a friend. "Again" appears at once, and the watched battle runs at double speed after 3 s.
- An outro of about 2.6 s, then results. A loss says "Good fight!".

### Picture

- Every arena has its own floor, structures, sky, key light and one contrast colour (`src/scene/arena/looks.ts`, `src/scene/skies.ts`). Floors stay darker and calmer than cars.
- Friend or rival differs by colour and shape: round ring and planet badge against thorn ring, horns and bullseye.
- The floor draws contact shadows, car light and explosion light itself, from shared uniforms. Do not add real lights.
- Each power, hit type, wreck, fall and collapse has its own shape and motion. No strobing above 3 flashes a second. Reduced motion removes shake, roll and speed lines.

### Speed budget

- Tiers low, mid and high (`src/scene/quality.ts`). Touch devices start at mid or lower. `prepare()` times real frames before GO and steps down when they are slow. `?tier=low|mid|high` forces one.
- Limits for a battle frame: 60, 85 and 110 draw calls; 110k, 180k and 260k triangles. The first version used about 190 draw calls.
- Nothing compiles, uploads or is built after GO.
- `dev/stage.html` is the visual test page. Its parameters are at the top of `dev/stage.ts`.

## New stages, December 21 2026

No stage is a plain circle any more. Each of the twelve has its own outline, terrain and one signature play. The rules above that speak of outer and inner radii describe the first two releases.

- `src/sim/stage.ts` holds the types, `src/sim/stages/` one file per stage. `getStage(arena)` is the one source of truth for physics, rivals, edge guide, graphics, radar and picker. Nothing copies its numbers.
- A stage has outlines (outer and pits), a height grid, ledges, solids, pads, lanes, eight fair starts and, on some, phases of floor that fall. One height per point: no road over another road.
- Cars follow hills, drop from ledges with a soft landing, bounce off solids without damage, and push a little harder with a ram out of a drop or down a hill. Damage stays the same.
- Main routes are at least 18 m wide, slopes at most 18 degrees, and the floor warns for 6 s before it falls.
- `tests/stages.test.ts` checks every stage for these rules. The test page `dev/stage.html` shows any stage from any place.

### Next stage, tricks and the held hit

- **Next stage:** after a win the big button leads on, with the picture of the next stage, and Again is small. After a loss or a draw Again is big. `nextArena()` goes onward through `src/catalog.ts`: first to a stage without a star, then to one with a star left. The order of the catalog is therefore the journey: neighbours never ask for the same trick, until the collapse stages at the end.
- Nothing is built behind the result: all stages share one arena object, so an early build would empty the picture of the winner. Next builds during the countdown, like any change of stage.
- Stars cheered in a round (rear and trick) are kept when the child leaves it early.
- **Fourth star:** saved bits are win 1, rear 2, rolling 4 and trick 8. The first three never change their meaning. `src/match/tricks.ts` gives each stage one of five tricks:

| Trick  | Stages               | What counts                                                                                     |
| ------ | -------------------- | ----------------------------------------------------------------------------------------------- |
| pad    | lava, meteor, solar  | own ram within 3 s after a speed pad                                                            |
| bounce | comet, core          | own ram within 3 s after a springy bumper                                                       |
| dive   | crumble, glacier     | own ram out of a drop or down a hill (`dive` of 0.3 or more), or within 1.5 s after a ledge     |
| crash  | ice, reactor         | a rival slams into a block within 0.6 s after the child's ram; the round barrier does not count |
| flee   | frost, eclipse, void | stand on the shaking floor, leave it, and still be in when it falls                             |

- With walls the floor never falls, so `flee` becomes `crash` there. Void has only one block, so its walls version stays rare, about 10%.
- A trick is a goal and not a gift: a scripted beginner should get it by accident in 15-40% of rounds. Measure again after a change of a stage.
- A trick shows the same picture on the picker, in the countdown, in its cheer, on the result and in the help.
- **Held hit:** the child's own ram stops the world for 70 ms on a rear, 40 ms on another strong hit, at most once in 0.6 s, and never with reduced motion. Only real time passes. Inputs wait, and effects creep on at 12% speed.
- **Stickers** hang right under the row of cars, one at a time. They start 170 ms after the hit, so the 3D burst and the cars stay in view.
- On short screens a stage card shows its trick, one sign and the stars, without a name.
- A round with a clock (`timeLeft()`) shows a stopwatch in the row of cars for its last ten seconds, with the countdown sound.
- A lost graphics context pauses the round. After 5 s without a picture the child gets the "Try again" screen.

### More action, and an end to every round

- **A rival in view:** when a new driver has seen no rival for 2.5 s, or has rammed nobody for 3 s, one rival drives into view and rolls along ahead. It gives way instead of ramming, and it never comes to a player who does not steer. On open floors a second one stays about 18 m ahead. Near an edge a rival turns away from the child after a bump, because the second push is what threw it off.
- **Turbo ram:** throws a rival about twice as far as a plain ram. Damage stays independent of speed. A rival's turbo ram on the child is gentle for beginners and grows with the challenge.
- **Rounds with walls** end after 150 s at the latest: more working cars win, then more health left, then a draw. In the last 20 s everybody gets a charge every 5 s and all magnets are on. After 60 s, charges with walls give only magnet, shockwave or freeze, because repairs and shields made rounds drag on.
- **Picture of a hit:** the burst stands behind the cars. The struck car hops and spins in the picture only, the simulation keeps its heading. Shield domes have the colour of the ring: thorns for a rival.

## Quality pass, December 29 2026

### Hits and terrain

- **Damage depends only on the place of the hit:** 25 on the side, 40 on the rear, half from a wreck. A dive pushes up to 20% harder but does not hurt more.
- **Stacked shoves are limited** to 60 m/s together (`shove()` in `src/sim/motion.ts`). One turbo ram plus one shockwave reaches about that, so a single hit never feels weaker. Driving speed is not part of the limit.
- **Fast cars and hills:** a car above 30 m/s checks the ground along its way, so it cannot dive under rising floor.

### Controls that answer

- **Readiness has one source** (`src/match/powerReady.ts`). The button glows and the hand points only when the power would work now. A power that must wait keeps its colour and shows its "not now" picture when pressed. Freeze keeps each look for at least 0.6 s, so the button does not flicker.
- **Early taps count:** a Turbo or Power tap up to 150 ms before a charge acts on the charge.
- **The steering hand comes back** after 8 s without steering, and at most every 20 s.
- **After a fall, "Again" stands where Turbo was.** It needs a new press at least 0.5 s after the fall, so a thumb that still holds Turbo does not restart the round.
- **An open trick shows a small sign** beside the charge squares, with a bar that drains over the 3 s.
- **The result** marks stars from earlier rounds with small gold stars and suggests the first goal that is still open.

### Sound

- All sound is still made in code. The main parts now sit where a tablet speaker can play them.
- **Rival behind:** a soft warning plays when a rival closes in from behind. It must stay rare, about twice a minute, or it nags.
- A pile-up shares a small number of voices, so many hits at once cannot stall the sound.

### Always landscape

- When the device is upright, the whole game turns to landscape instead of asking the child to turn the tablet (`src/playSurface.ts`). Sizes and touches use the turned space, never the raw screen.
- A turn during a round lets go of held buttons once and cleanly.
- The installed app still asks for landscape in its manifest. Where the device follows that, nothing turns during a round.

### Tried and left out

- **Friends that hold back when the child does nothing.** Today a child who never touches the controls still wins about a quarter of open team rounds, and one who only taps Turbo wins about three quarters. Four versions fixed most of that, but rounds got long empty stretches and a few did not end. A new try must keep the first meeting under 8 s, at most two hunters at once, and an end to every round.
