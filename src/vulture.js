// Original "raptor-suit" flyer: a jet-powered winged suit with a bat-like green membrane wing.
// Same API as Plane/Aircraft: root, update(dt, flightState, cockpit), setPilotVisible, eye.
import * as THREE from 'three';

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function wingShape() {
  const s = new THREE.Shape();
  s.moveTo(0, 0.1); s.lineTo(1.2, 0.34); s.lineTo(2.8, 0.2); s.lineTo(4.6, -0.25);      // leading edge sweeps back to the tip
  s.quadraticCurveTo(3.6, -1.0, 3.2, -1.55);                                              // scalloped trailing edge, tip -> body
  s.quadraticCurveTo(2.6, -0.95, 2.2, -1.75);
  s.quadraticCurveTo(1.6, -1.05, 1.1, -1.85);
  s.quadraticCurveTo(0.7, -1.2, 0.3, -1.4);
  s.lineTo(0, -1.1); s.lineTo(0, 0.1);
  return s;
}

export class Vulture {
  constructor() {
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body); const B = this.body;
    const suit = new THREE.MeshStandardMaterial({ color: 0x2f7a3c, roughness: 0.4, metalness: 0.5 });
    const suitD = new THREE.MeshStandardMaterial({ color: 0x1b4a26, roughness: 0.5, metalness: 0.4 });
    const skin = new THREE.MeshStandardMaterial({ color: 0x3f8a3e, roughness: 0.65, metalness: 0.1, side: THREE.DoubleSide });
    const bone = new THREE.MeshStandardMaterial({ color: 0x22302a, roughness: 0.5, metalness: 0.6 });
    const metal = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.35, metalness: 0.9 });
    const eye = new THREE.MeshBasicMaterial({ color: 0xfff3a0, toneMapped: false });
    const add = (geo, m, x, y, z, parent = B) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
    // prone torso, legs, arms
    add(new THREE.CapsuleGeometry(0.24, 0.8, 4, 12), suit, 0, 0, 0).rotation.x = Math.PI / 2;
    add(new THREE.BoxGeometry(0.4, 0.18, 0.5), suitD, 0, 0.17, 0.0);                       // back plate
    for (const s of [-1, 1]) { const leg = add(new THREE.CapsuleGeometry(0.1, 0.8, 3, 8), suit, s * 0.14, -0.02, 1.0); leg.rotation.x = Math.PI / 2 + 0.08; add(new THREE.BoxGeometry(0.16, 0.1, 0.34), suitD, s * 0.14, -0.05, 1.5); }
    this.head = new THREE.Group(); this.head.position.set(0, 0.04, -0.78); B.add(this.head);
    add(new THREE.SphereGeometry(0.19, 14, 12), suit, 0, 0, 0, this.head).scale.set(0.95, 1, 1.15);
    for (const s of [-1, 1]) { const e = add(new THREE.BoxGeometry(0.09, 0.04, 0.04), eye, s * 0.08, 0.04, -0.2, this.head); e.rotation.z = -s * 0.3; e.castShadow = false; }
    add(new THREE.ConeGeometry(0.06, 0.2, 6), suitD, 0, -0.04, -0.28, this.head).rotation.x = -Math.PI / 2;   // beak
    // wings: flap about the body axis, sweep back, and twist for control
    this.wings = [-1, 1].map((side) => {
      const piv = new THREE.Group(); piv.position.set(side * 0.28, 0.08, -0.2); B.add(piv);
      const sweep = new THREE.Group(); piv.add(sweep); const twist = new THREE.Group(); sweep.add(twist);
      const geo = new THREE.ShapeGeometry(wingShape(), 10); geo.rotateX(-Math.PI / 2); if (side < 0) { geo.scale(-1, 1, 1); const ix = geo.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } }
      const m = new THREE.Mesh(geo, skin); m.castShadow = m.receiveShadow = true; twist.add(m);
      // finger bones from the shoulder out to the scallop tips
      for (const [x, z] of [[4.6, 0.25], [3.2, 1.55], [2.2, 1.75], [1.1, 1.85]]) {
        const len = Math.hypot(x, z), b = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, len, 5), bone); b.geometry.rotateZ(Math.PI / 2); b.geometry.translate(len / 2, 0, 0);
        b.rotation.y = -Math.atan2(z, x); if (side < 0) { b.rotation.y = Math.atan2(z, x) + Math.PI; } b.position.y = 0.01; twist.add(b);
      }
      return { piv, sweep, twist, side };
    });
    // jet thrusters on the back
    this.flames = [];
    for (const s of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.1, 0.07, 0.4, 10), metal, s * 0.17, 0.2, 0.55).rotation.x = Math.PI / 2;
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.1, 1.6, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xff9a3a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      fl.geometry.rotateX(Math.PI / 2); fl.geometry.translate(0, 0, 0.8); fl.position.set(s * 0.17, 0.2, 0.78); B.add(fl); this.flames.push(fl);
    }
    // landing talons
    this.talons = new THREE.Group(); B.add(this.talons); this.legs = [];
    [[0, -0.85, -0.9], [-0.9, -0.85, 0.8], [0.9, -0.85, 0.8]].forEach(([x, y, z], i) => {
      const g = new THREE.Group(); g.position.set(x * 0.8, -0.1, z * 0.7); this.talons.add(g);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.6, 6), metal); leg.position.y = -0.3; g.add(leg);
      for (let c = -1; c <= 1; c++) { const claw = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.2, 5), metal); claw.position.set(c * 0.07, -0.62, 0.06); claw.rotation.x = Math.PI * 0.6; g.add(claw); }
      this.legs.push({ g, x, y, z });
    });
    this.t = 0;
  }
  get eye() { return new THREE.Vector3(0, 0.22, -0.95); }
  setPilotVisible(v) { this.head.visible = v; }

  update(dt, f, cockpit, occupied = true) {
    this.t += dt;
    this.root.position.copy(f.pos); this.root.quaternion.copy(f.quat);
    const V = f.airspeed, parked = f.onGround && f.groundSpeed < 4 && f.throttle < 0.15;
    const dive = smooth(70, 120, V), slow = 1 - smooth(18, 50, V);
    const flapAmp = (0.12 + 0.4 * slow + 0.25 * f.throttle * (1 - dive)) * (f.crashed ? 0 : 1), hz = 2.2 + 2 * slow + f.throttle;
    for (const w of this.wings) {
      const fold = parked ? 1.25 : 0;
      w.piv.rotation.z = w.side * (0.1 + Math.sin(this.t * hz * 6.283) * flapAmp * (parked ? 0 : 1) + fold + (f.onGround ? 0 : 0));
      w.sweep.rotation.y = -w.side * (dive * 0.75 + (parked ? 0.5 : 0));                // wings sweep back in a dive / when parked
      w.twist.rotation.x = -f.elev * 0.28 + w.side * f.ail * 0.35;                       // pitch together, roll differentially
    }
    for (const fl of this.flames) { fl.visible = f.throttle > 0.08 && !f.crashed; fl.scale.set(1, 1, (0.3 + f.throttle * 1.1) * (0.7 + Math.random() * 0.3)); }
    this.talons.visible = f.onGround || f.agl < 25 && V < 40;
    for (let i = 0; i < this.legs.length; i++) this.legs[i].g.position.y = -0.1 + (f.compress[i] || 0);
    this.head.rotation.y = -f.rud * 0.25; this.head.rotation.x = f.elev * 0.1;
    this.setPilotVisible(occupied && !cockpit);
  }
}
