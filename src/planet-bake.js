// Bakes the planet's surface and cloud textures (equirectangular, row 0 = south). Pure maths, runs in a worker.
// Near the origin it uses the real game terrain; farther out it blends into planet-scale continents so the globe has real oceans.
import { PLANET, heightRaw, fbm, smooth, clamp, vnoise } from './world.js';

const lin = (c) => c;                       // colours below are already display (sRGB) bytes
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function planetHeight(x, z) {
  const near = smooth(40000, 140000, Math.hypot(x, z));                              // 0 = the real game world, 1 = pure planet-scale terrain
  const local = heightRaw(x, z, 3000);
  const far = heightRaw(x, z, 3000, true) - 330 + 1500 * fbm(x + 9000, z - 4000, 170000, 4000, 5);
  return local + (far - local) * near;
}

export function bakePlanet(w, h) {
  const R = PLANET.R, H = new Float32Array(w * h), col = new Uint8ClampedArray(w * h * 4), cloud = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++) {
    const lat = (j + 0.5) / h * Math.PI - Math.PI / 2;
    for (let i = 0; i < w; i++) { const lon = ((i + 0.5) / w - 0.5) * Math.PI * 2; H[j * w + i] = planetHeight(lon * R, -lat * R); }
  }
  const deep = [8, 32, 78], shallow = [38, 122, 150], sand = [196, 184, 132], grass = [64, 112, 52], dry = [128, 120, 72], forest = [30, 70, 36], rock = [118, 108, 98], snow = [240, 244, 250];
  for (let j = 0; j < h; j++) {
    const lat = (j + 0.5) / h * Math.PI - Math.PI / 2, cl = Math.max(0.15, Math.cos(lat));
    for (let i = 0; i < w; i++) {
      const k = j * w + i, hh = H[k], lon = ((i + 0.5) / w - 0.5) * Math.PI * 2, x = lon * R, z = -lat * R;
      const hx = H[j * w + ((i + 1) % w)] - H[j * w + ((i + w - 1) % w)], hz = H[Math.min(h - 1, j + 1) * w + i] - H[Math.max(0, j - 1) * w + i];
      let c;
      if (hh < 0) c = mix(deep, shallow, smooth(-380, -4, hh));
      else {
        const n = vnoise(x / 22000, z / 22000) * 0.5 + 0.5, f = smooth(0.0, 0.5, fbm(x + 3000, z, 30000, 4000, 3)) * (1 - smooth(500, 900, hh));
        c = mix(grass, dry, n); c = mix(c, forest, f * 0.85); c = mix(c, rock, Math.max(smooth(700, 1300, hh), smooth(250, 700, Math.abs(hx) / (2 * R * Math.PI * 2 / w * cl) * 1000)));
        c = mix(c, snow, smooth(1200, 1500, hh)); c = mix(sand, c, smooth(1, 14, hh));
      }
      const shade = clamp(0.82 + (-hx * 0.5 - hz * 0.5) / 1300, 0.55, 1.25);                                  // hillshade, light from the north-west
      col[k * 4] = c[0] * shade; col[k * 4 + 1] = c[1] * shade; col[k * 4 + 2] = c[2] * shade; col[k * 4 + 3] = 255;
      const cn = smooth(0.22, 0.62, fbm(x + 5000, z, 70000, 4000, 5) + 0.12 * fbm(x - 20000, z + 8000, 25000, 4000, 3));
      cloud[k * 4] = cloud[k * 4 + 1] = cloud[k * 4 + 2] = 255; cloud[k * 4 + 3] = cn * 235;
    }
  }
  return { col, cloud, w, h };
}
