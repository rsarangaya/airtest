import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as W from './world.js';
import { windowTile, roadTile } from './textures.js';

// ---------------------------------------------------------------- forest (streamed around the player)
function treeGeometry() {
  const trunk = new THREE.CylinderGeometry(0.25, 0.4, 3, 4, 1, true); trunk.translate(0, 1.5, 0);
  const c1 = new THREE.ConeGeometry(2.6, 6, 6, 1, true); c1.translate(0, 5.5, 0);
  const c2 = new THREE.ConeGeometry(1.9, 5, 6, 1, true); c2.translate(0, 9, 0);
  const paint = (g, r, gg, b) => { const a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = r; a[i + 1] = gg; a[i + 2] = b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const lin = (v) => Math.pow(v, 2.2);
  return mergeGeometries([paint(trunk, lin(0.30), lin(0.20), lin(0.12)), paint(c1, lin(0.55), lin(0.80), lin(0.45)), paint(c2, lin(0.60), lin(0.86), lin(0.50))]);
}

const WORLD_Y = new THREE.Vector3(0, 1, 0);
export class Forest {
  constructor(scene, max = 7000) {
    this.max = max;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    this.mesh = new THREE.InstancedMesh(treeGeometry(), mat, max);
    this.mesh.frustumCulled = false; this.mesh.count = 0; // no tree shadows: halves the vertex work of the shadow pass
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    scene.add(this.mesh);
    this.cell = 70; this.radius = 1500; this.job = null; this.cx = NaN; this.cz = NaN;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(); this.c = new THREE.Color();
  }
  hash(i, j, k) { let h = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  /** Time-sliced: builds the next tree field a few rows per frame into staging buffers, then swaps it in (no frame spikes). */
  update(px, py, pz, agl) {
    if (agl > 700) { this.mesh.count = 0; this.cx = NaN; this.job = null; return; }
    if (!this.job) {
      const ci = Math.round(px / (this.cell * 2)), cj = Math.round(pz / (this.cell * 2));
      if (ci === this.cx && cj === this.cz) return;
      this.cx = ci; this.cz = cj;
      const R = Math.ceil(this.radius / this.cell);
      this.job = { px, pz, R, i0: Math.floor(ci * this.cell * 2 / this.cell) - R, j0: Math.floor(cj * this.cell * 2 / this.cell) - R, j: 0, n: 0 };
      if (!this.stM) { this.stM = new Float32Array(this.max * 16); this.stC = new Float32Array(this.max * 3); }
    }
    const J = this.job, up = WORLD_Y;
    for (let rows = 0; rows < 10 && J.j <= 2 * J.R; rows++, J.j++) {
      const j = J.j0 + J.j;
      for (let i = J.i0; i <= J.i0 + 2 * J.R && J.n < this.max; i++) {
        const cx = (i + 0.5) * this.cell, cz = (j + 0.5) * this.cell, fm = W.forestMask(cx, cz);
        if (fm < 0.05) continue;
        const count = Math.floor(fm * 3.2 + this.hash(i, j, 9) * 0.9);
        for (let t = 0; t < count && J.n < this.max; t++) {
          const x = (i + this.hash(i, j, t * 3 + 1)) * this.cell, z = (j + this.hash(i, j, t * 3 + 2)) * this.cell;
          if (Math.hypot(x - J.px, z - J.pz) > this.radius) continue;
          const h = W.heightCoarse(x, z);
          if (h < 7 || h > 850 || W.flatNow() > 0.001) continue;
          const sc = 0.7 + this.hash(i, j, t + 40) * 0.9;
          this.p.set(x, h - 0.3, z); this.q.setFromAxisAngle(up, this.hash(i, j, t + 70) * 6.28); this.s.set(sc, sc * (0.85 + this.hash(i, j, t + 5) * 0.5), sc);
          this.m.compose(this.p, this.q, this.s).toArray(this.stM, J.n * 16);
          const g = 0.75 + this.hash(i, j, t + 11) * 0.5; this.stC[J.n * 3] = g * (0.9 + this.hash(i, j, t + 12) * 0.2); this.stC[J.n * 3 + 1] = g; this.stC[J.n * 3 + 2] = g * 0.9;
          J.n++;
        }
      }
    }
    if (J.j > 2 * J.R) { // finished: swap in
      this.mesh.instanceMatrix.array.set(this.stM.subarray(0, J.n * 16)); this.mesh.instanceColor.array.set(this.stC.subarray(0, J.n * 3));
      this.mesh.count = J.n; this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true; this.job = null;
    }
  }
}

// ---------------------------------------------------------------- cities (static instanced boxes)
const BUCKETS = [{ h: 14, rows: 4 }, { h: 26, rows: 7 }, { h: 45, rows: 12 }, { h: 80, rows: 22 }, { h: 160, rows: 44 }];

export class Cities {
  constructor(scene) {
    this.buildings = W.generateBuildings();
    this.grid = new Map();
    const { tile, lit } = windowTile(); this.mats = [];
    const palette = [0xe8e2d6, 0xcfd6de, 0xd9cdb8, 0xbac4cf, 0xf2efe8, 0xc7b9a6].map((c) => new THREE.Color(c));
    const groups = BUCKETS.map(() => []);
    for (const b of this.buildings) {
      let k = BUCKETS.findIndex((u) => b.h <= u.h); if (k < 0) k = BUCKETS.length - 1;
      groups[k].push(b);
      const gx = Math.floor(b.x / 200), gz = Math.floor(b.z / 200), key = gx + ',' + gz;
      (this.grid.get(key) || this.grid.set(key, []).get(key)).push(b);
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    groups.forEach((list, k) => {
      if (!list.length) return;
      const rows = BUCKETS[k].rows;
      const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
      const uv = geo.attributes.uv, nrm = geo.attributes.normal;
      for (let i = 0; i < uv.count; i++) {
        if (Math.abs(nrm.getY(i)) > 0.5) uv.setXY(i, 0.5 + 0.02 * (uv.getX(i) - 0.5), 0.5 + 0.02 * (uv.getY(i) - 0.5)); // roofs: flat wall colour
        else uv.setXY(i, uv.getX(i) * 1.25, uv.getY(i) * rows / 4);
      }
      const mat = new THREE.MeshStandardMaterial({ map: tile, emissiveMap: lit, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.8, metalness: 0.05 }); this.mats.push(mat);
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true;
      const col = new THREE.Color();
      list.forEach((b, i) => {
        const hh = b.h * (0.9 + 0.2 * ((i * 37) % 10) / 10);
        p.set(b.x, b.y, b.z); s.set(b.w, hh, b.d); m.compose(p, q, s); mesh.setMatrixAt(i, m);
        col.copy(palette[(i * 7 + k) % palette.length]); mesh.setColorAt(i, col);
        b.top = b.y + hh;
      });
      scene.add(mesh);
    });
    // street grid decal per city
    const rt = roadTile();
    for (const c of W.CITIES) {
      const size = c.r * 2.1, rep = size / W.BLOCK;
      const t = rt.clone(); t.needsUpdate = true; t.repeat.set(rep, rep);
      t.offset.set(0.5 - rep * 0.5 % 1, 0.5 - rep * 0.5 % 1);
      const mat = new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.5, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
      mesh.rotation.x = -Math.PI / 2; mesh.position.set(c.x, c.alt + 0.1, c.z); mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }
  setNight(k) { for (const m of this.mats) m.emissiveIntensity = k * 1.6; }
  /** Returns a collision record if a vertical cylinder at (x,z) with radius r between yLo..yHi overlaps a building. */
  collide(x, yLo, z, r, yHi) {
    const gx = Math.floor(x / 200), gz = Math.floor(z / 200);
    for (let j = gz - 1; j <= gz + 1; j++) for (let i = gx - 1; i <= gx + 1; i++) {
      const list = this.grid.get(i + ',' + j); if (!list) continue;
      for (const b of list) {
        if (yLo > b.top) continue;
        const dx = x - b.x, dz = z - b.z, hx = b.w / 2, hz = b.d / 2;
        const cx = Math.max(-hx, Math.min(hx, dx)), cz = Math.max(-hz, Math.min(hz, dz));
        if (Math.hypot(dx - cx, dz - cz) < r * 0.55) return { nx: 0, nz: 0, pen: 0, solid: true };
      }
    }
    return null;
  }
}
