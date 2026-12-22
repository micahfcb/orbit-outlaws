# Orbit Outlaws

An original landscape 3D arcade bumper battle. Choose one of eight original cars and battle seven computer drivers across twelve orbital worlds. No account, purchases, network play, or progression gates.

## Play

Choose **Play** to start with 4v4, Double Danger, and Lava Loop. Tap the arena picture to choose from twelve levels. The two picture switches choose the lineup (4v4 or free-for-all) and the rules (open edges or walls). The arrows beside the car choose Nova, Comet, Titan, Orbit, Viper, Volt, Phantom, or Blaze. Every car performs equally, and everything is available from the start. Settings holds sound, music, voice, reduced motion, and the driving view. Choices, stars, and wins stay on this device under `orbit-outlaws:v1`. If storage is blocked, they last for the session.

The car drives forward by itself. Its armored front is the ram. Line it up with a rival's side or, better, the glowing target on its rear. Keep the last working car on your side.

Each round has three stars: win, bump a rival's rear, and still be driving at the end. The best stars for each arena are kept.

Rivals adapt to the player. They get sharper after wins and gentler after losses. New drivers also get help near open edges, like bowling bumpers. The help fades as they improve.

The radar turns with your heading. Cyan is a friend, coral is a rival. In battle, friends have a round ring and rivals a thorn ring.

| Action       | Touch                                      | Keyboard                 |
| ------------ | ------------------------------------------ | ------------------------ |
| Steer        | Drag the left wheel horizontally           | A/D or left/right arrows |
| Turbo        | Tap for a burst; hold for sustained thrust | Hold Space or Shift      |
| Power        | Button directly above turbo                | E                        |
| Camera       | Camera button                              | C                        |
| Pause/resume | Pause, then Resume                         | Escape or P              |

Each 14 seconds, the three charge squares award up to 20 seconds of turbo and fill an empty power slot. Hits do not charge them. Unused powers stay equipped. Fuel appears separately below Turbo.

- **Shield:** blocks damage for 7 seconds and throws attackers back.
- **Magnet:** pulls nearby rivals.
- **Shockwave:** pushes nearby rivals away.
- **Freeze:** stops the nearest rival in front. It waits until one is in view.
- **Repair:** restores a working car. It waits until the car is damaged.
- **Ghost:** passes through cars while remaining vulnerable to open edges.

Only a front ram into a rival’s side or rear deals damage: 25 for the side and 40 for the rear, once per contact. Head-on collisions, side swipes, and grazes cause no damage. The front is armored. Speed and turbo affect movement, not damage. Teammates do not damage each other. At zero health, a car becomes a permanent wreck for the round: slower, half damage, normal steering, no turbo or repair. A wreck can still help a working teammate. Falling ends participation. You can start again at once or watch the rest at double speed. A simultaneous final wreck is a draw. Every rematch resets all cars.

Double Danger has open edges. Wreck It protects both boundaries and keeps the floor intact. The twelve levels are Lava Loop, Ice Rink, Crumble Zone, Solar Flare, Glacier Run, Meteor Belt, Reactor Ring, Comet Trail, Eclipse, Star Core, Frostbite, and Void Collapse. Their illustrated picker shows sliding, speed, pit, and collapsing-floor hints. Wreck It guards all holes and stops collapse on every level.

## Local development

Use the app-local Node version in `.tool-versions` (Node 24+ supports the TypeScript simulation tests).

```sh
npm ci
npm run dev
npm test
npm run icons
npm run build
python3 -m http.server 8814 --bind 127.0.0.1 --directory docs
```

Vite builds into `docs/` using relative URLs. There is no service worker, CDN, runtime asset download, or server component. The source head, store, shell helpers, and generated build label are retained. The generated `docs/` directory is the deployable artifact.

## Architecture and original assets

| Path                                           | What it does                                                                                                                             |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `src/game.ts`, `src/sim/`                      | The rules at 60 steps a second: movement, contacts, powers, bots, edge guide. No drawing. All numbers are in `sim/rules.ts`              |
| `src/match/`                                   | One round: smooth frame loop, controls, coach, stars, and how rivals adapt                                                               |
| `src/scene.ts`, `src/scene/`                   | The picture: engine, light, sky, camera, quality tiers, and the parts `arena/`, `cars/`, `vfx/`. `contract.ts` is their shared interface |
| `src/ui/`, `src/styles/`                       | Garage, battle display, dialogs, and results                                                                                             |
| `src/audio.ts`, `src/music.ts`, `src/voice.ts` | Synthesized effects, the original music loop, and spoken power names                                                                     |
| `src/prefs.ts`, `src/store.js`                 | Saved choices and progress                                                                                                               |
| `dev/stage.html`                               | Test page that shows any arena, car, power, or event. Not part of the build                                                              |

All cars, arenas, skies, effects, sounds, and icons are original and made in code. Nothing is downloaded at run time. Typography uses system fonts. React and Three.js are MIT licensed. The development-only SVG rasterizer, resvg, is MPL-2.0 licensed.

The picture has three quality levels. The game times itself before each round and uses a simpler level when the device is slow. Add `?tier=low`, `?tier=mid`, or `?tier=high` to the address to force one.

Sound and music unlock on the first tap or keyboard action and can be muted. Vehicle choice and the music setting persist locally. Reduced motion follows the system initially and can be changed. The game pauses when focus or page visibility is lost. Touches use independent pointer capture and clear on interruption. Screen wake lock is requested during play where available. Portrait phones and tablets show a custom turn-device illustration.

## Verification

The `node:test` suite covers persistence and gameplay rules, including damage location, powers, wrecks, boundaries, the edge guide, charging, stars, input, frame timing, and seeded full rounds. Build verification uses the generated `docs/` through Orca’s browser. Physical iOS Safari, silent-switch playback, real two-thumb touch, safe areas, thermal performance, and Home Screen installation still require device testing. Browser automation cannot establish those physical-device results.
