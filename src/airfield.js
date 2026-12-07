import * as THREE from 'three';
import * as W from './world.js';
import { placeAt } from './frame.js';
import { runwayTexture, concreteTexture, corrugatedTexture, signTexture } from './textures.js';

const M = {}, _l = new THREE.Vector3(), _n = new THREE.Vector3();
function mats() {
  if (M.ready) return M;
  const corr = corrugatedTexture('#c4ccd4'); corr.repeat.set(0.5, 0.5);
  const roof = corrugatedTexture('#aab4be'); roof.repeat.set(10, 3);
  M.wall = new THREE.MeshStandardMaterial({ map: corr, roughness: 0.55, metalness: 0.35, side: THREE.DoubleSide });
  M.roof = new THREE.MeshStandardMaterial({ map: roof, roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide, color: 0xdfe6ec });
  M.steel = new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.5, metalness: 0.6 });
  M.dark = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.8 });
  M.concrete = new THREE.MeshStandardMaterial({ color: 0x9c9d9e, roughness: 0.95 });
  M.floor = new THREE.MeshStandardMaterial({ color: 0x77797b, roughness: 0.9 });
  M.red = new THREE.MeshStandardMaterial({ color: 0xb22a2a, roughness: 0.6, metalness: 0.3 });
  M.yellow = new THREE.MeshStandardMaterial({ color: 0xe0b020, roughness: 0.6 });
  M.wood = new THREE.MeshStandardMaterial({ color: 0x8b6b45, roughness: 0.9 });
  M.light = new THREE.MeshBasicMaterial({ color: 0xfff6dc, toneMapped: false });
  M.glass = new THREE.MeshStandardMaterial({ color: 0x5a7a96, roughness: 0.08, metalness: 0.7, transparent: true, opacity: 0.7 });
  M.white = new THREE.MeshStandardMaterial({ color: 0xe9e9e4, roughness: 0.7 });
  M.blue = new THREE.MeshStandardMaterial({ color: 0x2c4a73, roughness: 0.6, metalness: 0.2 });
  M.ready = true; return M;
}
const box = (w, h, d, mat, x, y, z, parent, shadow = true) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; parent.add(m); return m;
};
const cyl = (r1, r2, h, mat, x, y, z, parent, seg = 12) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
};

export class Airfields {
  constructor(scene) {
    this.scene = scene;
    this.obstacles = [];
    this.updaters = [];
    this.fields = {}; this.list = [];
    for (const a of W.AIRFIELDS) this.fields[a.id] = this.buildField(a);
  }

  /** Obstacles live in their field's local frame (axis-aligned there): {lx,lz,hx,hz,maxY,minY}. */
  addObstacle(group, lx, lz, hx, hz, maxY = 50, minY) { group.userData.field.obs.push({ lx, lz, hx, hz, maxY, minY }); }

  /** Vertical cylinder at world point p (from p.y - below to p.y + above) vs the obstacles -> push-out info (world axes) or null. */
  collide(p, below, r, above) {
    for (const f of this.list) {
      if (f.centre.distanceToSquared(p) > f.reach2) continue;
      _l.copy(p).applyMatrix4(f.inv);
      for (const o of f.obs) {
        if (_l.y - below > o.maxY) continue;
        if (o.minY !== undefined && (above === undefined || _l.y + above < o.minY)) continue;   // roof: only things up at roof height hit it
        const dx = _l.x - o.lx, dz = _l.z - o.lz, qx = Math.max(-o.hx, Math.min(o.hx, dx)), qz = Math.max(-o.hz, Math.min(o.hz, dz));
        const ex = dx - qx, ez = dz - qz, d = Math.hypot(ex, ez);
        if (d >= r) continue;
        if (o.minY !== undefined) return { nx: 0, ny: 0, nz: 0, pen: 0, solid: true };
        let nx, nz, pen;
        if (d < 1e-5) { const px = o.hx - Math.abs(dx), pz = o.hz - Math.abs(dz); if (px < pz) { nx = Math.sign(dx) || 1; nz = 0; pen = px + r; } else { nx = 0; nz = Math.sign(dz) || 1; pen = pz + r; } }
        else { nx = ex / d; nz = ez / d; pen = r - d; }
        _n.set(nx, 0, nz).applyQuaternion(f.group.quaternion);
        return { nx: _n.x, ny: _n.y, nz: _n.z, pen };
      }
    }
    return null;
  }

  buildField(a) {
    const m = mats();
    const g = new THREE.Group(); placeAt(g, a.x, a.z, a.alt, -a.heading); this.scene.add(g);
    const f = { a, group: g, obs: [], centre: g.position, inv: g.matrixWorld.clone().invert(), reach2: Math.pow(a.len / 2 + 700, 2) }; g.userData.field = f;
    this.list.push(f);
    // runway
    const labelB = a.id === 'A' ? '36' : '06', labelT = a.id === 'A' ? '18' : '24';
    const rwMat = new THREE.MeshStandardMaterial({ map: runwayTexture(a.len, a.wid, labelT, labelB), roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const rw = new THREE.Mesh(new THREE.PlaneGeometry(a.wid, a.len), rwMat); rw.rotation.x = -Math.PI / 2; rw.position.y = 0.05; rw.receiveShadow = true; g.add(rw);
    // shoulders
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(a.wid + 14, a.len + 20), new THREE.MeshStandardMaterial({ color: 0x57604a, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.03; sh.receiveShadow = true; g.add(sh);
    // edge lights
    const count = Math.floor(a.len / 30) * 2 + 8;
    const lights = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 6, 4), new THREE.MeshBasicMaterial({ toneMapped: false }), count);
    const mat4 = new THREE.Matrix4(), col = new THREE.Color(); let li = 0;
    for (let z = -a.len / 2; z <= a.len / 2 + 0.1; z += 30) for (const sx of [-1, 1]) {
      mat4.setPosition(sx * (a.wid / 2 + 1.4), 0.3, z); lights.setMatrixAt(li, mat4); lights.setColorAt(li++, col.set(0xfff2cc).multiplyScalar(2));
    }
    for (let i = 0; i < 4; i++) for (const [zz, c] of [[a.len / 2 + 2, 0x55ff77], [-a.len / 2 - 2, 0xff4444]]) {
      mat4.setPosition(-a.wid / 2 + 3 + i * (a.wid - 6) / 3, 0.3, zz); lights.setMatrixAt(li, mat4); lights.setColorAt(li++, col.set(c).multiplyScalar(2));
    }
    lights.count = li; lights.frustumCulled = false; g.add(lights);
    // windsock
    const sock = new THREE.Group(); sock.position.set(a.wid / 2 + 30, 0, a.len / 2 - 120);
    cyl(0.08, 0.1, 7, m.white, 0, 3.5, 0, sock, 6);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.22, 3.2, 12, 1, true), new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.8, side: THREE.DoubleSide }));
    cone.geometry.rotateZ(Math.PI / 2); cone.geometry.translate(1.6, 0, 0);
    const pivot = new THREE.Group(); pivot.position.set(0, 6.8, 0); pivot.add(cone); sock.add(pivot); g.add(sock);
    this.updaters.push((t) => { pivot.rotation.y = -0.6 + Math.sin(t * 0.7) * 0.12; cone.rotation.z = -0.22 + Math.sin(t * 2.3) * 0.05; });

    if (a.id === 'A') this.buildAirfieldA(a, g, f, m); else this.buildAirfieldB(a, g, f, m);
    return f;
  }

  // ---------------------------------------------------------------- Airfield A: Skyhaven
  buildAirfieldA(a, g, f, m) {
    // apron slab
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(W.APRON_A.hv * 2, W.APRON_A.hu * 2), new THREE.MeshStandardMaterial({ map: (() => { const t = concreteTexture(); t.repeat.set(W.APRON_A.hv / 6, W.APRON_A.hu / 6); return t; })(), roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3 }));
    apron.rotation.x = -Math.PI / 2; apron.position.set(W.APRON_A.cx - a.x, 0.04, W.APRON_A.cz - a.z); apron.receiveShadow = true; g.add(apron);
    // taxi stripe
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 70), new THREE.MeshBasicMaterial({ color: 0xf0c020, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }));
    stripe.rotation.x = -Math.PI / 2; stripe.position.set(W.APRON_A.cx - a.x + 20, 0.05, W.APRON_A.cz - a.z); g.add(stripe);
    const stripe2 = new THREE.Mesh(new THREE.PlaneGeometry(75, 0.4), stripe.material); stripe2.rotation.x = -Math.PI / 2; stripe2.position.set(W.APRON_A.cx - a.x - 17, 0.05, W.APRON_A.cz - a.z); g.add(stripe2);
    // hangar (door faces +X, towards the runway)
    const hangar = this.buildHangar({ D: 30, Wd: 36, wallH: 9, rise: 6, doorW: 30, doorH: 8, name: 'SKYHAVEN AVIATION', sub: 'Maintenance - Fuel - Charter' });
    hangar.position.set(-108 - a.x, 0, 395 - a.z); g.add(hangar); g.updateMatrixWorld(true);
    f.hangar = hangar;
    const D = 30, Wd = 36, dw = 30;
    this.addObstacle(g, -108 - a.x, 395 - a.z, D / 2, Wd / 2, 16, 9);                               // roof
    this.addObstacle(g, -108 - D / 2 - a.x, 395 - a.z, 0.4, Wd / 2, 8);
    this.addObstacle(g, -108 - a.x, 395 - Wd / 2 - a.z, D / 2, 0.4, 8);
    this.addObstacle(g, -108 - a.x, 395 + Wd / 2 - a.z, D / 2, 0.4, 8);
    const seg = (Wd / 2 - dw / 2) / 2;
    this.addObstacle(g, -108 + D / 2 - a.x, 395 - (dw / 2 + seg) - a.z, 0.4, seg, 8);
    this.addObstacle(g, -108 + D / 2 - a.x, 395 + (dw / 2 + seg) - a.z, 0.4, seg, 8);
    // control tower
    const tw = new THREE.Group(); tw.position.set(45, 0, 330);
    box(6, 12, 6, m.concrete, 0, 6, 0, tw); box(8.5, 0.5, 8.5, m.steel, 0, 12.3, 0, tw);
    box(8, 2.4, 8, m.glass, 0, 13.7, 0, tw); box(9, 0.5, 9, m.steel, 0, 15.2, 0, tw);
    cyl(0.1, 0.1, 6, m.steel, 2, 18, 2, tw, 6);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3030, toneMapped: false })); beacon.position.set(2, 21, 2); tw.add(beacon);
    this.updaters.push((t) => { beacon.visible = Math.sin(t * 3) > 0; });
    g.add(tw); tw.position.y = 0; g.updateMatrixWorld(true);
    this.addObstacle(g, 45, 330, 3.5, 3.5, 25);
    // fuel tanks + misc apron props
    const fuel = new THREE.Group(); fuel.position.set(-80, 0, 450);
    for (let i = 0; i < 2; i++) cyl(1.6, 1.6, 7, m.white, i * 4.2, 1.6, 0, fuel, 16).rotation.z = Math.PI / 2;
    box(0.4, 1.6, 0.4, m.steel, -2, 0.8, 0, fuel);
    g.add(fuel);
    for (let i = 0; i < 5; i++) { const lp = new THREE.Group(); lp.position.set(-96 + i * 17, 0, 345); cyl(0.1, 0.14, 9, m.steel, 0, 4.5, 0, lp, 6); box(1.6, 0.18, 0.6, m.light, 0, 9, 0, lp, false); g.add(lp); }
    // parked cars & a few barrels near the hangar
    const carCols = [0x2255aa, 0xaa2222, 0x228855];
    for (let i = 0; i < 3; i++) { const car = new THREE.Group(); car.position.set(-125 + i * 3.4 - 0, 0, 372); car.rotation.y = 0.1 * i;
      box(1.8, 0.8, 4, new THREE.MeshStandardMaterial({ color: carCols[i], roughness: 0.4, metalness: 0.5 }), 0, 0.7, 0, car); box(1.6, 0.6, 2.1, m.glass, 0, 1.35, -0.1, car, false); g.add(car); }
    this.addObstacle(g, -125 + 3.4, 372, 6, 2.5, 3);
  }

  buildHangar({ D, Wd, wallH, rise, doorW, doorH, name, sub }) {
    const m = mats(), h = new THREE.Group();
    // floor
    box(D, 0.2, Wd, m.floor, 0, -0.08, 0, h, false);
    // end walls (shape with arched top); front gets the door opening
    const outline = () => { const s = new THREE.Shape(); s.moveTo(-Wd / 2, -0.1); s.lineTo(Wd / 2, -0.1); s.lineTo(Wd / 2, wallH); s.absellipse(0, wallH, Wd / 2, rise, 0, Math.PI, false); s.lineTo(-Wd / 2, -0.1); return s; };
    const back = new THREE.Mesh(new THREE.ShapeGeometry(outline(), 24), m.wall); back.geometry.rotateY(Math.PI / 2); back.position.x = -D / 2; back.castShadow = back.receiveShadow = true; h.add(back);
    const fs = outline(); const hole = new THREE.Path(); hole.moveTo(-doorW / 2, 0); hole.lineTo(-doorW / 2, doorH); hole.lineTo(doorW / 2, doorH); hole.lineTo(doorW / 2, 0); hole.lineTo(-doorW / 2, 0); fs.holes.push(hole);
    const front = new THREE.Mesh(new THREE.ShapeGeometry(fs, 24), m.wall); front.geometry.rotateY(Math.PI / 2); front.position.x = D / 2; front.castShadow = front.receiveShadow = true; h.add(front);
    // door frame
    box(0.5, doorH, 0.35, m.steel, D / 2 + 0.05, doorH / 2, -doorW / 2, h); box(0.5, doorH, 0.35, m.steel, D / 2 + 0.05, doorH / 2, doorW / 2, h); box(0.5, 0.4, doorW + 0.5, m.steel, D / 2 + 0.05, doorH + 0.1, 0, h);
    // side walls
    for (const sz of [-1, 1]) { const wall = new THREE.Mesh(new THREE.PlaneGeometry(D, wallH), m.wall); wall.position.set(0, wallH / 2, sz * Wd / 2); wall.rotation.y = sz > 0 ? Math.PI : 0; wall.castShadow = wall.receiveShadow = true; h.add(wall);
      for (let i = 0; i < 4; i++) box(0.5, 0.5, 0.2, m.glass, -D / 2 + 3.5 + i * 5.5, 4.6, sz * (Wd / 2 - 0.05), h, false); }
    // barrel roof
    const roofGeo = new THREE.CylinderGeometry(Wd / 2, Wd / 2, D, 28, 1, true, 0, Math.PI); roofGeo.rotateZ(Math.PI / 2); roofGeo.scale(1, rise / (Wd / 2), 1);
    const roof = new THREE.Mesh(roofGeo, m.roof); roof.position.y = wallH; roof.castShadow = roof.receiveShadow = true; h.add(roof);
    // roof ribs + lights
    for (let i = 0; i < 5; i++) {
      const x = -D / 2 + 1 + i * (D - 2) / 4;
      const rib = new THREE.Mesh(new THREE.TorusGeometry(Wd / 2 - 0.15, 0.13, 6, 24, Math.PI), m.steel); rib.scale.y = rise / (Wd / 2); rib.rotation.y = Math.PI / 2; rib.position.set(x, wallH, 0); h.add(rib);
      if (i % 2 === 0) { box(0.5, 0.15, 7, m.light, x, wallH + rise * 0.78, 0, h, false); }
    }
    box(0.4, 0.4, Wd - 1, m.steel, 0, wallH - 0.3, 0, h); // tie beam
    const lamp = new THREE.PointLight(0xfff0d8, 220, 40, 1.6); lamp.position.set(0, wallH + 2, 0); h.add(lamp);
    const lamp2 = new THREE.PointLight(0xfff0d8, 120, 25, 1.6); lamp2.position.set(-4, 4, 0); h.add(lamp2);
    // sign above door
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.5), new THREE.MeshBasicMaterial({ map: signTexture(name, sub), toneMapped: false }));
    sign.rotation.y = Math.PI / 2; sign.position.set(D / 2 + 0.3, wallH + 2.2, 0); h.add(sign);
    // ---- interior props
    const bx = -D / 2 + 1.2;
    box(0.7, 0.1, 6, m.wood, bx, 1.0, -8.5, h); for (const dz of [-11, -6]) box(0.6, 1.0, 0.1, m.steel, bx, 0.5, dz, h);
    box(0.5, 1.2, 1.2, m.red, bx, 0.6, -4, h); box(0.55, 0.6, 1.2, m.red, bx, 1.5, -4, h);          // tool chest
    for (let i = 0; i < 3; i++) box(0.5, 0.08, 4, m.steel, bx - 0.1, 1.2 + i * 0.9, 8.5, h);       // shelving
    for (const dz of [6.5, 10.5]) box(0.12, 3, 0.12, m.steel, bx - 0.1, 1.5, dz, h);
    for (let i = 0; i < 6; i++) box(0.4, 0.3, 0.5, i % 2 ? m.yellow : m.blue, bx - 0.1, 1.4 + (i % 3) * 0.9, 7.2 + (i % 4) * 0.9, h);
    for (let i = 0; i < 4; i++) cyl(0.3, 0.3, 0.9, i % 2 ? m.blue : m.red, -D / 2 + 1.5 + (i % 2) * 0.7, 0.45, 11 + Math.floor(i / 2) * 0.7, h, 10);
    for (let i = 0; i < 3; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.18, 8, 16), m.dark); t.rotation.x = Math.PI / 2; t.position.set(-D / 2 + 2, 0.18 + i * 0.36, -11.5); t.castShadow = true; h.add(t); }
    box(1.2, 0.9, 0.7, m.steel, 2, 0.45, 11.5, h); box(0.9, 0.05, 0.5, m.light, 2, 0.93, 11.5, h, false);
    box(2.2, 0.2, 1.2, m.wood, -2, 0.1, -11, h); box(1.6, 0.9, 1.0, m.concrete, -2, 0.65, -11, h);
    cyl(0.12, 0.12, 0.9, m.red, -D / 2 + 0.5, 0.9, 3, h, 8); // fire extinguisher
    // painted safety lines
    const line = new THREE.Mesh(new THREE.PlaneGeometry(D - 1, 0.25), new THREE.MeshBasicMaterial({ color: 0xe0b020, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    line.rotation.x = -Math.PI / 2; line.position.set(0, 0.03, -Wd / 2 + 1.2); h.add(line); const l2 = line.clone(); l2.position.z = Wd / 2 - 1.2; h.add(l2);
    // oil stain
    const oil = new THREE.Mesh(new THREE.CircleGeometry(0.9, 16), new THREE.MeshBasicMaterial({ color: 0x1b1c1e, transparent: true, opacity: 0.45, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4 }));
    oil.rotation.x = -Math.PI / 2; oil.position.set(-1.8, 0.03, 0.2); h.add(oil);
    return h;
  }

  // ---------------------------------------------------------------- Airfield B: Cape Harbor
  buildAirfieldB(a, g, f, m) {
    const ap = W.APRON_B;
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(ap.hv * 2, ap.hu * 2), new THREE.MeshStandardMaterial({ map: (() => { const t = concreteTexture(); t.repeat.set(ap.hv / 6, ap.hu / 6); return t; })(), roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3 }));
    apron.rotation.x = -Math.PI / 2; apron.position.set(ap.v, 0.04, -ap.u); apron.receiveShadow = true; g.add(apron);
    // taxi link from apron to runway
    const link = new THREE.Mesh(new THREE.PlaneGeometry(40, 20), apron.material); link.rotation.x = -Math.PI / 2; link.position.set(-a.wid / 2 - 8, 0.04, -ap.u + 40); g.add(link);
    // terminal
    const term = new THREE.Group(); term.position.set(ap.v - 38, 0, -ap.u + 8);
    box(14, 6, 38, m.white, 0, 3, 0, term); box(14.4, 0.5, 38.4, m.steel, 0, 6.2, 0, term);
    box(0.3, 2.2, 34, m.glass, 7.1, 2.6, 0, term, false);
    box(16, 0.3, 12, m.blue, 0, 5.4, 22, term); for (const dz of [-4, 4]) box(0.3, 5.4, 0.3, m.steel, 7.5, 2.7, 22 + dz * 1.4, term);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.5), new THREE.MeshBasicMaterial({ map: signTexture('CAPE HARBOR', 'AIRSTRIP - WELCOME'), toneMapped: false })); sign.rotation.y = Math.PI / 2; sign.position.set(7.3, 7.7, 0); term.add(sign);
    g.add(term); g.updateMatrixWorld(true); this.addObstacle(g, ap.v - 38, -ap.u + 8, 7.2, 19.2, 7);
    // small hangars
    for (let i = 0; i < 2; i++) {
      const hg = this.buildHangar({ D: 18, Wd: 24, wallH: 6, rise: 4, doorW: 20, doorH: 5.5, name: i ? 'HARBOR AIR' : 'COASTAL FLYING', sub: 'Hangar ' + (i + 1) });
      hg.position.set(ap.v - 30, 0, -ap.u - 40 - i * 28); hg.rotation.y = 0; g.add(hg);
    }
    g.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) { const cx = ap.v - 30, cz = -ap.u - 40 - i * 28;
      this.addObstacle(g, cx - 9, cz, 0.4, 12, 7); this.addObstacle(g, cx, cz - 12, 9, 0.4, 7); this.addObstacle(g, cx, cz + 12, 9, 0.4, 7);
      this.addObstacle(g, cx + 9, cz - 11, 0.4, 1, 7); this.addObstacle(g, cx + 9, cz + 11, 0.4, 1, 7); }
    // fuel farm
    for (let i = 0; i < 3; i++) cyl(4, 4, 8, m.white, ap.v - 60, 4, -ap.u + 70 + i * 10, g, 20);
    // small tower
    const tw = new THREE.Group(); tw.position.set(-a.wid / 2 - 40, 0, 120);
    box(4, 9, 4, m.concrete, 0, 4.5, 0, tw); box(5.5, 2, 5.5, m.glass, 0, 10, 0, tw); box(6.2, 0.4, 6.2, m.steel, 0, 11.2, 0, tw); g.add(tw); g.updateMatrixWorld(true); this.addObstacle(g, -a.wid / 2 - 40, 120, 2.5, 2.5, 12);
    // navigation beacon - visible from far away
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(6, 14, 1400, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0x66e0ff, transparent: true, opacity: 0.16, depthWrite: false, fog: false, side: THREE.DoubleSide, toneMapped: false }));
    beam.position.set(ap.v - 20, 700, -ap.u); beam.renderOrder = 9; g.add(beam);
    f.beam = beam;
  }
}
