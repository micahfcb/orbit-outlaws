# Orbit Outlaws

An original landscape 3D arcade bumper battle. Choose one of eight original cars and battle seven computer drivers across twelve orbital worlds. No account, purchases, network play, or progression gates.

## Play

Choose **Play** to start with 4v4, Double Danger, and Lava Loop. Tap Arena to choose directly from twelve illustrated levels. Lineup and Rules toggle the match options. The large arrows beside the 3D car preview select Nova, Comet, Titan, Orbit, Viper, Volt, Phantom, or Blaze. Every car has equal performance, and all cars and levels are available immediately. Settings holds all sound, a separate music switch, reduced motion, and driving view. Choices, victories, and best winning streak stay on this device under `orbit-outlaws:v1`; blocked storage falls back to the current session.

The car drives forward automatically. Use the armored front as a ram. Line it up with a rival’s side or rear. Keep the last working car on your side.

The radar below the charge meter rotates with your heading. Your white triangle always points up. Cyan dots are allies; pink dots are rivals. Nose ticks show each car’s heading. The outer line marks the arena edge, and the pink inner circle marks the Lava Loop hole. Wrecks fade, fallen cars disappear, and invisible rival ghosts are omitted. When spectating, the radar follows the watched driver. Successful personal hits show the target panel and damage, highlight that rival on radar, and count toward **Your hits** on the result screen. Damage received shows its direction and affected panel. Frozen, wrecked, and spectator states have persistent cues.

| Action       | Touch                                      | Keyboard                 |
| ------------ | ------------------------------------------ | ------------------------ |
| Steer        | Drag the left wheel horizontally           | A/D or left/right arrows |
| Turbo        | Tap for a burst; hold for sustained thrust | Hold Space or Shift      |
| Power        | Button directly above turbo                | E                        |
| Camera       | Camera button                              | C                        |
| Pause/resume | Pause, then Resume                         | Escape or P              |

Each 14 seconds, the three charge squares award up to 20 seconds of turbo and fill an empty power slot. Hits do not charge them. Unused powers stay equipped. Fuel appears separately below Turbo.

- **Shield:** blocks damage briefly.
- **Magnet:** pulls nearby rivals.
- **Shockwave:** pushes nearby rivals away.
- **Freeze:** stops the nearest rival in front.
- **Repair:** restores a working engine.
- **Ghost:** passes through cars while remaining vulnerable to open edges.

Only a front ram into a rival’s side or rear deals damage: 25 for the side and 40 for the rear, once per contact. Head-on collisions, side swipes, and grazes cause no damage. The front is armored. Speed and turbo affect movement, not damage. Teammates do not damage each other. At zero health, a car becomes a permanent wreck for the round: slower, half damage, normal steering, no turbo or repair. A wreck can still help a working teammate. Falling ends participation; Nova then spectates. A simultaneous final wreck is a draw. Every rematch resets all cars.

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

`src/game.ts` is the authoritative simulation with a fixed 60 Hz timestep, contact rules, bots, arenas, and powers. `src/scene.ts` and `src/art/` draw original procedural Three.js vehicles, arenas, a launch platform, space art, damage, and effects. `src/App.tsx` owns screens, timing, simultaneous pointer controls, HUD, persistence, and keyboard input. `src/audio.ts` synthesizes engine harmonics, arcade effects, and original layered synthwave music with Web Audio. `src/music.ts` contains the original eight-bar 112 BPM phrase and a lookahead transport. Its drums, bass, changing chords, and melody loop without any downloaded recordings. Music pauses on hidden pages and game pause; the separate music toggle preserves effects, and All sound mutes both. Music transport tests cover scheduling, pause/resume, and background stalls. `src/catalog.ts` and `src/LevelPicker.tsx` provide the complete vehicle and world selection. All icon artwork and the orbital title treatment are original; typography uses installed system fonts. React and Three.js are MIT licensed. The development-only SVG rasterizer, resvg, is MPL-2.0 licensed.

Sound and music unlock on the first tap or keyboard action and can be muted. Vehicle choice and the music setting persist locally. Reduced motion follows the system initially and can be changed. The game pauses when focus or page visibility is lost. Touches use independent pointer capture and clear on interruption. Screen wake lock is requested during play where available. Portrait phones and tablets show a custom turn-device illustration.

## Verification

The `node:test` suite covers persistence and gameplay rules, including damage location, powers, wrecks, boundaries, charging, and seeded full-round completion. Build verification uses the generated `docs/` through Orca’s browser. Physical iOS Safari, silent-switch playback, real two-thumb touch, safe areas, thermal performance, and Home Screen installation still require device testing. Browser automation cannot establish those physical-device results.
