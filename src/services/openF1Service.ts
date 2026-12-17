import { packMotion } from './packMotion';
import { CatmullRomCurve3, Vector3 } from 'three';
import { sampleCircuitAtS } from '../data/silverstoneCircuit';
import { DRIVERS_2024 } from '../data/preloadedRace';
import type {
  CircuitDefinition,
  DriverInfo,
  DriverRaceState,
  KeyMoment,
  RaceSnapshot,
  TeamRadioClip,
  TrackFlag,
  DriverComparisonData,
} from '../types/f1';

export interface Meeting {
  meeting_key: number;
  meeting_name: string;
  year: number;
}
export interface Session extends Meeting {
  session_key: number;
  session_name: string;
  date_start: string;
  date_end: string;
  country_name: string;
  circuit_short_name: string;
  is_cancelled?: boolean;
}
type Row = Record<string, any>;
type Pack = Record<string, Row[]>;
type Sample = number[];
const base = 'https://api.openf1.org/v1/';
let next = 0;
export let bearer = '';
export function setAccess(token: string) {
  bearer = token.trim();
}
async function api(path: string): Promise<Row[]> {
  for (let i = 0; i < 3; i++) {
    const wait = Math.max(0, next - Date.now());
    next = Date.now() + wait + 520;
    await new Promise((r) => setTimeout(r, wait));
    const res = await fetch(base + path, {
      signal: AbortSignal.timeout(45000),
      headers: bearer ? { Authorization: 'Bearer ' + bearer } : {},
    });
    if (res.status === 429 && i < 2) {
      await new Promise((r) => setTimeout(r, 3000 * (i + 1)));
      continue;
    }
    if ([401, 403].includes(res.status)) throw Error('OpenF1 requires an active access token for live data.');
    if (
      res.status === 204 ||
      (res.status === 404 &&
        /^(meetings|sessions|position|pit|team_radio|intervals|stints|race_control)\?/.test(path))
    )
      return [];
    if (!res.ok)
      throw Error('OpenF1 ' + path.split('?')[0] + ' returned ' + res.status + '. Try again shortly.');
    return res.json();
  }
  throw Error('OpenF1 rate limit reached.');
}
export const meetings = (year: number) => api('meetings?year=' + year) as Promise<Meeting[]>;
export async function sessions(m: Meeting) {
  return (await api('sessions?meeting_key=' + m.meeting_key)).map(
    (r) => ({ ...r, meeting_name: m.meeting_name }) as Session,
  );
}
const ts = (v: string) => Date.parse(v) / 1000;

function index(a: Sample[], t: number) {
  let lo = 0,
    hi = a.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (a[m][0] <= t) lo = m + 1;
    else hi = m;
  }
  return lo - 1;
}
function point(a: Sample[], t: number) {
  const i = Math.max(0, index(a, t)),
    p = a[i],
    q = a[i + 1] || p;
  if (t > p[0] && !a[i + 1] && i > 0) {
    // Bridge brief live packet delays without extrapolating through a dropout.
    const before = a[i - 1],
      scale = Math.min(t - p[0], 0.55) / Math.max(0.1, p[0] - before[0]);
    return new Vector3(
      (p[2] + scale * (p[2] - before[2])) / 10,
      0,
      -(p[3] + scale * (p[3] - before[3])) / 10,
    );
  }
  const u = Math.max(0, Math.min(1, (t - p[0]) / (q[0] - p[0] || 1)));
  function value(k: number) {
    const d = q[k] - p[k],
      l = (q[k] - (a[i - 1] || p)[k]) * 0.5,
      r = ((a[i + 2] || q)[k] - p[k]) * 0.5;
    return p[k] + u * (l + u * (3 * d - 2 * l - r + u * (l + r - 2 * d)));
  }
  return new Vector3(value(2) / 10, 0, -value(3) / 10);
}
function line(a: Sample[], t: number) {
  return point(a, t - 0.17)
    .addScaledVector(point(a, t), 2)
    .add(point(a, t + 0.17))
    .multiplyScalar(0.25);
}
function driver(r: Row): DriverInfo {
  const team = r.team_name || 'Independent';
  const match = DRIVERS_2024.find((d) => team.toLowerCase().includes(d.teamId.replace('_', ' ')));
  const color = '#' + (r.team_colour || '999999');
  return {
    driverNumber: r.driver_number,
    fullName: r.full_name,
    code: r.name_acronym,
    teamId: match?.teamId || 'custom',
    teamName: team,
    teamColor: color,
    accentColor: match?.accentColor || '#ffffff',
    secondaryColor: match?.secondaryColor || '#121212',
    helmetColor: DRIVERS_2024.find((d) => d.driverNumber === r.driver_number)?.helmetColor || color,
    headshotUrl: r.headshot_url,
  };
}
export const MIAMI: Session = {
  session_key: 9507,
  meeting_key: 1234,
  meeting_name: 'Miami Grand Prix',
  session_name: 'Race',
  year: 2024,
  circuit_short_name: 'Miami',
  country_name: 'United States',
  date_start: '2024-05-05T20:00:00Z',
  date_end: '2024-05-05T20:51:20Z',
};
export async function loadRace(session?: Session) {
  const miami = session === MIAMI;
  const offline = !session || miami;
  const meta = session || {
    session_key: 9558,
    meeting_name: 'British Grand Prix',
    session_name: 'Race',
    year: 2024,
    date_start: '2024-07-07T14:00:00Z',
    date_end: '2024-07-07T14:08:05Z',
    circuit_short_name: 'Silverstone',
    country_name: 'United Kingdom',
    meeting_key: 1240,
  };
  const epoch = ts(meta.date_start);
  const elapsed = () => Date.now() / 1000 - epoch;
  const live = !offline && elapsed() < ts(meta.date_end) - epoch;
  if (elapsed() < 0) throw Error('Scheduled session. Movement becomes available once racing starts.');
  const query = '?session_key=' + meta.session_key;
  const data: Pack = offline ? await (await fetch(miami ? '/miami.json' : '/silverstone.json')).json() : {};
  const fields = ['drivers', 'laps', 'position', 'stints', 'race_control', 'team_radio', 'intervals', 'pit'];
  async function timing(partial = false) {
    await Promise.all(
      fields.map(async (key) => {
        if (partial && key === 'drivers') return;
        const tail = partial && ['position', 'intervals', 'race_control', 'team_radio', 'pit'].includes(key);
        const from = Math.floor(elapsed() - 35);
        const rows = await api(key + query + (tail ? '&date>=' + iso(from) : ''));
        data[key] = tail ? [...data[key].filter((r) => ts(r.date) < epoch + from), ...rows] : rows;
      }),
    );
  }
  function iso(t: number) {
    return new Date((epoch + t) * 1000).toISOString().slice(0, 19);
  }
  if (!offline) await timing();
  const drivers = data.drivers.map(driver);
  if (!drivers.length) throw Error('No driver list published yet.');
  const start = (r: Row) => ts(r.date_start) - epoch;
  const date = (r: Row) => ts(r.date) - epoch;
  const laps = () => data.laps.filter((l) => l.date_start).sort((a, b) => start(a) - start(b));
  const reference = laps()
    .filter(
      (l) =>
        !l.is_pit_out_lap &&
        l.lap_number > 1 &&
        l.lap_duration > 25 &&
        (!offline || (miami ? l.lap_number === 28 && l.driver_number === 4 : l.lap_number === 2)),
    )
    .sort((a, b) => a.lap_duration - b.lap_duration)[0];
  if (!reference) throw Error('Waiting for a complete timed lap to reconstruct the circuit.');
  const origin = miami ? 2730 : offline ? 187.54 : Math.max(0, start(laps()[0]) - 5);
  const raceEnd = Math.max(...laps().map((l) => start(l) + (l.lap_duration || 0)));
  const end = live || offline ? ts(meta.date_end) - epoch : Math.min(ts(meta.date_end) - epoch, raceEnd + 2);
  const duration = () => Math.max(1, Math.min(end, elapsed() - (live ? 9 : 0)) - origin - (offline ? 1 : 0));
  const lapTimes = () => {
    const first = new Map<number, number>();
    for (const l of laps().filter((l) => !miami || start(l) >= origin))
      if (!first.has(l.lap_number)) first.set(l.lap_number, Math.max(0, start(l) - origin));
    return Array.from(first, ([lap, time]) => ({ lap, time })).sort((a, b) => a.lap - b.lap);
  };
  const tracks = new Map<number, { loc: Sample[]; car: Sample[] }>();
  drivers.forEach((d) => tracks.set(d.driverNumber, { loc: [], car: [] }));
  const windows = new Map<number, Promise<void>>();
  async function samples(a: number, b: number, only?: number) {
    const range = '&date>=' + iso(a) + '&date<' + iso(b) + (only ? '&driver_number=' + only : '');
    const [loc, car] = offline
      ? [data.location as Sample[], data.car_data as Sample[]]
      : await Promise.all(
          ['location', 'car_data'].map(async (key) =>
            (await api(key + query + range)).map((r) => [
              date(r),
              r.driver_number,
              ...(key === 'location' ? [r.x, r.y] : [r.speed, r.rpm, r.n_gear, r.throttle, r.brake, r.drs]),
            ]),
          ),
        );
    if (only) return { loc, car };
    if (!loc.length) throw Error('No location data for this window. Jump to another lap.');
    for (const [n, tr] of tracks) {
      for (const [k, arr] of [
        ['loc', loc],
        ['car', car],
      ] as const) {
        const merged = new Map(tr[k].map((p) => [p[0], p]));
        for (const p of arr) if (p[1] === n) merged.set(p[0], p);
        tr[k] = Array.from(merged.values()).sort((a, b) => a[0] - b[0]);
      }
    }
  }
  function buffer(sec: number) {
    const i = offline ? 0 : Math.floor(sec / 120);
    if (!windows.has(i))
      windows.set(
        i,
        samples(origin + i * 120 - 3, origin + i * 120 + 124)
          .then(() => {})
          .catch((e) => {
            windows.delete(i);
            throw e;
          }),
      );
    return windows.get(i)!;
  }
  const firstFlying = laps().find((l) => l.lap_number > 1 && l.lap_duration && !l.is_pit_out_lap);
  const initial = miami
    ? 97
    : live
      ? duration()
      : offline
        ? 14
        : ['Race', 'Sprint'].includes(meta.session_name)
          ? 5
          : Math.max(5, start(firstFlying || reference) - origin + 3);
  await buffer(initial);
  const t0 = start(reference),
    span = reference.lap_duration;
  const ref = offline
    ? tracks.get(reference.driver_number)!
    : (await samples(t0 - 2, t0 + span + 3, reference.driver_number))!;
  if (ref.loc.length < 60 || !ref.car.length) throw Error('Incomplete reference telemetry.');
  const raw = ref.loc
    .filter((p) => p[0] >= t0 && p[0] < t0 + span && (p[2] || p[3]))
    .map((p) => line(ref.loc, p[0]));
  if (raw.length < 55 || raw[0].distanceTo(raw.at(-1)!) > 160)
    throw Error('OpenF1 lap does not form a closed circuit.');
  // Location timestamps and timing loops have different origins. Anchor
  // the gantry just beyond the pole sitter when a grid sample is available.
  if (meta.session_name === 'Race' && !live && !miami) {
    const leader = data.position.find((r) => r.position === 1);
    const grid = tracks.get(leader?.driver_number)?.loc;
    if (grid?.length) {
      const pole = point(grid, origin + 4);
      const closest = raw.reduce(
        (best, v, i) => (pole.distanceToSquared(v) < pole.distanceToSquared(raw[best]) ? i : best),
        0,
      );
      if (pole.distanceTo(raw[closest]) < 25) raw.push(...raw.splice(0, (closest + 1) % raw.length));
    }
  }
  const curve = new CatmullRomCurve3(raw, true);
  curve.arcLengthDivisions = 4000;
  const lengthMeters = curve.getLength(),
    count = Math.ceil(lengthMeters / 3);
  const center = curve.getSpacedPoints(count).slice(0, count);
  const at = (i: number) => center[(i + count) % count];
  const points = center.map((p, i) => {
    const smooth = at(i - 2)
      .clone()
      .add(at(i - 1))
      .addScaledVector(p, 2)
      .add(at(i + 1))
      .add(at(i + 2))
      .multiplyScalar(1 / 6);
    const row = ref.loc.reduce((a, b) =>
      Math.hypot(b[2] / 10 - p.x, b[3] / 10 + p.z) < Math.hypot(a[2] / 10 - p.x, a[3] / 10 + p.z) ? b : a,
    );
    const c = ref.car[Math.max(0, index(ref.car, row[0]))];
    return {
      x: smooth.x,
      y: 0,
      z: smooth.z,
      width: 15,
      s: i / count,
      speedRef: c[2],
      throttleRef: c[5],
      brakeRef: c[6],
      drs: c[7] >= 10,
      sector: (1 + Math.floor((i / count) * 3)) as 1 | 2 | 3,
    };
  });
  const xs = points.map((p) => p.x),
    zs = points.map((p) => p.z);
  const circuit: CircuitDefinition = {
    id: String(meta.session_key),
    name: meta.circuit_short_name,
    country: meta.country_name,
    lengthMeters,
    totalLaps: lapTimes().at(-1)?.lap || 1,
    points,
    pitLanePoints: [],
    corners: [],
    drsZones: [],
    brakingZones: [],
    startFinishS: 0,
    bounds: {
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minZ: Math.min(...zs),
      maxZ: Math.max(...zs),
      radius: lengthMeters / 4,
    },
  };
  for (let i = 0; i < count; i++) {
    const p = points[i],
      prev = points[(i + count - 1) % count];
    if (p.drs && !prev.drs) {
      let j = i;
      while (points[j]?.drs) j++;
      circuit.drsZones.push({ id: String(i), name: 'DRS', startS: p.s, detectionS: p.s, endS: j / count });
    }
    if (p.brakeRef && !prev.brakeRef) {
      let j = i;
      while (points[j]?.brakeRef) j++;
      const apex = points[j % count],
        number = circuit.corners.length + 1;
      circuit.brakingZones.push({
        id: String(i),
        cornerNumber: number,
        startS: p.s,
        endS: j / count,
        peakG: 0,
        entrySpeedKph: p.speedRef,
        apexSpeedKph: apex.speedRef,
      });
      circuit.corners.push({
        ...apex,
        number,
        name: 'Braking zone',
        brakingStartS: p.s,
        apexS: apex.s,
        exitS: apex.s + 0.004,
        minSpeedKph: apex.speedRef,
        gear: 0,
        camPos: [p.x, 5, p.z],
        camLookAt: [apex.x, 0, apex.z],
      });
    }
  }
  const nearest = (v: Vector3) => {
    let best = Infinity,
      k = 0;
    for (let j = 0; j < count; j++) {
      const d = (points[j].x - v.x) ** 2 + (points[j].z - v.z) ** 2;
      if (d < best) {
        best = d;
        k = j;
      }
    }
    return k;
  };
  function history(n: number, key: string) {
    return data[key]
      .filter((r) => r.driver_number === n)
      .map((r) => ({ ...r, t: key === 'laps' ? start(r) : date(r) }) as Row)
      .sort((a, b) => a.t - b.t);
  }
  function histories() {
    return new Map(
      drivers.map(({ driverNumber: n }) => [
        n,
        { pos: history(n, 'position'), lap: history(n, 'laps'), gap: history(n, 'intervals') },
      ]),
    );
  }
  let log = histories();
  async function poll(refresh: boolean) {
    const now = elapsed();
    await Promise.all([samples(now - 28, now + 1), refresh ? timing(true) : null]);
    if (refresh) {
      log = histories();
      circuit.totalLaps = lapTimes().at(-1)?.lap || 1;
    }
  }
  const radio = (): TeamRadioClip[] =>
    data.team_radio
      .map((r) => ({
        id: r.recording_url,
        driverNumber: r.driver_number,
        timestampSec: date(r) - origin,
        lap: r.lap_number || 1,
        recordingUrl: r.recording_url,
        transcript: 'Team radio',
        durationSec: 8,
        source: 'openf1' as const,
      }))
      .filter((r) => r.timestampSec >= 0);
  const control = (): KeyMoment[] =>
    data.race_control
      .filter((r) => date(r) >= origin)
      .map((r) => ({
        timeSec: date(r) - origin,
        id: r.date + r.message,
        title: r.category,
        description: r.message,
        lap: r.lap_number || 1,
        type: 'FLAG' as const,
        focusDriverNumber: r.driver_number ?? undefined,
      }));
  // OpenF1's pit timestamp is the exit. Earlier seasons only report lane time.
  const pitRows = () =>
    (data.pit || [])
      .filter((r) => r.lane_duration || r.pit_duration)
      .map((r) => {
        const lane = Number(r.lane_duration || r.pit_duration);
        return {
          n: r.driver_number,
          lap: r.lap_number,
          exit: date(r),
          entry: date(r) - lane,
          lane,
          stop: r.stop_duration,
        };
      });
  const moments = (): KeyMoment[] =>
    [
      ...control(),
      ...pitRows()
        .filter((p) => p.entry >= origin)
        .map((p) => ({
          timeSec: p.entry - origin,
          id: 'pit' + p.n + p.exit,
          title: 'Pit stop · #' + p.n,
          description: p.lane.toFixed(1) + ' s in lane',
          type: 'PIT' as const,
          lap: p.lap,
          focusDriverNumber: p.n,
        })),
    ].sort((a, b) => a.timeSec - b.timeSec);
  const resolvePack = packMotion(circuit);
  function distance(v: Vector3, k: number) {
    const p = points[k],
      dir = at(k + 1)
        .clone()
        .sub(at(k - 1))
        .normalize();
    return p.s * lengthMeters + (v.x - p.x) * dir.x + (v.z - p.z) * dir.z;
  }
  function snapshot(sec: number): RaceSnapshot {
    const stops = pitRows();
    const t = origin + sec,
      states: DriverRaceState[] = [];
    for (const [n, { loc, car }] of tracks) {
      const idx = index(loc, t);
      if (idx < 0 || t - loc[idx][0] > 1.5 || (!loc[idx][2] && !loc[idx][3])) continue;
      const v = line(loc, t),
        dir = line(loc, t + 0.24).sub(line(loc, t - 0.24));
      const k = nearest(v),
        p = points[k],
        tan = at(k + 2)
          .clone()
          .sub(at(k - 2))
          .normalize();
      if (dir.length() < 1) dir.copy(tan);
      const lateral = (v.z - p.z) * tan.x - (v.x - p.x) * tan.z;
      const c = car[index(car, t)] || [],
        h = log.get(n)!;
      const pos = h.pos.findLast((r) => r.t <= t),
        gap = h.gap.findLast((r) => r.t <= t);
      const past = h.lap.filter((r) => r.t <= t),
        lap = past.at(-1)?.lap_number || 1;
      const visit = stops.find((s) => s.n === n && t >= s.entry - 3 && t <= s.exit + 3);
      let pit: DriverRaceState['pit'];
      let tyreLap = lap;
      let speed = c[2] ?? 0,
        rpm = c[3] ?? 0;
      if (visit) {
        const { entry, exit, lane } = visit;
        const still = car
          .slice(Math.max(0, index(car, entry)), index(car, exit) + 1)
          .filter((row) => row[0] >= entry && row[2] === 0);
        const service = visit.stop || (still.length > 1 ? still.at(-1)![0] - still[0][0] + 0.2 : 2.6);
        const startBox = still[0]?.[0] ?? entry + (lane - service) * 0.5;
        const progress = Math.max(0, Math.min(1, (t - startBox) / service));
        const team = Math.max(
          0,
          Array.from(new Set(drivers.map((d) => d.teamName))).indexOf(
            drivers.find((d) => d.driverNumber === n)!.teamName,
          ),
        );
        const extent = Math.min(154, lengthMeters * 0.029);
        const box = (team - 4.5) * Math.min(17, extent / 7);
        const ramp = (t: number, duration: number) => {
          const x = Math.max(0, Math.min(duration, t)),
            a = Math.min(duration * 0.4, 1.55);
          return (x < a ? (x * x) / (2 * a) : x - 0.5 * a) / (duration - 0.5 * a);
        };
        const approach = 1 - ramp(startBox - t, Math.max(0.1, startBox - entry));
        const leave = ramp(t - startBox - service, Math.max(0.1, exit - startBox - service));
        const moving = Math.max(0, startBox - t, t - startBox - service);
        if (t >= entry && t <= exit) {
          speed = Math.round(Math.min(80, (moving * 80) / 1.55));
          rpm = Math.round(3900 + Math.min(1, moving / 1.55) * (Math.min(10500, rpm) - 3900));
        }
        const mergeTime = Math.max(0, entry - t, t - exit);
        const distance =
          -extent +
          (extent + box) * approach +
          (extent - box) * leave +
          (t < entry ? -1 : 1) * mergeTime * 21;
        const offset = 16 - 4 * mergeTime + 5 * Math.max(0, 1 - Math.abs(distance - box) / 32);
        const lanePoint = sampleCircuitAtS(circuit, distance / lengthMeters, offset);
        const blend = Math.min(1, (3 - mergeTime) / 1.4);
        v.lerp(new Vector3(lanePoint.x, 0, lanePoint.z), blend);
        dir.normalize().lerp(new Vector3(...lanePoint.tangent), blend);
        tyreLap = visit.lap + (progress >= 0.75 ? 1 : 0);
        const stall = sampleCircuitAtS(circuit, box / lengthMeters, 21);
        if (t >= entry && t <= exit)
          pit = {
            oldTyre:
              data.stints.findLast((r) => r.driver_number === n && r.lap_start <= visit.lap)?.compound ||
              'UNKNOWN',
            newTyre:
              data.stints.findLast((r) => r.driver_number === n && r.lap_start <= visit.lap + 1)?.compound ||
              'UNKNOWN',
            elapsed: t - entry,
            lane,
            service,
            progress,
            estimated: !visit.stop,
            box: [stall.x, 0, stall.z],
            yaw: stall.headingRad,
          };
      }
      const st = data.stints.findLast((r) => r.driver_number === n && r.lap_start <= tyreLap);
      const last = past.at(-2);
      states.push({
        driverNumber: n,
        position: pos?.position ?? 99,
        lap,
        trackProgress: distance(v, k) / lengthMeters,
        pitRoute: !!visit,
        lateralOffset: pit ? 0 : lateral,
        worldPos: [v.x, 0, v.z],
        headingRad: Math.atan2(dir.x, dir.z),
        pitchRad: 0,
        wheelSpinRad: 0,
        gapToLeaderSec: Number(gap?.gap_to_leader),
        intervalSec: Number(gap?.interval),
        lastLapTimeSec: last?.lap_duration ?? null,
        bestLapTimeSec:
          past
            .slice(0, -1)
            .map((r) => r.lap_duration)
            .filter(Boolean)
            .sort((a, b) => a - b)[0] ?? null,
        sectorTimes: [last?.duration_sector_1, last?.duration_sector_2, last?.duration_sector_3],
        sectorStatus: ['NONE', 'NONE', 'NONE'],
        compound: st?.compound || 'UNKNOWN',
        tyreAgeLaps: tyreLap - (st?.lap_start || 1) + (st?.tyre_age_at_start || 0),
        tyreAgeSec: Math.max(0, t - (past.find((l) => l.lap_number === st?.lap_start)?.t ?? t)),
        stintNumber: st?.stint_number || 1,
        pitStops: (st?.stint_number || 1) - 1,
        inPit: !!pit,
        pit,
        telemetry: {
          speedKph: speed,
          rpm,
          gear: pit ? 1 : (c[4] ?? 0),
          throttle: pit && speed === 0 ? 0 : (c[5] ?? 0),
          brake: c[6] ?? 0,
          drsOpen: c[7] >= 10,
          ersDeploy: 0,
        },
      });
    }
    states.sort((a, b) => a.position - b.position);
    resolvePack(states, t, (n) => {
      const loc = tracks.get(n)!.loc;
      const ahead = line(loc, Math.min(loc.at(-1)![0], t + 1.25));
      return distance(ahead, nearest(ahead));
    });
    let neutral: TrackFlag | undefined;
    let flag: TrackFlag = 'GREEN',
      flagMessage = '';
    for (const r of data.race_control) {
      if (date(r) > t) continue;
      if (r.flag && ['GREEN', 'YELLOW', 'DOUBLE_YELLOW', 'RED', 'CHEQUERED'].includes(r.flag))
        flag = r.flag === 'CHEQUERED' ? 'CHECKERED' : r.flag;
      if (r.flag === 'GREEN' && r.scope === 'Track' && !/PIT EXIT/.test(r.message)) neutral = undefined;
      if (/SAFETY CAR DEPLOYED/.test(r.message))
        neutral = r.message.includes('VIRTUAL') ? 'VSC' : 'SAFETY_CAR';
      if (/SAFETY CAR ENDING|TRACK CLEAR/.test(r.message)) {
        flag = 'GREEN';
        neutral = undefined;
      }
      if (date(r) > t - 8) flagMessage = r.message;
    }
    return {
      sessionTimeSec: sec,
      totalDurationSec: duration(),
      currentLap: states[0]?.lap || 1,
      totalLaps: circuit.totalLaps,
      flag: neutral || flag,
      flagMessage,
      drivers: states,
      activeRadioClips: [],
    };
  }
  function compare(a: number, b: number, lap: number): DriverComparisonData | null {
    function trace(n: number) {
      const l = log.get(n)?.lap.find((r) => r.lap_number === lap),
        tr = tracks.get(n);
      if (!l || !tr) return [];
      return tr.loc
        .filter((r) => r[0] >= l.t && r[0] < l.t + l.lap_duration)
        .map((r) => {
          const v = point(tr.loc, r[0]),
            k = nearest(v),
            p = points[k],
            tan = at(k + 2)
              .clone()
              .sub(at(k - 2))
              .normalize();
          return {
            s: p.s,
            offset: (v.z - p.z) * tan.x - (v.x - p.x) * tan.z,
            c: tr.car[index(tr.car, r[0])] || [],
            time: r[0] - l.t,
          };
        })
        .sort((x, y) => x.s - y.s);
    }
    const x = trace(a),
      y = trace(b);
    if (!x.length || !y.length) return null;
    const samples = x.flatMap((p) => {
      const q = y.reduce((best, v) => (Math.abs(v.s - p.s) < Math.abs(best.s - p.s) ? v : best));
      return Math.abs(q.s - p.s) > 0.008
        ? []
        : [
            {
              s: p.s,
              lateralOffsetA: p.offset,
              lateralOffsetB: q.offset,
              throttleA: p.c[5] || 0,
              throttleB: q.c[5] || 0,
              speedA: p.c[2] || 0,
              speedB: q.c[2] || 0,
              brakeA: p.c[6] || 0,
              brakeB: q.c[6] || 0,
              deltaSec: p.time - q.time,
            },
          ];
    });
    const cornerDeltas = circuit.corners.flatMap((c) => {
      const near = samples.filter((s) => s.s >= c.brakingStartS - 0.01 && s.s <= c.s + 0.003);
      const p = near.at(-1),
        u = near.find((s) => s.brakeA),
        v = near.find((s) => s.brakeB);
      return p && u && v
        ? [
            {
              cornerNumber: c.number,
              cornerName: c.name,
              deltaSec: p.deltaSec,
              brakingDiffMeters: (v.s - u.s) * lengthMeters,
              apexSpeedDiffKph: p.speedA - p.speedB,
            },
          ]
        : [];
    });
    return samples.length ? { driverA: a, driverB: b, lap, samples, cornerDeltas } : null;
  }
  function cornerTime(n: number, driver: number, lap: number) {
    const l = log.get(driver)?.lap.find((r) => r.lap_number === lap),
      tr = tracks.get(driver);
    const target = circuit.corners[n - 1];
    if (!target || !l || !tr) return;
    const rows = tr.loc.filter((r) => r[0] >= l.t && r[0] < l.t + l.lap_duration);
    const dist = (r: Sample) => Math.hypot(r[2] / 10 - target.x, r[3] / 10 + target.z);
    if (!rows.length) return;
    const best = rows.reduce((a, b) => (dist(a) < dist(b) ? a : b));
    if (dist(best) < 50) return best[0] - origin - 1;
  }
  return {
    meta,
    offline,
    miami,
    live,
    initial,
    drivers,
    circuit,
    snapshot,
    buffer,
    poll,
    radio,
    moments,
    lapTimes,
    duration,
    compare,
    cornerTime,
  };
}
export type Race = Awaited<ReturnType<typeof loadRace>>;
