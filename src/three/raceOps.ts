import * as T from 'three';
import { sampleCircuitAtS } from '../data/silverstoneCircuit';
import { texture } from './createCircuitScene';
import type { CircuitDefinition, DriverRaceState, RaceSnapshot } from '../types/f1';

export function raceOps(c: CircuitDefinition, safety: T.Group, crew: T.Group) {
  const root = new T.Group(),
    team = new T.Group();
  root.add(safety, team);
  safety.traverse((o) => {
    if (o instanceof T.Mesh) {
      o.material.side = T.DoubleSide;
      o.material.envMapIntensity = 2.7;
      if (o.material.name === 'Light') o.material.emissive.set(0xff1605).multiplyScalar(3);
    }
  });
  const shadow = new T.Mesh(
    new T.PlaneGeometry(3.3, 7),
    new T.MeshBasicMaterial({
      color: 0,
      transparent: true,
      depthWrite: false,
      map: texture(64, 64, (g) => {
        const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        grad.addColorStop(0, 'white');
        grad.addColorStop(0.62, '#ffffffbb');
        grad.addColorStop(1, '#ffffff00');
        g.fillStyle = grad;
        g.fillRect(0, 0, 64, 64);
      }),
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  safety.add(shadow);
  const amber = new T.MeshBasicMaterial({ color: 0xffaf00, toneMapped: false });
  const badge = texture(512, 64, (g) => {
    g.fillStyle = '#151721';
    g.fillRect(0, 0, 512, 64);
    g.fillStyle = 'white';
    g.textAlign = 'center';
    g.font = 'italic 900 54px Arial';
    g.fillText('SAFETY CAR', 256, 52);
  });
  const rear = new T.Mesh(new T.PlaneGeometry(1.05, 0.128), new T.MeshBasicMaterial({ map: badge }));
  rear.position.set(0, 0.476, 2.361);
  safety.add(rear);
  for (const s of [-1, 1]) {
    const beacon = new T.Mesh(new T.BoxGeometry(0.38, 0.058, 0.202), amber);
    beacon.position.set(s * 0.237, 1.384, 0.5);
    safety.add(beacon);
    for (const z of [-1.65, 1.93]) {
      const op = crew.clone();
      op.rotation.y = (s * Math.PI) / 2;
      op.position.set(s * 1.71, 0, z);
      team.add(op);
    }
  }
  team.traverse((o) => {
    if (o instanceof T.Mesh && o.material.name === 'Paint') {
      o.material.metalness = 0;
      o.material.roughness = 0.9;
      o.material.clearcoat = 0;
    }
  });
  const paint = new T.MeshBasicMaterial({ color: 0xffdc4a });
  const steel = new T.MeshStandardMaterial({ color: 0x323743, metalness: 0.7 });
  function block(w: number, h: number, z: number, x: number, y: number, at: number, mat: T.Material) {
    const o = new T.Mesh(new T.BoxGeometry(w, h, z), mat);
    o.position.set(x, y, at);
    team.add(o);
    return o;
  }
  const jacks: T.Mesh[] = [];
  for (const side of [-1, 1]) {
    block(0.1, 0.012, 5.9, side * 1.15, 0.003, 0, paint);
    for (const z of [-1.65, 1.93]) block(0.8, 0.012, 0.1, side * 1.46, 0.004, z, paint);
    const z = side < 0 ? -2.96 : 2.72;
    block(2.4, 0.012, 0.09, 0, 0.004, z, paint);
    const jack = block(0.36, 0.07, 0.8, 0, 0.042, z, steel);
    const handle = block(0.075, 0.076, 1.2, 0, 0.37, z + side * 0.72, paint);
    handle.rotation.x = -side * 0.52;
    jacks.push(jack, handle);
  }
  root.traverse((o) => {
    if (o instanceof T.Mesh) o.castShadow = true;
  });
  function update(snap: RaceSnapshot, focus: DriverRaceState, map: boolean, color: string) {
    const leader = snap.drivers.find((d) => !d.pitRoute);
    safety.visible = !map && snap.flag === 'SAFETY_CAR' && !!leader;
    if (safety.visible && leader) {
      // Race control supplies deployment, but the road car has no GPS feed.
      // Follow the centreline in arc length. Never extrapolate from a pit-lane coordinate.
      let s = leader.trackProgress + 16 / c.lengthMeters;
      for (let i = 0; i < 8; i++) {
        const occupied = snap.drivers.some(
          (d) =>
            !d.pitRoute &&
            Math.abs(d.trackProgress - s - Math.round(d.trackProgress - s)) * c.lengthMeters < 8,
        );
        if (!occupied) break;
        s += 9 / c.lengthMeters;
      }
      const p = sampleCircuitAtS(c, s);
      safety.position.set(p.x, 0, p.z);
      safety.rotation.y = p.headingRad + Math.PI;
      amber.color.set(Math.sin(snap.sessionTimeSec * 18) > 0 ? 0xffb200 : 0x9b4100);
    }
    const pit = focus.pit;
    team.visible = !map && !!pit;
    if (team.visible && pit) {
      team.position.fromArray(pit.box);
      team.rotation.y = pit.yaw + Math.PI;
      team.traverse((o) => {
        if (o instanceof T.Mesh && ['Paint', 'Helmet'].includes(o.material.name)) o.material.color.set(color);
      });
      const lift =
        0.095 *
        (T.MathUtils.smoothstep(pit.progress, 0, 0.13) - T.MathUtils.smoothstep(pit.progress, 0.86, 1));
      for (const [i, j] of jacks.entries()) {
        j.position.y = (i % 2 ? 0.37 : 0.042) + lift;
        const approach =
          pit.progress === 0 ? 1 : pit.progress === 1 ? 0 : 1 - T.MathUtils.smoothstep(pit.progress, 0.84, 1);
        j.position.x =
          i < 2 ? 1.68 * (1 - approach) : 1.68 * (1 - T.MathUtils.smoothstep(pit.progress, 0, 0.12));
      }
      for (const o of team.children)
        if (o instanceof T.Group) {
          o.position.x =
            Math.sign(o.position.x) *
            (2.1 -
              0.39 *
                (T.MathUtils.smoothstep(pit.progress, 0, 0.09) -
                  T.MathUtils.smoothstep(pit.progress, 0.14, 0.32) +
                  T.MathUtils.smoothstep(pit.progress, 0.66, 0.83) -
                  T.MathUtils.smoothstep(pit.progress, 0.85, 1)));
        }
    }
  }
  return { root, update };
}
