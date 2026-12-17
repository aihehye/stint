// Render the race for a fixed 30 fps timeline, independent of display refresh.
export async function capture(draw, start = 0, venue = 0, end = 960) {
  const shots = [
    [
      [6.8, 63, 'FOLLOW_CAR', 90, 'launch'],
      [22.49, 4, 'ORBIT', 60, 'heli'],
      [15, 1, 'ONBOARD', 60, 'cockpit'],
      [20.94, 1, 'CORNER_CAM', 66, 'pass'],
      [124.81, 4, 'FOLLOW_CAR', 60, 'chase'],
      [45, 24, 'TYRES', 60, 'rubber'],
      [38, 4, 'TYRES', 60, 'rubber'],
      [41, 11, 'TYRES', 60, 'rubber'],
    ],
    [
      [108, 4, 'FOLLOW_CAR', 75, 'safety'],
      [226.8, 4, 'FOLLOW_CAR', 39, 'entry'],
      [236.35, 4, 'FOLLOW_CAR', 105, 'service'],
      [247.35, 4, 'FOLLOW_CAR', 33, 'exit'],
    ],
    [
      [12, 4, 'FOLLOW_CAR', 81, 'launch'],
      [15, 4, 'ORBIT', 111, 'wide'],
    ],
  ][venue];
  let n = [0, 516, 768][venue];
  for (const [at, selected, mode, count, shot] of shots) {
    for (let j = 0; j < count; j++, n++) {
      if (n < start || n >= end) continue;
      const t = at + j / 30;
      const { canvas, focus, states, sc } = draw(t, selected, mode, false, shot, j / (count - 1));
      const meta = JSON.stringify([
        t,
        selected,
        mode,
        focus.position,
        {
          ...focus.telemetry,
          shot,
          sc,
          pack: states.map((d) => [
            d.driverNumber,
            d.worldPos[0],
            d.worldPos[2],
            d.headingRad,
            d.lateralOffset,
            d.pitRoute,
            d.compound,
            d.tyreAgeLaps,
            d.pitStops,
            d.position,
          ]),
          pit: focus.pit,
          compound: focus.compound,
          age: focus.tyreAgeLaps,
          stops: focus.pitStops,
        },
      ]);
      const jpeg = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.94));
      const res = await fetch('http://127.0.0.1:5179/' + n, {
        method: 'POST',
        body: new Blob([meta, '\n', jpeg]),
      });
      if (!res.ok) throw Error('Capture failed at frame ' + n);
      window.frameIndex = n;
    }
  }
  window.frameIndex = 'done';
}
