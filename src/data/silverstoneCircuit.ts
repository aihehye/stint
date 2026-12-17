import type { CircuitDefinition, CircuitPoint } from '../types/f1';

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
