import * as T from 'three';
import type { CameraMode, CircuitDefinition, DriverRaceState } from '../types/f1';
import { trackFrame } from './createCircuitScene';
export function rig(cam: T.PerspectiveCamera, c: CircuitDefinition) {
  const { minX, maxX, minZ, maxZ } = c.bounds;
  const center = new T.Vector3((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  const velocity = new T.Vector3();
  let last = '',
    yaw = 0,
    previous = 0;
  const offset = new T.Vector3(),
    target = new T.Vector3();
  const angle = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));
  return (mode: CameraMode, d: DriverRaceState, t: number, dt: number, shot?: string, phase = 0) => {
    const map = mode === 'TOP_DOWN',
      tv = mode === 'CORNER_CAM',
      on = mode === 'ONBOARD';
    const key = mode + d.driverNumber + (d.pit ? 'pit' : '');
    const movingPair = [last, key].every(
      (k) => k === 'ORBIT' + d.driverNumber || k === 'FOLLOW_CAR' + d.driverNumber,
    );
    const cut = (!movingPair && key !== last) || Math.abs(t - previous) > 0.8;
    previous = t;
    const v = new T.Vector3(...d.worldPos);
    yaw =
      cut || on || mode === 'TYRES'
        ? d.headingRad
        : yaw + angle(d.headingRad - yaw) * (1 - Math.exp(-dt * (tv ? 15 : 6)));
    const forward = new T.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const right = new T.Vector3(-forward.z, 0, forward.x);
    function local(x: number, y: number, z: number) {
      return new T.Vector3(0, y, 0).addScaledVector(forward, z).addScaledVector(right, x);
    }
    let eye = local(1.23, 1.36, -7.1),
      aim = local(0, 0.58, 1.85),
      fov = 43;
    if (mode === 'TYRES') {
      eye = local(3.54, 0.74, -2.53 + 0.76 * Math.sin(t * 1.26));
      aim = local(0.85, 0.43, -1.32);
      fov = 34;
    } else if (mode === 'ORBIT') {
      eye = local(13 + 5 * Math.sin(t * 0.26), 12 + 4 * Math.cos(t * 0.23), -20);
      aim = local(0, 0.45, 1);
      fov = 39;
    } else if (on) {
      eye = local(0, 1.195, -0.32);
      aim = local(0, 0.12, 6.2);
      fov = 76;
    } else if (tv) {
      const n = Math.ceil(c.lengthMeters / 103),
        i = Math.floor(d.trackProgress * n);
      const f = trackFrame(c, (i + 0.79) / n);
      const side = i % 2 ? 1 : -1;
      const approach = trackFrame(c, i / n).at();
      const bend = approach.distanceTo(f.at(side * 10)) > approach.distanceTo(f.at(-side * 10)) + 3;
      eye = f.at((bend ? -side : side) * 10.55, bend ? 8 : 4.2 + (i % 3) * 1.53).sub(v);
      aim = local(0, 0.56, 0);
      fov = T.MathUtils.clamp(520 / eye.length(), 7, 39);
    } else if (map) {
      v.copy(center);
      fov = 46;
      eye = new T.Vector3(0, Math.max(maxZ - minZ, (maxX - minX) / cam.aspect) * 1.52, 0.01);
      aim = new T.Vector3();
    }
    if (d.pit && !map && !on) {
      eye = local(-5.4, 2.6, 4.4);
      aim = local(0, 0.4, 0);
      fov = 49;
    }
    if (shot === 'pass') {
      eye = trackFrame(c, 0.134).at(10, 4.3).sub(v);
      aim = local(0, 0.51, 0);
      fov = T.MathUtils.clamp(630 / eye.length(), 12, 45);
    }
    if (shot === 'launch') {
      eye = local(2.7 + phase * 1.5, 0.73 + phase * 0.94, 6.7 + phase * 2);
      aim = local(0, 0.47, -0.5);
      fov = 37;
    }
    if (shot === 'rubber') {
      eye = local(3.6 + phase * 2.25, 0.71 + phase * 0.47, -2.34 + phase * 2.95);
      aim = local(0.7 - phase * 0.7, 0.47, -1.45 + phase * 1.42);
      fov = 35;
    }
    if (shot === 'heli') {
      eye = local(-13, 16 + phase * 6, -14);
      aim = local(0, 0.4, 2);
      fov = 41;
    }
    if (shot === 'safety') {
      eye = local(2.7, 1.56, -5.3 + phase * 9);
      aim = local(0, 0.63, 13);
      fov = 31 - phase * 8;
    }
    if (shot === 'service') {
      eye = local(-6.35, 3.25, 3.15 - phase * 2);
      aim = local(0, 0.4, 0);
      fov = 51;
    }
    if (shot === 'exit') {
      eye = local(-2.1, 2.12, -7.4);
      aim = local(0, 0.42, 4);
      fov = 43;
    }
    if (shot === 'wide') {
      eye = local(19 + phase * 36, 23 + phase * 58, -29 - phase * 38);
      aim = local(0, 0.3, 8 + phase * 34);
      fov = 49;
    }
    const snap = !!shot || cut || on || tv || map || !!d.pit || mode === 'TYRES';
    if (snap) {
      offset.copy(eye);
      velocity.setScalar(0);
    } else {
      // Exact critically damped spring in car-relative coordinates.
      const omega = 16,
        decay = Math.exp(-omega * dt),
        error = offset.clone().sub(eye);
      const impulse = velocity.clone().addScaledVector(error, omega);
      velocity.addScaledVector(impulse, -omega * dt).multiplyScalar(decay);
      offset
        .copy(eye)
        .addScaledVector(error, decay)
        .addScaledVector(impulse, dt * decay);
    }
    target.lerp(aim, snap ? 1 : 1 - Math.exp(-dt * 10));
    cam.position.copy(v).add(offset);
    cam.lookAt(v.add(target));
    cam.fov = fov;
    cam.near = map ? 10 : on ? 0.035 : 0.13;
    cam.updateProjectionMatrix();
    last = key;
    return offset.length();
  };
}
