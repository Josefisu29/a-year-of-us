import { useEffect, useRef, useState } from 'react';
import type { AnimationRenderProps } from '../core/types';
import { resolveParticleBudget } from '../core/AnimationRegistry';
import { useManagedCanvas } from '../core/useManagedCanvas';

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

function usePreviousValue<T>(val: T): T {
  const ref = useRef<T>(val);
  const prev = ref.current;
  useEffect(() => {
    ref.current = val;
  }, [val]);
  return prev;
}

/* ============================================================================
   01. GRAND FLIP CLOCK
   ============================================================================ */
function FlipUnit({
  value,
  label,
  accent,
  primary,
  reduced,
}: {
  value: string;
  label: string;
  accent: string;
  primary: string;
  reduced: boolean;
}) {
  const prev = usePreviousValue(value);
  const [flipKey, setFlipKey] = useState(0);

  useEffect(() => {
    if (prev !== value) setFlipKey(k => k + 1);
  }, [prev, value]);

  return (
    <div className="ca-flip-unit">
      <div
        className={`ca-flip-card ${reduced ? 'is-reduced' : ''}`}
        style={{ background: primary, borderColor: `${accent}55` }}
      >
        <div className="ca-flip-half ca-flip-top">
          <span>{value}</span>
        </div>
        <div className="ca-flip-half ca-flip-bottom">
          <span>{value}</span>
        </div>
        {!reduced && flipKey > 0 && (
          <div key={flipKey} className="ca-flip-flap" style={{ background: primary }}>
            <span>{value}</span>
          </div>
        )}
        <div className="ca-flip-hinge" aria-hidden="true" />
      </div>
      <span className="ca-unit-label" style={{ color: accent }}>
        {label}
      </span>
    </div>
  );
}

export function GrandFlipClockAnimation({
  displayNumbers,
  config,
  motionPreference,
  paused,
  compact,
}: AnimationRenderProps) {
  const reduced = paused || motionPreference !== 'full';
  const units = [
    { label: 'Days', value: String(displayNumbers.days) },
    { label: 'Hours', value: pad2(displayNumbers.hours) },
    { label: 'Minutes', value: pad2(displayNumbers.minutes) },
    { label: 'Seconds', value: pad2(displayNumbers.seconds) },
  ];
  return (
    <div
      className={`ca-mechanic-wrap ca-grand-flip ${compact ? 'is-compact' : ''}`}
      data-animation-id="01-grand-flip-clock"
      aria-label="Grand Flip Clock countdown"
    >
      <div className="ca-flip-grid">
        {units.map(u => (
          <FlipUnit
            key={u.label}
            value={u.value}
            label={u.label}
            accent={config.accentColor}
            primary={config.primaryColor}
            reduced={reduced}
          />
        ))}
      </div>
    </div>
  );
}

/* ============================================================================
   02. SPLIT-FLAP COUNTDOWN
   ============================================================================ */
function SplitFlapChar({
  char,
  accent,
  primary,
  reduced,
}: {
  char: string;
  accent: string;
  primary: string;
  reduced: boolean;
}) {
  const prev = usePreviousValue(char);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (prev !== char) setTick(t => t + 1);
  }, [prev, char]);

  return (
    <span
      key={reduced ? 'static' : tick}
      className={`ca-split-char ${!reduced && tick > 0 ? 'is-turning' : ''}`}
      style={{ background: primary, borderColor: `${accent}44` }}
    >
      <span className="ca-split-char-text">{char}</span>
      <span className="ca-split-rivet left" aria-hidden="true" />
      <span className="ca-split-rivet right" aria-hidden="true" />
      <span className="ca-split-seam" aria-hidden="true" />
    </span>
  );
}

export function SplitFlapCountdownAnimation({
  displayNumbers,
  config,
  motionPreference,
  paused,
  compact,
}: AnimationRenderProps) {
  const reduced = paused || motionPreference !== 'full';
  const groups = [
    { label: 'DAYS', chars: String(displayNumbers.days).padStart(2, '0').split('') },
    { label: 'HRS', chars: pad2(displayNumbers.hours).split('') },
    { label: 'MIN', chars: pad2(displayNumbers.minutes).split('') },
    { label: 'SEC', chars: pad2(displayNumbers.seconds).split('') },
  ];

  return (
    <div
      className={`ca-mechanic-wrap ca-split-flap ${compact ? 'is-compact' : ''}`}
      data-animation-id="02-split-flap-countdown"
      aria-label="Split-Flap Countdown"
    >
      <div className="ca-split-board">
        {groups.map(g => (
          <div key={g.label} className="ca-split-group">
            <div className="ca-split-chars">
              {g.chars.map((ch, idx) => (
                <SplitFlapChar
                  key={`${g.label}-${idx}`}
                  char={ch}
                  accent={config.accentColor}
                  primary={config.primaryColor}
                  reduced={reduced}
                />
              ))}
            </div>
            <span className="ca-unit-label" style={{ color: config.accentColor }}>
              {g.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ============================================================================
   03. 3D CUBE COUNTDOWN
   ============================================================================ */
function CubeDigit({
  value,
  label,
  primary,
  secondary,
  accent,
  reduced,
}: {
  value: string;
  label: string;
  primary: string;
  secondary: string;
  accent: string;
  reduced: boolean;
}) {
  const prev = usePreviousValue(value);
  const [rotStep, setRotStep] = useState(0);

  useEffect(() => {
    if (prev !== value && !reduced) {
      setRotStep(s => s + 1);
    }
  }, [prev, value, reduced]);

  const angle = reduced ? 0 : rotStep * 90;

  return (
    <div className="ca-cube-unit">
      <div className="ca-cube-scene">
        <div
          className="ca-cube-body"
          style={{
            transform: `rotateX(${-angle}deg)`,
            transition: reduced ? 'none' : 'transform 0.65s cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {[0, 1, 2, 3].map(faceIdx => {
            const faceVal = faceIdx === rotStep % 4 ? value : prev;
            return (
              <div
                key={faceIdx}
                className={`ca-cube-face ca-cube-face-${faceIdx}`}
                style={{
                  background: faceIdx % 2 === 0 ? primary : secondary,
                  borderColor: `${accent}55`,
                }}
              >
                <span>{faceVal}</span>
              </div>
            );
          })}
        </div>
      </div>
      <span className="ca-unit-label" style={{ color: accent }}>
        {label}
      </span>
    </div>
  );
}

export function Cube3DCountdownAnimation({
  displayNumbers,
  config,
  motionPreference,
  paused,
  compact,
}: AnimationRenderProps) {
  const reduced = paused || motionPreference !== 'full';
  const units = [
    { label: 'Days', value: String(displayNumbers.days) },
    { label: 'Hours', value: pad2(displayNumbers.hours) },
    { label: 'Min', value: pad2(displayNumbers.minutes) },
    { label: 'Sec', value: pad2(displayNumbers.seconds) },
  ];

  return (
    <div
      className={`ca-mechanic-wrap ca-cube-countdown ${compact ? 'is-compact' : ''}`}
      data-animation-id="03-3d-cube-countdown"
      aria-label="3D Cube Countdown"
    >
      <div className="ca-cube-grid">
        {units.map(u => (
          <CubeDigit
            key={u.label}
            value={u.value}
            label={u.label}
            primary={config.primaryColor}
            secondary={config.secondaryColor}
            accent={config.accentColor}
            reduced={reduced}
          />
        ))}
      </div>
    </div>
  );
}

/* ============================================================================
   04. MIDNIGHT CLOCK SWEEP
   ============================================================================ */
export function MidnightClockSweepAnimation({
  displayNumbers,
  config,
  motionPreference,
  paused,
  seekProgress,
  compact,
}: AnimationRenderProps) {
  const reduced = paused || motionPreference !== 'full';
  // Remaining time approaches 12:00:00 (0 degrees = midnight)
  const totalSec =
    typeof seekProgress === 'number'
      ? Math.round((1 - seekProgress) * 60)
      : displayNumbers.seconds;
  const secAngle = (360 - ((totalSec % 60) / 60) * 360) % 360;
  const minAngle = (360 - (((displayNumbers.minutes % 60) + totalSec / 60) / 60) * 360) % 360;
  const hourAngle = (360 - (((displayNumbers.hours % 12) + displayNumbers.minutes / 60) / 12) * 360) % 360;

  return (
    <div
      className={`ca-mechanic-wrap ca-clock-sweep ${compact ? 'is-compact' : ''}`}
      data-animation-id="04-midnight-clock-sweep"
      aria-label="Midnight Clock Sweep analogue dial"
    >
      <div className="ca-clock-sweep-layout">
        <svg viewBox="0 0 220 220" className="ca-clock-svg" role="img" aria-label="Analogue midnight countdown clock">
          <defs>
            <radialGradient id="caClockFaceGrad" cx="50%" cy="40%" r="60%">
              <stop offset="0%" stopColor={config.secondaryColor} stopOpacity="0.92" />
              <stop offset="100%" stopColor={config.primaryColor} stopOpacity="0.98" />
            </radialGradient>
          </defs>
          <circle cx="110" cy="110" r="102" fill="url(#caClockFaceGrad)" stroke={config.accentColor} strokeWidth="2" strokeOpacity="0.65" />
          <circle cx="110" cy="110" r="90" fill="none" stroke={config.accentColor} strokeWidth="0.8" strokeOpacity="0.32" strokeDasharray="3 4" />
          <circle cx="110" cy="110" r="64" fill="none" stroke="#ffffff" strokeWidth="0.6" strokeOpacity="0.16" />

          {Array.from({ length: 60 }).map((_, i) => {
            const isMajor = i % 5 === 0;
            const angle = (i * 6 * Math.PI) / 180;
            const r1 = isMajor ? 82 : 88;
            const r2 = 95;
            return (
              <line
                key={i}
                x1={110 + Math.sin(angle) * r1}
                y1={110 - Math.cos(angle) * r1}
                x2={110 + Math.sin(angle) * r2}
                y2={110 - Math.cos(angle) * r2}
                stroke={isMajor ? config.accentColor : '#ffffff'}
                strokeWidth={isMajor ? 2.2 : 0.9}
                strokeOpacity={isMajor ? 0.95 : 0.35}
                strokeLinecap="round"
              />
            );
          })}

          <text x="110" y="34" textAnchor="middle" fill={config.accentColor} fontSize="12" fontFamily="Georgia, serif" fontWeight="700">
            XII
          </text>
          <text x="188" y="114" textAnchor="middle" fill="#ffffff" fillOpacity="0.7" fontSize="10" fontFamily="Georgia, serif">
            III
          </text>
          <text x="110" y="194" textAnchor="middle" fill="#ffffff" fillOpacity="0.7" fontSize="10" fontFamily="Georgia, serif">
            VI
          </text>
          <text x="32" y="114" textAnchor="middle" fill="#ffffff" fillOpacity="0.7" fontSize="10" fontFamily="Georgia, serif">
            IX
          </text>

          {/* Hour hand */}
          <g
            style={{
              transform: `rotate(${hourAngle}deg)`,
              transformOrigin: '110px 110px',
              transition: reduced ? 'none' : 'transform 0.6s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <line x1="110" y1="116" x2="110" y2="64" stroke="#fffaf0" strokeWidth="4" strokeLinecap="round" />
          </g>
          {/* Minute hand */}
          <g
            style={{
              transform: `rotate(${minAngle}deg)`,
              transformOrigin: '110px 110px',
              transition: reduced ? 'none' : 'transform 0.5s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <line x1="110" y1="118" x2="110" y2="44" stroke={config.accentColor} strokeWidth="2.8" strokeLinecap="round" />
          </g>
          {/* Second hand */}
          <g
            style={{
              transform: `rotate(${secAngle}deg)`,
              transformOrigin: '110px 110px',
              transition: reduced ? 'none' : 'transform 0.25s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <line x1="110" y1="126" x2="110" y2="30" stroke="#f6e0b3" strokeWidth="1.4" strokeLinecap="round" />
          </g>
          <circle cx="110" cy="110" r="5.5" fill={config.accentColor} />
          <circle cx="110" cy="110" r="2.2" fill={config.primaryColor} />
        </svg>

        {config.showDigitalTimer !== false && (
          <div className="ca-clock-readout">
            <span className="ca-clock-digits">
              {displayNumbers.days}d · {pad2(displayNumbers.hours)}:{pad2(displayNumbers.minutes)}:{pad2(displayNumbers.seconds)}
            </span>
            <span className="ca-unit-label" style={{ color: config.accentColor }}>
              SYNCHRONISED TO TARGET MIDNIGHT
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   05. INFINITE COUNTDOWN RINGS
   ============================================================================ */
export function InfiniteCountdownRingsAnimation({
  displayNumbers,
  config,
  motionPreference,
  paused,
  compact,
}: AnimationRenderProps) {
  const reduced = paused || motionPreference !== 'full';
  const rings = [
    { label: 'Days', value: String(displayNumbers.days), ratio: Math.min(1, (displayNumbers.days % 365) / 365 || 0.15) },
    { label: 'Hours', value: pad2(displayNumbers.hours), ratio: displayNumbers.hours / 24 },
    { label: 'Minutes', value: pad2(displayNumbers.minutes), ratio: displayNumbers.minutes / 60 },
    { label: 'Seconds', value: pad2(displayNumbers.seconds), ratio: displayNumbers.seconds / 60 },
  ];
  const r = 42;
  const circ = 2 * Math.PI * r;

  return (
    <div
      className={`ca-mechanic-wrap ca-rings-wrap ${compact ? 'is-compact' : ''}`}
      data-animation-id="05-infinite-countdown-rings"
      aria-label="Infinite Countdown Rings"
    >
      <div className="ca-rings-grid">
        {rings.map((ring, idx) => {
          const offset = circ * (1 - Math.max(0.04, ring.ratio));
          return (
            <div key={ring.label} className="ca-ring-item">
              <svg viewBox="0 0 100 100" className="ca-ring-svg">
                <circle
                  cx="50"
                  cy="50"
                  r={r}
                  fill="rgba(10,18,15,0.45)"
                  stroke="rgba(255,255,255,0.14)"
                  strokeWidth="5"
                />
                <circle
                  cx="50"
                  cy="50"
                  r={r - 7}
                  fill="none"
                  stroke={config.accentColor}
                  strokeOpacity="0.22"
                  strokeWidth="1"
                  strokeDasharray="2 4"
                />
                <circle
                  cx="50"
                  cy="50"
                  r={r}
                  fill="none"
                  stroke={idx % 2 === 0 ? config.accentColor : '#f7f1e3'}
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray={circ}
                  strokeDashoffset={offset}
                  transform="rotate(-90 50 50)"
                  style={{
                    transition: reduced ? 'none' : 'stroke-dashoffset 0.55s cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                />
                <text
                  x="50"
                  y="54"
                  textAnchor="middle"
                  fill="#ffffff"
                  fontFamily="Georgia, serif"
                  fontWeight="700"
                  fontSize="22"
                  className="ca-svg-tabular"
                >
                  {ring.value}
                </text>
              </svg>
              <span className="ca-unit-label" style={{ color: config.accentColor }}>
                {ring.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
   06. GOLDEN HOURGLASS
   ============================================================================ */
export function GoldenHourglassAnimation({
  snapshot,
  displayNumbers,
  config,
  performanceProfile,
  motionPreference,
  paused,
  seekProgress,
  compact,
}: AnimationRenderProps) {
  const progress =
    typeof seekProgress === 'number'
      ? seekProgress
      : Math.max(0.08, Math.min(0.94, (snapshot.progressPercent || 25) / 100));

  const grainsRef = useRef<{ x: number; y: number; vy: number; r: number }[]>([]);

  const canvasRef = useManagedCanvas({
    paused,
    motionPreference,
    performanceProfile,
    seekProgress,
    deps: [config.accentColor, config.density, config.speed, compact],
    onInit: (w, h) => {
      const count = resolveParticleBudget(42, config.density, performanceProfile, compact);
      grainsRef.current = Array.from({ length: count }, (_, i) => ({
        x: w / 2 + ((i % 7) - 3) * 1.1,
        y: h * 0.48 + (i / count) * (h * 0.42),
        vy: 38 + (i % 5) * 14,
        r: 1.1 + (i % 3) * 0.45,
      }));
    },
    onDraw: ({ ctx, width, height, deltaSec, isStaticFrame }) => {
      ctx.clearRect(0, 0, width, height);
      const cx = width / 2;
      const neckY = height * 0.5;
      const bottomY = height * 0.88;

      // Central shimmering sand stream
      ctx.strokeStyle = config.accentColor;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, neckY);
      ctx.lineTo(cx, bottomY - height * 0.1 * progress);
      ctx.stroke();

      // Falling sand grains
      ctx.fillStyle = '#fff3d1';
      for (const g of grainsRef.current) {
        if (!isStaticFrame) {
          g.y += g.vy * config.speed * deltaSec;
          if (g.y > bottomY - height * 0.08 * progress) {
            g.y = neckY + Math.random() * 6;
            g.x = cx + (Math.random() - 0.5) * 4;
          }
        }
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
  });

  const upperFillH = Math.round(48 * (1 - progress));
  const lowerFillH = Math.round(48 * progress);

  return (
    <div
      className={`ca-mechanic-wrap ca-hourglass-wrap ${compact ? 'is-compact' : ''}`}
      data-animation-id="06-golden-hourglass"
      aria-label="Golden Hourglass countdown"
    >
      <div className="ca-hourglass-stage">
        <div className="ca-hourglass-frame">
          <svg viewBox="0 0 140 180" className="ca-hourglass-svg" aria-hidden="true">
            <defs>
              <linearGradient id="caSandGold" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#fff1c7" />
                <stop offset="55%" stopColor={config.accentColor} />
                <stop offset="100%" stopColor="#a8772e" />
              </linearGradient>
              <clipPath id="caUpperBulb">
                <path d="M 32 24 L 108 24 C 108 62 78 78 70 90 C 62 78 32 62 32 24 Z" />
              </clipPath>
              <clipPath id="caLowerBulb">
                <path d="M 70 90 C 78 102 108 118 108 156 L 32 156 C 32 118 62 102 70 90 Z" />
              </clipPath>
            </defs>

            {/* Brass top and bottom caps */}
            <rect x="20" y="14" width="100" height="8" rx="4" fill={config.accentColor} />
            <rect x="20" y="158" width="100" height="8" rx="4" fill={config.accentColor} />
            <line x1="28" y1="22" x2="28" y2="158" stroke={config.accentColor} strokeWidth="2" strokeOpacity="0.45" />
            <line x1="112" y1="22" x2="112" y2="158" stroke={config.accentColor} strokeWidth="2" strokeOpacity="0.45" />

            {/* Sand levels */}
            <g clipPath="url(#caUpperBulb)">
              <rect x="28" y={88 - upperFillH} width="84" height={upperFillH + 4} fill="url(#caSandGold)" />
            </g>
            <g clipPath="url(#caLowerBulb)">
              <path
                d={`M 28 158 L 28 ${156 - lowerFillH * 0.45} Q 70 ${156 - lowerFillH * 1.25} 112 ${156 - lowerFillH * 0.45} L 112 158 Z`}
                fill="url(#caSandGold)"
              />
            </g>

            {/* Glass outline */}
            <path
              d="M 32 24 L 108 24 C 108 62 78 78 70 90 C 78 102 108 118 108 156 L 32 156 C 32 118 62 102 70 90 C 62 78 32 62 32 24 Z"
              fill="rgba(255,255,255,0.06)"
              stroke="#fff7e2"
              strokeWidth="1.6"
              strokeOpacity="0.55"
            />
          </svg>
          <canvas ref={canvasRef} className="ca-hourglass-canvas" aria-hidden="true" />
        </div>

        {config.showDigitalTimer !== false && (
          <div className="ca-hourglass-readout">
            <span className="ca-clock-digits">
              {displayNumbers.days}d {pad2(displayNumbers.hours)}h {pad2(displayNumbers.minutes)}m {pad2(displayNumbers.seconds)}s
            </span>
            <span className="ca-unit-label" style={{ color: config.accentColor }}>
              {Math.round(progress * 100)}% OF JOURNEY COMPLETE
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
