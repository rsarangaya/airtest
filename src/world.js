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
/** Gravity at a point: magnitude toward the planet, direction straight down in the flat world and radial high up. */
export const GV = { g: PLANET.g0, x: 0, y: -1, z: 0 };
export function gravityAt(x, y, z) {
  const cy = y + PLANET.R, r = Math.hypot(x, cy, z), alt = r - PLANET.R;
  GV.g = r > PLANET.R ? PLANET.mu / (r * r) : PLANET.g0;
  const w = smooth(30000, 80000, alt);                 // below ~30 km the world is flat, above it gravity turns radial (orbits)
  const dx = -x / r * w, dy = -cy / r * w - (1 - w), dz = -z / r * w, l = Math.hypot(dx, dy, dz) || 1;
  GV.x = dx / l; GV.y = dy / l; GV.z = dz / l; return GV;
}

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
  addRect(rects, a.x + rx * zoff, a.z + rz * zoff, a.heading, a.len / 2 + 120, 150, { alt: a.alt, R2: Math.pow(a.len / 2 + 120 + 150 + 320, 2), m: 320 });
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
  circles.push({ cx: c.x, cz: c.z, r: c.r, alt: c.alt, m: 260, R2: Math.pow(c.r + 260, 2) });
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
    if (w > 0) { h += (r.alt - h) * w; if (w > air) air = w; }
  }
  for (let i = 0; i < circles.length; i++) {
    const c = circles[i], dx = x - c.cx, dz = z - c.cz;
    if (dx * dx + dz * dz > c.R2) continue;
    const w = 1 - smooth(0, c.m, Math.max(Math.hypot(dx, dz) - c.r, 0));
    if (w > 0) { h += (c.alt - h) * w; if (w > city) city = w; }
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
