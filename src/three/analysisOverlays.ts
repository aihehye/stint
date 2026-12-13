import * as THREE from 'three';
import { sampleCircuitAtS } from '../data/silverstoneCircuit';
import type { AnalysisOverlays, CircuitDefinition, DriverComparisonData, DriverInfo } from '../types/f1';
import { disposeSceneGroup, ribbonGeometry, trackFrame } from './createCircuitScene';

const speedStops = [
  { speed: 80, color: new THREE.Color('#2851ff') },
  { speed: 160, color: new THREE.Color('#00d9ff') },
  { speed: 230, color: new THREE.Color('#00eb91') },
  { speed: 285, color: new THREE.Color('#ffbc33') },
  { speed: 335, color: new THREE.Color('#ff204e') },
];

function speedColor(speed: number) {
  for (let i = 1; i < speedStops.length; i++) {
    const low = speedStops[i - 1];
    const high = speedStops[i];
    if (speed <= high.speed) {
      return low.color.clone().lerp(high.color, THREE.MathUtils.clamp((speed - low.speed) / (high.speed - low.speed), 0, 1));
    }
  }
  return speedStops[speedStops.length - 1].color;
}

function zoneMaterial(color: string, opacity: number, glow = false) {
  return new THREE.MeshBasicMaterial({
    color, opacity, transparent: true, depthWrite: false, toneMapped: false,
    blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

function addStrip(
  group: THREE.Group,
  frames: ReturnType<typeof trackFrame>[],
  edges: (halfWidth: number) => readonly [number, number],
  height: number,
  material: THREE.Material,
) {
  const geometry = ribbonGeometry(frames.map((frame) => {
    const [left, right] = edges(frame.halfWidth);
    return [frame.at(left, height), frame.at(right, height)];
  }));
  group.add(new THREE.Mesh(geometry, material));
}

function cornerBadge(label: string) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = 'bold 29px system-ui, sans-serif';
  if (ctx) ctx.font = font;
  canvas.width = Math.ceil((ctx?.measureText(label).width ?? label.length * 18) + 48);
  canvas.height = 60;
  if (ctx) {
    ctx.beginPath();
    ctx.roundRect(2, 2, canvas.width - 4, canvas.height - 4, 10);
    ctx.fillStyle = '#101b2a';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#6a9ab4';
    ctx.stroke();
    ctx.fillStyle = '#68e4ff';
    ctx.fillRect(12, 18, 3, 24);
    ctx.fillStyle = '#f3faff';
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 24, 29);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false, toneMapped: false }));
  badge.scale.set(canvas.width * 0.27, canvas.height * 0.27, 1);
  return badge;
}

export function createAnalysisOverlays(circuit: CircuitDefinition): {
  group: THREE.Group;
  update(overlays: AnalysisOverlays, comparison: DriverComparisonData | null, driversMap: Map<number, DriverInfo>): void;
  dispose(): void;
} {
  const group = new THREE.Group();
  group.name = 'Circuit analysis';
  const speed = new THREE.Group();
  const braking = new THREE.Group();
  const drs = new THREE.Group();
  const corners = new THREE.Group();
  const racingLines = new THREE.Group();
  group.add(speed, braking, drs, corners, racingLines);
  group.children.forEach((child) => { child.visible = false; });

  const fullLap = [...circuit.points, circuit.points[0]];
  const speedGeometry = ribbonGeometry(fullLap.map(({ s }) => {
    const frame = trackFrame(circuit, s);
    return [frame.at(-frame.halfWidth + 0.85, 0.18), frame.at(frame.halfWidth - 0.85, 0.18)];
  }));
  const colors = fullLap.flatMap(({ speedRef }) => {
    const rgb = speedColor(speedRef).toArray();
    return [...rgb, ...rgb];
  });
  speedGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const speedMesh = new THREE.Mesh(speedGeometry, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.65, depthWrite: false, toneMapped: false,
  }));
  speedMesh.renderOrder = 1;
  speed.add(speedMesh);

  function zoneFrames(start: number, end: number) {
    const span = end < start ? end + 1 - start : end - start;
    const steps = Math.max(1, Math.ceil(span * 1350));
    return Array.from({ length: steps + 1 }, (_, index) => trackFrame(circuit, start + span * index / steps));
  }

  if (circuit.brakingZones.length) {
    const fill = zoneMaterial('#ff4227', 0.30, true);
    const border = zoneMaterial('#ff6342', 0.82);
    const arrow = zoneMaterial('#ffad73', 0.93);
    for (const zone of circuit.brakingZones) {
      const frames = zoneFrames(zone.startS, zone.endS);
      addStrip(braking, frames, (w) => [-w * 0.64, w * 0.64], 0.24, fill);
      addStrip(braking, frames, (w) => [-w * 0.67, -w * 0.57], 0.27, border);
      addStrip(braking, frames, (w) => [w * 0.57, w * 0.67], 0.27, border);
      for (let i = 2; i + 4 < frames.length; i += 7) {
        const left = frames[i];
        const point = frames[i + 3];
        for (const side of [-1, 1]) {
          const a = left.at(side * (left.halfWidth * 0.49 - 0.45), 0.31);
          const b = left.at(side * (left.halfWidth * 0.49 + 0.45), 0.31);
          const c = point.at(side * 0.05, 0.31);
          const d = frames[i + 4].at(side * 0.05, 0.31);
          braking.add(new THREE.Mesh(ribbonGeometry([[a, b], [c, d]]), arrow));
        }
      }
    }
  }

  if (circuit.drsZones.length) {
    const glow = zoneMaterial('#00dbff', 0.22, true);
    const strip = zoneMaterial('#37ebff', 0.92);
    const arch = new THREE.MeshBasicMaterial({ color: '#60eaff', toneMapped: false });
    for (const zone of circuit.drsZones) {
      const frames = zoneFrames(zone.startS, zone.endS);
      for (const side of [-1, 1]) {
        const edge = (w: number) => side * w * 0.82;
        addStrip(drs, frames, (w) => [edge(w) - 0.65, edge(w) + 0.65], 0.22, glow);
        addStrip(drs, frames, (w) => [edge(w) - 0.15, edge(w) + 0.15], 0.25, strip);
      }
      for (const frame of [frames[0], frames[frames.length - 1]]) {
        const width = frame.halfWidth + 0.7;
        const gate = new THREE.Group();
        gate.position.copy(frame.at());
        gate.rotation.y = frame.heading;
        for (const side of [-1, 1]) {
          const upright = new THREE.Mesh(new THREE.BoxGeometry(0.29, 5, 0.29), arch);
          upright.position.set(side * width, 2.5, 0);
          gate.add(upright);
        }
        const crossbar = new THREE.Mesh(new THREE.BoxGeometry(width * 2 + 0.29, 0.29, 0.29), arch);
        crossbar.position.y = 5;
        gate.add(crossbar);
        drs.add(gate);
      }
    }
  }

  if (circuit.corners.length) {
    const stemMaterial = new THREE.LineBasicMaterial({ color: '#7ad6ed', transparent: true, opacity: 0.58, depthWrite: false });
    const centerX = (circuit.bounds.minX + circuit.bounds.maxX) / 2;
    const centerZ = (circuit.bounds.minZ + circuit.bounds.maxZ) / 2;
    for (const corner of circuit.corners) {
      const frame = trackFrame(circuit, corner.s);
      const side = (corner.x - centerX) * -Math.cos(frame.heading) + (corner.z - centerZ) * Math.sin(frame.heading) >= 0 ? 1 : -1;
      const foot = frame.at(side * (frame.halfWidth + 1), 0.35);
      const knee = frame.at(side * (frame.halfWidth + 13), 11);
      const tip = knee.clone();
      tip.y += 5;
      const badge = cornerBadge(`T${corner.number} ${corner.name}`);
      badge.position.copy(tip).y += badge.scale.y * 0.5;
      const stem = new THREE.Line(new THREE.BufferGeometry().setFromPoints([foot, knee, tip]), stemMaterial);
      corners.add(stem, badge);
    }
  }

  braking.traverse((node) => { node.renderOrder = 2; });
  drs.traverse((node) => { node.renderOrder = 3; });

  let previousSamples: DriverComparisonData['samples'] | undefined;
  let previousDrivers = '';

  function update(overlays: AnalysisOverlays, comparison: DriverComparisonData | null, driversMap: Map<number, DriverInfo>) {
    speed.visible = overlays.showSpeedHeatmap;
    braking.visible = overlays.showBrakingZones;
    drs.visible = overlays.showDrsZones;
    corners.visible = overlays.showCornerMarkers;
    racingLines.visible = overlays.showRacingLineComparison && comparison !== null;

    const colorA = comparison && (driversMap.get(comparison.driverA)?.teamColor ?? '#ff3859');
    const colorB = comparison && (driversMap.get(comparison.driverB)?.teamColor ?? '#41dfff');
    const drivers = comparison ? `${comparison.driverA}:${colorA}/${comparison.driverB}:${colorB}` : '';
    if (previousDrivers !== drivers || (previousSamples && previousSamples !== comparison?.samples)) {
      disposeSceneGroup(racingLines);
      previousSamples = undefined;
      previousDrivers = drivers;
    }
    if (!racingLines.visible || !comparison || previousSamples === comparison.samples || !colorA || !colorB) return;
    previousSamples = comparison.samples;

    const samples = comparison.samples.map((sample) => ({ ...sample, s: THREE.MathUtils.euclideanModulo(sample.s, 1) }))
      .sort((a, b) => a.s - b.s)
      .filter((sample, index, sorted) => !index || sample.s - sorted[index - 1].s > 1e-7);
    if (samples.length < 2) return;
    // A partial lap may cross start/finish. Open it at the largest unsampled gap.
    let largestGap = 1 + samples[0].s - samples[samples.length - 1].s;
    let firstSample = 0;
    for (let i = 1; i < samples.length; i++) {
      const gap = samples[i].s - samples[i - 1].s;
      if (gap > largestGap) {
        largestGap = gap;
        firstSample = i;
      }
    }
    const closed = samples.length > 3 && largestGap < 0.1 && largestGap <= 3 / samples.length;
    const orderedSamples = closed ? samples : [...samples.slice(firstSample), ...samples.slice(0, firstSample)];
    const segments = Math.min(2400, Math.max(32, samples.length * 4));
    for (const [index, color] of [colorA, colorB].entries()) {
      const points = orderedSamples.map((sample) => {
        const offset = index === 0 ? sample.lateralOffsetA : sample.lateralOffsetB;
        const point = sampleCircuitAtS(circuit, sample.s, offset);
        return new THREE.Vector3(point.x, point.y + 0.45 + index * 0.43, point.z);
      });
      const curve = new THREE.CatmullRomCurve3(points, closed);
      const coreColor = new THREE.Color(color).lerp(new THREE.Color('#ffffff'), index === 0 ? 0.09 : 0.35);
      const core = new THREE.Mesh(new THREE.TubeGeometry(curve, segments, index === 0 ? 0.24 : 0.16, 6, closed),
        new THREE.MeshBasicMaterial({ color: coreColor, toneMapped: false }));
      const halo = new THREE.Mesh(new THREE.TubeGeometry(curve, segments, index === 0 ? 0.66 : 0.46, 6, closed),
        zoneMaterial(color, 0.18, true));
      core.renderOrder = 4;
      halo.renderOrder = 5;
      halo.onBeforeRender = () => {
        halo.material.opacity = 0.14 + 0.09 * (1 + Math.sin(performance.now() * 0.006 + index * Math.PI)) / 2;
      };
      racingLines.add(core, halo);
    }
  }

  return {
    group, update,
    dispose() {
      disposeSceneGroup(group);
      previousSamples = undefined;
    },
  };
}
