// Pure-math world definition: shared by the main thread, the terrain worker and node tests.
// No three.js imports on purpose.
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- noise
function hash(ix, iz) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return (a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz) * 2 - 1;
}
function octaves(baseWave, minWave, maxOct) {
  return Math.max(1, Math.min(maxOct, 1 + Math.floor(Math.log2(baseWave / minWave))));
}
function fbm(x, z, baseWave, minWave, maxOct) {
  const n = octaves(baseWave, minWave, maxOct);
  let fx = x / baseWave, fz = z / baseWave, a = 1, s = 0;
  for (let i = 0; i < n; i++) {
    s += a * vnoise(fx, fz); a *= 0.5;
    const nx = fx * 1.6 - fz * 1.2 + 17.3, nz = fx * 1.2 + fz * 1.6 - 9.1;
    fx = nx; fz = nz;
  }
  return s * 0.55;
}
function ridged(x, z, baseWave, minWave, maxOct) {
  const n = octaves(baseWave, minWave, maxOct);
  let fx = x / baseWave, fz = z / baseWave, a = 0.5, s = 0;
  for (let i = 0; i < n; i++) {
    let v = 1 - Math.abs(vnoise(fx, fz)); v *= v;
    s += a * v; a *= 0.5;
    const nx = fx * 1.6 - fz * 1.2 + 5.7, nz = fx * 1.2 + fz * 1.6 + 2.3;
    fx = nx; fz = nz;
  }
  return s;
}

export { fbm };

// ---------------------------------------------------------------- planet + moon (the flat game world is the tangent patch at the origin)
export const PLANET = { R: 150000, g0: 9.81, name: 'Skyhaven' };
PLANET.mu = PLANET.g0 * PLANET.R * PLANET.R;          // surface gravity g0
PLANET.centre = [0, -PLANET.R, 0];                    // the world's y = 0 plane is tangent to the planet at the origin
export const MOON = { name: 'Luna', R: 35000, dist: 900000, g0: 1.6 };
MOON.mu = MOON.g0 * MOON.R * MOON.R;
export const GV = { g: PLANET.g0, x: 0, y: -1, z: 0 };

// ---------------------------------------------------------------- places
export const AIRFIELDS = [
  { id: 'A', name: 'Skyhaven Field', x: 0, z: 0, heading: 0, len: 1800, wid: 36 },
  { id: 'B', name: 'Cape Harbor Airstrip', x: 4300, z: -11200, heading: Math.PI / 3, len: 1500, wid: 32 },
];
const A = AIRFIELDS[0], B = AIRFIELDS[1];

export const CITIES = [
  { id: 'brookfield', name: 'Brookfield', x: 7500, z: -3000, r: 950 },
  { id: 'laurel', name: 'Port Laurel', x: -2500, z: -2750, r: 800 },
  { id: 'harborview', name: 'Harborview', x: 3000, z: -9500, r: 650 },
];

const fwd = (h) => [Math.sin(h), -Math.cos(h)];
const rgt = (h) => [Math.cos(h), Math.sin(h)];

// ---------------------------------------------------------------- terrain
const SEA_X = [-9500, -2800];
export function heightRaw(x, z, minWave = 20, noSea = false) {
  let h = 135 + 200 * fbm(x, z, 18000, minWave, 4);
  if (!noSea) { h -= 420 * (1 - smooth(SEA_X[0], SEA_X[1], x)); h -= 380 * smooth(-12000, -16000, z); } // western and northern sea
  const dA = Math.hypot(x - A.x, z - A.z), dB = Math.hypot(x - B.x, z - B.z);
  let clear = smooth(2200, 5500, dA) * smooth(2200, 5500, dB);
  for (const c of CITIES) clear *= smooth(c.r + 600, c.r + 2200, Math.hypot(x - c.x, z - c.z));
  const mm = smooth(-0.25, 0.12, fbm(x + 31000, z - 17000, 11000, minWave, 3) + 0.1);
  const r = minWave > 2500 ? 0.3 : ridged(x, z, 3600, minWave, 5);   // coarse (planet-scale) sampling: smooth mid-height ranges instead of pixel-sized ridges
  h += mm * clear * 3000 * Math.pow(r, 1.7);
  if (minWave < 600) h += (14 + 26 * clear) * fbm(x, z, 900, minWave, 4) * 2;   // small hills: skipped for coarse (planet-scale) sampling
  if (minWave <= 30) h += 2.2 * vnoise(x / 24, z / 24);
  return h;
}

const rects = [];   // flat airfield zones
const circles = []; // flat city zones
export const paved = []; // concrete/asphalt rectangles for surface queries

function addRect(list, cx, cz, heading, hu, hv, extra) {
  const [fx, fz] = fwd(heading), [rx, rz] = rgt(heading);
  const o = { cx, cz, fx, fz, rx, rz, hu, hv, ...extra };
  list.push(o); return o;
}

for (const a of AIRFIELDS) {
  a.alt = Math.max(36, heightRaw(a.x, a.z, 150));
  const [fx, fz] = fwd(a.heading), [rx, rz] = rgt(a.heading);
  a.fwd = [fx, fz]; a.right = [rx, rz];
  // flat zone (runway + apron side at negative v)
  const zoff = a.id === 'A' ? -60 : -50;
  addRect(rects, a.x + rx * zoff, a.z + rz * zoff, a.heading, a.len / 2 + 120, 150, { alt: a.alt, R2: Math.pow(a.len / 2 + 120 + 150 + 320, 2), m: 320, ox: a.x, oz: a.z });
  addRect(paved, a.x, a.z, a.heading, a.len / 2, a.wid / 2, { alt: a.alt });
}
// Airfield A apron + taxi lane (world axis aligned: heading 0)
export const APRON_A = { cx: -56, cz: 395, hu: 60, hv: 44 };
addRect(paved, APRON_A.cx, APRON_A.cz, 0, APRON_A.hu, APRON_A.hv, { alt: A.alt });
// Airfield B apron on the "left" side of the runway
export const APRON_B = { u: 120, v: -52, hu: 90, hv: 28 };
{
  const [fx, fz] = B.fwd, [rx, rz] = B.right;
  addRect(paved, B.x + fx * APRON_B.u + rx * APRON_B.v, B.z + fz * APRON_B.u + rz * APRON_B.v, B.heading, APRON_B.hu, APRON_B.hv, { alt: B.alt });
}
for (const c of CITIES) {
  c.alt = Math.max(22, heightRaw(c.x, c.z, 200));
  circles.push({ cx: c.x, cz: c.z, r: c.r, alt: c.alt, m: 260, R2: Math.pow(c.r + 260, 2), ox: c.x, oz: c.z });
}

const S = { air: 0, city: 0 }; // side-channel from sampleHeight
export function sampleHeight(x, z, minWave = 20) {
  let h = heightRaw(x, z, minWave), air = 0, city = 0;
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i], dx = x - r.cx, dz = z - r.cz;
    if (dx * dx + dz * dz > r.R2) continue;
    const u = dx * r.fx + dz * r.fz, v = dx * r.rx + dz * r.rz;
    const d = Math.hypot(Math.max(Math.abs(u) - r.hu, 0), Math.max(Math.abs(v) - r.hv, 0));
    const w = 1 - smooth(0, r.m, d);
    if (w > 0) { const tx = x - r.ox, tz = z - r.oz; h += (r.alt + (tx * tx + tz * tz) / (2 * PLANET.R) - h) * w; if (w > air) air = w; }
  }
  for (let i = 0; i < circles.length; i++) {
    const c = circles[i], dx = x - c.cx, dz = z - c.cz;
    if (dx * dx + dz * dz > c.R2) continue;
    const w = 1 - smooth(0, c.m, Math.max(Math.hypot(dx, dz) - c.r, 0));
    if (w > 0) { const tx = x - c.ox, tz = z - c.oz; h += (c.alt + (tx * tx + tz * tz) / (2 * PLANET.R) - h) * w; if (w > city) city = w; }
  }
  S.air = air; S.city = city;
  return h;
}
export const height = (x, z, minWave = 20) => sampleHeight(x, z, minWave);
/** 0..1 how strongly the terrain is flattened (no trees / buildings should spawn where > 0). */
/** Height with the fine detail octave dropped, plus how flattened the spot is (read via flatNow()). Cheap enough for scattering trees. */
export const heightCoarse = (x, z) => sampleHeight(x, z, 31);
export const flatNow = () => Math.max(S.air, S.city);
export function flattenWeight(x, z) { sampleHeight(x, z, 400); return Math.max(S.air, S.city); }

export function normalAt(x, z, out = [0, 1, 0], e = 6) {
  const hx = height(x - e, z) - height(x + e, z), hz = height(x, z - e) - height(x, z + e);
  const l = Math.hypot(hx, 2 * e, hz);
  out[0] = hx / l; out[1] = 2 * e / l; out[2] = hz / l; return out;
}

/** 0 = grass/dirt, 1 = paved */
export function surfaceAt(x, z) {
  for (let i = 0; i < paved.length; i++) {
    const r = paved[i], dx = x - r.cx, dz = z - r.cz;
    const u = dx * r.fx + dz * r.fz, v = dx * r.rx + dz * r.rz;
    if (Math.abs(u) <= r.hu && Math.abs(v) <= r.hv) return 1;
  }
  return 0;
}

/** Ground the wheels roll on: height plus micro-bumps. kind: 1 = paved, 0 = mowed airfield grass, 2 = wild terrain (rough, soft). */
export const G = { kind: 0 };
export function heightGround(x, z) {
  const h = sampleHeight(x, z, 20), air = S.air;
  if (surfaceAt(x, z) === 1) { G.kind = 1; return h; }
  if (air > 0.5) { G.kind = 0; return h + 0.03 * vnoise(x / 3, z / 3); }
  G.kind = 2; return h + 0.17 * vnoise(x / 2.7, z / 2.7) + 0.13 * vnoise(x / 9, z / 9);
}

export function forestMask(x, z) {
  const f = vnoise(x / 900 + 5.5, z / 900 - 3.3) * 0.65 + vnoise(x / 260, z / 260) * 0.35;
  return smooth(-0.1, 0.22, f);
}

// ---------------------------------------------------------------- colours (linear)
const SRGB = (r, g, b) => [Math.pow(r, 2.2), Math.pow(g, 2.2), Math.pow(b, 2.2)];
const C = {
  sand: SRGB(0.78, 0.72, 0.52), grass: SRGB(0.28, 0.45, 0.17), dry: SRGB(0.47, 0.47, 0.24),
  forest: SRGB(0.12, 0.26, 0.10), rock: SRGB(0.46, 0.43, 0.39), tundra: SRGB(0.44, 0.46, 0.36),
  snow: SRGB(0.93, 0.95, 0.98), deep: SRGB(0.03, 0.10, 0.17), shallow: SRGB(0.45, 0.50, 0.40),
  mowed: SRGB(0.33, 0.50, 0.20), city: SRGB(0.38, 0.38, 0.40),
};
const mix3 = (a, b, t, o) => { o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; o[2] = a[2] + (b[2] - a[2]) * t; };
const tmp = [0, 0, 0];
export function groundColor(x, z, h, ny, air, city, out) {
  const n1 = vnoise(x * 0.004, z * 0.004), n2 = vnoise(x * 0.025, z * 0.025);
  if (h < 0) { mix3(C.deep, C.shallow, smooth(-70, 0, h), out); }
  else {
    mix3(C.grass, C.dry, n1 * 0.5 + 0.5, out);
    mix3(out, C.forest, forestMask(x, z) * 0.85 * (1 - smooth(500, 900, h)), out);
    mix3(out, C.tundra, smooth(650, 1000, h), out);
    const rock = Math.max(smooth(0.22, 0.5, 1 - ny), smooth(950, 1500, h) * 0.8);
    mix3(out, C.rock, rock, out);
    const snow = smooth(1250, 1450, h + n1 * 120) * (1 - smooth(0.35, 0.6, 1 - ny));
    mix3(out, C.snow, snow, out);
    mix3(out, C.sand, 1 - smooth(1.5, 7, h + n1 * 3), out);
  }
  const k = 1 + 0.14 * n2;
  out[0] *= k; out[1] *= k; out[2] *= k;
  if (air > 0) mix3(out, C.mowed, air * 0.9, out);
  if (city > 0) mix3(out, C.city, city, out);
  return out;
}
/** Colour for the minimap raster. */
export function mapColor(x, z, out) {
  const h = height(x, z, 300);
  const nx = height(x - 80, z, 300) - height(x + 80, z, 300), nz = height(x, z - 80, 300) - height(x, z + 80, 300);
  const l = Math.hypot(nx, 160, nz);
  groundColor(x, z, h, 160 / l, S.air, S.city, out);
  // hillshade (light from the north-west)
  const shade = clamp(0.75 + 1.1 * ((nx / l) * -0.5 + (nz / l) * -0.5), 0.45, 1.3);
  out[0] *= shade; out[1] *= shade; out[2] *= shade;
  return out;
}

// ---------------------------------------------------------------- terrain clipmap chunk
export const RING_N = 128;
export const RING_SPACING = [8, 16, 32, 64, 128, 256, 512];
export const RING_SNAP = RING_SPACING.map((s) => s * 8); // multiple of the 4-cell texture tile; fewer rebuilds while flying fast

export function terrainChunk(level, cx, cz) {
  const N = RING_N, s = RING_SPACING[level], minWave = Math.max(20, s * 2.5);
  const W = N + 3, V = (N + 1) * (N + 1), half = N / 2;
  const H = new Float32Array(W * W), air = new Float32Array(W * W), city = new Float32Array(W * W);
  for (let j = -1; j <= N + 1; j++) {
    for (let i = -1; i <= N + 1; i++) {
      const k = (j + 1) * W + (i + 1);
      H[k] = sampleHeight(cx + (i - half) * s, cz + (j - half) * s, minWave);
      air[k] = S.air; city[k] = S.city;
    }
  }
  const h = new Float32Array(V), n = new Float32Array(V * 3), c = new Float32Array(V * 3), col = [0, 0, 0];
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      const k = (j + 1) * W + (i + 1), v = j * (N + 1) + i;
      const gx = (H[k - 1] - H[k + 1]) / (2 * s), gz = (H[k - W] - H[k + W]) / (2 * s);
      const l = Math.hypot(gx, 1, gz);
      n[v * 3] = gx / l; n[v * 3 + 1] = 1 / l; n[v * 3 + 2] = gz / l;
      h[v] = H[k];
      groundColor(cx + (i - half) * s, cz + (j - half) * s, H[k], 1 / l, air[k], city[k], col);
      c[v * 3] = col[0]; c[v * 3 + 1] = col[1]; c[v * 3 + 2] = col[2];
    }
  }
  return { level, cx, cz, h, n, c };
}

// ---------------------------------------------------------------- cities
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const BLOCK = 74;
export function generateBuildings() {
  const out = [];
  CITIES.forEach((c, ci) => {
    const rnd = rng(1234 + ci * 77);
    const n = Math.ceil(c.r / BLOCK);
    for (let bj = -n; bj <= n; bj++) for (let bi = -n; bi <= n; bi++) {
      const bx = bi * BLOCK, bz = bj * BLOCK, d = Math.hypot(bx, bz);
      if (d > c.r * 0.96) continue;
      if (rnd() < 0.12) continue; // park / empty lot
      const centre = Math.pow(1 - d / c.r, 1.6);
      const sub = 2;
      for (let sj = 0; sj < sub; sj++) for (let si = 0; si < sub; si++) {
        if (rnd() < 0.1) continue;
        const w = 16 + rnd() * 10, dd = 16 + rnd() * 10;
        const x = c.x + bx + (si - 0.5) * 28 + (rnd() - 0.5) * 2, z = c.z + bz + (sj - 0.5) * 28 + (rnd() - 0.5) * 2;
        let h = 9 + rnd() * 14 + centre * rnd() * 95;
        if (rnd() < 0.06 * (0.3 + centre)) h += 40 + rnd() * 50;
        out.push({ x, z, w, d: dd, h, y: c.alt, city: ci });
      }
    }
  });
  return out;
}


// =====================================================================================================
// SPHERE: the planet is centred at PLANET.centre; the old flat world is the "chart" (x east, z south, arc length)
// around the tangent point at the origin. Near the origin the real game terrain is used; far away a 3D-noise
// planet takes over (no poles, no seams). Zones (airfields, cities) are flat planes tangent to the sphere.
// =====================================================================================================
const R_ = PLANET.R, CX = PLANET.centre[0], CY = PLANET.centre[1], CZ = PLANET.centre[2];

function hash3(ix, iy, iz) { let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export function vnoise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10), w = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(hash3(ix, iy, iz), hash3(ix + 1, iy, iz), u), l(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), u), v), l(l(hash3(ix, iy, iz + 1), hash3(ix + 1, iy, iz + 1), u), l(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), u), v), w) * 2 - 1;
}
/** fbm on the unit sphere: freq = features per radius; octaves stop at wavelength minWave (metres). */
function fbm3(dx, dy, dz, freq, minWave, maxOct) {
  const wave0 = 2 * Math.PI * R_ / freq, n = Math.max(1, Math.min(maxOct, 1 + Math.floor(Math.log2(wave0 / minWave))));
  let f = freq, a = 1, s = 0, ox = 17.3, oy = -9.1, oz = 4.7;
  for (let i = 0; i < n; i++) { s += a * vnoise3(dx * f + ox, dy * f + oy, dz * f + oz); a *= 0.5; f *= 2.03; ox += 31.7; oy -= 13.1; oz += 7.3; }
  return s * 0.55;
}
function ridged3(dx, dy, dz, freq, minWave, maxOct) {
  const wave0 = 2 * Math.PI * R_ / freq, n = Math.max(1, Math.min(maxOct, 1 + Math.floor(Math.log2(wave0 / minWave))));
  let f = freq, a = 0.5, s = 0;
  for (let i = 0; i < n; i++) { let v = 1 - Math.abs(vnoise3(dx * f + 5.7, dy * f + 2.3, dz * f - 8.1)); v *= v; s += v * a; a *= 0.5; f *= 2.03; }
  return s;
}
/** Planet-scale terrain on the unit direction (dx,dy,dz): oceans, continents, mountain ranges. */
export function farHeight(dx, dy, dz, minWave = 20) {
  let h = -260 + 1500 * fbm3(dx, dy, dz, 2.2, minWave, 6);                                   // continents / oceans
  const mm = smooth(-0.1, 0.3, fbm3(dx + 3, dy, dz, 3.5, Math.max(minWave, 2000), 3));
  const r = minWave > 2500 ? 0.3 : ridged3(dx, dy, dz, 14, minWave, 6);
  h += mm * 2800 * Math.pow(r, 1.7) * smooth(0, 300, h + 200);
  if (minWave < 600) h += 20 * fbm3(dx, dy, dz, 900, minWave, 4) * 2;
  if (minWave <= 30) h += 2.2 * vnoise3(dx * 6200, dy * 6200, dz * 6200);
  return h;
}
const chartTmp = { x: 0, z: 0 };
export function chartOf(dx, dy, dz, out = chartTmp) { out.x = Math.atan2(dx, dy) * R_; out.z = Math.asin(clamp(-dz, -1, 1)) * -R_; return out; }
export function dirOfChart(x, z, out = [0, 0, 0]) { const lon = x / R_, lat = -z / R_, cl = Math.cos(lat); out[0] = cl * Math.sin(lon); out[1] = cl * Math.cos(lon); out[2] = -Math.sin(lat); return out; }

/** Terrain height above sea level (the sphere of radius R) in direction d. Sets the zone side-channel (air/city weights). */
export function surfaceH(dx, dy, dz, minWave = 20) {
  const c = chartOf(dx, dy, dz), dist = Math.hypot(c.x, c.z), w = dy > 0 ? smooth(70000, 140000, dist) : 1;
  let h;
  if (w < 1) { h = sampleHeight(c.x, c.z, minWave); if (w > 0) { const sa = S.air, sc = S.city; h += (farHeight(dx, dy, dz, minWave) - h) * w; S.air = sa * (1 - w); S.city = sc * (1 - w); } }
  else { h = farHeight(dx, dy, dz, minWave); S.air = 0; S.city = 0; }
  return h;
}
export { S as ZONE };

/** Radius of the ground below/above world point p (incl. micro-bumps for wheels). Sets G.kind. */
export function groundR(px, py, pz) {
  const vx = px - CX, vy = py - CY, vz = pz - CZ, r = Math.hypot(vx, vy, vz), dx = vx / r, dy = vy / r, dz = vz / r;
  const h = surfaceH(dx, dy, dz, 20), air = S.air, c = chartOf(dx, dy, dz);
  if (dy > 0 && surfaceAt(c.x, c.z) === 1) { G.kind = 1; return R_ + h; }
  if (air > 0.5) { G.kind = 0; return R_ + h + 0.03 * vnoise(c.x / 3, c.z / 3); }
  G.kind = 2; return R_ + h + 0.17 * vnoise3(dx * 55000, dy * 55000, dz * 55000) + 0.13 * vnoise3(dx * 16500, dy * 16500, dz * 16500);
}
/** Smooth ground radius (no bumps): used for camera/foot/AGL. */
export function groundRs(px, py, pz) {
  const vx = px - CX, vy = py - CY, vz = pz - CZ, r = Math.hypot(vx, vy, vz);
  return R_ + surfaceH(vx / r, vy / r, vz / r, 20);
}
const _nrm = [0, 0, 0];
/** Surface normal at p (radial tilted by the terrain slope), written into out[0..2]. */
export function groundNormal(px, py, pz, out = _nrm) {
  const vx = px - CX, vy = py - CY, vz = pz - CZ, r = Math.hypot(vx, vy, vz), dx = vx / r, dy = vy / r, dz = vz / r;
  frameDir(dx, dy, dz);
  const e = 6 / r, hE1 = groundRs(...scaled(dx + FR.ex * e, dy + FR.ey * e, dz + FR.ez * e, r)), hE0 = groundRs(...scaled(dx - FR.ex * e, dy - FR.ey * e, dz - FR.ez * e, r));
  const hN1 = groundRs(...scaled(dx + FR.nx * e, dy + FR.ny * e, dz + FR.nz * e, r)), hN0 = groundRs(...scaled(dx - FR.nx * e, dy - FR.ny * e, dz - FR.nz * e, r));
  const gE = (hE1 - hE0) / 12, gN = (hN1 - hN0) / 12;
  const nx = dx - gE * FR.ex - gN * FR.nx, ny = dy - gE * FR.ey - gN * FR.ny, nz = dz - gE * FR.ez - gN * FR.nz, l = Math.hypot(nx, ny, nz);
  out[0] = nx / l; out[1] = ny / l; out[2] = nz / l; return out;
}
function scaled(x, y, z, r) { const l = Math.hypot(x, y, z); return [CX + x / l * r, CY + y / l * r, CZ + z / l * r]; }

/** Local frame at a direction: east, north (and up = d). Written into the shared FR object. */
export const FR = { ex: 1, ey: 0, ez: 0, nx: 0, ny: 0, nz: -1 };
export function frameDir(dx, dy, dz) {
  // east = N x d with N = (0,0,-1); north = d x east
  let ex = dy, ey = -dx, ez = 0;   // N x d with N = (0,0,-1)
  let l = Math.hypot(ex, ey, ez);
  if (l < 1e-6) { ex = 1; ey = 0; ez = 0; l = 1; }
  ex /= l; ey /= l; ez /= l;
  FR.ex = ex; FR.ey = ey; FR.ez = ez;
  FR.nx = dy * ez - dz * ey; FR.ny = dz * ex - dx * ez; FR.nz = dx * ey - dy * ex;   // north = d x east
  return FR;
}
/** Gravity: pure radial toward the planet centre. */
export function gravityAt(x, y, z) {
  const vx = x - CX, vy = y - CY, vz = z - CZ, r = Math.hypot(vx, vy, vz);
  GV.g = r > R_ ? PLANET.mu / (r * r) : PLANET.g0; GV.x = -vx / r; GV.y = -vy / r; GV.z = -vz / r; return GV;
}
// world position of a chart point at a given height above sea level
export function surfacePoint(x, z, hAbove = 0, out = [0, 0, 0]) { const d = dirOfChart(x, z); out[0] = CX + d[0] * (R_ + hAbove); out[1] = CY + d[1] * (R_ + hAbove); out[2] = CZ + d[2] * (R_ + hAbove); return out; }

// ---------------------------------------------------------------- planet colours (near = old game palette, far = planet palette)
const _gc = [0, 0, 0], _fc = [0, 0, 0];
export function planetColor(dx, dy, dz, h, ny, air, city, out) {
  const c = chartOf(dx, dy, dz), dist = Math.hypot(c.x, c.z), w = dy > 0 ? smooth(70000, 140000, dist) : 1;
  if (w < 1) groundColor(c.x, c.z, h, ny, air, city, _gc);
  if (w > 0) {
    // far field: 3D-noise biomes (no seams)
    const n1 = vnoise3(dx * 90 + 3, dy * 90, dz * 90) * 0.5 + 0.5, n2 = vnoise3(dx * 700, dy * 700, dz * 700);
    const f = smooth(0.0, 0.5, fbm3(dx + 5, dy, dz, 60, 2500, 3)) * (1 - smooth(500, 900, h));
    if (h < 0) mix3(C.deep, C.shallow, smooth(-70, 0, h), _fc);
    else {
      mix3(C.grass, C.dry, n1, _fc); mix3(_fc, C.forest, f * 0.85, _fc); mix3(_fc, C.tundra, smooth(650, 1000, h), _fc);
      mix3(_fc, C.rock, Math.max(smooth(0.22, 0.5, 1 - ny), smooth(950, 1500, h) * 0.8), _fc);
      mix3(_fc, C.snow, smooth(1250, 1450, h + n1 * 120) * (1 - smooth(0.35, 0.6, 1 - ny)), _fc); mix3(_fc, C.sand, 1 - smooth(1.5, 7, h + n1 * 3), _fc);
    }
    const k = 1 + 0.14 * n2; _fc[0] *= k; _fc[1] *= k; _fc[2] *= k;
  }
  if (w <= 0) { out[0] = _gc[0]; out[1] = _gc[1]; out[2] = _gc[2]; } else if (w >= 1) { out[0] = _fc[0]; out[1] = _fc[1]; out[2] = _fc[2]; } else mix3(_gc, _fc, w, out);
  return out;
}

// ---------------------------------------------------------------- cube-sphere terrain patches
export const PATCH_N = 32;                     // cells per patch edge
export const MAX_LEVEL = 10;                   // level 10 patches are ~230 m wide (7 m cells)
const FACE = [(a, b) => [1, b, -a], (a, b) => [-1, b, a], (a, b) => [a, 1, -b], (a, b) => [a, -1, b], (a, b) => [a, b, 1], (a, b) => [-a, b, -1]];
export function cubeDir(face, u, v, out) {     // equal-angle cube -> unit sphere
  const p = FACE[face](Math.tan(u * Math.PI / 4), Math.tan(v * Math.PI / 4)), l = Math.hypot(p[0], p[1], p[2]);
  out[0] = p[0] / l; out[1] = p[1] / l; out[2] = p[2] / l; return out;
}
export function patchArc(level) { return (Math.PI / 2) * PLANET.R / (1 << level); }   // approximate edge length in metres
/** Everything the renderer needs for one patch: positions (relative to the patch centre), normals, colours, uvs, water. */
export function patchData(face, level, pi, pj) {
  const n = 1 << level, u0 = -1 + 2 * pi / n, v0 = -1 + 2 * pj / n, du = 2 / n / PATCH_N, N = PATCH_N, W1 = N + 3;
  const spacing = patchArc(level) / N, minWave = Math.max(20, spacing * 2.5), d = [0, 0, 0];
  const cd = cubeDir(face, u0 + 1 / n, v0 + 1 / n, [0, 0, 0]);
  const ox = CX + cd[0] * R_, oy = CY + cd[1] * R_, oz = CZ + cd[2] * R_;       // patch origin (world)
  const hs = new Float32Array(W1 * W1), air = new Float32Array(W1 * W1), city = new Float32Array(W1 * W1);
  const dirs = new Float32Array(W1 * W1 * 3);
  let minH = 1e9, maxH = -1e9;
  for (let j = -1; j <= N + 1; j++) for (let i = -1; i <= N + 1; i++) {
    const k = (j + 1) * W1 + (i + 1); cubeDir(face, u0 + i * du, v0 + j * du, d);
    dirs[k * 3] = d[0]; dirs[k * 3 + 1] = d[1]; dirs[k * 3 + 2] = d[2];
    const h = surfaceH(d[0], d[1], d[2], minWave); hs[k] = h; air[k] = S.air; city[k] = S.city;
    if (i >= 0 && i <= N && j >= 0 && j <= N) { if (h < minH) minH = h; if (h > maxH) maxH = h; }
  }
  const V = (N + 1) * (N + 1), SK = 4 * (N + 1), T = V + SK;
  const pos = new Float32Array(T * 3), nor = new Float32Array(T * 3), col = new Float32Array(T * 3), uv = new Float32Array(T * 2);
  const P = (k) => [CX + dirs[k * 3] * (R_ + hs[k]) - ox, CY + dirs[k * 3 + 1] * (R_ + hs[k]) - oy, CZ + dirs[k * 3 + 2] * (R_ + hs[k]) - oz];
  const c3 = [0, 0, 0], skirt = spacing * 3 + patchArc(level) * 0.01;
  const put = (idx, k, i, j, drop) => {
    const p = P(k), dx = dirs[k * 3], dy = dirs[k * 3 + 1], dz = dirs[k * 3 + 2];
    pos[idx * 3] = p[0] - dx * drop; pos[idx * 3 + 1] = p[1] - dy * drop; pos[idx * 3 + 2] = p[2] - dz * drop;
    // normal from the neighbouring samples (central differences of the surface positions)
    const a = P(k + 1), b = P(k - 1), c = P(k + W1), e = P(k - W1);
    const tx = a[0] - b[0], ty = a[1] - b[1], tz = a[2] - b[2], sx = c[0] - e[0], sy = c[1] - e[1], sz = c[2] - e[2];
    let nx = ty * sz - tz * sy, ny = tz * sx - tx * sz, nz = tx * sy - ty * sx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    if (nx * dx + ny * dy + nz * dz < 0) { nx = -nx; ny = -ny; nz = -nz; }
    nor[idx * 3] = nx; nor[idx * 3 + 1] = ny; nor[idx * 3 + 2] = nz;
    planetColor(dx, dy, dz, hs[k], nx * dx + ny * dy + nz * dz, air[k], city[k], c3);
    col[idx * 3] = c3[0]; col[idx * 3 + 1] = c3[1]; col[idx * 3 + 2] = c3[2];
    const uu = (u0 + i * du) * R_ * Math.PI / 4 / 32, vv = (v0 + j * du) * R_ * Math.PI / 4 / 32; uv[idx * 2] = uu; uv[idx * 2 + 1] = vv;
  };
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) put(j * (N + 1) + i, (j + 1) * W1 + (i + 1), i, j, 0);
  let s = V;                                           // skirts: the same edge vertices pushed down, hiding LOD cracks
  for (let i = 0; i <= N; i++) put(s++, 1 * W1 + (i + 1) + W1 * 0 + 0 + 0 + W1 * 0, i, 0, skirt);              // j = 0 edge  (row 1 in the padded grid)
  for (let i = 0; i <= N; i++) put(s++, (N + 1) * W1 + (i + 1), i, N, skirt);                                   // j = N edge
  for (let j = 0; j <= N; j++) put(s++, (j + 1) * W1 + 1, 0, j, skirt);                                         // i = 0 edge
  for (let j = 0; j <= N; j++) put(s++, (j + 1) * W1 + (N + 1), N, j, skirt);                                   // i = N edge
  // water (only if any part of the patch is below sea level): the sea-level sphere over the same grid
  let wpos = null;
  if (minH < 2) { wpos = new Float32Array(V * 3); for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const k = (j + 1) * W1 + (i + 1), q = (j * (N + 1) + i) * 3; wpos[q] = CX + dirs[k * 3] * R_ - ox; wpos[q + 1] = CY + dirs[k * 3 + 1] * R_ - oy; wpos[q + 2] = CZ + dirs[k * 3 + 2] * R_ - oz; } }
  // handedness: make sure triangles face outward (decided once per face by the caller via `flip`)
  const kc = (Math.floor(N / 2) + 1) * W1 + Math.floor(N / 2) + 1, tu = P(kc + 1), tv = P(kc + W1), tb = P(kc - 1), tw = P(kc - W1);
  const ux = tu[0] - tb[0], uy = tu[1] - tb[1], uz = tu[2] - tb[2], vx = tv[0] - tw[0], vy = tv[1] - tw[1], vz = tv[2] - tw[2];
  const flip = ((uy * vz - uz * vy) * cd[0] + (uz * vx - ux * vz) * cd[1] + (ux * vy - uy * vx) * cd[2]) < 0;
  return { face, level, i: pi, j: pj, origin: [ox, oy, oz], pos, nor, col, uv, wpos, minH, maxH, flip, radius: patchArc(level) * 0.8 + (maxH - minH) };
}
