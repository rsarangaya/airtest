import { normalizeCode } from './settings.js';

export class Input {
  constructor(canvas) {
    this.bind = {}; this.capture = null; this.block = false; this.keys = new Set(); this.pressed = new Set(); this.mx = 0; this.my = 0; this.locked = false; this.canvas = canvas;
    addEventListener('keydown', (e) => {
      const code = normalizeCode(e.code);
      if (this.capture) { e.preventDefault(); const cb = this.capture; this.capture = null; cb(code); return; } // key-rebind mode
      if (this.block && code !== 'F12' && code !== 'Escape') e.preventDefault(); // while playing, swallow browser shortcuts (Ctrl+S, Ctrl+D, F5 ...)
      if (code === 'Tab' || code.startsWith('Arrow') || code === 'Space') e.preventDefault();
      if (!e.repeat) this.pressed.add(code);
      this.keys.add(code);
    });
    addEventListener('keyup', (e) => this.keys.delete(normalizeCode(e.code)));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('mousemove', (e) => {
      if (this.locked || e.buttons) { this.mx += e.movementX || 0; this.my += e.movementY || 0; }
    });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === canvas; });
  }
  lock() { try { const p = this.canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ } }
  down(...codes) { return codes.some((c) => this.keys.has(c)); }
  hit(code) { return this.pressed.has(code); }
  setBindings(map) { this.bind = map; }
  /** action helpers: an action can have several keys */
  on(a) { const k = this.bind[a]; return !!k && k.some((c) => this.keys.has(c)); }
  hitA(a) { const k = this.bind[a]; return !!k && k.some((c) => this.pressed.has(c)); }
  axisA(neg, pos) { return (this.on(pos) ? 1 : 0) - (this.on(neg) ? 1 : 0); }
  axis(neg, pos) { return (this.down(...pos) ? 1 : 0) - (this.down(...neg) ? 1 : 0); }
  endFrame() { this.pressed.clear(); this.mx = 0; this.my = 0; }
}
