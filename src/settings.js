// Settings + save games, persisted in localStorage (all access guarded: private windows can throw).
const KEY = 'rsf35.v1';

export const ACTIONS = [
  ['forward', 'Forward / Nose down', ['KeyW', 'ArrowUp']],
  ['back', 'Back / Nose up', ['KeyS', 'ArrowDown']],
  ['left', 'Left / Roll left', ['KeyA', 'ArrowLeft']],
  ['right', 'Right / Roll right', ['KeyD', 'ArrowRight']],
  ['rudderL', 'Rudder left', ['KeyQ']],
  ['rudderR', 'Rudder right', ['KeyE']],
  ['throttleUp', 'Throttle up', ['ShiftLeft', 'KeyR']],
  ['throttleDown', 'Throttle down', ['ControlLeft', 'KeyC']],
  ['brake', 'Wheel brakes', ['Space']],
  ['flaps', 'Flaps (cycle)', ['KeyG']],
  ['center', 'Centre the controls', ['Digit5', 'Numpad5']],
  ['trimUp', 'Trim nose up', ['KeyZ']],
  ['trimDown', 'Trim nose down', ['KeyX']],
  ['assist', 'Assist (off / level / full)', ['KeyT']],
  ['interact', 'Board / exit plane', ['KeyF']],
  ['run', 'Run (on foot)', ['ShiftLeft']],
  ['view', 'Cockpit / chase view', ['KeyV']],
  ['mute', 'Mute sound', ['KeyM']],
  ['respawn', 'Respawn at hangar', ['Backspace']],
  ['light', 'Landing light', ['KeyL']],
  ['timeSkip', 'Skip +3 hours', ['KeyN']],
  ['weather', 'Next weather', ['KeyB']],
];

export const DEFAULTS = {
  plane: 'cessna', stickMode: 'spring', autoRudder: true, hour: 11, flow: 'off', weather: 'clear', renderer: 'webgl', captureKeys: true, pixelRatio: 1.75, autoRes: true, shadows: true, trees: 1, volume: 0.6, sens: 1, invertY: false, assist: 0,
  keys: Object.fromEntries(ACTIONS.map(([id, , k]) => [id, k.slice()])),
};

function read() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
function write(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); return true; } catch (e) { return false; } }

export const store = {
  data: null,
  load() {
    const d = read(); this.data = { settings: { ...DEFAULTS, ...(d.settings || {}) }, saves: d.saves || {}, stats: { flights: 0, landings: 0, crashes: 0, minutes: 0, ...(d.stats || {}) } };
    this.data.settings.keys = { ...DEFAULTS.keys, ...((d.settings && d.settings.keys) || {}) };
    return this.data;
  },
  save() { return write(this.data); },
  get settings() { return this.data.settings; },
};

const NAMES = { ShiftLeft: 'Shift', ControlLeft: 'Ctrl', AltLeft: 'Alt', Space: 'Space', Backspace: 'Backspace', Enter: 'Enter', Tab: 'Tab', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', PageUp: 'PgUp', PageDown: 'PgDn' };
export const keyLabel = (c) => NAMES[c] || c.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ');
export const normalizeCode = (c) => (c === 'ShiftRight' ? 'ShiftLeft' : c === 'ControlRight' ? 'ControlLeft' : c === 'AltRight' ? 'AltLeft' : c);
