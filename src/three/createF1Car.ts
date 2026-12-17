import * as T from 'three';
import { TYRE_COLORS, type DriverInfo, type DriverRaceState } from '../types/f1';
import { texture } from './createCircuitScene';

const paints: Record<string, string[]> = {
  red_bull: ['#16214b', '#ffbb00', 'ORACLE'],
  mercedes: ['#252c32', '#00f4d1', 'PETRONAS'],
  ferrari: ['#eb0611', '#ffde00', 'FERRARI'],
  mclaren: ['#ff7600', '#151519', 'McLAREN'],
  aston_martin: ['#006c5c', '#caff23', 'aramco'],
  alpine: ['#1854cc', '#ff9ecc', 'BWT'],
  williams: ['#1037af', '#40bbff', 'WILLIAMS'],
  rb: ['#183edf', '#f1f1fa', 'VISA'],
  sauber: ['#38f024', '#121823', 'KICK'],
  haas: ['#eaeaec', '#e11522', 'HAAS'],
};
export function car(asset: T.Group, d: DriverInfo) {
  const [paint, stripe, title] = paints[d.teamId] || [d.teamColor, d.accentColor, d.code];
  const group = new T.Group(),
    body = new T.Group(),
    flap = new T.Group(),
    wheel = new T.Group();
  const colors: Record<string, string> = { Paint: paint, Stripe: stripe, Helmet: d.helmetColor };
  const mats: Record<string, T.MeshStandardMaterial> = {};
  asset.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    const m = o.material.name;
    const mat = (mats[m] ??= o.material.clone());
    mat.side = T.DoubleSide;
    mat.envMapIntensity = m === 'Paint' || m === 'Helmet' ? 3.1 : m === 'Carbon' ? 0.5 : 1.1;
    if (m === 'Carbon') {
      mat.roughness = 0.57;
      mat.metalness = 0.18;
    }
    if (colors[m]) mat.color.set(colors[m]);
    const part = new T.Mesh(o.geometry, mat);
    part.castShadow = true;
    (o.name.startsWith('Wheel') ? wheel : o.name.startsWith('DRS') ? flap : body).add(part);
  });
  group.add(body);
  body.add(flap);
  flap.position.set(0, 1.015, 2.44);
  const label = (text: string, w: number, h: number, color: string) => {
    const map = texture(512, 96, (g) => {
      g.fillStyle = color;
      g.font = 'italic 900 82px Arial';
      g.textAlign = 'center';
      g.fillText(text, 256, 78, 490);
    });
    return new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
    );
  };
  const ink = ['haas', 'sauber', 'mclaren'].includes(d.teamId) ? '#15161a' : '#ffffff';
  const rear = label(title, 1.075, 0.147, ink);
  rear.rotation.x = Math.PI / 2;
  rear.position.set(0, -0.023, -0.101);
  flap.add(rear);
  const num = label(String(d.driverNumber), 0.26, 0.25, ink);
  num.position.set(0, 0.56, -1.38);
  num.rotation.x = -1.34;
  body.add(num);
  const wheels: T.Group[] = [];
  const sidewall = new T.MeshBasicMaterial({ toneMapped: false, side: T.DoubleSide });
  const print = new T.MeshBasicMaterial({
    toneMapped: false,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  });
  print.map = texture(512, 512, (g) => {
    g.font = 'italic 900 32px Arial';
    g.fillStyle = 'white';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const word of ['P ZERO', 'PIRELLI']) {
      g.translate(256, 256);
      for (let i = 0; i < word.length; i++) {
        g.save();
        g.rotate((i - (word.length - 1) / 2) * 0.112);
        g.fillText(word[i], 0, -194);
        g.restore();
      }
      g.rotate(Math.PI);
      g.translate(-256, -256);
    }
  });
  for (const s of [-1, 1]) {
    const side = label(title, 0.69, 0.13, ink);
    const identity = label(d.code + ' ' + d.driverNumber, 0.39, 0.083, ink);
    identity.position.set(0.622 * s, 0.732, 2.228);
    identity.rotation.y = (s * Math.PI) / 2;
    body.add(identity);
    side.position.set(0.899 * s, 0.451, 0.223);
    side.rotation.y = (s * Math.PI) / 2;
    body.add(side);
    for (const z of [-1.647, 1.93]) {
      const hub = wheel.clone();
      hub.position.set(0.817 * s, 0.36, z);
      hub.scale.x = s * (z > 0 ? 1.16 : 0.91);
      // Brake rotors stay on the uprights while the tyres come off.
      for (const child of [...hub.children]) {
        if (child instanceof T.Mesh && child.material === mats.Disc) {
          child.position.copy(hub.position);
          child.scale.copy(hub.scale);
          body.add(child);
        }
      }
      const band = new T.Mesh(new T.RingGeometry(0.303, 0.328, 80), sidewall);
      band.rotation.y = Math.PI / 2;
      band.position.x = 0.174;
      hub.add(band);
      const letters = new T.Mesh(new T.PlaneGeometry(0.72, 0.72), print);
      letters.position.x = 0.176;
      letters.rotation.y = Math.PI / 2;
      hub.add(letters);
      wheels.push(hub);
      group.add(hub);
    }
  }
  // Full second wheel set rests beside the box. Both sets remain visible
  // throughout service, with separate sidewall materials for each compound.
  const incoming = sidewall.clone(),
    incomingPrint = print.clone(),
    incomingBand = mats.Band.clone();
  const fresh = wheels.map((w) => {
    const clone = w.clone();
    clone.traverse((o) => {
      if (o instanceof T.Mesh) {
        if (o.material === sidewall) o.material = incoming;
        if (o.material === print) o.material = incomingPrint;
        if (o.material === mats.Band) o.material = incomingBand;
      }
    });
    group.add(clone);
    return clone;
  });
  const glow = texture(64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'white');
    grad.addColorStop(0.23, '#ffffff83');
    grad.addColorStop(1, '#ffffff00');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });
  const light = new T.Sprite(
    new T.SpriteMaterial({ map: glow, color: 0xff1001, blending: T.AdditiveBlending, depthWrite: false }),
  );
  light.position.set(0, 0.29, 2.45);
  light.scale.setScalar(0.54);
  body.add(light);
  const shade = new T.Mesh(
    new T.PlaneGeometry(3.2, 7.8),
    new T.MeshBasicMaterial({
      map: texture(128, 128, (g) => {
        const f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        f.addColorStop(0, '#fff');
        f.addColorStop(0.48, '#ffffffee');
        f.addColorStop(0.8, '#ffffff33');
        f.addColorStop(1, '#ffffff00');
        g.fillStyle = f;
        g.fillRect(0, 0, 128, 128);
      }),
      color: 0,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    }),
  );
  shade.rotation.x = -Math.PI / 2;
  shade.position.y = 0.018;
  group.add(shade);
  const pads = [...wheels, ...fresh].map((w) => {
    const pad = shade.clone();
    pad.scale.set(0.225, 0.134, 1);
    pad.position.set(w.position.x, 0.019, w.position.z);
    group.add(pad);
    return pad;
  });
  const sparks = new T.Group();
  for (let i = 0; i < 10; i++) {
    const spark = new T.Mesh(
      new T.BoxGeometry(0.009, 0.009, 0.087 + i * 0.013),
      new T.MeshBasicMaterial({ color: 0xffc364, toneMapped: false }),
    );
    sparks.add(spark);
  }
  body.add(sparks);
  let yaw = 0;
  function update(d: DriverRaceState, t: number, dt: number) {
    const { brake, speedKph, drsOpen } = d.telemetry;
    group.position.fromArray(d.worldPos);
    const turn = T.MathUtils.clamp(Math.sin(yaw - d.headingRad) * 0.48, -0.043, 0.043);
    yaw = d.headingRad;
    group.rotation.y = yaw + Math.PI;
    const bounce = Math.abs(d.lateralOffset) > 6.9 ? Math.abs(Math.sin(t * 60)) * 0.032 : 0;
    body.position.y = bounce;
    body.rotation.z = T.MathUtils.damp(body.rotation.z, turn, 12, dt);
    body.rotation.x = T.MathUtils.damp(body.rotation.x, -brake * 0.00013, 14, dt);
    const phase = d.pit?.progress ?? 0;
    const smooth = (lo: number, hi: number) => T.MathUtils.smoothstep(phase, lo, hi);
    const lift = 0.095 * (smooth(0, 0.13) - smooth(0.86, 1));
    body.position.y += lift;
    // Removed wheels roll towards the centre of the car, the replacement
    // set comes in from the opposite direction and seats on the axle.
    const removing = smooth(0.13, 0.31),
      out = smooth(0.3, 0.52);
    const align = smooth(0.47, 0.66),
      mount = smooth(0.66, 0.84);
    group.updateMatrixWorld(true);
    const stall = new T.Vector3();
    const rotation = new T.Euler(0, (d.pit?.yaw ?? 0) + Math.PI, 0);
    wheels.forEach((w, i) => {
      const s = i < 2 ? -1 : 1,
        z = i % 2 ? 1.93 : -1.647;
      const alt = fresh[i];
      const idle = !d.pit || phase === 0 || phase === 1;
      const spin = (speedKph * dt) / 1.296;
      w.rotation.x -= spin;
      w.position.set(s * (0.817 + 0.54 * removing), 0.36 + lift * (1 - removing), z + 0.9 * out);
      alt.position.set(s * (1.357 - 0.54 * mount), 0.36 + lift * mount, z - 0.88 * (1 - align));
      if (idle) {
        w.position.set(s * 0.817, 0.36, z);
        alt.visible = !!d.pit;
        if (d.pit) {
          stall.set(s * 1.357, 0.36, z + (phase === 1 ? 0.9 : -0.88)).applyEuler(rotation);
          stall.x += d.pit.box[0];
          stall.z += d.pit.box[2];
          alt.position.copy(group.worldToLocal(stall));
          const colour = TYRE_COLORS[phase === 1 ? d.pit.oldTyre : d.pit.newTyre]?.hex || '#eee';
          incoming.color.set(colour);
        }
      } else alt.visible = true;
      for (const k of [i, i + 4]) {
        const tyre = k === i ? w : alt;
        pads[k].visible = tyre.visible;
        pads[k].position.set(tyre.position.x, 0.019, tyre.position.z);
      }
    });
    flap.rotation.x = T.MathUtils.damp(flap.rotation.x, drsOpen ? -0.08 : -0.92, 16, dt);
    mats.Band.color.set(
      TYRE_COLORS[d.pit && phase > 0 && phase < 1 ? d.pit.oldTyre : d.compound]?.hex || '#eee',
    );
    if (phase !== 1) incoming.color.set(TYRE_COLORS[d.pit?.newTyre ?? d.compound]?.hex || '#eee');
    incomingPrint.color.copy(incoming.color);
    incomingBand.color.copy(incoming.color);
    sidewall.color.copy(mats.Band.color);
    print.color.copy(sidewall.color);
    mats.Disc.emissive.set(0xff2900).multiplyScalar(d.pit ? 0 : brake * 0.024);
    mats.Light.emissive.set(0xff1000).multiplyScalar(2);
    light.visible = brake > 0 || Math.sin(t * 10) > 0.2;
    sparks.visible = speedKph > 200 && (bounce > 0 || Math.sin(t * 5.9) > 0.89);
    if (sparks.visible)
      sparks.children.forEach((p, i) => {
        const a = (t * 5 + i * 0.31) % 1;
        p.position.set(
          Math.sin(i * 7) * (0.23 + a * 0.46),
          0.06 + Math.sin(a * Math.PI) * 0.12,
          1.94 + a * 3,
        );
      });
  }
  return { group, update };
}
