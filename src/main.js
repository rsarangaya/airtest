import * as THREE from 'three';
import * as W from './world.js';
import { Flight } from './flight.js';
import { Terrain, Water } from './terrain.js';
import { Sky, SUN_DIR, HAZE } from './sky.js';
import { Forest, Cities } from './scenery.js';
import { Airfields } from './airfield.js';
import { Plane } from './plane.js';
import { createCharacter } from './character.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { Sound } from './audio.js';

const $ = (id) => document.getElementById(id);
const clamp = W.clamp, TAU = Math.PI * 2, WORLD_UP = new THREE.Vector3(0, 1, 0);
const params = new URLSearchParams(location.search);
const setStatus = (t, p) => { $('status').textContent = t; if (p !== undefined) $('bar').firstElementChild.style.width = Math.round(p * 100) + '%'; };

async function boot() {
  // ------------------------------------------------------------------ renderer (WebGPU, falls back to WebGL2 automatically)
  // A canvas can only ever hold one context type, so every attempt gets a fresh canvas.
  const freshCanvas = () => { const old = $('view'), c = document.createElement('canvas'); c.id = 'view'; old.replaceWith(c); return c; };
  // always ask for the discrete / high-performance GPU (WebGPU adapter and WebGL2 context)
  const mk = (forceWebGL) => new THREE.WebGPURenderer({ canvas: freshCanvas(), antialias: true, forceWebGL, powerPreference: 'high-performance' });
  const tryInit = (r, ms) => Promise.race([r.init(), new Promise((_, rej) => setTimeout(() => rej(new Error('renderer init timed out')), ms))]);
  let renderer = mk(!params.has('gpu')); // WebGL2 by default (WebGPU black-screened on some setups); add ?gpu to try WebGPU
  try { await tryInit(renderer, 8000); }
  catch (e) { console.warn('WebGPU init failed, falling back to WebGL2', e); setStatus('WebGPU unavailable, switching to WebGL2…'); renderer = mk(true); await tryInit(renderer, 15000); }
  const canvas = renderer.domElement;
  const isGPU = !!(renderer.backend && renderer.backend.isWebGPUBackend);
  $('backend').textContent = isGPU ? 'WEBGPU' : 'WEBGL2 FALLBACK';
  const pr = Math.min(window.devicePixelRatio || 1, parseFloat(params.get('pr') || '1.75'));
  renderer.setPixelRatio(pr);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.85;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = HAZE.clone().convertSRGBToLinear();
  scene.fog = new THREE.FogExp2(HAZE.clone().convertSRGBToLinear(), 0.000052);
  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.3, 70000);
  addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

  // ------------------------------------------------------------------ lighting
  scene.add(new THREE.HemisphereLight(0xbcd6ff, 0x6b6a52, 1.35));
  const sun = new THREE.DirectionalLight(0xfff0d8, 3.4);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  const setShadowSize = (s) => { const c = sun.shadow.camera; c.left = -s; c.right = s; c.top = s; c.bottom = -s; c.near = 10; c.far = 900; c.updateProjectionMatrix(); };
  setShadowSize(45);

  // ------------------------------------------------------------------ world
  setStatus('Building world…', 0.05);
  const terrain = new Terrain(scene), water = new Water(scene), sky = new Sky(scene, camera);
  const forest = new Forest(scene), cities = new Cities(scene), airfields = new Airfields(scene);
  const A = W.AIRFIELDS[0], B = W.AIRFIELDS[1];
  const physWorld = {
    height: W.height, normalAt: W.normalAt, surfaceAt: W.surfaceAt,
    collide: (x, yb, z, r, yt) => airfields.collide(x, yb, z, r) || cities.collide(x, yb, z, r, yt),
  };
  const hud = new Hud(); const input = new Input(canvas); const sound = new Sound();
  const plane = new Plane(); scene.add(plane.root);
  const flight = new Flight(physWorld);
  const player = createCharacter(); scene.add(player.group);
  const smoke = makeSmoke(scene);

  // ------------------------------------------------------------------ game state
  const S = {
    mode: 'foot', cockpit: false, assist: true, flapsSet: 0, throttle: 0, started: false, paused: true, muted: false,
    dest: B, airTime: 0, wasGround: true, landedMsg: false, crashT: 0, t: 0, stillT: 0,
    foot: { pos: new THREE.Vector3(), speed: 0, face: 0, camYaw: Math.PI / 2, camPitch: 0.25, dist: 4.4, vel: new THREE.Vector3() },
    look: { yaw: 0, pitch: 0, idle: 0 },
    cam: { pos: new THREE.Vector3(), fwd: new THREE.Vector3(0, 0, -1), up: new THREE.Vector3(0, 1, 0), init: false, fov: 62 },
    heading: 0,
  };
  const HANGAR_PLANE = new THREE.Vector3(-110.5, A.alt + 1.33, 395);

  function respawn() {
    flight.reset(HANGAR_PLANE.clone(), Math.PI / 2);
    S.flapsSet = 0; S.throttle = 0; S.mode = 'foot'; S.airTime = 0; S.wasGround = true; S.landedMsg = false; S.crashT = 0; S.dest = B;
    S.foot.pos.set(-110, A.alt, 395 + 7.8); S.foot.face = Math.PI; S.foot.camYaw = Math.PI * 0.62; S.foot.camPitch = 0.2; S.foot.speed = 0;
    hud.setMessage(''); hud.showFlight(false); smoke.clear(); setMode('foot');
  }
  function setMode(m) {
    S.mode = m; const flying = m === 'flight';
    player.group.visible = !flying; plane.setPilotVisible(flying && !S.cockpit); hud.showFlight(flying);
    camera.near = flying ? 0.3 : 0.12; camera.updateProjectionMatrix();
    if (flying) { S.look.yaw = S.look.pitch = 0; }
    $('nav').innerHTML = flying ? '' : `<b>On foot</b><span>Walk to the plane and press <kbd>F</kbd> to board</span>`;
    setShadowSize(flying ? 70 : 45);
  }
  function teleport(n) {
    const fwdB = B.fwd;
    if (n === 1) { flight.reset(new THREE.Vector3(0, A.alt + 1.33, 600), 0); S.dest = B; }
    else if (n === 2) { const u = -(B.len / 2 - 60); flight.reset(new THREE.Vector3(B.x + fwdB[0] * u, B.alt + 1.33, B.z + fwdB[1] * u), B.heading); S.dest = A; }
    else { const u = -3300; flight.reset(new THREE.Vector3(B.x + fwdB[0] * u, B.alt + 300, B.z + fwdB[1] * u), B.heading, 38); S.dest = B; flight.flaps = 0.33; S.flapsSet = 1 / 3; S.throttle = 0.3; }
    flight.throttle = S.throttle; S.crashT = 0; S.airTime = n === 3 ? 10 : 0; S.wasGround = n !== 3; S.landedMsg = false; S.cam.init = false;
    hud.setMessage(''); smoke.clear(); setMode('flight');
  }
  respawn();

  // ------------------------------------------------------------------ UI wiring
  const goBtn = $('go');
  function resume() { $('overlay').style.display = 'none'; S.started = true; S.paused = false; sound.start(); input.lock(); }
  goBtn.addEventListener('click', resume);
  document.addEventListener('pointerlockchange', () => { if (!input.locked && S.started) { S.paused = true; goBtn.textContent = 'Resume'; $('overlay').style.display = 'flex'; } });
  canvas.addEventListener('click', () => { if (S.started && !S.paused && !input.locked) input.lock(); });

  // minimap raster (async, in slices so the loading bar moves)
  setStatus('Painting map…', 0.1);
  await hud.buildMap((p) => setStatus('Painting map…', 0.1 + p * 0.3));
  setStatus('Streaming terrain…', 0.45);
  terrain.update(S.foot.pos.x, S.foot.pos.z);
  await new Promise((res) => { const iv = setInterval(() => { terrain.update(S.foot.pos.x, S.foot.pos.z); const n = terrain.levels.filter((l) => l.loaded).length; setStatus('Streaming terrain…', 0.45 + 0.5 * n / terrain.levels.length); if (terrain.ready) { clearInterval(iv); res(); } }, 60); });
  forest.update(S.foot.pos.x, S.foot.pos.y, S.foot.pos.z, 0);
  setStatus('Ready.', 1); goBtn.disabled = false; goBtn.textContent = 'Click to fly';

  // ------------------------------------------------------------------ main loop
  const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
  let last = performance.now(), fpsAcc = 0, fpsN = 0;

  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (!S.paused) update(dt);
    render(dt);
    input.endFrame();
  }

  function update(dt) {
    S.t += dt;
    if (input.hit('KeyH')) { document.exitPointerLock(); }
    if (input.hit('KeyM')) { S.muted = !S.muted; sound.setMuted(S.muted); hud.toast(S.muted ? 'Sound off' : 'Sound on', 1200); }
    if (input.hit('Backspace')) respawn();
    for (const k of [1, 2, 3]) if (input.hit('Digit' + k)) teleport(k);
    if (input.hit('KeyV')) { S.cockpit = !S.cockpit; if (S.mode === 'flight') plane.setPilotVisible(!S.cockpit); }

    // mouse look
    const sens = 0.0023;
    if (S.mode === 'foot') {
      S.foot.camYaw += input.mx * sens; S.foot.camPitch = clamp(S.foot.camPitch + input.my * sens, -0.35, 1.2);
    } else {
      if (input.mx || input.my) S.look.idle = 0; else S.look.idle += dt;
      S.look.yaw += input.mx * sens; S.look.pitch = clamp(S.look.pitch + input.my * sens, -0.9, 1.0);
      if (S.look.idle > 1.2) { const d = Math.exp(-dt * 2.2); S.look.yaw *= d; S.look.pitch *= d; }
      S.look.yaw = clamp(S.look.yaw, -3.0, 3.0);
    }

    if (S.mode === 'foot') updateFoot(dt); else updateFlight(dt);

    // smoke particles for crashes
    smoke.update(dt);
    // aircraft visuals (always, so it sits correctly while we walk around)
    plane.update(dt, flight, S.cockpit && S.mode === 'flight');
    airfields.updaters.forEach((u) => u(S.t));
    for (const f of Object.values(airfields.fields)) if (f.beam) f.beam.visible = S.dest && S.dest.id === f.a.id && _v.set(f.a.x - camera.position.x, 0, f.a.z - camera.position.z).length() > 600;
  }

  // -------------------------------------------------- on foot
  function updateFoot(dt) {
    const F = S.foot;
    const ix = input.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']), iz = input.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']);
    const run = input.down('ShiftLeft', 'ShiftRight');
    const sy = Math.sin(F.camYaw), cy = Math.cos(F.camYaw);
    const dirx = sy * iz + cy * ix, dirz = -cy * iz + sy * ix;
    const len = Math.hypot(dirx, dirz);
    const target = len > 0.01 ? (run ? 5.4 : 2.1) : 0;
    F.speed += (target - F.speed) * Math.min(1, dt * (target > F.speed ? 6 : 9));
    if (len > 0.01) {
      const tx = dirx / len, tz = dirz / len;
      F.vel.x += (tx * F.speed - F.vel.x) * Math.min(1, dt * 12); F.vel.z += (tz * F.speed - F.vel.z) * Math.min(1, dt * 12);
      let da = Math.atan2(tx, tz) - F.face; da = Math.atan2(Math.sin(da), Math.cos(da)); F.face += da * Math.min(1, dt * 10);
    } else { F.vel.x *= Math.max(0, 1 - dt * 10); F.vel.z *= Math.max(0, 1 - dt * 10); }
    F.pos.x += F.vel.x * dt; F.pos.z += F.vel.z * dt;
    // collisions: hangar/tower walls, plane fuselage
    for (let i = 0; i < 2; i++) { const h = airfields.collide(F.pos.x, F.pos.y, F.pos.z, 0.42); if (h) { F.pos.x += h.nx * h.pen; F.pos.z += h.nz * h.pen; } }
    collidePlane(F);
    F.pos.y = W.height(F.pos.x, F.pos.z);
    const sp = Math.hypot(F.vel.x, F.vel.z);
    player.group.position.copy(F.pos); player.group.rotation.y = F.face; player.update(dt, sp);

    // enter plane
    const dPlane = _v.copy(F.pos).sub(flight.pos).setY(0).length();
    const canEnter = dPlane < 6.2 && !flight.crashed;
    hud.setPrompt(canEnter ? 'Press F to board' : '');
    if (canEnter && input.hit('KeyF')) {
      S.mode = 'flight'; setMode('flight'); S.cam.init = false; hud.setPrompt('');
      hud.toast('Throttle: Shift/Ctrl · Release brakes · Roll down the runway and pull back gently at ~50 kt', 5200);
    }
    // foot camera
    const target3 = _v.set(F.pos.x, F.pos.y + 1.45, F.pos.z);
    const cp = S.foot.camPitch, fx = Math.sin(F.camYaw) * Math.cos(cp), fy = -Math.sin(cp), fz = -Math.cos(F.camYaw) * Math.cos(cp);
    let dist = F.dist; const desired = _v2.set(target3.x - fx * dist, target3.y - fy * dist, target3.z - fz * dist);
    for (let s = 1; s <= 12; s++) { // shorten arm if it goes through walls / ground
      const k = s / 12, px = target3.x + (desired.x - target3.x) * k, py = target3.y + (desired.y - target3.y) * k, pz = target3.z + (desired.z - target3.z) * k;
      const hit = airfields.collide(px, py - 0.2, pz, 0.3) || py < W.height(px, pz) + 0.25;
      if (hit) { dist = Math.max(0.6, F.dist * (k - 1 / 12)); break; }
    }
    const camX = target3.x - fx * dist, camY = Math.max(target3.y - fy * dist, W.height(target3.x - fx * dist, target3.z - fz * dist) + 0.3), camZ = target3.z - fz * dist;
    if (!S.cam.init) { S.cam.pos.set(camX, camY, camZ); S.cam.init = true; }
    const k = 1 - Math.exp(-dt * 14);
    S.cam.pos.x += (camX - S.cam.pos.x) * k; S.cam.pos.y += (camY - S.cam.pos.y) * k; S.cam.pos.z += (camZ - S.cam.pos.z) * k;
    camera.position.copy(S.cam.pos); camera.up.set(0, 1, 0); camera.lookAt(target3.x + fx * 0.0, target3.y - 0.05, target3.z);
    camera.fov += (62 - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();
    S.heading = F.camYaw;
    S.cam.fwd.set(fx, fy, fz);
  }

  function collidePlane(F) {
    _q.copy(flight.quat).invert();
    _v.set(F.pos.x - flight.pos.x, 0, F.pos.z - flight.pos.z).applyQuaternion(_q);
    const zc = clamp(_v.z, -3.4, 5.0), dx = _v.x, dz = _v.z - zc, d = Math.hypot(dx, dz), R = 0.8 + 0.4;
    if (d < R && Math.abs(F.pos.y - flight.pos.y) < 3) {
      const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0;
      _v2.set(nx * (R - d), 0, nz * (R - d)).applyQuaternion(flight.quat); F.pos.x += _v2.x; F.pos.z += _v2.z;
    }
  }

  // -------------------------------------------------- flying
  function updateFlight(dt) {
    // throttle
    if (input.down('ShiftLeft', 'ShiftRight', 'KeyR', 'PageUp')) S.throttle = Math.min(1, S.throttle + dt * 0.55);
    if (input.down('ControlLeft', 'ControlRight', 'KeyC', 'PageDown')) S.throttle = Math.max(0, S.throttle - dt * 0.55);
    if (input.hit('KeyG')) { S.flapsSet = ((Math.round(S.flapsSet * 3) + 1) % 4) / 3; hud.toast('Flaps ' + ['UP', '10°', '20°', '30°'][Math.round(S.flapsSet * 3)], 1200); }
    if (input.hit('KeyT')) { S.assist = !S.assist; hud.toast(S.assist ? 'Stability assist ON' : 'Stability assist OFF — full manual control', 1800); }
    const pitch = input.axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']);
    const roll = input.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']);
    const yaw = input.axis(['KeyQ'], ['KeyE']);
    const inp = { pitch, roll, yaw, steer: clamp(yaw + roll, -1, 1), throttle: S.throttle, brake: input.down('Space') ? 1 : 0, flaps: S.flapsSet, assist: S.assist };
    const wasGround = flight.onGround;
    flight.step(dt, inp);
    if (flight.crashed && !S.crashT) onCrash();
    if (S.crashT) { S.crashT += dt; if (S.crashT > 7) respawn(); }

    // touchdown / landing feedback
    if (!flight.onGround) S.airTime += dt;
    if (flight.onGround && !wasGround && S.airTime > 3 && !flight.crashed) {
      const v = flight.touchdown; sound.thump(v);
      hud.toast(v < 1.0 ? 'Smooth touchdown' : v < 2.2 ? 'Firm landing' : 'Hard landing!', 2200); S.airTime = 0;
    }
    if (flight.onGround && flight.groundSpeed < 2.5 && !flight.crashed && S.airTime === 0) {
      S.stillT += dt;
      const near = W.AIRFIELDS.find((a) => Math.hypot(a.x - flight.pos.x, a.z - flight.pos.z) < 700);
      if (near && S.stillT > 1.2 && !S.landedMsg && S.wasAirborne) {
        S.landedMsg = true; S.wasAirborne = false; hud.setMessage('LANDED', ''); setTimeout(() => hud.setMessage(''), 3200);
        hud.toast(`Welcome to ${near.name} — press F to get out`, 5000); S.dest = near.id === 'A' ? B : A;
      }
    } else S.stillT = 0;
    if (!flight.onGround && flight.agl > 15) { S.wasAirborne = true; S.landedMsg = false; }
    // exit
    const canExit = flight.onGround && flight.groundSpeed < 2.5 && !flight.crashed;
    hud.setPrompt(canExit ? 'Press F to get out' : '');
    if (canExit && input.hit('KeyF')) {
      _v.set(-3.4, 0, 1.0).applyQuaternion(flight.quat); S.foot.pos.set(flight.pos.x + _v.x, 0, flight.pos.z + _v.z); S.foot.pos.y = W.height(S.foot.pos.x, S.foot.pos.z);
      S.foot.face = flight.heading - Math.PI / 2; S.foot.camYaw = flight.heading + Math.PI / 2 + 0.4; S.foot.camPitch = 0.2; S.foot.vel.set(0, 0, 0); S.foot.speed = 0;
      S.cam.init = false; setMode('foot'); hud.setPrompt(''); hud.setMessage('');
      $('nav').innerHTML = `<b>${(W.AIRFIELDS.find((a) => Math.hypot(a.x - flight.pos.x, a.z - flight.pos.z) < 800) || { name: 'On foot' }).name}</b><span>Press <kbd>F</kbd> near the plane to board again</span>`;
      return;
    }
    updateFlightCamera(dt);
    S.heading = flight.heading;
  }

  function onCrash() {
    S.crashT = 0.001; sound.thump(4);
    hud.setMessage(`CRASHED<small>${flight.crashed} — respawning (or press Backspace)</small>`, 'bad');
    el_msg_html();
    smoke.burst(flight.pos);
  }
  function el_msg_html() { $('msg').innerHTML = `CRASHED<small>${flight.crashed} — respawning, or press Backspace</small>`; }

  function updateFlightCamera(dt) {
    const C = S.cam, f = flight, speed = f.airspeed;
    // camera frame follows the plane with lag (heading/pitch tightly, roll loosely)
    const pf = f.forward(_v);
    const pu = _v2.set(0, 1, 0).applyQuaternion(f.quat);
    if (!C.init) { C.fwd.copy(pf); C.up.copy(pu); C.pos.copy(f.pos); C.init = true; }
    if (S.cockpit) {
      const eye = plane.eye.clone().applyQuaternion(f.quat).add(f.pos);
      camera.position.copy(eye);
      _m.makeRotationFromQuaternion(f.quat);
      camera.quaternion.setFromRotationMatrix(_m);
      _q.setFromEuler(new THREE.Euler(-S.look.pitch, -S.look.yaw, 0, 'YXZ')); camera.quaternion.multiply(_q);
      shake(dt, f);
      camera.fov += (74 - camera.fov) * Math.min(1, dt * 4);
    } else {
      const lagF = 1 - Math.exp(-dt * 5.5), lagU = 1 - Math.exp(-dt * 2.2);
      C.fwd.lerp(pf, lagF).normalize();
      _v2.copy(pu).lerp(WORLD_UP, 0.6).normalize();
      C.up.lerp(_v2, lagU).normalize();
      const right = new THREE.Vector3().crossVectors(C.fwd, C.up).normalize(), up = new THREE.Vector3().crossVectors(right, C.fwd).normalize();
      // free-look orbit
      const yaw = S.look.yaw, pit = S.look.pitch;
      const dist = 11.5 + speed * 0.025, h = 3.2;
      const back = C.fwd.clone().multiplyScalar(-Math.cos(yaw) * Math.cos(pit)).addScaledVector(right, -Math.sin(yaw) * Math.cos(pit)).addScaledVector(up, Math.sin(pit) * 0.9);
      const desired = f.pos.clone().addScaledVector(back, dist).addScaledVector(up, h * Math.cos(pit));
      const gh = W.height(desired.x, desired.z) + 1.8; if (desired.y < gh) desired.y = gh;
      C.pos.copy(desired); // rigid follow: only the camera's orientation lags, never its distance to the plane
      camera.position.copy(C.pos); camera.up.copy(up);
      const look = f.pos.clone().addScaledVector(C.fwd, 9).addScaledVector(up, 0.8);
      camera.lookAt(look);
      shake(dt, f);
      const fovT = 60 + clamp((speed - 20) / 60, 0, 1) * 14 + (S.throttle > 0.9 && f.onGround ? 2 : 0);
      camera.fov += (fovT - camera.fov) * Math.min(1, dt * 3);
    }
    camera.updateProjectionMatrix();
  }
  function shake(dt, f) {
    const a = f.shake * 0.012 + (f.onGround ? Math.min(f.groundSpeed, 40) / 40 * 0.0025 * (f.throttle + 0.3) : 0) + (f.throttle * 0.0006);
    if (a > 0) { camera.rotation.z += (Math.random() - 0.5) * a; camera.rotation.x += (Math.random() - 0.5) * a; }
  }

  // -------------------------------------------------- render
  function render(dt) {
    const flying = S.mode === 'flight';
    const focus = flying ? flight.pos : S.foot.pos;
    const cp = camera.position;
    if (S.debugCam) { camera.position.set(...S.debugCam.pos); camera.up.set(0, 1, 0); camera.lookAt(...S.debugCam.at); if (S.debugCam.fov) { camera.fov = S.debugCam.fov; camera.updateProjectionMatrix(); } }
    // streaming
    terrain.update(cp.x, cp.z);
    const agl = flying ? flight.agl : 0;
    forest.update(cp.x, cp.y, cp.z, Math.max(0, cp.y - W.height(cp.x, cp.z)));
    water.update(cp.x, cp.z, S.t);
    sky.update(cp, S.t, camera);
    // sun + shadows follow the action
    sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(SUN_DIR, 400);
    sun.target.updateMatrixWorld();
    // HUD + audio
    hud.update(dt, { mode: S.mode, flight, pos: flying ? flight.pos : S.foot.pos, agl, heading: S.heading, dt, dest: S.dest, flapsSet: S.flapsSet, assist: S.assist });
    sound.update({ inPlane: flying, rpm: flight.rpm, throttle: flight.throttle, airspeed: flight.airspeed, onGround: flight.onGround, groundSpeed: flight.groundSpeed, stallWarn: flight.stallWarn, crashed: !!flight.crashed, dist: S.foot.pos.distanceTo(flight.pos) });
    renderer.render(scene, camera);
    // fps probe for the console
    fpsAcc += dt; fpsN++; if (fpsAcc > 2) { window.__fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
  }

  renderer.setAnimationLoop(frame);
  window.__game = { S, flight, plane, camera, scene, terrain, renderer, teleport, hud, respawn, input, resume: () => { S.started = true; S.paused = false; $('overlay').style.display = 'none'; } };
}

// ---------------------------------------------------------------------- crash smoke (a handful of sprites)
function makeSmoke(scene) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(40,40,40,0.9)'); gr.addColorStop(1, 'rgba(40,40,40,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const list = [];
  return {
    burst(p) { for (let i = 0; i < 14; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.8 })); s.position.copy(p).add(new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 1.5, (Math.random() - 0.5) * 4)); s.scale.setScalar(2 + Math.random() * 3); s.userData = { v: new THREE.Vector3((Math.random() - 0.5) * 1.2, 2 + Math.random() * 2.5, (Math.random() - 0.5) * 1.2), age: -Math.random() * 0.8 }; scene.add(s); list.push(s); } },
    update(dt) { for (let i = list.length - 1; i >= 0; i--) { const s = list[i], u = s.userData; u.age += dt; if (u.age < 0) continue; s.position.addScaledVector(u.v, dt); s.scale.addScalar(dt * 2.4); s.material.opacity = Math.max(0, 0.8 - u.age * 0.12); if (u.age > 6.5) { scene.remove(s); s.material.dispose(); list.splice(i, 1); } } },
    clear() { for (const s of list) { scene.remove(s); s.material.dispose(); } list.length = 0; },
  };
}

const fail = (e) => { console.error(e); $('overlay').style.display = 'flex'; const g = $('go'); if (g) { g.disabled = true; g.textContent = 'Failed to start'; } setStatus('Error: ' + (e && e.message ? e.message : e) + ' — try adding ?gl to the URL', 0); };
addEventListener('error', (ev) => fail(ev.error || ev.message));
addEventListener('unhandledrejection', (ev) => fail(ev.reason));
boot().catch(fail);
