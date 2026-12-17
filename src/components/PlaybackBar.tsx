import { useState } from 'react';
import { Pause, Play } from 'lucide-react';
import type { KeyMoment } from '../types/f1';

export interface PlaybackBarProps {
  isPlaying: boolean;
  onTogglePlay: () => void;
  speed: number;
  onChangeSpeed: (speed: number) => void;
  currentTimeSec: number;
  totalDurationSec: number;
  onSeek: (timeSec: number) => void;
  keyMoments: KeyMoment[];
  onJumpToMoment: (moment: KeyMoment) => void;
  currentLap: number;
  totalLaps: number;
}

const SPEEDS = [0.5, 1, 2, 4, 8, 16];

const MOMENT_COLORS: Record<KeyMoment['type'], string> = {
  OVERTAKE: '#38bdf8',
  FLAG: '#ffd600',
  PIT: '#fb923c',
  RADIO: '#a78bfa',
  FASTEST_LAP: '#b84dff',
};

function fmtClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export default function PlaybackBar({
  isPlaying,
  onTogglePlay,
  speed,
  onChangeSpeed,
  currentTimeSec,
  totalDurationSec,
  onSeek,
  keyMoments,
  onJumpToMoment,
  currentLap,
  totalLaps,
}: PlaybackBarProps) {
  const [hovered, setHovered] = useState<KeyMoment | null>(null);
  const safeDuration = totalDurationSec > 0 ? totalDurationSec : 1;

  return (
    <footer
      className="f1-panel"
      style={{
        position: 'absolute',
        left: 14,
        right: 14,
        bottom: 14,
        zIndex: 26,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '8px 12px',
        borderRadius: 6,
      }}
    >
      {/* Play / pause */}
      <button
        type="button"
        onClick={onTogglePlay}
        aria-label={isPlaying ? 'Pause' : 'Play'}
        style={{
          display: 'grid',
          placeItems: 'center',
          width: 32,
          height: 32,
          flexShrink: 0,
          borderRadius: '50%',
          border: 'none',
          cursor: 'pointer',
          background: 'var(--f1-red)',
          color: '#fff',
          boxShadow: '0 0 14px var(--f1-red-glow)',
        }}
      >
        {isPlaying ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" style={{ marginLeft: 2 }} />}
      </button>

      {/* Speed pills */}
      <div style={{ display: 'flex', gap: 2, flexShrink: 0 }}>
        {SPEEDS.map((value) => {
          const active = speed === value;
          return (
            <button
              key={value}
              type="button"
              onClick={() => onChangeSpeed(value)}
              className="font-mono-num"
              style={{
                padding: '3px 6px',
                borderRadius: 3,
                cursor: 'pointer',
                fontSize: 10,
                fontWeight: 700,
                border: `1px solid ${active ? 'rgba(225, 6, 0, 0.6)' : 'var(--border-subtle)'}`,
                background: active ? 'rgba(225, 6, 0, 0.18)' : 'rgba(2, 6, 23, 0.55)',
                color: active ? '#f87171' : '#b0bac8',
              }}
            >
              {value}x
            </button>
          );
        })}
      </div>

      {/* Timeline */}
      <div style={{ flex: 1, minWidth: 45 }}>
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
          <input
            type="range"
            aria-label="Race timeline"
            min={0}
            max={safeDuration}
            step={0.1}
            value={Math.min(currentTimeSec, safeDuration)}
            onChange={(event) => onSeek(Number(event.target.value))}
            style={{
              width: '100%',
              margin: 0,
              cursor: 'pointer',
              accentColor: 'var(--f1-red)',
            }}
          />
        </div>

        {/* Key moment markers */}
        <div style={{ position: 'relative', height: 11, marginTop: 2 }}>
          {keyMoments.map((moment) => {
            const color = MOMENT_COLORS[moment.type];
            const left = Math.min(100, Math.max(0, (moment.timeSec / safeDuration) * 100));
            const isHovered = hovered?.id === moment.id;
            return (
              <div
                key={moment.id}
                style={{
                  position: 'absolute',
                  left: `${left}%`,
                  top: 2,
                  transform: 'translateX(-50%)',
                }}
              >
                <button
                  type="button"
                  aria-label={`${moment.title} at lap ${moment.lap}`}
                  onClick={() => onJumpToMoment(moment)}
                  onMouseEnter={() => setHovered(moment)}
                  onMouseLeave={() => setHovered((current) => (current?.id === moment.id ? null : current))}
                  style={{
                    display: 'block',
                    width: 7,
                    height: 7,
                    padding: 0,
                    border: '1px solid rgba(255, 255, 255, 0.45)',
                    borderRadius: 2,
                    transform: 'rotate(45deg)',
                    background: color,
                    cursor: 'pointer',
                    boxShadow: isHovered ? `0 0 8px ${color}` : `0 0 4px ${color}66`,
                    transition: 'box-shadow 120ms ease',
                  }}
                />

                {isHovered && (
                  <div
                    style={{
                      position: 'absolute',
                      bottom: 14,
                      left: '50%',
                      transform: 'translateX(-50%)',
                      width: 176,
                      padding: '5px 7px',
                      borderRadius: 4,
                      background: 'rgba(11, 15, 23, 0.97)',
                      border: `1px solid ${color}`,
                      boxShadow: '0 8px 20px rgba(0, 0, 0, 0.6)',
                      zIndex: 40,
                      pointerEvents: 'none',
                    }}
                  >
                    <div
                      className="font-display"
                      style={{ fontSize: 10, fontWeight: 800, color, letterSpacing: '0.05em', marginBottom: 1 }}
                    >
                      {moment.type.replace('_', ' ')} · L{moment.lap}
                    </div>
                    <div style={{ fontSize: 10, color: '#e2e8f0', fontWeight: 600 }}>{moment.title}</div>
                    <div style={{ fontSize: 7.5, color: '#94a3b8', lineHeight: 1.35, marginTop: 1 }}>
                      {moment.description}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Clock + lap */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: 1,
          flexShrink: 0,
        }}
      >
        <span className="font-mono-num" style={{ fontSize: 11, fontWeight: 700, color: '#e2e8f0' }}>
          {fmtClock(currentTimeSec)}
          <span style={{ color: '#475569' }}> / {fmtClock(totalDurationSec)}</span>
        </span>
        <span
          className="font-mono-num"
          style={{ fontSize: 8, letterSpacing: '0.1em', color: '#f87171', fontWeight: 700 }}
        >
          LAP {currentLap} / {totalLaps}
        </span>
      </div>
    </footer>
  );
}
