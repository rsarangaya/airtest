import { patchData } from './world.js';

self.onmessage = (e) => {
  const m = e.data, r = patchData(m.face, m.level, m.i, m.j); r.key = m.key;
  const tr = [r.pos.buffer, r.nor.buffer, r.col.buffer, r.uv.buffer]; if (r.wpos) tr.push(r.wpos.buffer);
  self.postMessage(r, tr);
};
