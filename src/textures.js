// All textures are generated procedurally on canvases: zero image assets to download.
import * as THREE from 'three';

export function canvasTex(w, h, draw, { repeat = false, srgb = true, aniso = 8, mip = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso; t.generateMipmaps = mip;
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  return t;
}
const rnd = (a, b) => a + Math.random() * (b - a);

/** Tileable greyscale noise used to break up flat vertex colours on terrain. */
export function detailTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    const img = g.createImageData(w, h), d = img.data;
    const layer = (cell, amp, acc) => {
      const gw = w / cell, grid = new Float32Array(gw * gw).map(() => Math.random());
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const fx = x / cell, fy = y / cell, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
        const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
        const q = (i, j) => grid[((j % gw) + gw) % gw * gw + ((i % gw) + gw) % gw];
        const v = q(x0, y0) * (1 - sx) * (1 - sy) + q(x0 + 1, y0) * sx * (1 - sy) + q(x0, y0 + 1) * (1 - sx) * sy + q(x0 + 1, y0 + 1) * sx * sy;
        acc[y * w + x] += (v - 0.5) * amp;
      }
    };
    const acc = new Float32Array(w * h);
    layer(64, 0.22, acc); layer(16, 0.18, acc); layer(4, 0.14, acc); layer(1, 0.10, acc);
    for (let i = 0; i < w * h; i++) { const v = Math.max(0, Math.min(255, (0.88 + acc[i]) * 255)); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
    g.putImageData(img, 0, 0);
  }, { repeat: true });
}

/** Tileable normal map (water ripples). */
export function waterNormal() {
  const N = 256;
  const t = canvasTex(N, N, (g, w, h) => {
    const hmap = new Float32Array(N * N);
    const waves = []; for (let i = 0; i < 14; i++) { const a = Math.random() * 6.283, k = Math.floor(rnd(3, 14)); waves.push([Math.cos(a) * k, Math.sin(a) * k, Math.random() * 6.283, rnd(0.4, 1) / k]); }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let v = 0; for (const [kx, ky, ph, a] of waves) v += Math.sin((kx * x + ky * y) * (6.283 / N) + ph) * a; hmap[y * N + x] = v; }
    const img = g.createImageData(N, N), d = img.data;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = hmap[y * N + ((x + 1) % N)] - hmap[y * N + ((x + N - 1) % N)], dy = hmap[((y + 1) % N) * N + x] - hmap[((y + N - 1) % N) * N + x];
      const nx = -dx * 1.4, ny = -dy * 1.4, nz = 1, l = Math.hypot(nx, ny, nz), i = (y * N + x) * 4;
      d[i] = (nx / l * 0.5 + 0.5) * 255; d[i + 1] = (ny / l * 0.5 + 0.5) * 255; d[i + 2] = (nz / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, { repeat: true, srgb: false });
  return t;
}

/** Runway texture. length along canvas Y (top = far end). */
export function runwayTexture(len, wid, labelTop, labelBottom) {
  const W = 256, H = 2048, ppm = H / len, wpm = W / wid;
  return canvasTex(W, H, (g) => {
    g.fillStyle = '#3b3c40'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 9000; i++) { const v = Math.floor(rnd(40, 80)); g.fillStyle = `rgba(${v},${v},${v + 3},0.35)`; g.fillRect(Math.random() * W, Math.random() * H, rnd(1, 3), rnd(1, 3)); }
    // tyre rubber at both thresholds
    for (const y0 of [H * 0.07, H * 0.93]) { const gr = g.createRadialGradient(W / 2, y0, 4, W / 2, y0, 90); gr.addColorStop(0, 'rgba(10,10,12,0.5)'); gr.addColorStop(1, 'rgba(10,10,12,0)'); g.fillStyle = gr; g.fillRect(0, y0 - 100, W, 200); }
    g.fillStyle = '#e8e8e4';
    g.fillRect(W * 0.04, 0, 5, H); g.fillRect(W * 0.96 - 5, 0, 5, H);                  // edge lines
    for (let y = 0; y < H; y += 50 * ppm) g.fillRect(W / 2 - 3, y + 8 * ppm, 6, 30 * ppm); // centreline dashes
    const bars = (y, dir) => { for (let i = 0; i < 8; i++) { const x = (0.08 + i * 0.115) * W; g.fillRect(x, y, 0.05 * W, 30 * ppm * dir > 0 ? 30 * ppm : 30 * ppm); } };
    bars(14 * ppm, 1); bars(H - 44 * ppm, 1);                                           // thresholds
    for (const d of [150, 300, 450]) for (const y of [d * ppm + 60 * ppm, H - d * ppm - 60 * ppm]) { // touchdown zone marks
      g.fillRect(W * 0.22, y, 0.1 * W, 22 * ppm); g.fillRect(W * 0.68, y, 0.1 * W, 22 * ppm);
    }
    g.fillRect(W * 0.2, 300 * ppm + 150 * ppm, 0.16 * W, 45 * ppm); g.fillRect(W * 0.64, 300 * ppm + 150 * ppm, 0.16 * W, 45 * ppm); // aiming blocks
    g.font = `bold ${W * 0.3}px Arial`; g.textAlign = 'center';
    g.save(); g.translate(W / 2, 100 * ppm + 70); g.rotate(Math.PI); g.fillText(labelTop, 0, 0); g.restore();
    g.fillText(labelBottom, W / 2, H - 100 * ppm - 20);
  }, { repeat: false });
}

export function concreteTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#8d8f90'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) { const v = Math.floor(rnd(120, 165)); g.fillStyle = `rgba(${v},${v},${v},0.3)`; g.fillRect(Math.random() * w, Math.random() * h, rnd(1, 4), rnd(1, 4)); }
    g.strokeStyle = 'rgba(40,40,40,0.55)'; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2);
  }, { repeat: true });
}

export function corrugatedTexture(color = '#b9c1c9') {
  return canvasTex(128, 64, (g, w, h) => {
    for (let i = 0; i < 8; i++) { const x = (i / 8) * w, gr = g.createLinearGradient(x, 0, x + w / 8, 0); gr.addColorStop(0, '#fff'); gr.addColorStop(0.5, '#a9adb2'); gr.addColorStop(1, '#fff'); g.fillStyle = gr; g.fillRect(x, 0, w / 8, h); }
    g.globalCompositeOperation = 'multiply'; g.fillStyle = color; g.fillRect(0, 0, w, h);
  }, { repeat: true });
}

/** 4x4 windows per tile. Returns { tile, lit }: daytime colour map and a night emissive map with a random subset of windows lit. */
export function windowTile() {
  const lit = [];
  for (let i = 0; i < 16; i++) lit.push(Math.random() < 0.55);
  const draw = (night) => (g, w, h) => {
    g.fillStyle = night ? '#000' : '#d7d3c8'; g.fillRect(0, 0, w, h);
    const cw = w / 4, ch = h / 4;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const x = i * cw + cw * 0.16, y = j * ch + ch * 0.18, ww = cw * 0.68, hh = ch * 0.62;
      if (night) { if (lit[j * 4 + i]) { g.fillStyle = Math.random() < 0.5 ? '#ffd88a' : '#fff1c4'; g.fillRect(x, y, ww, hh); } continue; }
      g.fillStyle = '#27384d'; g.fillRect(x, y, ww, hh);
      const gr = g.createLinearGradient(0, y, 0, y + hh); gr.addColorStop(0, 'rgba(150,190,225,0.55)'); gr.addColorStop(1, 'rgba(20,30,50,0)'); g.fillStyle = gr; g.fillRect(x, y, ww, hh);
      g.fillStyle = '#9a968c'; g.fillRect(i * cw, j * ch, cw, ch * 0.09);
    }
  };
  return { tile: canvasTex(256, 256, draw(false), { repeat: true, aniso: 4 }), lit: canvasTex(256, 256, draw(true), { repeat: true, aniso: 4 }) };
}

/** Street grid tile (one city block cell, alpha-cut). */
export function roadTile(cellPx = 148, streetFrac = 14 / 74) {
  return canvasTex(cellPx, cellPx, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const s = w * streetFrac, o = s / 2;
    g.fillStyle = '#34353a';
    g.fillRect(0, 0, o, h); g.fillRect(w - o, 0, o, h); g.fillRect(0, 0, w, o); g.fillRect(0, h - o, w, o);
    g.fillStyle = '#e6d9a0';
    g.fillRect(0, 0, 2, h); g.fillRect(w - 2, 0, 2, h); g.fillRect(0, 0, w, 2); g.fillRect(0, h - 2, w, 2);
  }, { repeat: true, aniso: 8 });
}

export function cloudTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    const puff = (x, y, r, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.55, `rgba(246,248,252,${a * 0.6})`); gr.addColorStop(1, 'rgba(240,244,250,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); };
    puff(64, 64, 58, 0.9);
    for (let i = 0; i < 9; i++) puff(64 + rnd(-30, 30), 62 + rnd(-18, 14), rnd(20, 34), 0.6);
    // soft darker underside
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(120,135,160,0.35)');
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, { aniso: 1 });
}

export function fuselageTexture() {
  return canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#f1f1ec'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#b52832';                                                   // cheat line on both sides
    for (const u of [0.25, 0.75]) { g.fillRect(u * w - 9, h * 0.12, 18, h * 0.8); g.fillRect(u * w - 3, h * 0.12, 6, h * 0.8); }
    g.fillStyle = '#1d2a44'; for (const u of [0.25, 0.75]) g.fillRect(u * w + 12, h * 0.12, 5, h * 0.8);
    g.fillStyle = '#2b2e35'; g.fillRect(0, h * 0.90, w, h * 0.10);            // cowling band (nose end = bottom of texture)
  }, { repeat: true });
}

export function signTexture(text, sub) {
  return canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = '#1b2430'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f0b429'; g.fillRect(0, 0, w, 8); g.fillRect(0, h - 8, w, 8);
    g.fillStyle = '#fff'; g.font = 'bold 62px Arial'; g.textAlign = 'center'; g.fillText(text, w / 2, 76);
    g.fillStyle = '#9fb3c8'; g.font = '24px Arial'; g.fillText(sub, w / 2, 112);
  });
}
