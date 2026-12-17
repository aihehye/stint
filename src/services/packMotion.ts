import type { CircuitDefinition, DriverRaceState } from '../types/f1';
import { sampleCircuitAtS } from '../data/silverstoneCircuit';

interface Motion {
  raw: number;
  metres: number;
  side: number;
  yaw: number;
  speed: number;
  lane?: number;
}
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

// Work in metres along the lap, not timing-tower rank. A position update can
// arrive well before the location samples show the actual pass.
export function packMotion(track: CircuitDefinition) {
  const length = track.lengthMeters;
  const sample = (m: number, x = 0) => sampleCircuitAtS(track, m / length, x);
  const delta = (x: number) => x - length * Math.round(x / length);
  let previous = new Map<number, Motion>(),
    last = -Infinity;
  return (states: DriverRaceState[], time: number, forecast: (n: number) => number) => {
    const dt = time - last;
    if (dt < 0 || dt > 0.45) previous.clear();
    last = time;
    const cars = states
      .filter((d) => !d.pitRoute)
      .map((d) => {
        const n = d.driverNumber,
          p = previous.get(n),
          limit = track.points[0].width / 2 - 1.3;
        const raw = d.trackProgress * length;
        const advance = p ? delta(raw - p.raw) : 0;
        const speed =
          p && dt > 0
            ? p.speed + clamp(dt * 6, 0, 1) * (clamp(advance / dt, 0, 110) - p.speed)
            : (p?.speed ?? d.telemetry.speedKph / 3.6);

        const base = d.telemetry.speedKph / 3.6;
        const travel = p
          ? base * 0.45 +
            clamp(speed, 0, base + 15) * 0.55 +
            clamp(delta(raw - p.metres) - base * dt, -3, 3) * 1.4
          : base;
        const metres = p ? p.metres + dt * clamp(travel, 0, base + 12) : raw;
        const side = p?.side ?? clamp(d.lateralOffset, -limit, limit);
        return {
          n,
          d,
          p,
          limit,
          raw,
          metres,
          side,
          speed,
          yaw: d.headingRad,
          lane: p?.lane,
          goal: clamp(d.lateralOffset, -limit, limit),
          order: p ? p.metres : raw,
        };
      });
    // Place the wrap in the largest empty interval so a queue crossing the line stays together.
    let origin = 0,
      largest = -1;
    const sorted = cars.map((a) => ((a.order % length) + length) % length).sort((a, b) => a - b);
    sorted.forEach((m, i) => {
      const gap = (sorted[i + 1] ?? sorted[0] + length) - m;
      if (gap > largest) {
        largest = gap;
        origin = m + gap / 2;
      }
    });
    const unwrap = (s: number) => (((s - origin) % length) + length) % length;
    cars.sort((a, b) => unwrap(b.order) - unwrap(a.order) || a.n - b.n);
    const predicted = new Map<number, number>();
    function ahead(n: number) {
      if (!predicted.has(n)) predicted.set(n, forecast(n));
      return predicted.get(n)!;
    }
    for (const [i, a] of cars.entries()) {
      // Reserve a passing lane only for an actual overlap, a closing pass
      // visible in upcoming packets, or an already established side-by-side pair.
      const near = cars.filter((b) => a !== b && Math.abs(delta(a.raw - b.raw)) < 14);
      if (!near.length) a.lane = undefined;
      const front = cars.slice(0, i).filter((b) => Math.abs(delta(b.raw - a.raw)) < 14);
      for (const b of front) {
        const gap = delta(b.raw - a.raw);
        if (a.lane !== undefined || Math.abs(a.side - b.side) > 2.8) continue;
        if (
          Math.abs(gap) < 2.1 ||
          gap < 0 ||
          (Math.abs(a.goal - b.goal) > 1.3 && gap < 7) ||
          (gap < 12 && delta(ahead(a.n) - ahead(b.n)) > 0.4)
        ) {
          const choices = [b.side - 3.35, b.side + 3.35, -5.8, 5.8, 0].filter(
            (x) => Math.abs(x) <= a.limit && front.every((c) => Math.abs(x - (c.lane ?? c.side)) > 3.05),
          );
          a.lane = choices.sort((x, y) => Math.abs(x - a.goal) - Math.abs(y - a.goal))[0];
        }
      }
      if (a.lane !== undefined) a.goal = a.lane;
      if (a.p) a.side += clamp((a.goal - a.side) * (1 - Math.exp(-dt * 8)), -4.2 * dt, 4.2 * dt);
      else a.side = a.goal;
    }
    // Four front-to-back projections. Keep the trailing car behind until it
    // has actually moved into clear lateral space. Pad tight-radius corners.
    for (let pass = 0; pass < 4; pass++) {
      for (const [i, a] of cars.entries()) {
        for (let j = 0; j < i; j++) {
          const b = cars[j],
            gap = delta(b.metres - a.metres);
          if (gap > 10 || gap < -25) continue;
          const spread = Math.abs(b.side - a.side);
          const priorSpread = Math.abs((b.p?.side ?? b.side) - (a.p?.side ?? a.side));
          if (priorSpread >= 3.009 && spread < 3.04 && gap < 9.5) {
            const sign = Math.sign((a.p?.side ?? a.side) - (b.p?.side ?? b.side));
            a.side = clamp(b.side + sign * 3.04, -a.limit, a.limit);
            if (Math.abs(a.side - b.side) < 3.01) b.side = a.side - sign * 3.04;
          }
          if (Math.abs(b.side - a.side) >= 3.01) continue;
          const bend = angle(sample(b.metres + 3).headingRad - sample(b.metres - 4).headingRad) / 7;
          const clearance = 6.85 / clamp(1 + bend * a.side, 0.68, 1);
          if (gap < clearance) a.metres -= clearance - gap;
          const pb = sample(b.metres, b.side);
          for (let k = 0; k < 3; k++) {
            const pa = sample(a.metres, a.side);
            const along = (pb.x - pa.x) * pb.tangent[0] + (pb.z - pa.z) * pb.tangent[2];
            if (along >= 6.52) break;
            a.metres -= Math.min(2, 6.56 - along);
          }
        }
      }
    }
    previous = new Map();
    for (const a of cars) {
      const p = sample(a.metres, a.side),
        v = sample(a.metres + 3),
        u = sample(a.metres - 3);
      const heading = Math.atan2(v.x - u.x, v.z - u.z);
      const wanted = heading + clamp(angle(a.yaw - heading), -0.065, 0.065);
      a.yaw = a.p
        ? a.p.yaw + clamp(angle(wanted - a.p.yaw) * (1 - Math.exp(-dt * 24)), -dt * 1.65, dt * 1.65)
        : wanted;
      a.d.worldPos = [p.x, p.y, p.z];
      a.d.trackProgress = p.point.s;
      a.d.headingRad = a.yaw;
      a.d.lateralOffset = a.side;
      const { raw, metres, side, yaw, speed, lane } = a;
      previous.set(a.n, { raw, metres, side, yaw, speed, lane });
    }
  };
}
