// Procedural pilot: capsule/sphere primitives with a walk/run cycle and a seated pose.
import * as THREE from 'three';

export function createCharacter() {
  const root = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xd9a37e, roughness: 0.7 });
  const jacket = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.75 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x7a7458, roughness: 0.9 });
  const boots = new THREE.MeshStandardMaterial({ color: 0x1d1a18, roughness: 0.8 });
  const cap = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.8 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x182028, roughness: 0.1, metalness: 0.8 });
  const strap = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.9 });
  const add = (geo, mat, parent, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };

  const hips = new THREE.Group(); hips.position.y = 0.93; root.add(hips);
  const spine = new THREE.Group(); hips.add(spine);
  const torso = add(new THREE.CapsuleGeometry(0.17, 0.34, 4, 10), jacket, spine, 0, 0.30, 0); torso.scale.z = 0.7;
  add(new THREE.CylinderGeometry(0.19, 0.2, 0.1, 12), strap, spine, 0, 0.02, 0).scale.z = 0.72; // belt
  const neck = add(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 8), skin, spine, 0, 0.63, 0);
  const head = new THREE.Group(); head.position.set(0, 0.76, 0); spine.add(head);
  add(new THREE.SphereGeometry(0.115, 14, 12), skin, head).scale.set(0.95, 1.1, 1);
  const capM = add(new THREE.SphereGeometry(0.125, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), cap, head, 0, 0.02, -0.005); capM.scale.set(1, 0.95, 1.05);
  add(new THREE.BoxGeometry(0.2, 0.025, 0.1), cap, head, 0, 0.0, 0.11); // brim
  const goggles = add(new THREE.CylinderGeometry(0.11, 0.11, 0.055, 14, 1, false, -1.2, 2.4), glass, head, 0, 0.045, 0.01); goggles.rotation.set(0, Math.PI, 0);
  add(new THREE.TorusGeometry(0.115, 0.012, 6, 18), strap, head, 0, 0.045, 0).rotation.x = Math.PI / 2;
  const pack = add(new THREE.BoxGeometry(0.28, 0.32, 0.12), new THREE.MeshStandardMaterial({ color: 0x4a5236, roughness: 0.9 }), spine, 0, 0.34, -0.17);

  const limb = (len, r, mat) => { const g = new THREE.Group(); const m = add(new THREE.CapsuleGeometry(r, len - 2 * r, 3, 8), mat, g, 0, -len / 2, 0); return g; };
  const makeArm = (side) => {
    const sh = new THREE.Group(); sh.position.set(side * 0.235, 0.52, 0); spine.add(sh);
    sh.add(limb(0.30, 0.058, jacket));
    const el = new THREE.Group(); el.position.y = -0.29; sh.add(el); el.add(limb(0.28, 0.05, jacket));
    add(new THREE.SphereGeometry(0.05, 8, 6), skin, el, 0, -0.29, 0);
    return { sh, el };
  };
  const makeLeg = (side) => {
    const hp = new THREE.Group(); hp.position.set(side * 0.1, -0.02, 0); hips.add(hp);
    hp.add(limb(0.46, 0.078, pants));
    const kn = new THREE.Group(); kn.position.y = -0.45; hp.add(kn); kn.add(limb(0.46, 0.065, pants));
    add(new THREE.BoxGeometry(0.11, 0.09, 0.26), boots, kn, 0, -0.45, 0.05);
    return { hp, kn };
  };
  const arms = [makeArm(-1), makeArm(1)], legs = [makeLeg(-1), makeLeg(1)];

  const state = { phase: 0, speed: 0, seated: false, t: 0 };
  function update(dt, speed) {
    state.t += dt;
    const k = Math.min(1, speed / 5.5);
    state.speed += (speed - state.speed) * Math.min(1, dt * 10);
    const sp = state.speed;
    if (state.seated) return;
    state.phase += dt * (sp * 1.9 + (sp > 0.1 ? 1.5 : 0));
    const A = Math.min(1, sp / 2.2) * (0.5 + 0.55 * Math.min(1, Math.max(0, sp - 2.2) / 3.3));
    const s = Math.sin(state.phase), c = Math.cos(state.phase);
    legs[0].hp.rotation.x = -s * 0.9 * A; legs[1].hp.rotation.x = s * 0.9 * A;
    legs[0].kn.rotation.x = Math.max(0, c * 1.3) * A * (0.6 + 0.8 * k) + 0.05; legs[1].kn.rotation.x = Math.max(0, -c * 1.3) * A * (0.6 + 0.8 * k) + 0.05;
    arms[0].sh.rotation.x = s * 0.8 * A; arms[1].sh.rotation.x = -s * 0.8 * A;
    arms[0].el.rotation.x = -0.25 - Math.max(0, -s) * 0.8 * k * A - 0.1; arms[1].el.rotation.x = -0.25 - Math.max(0, s) * 0.8 * k * A - 0.1;
    arms[0].sh.rotation.z = 0.06; arms[1].sh.rotation.z = -0.06;
    hips.position.y = 0.93 - Math.abs(Math.cos(state.phase)) * 0.03 * A * (1 + k) + Math.sin(state.t * 1.6) * 0.003;
    spine.rotation.x = 0.03 + k * 0.16; spine.rotation.y = -s * 0.1 * A; head.rotation.y = s * 0.05 * A;
    hips.rotation.y = s * 0.08 * A;
    spine.scale.y = 1 + Math.sin(state.t * 1.6) * 0.004 * (1 - A);
  }
  function setSeated(v) {
    state.seated = v;
    if (v) {
      hips.position.y = 0.93; hips.rotation.set(0, 0, 0); spine.rotation.set(-0.12, 0, 0); head.rotation.set(0, 0, 0);
      legs[0].hp.rotation.x = legs[1].hp.rotation.x = -1.45; legs[0].kn.rotation.x = legs[1].kn.rotation.x = 1.35;
      arms[0].sh.rotation.set(-1.1, 0, 0.12); arms[1].sh.rotation.set(-1.1, 0, -0.12); arms[0].el.rotation.x = arms[1].el.rotation.x = -0.4;
    } else { hips.rotation.set(0, 0, 0); spine.rotation.set(0, 0, 0); }
  }
  return { group: root, update, setSeated, head, spine };
}
