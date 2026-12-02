// Tiny WebAudio synth: engine, wind, tyre rumble, stall horn, touchdown thump. No audio files.
export class Sound {
  constructor() { this.ctx = null; this.muted = false; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.vol ?? 0.6; this.master.connect(c.destination);
    const noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = (type, f, q = 0.7) => { const s = c.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(this.master); s.start(); return { g, fl }; };
    // engine: 2 detuned saws + sub through lowpass
    this.eng = { g: c.createGain(), lp: c.createBiquadFilter(), o: [0, 1, 2].map(() => c.createOscillator()) };
    this.eng.lp.type = 'lowpass'; this.eng.lp.frequency.value = 700; this.eng.g.gain.value = 0;
    this.eng.o.forEach((o, i) => { o.type = i === 2 ? 'square' : 'sawtooth'; o.frequency.value = 40; const og = c.createGain(); og.gain.value = i === 2 ? 0.25 : 0.4; o.connect(og); og.connect(this.eng.lp); o.start(); });
    this.eng.lp.connect(this.eng.g); this.eng.g.connect(this.master);
    this.prop = noise('bandpass', 400, 0.9); this.wind = noise('lowpass', 900, 0.5); this.roll = noise('lowpass', 160, 0.8);
    this.horn = c.createOscillator(); this.horn.type = 'square'; this.horn.frequency.value = 520; this.hornG = c.createGain(); this.hornG.gain.value = 0; this.horn.connect(this.hornG); this.hornG.connect(this.master); this.horn.start();
    this.noiseBuf = noiseBuf;
  }
  thump(v) {
    if (!this.ctx) return; const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noiseBuf; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220; const g = c.createGain();
    g.gain.setValueAtTime(Math.min(1, 0.2 + v * 0.25), c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.45); s.connect(f); f.connect(g); g.connect(this.master); s.start(); s.stop(c.currentTime + 0.5);
  }
  setVolume(v) { this.vol = v; if (this.master && !this.muted) this.master.gain.value = v; }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : (this.vol ?? 0.6); }
  update({ kind, rain, inPlane, rpm, throttle, airspeed, onGround, groundSpeed, stallWarn, crashed, dist }) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime, k = 0.06;
    const att = inPlane ? 1 : Math.max(0, 1 - dist / 220);
    const eng = crashed ? 0 : 1;
    let f = (rpm / 60) * 2, lpf = 500 + throttle * 900, gain = 0.12 + throttle * 0.16, nz = 0.02 + throttle * 0.07; // 4-cyl 4-stroke firing frequency
    if (kind === 'jet') { f = 70 + throttle * 50; lpf = 900 + throttle * 3500; gain = 0.14 + throttle * 0.2; nz = 0.08 + throttle * 0.2; }
    else if (kind === 'wing' || kind === 'suit') { f = 200 + throttle * 260; lpf = 1500 + throttle * 2000; gain = 0.08 + throttle * 0.1; nz = 0.05 + throttle * 0.1; }
    this.eng.o[0].frequency.setTargetAtTime(f, t, k); this.eng.o[1].frequency.setTargetAtTime(f * 1.008, t, k); this.eng.o[2].frequency.setTargetAtTime(f * 0.5, t, k);
    this.eng.lp.frequency.setTargetAtTime(lpf, t, k);
    this.eng.g.gain.setTargetAtTime(gain * att * eng, t, k);
    this.prop.fl.frequency.setTargetAtTime(250 + rpm * 0.3, t, k); this.prop.g.gain.setTargetAtTime(nz * att * eng, t, k);
    this.wind.fl.frequency.setTargetAtTime(500 + airspeed * 25, t, k); this.wind.g.gain.setTargetAtTime(Math.min(0.4, (inPlane ? Math.min(0.28, (airspeed / 90) ** 2 * 0.3) : 0) + (rain || 0) * 0.16), t, k);
    this.roll.g.gain.setTargetAtTime(inPlane && onGround ? Math.min(0.25, groundSpeed / 60) : 0, t, k);
    const warn = stallWarn && !crashed && inPlane && (Math.floor(t * 4) % 2 === 0);
    this.hornG.gain.setTargetAtTime(warn ? 0.08 : 0, t, 0.01);
  }
}
