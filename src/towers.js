// Two adjacent destructible skyscrapers. Each is a stack of instanced chunks (2x2 per floor, one draw call).
// A hit blasts chunks loose; anything left without support collapses floor by floor.
import * as THREE from 'three';
import * as W from './world.js';
import { windowTile } from './textures.js';

const DEFS = [
  { dx: -27, w: 44, d: 44, floors: 16, fh: 17.5, tint: 0xa9bdd6 },
  { dx: 27, w: 44, d: 44, floors: 13, fh: 17.5, tint: 0xd9cbb2 },
];
const STAND = 0, FALL = 1, LAND = 2, GONE = 3;
const rnd = (a, b) => a + Math.random() * (b - a);

export class Towers {
  constructor(scene, fx) {
    this.fx = fx; this.chunks = []; this.lastHit = null; this.hitT = 0; this.busy = false;
    const T = W.TOWERS;
    this.bounds = { x0: T.x - 52 - 6, x1: T.x + 52 + 6, z0: T.z - 28, z1: T.z + 28, top: T.alt + 290 };
    DEFS.forEach((d, ti) => {
      for (let f = 0; f < d.floors; f++) for (let c = 0; c < 4; c++) {
        this.chunks.push({
          ti, f, c, hx: d.w / 4, hy: d.fh / 2, hz: d.d / 4, state: STAND, delay: -1, t: 0,
          x0: T.x + d.dx + ((c & 1) - 0.5) * d.w / 2, y0: T.alt + (f + 0.5) * d.fh, z0: T.z + (c >> 1) * d.d / 2 - d.d / 4,
          tint: d.tint, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, sx: 0, sy: 0, sz: 0, q: new THREE.Quaternion(), s: 1,
        });
      }
    });
    const geo = new THREE.BoxGeometry(1, 1, 1), uv = geo.attributes.uv, nrm = geo.attributes.normal;
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(nrm.getY(i)) > 0.5) uv.setXY(i, 0.5 + 0.02 * (uv.getX(i) - 0.5), 0.5 + 0.02 * (uv.getY(i) - 0.5));
      else uv.setXY(i, uv.getX(i) * 4, uv.getY(i) * 5);
    }
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ map: windowTile(), roughness: 0.35, metalness: 0.25 }), this.chunks.length);
    this.mesh.frustumCulled = false; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
    // blinking red aircraft-warning beacons on the roofs
    this.beacons = DEFS.map((d) => { const b = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2020, toneMapped: false })); b.position.set(T.x + d.dx, T.alt + d.floors * d.fh + 2, T.z); scene.add(b); return b; });
    this.m = new THREE.Matrix4(); this.p = new THREE.Vector3(); this.sv = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.t = 0;
    this.reset();
  }

  _write(k) {
    const c = this.chunks[k], s = c.state === GONE ? 0 : c.s;
    this.p.set(c.x, c.y, c.z); this.sv.set(c.hx * 2 * s * 0.999, c.hy * 2 * s * 0.999, c.hz * 2 * s * 0.999);
    this.m.compose(this.p, c.q, this.sv); this.mesh.setMatrixAt(k, this.m);
  }
  reset() {
    const col = new THREE.Color();
    this.chunks.forEach((c, k) => { c.state = STAND; c.delay = -1; c.t = 0; c.s = 1; c.x = c.x0; c.y = c.y0; c.z = c.z0; c.q.identity(); this._write(k); this.mesh.setColorAt(k, col.set(c.tint)); });
    this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.lastHit = null; this.busy = false;
  }

  /** Plane (circle r at x,z spanning yb..yt) vs standing chunks. */
  collide(x, yb, z, r, yt) {
    const B = this.bounds; if (x < B.x0 - r || x > B.x1 + r || z < B.z0 - r || z > B.z1 + r || yb > B.top) return null;
    const rr = r * 0.6;
    for (const c of this.chunks) {
      if (c.state !== STAND || yb > c.y0 + c.hy || yt < c.y0 - c.hy) continue;
      if (Math.abs(x - c.x0) < c.hx + rr && Math.abs(z - c.z0) < c.hz + rr) { this.lastHit = { x, y: (yb + yt) / 2, z }; this.hitT = 1; return { nx: 0, nz: 0, pen: 0, solid: true }; }
    }
    return null;
  }
  takeHit() { const h = this.hitT > 0 ? this.lastHit : null; this.hitT = 0; return h; }

  /** Blow chunks within `radius` of p loose. */
  blast(p, radius) {
    let n = 0;
    for (const c of this.chunks) {
      if (c.state !== STAND) continue;
      const dx = c.x0 - p.x, dy = c.y0 - p.y, dz = c.z0 - p.z, d = Math.hypot(dx, dy * 0.8, dz);
      if (d > radius) continue;
      const k = (1 - d / radius), l = Math.hypot(dx, dz) || 1, sp = rnd(8, 26) * (0.4 + k);
      this._fall(c, dx / l * sp, rnd(4, 14) * k + 2, dz / l * sp); n++;
    }
    if (n) this.fx.dust({ x: p.x, y: p.y, z: p.z }, 3);
  }
  _fall(c, vx, vy, vz) { c.state = FALL; c.vx = vx; c.vy = vy; c.vz = vz; c.sx = rnd(-1.5, 1.5); c.sy = rnd(-1.5, 1.5); c.sz = rnd(-1.5, 1.5); }

  update(dt) {
    this.t += dt; if (this.hitT > 0) this.hitT -= dt;
    let dirty = false; const ch = this.chunks;
    for (let k = 0; k < ch.length; k++) {
      const c = ch[k];
      if (c.state === STAND) {
        if (c.f > 0 && ch[k - 4].state !== STAND) { // lost its support -> collapse after a short staggered delay
          if (c.delay < 0) c.delay = rnd(0.12, 0.4); c.delay -= dt;
          if (c.delay <= 0) { this._fall(c, rnd(-2, 2), 0, rnd(-2, 2)); }
        }
      } else if (c.state === FALL) {
        c.vy -= 9.81 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
        this.q.set(c.sx * dt * 0.5, c.sy * dt * 0.5, c.sz * dt * 0.5, 1); c.q.premultiply(this.q).normalize();
        const gy = W.height(c.x, c.z) + c.hy * 0.6;
        if (c.y < gy) { c.y = gy; c.state = LAND; c.t = 0; c.q.setFromAxisAngle(this.sv.set(0, 1, 0), rnd(0, 6.28)); if (Math.random() < 0.35) this.fx.dust({ x: c.x, y: gy, z: c.z }, 1.6); }
        dirty = true; this._write(k);
      } else if (c.state === LAND) {
        c.t += dt;
        if (c.t > 9) { c.s = Math.max(0, 1 - (c.t - 9) / 1.5); if (c.s <= 0) c.state = GONE; dirty = true; this._write(k); }
      }
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
    this.beacons.forEach((b, i) => { b.visible = ch[(i ? DEFS[0].floors * 4 : 0) + (DEFS[i].floors - 1) * 4].state === STAND && Math.sin(this.t * 3 + i) > 0; });
  }
}
