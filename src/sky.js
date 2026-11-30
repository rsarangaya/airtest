import * as THREE from 'three';
import { cloudTexture } from './textures.js';

export const SUN_DIR = new THREE.Vector3(-0.55, 0.62, 0.45).normalize();
export const HAZE = new THREE.Color(0xa9c4dc);

export class Sky {
  constructor(scene, camera) {
    this.camera = camera;
    // gradient dome with a sun glow baked into vertex colours (no custom shaders needed -> WebGPU friendly)
    const geo = new THREE.SphereGeometry(60000, 48, 32);
    const p = geo.attributes.position, col = new Float32Array(p.count * 3);
    const zen = new THREE.Color(0x2a62b0).convertSRGBToLinear(), hor = HAZE.clone().convertSRGBToLinear();
    const sunC = new THREE.Color(0xfff1d0).convertSRGBToLinear(), tmp = new THREE.Color(), d = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      d.set(p.getX(i), p.getY(i), p.getZ(i)).normalize();
      const t = Math.pow(Math.max(d.y, 0), 0.55);
      tmp.copy(hor).lerp(zen, t);
      const s = Math.max(d.dot(SUN_DIR), 0);
      tmp.lerp(sunC, Math.pow(s, 24) * 0.55 + Math.pow(s, 600) * 0.9);
      col.set([tmp.r, tmp.g, tmp.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }));
    this.dome.renderOrder = -100; this.dome.frustumCulled = false;
    scene.add(this.dome);
    this.clouds = new Clouds(scene);
  }
  update(camPos, t, camera) { this.dome.position.copy(camPos); this.clouds.update(camPos, t, camera); }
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
  }
  update(cam, t, camera) {
    const S = this.spread, wind = t * 6;
    for (let i = 0; i < this.base.length; i++) {
      const b = this.base[i];
      let dx = b.x + wind - cam.x, dz = b.z + wind * 0.3 - cam.z;
      dx = ((dx % S) + S * 1.5) % S - S / 2; dz = ((dz % S) + S * 1.5) % S - S / 2;
      this.pos[i].set(cam.x + dx, b.y, cam.z + dz);
    }
    if (this.frame++ % 4 === 0) this.order.sort((a, b) => this.pos[b].distanceToSquared(cam) - this.pos[a].distanceToSquared(cam)); // far -> near
    // spherical-ish billboards: all share the camera orientation but keep their roll fixed to the horizon
    const f = this.v.set(0, 0, -1).applyQuaternion(camera.quaternion);
    this.m.lookAt(new THREE.Vector3(), f, new THREE.Vector3(0, 1, 0)); this.q.setFromRotationMatrix(this.m);
    for (let k = 0; k < this.order.length; k++) {
      const b = this.base[this.order[k]];
      this.sc.set(b.s, b.s * 0.55, 1);
      this.m.compose(this.pos[this.order[k]], this.q, this.sc);
      this.mesh.setMatrixAt(k, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
