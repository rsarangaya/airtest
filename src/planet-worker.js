import { bakePlanet } from './planet-bake.js';
self.onmessage = (e) => { const r = bakePlanet(e.data.w, e.data.h); self.postMessage(r, [r.col.buffer, r.cloud.buffer]); };
