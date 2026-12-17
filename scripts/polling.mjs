// Exercise live polling without sending credentials or waiting for race day.
import { createServer } from 'vite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false },
});
const fetchOriginal = global.fetch,
  now = Date.now;
try {
  const { loadRace } = await server.ssrLoadModule('/src/services/openF1Service.ts');
  const data = JSON.parse(readFileSync('public/silverstone.json', 'utf8'));
  const epoch = Date.parse('2024-07-07T14:00:00Z');
  let edge = 398;
  const realStart = now();
  Date.now = () => epoch + edge * 1000 + now() - realStart;
  let received = 0;
  global.fetch = async (url) => {
    const endpoint = new URL(url),
      key = endpoint.pathname.split('/').at(-1);
    const fields = endpoint.searchParams;
    const from = (Date.parse(fields.get('date>') + 'Z') - epoch) / 1000;
    const until =
      (Date.parse(decodeURIComponent(endpoint.search).split('date<')[1]?.split('&')[0] + 'Z') - epoch) / 1000;
    const n = +fields.get('driver_number');
    if (!data[key]) return new Response('[]', { status: 404 });
    let rows = data[key];
    if (key === 'location' || key === 'car_data') {
      const stop = Math.min(edge, until);
      rows = rows
        .filter((r) => r[0] >= from && r[0] < stop && (!n || n === r[1]))
        .map(([t, driver_number, ...v]) => ({
          date: new Date(epoch + t * 1000).toISOString(),
          driver_number,
          ...Object.fromEntries(
            (key === 'location' ? ['x', 'y'] : ['speed', 'rpm', 'n_gear', 'throttle', 'brake', 'drs']).map(
              (k, i) => [k, v[i]],
            ),
          ),
        }));
      if (key === 'location') received += rows.length;
    } else if (key === 'laps') rows = rows.filter((r) => r.lap_number <= 2);
    else if (Number.isFinite(from)) rows = rows.filter((r) => Date.parse(r.date) - epoch >= from * 1000);
    return Response.json(rows);
  };
  const r = await loadRace({
    session_key: 9558,
    meeting_key: 1240,
    year: 2024,
    country_name: 'United Kingdom',
    meeting_name: 'British Grand Prix',
    session_name: 'Race',
    circuit_short_name: 'Silverstone',
    date_start: new Date(epoch).toISOString(),
    date_end: new Date(epoch + 7200000).toISOString(),
  });
  assert.equal(r.live, true);
  const before = r.snapshot(r.duration()),
    count = received;
  edge += 18;
  await r.poll(true);
  const after = r.snapshot(r.duration());
  assert.equal(after.drivers.length, 20);
  assert.ok(received > count);
  assert.ok(after.sessionTimeSec > before.sessionTimeSec + 17);
  assert.notDeepEqual(after.drivers[0].worldPos, before.drivers[0].worldPos);
  console.log(
    'Recorded live-window test passed',
    received - count,
    'additional locations,',
    after.drivers.length,
    'cars',
  );
} finally {
  Date.now = now;
  global.fetch = fetchOriginal;
  await server.close();
}
