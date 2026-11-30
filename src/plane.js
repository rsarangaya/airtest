// Procedural light aircraft (Cessna-style high-wing). Body origin = centre of gravity, nose = -Z.
import * as THREE from 'three';
import { fuselageTexture } from './textures.js';
import { createCharacter } from './character.js';

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Lofted NACA-style wing panel along +X. LE at z = zLE(s). */
function wingGeometry({ span, rootChord, tipChord, thick = 0.12, sweep = 0.0, dihedral = 0.0, zOff = 0, yOff = 0, n = 6, side = 1 }) {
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
    this.pilot = createCharacter(); this.pilot.setSeated(true); this.pilot.group.position.set(-0.28, -0.52, 0.30); this.pilot.group.rotation.y = Math.PI; this.pilot.group.scale.setScalar(0.92); B.add(this.pilot.group);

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

  update(dt, f, cockpit) {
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
    this.pilot.update(dt, 0); this.setPilotVisible(!cockpit);
  }
}
