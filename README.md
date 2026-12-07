# Romeo's Super Flyer WOWZAH 35

Browser flight prototype: walk out of a hangar, board a light plane, take off, fly ~12 km and land at the next airfield. Four aircraft (trainer, aerobatic plane, jet, and the Vulture flight suit), day/night and weather.
Three.js `WebGPURenderer` (WebGL2 by default, WebGPU opt-in via `?gpu`), no build step, no image/audio assets.

**Play:** https://rsarangaya.github.io/airtest/

## Run
Any static server (ES modules + a web worker need http, not file://):
```bash
python3 -m http.server 8000   # then open http://localhost:8000
```
WebGL2 is the default (still on the high-performance GPU); add `?gpu` to try WebGPU, `?pr=1` to cap pixel ratio. The high-performance GPU is requested automatically.

## Tutorial
Title screen → **Tutorial — first flight**: a guided lap in the Skylark (board, taxi, take off, climb, turn back, land, brake). Each step advances by itself when you do it; `Y` skips a step, `U` exits.

## Controls
Everything is rebindable: **Options → Controls** (two keys per action, saved in your browser). Defaults:
on foot WASD · Shift run · F board/exit. Flying: W/S pitch · A/D roll · Q/E rudder · Shift/Ctrl throttle · Space brakes · G flaps · T assist (off / wings-level / full) · V cockpit · M mute · Backspace respawn. Esc or H opens the pause menu (save/load, options).

## Layout
- `src/world.js` – noise, terrain height, airfields/cities, colours (pure math, shared with the worker)
- `src/terrain.js` + `terrain-worker.js` – the whole planet as a cube-sphere quadtree of 33×33 patches (down to ~7 m cells), built in two workers; you can land anywhere
- `src/frame.js` – local east/up/south frames on the sphere; airfields and cities are flat groups placed tangent to the planet
- `src/flight.js` – 6-DOF flight model: aero coefficients, stall, prop thrust, spring/damper gear, ground friction
- `src/plane.js`, `character.js`, `airfield.js`, `scenery.js`, `sky.js` – procedural models and scenery
- `src/fx.js` – pooled, instanced crash explosion
- `src/menu.js` + `settings.js` – start/pause menu, options with key rebinding, save slots (localStorage)
- `src/flight.js` holds per-aircraft specs; `plane.js` (Cessna, generic jet/aerobatic builder) and `vulture.js` are built lazily on first use. The Vulture is a worn suit, not a plane: you walk normally, press F outside to fire the engines (auto hover-hold, lean to fly) and land upright to walk again (`SuitFlight` in `flight.js`)
- `src/atmosphere.js` – time of day, weather, rain, wind/turbulence, lightning
- `src/space.js`, `planet-bake.js`, `planet-worker.js` – the planet (R = 150 km) and moon, drawn in a separate deep-range pass above ~12 km; sky fades to space, the ground layer is swapped for the globe above ~55 km. Gravity is radial everywhere and weakens with height (`gravityAt` in `world.js`); the sun is a fixed direction, so time of day depends on where you are on the planet. Key `4` teleports to 140 km for a look
- `src/hud.js` – instruments, attitude indicator, altitude-scaled minimap
- `vendor/three` – three.js r187 (MIT)
