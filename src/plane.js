// Procedural light aircraft (Cessna-style high-wing). Body origin = centre of gravity, nose = -Z.
import * as THREE from 'three';
import { fuselageTexture } from './textures.js';
import { createCharacter } from './character.js';

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Lofted NACA-style wing panel along +X. LE at z = zLE(s). */
export function wingGeometry({ span, rootChord, tipChord, thick = 0.12, sweep = 0.0, dihedral = 0.0, zOff = 0, yOff = 0, n = 6, side = 1 }) {
  const pts = 14, prof = [];
  for (let i = 0; i <= pts; i++) { const x = 0.5 - 0.5 * Math.cos((i / pts) * Math.PI); const yt = 5 * thick * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4); prof.push([x, yt, 0.02 * Math.sin(x * Math.PI)]); }
  const ring = []; for (let i = 0; i <= pts; i++) ring.push([prof[i][0], prof[i][2] + prof[i][1]]); for (let i = pts - 1; i > 0; i--) ring.push([prof[i][0], prof[i][2] - prof[i][1]]);
  const M = ring.length, pos = [], idx = [];
  for (let j = 0; j <= n; j++) {
    const s = j / n, chord = rootChord + (tipChord - rootChord) * s, x = side * s * span;
    const z0 = zOff - 0.25 * rootChord + s * span * sweep, y0 = yOff + s * span * dihedral;
    for (const [cx, cy] of ring) pos.push(x, y0 + cy * chord, z0 + cx * chord);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < M; i++) {
    const a = j * M + i, b = j * M + (i + 1) % M, c = a + M, d = b + M;
    if (side > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
  }
  const tip = n * M, cIdx = pos.length / 3; // tip cap
  let cx = 0, cy = 0, cz = 0; for (let i = 0; i < M; i++) { cx += pos[(tip + i) * 3]; cy += pos[(tip + i) * 3 + 1]; cz += pos[(tip + i) * 3 + 2]; }
  pos.push(cx / M, cy / M, cz / M);
  for (let i = 0; i < M; i++) { const a = tip + i, b = tip + (i + 1) % M; if (side > 0) idx.push(a, cIdx, b); else idx.push(a, b, cIdx); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export class Plane {
  constructor() {
    this.root = new THREE.Group();
    const white = new THREE.MeshStandardMaterial({ color: 0xf4f4ef, roughness: 0.32, metalness: 0.25 });
    const whiteD = white.clone(); whiteD.side = THREE.DoubleSide;
    const red = new THREE.MeshStandardMaterial({ color: 0xb52832, roughness: 0.35, metalness: 0.25, side: THREE.DoubleSide });
    const dark = new THREE.MeshStandardMaterial({ color: 0x25272c, roughness: 0.55, metalness: 0.5 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x131416, roughness: 0.95 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.35, metalness: 0.9 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x1a2b3d, roughness: 0.04, metalness: 0.85, transparent: true, opacity: 0.78 });
    const panel = new THREE.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.7 });
    const add = (geo, mat, parent, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
    const R = this.root; this.body = new THREE.Group(); R.add(this.body);
    const B = this.body;

    // fuselage (lathe around Y, then laid along -Z with nose forward)
    const prof = [[0.04, -5.2], [0.14, -5.0], [0.22, -4.4], [0.30, -3.4], [0.40, -2.2], [0.52, -1.0], [0.60, 0.1], [0.58, 1.1], [0.52, 1.9], [0.50, 2.45], [0.47, 2.95], [0.40, 3.12], [0.0, 3.14]].map(([r, y]) => new THREE.Vector2(r, y));
    const fg = new THREE.LatheGeometry(prof, 28); fg.rotateX(-Math.PI / 2); fg.scale(1, 1.18, 1);
    const fmat = new THREE.MeshStandardMaterial({ map: fuselageTexture(), roughness: 0.3, metalness: 0.3 });
    const fus = add(fg, fmat, B, 0, 0, 0);
    // spinner + cowl lip
    add(new THREE.ConeGeometry(0.2, 0.55, 20), white, B, 0, 0, -3.35).geometry.rotateX(-Math.PI / 2);
    // windshield / canopy
    const can = add(new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), glass, B, 0, 0.42, -0.55); can.scale.set(0.5, 0.42, 1.2);
    const rear = add(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), glass, B, 0, 0.42, 1.05); rear.scale.set(0.46, 0.36, 0.7);
    // side windows
    for (const s of [-1, 1]) { const w = add(new THREE.BoxGeometry(0.03, 0.34, 1.3), glass, B, s * 0.56, 0.28, 0.2); w.castShadow = false; }
    add(new THREE.BoxGeometry(1.1, 0.07, 0.5), panel, B, 0, 0.42, -1.18); // glare shield
    // cockpit interior: seats, panel, yoke
    for (const s of [-0.28, 0.28]) { add(new THREE.BoxGeometry(0.42, 0.1, 0.45), panel, B, s, -0.12, 0.28); add(new THREE.BoxGeometry(0.4, 0.55, 0.1), panel, B, s, 0.15, 0.52); }
    add(new THREE.BoxGeometry(1.0, 0.3, 0.12), panel, B, 0, 0.18, -0.95).rotation.x = -0.35;
    const yoke = new THREE.Group(); yoke.position.set(-0.28, 0.12, -0.7); B.add(yoke);
    add(new THREE.CylinderGeometry(0.018, 0.018, 0.4, 6), steel, yoke, 0, 0, 0.1).rotation.x = Math.PI / 2;
    const wheel = add(new THREE.TorusGeometry(0.11, 0.015, 6, 14), dark, yoke, 0, 0.0, 0.28); wheel.rotation.y = 0; this.yoke = yoke;
    this.pilot = createCharacter(); this.pilot.setSeated(true); this.pilot.group.position.set(-0.28, 0.1 - 0.93 * 0.78, 0.30); this.pilot.group.rotation.y = Math.PI; this.pilot.group.scale.setScalar(0.78); B.add(this.pilot.group);

    // wings (high wing)
    const mkWing = (side) => {
      const g = new THREE.Group(); g.position.set(0, 0.64, 0.1); B.add(g);
      const wg = new THREE.Mesh(wingGeometry({ span: 5.5, rootChord: 1.65, tipChord: 1.15, thick: 0.13, sweep: 0.02, dihedral: 0.035, side, n: 5 }), whiteD);
      wg.castShadow = wg.receiveShadow = true; g.add(wg);
      // red wing-tip cap
      const tipG = wingGeometry({ span: 0.4, rootChord: 1.17, tipChord: 0.9, thick: 0.1, sweep: 0.02, dihedral: 0.035, side, n: 1, zOff: 0.0, yOff: 5.1 * 0.035 });
      tipG.translate(side * 5.1, 0, 5.1 * 0.02 + 0.03); const tipM = new THREE.Mesh(tipG, red); g.add(tipM);
      // flap + aileron (hinged plates on trailing edge)
      const mkSurf = (x0, x1, chord, mat) => {
        const len = x1 - x0, pv = new THREE.Group();
        const xm = side * (x0 + len / 2), s = Math.abs(xm) / 5.5;
        pv.position.set(xm, s * 5.5 * 0.035 + 0.0, -0.25 * 1.65 + s * 5.5 * 0.02 + 1.65 * (1 - 0.30) * (1 - s * 0.3) + 0.12);
        const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.045, chord), mat); m.position.z = chord / 2 - 0.015; m.castShadow = true; pv.add(m); g.add(pv); return pv;
      };
      const flap = mkSurf(0.65, 2.9, 0.42, whiteD), ail = mkSurf(3.05, 5.1, 0.34, red);
      // strut
      const strut = add(new THREE.CylinderGeometry(0.035, 0.035, 2.9, 6), white, B, side * 1.3, -0.55, 0.15); strut.rotation.z = -side * Math.atan2(2.4, 1.55) * -1 + 0; strut.rotation.z = side * -Math.atan2(1.55, 1.25) + 0; strut.position.set(side * 1.45, 0.0, 0.2);
      strut.rotation.z = -side * 0.9;
      return { g, flap, ail };
    };
    this.wingL = mkWing(-1); this.wingR = mkWing(1);
    // tail
    const tail = new THREE.Group(); tail.position.set(0, 0.15, 4.35); B.add(tail);
    for (const side of [-1, 1]) {
      const sg = new THREE.Mesh(wingGeometry({ span: 1.75, rootChord: 1.15, tipChord: 0.78, thick: 0.09, sweep: 0.08, side, n: 3 }), whiteD); sg.castShadow = true; tail.add(sg);
    }
    const elevPivots = [];
    for (const side of [-1, 1]) { const pv = new THREE.Group(); pv.position.set(side * 0.95, 0.0, 0.2); const m = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.035, 0.38), whiteD); m.position.z = 0.19; m.castShadow = true; pv.add(m); tail.add(pv); elevPivots.push(pv); }
    this.elevators = elevPivots;
    const fin = new THREE.Mesh(wingGeometry({ span: 1.6, rootChord: 1.5, tipChord: 0.8, thick: 0.09, sweep: 0.45, side: 1, n: 4 }), red);
    fin.geometry.rotateZ(Math.PI / 2); fin.position.set(0, 0.15, 0.05); fin.castShadow = true; tail.add(fin);
    const rud = new THREE.Group(); rud.position.set(0, 0.3, 0.62); const rm = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.35, 0.5), white); rm.position.set(0, 0.67, 0.2); rm.castShadow = true; rud.add(rm); tail.add(rud); this.rudder = rud;
    // landing gear
    const gearMat = new THREE.MeshStandardMaterial({ color: 0xc9ced4, roughness: 0.4, metalness: 0.8 });
    const mkWheel = (r, w) => {
      const g = new THREE.Group();
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 20), rubber); tire.rotation.z = Math.PI / 2; tire.castShadow = true; g.add(tire);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.01, 10), steel); hub.rotation.z = Math.PI / 2; g.add(hub);
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.05, r * 0.9), dark); g.add(spoke);
      g.userData.spin = [tire, hub, spoke]; return g;
    };
    this.wheels = [];
    const mkMain = (side) => {
      const grp = new THREE.Group(); grp.position.set(side * 1.1, -1.1, 0.25); B.add(grp);
      const w = mkWheel(0.3, 0.16); grp.add(w);
      const pant = add(new THREE.SphereGeometry(1, 14, 10), white, grp, 0, 0.0, 0.0); pant.scale.set(0.12, 0.38, 0.75);
      const leg = add(new THREE.CylinderGeometry(0.04, 0.05, 1.05, 8), gearMat, B, side * 0.78, -0.58, 0.25); leg.rotation.z = side * 0.55;
      this.wheels.push({ grp, wheel: w, base: grp.position.y, side });
    };
    mkMain(-1); mkMain(1);
    const noseG = new THREE.Group(); noseG.position.set(0, -1.1, -1.95); B.add(noseG);
    const nsteer = new THREE.Group(); noseG.add(nsteer); const nw = mkWheel(0.25, 0.13); nsteer.add(nw);
    add(new THREE.CylinderGeometry(0.035, 0.04, 0.8, 8), gearMat, nsteer, 0, 0.42, -0.12).rotation.x = -0.25;
    add(new THREE.SphereGeometry(1, 12, 8), white, nsteer, 0, 0, 0).scale.set(0.1, 0.3, 0.55);
    this.wheels.push({ grp: noseG, steer: nsteer, wheel: nw, base: noseG.position.y, side: 0 });
    this.tailWheel = null;
    // propeller
    const prop = new THREE.Group(); prop.position.set(0, 0, -3.5); B.add(prop); this.prop = prop;
    const bladeM = new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.5, metalness: 0.4 });
    this.blades = new THREE.Group(); prop.add(this.blades);
    for (let i = 0; i < 2; i++) {
      const b = new THREE.Group(); b.rotation.z = i * Math.PI;
      const bm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.95, 0.025), bladeM); bm.position.y = 0.55; bm.rotation.y = 0.35; bm.castShadow = true; b.add(bm);
      const tipm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.026), new THREE.MeshStandardMaterial({ color: 0xe8c020 })); tipm.position.y = 0.97; tipm.rotation.y = 0.35; b.add(tipm);
      this.blades.add(b);
    }
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(1.05, 28), new THREE.MeshBasicMaterial({ color: 0xaab0b8, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })); prop.add(this.disc);
    // nav lights
    const nav = (c, x, y, z) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: c, toneMapped: false })); m.position.set(x, y, z); B.add(m); return m; };
    this.navL = nav(0xff2020, -5.55, 0.82, 0.1); this.navR = nav(0x20ff40, 5.55, 0.82, 0.1); this.strobe = nav(0xffffff, 0, 1.55, 5.45);
    this.t = 0; this.propAngle = 0;
  }

  /** Eye position (cockpit view) in body space. */
  get eye() { return new THREE.Vector3(-0.28, 0.5, 0.05); }

  setPilotVisible(v) { this.pilot.group.visible = v; }

  update(dt, f, cockpit, occupied = true) {
    this.t += dt;
    this.root.position.copy(f.pos); this.root.quaternion.copy(f.quat);
    const ang = (v, mx) => v * mx;
    for (const w of [this.wingL, this.wingR]) w.flap.rotation.x = f.flaps * 0.55;     // trailing edge down = +x rotation
    this.wingL.ail.rotation.x = -f.ail * 0.5 * -1 * -1; this.wingR.ail.rotation.x = f.ail * 0.5 * -1 * -1;
    this.wingL.ail.rotation.x = f.ail * 0.45; this.wingR.ail.rotation.x = -f.ail * 0.45; // right roll: right aileron up, left down
    for (const e of this.elevators) e.rotation.x = -f.elev * 0.45;                       // stick back (nose up) -> elevator up
    this.rudder.rotation.y = -f.rud * 0.45;
    this.yoke.position.z = -0.7 + f.elev * 0.12; this.yoke.rotation.z = -f.ail * 0.9;
    // wheels: suspension travel, steering and roll
    for (let i = 0; i < this.wheels.length; i++) {
      const w = this.wheels[i];
      w.grp.position.y = w.base + (f.compress[i] || 0);
      w.wheel.userData.spin.forEach((m) => { m.rotation.x += (f.wheelSpin[i] || 0) * dt / 0.28; });
      if (w.steer) w.steer.rotation.y = -f.steerAngle * 0.9;
    }
    // propeller: real spin at low rpm, blur disc at high rpm
    const rps = f.rpm / 60;
    this.propAngle += Math.min(rps * 6.283, 60) * dt * (f.crashed ? 0 : 1);
    this.blades.rotation.z = -this.propAngle;
    const blur = smooth(500, 1500, f.rpm);
    this.disc.material.opacity = 0.2 * blur; this.blades.visible = blur < 0.85 || !!f.crashed;
    this.strobe.visible = (this.t % 1.2) < 0.08 || ((this.t + 0.2) % 1.2) < 0.06;
    this.pilot.update(dt, 0); this.setPilotVisible(occupied && !cockpit);
  }
}


// ---------------------------------------------------------------------------------------------------
// Generic config-driven aircraft (used for the aerobatic plane and the jet). Same API as Plane.
export class Aircraft {
  constructor(cfg, spec) {
    this.cfg = cfg; this.spec = spec; this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body); const B = this.body;
    const mat = (c, r = 0.35, m = 0.3, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...extra });
    const main = mat(cfg.main), accent = mat(cfg.accent, 0.4, 0.3, { side: THREE.DoubleSide }), dark = mat(0x25272c, 0.55, 0.5), rubber = mat(0x131416, 0.95, 0), steel = mat(0x9aa0a8, 0.35, 0.9);
    const mainD = mat(cfg.main, 0.35, 0.3, { side: THREE.DoubleSide });
    const glass = new THREE.MeshStandardMaterial({ color: 0x15263a, roughness: 0.04, metalness: 0.85, transparent: true, opacity: 0.8 });
    const add = (geo, m, x = 0, y = 0, z = 0, parent = B) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
    // fuselage
    const fg = new THREE.LatheGeometry(cfg.fus.map(([r, y]) => new THREE.Vector2(r, y)), 24); fg.rotateX(-Math.PI / 2); fg.scale(cfg.fusX || 1, cfg.fusY || 1, 1); add(fg, main);
    for (const c of cfg.canopies || []) { const o = add(new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), glass, c.p[0], c.p[1], c.p[2]); o.scale.set(...c.s); o.castShadow = false; }
    for (const e of cfg.extras || []) { const o = add(new THREE.BoxGeometry(...e.s), e.dark ? dark : e.accent ? accent : main, ...e.p); if (e.r) o.rotation.set(...e.r); }
    // wings
    this.wings = [-1, 1].map((side) => {
      const w = cfg.wing, g = new THREE.Group(); g.position.set(0, w.y, w.z); B.add(g);
      const m = new THREE.Mesh(wingGeometry({ span: w.span, rootChord: w.rootChord, tipChord: w.tipChord, thick: w.thick, sweep: w.sweep, dihedral: w.dihedral || 0, side, n: 6 }), mainD); m.castShadow = m.receiveShadow = true; g.add(m);
      const surf = (x0, x1, chord, mm) => { const len = x1 - x0, s = (x0 + len / 2) / w.span, pv = new THREE.Group(), cr = w.rootChord + (w.tipChord - w.rootChord) * s;
        pv.position.set(side * (x0 + len / 2), s * w.span * (w.dihedral || 0), -0.25 * w.rootChord + s * w.span * w.sweep + cr * 0.74); const b = new THREE.Mesh(new THREE.BoxGeometry(len, 0.04, chord), mm); b.position.z = chord / 2 - 0.02; b.castShadow = true; pv.add(b); g.add(pv); return pv; };
      return { flap: surf(w.span * 0.12, w.span * 0.5, w.tipChord * 0.34, mainD), ail: surf(w.span * 0.55, w.span * 0.93, w.tipChord * 0.32, accent) };
    });
    // tail
    const t = cfg.tail; this.stab = [];
    for (const side of [-1, 1]) { const g = new THREE.Group(); g.position.set(0, t.y, t.z); const m = new THREE.Mesh(wingGeometry({ span: t.span, rootChord: t.rootChord, tipChord: t.tipChord, thick: 0.08, sweep: t.sweep, side, n: 3 }), mainD); m.castShadow = true; g.add(m); B.add(g); this.stab.push(g); }
    const f = cfg.fin; const fin = new THREE.Mesh(wingGeometry({ span: f.span, rootChord: f.rootChord, tipChord: f.tipChord, thick: 0.08, sweep: f.sweep, side: 1, n: 4 }), accent); fin.geometry.rotateZ(Math.PI / 2); fin.position.set(0, f.y, f.z); fin.castShadow = true; B.add(fin);
    this.rudder = new THREE.Group(); this.rudder.position.set(0, f.y + f.span * 0.5, f.z + f.sweep * f.span * 0.5 + f.rootChord * 0.55); const rm = new THREE.Mesh(new THREE.BoxGeometry(0.04, f.span * 0.85, f.rootChord * 0.3), mainD); rm.position.set(0, 0, 0.08); this.rudder.add(rm); B.add(this.rudder);
    // gear
    this.wheels = []; this.gear = new THREE.Group(); B.add(this.gear);
    spec.wheels.slice(0, 3).forEach((wp, i) => {
      const grp = new THREE.Group(); grp.position.copy(wp.p).add(new THREE.Vector3(0, cfg.wr, 0)); this.gear.add(grp);
      const steer = new THREE.Group(); grp.add(steer);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(cfg.wr, cfg.wr, cfg.ww, 18), rubber); tire.rotation.z = Math.PI / 2; tire.castShadow = true; steer.add(tire);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(cfg.wr * 0.55, cfg.wr * 0.55, cfg.ww + 0.01, 10), steel); hub.rotation.z = Math.PI / 2; steer.add(hub);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1, 8), steel); leg.scale.y = cfg.legH; leg.position.y = cfg.legH / 2; steer.add(leg);
      this.wheels.push({ grp, steer: i === 0 ? steer : null, spin: [tire, hub], base: grp.position.y });
    });
    // engine
    if (cfg.engine === 'prop') {
      const prop = new THREE.Group(); prop.position.set(0, 0, cfg.propZ); B.add(prop); this.prop = prop; this.blades = new THREE.Group(); prop.add(this.blades);
      for (let i = 0; i < 3; i++) { const b = new THREE.Group(); b.rotation.z = i * Math.PI * 2 / 3; const bm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.0, 0.025), dark); bm.position.y = 0.55; bm.rotation.y = 0.35; bm.castShadow = true; b.add(bm); this.blades.add(b); }
      add(new THREE.ConeGeometry(0.2, 0.5, 18), accent, 0, 0, cfg.propZ - 0.2).geometry.rotateX(-Math.PI / 2);
      this.disc = new THREE.Mesh(new THREE.CircleGeometry(1.1, 28), new THREE.MeshBasicMaterial({ color: 0xaab0b8, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })); prop.add(this.disc);
    } else { // jet: nozzle + afterburner flame
      add(new THREE.CylinderGeometry(0.62, 0.5, 0.9, 16, 1, true), dark, 0, 0, cfg.nozzleZ).geometry.rotateX(Math.PI / 2);
      this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.5, 4.5, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0xff9a3a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      this.flame.geometry.rotateX(Math.PI / 2); this.flame.geometry.translate(0, 0, 2.25); this.flame.position.set(0, 0, cfg.nozzleZ + 0.4); B.add(this.flame);
      this.core = new THREE.Mesh(new THREE.ConeGeometry(0.28, 2.8, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); this.core.geometry.rotateX(Math.PI / 2); this.core.geometry.translate(0, 0, 1.4); this.core.position.copy(this.flame.position); B.add(this.core);
    }
    const nav = (c, x, y, z) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: c, toneMapped: false })); m.position.set(x, y, z); B.add(m); return m; };
    const wt = cfg.wing.span * 0.99, wy = cfg.wing.y + cfg.wing.span * (cfg.wing.dihedral || 0);
    nav(0xff2020, -wt, wy + 0.1, cfg.wing.z); nav(0x20ff40, wt, wy + 0.1, cfg.wing.z); this.strobe = nav(0xffffff, 0, f.y + f.span + 0.1, f.z + 0.8);
    this.pilot = createCharacter(); this.pilot.setSeated(true); this.pilot.group.position.set(cfg.pilot[0], cfg.pilot[1] - 0.93 * 0.78, cfg.pilot[2]); this.pilot.group.rotation.y = Math.PI; this.pilot.group.scale.setScalar(0.78); // cfg.pilot = seat position B.add(this.pilot.group);
    this.t = 0; this.propAngle = 0;
  }
  get eye() { return new THREE.Vector3(...this.cfg.eye); }
  setPilotVisible(v) { this.pilot.group.visible = v; }
  update(dt, f, cockpit, occupied = true) {
    this.t += dt; const c = this.cfg;
    this.root.position.copy(f.pos); this.root.quaternion.copy(f.quat);
    for (const w of this.wings) w.flap.rotation.x = f.flaps * 0.55;
    this.wings[0].ail.rotation.x = f.ail * 0.45; this.wings[1].ail.rotation.x = -f.ail * 0.45;
    for (const s of this.stab) s.rotation.x = -f.elev * (c.stabilator ? 0.32 : 0.22);
    this.rudder.rotation.y = -f.rud * 0.45;
    const gearDown = f.onGround || !c.retract || (f.agl < 60 && f.airspeed < 90); this.gear.visible = gearDown;
    for (let i = 0; i < this.wheels.length; i++) { const w = this.wheels[i]; w.grp.position.y = w.base + (f.compress[i] || 0); w.spin.forEach((m) => { m.rotation.x += (f.wheelSpin[i] || 0) * dt / c.wr; }); if (w.steer) w.steer.rotation.y = -f.steerAngle * 0.9; }
    if (this.blades) {
      this.propAngle += Math.min((f.rpm / 60) * 6.283, 60) * dt * (f.crashed ? 0 : 1); this.blades.rotation.z = -this.propAngle;
      const blur = smooth(500, 1500, f.rpm); this.disc.material.opacity = 0.2 * blur; this.blades.visible = blur < 0.85 || !!f.crashed;
    } else if (this.flame) {
      const th = f.crashed ? 0 : f.throttle, ab = smooth(0.85, 1, th), fl = 0.6 + Math.random() * 0.4;
      this.flame.visible = this.core.visible = th > 0.15; this.flame.scale.set(1, 1, (0.15 + th * 0.35 + ab * 1.0) * fl); this.core.scale.set(1, 1, (0.2 + th * 0.4 + ab * 1.1) * fl);
      this.flame.material.opacity = 0.35 + ab * 0.55;
    }
    this.strobe.visible = (this.t % 1.2) < 0.08;
    this.pilot.update(dt, 0); this.setPilotVisible(occupied && !cockpit);
  }
}

export const AIRCRAFT = {
  stunt: {
    main: 0xf2f2ee, accent: 0xd62d2d, engine: 'prop', propZ: -2.65, wr: 0.24, ww: 0.14, legH: 0.55, eye: [0, 0.45, 0.25], pilot: [0, 0.0, 0.45], stabilator: false,
    fus: [[0.05, -4.3], [0.16, -4.1], [0.26, -3.0], [0.42, -1.4], [0.55, 0.2], [0.58, 0.9], [0.55, 1.6], [0.5, 2.3], [0.46, 2.6], [0.38, 2.7], [0, 2.72]], fusY: 1.1,
    canopies: [{ p: [0, 0.42, 0.1], s: [0.42, 0.42, 1.15] }],
    extras: [{ s: [0.5, 0.08, 4.2], p: [0, 0.12, 0.2], accent: true }],
    wing: { span: 3.7, rootChord: 1.9, tipChord: 1.2, thick: 0.15, sweep: 0.03, dihedral: 0.02, y: -0.28, z: 0.05 },
    tail: { span: 1.5, rootChord: 1.1, tipChord: 0.7, sweep: 0.1, y: 0.1, z: 3.45 },
    fin: { span: 1.4, rootChord: 1.3, tipChord: 0.8, sweep: 0.4, y: 0.15, z: 3.25 },
  },
  jet: {
    main: 0x9ca7b4, accent: 0xe8742a, engine: 'jet', nozzleZ: 6.55, wr: 0.3, ww: 0.16, legH: 0.85, retract: true, eye: [0, 0.85, -2.7], pilot: [0, 0.35, -2.5], stabilator: true,
    fus: [[0.52, -6.4], [0.6, -6.0], [0.78, -4.5], [0.88, -2.0], [0.9, 0.5], [0.8, 2.6], [0.55, 4.6], [0.28, 5.8], [0.1, 6.5], [0.0, 7.0]], fusY: 1.0,
    canopies: [{ p: [0, 0.7, -2.0], s: [0.52, 0.5, 2.0] }],
    extras: [{ s: [0.5, 0.8, 3.0], p: [-0.95, -0.1, -0.5] }, { s: [0.5, 0.8, 3.0], p: [0.95, -0.1, -0.5] }, { s: [0.12, 0.12, 1.4], p: [0, 1.0, 0.1], accent: true }],
    wing: { span: 4.3, rootChord: 4.6, tipChord: 1.3, thick: 0.07, sweep: 0.62, dihedral: -0.02, y: -0.15, z: 1.6 },
    tail: { span: 2.0, rootChord: 2.0, tipChord: 0.95, sweep: 0.55, y: 0.0, z: 4.45 },
    fin: { span: 2.4, rootChord: 2.8, tipChord: 1.2, sweep: 0.6, y: 0.4, z: 3.5 },
  },
};
