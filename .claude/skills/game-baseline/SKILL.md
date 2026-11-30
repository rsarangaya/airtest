---
name: game-baseline
description: Baseline rules for building any browser game or 3D/2D interactive. Use whenever creating or editing a game so it loads fast, runs lean, and always uses the high-performance GPU.
---

# Game-Baseline

Performance and load time come first on every game build. Cut corners anywhere the player can't tell the difference.

## Rules
1. **Lean always.** Fewest files, fewest dependencies, smallest payload. No build step unless needed. No asset downloads if it can be generated procedurally (canvas textures, synthesized audio, primitives).
2. **Fewer, bigger draw calls.** If drawing N things separately costs more than one combined thing, do the combined thing: instancing, merged geometry, texture atlases, one big mesh for static scenery. Share materials and geometries.
3. **Always force the high-performance GPU.** Request `powerPreference: 'high-performance'` on the renderer/context (WebGPU adapter and WebGL), prefer WebGPU with automatic WebGL2 fallback.
4. **Spend detail only where it is seen.** LOD / clipmaps / streaming near the player, coarse and fogged far away. Cull or skip what is off-screen or too small to matter. Cheap fakes (baked colours, fog, gradient sky, billboards) over real effects.
5. **Keep the frame loop clean.** No per-frame allocations (reuse vectors/matrices), heavy generation in Web Workers or spread across frames, update only what changed, cap pixel ratio (about 1.75), fixed-step physics.
6. **Fast load.** Show a loading bar, generate or stream in slices, load nothing the first screen doesn't need.
7. **Quality gate.** Every shortcut must be visually or gameplay-neutral. If a corner cut is noticeable, don't cut it.
8. **Verify.** Check the draw-call count, FPS and load time before calling it done, and report them honestly.

## Output
When finishing a game task, add one short line listing the main optimizations used.
