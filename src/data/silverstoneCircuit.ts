import type { CircuitDefinition, CircuitPoint } from '../types/f1';

/**
 * Control points tracing an authentic Silverstone GP layout in world meters (scaled ~0.32x for crisp 3D viewing,
 * ~1880m visual loop representing 5,891m real lap length) with realistic elevation undulations (Abbey -> Maggotts/Becketts
 * -> Hangar Straight -> Stowe -> Vale/Club).
 */
interface RawControlPoint {
  x: number;
  y: number;
  z: number;
  width: number;
  speedRef: number; // km/h
  sector: 1 | 2 | 3;
  drs?: boolean;
}

const RAW_POINTS: RawControlPoint[] = [
  // Hamilton Straight (Start/Finish) -> heading +X
  { x: -160, y: 0.4, z: 210, width: 15, speedRef: 295, sector: 1 },
  { x: -50, y: 0.2, z: 210, width: 15, speedRef: 312, sector: 1 },
  { x: 65, y: 0.0, z: 208, width: 15, speedRef: 318, sector: 1 },
  // T1 Abbey (fast right)
  { x: 165, y: 1.5, z: 196, width: 14.5, speedRef: 255, sector: 1 },
  // T2 Farm (left kink)
  { x: 235, y: 3.4, z: 145, width: 14, speedRef: 278, sector: 1 },
  // T3 Village (heavy braking right)
  { x: 248, y: 4.2, z: 70, width: 14, speedRef: 112, sector: 1 },
  // T4 The Loop (tight left hairpin)
  { x: 188, y: 3.8, z: 42, width: 13.5, speedRef: 88, sector: 1 },
  // T5 Aintree (left kink onto Wellington Straight)
  { x: 152, y: 2.6, z: 85, width: 14, speedRef: 188, sector: 1 },
  // Wellington Straight (DRS Zone 1)
  { x: 80, y: 1.4, z: 92, width: 14.5, speedRef: 286, sector: 1, drs: true },
  { x: -20, y: 0.6, z: 88, width: 14.5, speedRef: 318, sector: 1, drs: true },
  { x: -115, y: 0.2, z: 80, width: 14.5, speedRef: 325, sector: 1, drs: true },
  // T6 Brooklands (heavy braking left)
  { x: -195, y: 0.5, z: 54, width: 14.5, speedRef: 128, sector: 2 },
  // T7 Luffield (long right sweeper)
  { x: -232, y: 1.8, z: -20, width: 15, speedRef: 114, sector: 2 },
  { x: -192, y: 2.6, z: -72, width: 14.5, speedRef: 162, sector: 2 },
  // T8 Woodcote (fast right onto National Pit Straight)
  { x: -118, y: 2.2, z: -86, width: 14.5, speedRef: 252, sector: 2 },
  // National Pit Straight
  { x: -18, y: 1.4, z: -96, width: 15, speedRef: 306, sector: 2 },
  { x: 82, y: 1.0, z: -110, width: 15, speedRef: 314, sector: 2 },
  // T9 Copse (ultra-fast right)
  { x: 175, y: 2.5, z: -140, width: 14.5, speedRef: 274, sector: 2 },
  // Short chute to Maggotts
  { x: 218, y: 5.5, z: -205, width: 14, speedRef: 302, sector: 2 },
  // T10-T14 Maggotts / Becketts / Chapel complex (iconic high-speed S-curves)
  { x: 178, y: 8.8, z: -262, width: 13.5, speedRef: 268, sector: 2 },
  { x: 112, y: 10.2, z: -242, width: 13.5, speedRef: 235, sector: 2 },
  { x: 56, y: 9.6, z: -288, width: 13.5, speedRef: 186, sector: 2 },
  { x: -10, y: 7.4, z: -272, width: 14, speedRef: 215, sector: 2 },
  // Hangar Straight (DRS Zone 2)
  { x: -105, y: 5.0, z: -246, width: 15, speedRef: 294, sector: 3, drs: true },
  { x: -205, y: 3.2, z: -218, width: 15, speedRef: 326, sector: 3, drs: true },
  { x: -292, y: 2.0, z: -186, width: 15, speedRef: 334, sector: 3, drs: true },
  // T15 Stowe (fast-medium right with heavy initial braking)
  { x: -342, y: 2.8, z: -118, width: 14.5, speedRef: 192, sector: 3 },
  // Chute to Vale
  { x: -332, y: 3.4, z: -18, width: 14.5, speedRef: 288, sector: 3 },
  { x: -322, y: 2.6, z: 85, width: 14.5, speedRef: 304, sector: 3 },
  // T16 Vale (heavy braking left chicane)
  { x: -308, y: 1.5, z: 162, width: 14, speedRef: 96, sector: 3 },
  // T17-T18 Club (right-hander back onto Hamilton Straight)
  { x: -252, y: 0.8, z: 204, width: 14.5, speedRef: 156, sector: 3 },
];

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function buildSilverstoneCircuit(): CircuitDefinition {
  const n = RAW_POINTS.length;
  const subdivisions = 16; // 31 * 16 = 496 smooth points around the loop
  const dense: Omit<CircuitPoint, 's' | 'throttleRef' | 'brakeRef'>[] = [];

  for (let i = 0; i < n; i++) {
    const p0 = RAW_POINTS[(i - 1 + n) % n];
    const p1 = RAW_POINTS[i];
    const p2 = RAW_POINTS[(i + 1) % n];
    const p3 = RAW_POINTS[(i + 2) % n];

    for (let j = 0; j < subdivisions; j++) {
      const t = j / subdivisions;
      const x = catmullRom(p0.x, p1.x, p2.x, p3.x, t);
      const y = catmullRom(p0.y, p1.y, p2.y, p3.y, t);
      const z = catmullRom(p0.z, p1.z, p2.z, p3.z, t);
      const width = p1.width + (p2.width - p1.width) * t;
      const speedRef = Math.max(78, Math.min(342, catmullRom(p0.speedRef, p1.speedRef, p2.speedRef, p3.speedRef, t)));
      dense.push({
        x,
        y,
        z,
        width,
        banking: 0,
        speedRef,
        drs: Boolean(p1.drs && p2.drs),
        sector: t < 0.5 ? p1.sector : p2.sector,
      });
    }
  }

  // Compute cumulative arc length for uniform s in [0, 1)
  const cumLen: number[] = [0];
  let totalLen = 0;
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1];
    const b = dense[i % dense.length];
    const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    totalLen += d;
    cumLen.push(totalLen);
  }

  const points: CircuitPoint[] = dense.map((pt, i) => {
    const next = dense[(i + 4) % dense.length];
    const dSpeed = next.speedRef - pt.speedRef;
    const brakeRef = dSpeed < -8 ? Math.min(100, Math.round((-dSpeed - 6) * 2.4)) : 0;
    const throttleRef = brakeRef > 15 ? 0 : dSpeed > 2 ? 100 : Math.min(100, Math.round(55 + (pt.speedRef / 340) * 45));
    return {
      ...pt,
      s: cumLen[i] / totalLen,
      throttleRef,
      brakeRef,
    };
  });

  // Compute bounds
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  const radius = Math.hypot(maxX - minX, maxZ - minZ) * 0.5;

  // Helper to get point at normalized s
  const atS = (sNorm: number): CircuitPoint => {
    const wrapped = ((sNorm % 1) + 1) % 1;
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < points.length; i++) {
      const d = Math.abs(points[i].s - wrapped);
      if (d < bestDiff) {
        bestDiff = d;
        bestIdx = i;
      }
    }
    return points[bestIdx];
  };

  // Pit lane running parallel inside Hamilton Straight
  const pitLanePoints = [
    { x: -245, y: 0.7, z: 184 },
    { x: -195, y: 0.4, z: 184 },
    { x: -100, y: 0.2, z: 184 },
    { x: 0, y: 0.1, z: 184 },
    { x: 90, y: 0.1, z: 184 },
    { x: 145, y: 0.9, z: 188 },
  ];

  // Key Silverstone corners with calibrated s values and scenic Corner Cam coordinates
  const cornerSpecs: Array<{
    number: number;
    name: string;
    s: number;
    brakingStartS: number;
    exitS: number;
    minSpeedKph: number;
    gear: number;
    camOffset: [number, number, number];
  }> = [
    { number: 1, name: 'Abbey', s: 0.088, brakingStartS: 0.072, exitS: 0.105, minSpeedKph: 252, gear: 6, camOffset: [38, 22, 42] },
    { number: 3, name: 'Village', s: 0.158, brakingStartS: 0.135, exitS: 0.175, minSpeedKph: 110, gear: 3, camOffset: [46, 20, -18] },
    { number: 4, name: 'The Loop', s: 0.188, brakingStartS: 0.174, exitS: 0.205, minSpeedKph: 88, gear: 2, camOffset: [-28, 18, -36] },
    { number: 6, name: 'Brooklands', s: 0.348, brakingStartS: 0.322, exitS: 0.368, minSpeedKph: 126, gear: 3, camOffset: [-48, 22, 34] },
    { number: 7, name: 'Luffield', s: 0.398, brakingStartS: 0.382, exitS: 0.432, minSpeedKph: 112, gear: 3, camOffset: [-52, 24, -28] },
    { number: 9, name: 'Copse', s: 0.548, brakingStartS: 0.532, exitS: 0.568, minSpeedKph: 272, gear: 7, camOffset: [48, 24, -22] },
    { number: 11, name: 'Maggotts & Becketts', s: 0.648, brakingStartS: 0.625, exitS: 0.695, minSpeedKph: 184, gear: 4, camOffset: [42, 32, -48] },
    { number: 15, name: 'Stowe', s: 0.818, brakingStartS: 0.792, exitS: 0.842, minSpeedKph: 188, gear: 4, camOffset: [-55, 26, -34] },
    { number: 16, name: 'Vale', s: 0.918, brakingStartS: 0.892, exitS: 0.938, minSpeedKph: 94, gear: 2, camOffset: [-48, 20, 32] },
    { number: 18, name: 'Club', s: 0.955, brakingStartS: 0.938, exitS: 0.978, minSpeedKph: 152, gear: 3, camOffset: [-24, 22, 46] },
  ];

  const corners = cornerSpecs.map((c) => {
    const pt = atS(c.s);
    return {
      number: c.number,
      name: c.name,
      s: c.s,
      x: pt.x,
      y: pt.y,
      z: pt.z,
      brakingStartS: c.brakingStartS,
      apexS: c.s,
      exitS: c.exitS,
      minSpeedKph: c.minSpeedKph,
      gear: c.gear,
      camPos: [pt.x + c.camOffset[0], pt.y + c.camOffset[1], pt.z + c.camOffset[2]] as [number, number, number],
      camLookAt: [pt.x, pt.y + 1.5, pt.z] as [number, number, number],
    };
  });

  const drsZones = [
    { id: 'drs-1', name: 'Wellington Straight DRS', detectionS: 0.21, startS: 0.245, endS: 0.325 },
    { id: 'drs-2', name: 'Hangar Straight DRS', detectionS: 0.68, startS: 0.715, endS: 0.798 },
  ];

  const brakingZones = [
    { id: 'brk-t3', cornerNumber: 3, startS: 0.132, endS: 0.162, peakG: 4.8, entrySpeedKph: 282, apexSpeedKph: 110 },
    { id: 'brk-t6', cornerNumber: 6, startS: 0.320, endS: 0.352, peakG: 5.1, entrySpeedKph: 324, apexSpeedKph: 126 },
    { id: 'brk-t15', cornerNumber: 15, startS: 0.792, endS: 0.822, peakG: 4.9, entrySpeedKph: 332, apexSpeedKph: 188 },
    { id: 'brk-t16', cornerNumber: 16, startS: 0.892, endS: 0.922, peakG: 5.4, entrySpeedKph: 304, apexSpeedKph: 94 },
  ];

  return {
    id: 'silverstone',
    name: 'Silverstone Circuit',
    country: 'Great Britain',
    lengthMeters: 5891,
    totalLaps: 52,
    points,
    pitLanePoints,
    corners,
    drsZones,
    brakingZones,
    startFinishS: 0.02,
    bounds: { minX, maxX, minZ, maxZ, radius },
  };
}

export const SILVERSTONE_CIRCUIT: CircuitDefinition = buildSilverstoneCircuit();

/**
 * Sample world position, tangent, right vector, heading, pitch, and reference telemetry at normalized track progress `s` in [0, 1).
 */
export function sampleCircuitAtS(
  circuit: CircuitDefinition,
  sInput: number,
  lateralOffset = 0
): {
  x: number;
  y: number;
  z: number;
  headingRad: number;
  pitchRad: number;
  tangent: [number, number, number];
  right: [number, number, number];
  point: CircuitPoint;
} {
  const pts = circuit.points;
  const n = pts.length;
  const s = ((sInput % 1) + 1) % 1;

  // Binary search for segment containing s
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pts[mid].s <= s) lo = mid;
    else hi = mid - 1;
  }

  const i0 = lo;
  const i1 = (lo + 1) % n;
  const p0 = pts[i0];
  const p1 = pts[i1];
  const span = i1 === 0 ? 1 - p0.s : p1.s - p0.s;
  const t = span > 1e-6 ? Math.max(0, Math.min(1, (s - p0.s) / span)) : 0;

  const cx = p0.x + (p1.x - p0.x) * t;
  const cy = p0.y + (p1.y - p0.y) * t;
  const cz = p0.z + (p1.z - p0.z) * t;

  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const dz = p1.z - p0.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  const tx = dx / len;
  const ty = dy / len;
  const tz = dz / len;

  // Right vector in XZ plane (cross(tangent, up(0,1,0)) = (-tz, 0, tx))
  const hLen = Math.hypot(tx, tz) || 1;
  const rx = -tz / hLen;
  const rz = tx / hLen;

  const headingRad = Math.atan2(tx, tz);
  const pitchRad = Math.atan2(ty, Math.hypot(tx, tz));

  return {
    x: cx + rx * lateralOffset,
    y: cy,
    z: cz + rz * lateralOffset,
    headingRad,
    pitchRad,
    tangent: [tx, ty, tz],
    right: [rx, 0, rz],
    point: {
      ...p0,
      x: cx,
      y: cy,
      z: cz,
      s,
      speedRef: p0.speedRef + (p1.speedRef - p0.speedRef) * t,
      throttleRef: p0.throttleRef + (p1.throttleRef - p0.throttleRef) * t,
      brakeRef: p0.brakeRef + (p1.brakeRef - p0.brakeRef) * t,
    },
  };
}
