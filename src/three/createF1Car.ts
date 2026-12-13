import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TYRE_COLORS, type DriverInfo, type DriverRaceState, type TyreCompound } from '../types/f1';
import { getTeamMaterialSet, releaseTeamMaterials } from './carMaterials';

export interface F1CarInstance {
  driverNumber: number;
  group: THREE.Group;
  update(state: DriverRaceState, dt: number, isSelected: boolean, isHovered: boolean): void;
  setCompound(compound: TyreCompound): void;
  setDrsOpen(open: boolean): void;
  dispose(): void;
}

type Point = [number, number, number];
// Longitudinal section: z, half-width, lower and upper surface heights.
type Section = [number, number, number, number];

function shell(sections: Section[], exponent = 0.7) {
  const vertices: number[] = [], indices: number[] = [];
  const steps = 20;
  for (const [z, width, low, high] of sections) {
    for (let i = 0; i < steps; i++) {
      const t = i * 2 * Math.PI / steps;
      const c = Math.cos(t), s = Math.sin(t);
      vertices.push(width * Math.sign(c) * Math.abs(c) ** exponent,
        (low + high) / 2 + (high - low) / 2 * Math.sign(s) * Math.abs(s) ** exponent, z);
    }
  }
  for (let j = 0; j < sections.length - 1; j++) {
    for (let i = 0; i < steps; i++) {
      const a = j * steps + i, b = j * steps + (i + 1) % steps;
      indices.push(a, b, a + steps, b, b + steps, a + steps);
    }
  }
  const end = (sections.length - 1) * steps;
  for (let i = 1; i < steps - 1; i++) indices.push(0, i + 1, i, end, end + i, end + i + 1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Each rigid assembly draws once per finish, including all its small aero details.
function batch(group: THREE.Group, driverNumber: number) {
  const bins = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const transform = new THREE.Object3D();
  function part(geometry: THREE.BufferGeometry, material: THREE.Material, pos: Point = [0, 0, 0],
    scale: Point = [1, 1, 1], rot: Point = [0, 0, 0]) {
    transform.position.set(...pos);
    transform.rotation.set(...rot);
    transform.scale.set(...scale);
    transform.updateMatrix();
    const geo = geometry.index ? geometry.toNonIndexed() : geometry;
    if (geo !== geometry) geometry.dispose();
    geo.deleteAttribute('uv');
    geo.applyMatrix4(transform.matrix);
    const bin = bins.get(material) ?? [];
    bin.push(geo);
    bins.set(material, bin);
  }
  return {
    part,
    box(mat: THREE.Material, pos: Point, size: Point, rot?: Point) {
      part(new THREE.BoxGeometry(...size), mat, pos, undefined, rot);
    },
    oval(mat: THREE.Material, pos: Point, size: Point) {
      part(new THREE.SphereGeometry(1, 20, 12), mat, pos, size);
    },
    tube(mat: THREE.Material, points: Point[], radius: number) {
      const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
      part(new THREE.TubeGeometry(path, points.length === 2 ? 1 : 20, radius, 7, false), mat);
    },
    finish() {
      for (const [material, geometries] of bins) {
        const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
        geometries.forEach(g => g.dispose());
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.userData.driverNumber = driverNumber;
        group.add(mesh);
      }
      bins.clear();
    },
  };
}

export function createF1CarMesh(driver: DriverInfo, initialCompound: TyreCompound): F1CarInstance {
  const { driverNumber } = driver;
  const m = getTeamMaterialSet(driver);
  const group = new THREE.Group();
  group.name = driver.code;
  group.rotation.order = 'YXZ';
  group.userData.driverNumber = driverNumber;
  const body = batch(group, driverNumber);
  const local = {
    helmet: new THREE.MeshPhysicalMaterial({ color: driver.helmetColor, clearcoat: 1, roughness: 0.21 }),
    ring: new THREE.MeshStandardMaterial({ color: TYRE_COLORS[initialCompound].hex, roughness: 0.78 }),
    rain: m.rain.clone(),
    drs: new THREE.MeshStandardMaterial({ color: driver.accentColor, emissive: 0x0eefff }),
    halo: new THREE.MeshBasicMaterial({ color: driver.teamColor, transparent: true, depthWrite: false,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false }),
  };
  local.drs.emissiveIntensity = 0;

  body.part(shell([[-3.88, .55, .21, .59], [-2.65, 1.19, .14, .26], [-1.7, 1.38, .13, .23],
    [1.16, 1.36, .13, .24], [1.69, .74, .17, .27], [2.58, .3, .22, .31]], .32), m.carbon);
  body.part(shell([[-3.2, .25, .44, .82], [-1.62, .58, .34, 1.05], [-.7, .66, .3, 1.12],
    [.47, .64, .34, 1.07], [1.12, .57, .46, 1.22], [2.05, .41, .58, 1.1],
    [3.29, .24, .51, .77], [4.06, .19, .37, .59], [4.21, .11, .39, .51]]), m.paint);
  body.part(shell([[1.24, .11, 1.197, 1.225], [2.05, .094, 1.09, 1.111],
    [3.29, .06, .76, .781], [4.06, .04, .58, .6]]), m.accent);
  body.part(shell([[-3.38, .19, .56, .88], [-2.83, .34, .49, 1.08], [-1.63, .52, .52, 1.48],
    [-1.03, .46, .7, 1.79], [-.8, .23, .99, 1.89], [-.68, .18, 1.23, 1.79]]), m.secondary);
  body.part(shell([[-3.13, .025, .77, 1.09], [-2.55, .046, .9, 1.49],
    [-1.19, .075, 1.26, 1.79], [-.86, .08, 1.47, 1.86]]), m.paint);
  body.oval(m.paint, [0, 1.77, -.79], [.285, .225, .34]);
  body.oval(m.carbon, [0, 1.77, -.545], [.217, .151, .13]);
  body.oval(m.carbon, [0, 1.079, .12], [.48, .07, .83]);
  body.oval(local.helmet, [0, 1.275, -.1], [.266, .29, .293]);
  body.oval(m.visor, [0, 1.31, .06], [.26, .093, .185]);
  body.tube(m.titanium, [[-.49, 1.16, -.57], [-.5, 1.51, -.19], [-.38, 1.58, .49],
    [0, 1.51, .78], [.38, 1.58, .49], [.5, 1.51, -.19], [.49, 1.16, -.57]], .052);
  body.tube(m.titanium, [[0, 1.51, .78], [0, 1.15, .99]], .052);

  for (const side of [-1, 1]) {
    body.part(shell([[-2.94, .09, .43, .78], [-2.1, .24, .36, .91], [-.95, .46, .46, 1.10],
      [.44, .46, .57, 1.19], [.91, .40, .76, 1.16], [1.05, .3, .83, 1.09]]), m.paint, [side * .75, 0, 0]);
    body.oval(m.carbon, [side * .77, .963, 1.012], [.284, .099, .075]);
    body.tube(m.accent, [[side * 1.119, 1.04, .84], [side * 1.186, 1.043, .28],
      [side * 1.19, .90, -.91], [side * .99, .73, -1.92]], .033);
    body.tube(m.carbon, [[side * .52, 1.1, .69], [side * .97, 1.25, .84]], .03);
    body.oval(m.secondary, [side * 1.003, 1.27, .85], [.15, .09, .145]);
    for (const axle of [2.55, -2.75]) {
      for (const height of [.39, .72]) {
        for (const offset of [-.66, .66]) body.tube(m.carbon, [
          [side * .42, height + .055, axle + offset], [side * 1.35, height, axle]], .043);
      }
      body.tube(m.titanium, [[side * .42, 1, axle - .32], [side * 1.37, .38, axle]], .029);
    }
    body.part(shell([[-.52, .045, .07, .5], [-.22, .058, .09, .61], [.27, .045, .08, .38],
      [.49, .026, .1, .25]], .48), m.paint, [side * 1.64, .05, 4.08], undefined, [0, side * .12, 0]);
    for (let i = 0; i < 3; i++) {
      body.part(shell([[-.17, .74, .01, .07], [.14, .77, -.03, .025]], .4),
        i === 2 ? m.accent : m.carbon, [side * .87, .22 + i * .1, 4.43 - i * .26], undefined, [0, side * .10, 0]);
    }
    body.box(m.carbon, [side * .39, .99, -3.81], [.075, 1.22, .28], [-.15, 0, 0]);
    body.part(shell([[-.42, .035, .86, 1.74], [-.17, .055, .89, 1.83],
      [.42, .04, 1.18, 1.73]], .38), m.secondary, [side * 1.2, 0, -4.12]);
  }
  for (let i = -2; i <= 2; i++) body.box(m.carbon, [i * .27, .33, -3.55], [.044, .33, .87], [.14, 0, 0]);
  body.part(shell([[-4.46, 1.18, 1.31, 1.42], [-4.24, 1.19, 1.25, 1.37], [-3.81, 1.19, 1.19, 1.26]], .35), m.carbon);
  body.box(m.carbon, [0, .64, -3.94], [.25, .27, .18]);
  body.box(local.rain, [0, .65, -4.04], [.17, .19, .035]);

  const flap = new THREE.Group();
  flap.position.set(0, 1.65, -4.47);
  group.add(flap);
  const blade = batch(flap, driverNumber);
  blade.part(shell([[-.054, 1.15, -.015, .054], [.09, 1.15, -.054, .035], [.49, 1.15, -.24, -.16]], .3), m.paint);
  blade.box(local.drs, [0, .02, -.052], [2.25, .038, .025]);
  blade.finish();

  const wheels: THREE.Group[] = [];
  for (const axle of [2.55, -2.75]) {
    const width = axle < 0 ? .62 : .49, r = .565;
    for (const side of [-1, 1]) {
      const wheel = new THREE.Group();
      wheel.position.set(side * (1.76 - width / 2), r, axle);
      group.add(wheel);
      wheels.push(wheel);
      const w = batch(wheel, driverNumber);
      const h = width / 2;
      const profile = [[.31, -h], [.48, -h], [.545, -h + .035], [r, -h + .09],
        [r, h - .09], [.545, h - .035], [.48, h], [.31, h], [.31, -h]];
      w.part(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 32), m.rubber,
        undefined, undefined, [0, 0, Math.PI / 2]);
      const face = side * (h + .004);
      const orient: Point = [0, side * Math.PI / 2, 0];
      w.part(new THREE.RingGeometry(.43, .459, 44), local.ring, [face, 0, 0], undefined, orient);
      w.part(new THREE.RingGeometry(.313, .331, 36), m.titanium, [face, 0, 0], undefined, orient);
      w.part(new THREE.CylinderGeometry(.307, .307, .062, 28), m.titanium, [face - side * .08, 0, 0], undefined, [0, 0, Math.PI / 2]);
      w.oval(m.carbon, [face, 0, 0], [.058, .10, .10]);
      for (let i = 0; i < 7; i++) {
        const a = i * Math.PI * 2 / 7;
        w.box(m.carbon, [face, Math.sin(a) * .19, Math.cos(a) * .19], [.044, .052, .25], [-a, 0, 0]);
      }
      // A caliper stays on its upright as the disc and spokes rotate.
      body.box(m.accent, [wheel.position.x + face - side * .055, r + .015, axle - .235], [.068, .215, .082]);
      w.finish();
    }
  }
  body.finish();
  const halo = new THREE.Mesh(new THREE.RingGeometry(1, 1.038, 72), local.halo);
  halo.rotation.x = -Math.PI / 2;
  halo.scale.set(2.13, 4.87, 1);
  halo.position.y = .035;
  halo.visible = false;
  group.add(halo);
  group.traverse(object => { object.userData.driverNumber = driverNumber; });

  let compound = initialCompound, elapsed = driverNumber * .137, disposed = false;
  function setCompound(next: TyreCompound) {
    if (compound === next) return;
    compound = next;
    local.ring.color.set(TYRE_COLORS[next].hex);
  }
  let drsTarget = 0;
  function setDrsOpen(open: boolean) { drsTarget = open ? 1 : 0; }
  let drsAmount = 0;
  return {
    group, driverNumber, setCompound, setDrsOpen,
    update(state, dt, isSelected, isHovered) {
      group.position.set(...state.worldPos);
      group.rotation.set(-state.pitchRad, state.headingRad, 0, 'YXZ');
      for (const wheel of wheels) wheel.rotation.x = state.wheelSpinRad;
      setCompound(state.compound);
      setDrsOpen(state.telemetry.drsOpen);
      drsAmount = THREE.MathUtils.damp(drsAmount, drsTarget, 9, Math.max(0, dt));
      flap.rotation.x = -.65 * drsAmount;
      local.drs.emissiveIntensity = .85 * drsAmount;
      elapsed += Math.max(0, dt);
      local.rain.emissiveIntensity = elapsed % .55 < .16 ? 3.2 : .23;
      group.userData.f1Selected = isSelected;
      halo.visible = isSelected || isHovered;
      local.halo.opacity = isSelected ? .86 : .38;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      group.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
      group.clear();
      Object.values(local).forEach(mat => mat.dispose());
      releaseTeamMaterials(driver);
    },
  };
}

export function createDriverLabelSprite(driver: DriverInfo, initialPosition: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Driver labels require a 2D canvas.');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false,
    depthTest: false, toneMapped: false, fog: false });
  const sprite = new THREE.Sprite(material);
  sprite.name = driver.code + ' label';
  sprite.position.y = 2.58;
  sprite.userData.driverNumber = driver.driverNumber;
  sprite.renderOrder = 10;
  let previousPosition = -1, previousSelected: boolean | undefined, previousCompact: boolean | undefined;
  function update(position: number, isSelected: boolean, compact: boolean) {
    if (position === previousPosition && isSelected === previousSelected && compact === previousCompact) return;
    previousPosition = position;
    previousSelected = isSelected;
    previousCompact = compact;
    const width = compact ? 212 : 384;
    ctx!.clearRect(0, 0, 384, 112);
    ctx!.beginPath();
    ctx!.roundRect(5, 5, width - 10, 102, 25);
    ctx!.fillStyle = isSelected ? '#243344' : '#101722';
    ctx!.fill();
    ctx!.strokeStyle = isSelected ? driver.teamColor : '#455366';
    ctx!.lineWidth = isSelected ? 6 : 3;
    ctx!.stroke();
    ctx!.fillStyle = driver.teamColor;
    ctx!.fillRect(24, 29, 8, 54);
    ctx!.textBaseline = 'middle';
    ctx!.font = 'bold 51px Arial, sans-serif';
    ctx!.fillStyle = '#f5f7fa';
    if (!compact) {
      ctx!.fillText('P' + position, 48, 59, 108);
      ctx!.fillStyle = '#526175';
      ctx!.fillRect(168, 29, 3, 54);
    }
    ctx!.fillStyle = '#ffffff';
    ctx!.fillText(driver.code, compact ? 46 : 195, 59, compact ? 147 : 162);
    texture.repeat.x = width / canvas.width;
    texture.needsUpdate = true;
    sprite.scale.set(width / 112 * 1.12, 1.12, 1);
  }
  update(initialPosition, false, false);
  return { sprite, update, dispose() { sprite.removeFromParent(); texture.dispose(); material.dispose(); } };
}
