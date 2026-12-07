// Local frames on the planet: east / up / south axes at any world point, and helpers to place flat groups on the sphere.
import * as THREE from 'three';
import * as W from './world.js';

export const CENTRE = new THREE.Vector3(...W.PLANET.centre);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Vector3(), _s = new THREE.Vector3(), _u = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);

/** Fill f = {up,east,north,south,rad} for the world point p. */
export function frameAt(p, f) {
  f.up.copy(p).sub(CENTRE); f.rad = f.up.length(); f.up.multiplyScalar(1 / f.rad);
  const F = W.frameDir(f.up.x, f.up.y, f.up.z);
  f.east.set(F.ex, F.ey, F.ez); f.north.set(F.nx, F.ny, F.nz); f.south.copy(f.north).negate(); return f;
}
export const newFrame = () => ({ up: new THREE.Vector3(0, 1, 0), east: new THREE.Vector3(1, 0, 0), north: new THREE.Vector3(0, 0, -1), south: new THREE.Vector3(0, 0, 1), rad: W.PLANET.R });
/** Orientation whose x = east, y = up, z = south at world point p. */
export function basisQuat(p, out = new THREE.Quaternion()) {
  _u.copy(p).sub(CENTRE).normalize(); const F = W.frameDir(_u.x, _u.y, _u.z);
  _e.set(F.ex, F.ey, F.ez); _s.set(-F.nx, -F.ny, -F.nz); _m.makeBasis(_e, _u, _s); return out.setFromRotationMatrix(_m);
}
/** Put a flat group on the sphere, tangent at chart point (x,z) at altitude alt, turned yaw radians about its up axis. */
export function placeAt(g, x, z, alt, yaw = 0) {
  const P = W.surfacePoint(x, z, alt); g.position.set(P[0], P[1], P[2]); basisQuat(g.position, g.quaternion);
  if (yaw) g.quaternion.multiply(_q.setFromAxisAngle(Y, yaw)); g.updateMatrixWorld(true); return g;
}
