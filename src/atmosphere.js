// Time of day + weather. Drives sky colours, sun/moon light, fog, clouds, rain, wind/turbulence and lightning.
import * as THREE from 'three';
import { newFrame, frameAt } from './frame.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const C = (h) => new THREE.Color(h);
const PAL = { dayZ: C(0x2a62b0), dayH: C(0xa9c4dc), duskZ: C(0x35457a), duskH: C(0xf0905a), nightZ: C(0x02050d), nightH: C(0x0b1424), grayZ: C(0x5d6873), grayH: C(0x808a93) };

export const WEATHER = {
  clear: { cloud: 0.35, dark: 0, fog: 5.2e-5, rain: 0, wind: 1.5, turb: 0.04 },
  cloudy: { cloud: 0.75, dark: 0.25, fog: 6e-5, rain: 0, wind: 4, turb: 0.12 },
  overcast: { cloud: 1, dark: 0.6, fog: 1.1e-4, rain: 0, wind: 8, turb: 0.25 },
  fog: { cloud: 0.5, dark: 0.25, fog: 6e-4, rain: 0, wind: 2, turb: 0.05 },
  rain: { cloud: 1, dark: 0.8, fog: 2.2e-4, rain: 0.7, wind: 9, turb: 0.45 },
  storm: { cloud: 1, dark: 1, fog: 3.5e-4, rain: 1, wind: 16, turb: 0.9 },
};
export const WEATHER_IDS = Object.keys(WEATHER);
export const FLOW = { off: 0, slow: 1 / 180, normal: 1 / 60, fast: 1 / 15 }; // game hours per real second

export class Atmosphere {
  constructor({ scene, sky, sun, hemi, cities, onThunder }) {
    Object.assign(this, { scene, sky, sun, hemi, cities, onThunder });
    this.hour = 11; this.flow = 'off'; this.weather = 'clear'; this.cur = { ...WEATHER.clear };
    this.sunDir = new THREE.Vector3(); this.moonDir = new THREE.Vector3(); this.lastE = 9; this.lastD = 9;
    this.night = 0; this.fogColor = new THREE.Color(); this.lightningT = 8; this.flashT = 0; this.rainOn = 0;
    this.bg = scene.background; this.spaceK = 0; this._sk = 0;
    this.flashEl = document.getElementById('flash'); this.wind = new THREE.Vector3(); this.turb = 0;
    this.fr = newFrame(); this.sunL = new THREE.Vector3(0, 1, 0); this.lastSL = new THREE.Vector3(); this.e = 1; this.camP = new THREE.Vector3(0, 1, 0);   // fr = local frame under the camera
    // rain: one LineSegments draw call; particles live in a box around the camera
    this.N = 1800; this.rp = new Float32Array(this.N * 3); for (let i = 0; i < this.N; i++) this.rp.set([(Math.random() - 0.5) * 90, (Math.random() - 0.5) * 90, (Math.random() - 0.5) * 90], i * 3);
    const g = new THREE.BufferGeometry(); this.rpos = new Float32Array(this.N * 6); g.setAttribute('position', new THREE.BufferAttribute(this.rpos, 3).setUsage(THREE.DynamicDrawUsage));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xb4c4d8, transparent: true, opacity: 0.38, depthWrite: false, fog: false })); this.rain.frustumCulled = false; this.rain.renderOrder = 10; this.rain.visible = false; scene.add(this.rain);
    this.apply(true);
  }
  setWeather(id) { if (WEATHER[id]) this.weather = id; }
  setHour(h) { this.hour = ((h % 24) + 24) % 24; this.lastE = 9; }
  get clock() { const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60); return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'); }

  /** World sun direction from the hour (at the origin: rises in the east at 06:00, sets in the west at 18:00). Local time elsewhere on the planet follows from the geometry. */
  _sun() { const a = (this.hour - 6) / 12 * Math.PI; this.sunDir.set(Math.cos(a), Math.sin(a) * 0.88, 0.4).normalize(); this.moonDir.copy(this.sunDir).negate(); }
  apply(force) {
    this._sun(); const F = this.fr, sd = this.sunDir, e = sd.dot(F.up), cur = this.cur, dark = cur.dark; this.e = e;
    this.sunL.set(sd.dot(F.east), e, sd.dot(F.south));              // sun in the local (east, up, south) frame the sky dome lives in
    const dayK = smooth(-0.12, 0.3, e), duskK = Math.max(0, 1 - Math.abs(e - 0.02) / 0.22) * (1 - dark * 0.6);
    if (!force && Math.abs(e - this.lastE) < 0.004 && this.sunL.dot(this.lastSL) > 0.99995 && Math.abs(dark - this.lastD) < 0.01) return;
    this.lastE = e; this.lastD = dark; this.lastSL.copy(this.sunL);
    const zen = PAL.nightZ.clone().lerp(PAL.dayZ, dayK).lerp(PAL.duskZ, duskK * 0.7), hor = PAL.nightH.clone().lerp(PAL.dayH, dayK).lerp(PAL.duskH, duskK * 0.85);
    const gz = PAL.grayZ.clone().multiplyScalar(0.12 + 0.88 * dayK), gh = PAL.grayH.clone().multiplyScalar(0.12 + 0.88 * dayK);
    zen.lerp(gz, dark * 0.85); hor.lerp(gh, dark * 0.85);
    const sunC = C(0xfff1d0).lerp(C(0xff8a40), duskK);
    this.sky.recolor(this.sunL, zen, hor, sunC, (1 - dark * 0.9) * smooth(-0.15, 0.05, e));
    this.sky.moonDir = this.moonDir;
    this.fogColor.copy(hor).convertSRGBToLinear(); this.scene.fog.color.copy(this.fogColor); this.bg.copy(this.fogColor);
    // lights
    const sunI = 3.4 * smooth(0, 0.25, e) * (1 - 0.65 * dark), moonI = 0.65 * smooth(0, 0.2, -e) * (1 - 0.6 * dark);
    this.baseSun = e >= 0 ? sunI : moonI;
    this.sun.color.set(e >= 0 ? 0xfff0d8 : 0x9fb4ff).lerp(C(0xff9a50), e >= 0 ? duskK * 0.8 : 0);
    this.hemi.intensity = (0.34 + 1.0 * dayK * (1 - 0.3 * dark) + 0.05 * (1 - dayK)) * (1 - 0.85 * this.spaceK);   // no air, no sky light
    this.hemi.color.copy(C(0x1c2a48).lerp(C(0xbcd6ff), dayK)); this.hemi.groundColor.copy(C(0x14140f).lerp(C(0x6b6a52), dayK));
    this.night = 1 - smooth(-0.1, 0.12, e);
    this.sky.stars.material.opacity = smooth(0.05, -0.2, e) * (1 - dark * 0.92);
    this.sky.moon.visible = -e > -0.05; this.sky.moon.material.opacity = (1 - dark) * smooth(0.0, -0.15, e);
    const cm = this.sky.clouds.mesh.material; cm.color.set(0xffffff).lerp(C(0x6f7882), dark).multiplyScalar(0.16 + 0.84 * dayK).lerp(C(0xf0a070).multiplyScalar(0.8), duskK * 0.35);
    if (this.cities) this.cities.setNight(this.night);
  }

  update(dt, cam, camVel) {
    this.hour = (this.hour + dt * FLOW[this.flow]) % 24;
    frameAt(this.camP.copy(cam), this.fr); const F = this.fr;
    this.hemi.position.copy(F.up);
    if (Math.abs(this.spaceK - this._sk) > 0.01) { this._sk = this.spaceK; this.lastE = 9; }
    const T = WEATHER[this.weather], k = 1 - Math.exp(-dt * 0.25), c = this.cur;
    for (const key of Object.keys(T)) c[key] += (T[key] - c[key]) * k;
    this.apply(false);
    this.scene.fog.density = c.fog; this.sky.clouds.coverage = c.cloud;
    // directional light follows the sun (or moon); lightning briefly overexposes it
    const dir = this.e >= 0 ? this.sunDir : this.moonDir; this.sun.userData.dir = dir;
    this.flashT = Math.max(0, this.flashT - dt * 5);
    this.sun.intensity = this.baseSun + this.flashT * 6;
    // wind + turbulence handed to the flight model by the caller
    this.wind.copy(F.east).multiplyScalar(Math.cos(0.6) * c.wind).addScaledVector(F.south, Math.sin(0.6) * c.wind); this.turb = c.turb;
    // rain
    const ri = c.rain; this.rain.visible = ri > 0.03;
    if (this.rain.visible) {
      const n = Math.floor(this.N * ri), pos = this.rpos, rp = this.rp, fall = 30, vx = this.wind.x - F.up.x * fall - camVel.x, vy = this.wind.y - F.up.y * fall - camVel.y, vz = this.wind.z - F.up.z * fall - camVel.z;
      for (let i = 0; i < n; i++) {
        let x = rp[i * 3] + vx * dt, y = rp[i * 3 + 1] + vy * dt, z = rp[i * 3 + 2] + vz * dt;
        if (x > 45) x -= 90; else if (x < -45) x += 90; if (y > 45) y -= 90; else if (y < -45) y += 90; if (z > 45) z -= 90; else if (z < -45) z += 90;
        rp[i * 3] = x; rp[i * 3 + 1] = y; rp[i * 3 + 2] = z;
        const l = 0.045; pos[i * 6] = cam.x + x; pos[i * 6 + 1] = cam.y + y; pos[i * 6 + 2] = cam.z + z; pos[i * 6 + 3] = cam.x + x - vx * l; pos[i * 6 + 4] = cam.y + y - vy * l; pos[i * 6 + 5] = cam.z + z - vz * l;
      }
      this.rain.geometry.attributes.position.needsUpdate = true; this.rain.geometry.setDrawRange(0, n * 2);
      this.rain.material.opacity = 0.18 + 0.25 * ri * (0.4 + 0.6 * (1 - this.night * 0.6));
    }
    // lightning in storms
    if (this.weather === 'storm') {
      this.lightningT -= dt;
      if (this.lightningT <= 0) {
        this.lightningT = 4 + Math.random() * 9; this.flashT = 1;
        if (this.flashEl) { this.flashEl.style.transition = 'none'; this.flashEl.style.opacity = 0.35; void this.flashEl.offsetWidth; this.flashEl.style.transition = 'opacity .5s ease-out'; this.flashEl.style.opacity = 0; }
        if (this.onThunder) setTimeout(this.onThunder, 400 + Math.random() * 2500);
      }
    }
  }
}
