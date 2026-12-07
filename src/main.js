import * as THREE from 'three';
import * as W from './world.js';
import { Flight, SuitFlight, SPECS } from './flight.js';
import { Terrain } from './terrain.js';
import { CENTRE, frameAt, newFrame, basisQuat } from './frame.js';
import { Sky, SUN_DIR, HAZE } from './sky.js';
import { Forest, Cities } from './scenery.js';
import { Airfields } from './airfield.js';
import { Plane, Aircraft, AIRCRAFT } from './plane.js';
import { Vulture, createSuitPack } from './vulture.js';
import { Atmosphere, WEATHER_IDS } from './atmosphere.js';
import { createCharacter } from './character.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { Sound } from './audio.js';
import { FX } from './fx.js';
import { store } from './settings.js';
import { Menu } from './menu.js';
import { Tutorial } from './tutorial.js';
import { Space } from './space.js';

const $ = (id) => document.getElementById(id);
const _cE = new THREE.Vector3(), _cR = new THREE.Vector3(), _cU = new THREE.Vector3(), _cB = new THREE.Vector3(), _cD = new THREE.Vector3(), _cL = new THREE.Vector3(), _eul = new THREE.Euler(), KT = 1.94384, ZERO = new THREE.Vector3(), clamp = W.clamp, TAU = Math.PI * 2, WORLD_UP = new THREE.Vector3(0, 1, 0);
const params = new URLSearchParams(location.search);
let menu = null;
const setStatus = (t, p) => { if (menu) menu.setLoading(t, p || 0); else { const m = $('menu'); if (m) m.innerHTML = `<h1>Romeo's Super Flyer <span>WOWZAH 35</span></h1><p class="sub">${t}</p>`; } };

async function boot() {
  const cfg = store.load().settings;
  // ------------------------------------------------------------------ renderer (WebGPU, falls back to WebGL2 automatically)
  // A canvas can only ever hold one context type, so every attempt gets a fresh canvas.
  const freshCanvas = () => { const old = $('view'), c = document.createElement('canvas'); c.id = 'view'; old.replaceWith(c); return c; };
  // always ask for the discrete / high-performance GPU (WebGPU adapter and WebGL2 context)
  const mk = (forceWebGL) => new THREE.WebGPURenderer({ canvas: freshCanvas(), antialias: true, forceWebGL, powerPreference: 'high-performance' });
  const tryInit = (r, ms) => Promise.race([r.init(), new Promise((_, rej) => setTimeout(() => rej(new Error('renderer init timed out')), ms))]);
  const wantGPU = params.has('gpu') || (cfg.renderer === 'webgpu' && !params.has('gl')); // WebGL2 by default; WebGPU is opt-in
  let renderer = mk(!wantGPU);
  try { await tryInit(renderer, 8000); }
  catch (e) { console.warn('WebGPU init failed, falling back to WebGL2', e); setStatus('WebGPU unavailable, switching to WebGL2…'); renderer = mk(true); await tryInit(renderer, 15000); }
  const canvas = renderer.domElement;
  const isGPU = !!(renderer.backend && renderer.backend.isWebGPUBackend);
  $('backend').textContent = isGPU ? 'WEBGPU' : 'WEBGL2 FALLBACK';
  const pr = Math.min(window.devicePixelRatio || 1, parseFloat(params.get('pr') || cfg.pixelRatio));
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
  const hemi = new THREE.HemisphereLight(0xbcd6ff, 0x6b6a52, 1.35); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d8, 3.4);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  const setShadowSize = (s) => { const c = sun.shadow.camera; c.left = -s; c.right = s; c.top = s; c.bottom = -s; c.near = 10; c.far = 900; c.updateProjectionMatrix(); };
  setShadowSize(45);

  // ------------------------------------------------------------------ world
  setStatus('Building world…', 0.05);
  const lowWorld = new THREE.Group(); scene.add(lowWorld);   // everything that only exists near the ground; hidden when you are high up
  const terrain = new Terrain(lowWorld), sky = new Sky(scene, camera);
  const forest = new Forest(lowWorld), cities = new Cities(lowWorld), airfields = new Airfields(lowWorld);
  const A = W.AIRFIELDS[0], B = W.AIRFIELDS[1];
  const physWorld = {
    centre: W.PLANET.centre, R: W.PLANET.R, groundR: W.groundR, groundRs: W.groundRs, groundNormal: W.groundNormal, gravityAt: W.gravityAt, frameDir: W.frameDir, G: W.G,
    collide: (p, below, r, above) => airfields.collide(p, below, r, above) || cities.collide(p, below, r, above),
  };
  const fx = new FX(scene, camera, physWorld);
  const fr = newFrame(), fr2 = newFrame();                       // local frames (east/up/south) scratch
  const snap = (p) => { const g = W.groundRs(p.x, p.y, p.z); p.sub(CENTRE).normalize().multiplyScalar(g).add(CENTRE); return p; };   // drop a point onto the ground below it
  const fieldPt = (a, lx, ly, lz) => airfields.fields[a.id].group.localToWorld(new THREE.Vector3(lx, ly, lz));       // point in an airfield's flat frame (x across, z back along the runway)
  const hud = new Hud(); const input = new Input(canvas); const sound = new Sound();
  // aircraft models are built lazily the first time a plane is chosen
  const models = {}; let plane = null;
  const makeModel = (id) => models[id] || (models[id] = (() => { const m = id === 'cessna' ? new Plane() : id === 'vulture' ? new Vulture() : new Aircraft(AIRCRAFT[id], SPECS[id]); scene.add(m.root); return m; })());
  const planeFlight = new Flight(physWorld), suitFlight = new SuitFlight(physWorld); let flight = planeFlight, pack = null;
  const suitWorn = () => cfg.plane === 'vulture';
  const space = new Space();
  const atmo = new Atmosphere({ scene, sky, sun, hemi, cities, onThunder: () => sound.thump(3) });
  atmo.setHour(cfg.hour); atmo.flow = cfg.flow; atmo.setWeather(cfg.weather);
  const lamp = new THREE.SpotLight(0xfff0d0, 0, 800, 0.3, 0.6, 1.1); scene.add(lamp, lamp.target); // landing light
  function setPlane(id) {
    if (!SPECS[id]) id = 'cessna';
    if (plane) plane.root.visible = false;
    cfg.plane = id; flight = id === 'vulture' ? suitFlight : planeFlight; if (flight === planeFlight) flight.setSpec(id);
    plane = makeModel(id); plane.root.visible = !suitWorn() || S.mode === 'flight'; if (pack) pack.visible = suitWorn();
  }
  const player = createCharacter(); scene.add(player.group);
  const tut = new Tutorial($('tut'));
  pack = createSuitPack(); player.spine.add(pack); pack.visible = suitWorn();

  // ------------------------------------------------------------------ game state
  const S = {
    mode: 'foot', cockpit: false, assist: cfg.assist | 0, flapsSet: 0, throttle: 0, started: false, paused: true, muted: false,
    dest: B, light: true, clockT: 0, airTime: 0, wasGround: true, landedMsg: false, crashT: 0, t: 0, stillT: 0, suitLand: 0, trim: 0,
    foot: { pos: new THREE.Vector3(), speed: 0, face: 0, camYaw: Math.PI / 2, camPitch: 0.25, dist: 4.4, vel: new THREE.Vector3() },
    look: { yaw: 0, pitch: 0, idle: 0 },
    cam: { pos: new THREE.Vector3(), fwd: new THREE.Vector3(0, 0, -1), up: new THREE.Vector3(0, 1, 0), init: false, fov: 62 },
    heading: 0,
  };
  const hangarPos = () => fieldPt(A, flight.spec.spawnX, flight.spec.cgh - 0.07, 395);
  const cgh = () => flight.spec.cgh - 0.07;

  function respawn() {
    flight.reset(hangarPos(), Math.PI / 2);
    S.flapsSet = 0; S.throttle = 0; S.trim = 0; S.mode = 'foot'; S.airTime = 0; S.wasGround = true; S.landedMsg = false; S.crashT = 0; S.dest = B;
    S.foot.pos.copy(fieldPt(A, -110, 0, 395 + 7.8)); snap(S.foot.pos); S.foot.face = Math.PI; S.foot.camYaw = Math.PI * 0.62; S.foot.camPitch = 0.2; S.foot.speed = 0;
    hud.setMessage(''); hud.showFlight(false); resetWorld(); setMode('foot');
    if (tut.active) tut.restart(); // crashed or reset mid-lesson: start the lesson over
  }
  function resetWorld() { fx.clear(); plane.root.visible = !suitWorn() || S.mode === 'flight'; S.boom = 0; }
  function setMode(m) {
    S.mode = m; const flying = m === 'flight';
    player.group.visible = !flying; plane.setPilotVisible(flying && !S.cockpit); hud.showFlight(flying); plane.root.visible = !suitWorn() || flying;
    camera.near = flying ? 0.3 : 0.12; camera.updateProjectionMatrix();
    if (flying) { S.look.yaw = S.look.pitch = 0; }
    $('nav').innerHTML = flying ? '' : suitWorn() ? `<b>On foot — Vulture suit</b><span>Walk outside and press <kbd>F</kbd> to fire the engines</span>` : `<b>On foot</b><span>Walk to the plane and press <kbd>F</kbd> to board</span>`;
    setShadowSize(flying ? 70 : 45);
  }
  function teleport(n) {
    const sw = suitWorn();
    if (n === 1) { flight.reset(fieldPt(A, 0, cgh(), A.len / 2 - 80), 0); S.dest = B; }
    else if (n === 4) { flight.reset(new THREE.Vector3(0, 140000, 0), 0, 0); S.dest = B; }
    else if (n === 2) { flight.reset(fieldPt(B, 0, cgh(), B.len / 2 - 60), B.heading); S.dest = A; }
    else { flight.reset(fieldPt(B, 0, 300, 3300), B.heading, 38); S.dest = B; flight.flaps = 0.33; S.flapsSet = 1 / 3; S.throttle = 0.3; }
    if (sw && n < 3) flight.ignite(flight.pos.clone(), n === 1 ? 0 : B.heading);
    flight.throttle = sw ? flight.throttle : S.throttle; S.crashT = 0; S.airTime = n === 3 ? 10 : 0; S.wasGround = n !== 3; S.landedMsg = false; S.cam.init = false;
    hud.setMessage(''); resetWorld(); setMode('flight');
  }
  setPlane(cfg.plane);
  respawn();

  // ------------------------------------------------------------------ settings, saves, menu
  const prCap = () => Math.min(window.devicePixelRatio || 1, parseFloat(params.get('pr') || cfg.pixelRatio));
  let curPR = prCap(), drAcc = 0, drN = 0, drOk = 0;
  /** dynamic resolution: step the render scale down when FPS is low, back up when there is headroom */
  function autoRes(raw) {
    if (!cfg.autoRes || !S.started || S.paused) { drAcc = drN = 0; return; }
    drAcc += raw; drN++; if (drAcc < 2) return;
    const fps = drN / drAcc, cap = prCap(); drAcc = drN = 0;
    if (fps < 40 && curPR > 0.75) { curPR = Math.max(0.75, curPR - 0.25); drOk = 0; }
    else if (fps > 56 && curPR < cap) { if (++drOk >= 3) { curPR = Math.min(cap, curPR + 0.25); drOk = 0; } } else drOk = 0;
    renderer.setPixelRatio(curPR); renderer.setSize(innerWidth, innerHeight, false);
  }
  const ctl = { pitch: 0, roll: 0, yaw: 0 }; // keyboard axes are ramped so a tap is a nudge and a hold is a full pull
  const stats = store.data.stats;
  function applySettings(key) {
    if (key === 'plane') { tut.stop(); setPlane(cfg.plane); respawn(); hud.toast(flight.spec.name + ' ready in the hangar', 2200); return; }
    if (key === 'hour') { atmo.setHour(cfg.hour); return; }
    if (key === 'flow') { atmo.flow = cfg.flow; return; }
    if (key === 'weather') { atmo.setWeather(cfg.weather); return; }
    input.setBindings(cfg.keys);
    curPR = prCap(); renderer.setPixelRatio(curPR); renderer.setSize(innerWidth, innerHeight, false);
    renderer.shadowMap.enabled = cfg.shadows; sun.castShadow = cfg.shadows;
    forest.max = Math.floor(7000 * cfg.trees); forest.mesh.count = Math.min(forest.mesh.count, forest.max); forest.cx = NaN;
    sound.setVolume(cfg.volume);
  }
  const fieldDist = (a, p) => airfields.fields[a.id].group.position.distanceTo(p);
  const nearestField = (p) => W.AIRFIELDS.reduce((b, a) => (fieldDist(a, p) < fieldDist(b, p) ? a : b));
  function getSave() {
    const near = nearestField(S.mode === 'flight' ? flight.pos : S.foot.pos);
    const label = S.mode === 'foot' ? `On foot at ${near.name}` : flight.onGround ? `Parked at ${near.name}` : `Flying — ${Math.round(flight.alt * 3.281)} ft near ${near.name}`;
    const f = flight;
    return { t: Date.now(), label, mode: S.mode, throttle: S.throttle, flaps: S.flapsSet, dest: S.dest.id, planeId: cfg.plane, hour: atmo.hour, weather: atmo.weather, plane: { pos: f.pos.toArray(), quat: f.quat.toArray(), vel: f.vel.toArray() }, foot: { p: S.foot.pos.toArray(), face: S.foot.face, yaw: S.foot.camYaw } };
  }
  function applySave(s) {
    if (!s) return;
    if (s.planeId && s.planeId !== cfg.plane) setPlane(s.planeId);
    if (s.hour !== undefined) { atmo.setHour(s.hour); cfg.hour = s.hour; atmo.setWeather(s.weather || 'clear'); cfg.weather = atmo.weather; }
    const p = s.plane; flight.restore(new THREE.Vector3(...p.pos), new THREE.Quaternion(...p.quat), new THREE.Vector3(...p.vel));
    S.throttle = s.throttle; flight.throttle = s.throttle; S.flapsSet = s.flaps; flight.flaps = s.flaps; S.dest = s.dest === 'A' ? A : B;
    if (s.foot.p) S.foot.pos.fromArray(s.foot.p); else S.foot.pos.fromArray(W.surfacePoint(s.foot.x, s.foot.z, 0)); snap(S.foot.pos); S.foot.face = s.foot.face; S.foot.camYaw = s.foot.yaw; S.foot.vel.set(0, 0, 0);
    S.airTime = flight.onGround ? 0 : 10; S.wasGround = flight.onGround; S.landedMsg = false; S.crashT = 0; S.cam.init = false;
    hud.setMessage(''); resetWorld(); setMode(s.mode);
  }
  // Browser/OS shortcuts (Ctrl+W, Ctrl+T, the Windows key...) can only be captured with the Keyboard Lock API, which needs fullscreen.
  // It is released whenever the game is paused so bookmarking, closing tabs etc. work normally.
  const LOCK_KEYS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => 'Key' + c).concat([...'0123456789'].map((c) => 'Digit' + c), ['ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'ShiftLeft', 'ShiftRight', 'Tab', 'Space', 'Backspace', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10']); // Escape stays free: it pauses
  async function captureKeys() { try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); if (navigator.keyboard && navigator.keyboard.lock) await navigator.keyboard.lock(LOCK_KEYS); } catch (e) { /* unsupported (Firefox/Safari) or refused: shortcuts are still blocked where the browser allows */ } }
  function releaseKeys() { try { if (navigator.keyboard && navigator.keyboard.unlock) navigator.keyboard.unlock(); if (document.fullscreenElement) document.exitFullscreen(); } catch (e) { /* ignore */ } }
  function startPlaying() { menu.hide(); S.started = true; S.paused = false; document.body.classList.add('playing'); input.block = true; sound.start(); if (cfg.captureKeys) captureKeys(); input.lock(); }
  const persist = () => store.save();
  menu = new Menu({
    store, input, hooks: {
      newGame: () => { tut.stop(); respawn(); startPlaying(); if (!stats.flights) hud.toast('First time? Esc → Quit to title → Tutorial walks you through a full flight', 7000); },
      tutorial: () => { // guided first flight in the Skylark, clear midday weather
        tut.stop(); cfg.plane = 'cessna'; setPlane('cessna'); cfg.weather = 'clear'; atmo.setWeather('clear'); cfg.hour = 11; atmo.setHour(11); atmo.flow = 'off'; cfg.flow = 'off'; store.save();
        respawn(); tut.start(); startPlaying();
      },
      load: (k) => { applySave(store.data.saves[k]); startPlaying(); },
      save: (k) => { if (flight.crashed) return; store.data.saves[k] = getSave(); persist(); hud.toast('Game saved', 1400); },
      resume: startPlaying,
      quit: () => { tut.stop(); input.block = false; releaseKeys(); persist(); S.started = false; S.paused = true; document.body.classList.remove('playing'); respawn(); menu.show('title'); },
      apply: (k) => applySettings(k), clockText: () => atmo.clock,
    },
  });
  addEventListener('beforeunload', persist);
  document.addEventListener('pointerlockchange', () => { if (!input.locked && S.started && !S.paused && !input.capture) { S.paused = true; input.block = false; releaseKeys(); persist(); menu.show('pause'); } });
  canvas.addEventListener('click', () => { if (S.started && !S.paused && !input.locked) input.lock(); });
  applySettings();

  // minimap raster (async, in slices so the loading bar moves)
  setStatus('Painting map…', 0.1);
  await hud.buildMap((p) => setStatus('Painting map…', 0.1 + p * 0.3));
  setStatus('Streaming terrain…', 0.45);
  const loadCam = new THREE.Vector3().copy(S.foot.pos).add(new THREE.Vector3(0, 6, 0)); let waited = 0;
  terrain.update(loadCam, 0);
  await new Promise((res) => { const iv = setInterval(() => { terrain.update(loadCam, 0); waited += 0.06; setStatus('Streaming terrain…', 0.45 + 0.5 * Math.min(1, waited / 6)); if (terrain.settled || waited > 25) { clearInterval(iv); res(); } }, 60); });
  forest.update(loadCam, 0);
  menu.ready();

  // ------------------------------------------------------------------ main loop
  const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
  let last = performance.now(), fpsAcc = 0, fpsN = 0;

  function frame(now) {
    const raw = (now - last) / 1000, dt = Math.min(0.1, raw); last = now; autoRes(raw);
    if (!S.paused) update(dt);
    render(dt);
    input.endFrame();
  }

  function update(dt) {
    S.t += dt;
    if (tut.active) {
      if (input.hit('KeyY')) tut.next(); if (input.hit('KeyU')) tut.stop();
      const f = flight, hdg = ((f.heading * 57.2958) % 360 + 360) % 360;
      tut.update(dt, { mode: S.mode, f, S, kt: f.airspeed * KT, agl: f.agl, hdg, nearPlane: S.foot.pos.distanceTo(f.pos) < 6.4, onRunway: Math.abs(f.pos.y - A.alt) < 30 && Math.abs(f.pos.x) < 16 && Math.abs(f.pos.z) < A.len / 2, aligned: Math.min(hdg, 360 - hdg) < 20 });
    }
    if (input.hit('KeyH')) { document.exitPointerLock(); }
    stats.minutes += dt / 60;
    if (input.hitA('mute')) { S.muted = !S.muted; sound.setMuted(S.muted); hud.toast(S.muted ? 'Sound off' : 'Sound on', 1200); }
    if (input.hitA('respawn')) respawn();
    for (const k of [1, 2, 3, 4]) if (input.hit('Digit' + k)) teleport(k);
    if (input.hitA('light')) { S.light = !S.light; hud.toast(S.light ? 'Landing light on' : 'Landing light off', 1200); }
    if (input.hitA('timeSkip')) { atmo.setHour(atmo.hour + 3); cfg.hour = atmo.hour; hud.toast('Time ' + atmo.clock, 1400); }
    if (input.hitA('weather')) { const i = (WEATHER_IDS.indexOf(atmo.weather) + 1) % WEATHER_IDS.length; atmo.setWeather(WEATHER_IDS[i]); cfg.weather = WEATHER_IDS[i]; hud.toast('Weather: ' + WEATHER_IDS[i], 1600); }
    if (input.hitA('view')) { if (suitWorn()) hud.toast('No cockpit — you are the suit', 1400); else { S.cockpit = !S.cockpit; if (S.mode === 'flight') plane.setPilotVisible(!S.cockpit); } }

    // mouse look
    const sens = 0.0023 * cfg.sens, inv = cfg.invertY ? -1 : 1;
    if (S.mode === 'foot') {
      S.foot.camYaw += input.mx * sens; S.foot.camPitch = clamp(S.foot.camPitch + input.my * sens * inv, -0.35, 1.2);
    } else {
      if (input.mx || input.my) S.look.idle = 0; else S.look.idle += dt;
      S.look.yaw += input.mx * sens; S.look.pitch = clamp(S.look.pitch + input.my * sens * inv, -0.9, 1.0);
      if (S.look.idle > 1.2) { const d = Math.exp(-dt * 2.2); S.look.yaw *= d; S.look.pitch *= d; }
      S.look.yaw = clamp(S.look.yaw, -3.0, 3.0);
    }

    if (S.mode === 'foot') updateFoot(dt); else updateFlight(dt);

    // smoke particles for crashes
    fx.update(dt); S.boom = Math.max(0, (S.boom || 0) - dt * 0.6);
    // aircraft visuals (always, so it sits correctly while we walk around)
    plane.update(dt, flight, S.cockpit && S.mode === 'flight', S.mode === 'flight');
    airfields.updaters.forEach((u) => u(S.t));
    for (const f of Object.values(airfields.fields)) if (f.beam) f.beam.visible = S.dest && S.dest.id === f.a.id && f.group.position.distanceTo(camera.position) > 600;
  }

  // -------------------------------------------------- on foot
  function updateFoot(dt) {
    const F = S.foot; frameAt(F.pos, fr);
    const ix = input.axisA('left', 'right'), iz = input.axisA('back', 'forward');
    const run = input.on('run');
    const sy = Math.sin(F.camYaw), cy = Math.cos(F.camYaw);
    const dirx = sy * iz + cy * ix, dirz = -cy * iz + sy * ix;           // local east / south
    const len = Math.hypot(dirx, dirz);
    const target = len > 0.01 ? (run ? 5.4 : 2.1) : 0;
    F.speed += (target - F.speed) * Math.min(1, dt * (target > F.speed ? 6 : 9));
    if (len > 0.01) {
      const tx = dirx / len, tz = dirz / len;
      F.vel.x += (tx * F.speed - F.vel.x) * Math.min(1, dt * 12); F.vel.z += (tz * F.speed - F.vel.z) * Math.min(1, dt * 12);
      let da = Math.atan2(tx, tz) - F.face; da = Math.atan2(Math.sin(da), Math.cos(da)); F.face += da * Math.min(1, dt * 10);
    } else { F.vel.x *= Math.max(0, 1 - dt * 10); F.vel.z *= Math.max(0, 1 - dt * 10); }
    F.pos.addScaledVector(fr.east, F.vel.x * dt).addScaledVector(fr.south, F.vel.z * dt);
    // collisions: hangar/tower walls, plane fuselage
    for (let i = 0; i < 2; i++) { const h = airfields.collide(F.pos, 0, 0.42); if (h) F.pos.x += h.nx * h.pen, F.pos.y += h.ny * h.pen, F.pos.z += h.nz * h.pen; }
    if (!suitWorn()) collidePlane(F);
    snap(F.pos); frameAt(F.pos, fr);
    const sp = Math.hypot(F.vel.x, F.vel.z);
    player.group.position.copy(F.pos); basisQuat(F.pos, player.group.quaternion).multiply(_q.setFromAxisAngle(WORLD_UP, F.face)); player.update(dt, sp);

    // enter plane
    const suit = suitWorn();
    const inHangar = Math.abs(F.pos.y - A.alt) < 40 && F.pos.x > -124 && F.pos.x < -92 && Math.abs(F.pos.z - 395) < 19; // no lift-off under a roof
    const dPlane = _v.copy(F.pos).sub(flight.pos).addScaledVector(fr.up, -_v.dot(fr.up)).length();
    const canEnter = suit ? !inHangar : dPlane < Math.max(6.2, flight.spec.radius + 2) && !flight.crashed;
    hud.setPrompt(suit ? (inHangar ? 'Walk outside to fire the engines' : 'Press F to fire the engines') : canEnter ? 'Press F to board' : '');
    if (canEnter && input.hitA('interact')) {
      if (suit) { flight.ignite(_v.copy(F.pos).addScaledVector(fr.up, flight.spec.cgh), Math.PI - F.face); S.throttle = flight.throttle; S.suitLand = 0; }
      S.mode = 'flight'; setMode('flight'); S.cam.init = false; hud.setPrompt('');
      if (!tut.active) hud.toast(suit ? 'W lean forward to fly · S lean back to hover · Shift power+climb / Ctrl cut power+dive · Space boost · A/D turn · F near the ground to land' : 'Throttle: Shift/Ctrl · Release brakes · Roll down the runway and pull back gently at ~50 kt', 5200);
    }
    // foot camera: an arm behind the head, shortened if it goes through walls / the ground
    const cp = S.foot.camPitch, a = Math.sin(F.camYaw) * Math.cos(cp), b = -Math.sin(cp), c = -Math.cos(F.camYaw) * Math.cos(cp);
    const look = _cL.set(0, 0, 0).addScaledVector(fr.east, a).addScaledVector(fr.up, b).addScaledVector(fr.south, c);
    const head = _cE.copy(F.pos).addScaledVector(fr.up, 1.45);
    let dist = F.dist; const desired = _v2.copy(head).addScaledVector(look, -dist);
    for (let s = 1; s <= 12; s++) {
      const k = s / 12, px = _cD.copy(head).lerp(desired, k);
      const hit = airfields.collide(px, 0.2, 0.3) || px.distanceTo(CENTRE) < W.groundRs(px.x, px.y, px.z) + 0.25;
      if (hit) { dist = Math.max(0.6, F.dist * (k - 1 / 12)); break; }
    }
    const camP = _cD.copy(head).addScaledVector(look, -dist), gr = W.groundRs(camP.x, camP.y, camP.z) + 0.3;
    if (camP.distanceTo(CENTRE) < gr) camP.sub(CENTRE).normalize().multiplyScalar(gr).add(CENTRE);
    if (!S.cam.init) { S.cam.pos.copy(camP); S.cam.init = true; }
    const kk = 1 - Math.exp(-dt * 14);
    S.cam.pos.lerp(camP, kk);
    camera.position.copy(S.cam.pos); camera.up.copy(fr.up); camera.lookAt(head.addScaledVector(fr.up, -0.05));
    camera.fov += (62 - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();
    S.heading = F.camYaw;
    S.cam.fwd.copy(look);
  }

  function collidePlane(F) {
    frameAt(flight.pos, fr2);
    _v.copy(F.pos).sub(flight.pos); _v.addScaledVector(fr2.up, -_v.dot(fr2.up)); const dy = F.pos.distanceTo(flight.pos);
    _q.copy(flight.quat).invert(); _v.applyQuaternion(_q);
    const bd = flight.spec.body, zc = clamp(_v.z, bd[0], bd[1]), dx = _v.x, dz = _v.z - zc, d = Math.hypot(dx, dz), R = bd[2] + 0.4;
    if (d < R && dy < 6) {
      const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0;
      _v2.set(nx * (R - d), 0, nz * (R - d)).applyQuaternion(flight.quat); _v2.addScaledVector(fr2.up, -_v2.dot(fr2.up)); F.pos.add(_v2);
    }
  }

  // -------------------------------------------------- flying
  function updateFlight(dt) {
    // throttle
    const suit = suitWorn(), climb = (input.on('throttleUp') ? 1 : 0) - (input.on('throttleDown') ? 1 : 0);
    if (!suit) { if (climb > 0) S.throttle = Math.min(1, S.throttle + dt * 0.55); if (climb < 0) S.throttle = Math.max(0, S.throttle - dt * 0.55); }
    if (!suit) S.trim = clamp(S.trim + ((input.on('trimUp') ? 1 : 0) - (input.on('trimDown') ? 1 : 0)) * 0.22 * dt, -0.5, 0.5);
    if (input.hitA('flaps') && !suit) { S.flapsSet = ((Math.round(S.flapsSet * 3) + 1) % 4) / 3; hud.toast('Flaps ' + ['UP', '10°', '20°', '30°'][Math.round(S.flapsSet * 3)], 1200); }
    if (input.hitA('assist') && !suit) { S.assist = (S.assist + 1) % 3; hud.toast(['Assist OFF — full manual control', 'Assist: wings level', 'Assist: full (level + pitch hold)'][S.assist], 1800); }
    const ramp = (cur, tgt, up, down) => { const r = tgt !== 0 && (cur === 0 || (Math.sign(tgt) === Math.sign(cur) && Math.abs(tgt) > Math.abs(cur))) ? up : down; return cur + clamp(tgt - cur, -r * dt, r * dt); };
    const inv = cfg.invertY ? -1 : 1;
    const hold = cfg.stickMode === 'hold' && !suit && !flight.onGround;   // MSFS-style: elevator/aileron stay where you leave them
    const stick = (cur, tgt, build, ret, keep) => (tgt !== 0 ? cur + clamp(tgt - cur, -build * dt, build * dt) : keep ? cur : cur + clamp(-cur, -ret * dt, ret * dt));
    if (input.hitA('center')) { ctl.pitch = ctl.roll = ctl.yaw = 0; hud.toast('Controls centred', 900); }
    const rp = suit ? [7, 9] : [1.7, 4], rr = suit ? [7, 9] : [2.4, 4.5], ry = suit ? [7, 9] : [3, 5];
    if (suit) { ctl.pitch = ramp(ctl.pitch, input.axisA('forward', 'back') * inv, rp[0], rp[1]); ctl.roll = ramp(ctl.roll, input.axisA('left', 'right'), rr[0], rr[1]); ctl.yaw = ramp(ctl.yaw, input.axisA('rudderL', 'rudderR'), ry[0], ry[1]); }
    else { const g = flight.onGround; const bd = hold ? 1.1 : 3.2, rt = hold ? 4.5 : 8; ctl.pitch = stick(ctl.pitch, input.axisA('forward', 'back') * inv, g ? 2.4 : bd, g ? 4.5 : rt, hold); ctl.roll = stick(ctl.roll, input.axisA('left', 'right'), g ? 2.4 : bd, g ? 4.5 : rt, hold); ctl.yaw = stick(ctl.yaw, input.axisA('rudderL', 'rudderR'), g ? 3 : 3.2, g ? 4.5 : 8, false); }
    const pitch = ctl.pitch, roll = ctl.roll, yaw = ctl.yaw;
    const inp = { trim: suit ? 0 : S.trim, climb, pitch, roll, yaw, steer: clamp(yaw + roll, -1, 1), throttle: S.throttle, brake: input.on('brake') ? 1 : 0, flaps: S.flapsSet, assist: S.assist, autoRudder: cfg.autoRudder };
    const wasGround = flight.onGround;
    flight.step(dt, inp);
    if (suit) {
      S.throttle = flight.throttle;
      const low = flight.onGround || flight.agl < 2.5;
      if (low && flight.hy > 0.8 && flight.groundSpeed < 4 && !flight.crashed && (climb <= 0) && (input.hitA('interact') || (flight.onGround && (S.suitLand += dt) > 0.6))) { landOnFoot(); return; }
      if (!(flight.onGround && climb <= 0)) S.suitLand = 0;
    }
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
      const near = W.AIRFIELDS.find((a) => fieldDist(a, flight.pos) < 700);
      if (near && S.stillT > 1.2 && !S.landedMsg && S.wasAirborne) {
        S.landedMsg = true; S.wasAirborne = false; stats.landings++; store.data.saves.auto = getSave(); persist(); hud.setMessage('LANDED', ''); setTimeout(() => hud.setMessage(''), 3200);
        hud.toast(`Welcome to ${near.name} — press F to get out`, 5000); S.dest = near.id === 'A' ? B : A;
      }
    } else S.stillT = 0;
    if (!flight.onGround && flight.agl > 15) { if (!S.wasAirborne) stats.flights++; S.wasAirborne = true; S.landedMsg = false; }
    // exit
    const canExit = !suit && flight.onGround && flight.groundSpeed < 2.5 && !flight.crashed;
    hud.setPrompt(canExit ? 'Press F to get out' : '');
    if (canExit && input.hitA('interact')) {
      _v.set(flight.spec.exit[0], 0, flight.spec.exit[1]).applyQuaternion(flight.quat); S.foot.pos.copy(flight.pos).add(_v); snap(S.foot.pos);
      S.foot.face = flight.heading - Math.PI / 2; S.foot.camYaw = flight.heading + Math.PI / 2 + 0.4; S.foot.camPitch = 0.2; S.foot.vel.set(0, 0, 0); S.foot.speed = 0;
      S.cam.init = false; setMode('foot'); hud.setPrompt(''); hud.setMessage('');
      $('nav').innerHTML = `<b>${(W.AIRFIELDS.find((a) => fieldDist(a, flight.pos) < 800) || { name: 'On foot' }).name}</b><span>Press <kbd>F</kbd> near the plane to board again</span>`;
      return;
    }
    updateFlightCamera(dt);
    S.heading = flight.heading;
  }

  /** Suit pilot touches down upright: switch back to walking right where he stands. */
  function landOnFoot() {
    const F = S.foot; F.pos.copy(flight.pos); snap(F.pos);
    F.face = Math.PI - flight.heading; F.camYaw = flight.heading; F.camPitch = 0.2; F.vel.set(0, 0, 0); F.speed = 0;
    S.cam.init = false; stats.landings++; setMode('foot'); hud.setPrompt(''); hud.setMessage('');
  }
  function onCrash() {
    S.crashT = 0.001; stats.crashes++; sound.thump(4);
    hud.setMessage(`CRASHED<small>${flight.crashed} — respawning (or press Backspace)</small>`, 'bad');
    el_msg_html();
    plane.root.visible = false;
    fx.explode(flight.pos, 0.9 + 0.8 * Math.cbrt(flight.spec.mass / 1100));
    S.boom = 1; sound.thump(9);
  }
  function el_msg_html() { $('msg').innerHTML = `CRASHED<small>${flight.crashed} — respawning, or press Backspace</small>`; }

  function updateFlightCamera(dt) {
    const C = S.cam, f = flight, speed = f.airspeed;
    // camera frame follows the plane with lag (heading/pitch tightly, roll loosely)
    const pf = f.forward(_v);
    const pu = f.camUp(_v2);
    if (!C.init) { C.fwd.copy(pf); C.up.copy(pu); C.pos.copy(f.pos); C.init = true; }
    const WUP = f.up;
    if (S.cockpit) {
      const eye = _cE.copy(plane.eye).applyQuaternion(f.quat).add(f.pos);
      camera.position.copy(eye);
      _m.makeRotationFromQuaternion(f.quat);
      camera.quaternion.setFromRotationMatrix(_m);
      _q.setFromEuler(_eul.set(-S.look.pitch, -S.look.yaw, 0, 'YXZ')); camera.quaternion.multiply(_q);
      shake(dt, f);
      camera.fov += (74 - camera.fov) * Math.min(1, dt * 4);
    } else {
      const lagF = 1 - Math.exp(-dt * 14), lagU = 1 - Math.exp(-dt * 6);
      C.fwd.lerp(pf, lagF).normalize();
      _v2.copy(pu).lerp(WUP, 0.6).normalize();
      C.up.lerp(_v2, lagU).normalize();
      const right = _cR.crossVectors(C.fwd, C.up).normalize(), up = _cU.crossVectors(right, C.fwd).normalize();
      // free-look orbit
      const yaw = S.look.yaw, pit = S.look.pitch;
      const pull = f.crashed ? Math.min(170, S.crashT * 40) : 0; // after a crash the camera pulls back to show the aftermath
      const dist = flight.spec.camDist + speed * 0.025 + pull, h = flight.spec.camH + pull * 0.3;
      const back = _cB.copy(C.fwd).multiplyScalar(-Math.cos(yaw) * Math.cos(pit)).addScaledVector(right, -Math.sin(yaw) * Math.cos(pit)).addScaledVector(up, Math.sin(pit) * 0.9);
      const desired = _cD.copy(f.pos).addScaledVector(back, dist).addScaledVector(up, h * Math.cos(pit));
      const gh = W.groundRs(desired.x, desired.y, desired.z) + 1.8; if (desired.distanceTo(CENTRE) < gh) desired.sub(CENTRE).normalize().multiplyScalar(gh).add(CENTRE);
      C.pos.copy(desired); // rigid follow: only the camera's orientation lags, never its distance to the plane
      camera.position.copy(C.pos); camera.up.copy(up);
      const look = _cL.copy(f.pos).addScaledVector(up, flight.spec.camH * 0.12); // aim at the aircraft itself: it stays centred
      camera.lookAt(look);
      shake(dt, f);
      const fovT = 60 + clamp((speed - 20) / 60, 0, 1) * 14 + (S.throttle > 0.9 && f.onGround ? 2 : 0);
      camera.fov += (fovT - camera.fov) * Math.min(1, dt * 3);
    }
    camera.updateProjectionMatrix();
  }
  function shake(dt, f) {
    const a = (S.boom || 0) * 0.03 + f.shake * 0.01 + (f.onGround ? Math.min(f.groundSpeed, 40) / 40 * 0.002 * (f.throttle + 0.3) : 0), t = S.t;
    if (a > 0) { camera.rotation.z += Math.sin(t * 37) * Math.sin(t * 23) * a; camera.rotation.x += Math.sin(t * 29 + 1) * a * 0.7; } // smooth noise, not per-frame random
  }

  // -------------------------------------------------- render
  function render(dt) {
    const flying = S.mode === 'flight';
    if (!S.started) { const t = performance.now() * 0.00018; camera.position.copy(fieldPt(A, -104 + Math.cos(t) * 17, 4.5, 395 + Math.sin(t) * 17)); camera.up.set(0, 1, 0); camera.lookAt(fieldPt(A, -108, 1.6, 395)); camera.fov = 52; camera.updateProjectionMatrix(); }
    const focus = flying ? flight.pos : S.foot.pos;
    const cp = camera.position;
    if (S.debugCam) { camera.position.set(...S.debugCam.pos); camera.up.set(0, 1, 0); camera.lookAt(...S.debugCam.at); if (S.debugCam.fov) { camera.fov = S.debugCam.fov; camera.updateProjectionMatrix(); } }
    // altitude: the sky fades to space, the ground layer is swapped for the planet
    frameAt(cp, fr);
    const alt = Math.max(0, fr.rad - W.PLANET.R), spaceK = W.smooth(15000, 60000, alt), near = alt < 55000;
    lowWorld.visible = near; sky.dome.material.opacity = 1 - spaceK; atmo.spaceK = spaceK;
    sky.stars.visible = alt < 20000; sky.clouds.mesh.visible = alt < 40000;
    // streaming
    if (near) terrain.update(cp, S.t);
    const agl = flying ? flight.agl : 0;
    if (near) forest.update(cp, Math.max(0, fr.rad - W.groundRs(cp.x, cp.y, cp.z)));
    sky.update(cp, S.t, camera, fr.up);
    atmo.update(S.paused ? 0 : dt, cp, flying ? flight.vel : ZERO);
    flight.wind.copy(atmo.wind); flight.turb = atmo.turb;
    scene.fog.density *= 1 + 5 * W.smooth(20000, 50000, alt);   // haze swallows the far edge of the ground before it is hidden
    if (alt > 25000) sky.moon.visible = false;                  // the real 3D moon takes over
    space.active = alt > 12000; if (space.active) space.update(camera, atmo.sunDir, atmo.moonDir, spaceK, S.t);
    const lampOn = flying && S.light && atmo.night > 0.05 && !flight.crashed;
    lamp.intensity = lampOn ? 14000 * atmo.night : 0;
    if (lampOn) { lamp.position.copy(plane.root.localToWorld(_v.set(0, -0.3, -2.5))); lamp.target.position.copy(plane.root.localToWorld(_v2.set(0, -6, -70))); }
    if (S.t - S.clockT > 1) { S.clockT = S.t; cfg.hour = atmo.hour; $('help').textContent = `${atmo.clock} · ${atmo.weather} · H / Esc — menu`; }
    // sun + shadows follow the action
    sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(atmo.sun.userData.dir || SUN_DIR, 400);
    sun.target.updateMatrixWorld();
    // HUD + audio
    const cc = W.chartOf((focus.x - CENTRE.x) / (fr2.rad = focus.distanceTo(CENTRE)), (focus.y - CENTRE.y) / fr2.rad, (focus.z - CENTRE.z) / fr2.rad);
    hud.update(dt, { mode: S.mode, flight, pos: cc, agl, heading: S.heading, dt, dest: S.dest, flapsSet: S.flapsSet, assist: S.assist, trim: S.trim, stick: ctl });
    sound.update({ kind: flight.spec.engine, rain: atmo.cur.rain, inPlane: flying, rpm: flight.rpm, throttle: flight.throttle, airspeed: flight.airspeed, onGround: flight.onGround, groundSpeed: flight.groundSpeed, stallWarn: flight.stallWarn, crashed: !!flight.crashed, dist: S.foot.pos.distanceTo(flight.pos) });
    space.render(renderer, scene, camera, atmo.bg);
    // fps probe for the console
    fpsAcc += dt; fpsN++; if (fpsAcc > 2) { window.__fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
  }

  renderer.setAnimationLoop(frame);
  window.__game = { cfg, atmo, applySettings, S, get flight() { return flight; }, get plane() { return plane; }, camera, scene, terrain, renderer, teleport, hud, respawn, input, resume: () => { S.started = true; S.paused = false; $('overlay').style.display = 'none'; document.body.classList.add('playing'); } };
}

const fail = (e) => { console.error(e); $('overlay').style.display = 'flex'; setStatus('Error: ' + (e && e.message ? e.message : e) + ' — try adding ?gl to the URL', 0); };
addEventListener('error', (ev) => fail(ev.error || ev.message));
addEventListener('unhandledrejection', (ev) => fail(ev.reason));
boot().catch(fail);
