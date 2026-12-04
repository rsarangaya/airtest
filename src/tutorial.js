// Guided first flight in the Skylark: board, taxi, take off, climb, circle back, land, stop.
// Each step watches live game state and advances itself when you've done it.
const KT = 1.94384;

const STEPS = [
  { t: 'Walk to the plane', x: 'Use <kbd>W A S D</kbd> to walk (hold <kbd>Shift</kbd> to run) and mouse to look around. Walk up to the red-and-white Skylark in the hangar.', ok: (c) => c.mode === 'flight' || c.nearPlane },
  { t: 'Climb aboard', x: 'Press <kbd>F</kbd> to get in.', ok: (c) => c.mode === 'flight' },
  { t: 'Roll out of the hangar', x: 'Hold <kbd>Shift</kbd> briefly to add a little throttle (about 30%). Steer with <kbd>A</kbd>/<kbd>D</kbd> — on the ground they turn the nose wheel. <kbd>Ctrl</kbd> reduces throttle, <kbd>Space</kbd> brakes. Drive straight out of the big door.', tip: 'Too fast? Tap Ctrl and hold Space.', ok: (c) => c.f.pos.x > -86 },
  { t: 'Line up on the runway', x: 'Taxi east onto the runway (the dark asphalt strip), then turn left to face north (the big "36" is painted at your end). Stay on the asphalt — grass is slow and long wild grass is far too rough to take off from. Straighten up in the middle of the runway.', tip: 'Go slowly and turn gently with A. The runway is the dark strip on the right of the apron.', ok: (c) => c.onRunway && c.aligned },
  { t: 'Full power', x: 'Hold <kbd>Shift</kbd> until the throttle bar is full. Use small taps of <kbd>A</kbd>/<kbd>D</kbd> to keep the nose on the centre line.', ok: (c) => c.onRunway && c.f.throttle > 0.9 },
  { t: 'Build speed', x: 'Keep it straight and wait for <b>50 knots</b>. Don\'t pull up yet.', ok: (c) => c.kt >= 50 },
  { t: 'Rotate and lift off', x: 'Now hold <kbd>S</kbd> gently (pulls the nose up). When the nose is about 10° up and the plane leaves the ground, ease off — your stick stays where you leave it in the air, so tap <kbd>W</kbd> or press <kbd>5</kbd> to centre it.', tip: 'Pulling too hard just drags the tail. Short gentle taps work best.', ok: (c) => c.agl > 4 },
  { t: 'Climb out', x: 'Keep a gentle climb — tap <kbd>S</kbd> if the nose sinks, <kbd>W</kbd> if it gets too steep (never below 55 kt). Reach <b>800 ft</b> above the ground.', ok: (c) => c.agl > 240 },
  { t: 'Level off', x: 'Tap <kbd>W</kbd> to bring the nose to the horizon and cut the throttle to about half with <kbd>Ctrl</kbd>. Hold the vertical speed near zero.', ok: (c) => Math.abs(c.f.vs) < 1.5 && c.f.throttle < 0.75 && c.agl > 200 },
  { t: 'Turn around', x: 'Bank with <kbd>A</kbd>/<kbd>D</kbd> (tap the opposite key to level out) and fly a wide circle back toward Skyhaven (white strip on the minimap). Line up with the runway from the <b>south</b>, heading north, about 3 km out.', tip: 'Heading must be near 000°. The runway should be straight ahead.', ok: (c) => c.aligned && c.f.pos.z > 1400 && c.f.pos.z < 5500 && Math.abs(c.f.pos.x) < 700 },
  { t: 'Slow down for landing', x: 'Throttle to about 25% with <kbd>Ctrl</kbd>. Press <kbd>G</kbd> twice for flaps 20°. Aim for <b>65 knots</b> and keep the nose pointing at the runway. Tap <kbd>Z</kbd> to trim the nose up if you have to hold <kbd>S</kbd> (<kbd>X</kbd> trims down).', ok: (c) => c.f.flaps > 0.55 && c.kt < 85 },
  { t: 'Descend on final', x: 'Hold ~65 kt: <kbd>W</kbd> nose down = faster, <kbd>S</kbd> nose up = slower. Keep descending toward the numbers and stay lined up with small <kbd>A</kbd>/<kbd>D</kbd> taps.', tip: 'Too high? Cut more throttle. Too low? Add some.', ok: (c) => c.agl < 30 && Math.abs(c.f.pos.x) < 30 && c.f.pos.z < 1500 },
  { t: 'Flare and touch down', x: 'Level out a few metres above the runway, throttle to idle, then keep easing back on <kbd>S</kbd> as the speed bleeds off: the plane floats a moment in ground effect, then settles onto the main wheels. Do not slam it down.', ok: (c) => c.f.onGround && c.onRunway && c.f.groundSpeed > 8 },
  { t: 'Brake and stop', x: 'Hold <kbd>Space</kbd> to brake and steer with <kbd>A</kbd>/<kbd>D</kbd> to stay on the runway until you stop.', ok: (c) => c.f.onGround && c.f.groundSpeed < 2 },
  { t: 'Tutorial complete!', x: 'Smooth work — you flew a full circuit. Press <kbd>F</kbd> to hop out, or take off again. Try the Kestrel, the jet and the Vulture from the aircraft menu.', ok: () => false },
];

export class Tutorial {
  constructor(el) { this.el = el; this.active = false; this.i = 0; this.t = 0; this.live = ''; this.acc = 0; }
  start() { this.active = true; this.i = 0; this.t = 0; this.el.style.display = 'block'; this.render(); }
  stop() { this.active = false; this.el.style.display = 'none'; }
  restart() { this.i = 0; this.t = 0; this.render(); }
  next() { this.i = Math.min(this.i + 1, STEPS.length - 1); this.t = 0; this.render(); }
  update(dt, c) {
    if (!this.active) return;
    this.t += dt; this.acc += dt;
    if (STEPS[this.i].ok(c)) { this.next(); return; }
    if (this.acc > 0.25) { this.acc = 0; const live = this.el.querySelector('.live'); if (live) live.textContent = `${Math.round(c.kt)} kt · ${Math.round(c.f.pos.y * 3.281)} ft · HDG ${String(Math.round(c.hdg)).padStart(3, '0')}° · THR ${Math.round(c.f.throttle * 100)}%`; if (this.t > 22 && STEPS[this.i].tip) this.el.querySelector('.tip').style.display = 'block'; }
  }
  render() {
    const s = STEPS[this.i], n = STEPS.length - 1;
    this.el.innerHTML = `<div class="th">Tutorial · ${this.i < n ? `step ${this.i + 1} of ${n}` : 'done'}</div><div class="tt">${s.t}</div><div class="tx">${s.x}</div>${s.tip ? `<div class="tip" style="display:none">Tip: ${s.tip}</div>` : ''}<div class="tp"><i style="width:${Math.round(this.i / n * 100)}%"></i></div><div class="live"></div><div class="tk"><kbd>Y</kbd> skip step · <kbd>U</kbd> exit</div>`;
  }
}
