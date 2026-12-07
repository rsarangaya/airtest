// The space layer: planet, moon, stars, sun and atmosphere glow, drawn in their own pass with a huge depth range
// (the normal scene keeps its fine depth precision). Only rendered when you are high enough to see it.
import * as THREE from 'three';
import { PLANET, MOON } from './world.js';

const sphereRot = (() => { // maps the baked texture so that (lon 0, lat 0) sits at +Y (the world's tangent point), east = +X, north = -Z
  const m = new THREE.Matrix4().set(0, 0, -1, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 0, 1);
  return new THREE.Quaternion().setFromRotationMatrix(m);
})();

function radial(stops, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2); stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function moonTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#9b9a97'; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 2400; i++) { const v = 120 + Math.random() * 70; g.fillStyle = `rgba(${v},${v},${v - 4},0.25)`; g.fillRect(Math.random() * 512, Math.random() * 256, 1 + Math.random() * 4, 1 + Math.random() * 4); }
  for (let i = 0; i < 260; i++) { const x = Math.random() * 512, y = Math.random() * 256, r = 2 + Math.pow(Math.random(), 3) * 26; g.strokeStyle = `rgba(60,60,64,${0.2 + Math.random() * 0.3})`; g.lineWidth = 1.2; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.stroke(); g.fillStyle = 'rgba(50,50,56,0.14)'; g.fill(); g.strokeStyle = 'rgba(210,210,206,0.2)'; g.beginPath(); g.arc(x - r * 0.12, y - r * 0.12, r, 3.6, 5.5); g.stroke(); }
  for (let i = 0; i < 8; i++) { g.fillStyle = 'rgba(70,72,80,0.35)'; g.beginPath(); g.ellipse(Math.random() * 512, 40 + Math.random() * 170, 20 + Math.random() * 50, 12 + Math.random() * 30, Math.random(), 0, 6.283); g.fill(); } // maria
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Space {
  constructor() {
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(60, 1, 800, 6e7);
    this.active = false; this.k = 0;
    this.sun = new THREE.DirectionalLight(0xfff2dc, 3.4); this.scene.add(this.sun, new THREE.AmbientLight(0x1c2740, 0.35));
    this.bodies = [   // data for future orbital work: everything (planet + moon) is described by radius, mu and a position function
      { name: PLANET.name, R: PLANET.R, mu: PLANET.mu, pos: () => new THREE.Vector3(...PLANET.centre) },
      { name: MOON.name, R: MOON.R, mu: MOON.mu, pos: () => this.moon.position },
    ];
    // stars
    const N = 2600, sp = new Float32Array(N * 3), sc = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { const u = Math.random() * 2 - 1, a = Math.random() * 6.283, r = Math.sqrt(1 - u * u), k = Math.pow(Math.random(), 2) * 0.9 + 0.1, tint = Math.random(); sp.set([Math.cos(a) * r * 4e7, u * 4e7, Math.sin(a) * r * 4e7], i * 3); sc.set([k * (0.85 + 0.15 * tint), k * 0.95, k * (1 - 0.15 * tint)], i * 3); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, fog: false, toneMapped: false })); this.stars.frustumCulled = false; this.scene.add(this.stars);
    // planet (+ clouds): textures arrive from a worker a moment after load
    this.planetMat = new THREE.MeshStandardMaterial({ color: 0x35607f, roughness: 0.95, metalness: 0 });
    this.planet = new THREE.Mesh(new THREE.SphereGeometry(PLANET.R, 96, 56), this.planetMat); this.planet.position.set(...PLANET.centre); this.planet.quaternion.copy(sphereRot); this.scene.add(this.planet);
    this.cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0, depthWrite: false });
    this.clouds = new THREE.Mesh(new THREE.SphereGeometry(PLANET.R * 1.0045, 96, 56), this.cloudMat); this.clouds.position.copy(this.planet.position); this.clouds.quaternion.copy(sphereRot); this.scene.add(this.clouds);
    // atmosphere limb glow: a billboard behind the planet so the ball hides its inside
    this.glowMat = new THREE.MeshBasicMaterial({ map: radial([[0, 'rgba(90,160,255,0)'], [0.86, 'rgba(90,160,255,0)'], [0.915, 'rgba(110,180,255,0.55)'], [0.945, 'rgba(70,130,255,0.25)'], [1, 'rgba(40,90,255,0)']]), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.glowMat); this.glow.renderOrder = 3; this.scene.add(this.glow);
    // moon
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(MOON.R, 48, 28), new THREE.MeshStandardMaterial({ map: moonTexture(), roughness: 1 })); this.scene.add(this.moon);
    // sun disc + bloom
    this.sunDisc = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: radial([[0, 'rgba(255,255,245,1)'], [0.07, 'rgba(255,250,225,1)'], [0.1, 'rgba(255,230,170,0.5)'], [0.35, 'rgba(255,200,120,0.12)'], [1, 'rgba(255,180,100,0)']]), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false }));
    this.sunDisc.renderOrder = 5; this.scene.add(this.sunDisc);
    try {
      this.worker = new Worker(new URL('./planet-worker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e) => this._textures(e.data); this.worker.postMessage({ w: 1024, h: 512 });
    } catch (err) { this.worker = null; }
  }
  _textures(r) {
    const mk = (data) => { const t = new THREE.DataTexture(data, r.w, r.h, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
    this.planetMat.map = mk(r.col); this.planetMat.color.set(0xffffff); this.planetMat.needsUpdate = true;
    this.cloudMat.map = mk(r.cloud); this.cloudMat.opacity = 0.92; this.cloudMat.needsUpdate = true; this.ready = true;
  }

  /** Per-frame placement. sunDir/moonDir are unit vectors; k = how far into space the camera is (0..1). */
  update(camera, sunDir, moonDir, k, t) {
    this.k = k;
    const cam = this.cam; cam.position.copy(camera.position); cam.quaternion.copy(camera.quaternion); cam.fov = camera.fov; cam.aspect = camera.aspect; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    this.sun.position.copy(sunDir).multiplyScalar(1e6).add(this.planet.position); this.sun.target.position.copy(this.planet.position); this.sun.target.updateMatrixWorld();
    this.clouds.rotation.y += 0.00002; // clouds drift slowly relative to the ground
    this.moon.position.copy(this.planet.position).addScaledVector(moonDir, MOON.dist);
    // stars follow the camera so they stay at infinity
    this.stars.position.copy(camera.position); this.stars.material.opacity = 1;
    // glow billboard sits one radius behind the planet centre, scaled to hug the limb
    const toC = _v.copy(this.planet.position).sub(camera.position), D = toC.length(), dir = toC.multiplyScalar(1 / D);
    const alt = D - PLANET.R; this.glow.visible = alt > 8000 && D > PLANET.R * 1.001;
    if (this.glow.visible) {
      const ang = Math.asin(Math.min(0.999, PLANET.R / D)), D2 = D + PLANET.R * 0.6, S = D2 * Math.tan(ang) * 1.08;
      this.glow.position.copy(camera.position).addScaledVector(dir, D2); this.glow.scale.setScalar(S); this.glow.quaternion.copy(camera.quaternion);
      const lit = 0.5 + 0.5 * dir.dot(sunDir) * -1; this.glowMat.opacity = (0.25 + 0.75 * lit) * Math.min(1, k * 2.2);
    }
    // sun disc far away in the sun's direction
    this.sunDisc.position.copy(camera.position).addScaledVector(sunDir, 3e7); this.sunDisc.scale.setScalar(3e7 * 0.07); this.sunDisc.quaternion.copy(camera.quaternion);
    this.sunDisc.visible = k > 0.15;
  }

  /** Draws space, then the normal scene on top. Falls back to a single pass if space is not active. */
  render(renderer, scene, camera, bg) {
    if (!this.active) { scene.background = bg; renderer.autoClear = true; renderer.render(scene, camera); return; }
    scene.background = null; renderer.autoClear = false; renderer.setClearColor(0x010208, 1);
    renderer.clear(); renderer.render(this.scene, this.cam);
    renderer.clearDepth(); renderer.render(scene, camera);
  }
}
const _v = new THREE.Vector3();
