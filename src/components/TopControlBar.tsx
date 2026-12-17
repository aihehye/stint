import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  MIAMI,
  bearer,
  meetings,
  sessions,
  setAccess,
  type Meeting,
  type Session,
} from '../services/openF1Service';

export default function SessionBrowser({
  choose,
  close,
}: {
  choose: (s?: Session) => void;
  close: () => void;
}) {
  const [year, season] = useState(new Date().getFullYear());
  const [list, setList] = useState<Meeting[]>([]),
    [event, pick] = useState<Meeting>();
  const [rows, setRows] = useState<Session[]>([]);
  const [status, message] = useState(''),
    [reload, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    setList([]);
    setRows([]);
    pick(undefined);
    message('Getting calendar…');
    meetings(year)
      .then((res) => {
        if (!active) return;
        setList(res);
        pick(res.find((m) => m.meeting_name.includes('British')) || res[0]);
        message(res.length ? '' : 'No meetings published for this year.');
      })
      .catch((e) => active && message(e.message));
    return () => {
      active = false;
    };
  }, [year, reload]);
  useEffect(() => {
    if (!event) return;
    let active = true;
    setRows([]);
    message('Getting sessions…');
    sessions(event)
      .then((res) => {
        if (active) {
          setRows(res);
          message(res.length ? '' : 'No sessions published.');
        }
      })
      .catch((e) => active && message(e.message));
    return () => {
      active = false;
    };
  }, [event]);
  return (
    <div className="shade" onClick={close}>
      <section className="browser" onClick={(e) => e.stopPropagation()}>
        <div className="row">
          <h2>Session archive</h2>
          <button onClick={close} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <button className="cache" onClick={() => choose()}>
          British GP 2024 · Opening laps <strong>OFFLINE</strong>
        </button>
        <button className="cache" onClick={() => choose(MIAMI)}>
          Miami 2024 · Safety car & pits <strong>OFFLINE</strong>
        </button>
        <div className="row">
          <label>
            SEASON
            <input
              aria-label="Season"
              type="number"
              min={2023}
              max={9999}
              value={year}
              onChange={(e) => season(+e.target.value)}
            />
          </label>
          <label style={{ flex: 1 }}>
            GRAND PRIX
            <select
              aria-label="Grand Prix"
              value={event?.meeting_key || ''}
              onChange={(e) => pick(list.find((m) => m.meeting_key === +e.target.value))}
            >
              {list.map((m) => (
                <option key={m.meeting_key} value={m.meeting_key}>
                  {m.meeting_name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {status && <p>{status}</p>}
        {rows.map((s) => {
          const future = Date.parse(s.date_start) > Date.now(),
            live = !future && Date.parse(s.date_end) > Date.now();
          return (
            <button
              className="session"
              key={s.session_key}
              disabled={s.is_cancelled || future}
              onClick={() => choose(s)}
            >
              <span>{s.session_name}</span>
              <small>
                {new Date(s.date_start).toLocaleDateString('en-GB', { month: 'short', day: 'numeric' })}
              </small>
              <strong>
                {s.is_cancelled ? 'Cancelled' : future ? 'Scheduled' : live ? 'Live' : 'Replay'}
              </strong>
            </button>
          );
        })}
        <details>
          <summary>OpenF1 live access</summary>
          <p>Live data may require a subscription. Your token stays in this tab's memory.</p>
          <input
            type="password"
            autoComplete="off"
            defaultValue={bearer}
            placeholder="Access token"
            onChange={(e) => setAccess(e.target.value)}
          />
          <button onClick={() => refresh(reload + 1)}>Refresh</button>
        </details>
      </section>
    </div>
  );
}
