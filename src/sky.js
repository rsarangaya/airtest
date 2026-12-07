import * as THREE from 'three';
import { cloudTexture } from './textures.js';
import * as W from './world.js';
import { basisQuat, CENTRE } from './frame.js';

export const SUN_DIR = new THREE.Vector3(-0.55, 0.62, 0.45).normalize();
export const HAZE = new THREE.Color(0xa9c4dc);

export class Sky {
  constructor(scene, camera) {
    this.camera = camera;
    // gradient dome with the sun glow baked into vertex colours (no custom shaders -> WebGPU friendly); recoloured when the time/weather changes
    const geo = new THREE.SphereGeometry(60000, 40, 28);
    const p = geo.attributes.position; this.dirs = new Float32Array(p.count * 3);
    const d = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { d.set(p.getX(i), p.getY(i), p.getZ(i)).normalize(); this.dirs.set([d.x, d.y, d.z], i * 3); }
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 3), 3));
    this.dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false, transparent: true }));
    this.dome.renderOrder = -100; this.dome.frustumCulled = false;
    scene.add(this.dome);
    // stars (fade in at night) and moon
    const N = 900, sp = new Float32Array(N * 3), sc = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { const u = Math.random() * 2 - 1, a = Math.random() * 6.283, r = Math.sqrt(1 - u * u), k = 0.6 + Math.random() * 0.4; sp.set([Math.cos(a) * r * 55000, u * 55000, Math.sin(a) * r * 55000], i * 3); sc.set([k, k, k * (0.9 + Math.random() * 0.1)], i * 3); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0, fog: false, depthWrite: false, toneMapped: false }));
    this.stars.frustumCulled = false; this.stars.renderOrder = -99; scene.add(this.stars);
    this.moon = new THREE.Mesh(new THREE.CircleGeometry(1700, 24), new THREE.MeshBasicMaterial({ color: 0xe9efff, fog: false, depthWrite: false, toneMapped: false, transparent: true })); this.moon.renderOrder = -98; this.moon.frustumCulled = false; scene.add(this.moon);
    this.clouds = new Clouds(scene);
    this.recolor(SUN_DIR, new THREE.Color(0x2a62b0), HAZE.clone(), new THREE.Color(0xfff1d0), 1);
  }
  /** Rebuild the dome gradient for a sun direction and zenith/horizon colours (sRGB Colors). */
  recolor(sunDir, zen, hor, sunC, glow) {
    const col = this.dome.geometry.attributes.color, n = col.count, dr = this.dirs, tmp = new THREE.Color(), z = zen.clone().convertSRGBToLinear(), h = hor.clone().convertSRGBToLinear(), sc = sunC.clone().convertSRGBToLinear();
    for (let i = 0; i < n; i++) {
      const y = dr[i * 3 + 1], t = Math.pow(Math.max(y, 0), 0.55);
      tmp.copy(h).lerp(z, t);
      const s = Math.max(dr[i * 3] * sunDir.x + y * sunDir.y + dr[i * 3 + 2] * sunDir.z, 0);
      tmp.lerp(sc, (Math.pow(s, 24) * 0.55 + Math.pow(s, 600) * 0.9) * glow);
      col.setXYZ(i, tmp.r, tmp.g, tmp.b);
    }
    col.needsUpdate = true;
  }
  /** The dome (and its sun glow) is built in the local east/up/south frame, so it is turned to match the ground under the camera. */
  update(camPos, t, camera, up) { this.dome.position.copy(camPos); basisQuat(camPos, this.dome.quaternion); this.stars.position.copy(camPos); this.moon.position.copy(camPos).addScaledVector(this.moonDir || SUN_DIR, 50000); this.moon.quaternion.copy(camera.quaternion); this.clouds.update(camPos, t, camera, up); }
}

class Clouds {
  constructor(scene) {
    this.base = [];
    const N = 360, spread = 24000;
    let seed = 7; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const nClusters = 70;
    for (let c = 0; c < nClusters; c++) {
      const cx = (r() - 0.5) * spread, cz = (r() - 0.5) * spread, cy = 1300 + r() * 1100, n = 3 + Math.floor(r() * 4), big = 500 + r() * 700;
      for (let i = 0; i < n && this.base.length < N; i++) {
        this.base.push({ x: cx + (r() - 0.5) * big * 1.6, y: cy + (r() - 0.5) * 120, z: cz + (r() - 0.5) * big * 1.6, s: big * (0.55 + r() * 0.7) });
      }
    }
    this.spread = spread;
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({ map: cloudTexture(), transparent: true, depthWrite: false, opacity: 0.92, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.base.length);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 8;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.sc = new THREE.Vector3();
    this.order = this.base.map((_, i) => i); this.frame = 0; this.pos = this.base.map(() => new THREE.Vector3());
    this.coverage = 0.4; this.base.forEach((b, i) => { b.h = (i * 0.6180339) % 1; });
  }
  update(cam, t, camera, up) {
    const S = this.spread, wind = t * 6, R = W.PLANET.R, r = cam.distanceTo(CENTRE), c = W.chartOf((cam.x - CENTRE.x) / r, (cam.y - CENTRE.y) / r, (cam.z - CENTRE.z) / r, _c), cx = c.x, cz = c.z;
    for (let i = 0; i < this.base.length; i++) {
      const b = this.base[i];
      let dx = b.x + wind - cx, dz = b.z + wind * 0.3 - cz;
      dx = ((dx % S) + S * 1.5) % S - S / 2; dz = ((dz % S) + S * 1.5) % S - S / 2;
      W.dirOfChart(cx + dx, cz + dz, _d); const k = R + b.y; this.pos[i].set(CENTRE.x + _d[0] * k, CENTRE.y + _d[1] * k, CENTRE.z + _d[2] * k);
    }
    if (this.frame++ % 4 === 0) this.order.sort((a, b) => this.pos[b].distanceToSquared(cam) - this.pos[a].distanceToSquared(cam)); // far -> near
    // spherical-ish billboards: all share the camera orientation but keep their roll fixed to the horizon
    const f = this.v.set(0, 0, -1).applyQuaternion(camera.quaternion);
    this.m.lookAt(_z, f, up); this.q.setFromRotationMatrix(this.m);
    for (let k = 0; k < this.order.length; k++) {
      const b = this.base[this.order[k]];
      const on = b.h < this.coverage ? 1 : 0; this.sc.set(b.s * on, b.s * 0.55 * on, 1);
      this.m.compose(this.pos[this.order[k]], this.q, this.sc);
      this.mesh.setMatrixAt(k, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
const _c = { x: 0, z: 0 }, _d = [0, 0, 0], _z = new THREE.Vector3();
