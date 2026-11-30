// Geometry-clipmap terrain: 7 concentric 128x128 rings whose spacing doubles each level.
// Heights/normals/colours are generated in a web worker; the rings snap to their own grid so
// nothing swims.  As the plane climbs the nearer rings simply stop mattering - the view "zooms out".
import * as THREE from 'three';
import { RING_N, RING_SPACING, RING_SNAP, terrainChunk } from './world.js';
import { detailTexture, waterNormal } from './textures.js';

export class Terrain {
  constructor(scene) {
    this.scene = scene;
    this.levels = [];
    this.ready = false;
    const N = RING_N, V = (N + 1) * (N + 1);
    const tex = detailTexture();
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, map: tex, roughness: 1, metalness: 0 });
    for (let k = 0; k < RING_SPACING.length; k++) {
      const s = RING_SPACING[k];
      const pos = new Float32Array(V * 3), nor = new Float32Array(V * 3), col = new Float32Array(V * 3), uv = new Float32Array(V * 2);
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const v = j * (N + 1) + i;
        pos[v * 3] = (i - N / 2) * s; pos[v * 3 + 2] = (j - N / 2) * s;
        nor[v * 3 + 1] = 1; uv[v * 2] = i / 4; uv[v * 2 + 1] = j / 4;
      }
      const idx = [], hole = k === 0 ? 0 : 0.8 * N / 4;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        if (k > 0 && Math.abs(i + 0.5 - N / 2) < hole && Math.abs(j + 0.5 - N / 2) < hole) continue;
        const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, this.material);
      mesh.frustumCulled = false; mesh.visible = false;
      mesh.receiveShadow = k < 2; mesh.renderOrder = -10 + (6 - k);
      scene.add(mesh);
      this.levels.push({ mesh, geo, cx: NaN, cz: NaN, pending: false, loaded: false });
    }
    try {
      this.worker = new Worker(new URL('./terrain-worker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e) => this._apply(e.data);
      this.worker.onerror = () => { this.worker = null; };
    } catch (e) { this.worker = null; }
  }

  _apply(r) {
    const L = this.levels[r.level]; L.pending = false;
    const pos = L.geo.attributes.position, nor = L.geo.attributes.normal, col = L.geo.attributes.color;
    const p = pos.array;
    for (let v = 0; v < r.h.length; v++) p[v * 3 + 1] = r.h[v];
    nor.array.set(r.n); col.array.set(r.c);
    pos.needsUpdate = nor.needsUpdate = col.needsUpdate = true;
    L.cx = r.cx; L.cz = r.cz;
    L.mesh.position.set(r.cx, -0.015 * RING_SPACING[r.level], r.cz);
    L.mesh.visible = true; L.loaded = true;
    this.ready = this.levels.every((l) => l.loaded);
  }

  update(px, pz) {
    let syncBudget = 1;
    for (let k = 0; k < this.levels.length; k++) {
      const L = this.levels[k], snap = RING_SNAP[k];
      const cx = Math.round(px / snap) * snap, cz = Math.round(pz / snap) * snap;
      if (L.pending || (L.cx === cx && L.cz === cz)) continue;
      if (this.worker) { L.pending = true; this.worker.postMessage({ level: k, cx, cz }); }
      else if (syncBudget-- > 0) this._apply(terrainChunk(k, cx, cz));
    }
  }
}

export class Water {
  constructor(scene) {
    const n = waterNormal(); n.repeat.set(4000, 4000);
    this.normal = n;
    const mat = new THREE.MeshStandardMaterial({ color: 0x1d6f93, roughness: 0.16, metalness: 0.0, normalMap: n, normalScale: new THREE.Vector2(0.55, 0.55), transparent: true, opacity: 0.9 });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(160000, 160000), mat);
    this.mesh.rotation.x = -Math.PI / 2; this.mesh.renderOrder = 5;
    scene.add(this.mesh);
  }
  update(px, pz, t) {
    const tile = 160000 / 4000;
    this.mesh.position.set(Math.round(px / tile) * tile, 0, Math.round(pz / tile) * tile);
    this.normal.offset.set((t * 0.004) % 1, (t * 0.0025) % 1);
  }
}
