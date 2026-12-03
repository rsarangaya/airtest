// The Vulture flight suit (MCU-style): rigid mechanical feathered wings with a turbine on each, olive/gunmetal armour,
// goggled helmet and talon feet. Nothing flaps: the engines do the work. Same API as the aircraft models.
import * as THREE from 'three';

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const M = {};
function mats() {
  if (M.ok) return M;
  M.olive = new THREE.MeshStandardMaterial({ color: 0x5a6b3c, roughness: 0.5, metalness: 0.2 });
  M.gun = new THREE.MeshStandardMaterial({ color: 0x46505a, roughness: 0.45, metalness: 0.3 });
  M.feather = new THREE.MeshStandardMaterial({ color: 0x55683f, roughness: 0.45, metalness: 0.25 });
  M.brass = new THREE.MeshStandardMaterial({ color: 0xb08a3e, roughness: 0.4, metalness: 0.35 });
  M.leather = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.8 });
  M.glass = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, roughness: 0.05, metalness: 0.6, emissive: 0x335577, emissiveIntensity: 0.6 });
  M.ok = true; return M;
}
const add = (geo, m, x, y, z, parent) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };

/** Feathered wing, root at the origin, extending along +X (mirror with side=-1). Feathers fan out behind the leading spar. */
function buildWing(side, m) {
  const g = new THREE.Group();
  const spar = add(new THREE.BoxGeometry(5.0, 0.13, 0.22), m.gun, 2.5 * side, 0, 0, g);
  for (let i = 0; i < 9; i++) {                                         // primary feathers, longest in the middle, angled like a raptor's
    const x = 0.5 + i * 0.5, len = 2.5 - Math.abs(i - 3.2) * 0.17 - i * 0.08;
    const f = add(new THREE.BoxGeometry(0.44, 0.035, len), m.feather, x * side, -0.02 - i * 0.004, 0.11 + len / 2, g); f.rotation.y = -side * (0.1 + i * 0.015);
    add(new THREE.BoxGeometry(0.46, 0.04, 0.08), m.brass, x * side, 0, 0.1 + len * 0.78, g).rotation.y = f.rotation.y; // brass rib band
  }
  add(new THREE.BoxGeometry(1.4, 0.07, 0.8), m.olive, 0.9 * side, 0.03, 0.15, g);                            // root coverts
  const tip = add(new THREE.ConeGeometry(0.1, 0.8, 6), m.gun, 5.35 * side, 0, 0, g); tip.rotation.z = -side * Math.PI / 2; // tip spike
  // turbine nacelle on the wing
  const nac = new THREE.Group(); nac.position.set(1.55 * side, -0.02, 0.5); g.add(nac);
  add(new THREE.CylinderGeometry(0.26, 0.23, 1.1, 16), m.gun, 0, 0, 0, nac).rotation.x = Math.PI / 2;
  const ring = add(new THREE.TorusGeometry(0.26, 0.04, 8, 18), m.brass, 0, 0, -0.56, nac);
  add(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 14), m.glass, 0, 0, -0.54, nac).rotation.x = Math.PI / 2;
  return { g, nac };
}

export class Vulture {
  constructor() {
    const m = mats();
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body); const B = this.body;
    // armoured torso, prone: head at -Z, back at +Y
    add(new THREE.CapsuleGeometry(0.22, 0.34, 4, 12), m.olive, 0, 0, 0, B).rotation.x = Math.PI / 2;
    add(new THREE.BoxGeometry(0.42, 0.1, 0.45), m.gun, 0, -0.18, -0.04, B);                                    // chest plate
    add(new THREE.BoxGeometry(0.5, 0.26, 0.6), m.gun, 0, 0.24, 0.05, B);                                       // wing-mount spine block
    for (const s of [-1, 1]) {
      add(new THREE.SphereGeometry(0.14, 10, 8), m.gun, s * 0.28, 0.02, -0.28, B);                              // shoulder pauldrons
      const arm = add(new THREE.CapsuleGeometry(0.065, 0.45, 3, 8), m.olive, s * 0.3, -0.05, -0.62, B); arm.rotation.x = Math.PI / 2 - 0.15; arm.rotation.z = s * 0.12;
      const leg = add(new THREE.CapsuleGeometry(0.085, 0.5, 3, 8), m.olive, s * 0.12, 0, 0.7, B); leg.rotation.x = Math.PI / 2 + 0.05;
      add(new THREE.BoxGeometry(0.16, 0.09, 0.26), m.gun, s * 0.12, 0.0, 1.12, B);                                 // boot
      for (let c = -1; c <= 1; c++) { const claw = add(new THREE.ConeGeometry(0.025, 0.28, 5), m.brass, s * 0.12 + c * 0.055, -0.03, 1.34, B); claw.rotation.x = Math.PI / 2 + 0.25; } // talons
    }
    // helmet with round goggles
    this.head = new THREE.Group(); this.head.position.set(0, 0.03, -0.58); B.add(this.head);
    add(new THREE.SphereGeometry(0.16, 14, 12), m.leather, 0, 0, 0, this.head).scale.set(0.95, 1, 1.12);
    for (const s of [-1, 1]) { add(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 14), m.brass, s * 0.07, -0.02, -0.15, this.head).rotation.x = Math.PI / 2; add(new THREE.CylinderGeometry(0.058, 0.058, 0.07, 14), m.glass, s * 0.07, -0.02, -0.165, this.head).rotation.x = Math.PI / 2; }
    add(new THREE.BoxGeometry(0.28, 0.025, 0.04), m.brass, 0, -0.02, -0.145, this.head);                        // goggle strap bridge
    // rigid wings: attached at the spine block, spread; only a slight trim twist for control feedback
    this.wings = [-1, 1].map((side) => {
      const piv = new THREE.Group(); piv.position.set(side * 0.26, 0.26, -0.05); B.add(piv);
      const twist = new THREE.Group(); piv.add(twist); const w = buildWing(side, m); twist.add(w.g); piv.rotation.z = side * 0.07; // slight dihedral
      return { twist, side, nac: w.nac };
    });
    // engine glow: turbine exhaust (wings) + two back thrusters; additive cones scaled by throttle
    this.flames = [];
    const flame = (parent, x, y, z, r, l) => {
      const f = new THREE.Mesh(new THREE.ConeGeometry(r, l, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0x7cc4ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      f.geometry.rotateX(Math.PI / 2); f.geometry.translate(0, 0, l / 2); f.position.set(x, y, z); parent.add(f); this.flames.push(f);
      const c = new THREE.Mesh(new THREE.ConeGeometry(r * 0.5, l * 0.6, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      c.geometry.rotateX(Math.PI / 2); c.geometry.translate(0, 0, l * 0.3); c.position.set(x, y, z); parent.add(c); this.flames.push(c);
    };
    for (const w of this.wings) flame(w.nac, 0, 0, 0.56, 0.2, 1.6);
    for (const s of [-1, 1]) { add(new THREE.CylinderGeometry(0.08, 0.06, 0.34, 10), m.gun, s * 0.17, 0.26, 0.5, B).rotation.x = Math.PI / 2; flame(B, s * 0.17, 0.26, 0.68, 0.08, 1.0); }
    this.t = 0;
  }
  get eye() { return new THREE.Vector3(0, 0.18, -0.7); }
  setPilotVisible(v) { this.head.visible = v; }

  update(dt, f, cockpit) {
    this.t += dt;
    this.root.position.copy(f.pos); this.root.quaternion.copy(f.quat);
    for (const w of this.wings) w.twist.rotation.x = -f.elev * 0.1 + w.side * f.ail * 0.12;   // tiny trim only: the wings are rigid
    const th = f.crashed ? 0 : f.throttle, on = th > 0.04;
    this.flames.forEach((fl, i) => { fl.visible = on; const base = i % 2 ? 0.55 : 1; fl.scale.set(1, 1, (0.2 + th * 1.0) * base * (0.85 + Math.random() * 0.15)); });
    this.head.rotation.y = -f.rud * 0.25; this.head.rotation.x = f.elev * 0.1;
    this.setPilotVisible(!cockpit);
  }
}

/** Folded-wing flight pack and shoulder armour for the on-foot character (attach to the character's spine). */
export function createSuitPack() {
  const m = mats(), g = new THREE.Group();
  add(new THREE.BoxGeometry(0.42, 0.52, 0.2), m.gun, 0, 0.32, -0.28, g);
  for (const s of [-1, 1]) {
    const bundle = new THREE.Group(); bundle.position.set(s * 0.15, 0.5, -0.4); bundle.rotation.set(-0.35, 0, s * 0.18); g.add(bundle);
    for (let i = 0; i < 6; i++) add(new THREE.BoxGeometry(0.05, 1.05 - i * 0.07, 0.2), m.feather, s * i * 0.05, 0.42 - i * 0.03, 0, bundle).rotation.z = s * i * 0.05; // folded feathers
    add(new THREE.BoxGeometry(0.1, 1.1, 0.1), m.brass, s * -0.02, 0.4, 0.08, bundle);
    add(new THREE.CylinderGeometry(0.09, 0.07, 0.5, 10), m.gun, s * 0.22, 0.05, -0.34, g);                                   // thruster pods
    add(new THREE.SphereGeometry(0.13, 10, 8), m.gun, s * 0.27, 0.58, 0, g);                                                  // pauldrons
  }
  return g;
}
