# Romeo's Super Flyer WOWZAH 35

Browser flight prototype: walk out of a hangar, board a light plane, take off, fly ~12 km and land at the next airfield.
Three.js `WebGPURenderer` (WebGL2 by default, WebGPU opt-in via `?gpu`), no build step, no image/audio assets.

**Play:** https://rsarangaya.github.io/airtest/

## Run
Any static server (ES modules + a web worker need http, not file://):
```bash
python3 -m http.server 8000   # then open http://localhost:8000
```
WebGL2 is the default (still on the high-performance GPU); add `?gpu` to try WebGPU, `?pr=1` to cap pixel ratio. The high-performance GPU is requested automatically.

## Controls
On foot: WASD move · Shift run · mouse look · F board/exit.
Flying: W/S pitch · A/D roll (steer on ground) · Q/E rudder · Shift/Ctrl (or R/C) throttle · Space brakes · G flaps · T stability assist · V cockpit view · M mute · Backspace respawn · 1/2/3 teleport (runway A / runway B / approach to B) · H pause.

## Layout
- `src/world.js` – noise, terrain height, airfields/cities, colours (pure math, shared with the worker)
- `src/terrain.js` + `terrain-worker.js` – 7-ring geometry clipmap streamed from a worker (world "zooms out" as you climb)
- `src/flight.js` – 6-DOF flight model: aero coefficients, stall, prop thrust, spring/damper gear, ground friction
- `src/plane.js`, `character.js`, `airfield.js`, `scenery.js`, `sky.js` – procedural models and scenery
- `src/fx.js` (pooled instanced explosion) and `src/towers.js` (twin destructible skyscrapers east of Skyhaven)
- `src/hud.js` – instruments, attitude indicator, altitude-scaled minimap
- `vendor/three` – three.js r187 (MIT)
