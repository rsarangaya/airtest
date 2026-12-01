// Explosion / dust / debris effects. Everything is pooled and instanced: 3 draw calls total, zero per-frame allocation.
import * as THREE from 'three';

const FIRE = 56, SMOKE = 110, DEBRIS = 56;
const rnd = (a, b) => a + Math.random() * (b - a);

function radialTex(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 31); stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

class Pool {
  constructor(scene, mesh, n) {
    this.mesh = mesh; this.n = n; this.i = 0;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.age = new Float32Array(n).fill(1e9); this.life = new Float32Array(n).fill(1);
    this.s0 = new Float32Array(n); this.s1 = new Float32Array(n); this.kind = new Uint8Array(n);
    mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let k = 0; k < n; k++) mesh.setColorAt(k, new THREE.Color(1, 1, 1));
    scene.add(mesh);
  }
  spawn(x, y, z, vx, vy, vz, life, s0, s1, kind = 0) {
    const k = this.i; this.i = (this.i + 1) % this.n;
    this.p[k * 3] = x; this.p[k * 3 + 1] = y; this.p[k * 3 + 2] = z; this.v[k * 3] = vx; this.v[k * 3 + 1] = vy; this.v[k * 3 + 2] = vz;
    this.age[k] = 0; this.life[k] = life; this.s0[k] = s0; this.s1[k] = s1; this.kind[k] = kind; return k;
  }
}

export class FX {
  constructor(scene, camera, groundFn) {
    this.camera = camera; this.ground = groundFn;
    const quad = new THREE.PlaneGeometry(1, 1);
    this.fire = new Pool(scene, new THREE.InstancedMesh(quad, new THREE.MeshBasicMaterial({ map: radialTex([[0, '#fff'], [0.35, 'rgba(255,200,120,0.9)'], [1, 'rgba(255,80,0,0)']]), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), FIRE), FIRE);
    this.smoke = new Pool(scene, new THREE.InstancedMesh(quad, new THREE.MeshBasicMaterial({ map: radialTex([[0, 'rgba(255,255,255,0.95)'], [0.6, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0)']]), transparent: true, depthWrite: false }), SMOKE), SMOKE);
    this.smoke.mesh.renderOrder = 7; this.fire.mesh.renderOrder = 9;
    const dm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.2 }), DEBRIS);
    this.debris = new Pool(scene, dm, DEBRIS); this.rot = new Float32Array(DEBRIS * 3); this.spin = new Float32Array(DEBRIS * 3);
    this.light = new THREE.PointLight(0xff9a3a, 0, 600, 1.2); scene.add(this.light); this.lightT = 9; this.emitters = [];
    this.flashEl = document.getElementById('flash');
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.pv = new THREE.Vector3(); this.sv = new THREE.Vector3(); this.c = new THREE.Color(); this.e = new THREE.Euler();
    this.hide = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const pl of [this.fire, this.smoke, this.debris]) for (let k = 0; k < pl.n; k++) pl.mesh.setMatrixAt(k, this.hide);
  }

  explode(p, s = 1) {
    const F = this.fire, S = this.smoke, D = this.debris;
    F.spawn(p.x, p.y + 2 * s, p.z, 0, 0, 0, 0.45, 26 * s, 38 * s, 1);                                     // white-hot core flash
    for (let i = 0; i < 30; i++) { const a = rnd(0, 6.283), e = rnd(-0.2, 1), sp = rnd(6, 24) * s, h = Math.sqrt(1 - e * e);
      F.spawn(p.x, p.y + 1, p.z, Math.cos(a) * h * sp, e * sp * 0.9 + 4, Math.sin(a) * h * sp, rnd(0.8, 1.7), rnd(5, 10) * s, rnd(11, 20) * s); }
    for (let i = 0; i < 34; i++) { const a = rnd(0, 6.283), sp = rnd(2, 9) * s;
      S.spawn(p.x + rnd(-2, 2) * s, p.y + rnd(0, 3), p.z + rnd(-2, 2) * s, Math.cos(a) * sp, rnd(5, 15) * s, Math.sin(a) * sp, rnd(4, 8), rnd(7, 12) * s, rnd(22, 38) * s); }
    const cols = [0xf2f2ee, 0xb52832, 0x25272c, 0xffa030];
    for (let i = 0; i < 40; i++) { const a = rnd(0, 6.283), e = rnd(0.1, 1), sp = rnd(10, 38) * s, h = Math.sqrt(1 - e * e), k = D.spawn(p.x, p.y + 1, p.z, Math.cos(a) * h * sp, e * sp, Math.sin(a) * h * sp, rnd(5, 9), rnd(0.25, 1.1), 0);
      this.spin[k * 3] = rnd(-9, 9); this.spin[k * 3 + 1] = rnd(-9, 9); this.spin[k * 3 + 2] = rnd(-9, 9); this.rot[k * 3] = this.rot[k * 3 + 1] = this.rot[k * 3 + 2] = 0; D.mesh.setColorAt(k, this.c.set(cols[(Math.random() * 4) | 0])); }
    if (D.mesh.instanceColor) D.mesh.instanceColor.needsUpdate = true;
    this.emitters.push({ x: p.x, y: p.y, z: p.z, t: 0, dur: 7, s });
    this.light.position.set(p.x, p.y + 10, p.z); this.lightT = 0; this.lightK = 5000 * s;
    const d = this.camera.position.distanceTo(p);
    if (this.flashEl && d < 500 * s) { this.flashEl.style.transition = 'none'; this.flashEl.style.opacity = Math.min(0.85, 0.9 * s); void this.flashEl.offsetWidth; this.flashEl.style.transition = 'opacity .9s ease-out'; this.flashEl.style.opacity = 0; }
  }

  /** Dust cloud (e.g. a tower chunk hitting the ground). */
  dust(p, s = 1) {
    for (let i = 0; i < 4; i++) { const a = rnd(0, 6.283), sp = rnd(3, 9) * s; this.smoke.spawn(p.x, p.y + 1, p.z, Math.cos(a) * sp, rnd(1, 4), Math.sin(a) * sp, rnd(3, 5.5), rnd(6, 10) * s, rnd(20, 34) * s, 1); }
  }

  clear() {
    for (const pl of [this.fire, this.smoke, this.debris]) { pl.age.fill(1e9); for (let k = 0; k < pl.n; k++) pl.mesh.setMatrixAt(k, this.hide); pl.mesh.instanceMatrix.needsUpdate = true; }
    this.emitters.length = 0; this.light.intensity = 0; this.lightT = 9;
  }

  update(dt) {
    const cam = this.camera.quaternion, m = this.m, pv = this.pv, sv = this.sv, c = this.c;
    // sustained burning column
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const e = this.emitters[i]; e.t += dt; if (e.t > e.dur) { this.emitters.splice(i, 1); continue; }
      if (Math.random() < dt * 14) this.smoke.spawn(e.x + rnd(-2, 2), e.y + 1, e.z + rnd(-2, 2), rnd(-1, 1), rnd(6, 11), rnd(-1, 1), rnd(4, 7), rnd(4, 7) * e.s, rnd(16, 26) * e.s);
      if (e.t < e.dur * 0.6 && Math.random() < dt * 9) this.fire.spawn(e.x + rnd(-2, 2), e.y + 0.5, e.z + rnd(-2, 2), rnd(-1, 1), rnd(4, 8), rnd(-1, 1), rnd(0.5, 0.9), rnd(3, 5) * e.s, rnd(1, 2));
    }
    if (this.lightT < 3) { this.lightT += dt; this.light.intensity = this.lightK * Math.exp(-this.lightT * 3.2); } else this.light.intensity = 0;
    // fire (additive): white -> yellow -> orange -> dark red, shrinking at the end
    const F = this.fire; let any = false;
    for (let k = 0; k < F.n; k++) {
      if (F.age[k] > F.life[k]) { if (F.age[k] < 1e8) { F.mesh.setMatrixAt(k, this.hide); F.age[k] = 1e9; any = true; } continue; }
      F.age[k] += dt; const t = F.age[k] / F.life[k];
      for (let a = 0; a < 3; a++) F.p[k * 3 + a] += F.v[k * 3 + a] * dt; F.v[k * 3 + 1] += 3 * dt; const dr = Math.exp(-dt * 1.4); F.v[k * 3] *= dr; F.v[k * 3 + 2] *= dr;
      const size = (F.s0[k] + (F.s1[k] - F.s0[k]) * t) * (t > 0.7 ? (1 - t) / 0.3 : 1);
      pv.set(F.p[k * 3], F.p[k * 3 + 1], F.p[k * 3 + 2]); sv.set(size, size, 1); m.compose(pv, cam, sv); F.mesh.setMatrixAt(k, m);
      if (F.kind[k] === 1) c.setRGB(1.6 * (1 - t), 1.4 * (1 - t), 1.1 * (1 - t)); else c.setRGB(1.4 - t * 0.6, 0.9 - t * 0.75, 0.25 - t * 0.25).multiplyScalar(1.3 - t);
      F.mesh.setColorAt(k, c); any = true;
    }
    if (any) { F.mesh.instanceMatrix.needsUpdate = true; if (F.mesh.instanceColor) F.mesh.instanceColor.needsUpdate = true; }
    // smoke (normal blend): charcoal -> haze grey as it ages and spreads
    const S = this.smoke; any = false;
    for (let k = 0; k < S.n; k++) {
      if (S.age[k] > S.life[k]) { if (S.age[k] < 1e8) { S.mesh.setMatrixAt(k, this.hide); S.age[k] = 1e9; any = true; } continue; }
      S.age[k] += dt; const t = S.age[k] / S.life[k];
      for (let a = 0; a < 3; a++) S.p[k * 3 + a] += S.v[k * 3 + a] * dt; const dr = Math.exp(-dt * 0.6); S.v[k * 3] *= dr; S.v[k * 3 + 1] *= Math.exp(-dt * 0.25); S.v[k * 3 + 2] *= dr;
      const size = (S.s0[k] + (S.s1[k] - S.s0[k]) * Math.sqrt(t)) * (t > 0.8 ? (1 - t) / 0.2 : 1);
      pv.set(S.p[k * 3], S.p[k * 3 + 1], S.p[k * 3 + 2]); sv.set(size, size, 1); m.compose(pv, cam, sv); S.mesh.setMatrixAt(k, m);
      if (S.kind[k] === 1) c.setRGB(0.32 + 0.3 * t, 0.29 + 0.3 * t, 0.26 + 0.3 * t); else c.setRGB(0.02 + 0.3 * t, 0.02 + 0.32 * t, 0.025 + 0.35 * t);
      S.mesh.setColorAt(k, c); any = true;
    }
    if (any) { S.mesh.instanceMatrix.needsUpdate = true; if (S.mesh.instanceColor) S.mesh.instanceColor.needsUpdate = true; }
    // debris: ballistic with ground bounce
    const D = this.debris; any = false;
    for (let k = 0; k < D.n; k++) {
      if (D.age[k] > D.life[k]) { if (D.age[k] < 1e8) { D.mesh.setMatrixAt(k, this.hide); D.age[k] = 1e9; any = true; } continue; }
      D.age[k] += dt; D.v[k * 3 + 1] -= 9.81 * dt;
      for (let a = 0; a < 3; a++) D.p[k * 3 + a] += D.v[k * 3 + a] * dt;
      const gy = this.ground(D.p[k * 3], D.p[k * 3 + 2]) + D.s0[k] * 0.5;
      if (D.p[k * 3 + 1] < gy) { D.p[k * 3 + 1] = gy; if (D.v[k * 3 + 1] < -2) D.v[k * 3 + 1] *= -0.3; else D.v[k * 3 + 1] = 0; D.v[k * 3] *= 0.7; D.v[k * 3 + 2] *= 0.7; for (let a = 0; a < 3; a++) this.spin[k * 3 + a] *= 0.6; }
      for (let a = 0; a < 3; a++) this.rot[k * 3 + a] += this.spin[k * 3 + a] * dt;
      const sc = D.s0[k] * (D.age[k] > D.life[k] - 1 ? D.life[k] - D.age[k] : 1);
      this.e.set(this.rot[k * 3], this.rot[k * 3 + 1], this.rot[k * 3 + 2]); this.q.setFromEuler(this.e);
      pv.set(D.p[k * 3], D.p[k * 3 + 1], D.p[k * 3 + 2]); sv.set(sc, sc * 0.5, sc * 1.4); m.compose(pv, this.q, sv); D.mesh.setMatrixAt(k, m); any = true;
    }
    if (any) D.mesh.instanceMatrix.needsUpdate = true;
  }
}
