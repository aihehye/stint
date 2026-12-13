import { AlertOctagon, AlertTriangle, Car, Flag } from 'lucide-react';
import type { TrackFlag } from '../types/f1';
import { FLAG_META } from '../types/f1';

export interface FlagBannerProps {
  flag: TrackFlag;
  message: string;
  lap: number;
  totalLaps: number;
}

const CAUTION_FLAGS: TrackFlag[] = ['YELLOW', 'DOUBLE_YELLOW', 'VSC', 'SAFETY_CAR', 'RED'];

export default function FlagBanner({ flag, message, lap, totalLaps }: FlagBannerProps) {
  const meta = FLAG_META[flag];
  const caution = CAUTION_FLAGS.includes(flag);
  const chequered = flag === 'CHECKERED';
  const Icon =
    flag === 'RED'
      ? AlertOctagon
      : flag === 'SAFETY_CAR'
        ? Car
        : flag === 'GREEN' || chequered
          ? Flag
          : AlertTriangle;

  return (
    <div
      style={{
        position: 'absolute',
        top: 70,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 30,
        pointerEvents: 'none',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 4,
      }}
    >
      <div
        style={{
          fontSize: 8,
          letterSpacing: '0.24em',
          fontWeight: 700,
          color: '#64748b',
          textTransform: 'uppercase',
        }}
      >
        Race Control
      </div>
      <div
        className={caution ? 'animate-flag-pulse' : undefined}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '6px 12px',
          borderRadius: 4,
          background: meta.bg,
          border: `1px solid ${meta.border}`,
          color: meta.fg,
          boxShadow: caution
            ? `0 0 26px ${meta.border}66, 0 8px 24px rgba(0,0,0,0.5)`
            : '0 8px 24px rgba(0,0,0,0.5)',
          whiteSpace: 'nowrap',
        }}
      >
        <span
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 22,
            height: 20,
            borderRadius: 3,
            background: chequered ? undefined : meta.border,
            backgroundImage: chequered
              ? 'repeating-conic-gradient(#f8fafc 0% 25%, #0f172a 0% 50%)'
              : undefined,
            backgroundSize: chequered ? '6px 6px' : undefined,
            color: '#0b0f17',
            flexShrink: 0,
          }}
        >
          <Icon size={13} strokeWidth={2.6} />
        </span>

        <span
          className="font-display"
          style={{
            fontSize: 13,
            fontWeight: 800,
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
          }}
        >
          {meta.label}
        </span>

        {message && (
          <>
            <span style={{ width: 1, height: 14, background: meta.border, opacity: 0.5 }} />
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: '0.03em',
                maxWidth: 360,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {message}
            </span>
          </>
        )}

        <span style={{ width: 1, height: 14, background: meta.border, opacity: 0.5 }} />
        <span className="font-mono-num" style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.02em' }}>
          LAP {lap} / {totalLaps}
        </span>
      </div>
    </div>
  );
}
