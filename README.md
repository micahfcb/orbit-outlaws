# Orbit Outlaws

An original landscape 3D arcade bumper battle. Pilot Nova, a twin-turbine rocket car, against seven computer drivers. No account, purchases, network play, or progression gates.

## Play

Choose **Play** to start with 4v4, Double Danger, and Lava Loop. Tap the arena, lineup, and rules controls to cycle choices. Settings holds sound, reduced motion, and driving view. Choices, victories, and best winning streak stay on this device under `orbit-outlaws:v1`; blocked storage falls back to the current session.

The car drives forward automatically. Aim for a rival’s front engine. Keep the last working car on your side.

| Action | Touch | Keyboard |
| --- | --- | --- |
| Steer | Drag the left wheel horizontally | A/D or left/right arrows |
| Turbo | Tap for a burst; hold for sustained thrust | Hold Space or Shift |
| Power | Button directly above turbo | E |
| Camera | Camera button | C |
| Pause/resume | Pause, then Resume | Escape or P |

Each 14 seconds, the three charge squares award up to 20 seconds of turbo and fill an empty power slot. Hits do not charge them. Unused powers stay equipped. Fuel appears separately below Turbo.

- **Shield:** blocks damage briefly.
- **Magnet:** pulls nearby rivals.
- **Shockwave:** pushes nearby rivals away.
- **Freeze:** stops the nearest rival in front.
- **Repair:** restores a working engine.
- **Ghost:** passes through cars while remaining vulnerable to open edges.

Front hits deal 40 damage, sides 25, and the rear 15, once per contact. Speed and turbo affect movement, not damage. Teammates do not damage each other. At zero health, a car becomes a permanent wreck for the round: slower, half damage, normal steering, no turbo or repair. A wreck can still help a working teammate. Falling ends participation; Nova then spectates. A simultaneous final wreck is a draw. Every rematch resets all cars.

Double Danger has open edges. Wreck It protects both boundaries and keeps the floor intact. Lava Loop is a ring, Ice Rink has low grip, and Crumble Zone warns before its outer floor disappears.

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

`src/game.ts` is the authoritative simulation with a fixed 60 Hz timestep, contact rules, bots, arenas, and powers. `src/scene.ts` and `src/art/` draw original procedural Three.js vehicles, arenas, a launch platform, space art, damage, and effects. `src/App.tsx` owns screens, timing, simultaneous pointer controls, HUD, persistence, and keyboard input. `src/audio.ts` synthesizes engine harmonics and arcade effects with Web Audio. All icon artwork and the orbital title treatment are original; typography uses installed system fonts. React and Three.js are MIT licensed. The development-only SVG rasterizer, resvg, is MPL-2.0 licensed.

Sound starts after a user gesture and can be muted. Reduced motion follows the system initially and can be changed. The game pauses when focus or page visibility is lost. Touches use independent pointer capture and clear on interruption. Screen wake lock is requested during play where available. Portrait phones and tablets show a custom turn-device illustration.

## Verification

The `node:test` suite covers persistence and gameplay rules, including damage location, powers, wrecks, boundaries, charging, and seeded full-round completion. Build verification uses the generated `docs/` through Orca’s browser. Physical iOS Safari, silent-switch playback, real two-thumb touch, safe areas, thermal performance, and Home Screen installation still require device testing. Browser automation cannot establish those physical-device results.
