import * as W from './world.js';

const KT = 1.94384, FT = 3.28084;
const deg = (r) => ((r * 180 / Math.PI) % 360 + 360) % 360;

export class Hud {
  constructor() {
    const $ = (id) => document.getElementById(id);
    this.el = { speed: $('i-speed'), alt: $('i-alt'), altu: $('i-altu'), vs: $('i-vs'), hdg: $('i-hdg'), thr: $('i-thr'), flaps: $('i-flaps'), msg: $('msg'), toast: $('toast'), nav: $('nav'), prompt: $('prompt'), flight: $('flight'), stall: $('stall'), g: $('i-g'), assist: $('i-assist'), gear: $('i-gear'), trim: $('i-trim'), stick: $('i-stick') };
    this.att = $('att'); this.mini = $('mini');
    this.actx = this.att.getContext('2d'); this.mctx = this.mini.getContext('2d');
    this.mapCanvas = null; this.toastT = 0; this.acc = 0;
    this.map = { size: 640, x0: -9500, z0: -20000, span: 25000 };
  }

  /** Pre-render a coarse top-down colour map of the world (once). */
  buildMap(onProgress) {
    const { size, x0, z0, span } = this.map, c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'), img = g.createImageData(size, size), d = img.data, o = [0, 0, 0];
    let row = 0;
    const slice = () => {
      const end = Math.min(size, row + 24);
      for (; row < end; row++) for (let i = 0; i < size; i++) {
        const x = x0 + (i + 0.5) * span / size, z = z0 + (row + 0.5) * span / size; W.mapColor(x, z, o);
        const k = (row * size + i) * 4;
        d[k] = Math.min(255, Math.pow(o[0], 1 / 2.2) * 255); d[k + 1] = Math.min(255, Math.pow(o[1], 1 / 2.2) * 255); d[k + 2] = Math.min(255, Math.pow(o[2], 1 / 2.2) * 255); d[k + 3] = 255;
      }
      if (onProgress) onProgress(row / size);
      if (row < size) return new Promise((r) => setTimeout(r, 0)).then(slice);
      g.putImageData(img, 0, 0);
      // draw cities & airfields on top
      this.mapCanvas = c;
    };
    return slice();
  }

  toast(text, ms = 3200) { this.el.toast.textContent = text; this.el.toast.classList.add('show'); this.toastT = ms / 1000; }
  setMessage(text, cls = '') { this.el.msg.textContent = text; this.el.msg.className = text ? 'show ' + cls : ''; }
  setPrompt(text) { this.el.prompt.textContent = text || ''; this.el.prompt.style.opacity = text ? 1 : 0; }
  showFlight(v) { this.el.flight.style.display = v ? '' : 'none'; }

  update(dt, ctx) {
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) this.el.toast.classList.remove('show'); }
    this.mAcc = (this.mAcc || 1) + dt; if (this.mAcc > 0.08) { this.drawMini({ ...ctx, dt: this.mAcc }); this.mAcc = 0; } // minimap at ~12 Hz
    if (ctx.mode !== 'flight') return;
    this.acc += dt; const f = ctx.flight;
    this.drawAttitude(f);
    if (this.acc < 0.06) return; this.acc = 0;
    const e = this.el;
    e.speed.textContent = Math.round(f.airspeed * KT);
    if (f.pos.y > 20000) { e.alt.textContent = (f.pos.y / 1000).toFixed(1); e.altu.textContent = 'km'; } else { e.alt.textContent = Math.round(f.pos.y * FT); e.altu.textContent = 'ft'; }
    e.vs.textContent = Math.round(f.vs * FT * 60 / 10) * 10;
    e.hdg.textContent = String(Math.round(deg(f.heading))).padStart(3, '0');
    e.thr.style.height = Math.round(f.throttle * 100) + '%';
    e.flaps.textContent = ['UP', '10°', '20°', '30°'][Math.round(ctx.flapsSet * 3)];
    e.g.textContent = f.gLoad.toFixed(1) + ' G'; e.stick.textContent = 'STICK P' + (ctx.stick.pitch >= 0 ? '+' : '') + Math.round(ctx.stick.pitch * 100) + ' R' + (ctx.stick.roll >= 0 ? '+' : '') + Math.round(ctx.stick.roll * 100); e.trim.textContent = 'TRIM ' + (ctx.trim >= 0 ? '+' : '') + Math.round(ctx.trim * 100);
    e.assist.textContent = ['ASSIST OFF', 'ASSIST: LEVEL', 'ASSIST: FULL'][ctx.assist | 0]; e.assist.className = ctx.assist ? 'on' : '';
    e.stall.style.opacity = f.stallWarn && !f.crashed ? 1 : 0;
    e.gear.textContent = f.onGround ? 'ON GROUND' : 'AIRBORNE';
    if (ctx.dest) {
      const dx = ctx.dest.x - f.pos.x, dz = ctx.dest.z - f.pos.z, dist = Math.hypot(dx, dz);
      const brg = deg(Math.atan2(dx, -dz));
      e.nav.innerHTML = `<b>${ctx.dest.name}</b><span>${(dist / 1000).toFixed(1)} km · BRG ${String(Math.round(brg)).padStart(3, '0')}° · ETE ${Math.max(0, Math.round(dist / Math.max(f.groundSpeed, 20) / 6) / 10).toFixed(1)} min</span>`;
    }
  }

  drawAttitude(f) {
    const g = this.actx, S = this.att.width, c = S / 2;
    g.clearRect(0, 0, S, S); g.save(); g.beginPath(); g.arc(c, c, c - 3, 0, Math.PI * 2); g.clip();
    g.translate(c, c); g.rotate(f.bank);
    const ppd = S / 55, py = f.pitch * 57.2958 * ppd;
    g.fillStyle = '#3a7bd0'; g.fillRect(-S, -S * 2 + py, S * 2, S * 2);
    g.fillStyle = '#7a5a34'; g.fillRect(-S, py, S * 2, S * 2);
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(-S, py); g.lineTo(S, py); g.stroke();
    g.font = '10px sans-serif'; g.fillStyle = '#fff'; g.textAlign = 'center';
    for (let p = -30; p <= 30; p += 10) { if (!p) continue; const y = py - p * ppd, w = p % 20 ? 14 : 26; g.beginPath(); g.moveTo(-w, y); g.lineTo(w, y); g.stroke(); if (p % 20 === 0) g.fillText(Math.abs(p), w + 12, y + 3); }
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 3; g.beginPath(); g.arc(c, c, c - 3, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#ffd24a'; g.lineWidth = 3; g.beginPath(); g.moveTo(c - 38, c); g.lineTo(c - 14, c); g.lineTo(c - 14, c + 7); g.moveTo(c + 38, c); g.lineTo(c + 14, c); g.lineTo(c + 14, c + 7); g.stroke();
    g.fillStyle = '#ffd24a'; g.fillRect(c - 2, c - 2, 4, 4);
  }

  drawMini(ctx) {
    const g = this.mctx, S = this.mini.width, c = S / 2, m = this.map;
    g.clearRect(0, 0, S, S); g.save(); g.beginPath(); g.arc(c, c, c - 2, 0, Math.PI * 2); g.clip();
    g.fillStyle = '#10283c'; g.fillRect(0, 0, S, S);
    const px = ctx.pos.x, pz = ctx.pos.z, agl = Math.max(0, ctx.agl);
    // the higher you fly, the more of the world the map shows
    const target = 450 + W.smooth(0, 3200, agl) * 9500 + (ctx.mode === 'flight' ? 450 : 0);
    this.viewR = (this.viewR || target); this.viewR += (target - this.viewR) * Math.min(1, dt60(ctx.dt) * 2.5);
    const k = (c - 2) / this.viewR;
    g.translate(c, c); if (ctx.mode === 'flight' || true) g.rotate(-ctx.heading); g.scale(k, k);
    if (this.mapCanvas) { g.imageSmoothingEnabled = true; g.drawImage(this.mapCanvas, m.x0 - px, m.z0 - pz, m.span, m.span); }
    // airfields
    for (const a of W.AIRFIELDS) {
      g.save(); g.translate(a.x - px, a.z - pz); g.rotate(a.heading);
      g.fillStyle = '#e8e8e8'; g.fillRect(-Math.max(a.wid / 2, 5 / k), -a.len / 2, Math.max(a.wid, 10 / k), a.len); g.restore();
      const dest = ctx.dest && ctx.dest.id === a.id;
      g.fillStyle = dest ? '#53e0ff' : '#ffffff'; g.beginPath(); g.arc(a.x - px, a.z - pz, (dest ? 7 : 5) / k, 0, 6.283); g.fill();
      g.font = `${11 / k}px sans-serif`; g.fillStyle = '#fff'; g.textAlign = 'left'; g.fillText(a.name, a.x - px + 9 / k, a.z - pz + 4 / k);
    }
    for (const ci of W.CITIES) { g.fillStyle = 'rgba(255,255,255,0.75)'; g.font = `${10 / k}px sans-serif`; g.textAlign = 'center'; g.fillText(ci.name, ci.x - px, ci.z - pz - ci.r * 0.5 - 6 / k); }
    g.restore();
    // ring + player arrow + north tick
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 2; g.beginPath(); g.arc(c, c, c - 2, 0, 6.283); g.stroke();
    g.save(); g.translate(c, c); g.fillStyle = '#ffd24a'; g.strokeStyle = '#000'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 8); g.lineTo(0, 4); g.lineTo(-6, 8); g.closePath(); g.fill(); g.stroke(); g.restore();
    g.save(); g.translate(c, c); g.rotate(-ctx.heading); g.fillStyle = '#ff5a5a'; g.font = 'bold 12px sans-serif'; g.textAlign = 'center'; g.fillText('N', 0, -(c - 12)); g.restore();
    g.fillStyle = 'rgba(255,255,255,0.8)'; g.font = '11px sans-serif'; g.textAlign = 'right'; g.fillText((this.viewR * 2 / 1000).toFixed(1) + ' km', S - 12, S - 10);
  }
}
const dt60 = (dt) => dt || 1 / 60;
