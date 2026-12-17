import { createServer } from 'vite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const server = await createServer({
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const { loadRace, MIAMI } = await server.ssrLoadModule('/src/services/openF1Service.ts');
  const read = (name) => JSON.parse(readFileSync('public/' + name + '.json', 'utf8').replace(/^\uFEFF/, ''));
  global.fetch = async (url) => ({ json: () => read(url.slice(1, -5)) });
  for (const session of [undefined, MIAMI]) {
    const race = await loadRace(session);
    let last = new Map(),
      worst = 0,
      example = [],
      hits = 0,
      maxStep = 0,
      maxSlow = 0,
      location = [];
    for (const [start, end] of session
      ? [
          [96, 112],
          [224, 253],
        ]
      : [[3, 33]]) {
      last.clear();
      for (let i = start * 30; i <= end * 30; i++) {
        const t = i / 30,
          s = race.snapshot(t);
        const cars = s.drivers.filter((d) => !d.pitRoute);
        for (const [k, d] of cars.entries()) {
          assert(Math.abs(d.lateralOffset) <= 6.201);
          const prev = last.get(d.driverNumber);
          if (prev) {
            maxStep = Math.max(maxStep, Math.abs(d.lateralOffset - prev.lateralOffset));
            const err = Math.abs(
              Math.hypot(d.worldPos[0] - prev.worldPos[0], d.worldPos[2] - prev.worldPos[2]) -
                d.telemetry.speedKph / 108,
            );
            if (err > maxSlow) {
              maxSlow = err;
              location = [t, d.driverNumber, prev.trackProgress, d.trackProgress];
            }
          }
          for (const a of cars.slice(0, k)) {
            const dx = a.worldPos[0] - d.worldPos[0],
              dz = a.worldPos[2] - d.worldPos[2];
            const sep = [d, a].map((v) => {
              const sn = Math.sin(v.headingRad),
                cs = Math.cos(v.headingRad);
              return [Math.abs(dx * sn + dz * cs), Math.abs(dx * cs - dz * sn)];
            });
            const penetration = Math.min(...sep.flatMap(([long, wide]) => [6.3 - long, 2.6 - wide]));
            if (penetration > 0) {
              hits++;
              if (penetration > worst) {
                worst = penetration;
                example = [t, d.driverNumber, a.driverNumber, sep];
              }
            }
          }
        }
        last = new Map(cars.map((d) => [d.driverNumber, d]));
      }
    }
    console.log(race.meta.circuit_short_name, {
      hits,
      worst,
      example: JSON.stringify(example),
      maxStep,
      maxSlow,
      location,
    });
    if (session) {
      const n = (t) => race.snapshot(t).drivers.find((d) => d.driverNumber === 4);
      assert.equal(race.snapshot(108).flag, 'SAFETY_CAR');
      assert.equal(n(237.7).telemetry.speedKph, 0);
      assert.equal(n(237.7).compound, 'MEDIUM');
      assert.equal(n(239.5).compound, 'HARD');
      assert.equal(n(240).pitStops, 1);
    }
  }
} finally {
  await server.close();
}
