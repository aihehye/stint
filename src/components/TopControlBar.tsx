import type { ChangeEvent, CSSProperties } from 'react';
import { Activity, Car, LayoutGrid, Loader2, Orbit, Video } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { CameraMode, CircuitCorner, RaceSessionMeta } from '../types/f1';

export interface TopControlBarProps {
  cameraMode: CameraMode;
  onCameraModeChange: (mode: CameraMode) => void;
  corners: CircuitCorner[];
  selectedCornerNumber: number;
  onSelectCorner: (cornerNumber: number) => void;
  sessions: RaceSessionMeta[];
  activeSession: RaceSessionMeta;
  onSelectSession: (sessionKey: number | 'preloaded') => void;
  loadingSession: boolean;
  realRadioCount: number;
  showAnalysisPanel: boolean;
  onToggleAnalysisPanel: () => void;
}

const CAMERA_MODES: { mode: CameraMode; label: string; Icon: LucideIcon }[] = [
  { mode: 'TOP_DOWN', label: 'TOP-DOWN', Icon: LayoutGrid },
  { mode: 'ORBIT', label: '3D ORBIT', Icon: Orbit },
  { mode: 'FOLLOW_CAR', label: 'FOLLOW CAR', Icon: Car },
  { mode: 'CORNER_CAM', label: 'CORNER CAM', Icon: Video },
];

const selectStyle: CSSProperties = {
  appearance: 'none',
  WebkitAppearance: 'none',
  background: 'rgba(2, 6, 23, 0.72)',
  color: '#e2e8f0',
  border: '1px solid var(--border-subtle)',
  borderRadius: 4,
  padding: '5px 22px 5px 8px',
  fontFamily: 'var(--font-display)',
  fontSize: 10,
  fontWeight: 700,
  letterSpacing: '0.04em',
  cursor: 'pointer',
  colorScheme: 'dark',
  maxWidth: 220,
};

export default function TopControlBar({
  cameraMode,
  onCameraModeChange,
  corners,
  selectedCornerNumber,
  onSelectCorner,
  sessions,
  activeSession,
  onSelectSession,
  loadingSession,
  realRadioCount,
  showAnalysisPanel,
  onToggleAnalysisPanel,
}: TopControlBarProps) {
  const isOpenF1 = activeSession.source === 'openf1';

  const handleSessionChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const value = event.target.value;
    onSelectSession(value === 'preloaded' ? 'preloaded' : Number(value));
  };

  return (
    <header
      className="f1-panel"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 25,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        padding: '8px 14px',
        borderRadius: 0,
        border: 'none',
        borderBottom: '1px solid var(--border-subtle)',
      }}
    >
      {/* Left cluster: branding + session */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
          <span
            className="font-display"
            style={{
              fontStyle: 'italic',
              fontWeight: 900,
              fontSize: 14,
              letterSpacing: '-0.06em',
              padding: '2px 7px 2px 6px',
              borderRadius: 3,
              background: 'var(--f1-red)',
              color: '#fff',
              boxShadow: '0 0 12px var(--f1-red-glow)',
            }}
          >
            F1
          </span>
          <span
            className="font-display"
            style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.16em', color: '#f1f5f9' }}
          >
            PIT-WALL
          </span>
        </div>

        <div style={{ width: 1, height: 20, background: 'var(--border-subtle)', flexShrink: 0 }} />

        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', minWidth: 0 }}>
          <select
            aria-label="Race session"
            value={activeSession.sessionKey === 'preloaded' ? 'preloaded' : String(activeSession.sessionKey)}
            onChange={handleSessionChange}
            style={{ ...selectStyle, paddingRight: 24 }}
          >
            {sessions.map((session) => (
              <option key={String(session.sessionKey)} value={String(session.sessionKey)}>
                {session.source === 'preloaded'
                  ? `Preloaded · ${session.label}`
                  : `${session.year} ${session.meetingName} · ${session.label}`}
              </option>
            ))}
          </select>
          <span
            style={{
              position: 'absolute',
              right: 6,
              display: 'flex',
              pointerEvents: 'none',
              color: '#64748b',
            }}
          >
            {loadingSession ? (
              <Loader2 size={11} className="animate-flag-pulse" />
            ) : (
              <svg width="9" height="9" viewBox="0 0 10 10" fill="none" aria-hidden>
                <path d="M1 3l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            )}
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '3px 8px',
            borderRadius: 999,
            border: '1px solid var(--border-subtle)',
            background: 'rgba(2, 6, 23, 0.55)',
            flexShrink: 0,
          }}
        >
          <span
            className={isOpenF1 && activeSession.isLive ? 'animate-flag-pulse' : undefined}
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: isOpenF1 ? '#22c55e' : '#64748b',
              boxShadow: isOpenF1 ? '0 0 8px rgba(34, 197, 94, 0.9)' : 'none',
            }}
          />
          <span
            className="font-mono-num"
            style={{ fontSize: 9, letterSpacing: '0.08em', color: '#94a3b8', whiteSpace: 'nowrap' }}
          >
            {isOpenF1 ? 'OPENF1' : 'SIM'} · {realRadioCount} RADIO
          </span>
        </div>
      </div>

      {/* Right cluster: cameras + corner + analysis */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div
          style={{
            display: 'flex',
            gap: 2,
            padding: 2,
            borderRadius: 6,
            background: 'rgba(2, 6, 23, 0.6)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          {CAMERA_MODES.map(({ mode, label, Icon }) => {
            const active = cameraMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => onCameraModeChange(mode)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '5px 8px',
                  borderRadius: 4,
                  border: 'none',
                  cursor: 'pointer',
                  background: active ? 'rgba(225, 6, 0, 0.18)' : 'transparent',
                  color: active ? '#f87171' : '#94a3b8',
                  fontSize: 9,
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  fontFamily: 'var(--font-display)',
                  whiteSpace: 'nowrap',
                  transition: 'background 120ms ease, color 120ms ease',
                }}
              >
                <Icon size={12} />
                {label}
              </button>
            );
          })}
        </div>

        {cameraMode === 'CORNER_CAM' && (
          <select
            aria-label="Corner camera"
            value={selectedCornerNumber}
            onChange={(event) => onSelectCorner(Number(event.target.value))}
            style={{ ...selectStyle, maxWidth: 150 }}
          >
            {corners.map((corner) => (
              <option key={corner.number} value={corner.number}>
                T{corner.number} · {corner.name}
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          onClick={onToggleAnalysisPanel}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 10px',
            borderRadius: 5,
            cursor: 'pointer',
            fontFamily: 'var(--font-display)',
            fontSize: 9,
            fontWeight: 800,
            letterSpacing: '0.08em',
            whiteSpace: 'nowrap',
            background: showAnalysisPanel ? 'rgba(225, 6, 0, 0.18)' : 'rgba(2, 6, 23, 0.6)',
            border: `1px solid ${showAnalysisPanel ? 'rgba(225, 6, 0, 0.65)' : 'var(--border-subtle)'}`,
            color: showAnalysisPanel ? '#f87171' : '#94a3b8',
            transition: 'background 120ms ease, color 120ms ease, border-color 120ms ease',
          }}
        >
          <Activity size={13} />
          CIRCUIT ANALYSIS
        </button>
      </div>
    </header>
  );
}
