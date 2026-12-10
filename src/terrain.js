// Spherical terrain: a quadtree of 33x33-vertex patches on a cube-sphere. Patches near the camera split into finer
// ones (down to ~7 m cells), distant ones stay coarse. Heights, normals and colours are made in workers.
import * as THREE from 'three';
import { PLANET, PATCH_N, MAX_LEVEL, patchArc, cubeDir, patchData } from './world.js';
import { detailTexture, waterNormal } from './textures.js';

const N = PATCH_N, V = (N + 1) * (N + 1), CENTRE = new THREE.Vector3(...PLANET.centre);
const K = 1.3;                                           // a patch splits when the camera is closer than K x its size (lean: ~150 patches on screen)

function indices(flip) {
  const idx = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1; if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); }
  const edge = (a0, da, s0) => { for (let i = 0; i < N; i++) { const a = a0 + da * i, b = a + da, s = s0 + i, t = s + 1; idx.push(a, b, s, b, t, s); } };
  edge(0, 1, V); edge(N * (N + 1), 1, V + (N + 1)); edge(0, N + 1, V + 2 * (N + 1)); edge(N, N + 1, V + 3 * (N + 1));   // skirts (the material is double-sided)
  return new THREE.BufferAttribute(new Uint16Array(idx), 1);
}

export class Terrain {
  constructor(parent) {
    this.group = parent; this.nodes = new Map(); this.shown = []; this.queue = []; this.inflight = 0; this.frame = 0; this.settled = false; this.calm = 0;
    this.index = [indices(false), indices(true)]; this.gridCount = N * N * 6;
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: detailTexture(), roughness: 1, metalness: 0, side: THREE.DoubleSide });
    const nm = waterNormal(); this.normal = nm;
    this.waterMat = new THREE.MeshStandardMaterial({ color: 0x1d6f93, roughness: 0.16, metalness: 0, normalMap: nm, normalScale: new THREE.Vector2(0.55, 0.55), transparent: true, opacity: 0.9, depthWrite: false });
    this.workers = [];
    try { for (let k = 0; k < 2; k++) { const w = new Worker(new URL('./terrain-worker.js', import.meta.url), { type: 'module' }); w.onmessage = (e) => { this.inflight--; this._built(e.data); }; w.onerror = () => { this.workers = []; }; this.workers.push(w); } } catch (e) { this.workers = []; }
    for (let f = 0; f < 6; f++) this._node(f, 0, 0, 0, null);
  }

  _node(face, level, i, j, parent) {
    const key = face + '/' + level + '/' + i + '/' + j; let n = this.nodes.get(key);
    if (!n) {
      const m = 1 << level, d = cubeDir(face, -1 + 2 * (i + 0.5) / m, -1 + 2 * (j + 0.5) / m, [0, 0, 0]);
      n = { key, face, level, i, j, parent, dir: new THREE.Vector3(d[0], d[1], d[2]), size: patchArc(level), chunk: null, pending: false, kids: null, used: 0 };
      n.centre = d.length && new THREE.Vector3(CENTRE.x + d[0] * PLANET.R, CENTRE.y + d[1] * PLANET.R, CENTRE.z + d[2] * PLANET.R);
      this.nodes.set(key, n);
    }
    return n;
  }
  _kids(n) { if (!n.kids) n.kids = [0, 1, 2, 3].map((q) => this._node(n.face, n.level + 1, n.i * 2 + (q & 1), n.j * 2 + (q >> 1), n)); return n.kids; }

  _request(n, dist) { if (n.chunk || n.pending) return; n.pending = true; n.prio = dist; this.queue.push(n); }
  _pump() {
    if (!this.queue.length) return;
    if (this.workers.length) {
      this.queue.sort((a, b) => a.prio - b.prio);
      while (this.queue.length && this.inflight < 8) { const n = this.queue.shift(), w = this.workers[this.inflight % this.workers.length]; this.inflight++; w.postMessage({ key: n.key, face: n.face, level: n.level, i: n.i, j: n.j }); }
    } else { const n = this.queue.sort((a, b) => a.prio - b.prio).shift(); this._built({ key: n.key, ...patchData(n.face, n.level, n.i, n.j) }); }
  }
  _built(r) {
    const n = this.nodes.get(r.key); if (!n) return; n.pending = false;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(r.pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(r.nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(r.col, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(r.uv, 2));
    geo.setIndex(this.index[r.flip ? 1 : 0]);
    const o = new THREE.Vector3(...r.origin), dirC = o.clone().sub(CENTRE).normalize();
    geo.boundingSphere = new THREE.Sphere(dirC.clone().multiplyScalar((r.minH + r.maxH) / 2), r.radius * 1.15 + 20);
    const mesh = new THREE.Mesh(geo, this.mat); mesh.position.copy(o); mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.visible = false; mesh.receiveShadow = n.level >= MAX_LEVEL - 1; mesh.renderOrder = -10 + (MAX_LEVEL - n.level) * 0.01;
    this.group.add(mesh); n.chunk = { mesh, geo, water: null };
    if (r.wpos) {
      const wg = new THREE.BufferGeometry(), wn = new Float32Array(V * 3);
      for (let k = 0; k < V; k++) { const x = r.wpos[k * 3] + o.x - CENTRE.x, y = r.wpos[k * 3 + 1] + o.y - CENTRE.y, z = r.wpos[k * 3 + 2] + o.z - CENTRE.z, l = Math.hypot(x, y, z); wn[k * 3] = x / l; wn[k * 3 + 1] = y / l; wn[k * 3 + 2] = z / l; }
      wg.setAttribute('position', new THREE.BufferAttribute(r.wpos, 3)); wg.setAttribute('normal', new THREE.BufferAttribute(wn, 3)); wg.setAttribute('uv', new THREE.BufferAttribute(r.uv.subarray(0, V * 2), 2));
      wg.setIndex(new THREE.BufferAttribute(this.index[r.flip ? 1 : 0].array.subarray(0, this.gridCount), 1)); wg.boundingSphere = geo.boundingSphere;
      const wm = new THREE.Mesh(wg, this.waterMat); wm.position.copy(o); wm.matrixAutoUpdate = false; wm.updateMatrix(); wm.visible = false; wm.renderOrder = 4; this.group.add(wm); n.chunk.water = wm;
    }
  }

  _show(n) { if (n.shownF === this.frame) return; n.shownF = this.frame; n.used = this.frame; n.chunk.mesh.visible = true; if (n.chunk.water) n.chunk.water.visible = true; this.shown.push(n); }

  /** Choose which patches to draw for this camera position and ask for the missing ones. */
  update(cam, t) {
    this.frame++; this.normal.offset.set((t * 0.004) % 1, (t * 0.0025) % 1);
    for (const n of this.shown) { n.chunk.mesh.visible = false; if (n.chunk.water) n.chunk.water.visible = false; }
    this.shown.length = 0;
    const rc = cam.distanceTo(CENTRE), cdir = _v.copy(cam).sub(CENTRE).multiplyScalar(1 / rc), horizon = Math.acos(Math.min(1, PLANET.R / Math.max(rc, PLANET.R))) + 0.2;
    let pending = 0;
    const visit = (n) => {
      const ang = Math.acos(Math.max(-1, Math.min(1, cdir.dot(n.dir)))), r = n.size * 0.75 / PLANET.R;
      if (ang - r > horizon) return;                                         // below the horizon
      const dist = Math.max(0, n.centre.distanceTo(cam) - n.size * 0.6);
      n.used = this.frame;                                                   // visited = in use (ancestors of drawn patches must not be trimmed)
      n.split = n.level < MAX_LEVEL && dist < n.size * K * (n.split ? 1.3 : 1);   // hysteresis: once split, stay split a bit longer (no flicker at the boundary)
      if (n.split) {
        const kids = this._kids(n);
        if (kids.every((k) => k.chunk)) { for (const k of kids) visit(k); return; }
        for (const k of kids) { if (!k.chunk) { this._request(k, dist); pending++; } }   // keep drawing the coarser parent meanwhile
      }
      if (n.chunk) this._show(n);
      else { this._request(n, dist); pending++; let p = n.parent; while (p && !p.chunk) p = p.parent; if (p) this._show(p); }
    };
    for (let f = 0; f < 6; f++) visit(this.nodes.get(f + '/0/0/0'));
    this._pump(); this.pending = pending;
    this.calm = pending === 0 && !this.queue.length && !this.inflight ? this.calm + 1 : 0; this.settled = this.calm > 3;
    if (this.frame % 120 === 0) this._trim();
  }
  _trim() {                                                                 // forget patches that have not been drawn for a while
    const old = [...this.nodes.values()].filter((n) => n.chunk && n.level > 4 && this.frame - n.used > 600);
    if (this.nodes.size < 700) return;
    for (const n of old) { this.group.remove(n.chunk.mesh); n.chunk.geo.dispose(); if (n.chunk.water) { this.group.remove(n.chunk.water); n.chunk.water.geometry.dispose(); } n.chunk = null; }
  }
}
const _v = new THREE.Vector3();
