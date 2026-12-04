// Start / pause menu, options (controls, gameplay, graphics, audio) and save slots. Plain DOM, no dependencies.
import { ACTIONS, DEFAULTS, keyLabel } from './settings.js';
import { SPECS } from './flight.js';
import { WEATHER_IDS } from './atmosphere.js';

const GROUP = (a) => (a === 'run' ? 'foot' : ['rudderL', 'rudderR', 'throttleUp', 'throttleDown', 'brake', 'flaps', 'assist'].includes(a) ? 'flight' : 'both');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class Menu {
  constructor({ store, input, hooks }) {
    this.store = store; this.input = input; this.h = hooks; this.el = document.getElementById('menu'); this.root = document.getElementById('overlay');
    this.mode = 'title'; this.screen = 'main'; this.tab = 'controls'; this.loading = { text: 'Loading…', p: 0, ready: false }; this.rebind = null;
    this.el.addEventListener('click', (e) => this.click(e));
    this.el.addEventListener('input', (e) => this.change(e));
    this.el.addEventListener('change', (e) => this.change(e));
    this.render();
  }
  show(mode) { if (mode) this.mode = mode; this.screen = 'main'; this.root.style.display = 'flex'; this.render(); }
  hide() { this.root.style.display = 'none'; }
  get visible() { return this.root.style.display !== 'none'; }
  setLoading(text, p) { this.loading.text = text; this.loading.p = p; if (this.screen === 'main') this.render(); }
  ready() { this.loading.ready = true; this.render(); }

  summary(s) { if (!s) return '<i>empty</i>'; const d = new Date(s.t); return `${esc(s.label)}<span>${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>`; }
  latest() { const sv = this.store.data.saves; let best = null; for (const k of Object.keys(sv)) if (sv[k] && (!best || sv[k].t > sv[best].t)) best = k; return best; }

  render() {
    const st = this.store.data.stats, S = this.store.settings;
    let h = `<h1>Romeo's Super Flyer <span>WOWZAH 35</span></h1>`;
    if (this.screen === 'main') {
      const L = this.loading, last = this.latest(), title = this.mode === 'title';
      h += `<p class="sub">${title ? 'Walk out of the hangar, board the plane, take off — and land at the next airfield.' : 'Paused'}</p><div class="btns">`;
      if (!L.ready) h += `<button disabled>${esc(L.text)}</button><div id="bar"><i style="width:${Math.round(L.p * 100)}%"></i></div>`;
      else if (title) h += `${last ? `<button data-a="continue" class="pri">Continue</button>` : ''}<button data-a="new" class="${last ? '' : 'pri'}">New Game</button><button data-a="tutorial">Tutorial — first flight</button><button data-a="slots">Load Game</button>`;
      else h += `<button data-a="resume" class="pri">Resume</button><button data-a="slots">Save / Load</button>`;
      if (L.ready) h += `<button data-a="planes">Choose aircraft — ${esc(SPECS[S.plane].name)}</button><button data-a="options">Options</button>${title ? '' : '<button data-a="quit">Quit to title</button>'}`;
      h += `</div><div class="stats">${st.flights} flights · ${st.landings} landings · ${st.crashes} crashes · ${Math.round(st.minutes)} min flown</div>`;
    } else if (this.screen === 'planes') {
      h += `<h2>Choose aircraft</h2><div class="cards">`;
      for (const [id, sp] of Object.entries(SPECS)) {
        const bar = (n, v) => `<div class="bar"><span>${n}</span><i><b style="width:${v * 20}%"></b></i></div>`;
        h += `<button class="card${S.plane === id ? ' on' : ''}" data-a="pick" data-k="${id}"><strong>${esc(sp.name)}</strong><em>${esc(sp.desc)}</em>${bar('Speed', sp.stats.speed)}${bar('Agility', sp.stats.agility)}${bar('Easy to fly', sp.stats.ease)}</button>`;
      }
      h += `</div><p class="hint">Picking an aircraft puts it in the hangar and respawns you on foot.</p><div class="btns"><button data-a="back">Back</button></div>`;
    } else if (this.screen === 'slots') {
      const sv = this.store.data.saves, pause = this.mode === 'pause';
      h += `<h2>${pause ? 'Save / Load' : 'Load Game'}</h2><div class="slots">`;
      for (const k of ['auto', '1', '2', '3']) h += `<div class="slot"><b>${k === 'auto' ? 'Autosave' : 'Slot ' + k}</b><div class="sum">${this.summary(sv[k])}</div><div>${sv[k] ? `<button data-a="load" data-k="${k}">Load</button>` : ''}${pause && k !== 'auto' ? `<button data-a="save" data-k="${k}">Save</button>` : ''}</div></div>`;
      h += `</div><div class="btns"><button data-a="back">Back</button></div>`;
    } else {
      h += `<div class="tabs">${['controls', 'gameplay', 'world', 'graphics', 'audio'].map((t) => `<button data-a="tab" data-k="${t}" class="${t === this.tab ? 'on' : ''}">${t}</button>`).join('')}</div><div class="pane">`;
      if (this.tab === 'controls') {
        h += `<div class="keys">`;
        for (const [id, name] of ACTIONS) {
          const ks = this.store.settings.keys[id] || [];
          h += `<div class="krow"><span>${name}</span>${[0, 1].map((i) => `<button class="key${this.rebind && this.rebind.id === id && this.rebind.i === i ? ' cap' : ''}" data-a="rebind" data-k="${id}" data-i="${i}">${this.rebind && this.rebind.id === id && this.rebind.i === i ? 'press a key…' : ks[i] ? esc(keyLabel(ks[i])) : '—'}</button>`).join('')}</div>`;
        }
        h += `</div><p class="hint">Click a key, then press the new one. <kbd>Esc</kbd> cancels, <kbd>Delete</kbd> clears.</p><button data-a="resetkeys">Reset to defaults</button>`;
      } else if (this.tab === 'gameplay') {
        h += `<div class="row"><label>Flight assist (default)</label><div class="seg">${['Off — full manual', 'Wings level', 'Full assist'].map((n, i) => `<button data-a="set" data-k="assist" data-v="${i}" class="${S.assist === i ? 'on' : ''}">${n}</button>`).join('')}</div></div>
        <div class="row"><label>Stick in the air</label><div class="seg">${[['spring', 'Springs back (responsive)'], ['hold', 'Holds position (like MSFS)']].map(([v, n]) => `<button data-a="set" data-k="stickMode" data-v="${v}" class="${S.stickMode === v ? 'on' : ''}">${n}</button>`).join('')}</div></div>
        <p class="hint">"Springs back": let go of a key and the control returns to centre fast. "Holds": elevator and ailerons stay where you leave them, so the plane keeps rolling or pitching until you counter or press <kbd>5</kbd>. On the ground controls always spring back.</p>
        <div class="row"><label>Auto-rudder (coordinated turns, no yaw drift)</label><input type="checkbox" ${S.autoRudder ? 'checked' : ''} data-s="autoRudder"></div>
        <div class="row"><label>Mouse sensitivity</label><input type="range" min="0.3" max="2.5" step="0.05" value="${S.sens}" data-s="sens"><output>${S.sens.toFixed(2)}×</output></div>
        <div class="row"><label>Invert pitch / look</label><input type="checkbox" ${S.invertY ? 'checked' : ''} data-s="invertY"></div>`;
      } else if (this.tab === 'world') {
        const hh = S.hour, clock = String(Math.floor(hh)).padStart(2, '0') + ':' + String(Math.floor((hh % 1) * 60)).padStart(2, '0');
        h += `<div class="row"><label>Time of day</label><input type="range" min="0" max="23.99" step="0.05" value="${S.hour}" data-s="hour"><output>${clock}</output></div>
        <div class="row"><label>Time flow</label><div class="seg">${[['off', 'Frozen'], ['slow', 'Slow'], ['normal', 'Normal (24 min day)'], ['fast', 'Fast']].map(([v, n]) => `<button data-a="set" data-k="flow" data-v="${v}" class="${S.flow === v ? 'on' : ''}">${n}</button>`).join('')}</div></div>
        <div class="row"><label>Weather</label><div class="seg">${WEATHER_IDS.map((v) => `<button data-a="set" data-k="weather" data-v="${v}" class="${S.weather === v ? 'on' : ''}">${v}</button>`).join('')}</div></div>
        <p class="hint">In flight: <kbd>N</kbd> skips 3 hours, <kbd>B</kbd> cycles the weather, <kbd>L</kbd> toggles the landing light.</p>`;
      } else if (this.tab === 'graphics') {
        h += `<div class="row"><label>Renderer</label><div class="seg">${[['webgl', 'WebGL2 (stable)'], ['webgpu', 'WebGPU (experimental)']].map(([v, n]) => `<button data-a="set" data-k="renderer" data-v="${v}" class="${S.renderer === v ? 'on' : ''}">${n}</button>`).join('')}</div></div><p class="hint">Renderer changes apply after a page reload. Both request the high-performance GPU.</p>
        <div class="row"><label>Resolution scale</label><div class="seg">${[0.75, 1, 1.25, 1.5, 1.75, 2].map((v) => `<button data-a="set" data-k="pixelRatio" data-v="${v}" class="${S.pixelRatio === v ? 'on' : ''}">${v}×</button>`).join('')}</div></div>
        <div class="row"><label>Capture browser shortcuts while playing (goes fullscreen; Ctrl+W, Win key... work again when paused)</label><input type="checkbox" ${S.captureKeys ? 'checked' : ''} data-s="captureKeys"></div>
        <div class="row"><label>Auto resolution (drops scale when FPS is low)</label><input type="checkbox" ${S.autoRes ? 'checked' : ''} data-s="autoRes"></div>
        <div class="row"><label>Shadows</label><input type="checkbox" ${S.shadows ? 'checked' : ''} data-s="shadows"></div>
        <div class="row"><label>Tree density</label><input type="range" min="0" max="1" step="0.1" value="${S.trees}" data-s="trees"><output>${Math.round(S.trees * 100)}%</output></div>
        <div class="row"><button data-a="reload">Reload to apply renderer</button></div>`;
      } else {
        h += `<div class="row"><label>Master volume</label><input type="range" min="0" max="1" step="0.05" value="${S.volume}" data-s="volume"><output>${Math.round(S.volume * 100)}%</output></div>`;
      }
      h += `</div><div class="btns"><button data-a="back">Back</button></div>`;
    }
    this.el.innerHTML = h;
  }

  click(e) {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    const a = b.dataset.a, k = b.dataset.k, S = this.store.settings;
    if (a === 'continue') this.h.load(this.latest());
    else if (a === 'new') this.h.newGame();
    else if (a === 'tutorial') this.h.tutorial();
    else if (a === 'resume') this.h.resume();
    else if (a === 'quit') this.h.quit();
    else if (a === 'slots') { this.screen = 'slots'; this.render(); }
    else if (a === 'planes') { this.screen = 'planes'; this.render(); }
    else if (a === 'pick') { S.plane = k; this.store.save(); this.h.apply('plane'); this.screen = 'main'; this.render(); }
    else if (a === 'options') { this.screen = 'options'; this.render(); }
    else if (a === 'back') { this.cancelRebind(); this.screen = 'main'; this.render(); }
    else if (a === 'load') this.h.load(k);
    else if (a === 'save') { this.h.save(k); this.render(); }
    else if (a === 'tab') { this.cancelRebind(); this.tab = k; this.render(); }
    else if (a === 'set') { S[k] = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v; this.store.save(); this.h.apply(k); this.render(); }
    else if (a === 'reload') location.reload();
    else if (a === 'resetkeys') { for (const id of Object.keys(DEFAULTS.keys)) S.keys[id] = DEFAULTS.keys[id].slice(); this.store.save(); this.render(); }
    else if (a === 'rebind') this.startRebind(k, +b.dataset.i);
  }
  change(e) {
    const t = e.target, key = t.dataset.s; if (!key) return; const S = this.store.settings;
    S[key] = t.type === 'checkbox' ? t.checked : parseFloat(t.value);
    const o = t.parentElement.querySelector('output');
    if (o) o.textContent = key === 'sens' ? S[key].toFixed(2) + '×' : key === 'hour' ? String(Math.floor(S.hour)).padStart(2, '0') + ':' + String(Math.floor((S.hour % 1) * 60)).padStart(2, '0') : Math.round(S[key] * 100) + '%';
    this.store.save(); this.h.apply(key);
  }

  startRebind(id, i) {
    this.cancelRebind(); this.rebind = { id, i }; this.render();
    this.input.capture = (code) => {
      const S = this.store.settings, r = this.rebind; this.rebind = null;
      if (code !== 'Escape') {
        const keys = S.keys[r.id] = (S.keys[r.id] || []).slice();
        if (code === 'Delete') keys[r.i] = undefined;
        else {
          for (const [other] of ACTIONS) { // steal the key from conflicting actions (same mode group)
            if (other === r.id) continue; const ga = GROUP(other), gb = GROUP(r.id);
            if (ga === gb || ga === 'both' || gb === 'both') S.keys[other] = (S.keys[other] || []).map((c) => (c === code ? undefined : c));
          }
          keys[r.i] = code;
        }
        this.store.save(); this.h.apply('keys');
      }
      this.render();
    };
  }
  cancelRebind() { this.rebind = null; this.input.capture = null; }
}
