import { terrainChunk } from './world.js';

self.onmessage = (e) => {
  const r = terrainChunk(e.data.level, e.data.cx, e.data.cz);
  self.postMessage(r, [r.h.buffer, r.n.buffer, r.c.buffer]);
};
