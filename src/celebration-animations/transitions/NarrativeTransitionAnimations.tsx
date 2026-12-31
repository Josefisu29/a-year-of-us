import type { AnimationRenderProps } from '../core/types';
import { getZonedWallClock } from '../../lib/countdowns/timezoneService';

/* ============================================================================
   25. CALENDAR PAGE TRANSFORMATION
   ============================================================================ */
export function CalendarPageTransformationAnimation({
  event,
  snapshot,
  config,
  motionPreference,
  paused,
  compact,
}: AnimationRenderProps) {
  const reduced = paused || motionPreference !== 'full';
  const zoned = Number.isFinite(snapshot.targetInstantMs)
    ? getZonedWallClock(snapshot.targetInstantMs, snapshot.effectiveTimeZone)
    : null;
  const monthNames = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const monthLabel = zoned ? monthNames[zoned.month - 1] : 'CELEBRATION';
  const dayNum = zoned ? zoned.day : 1;
  const prevDay = dayNum > 1 ? dayNum - 1 : 31;


  return (
    <div
      className={`ca-mechanic-wrap ca-calendar-transform ${compact ? 'is-compact' : ''} ${reduced ? 'is-reduced' : ''}`}
      data-animation-id="25-calendar-page-transformation"
      aria-label="Calendar Page Transformation"
    >
      <div className="ca-cal-stack">
        {/* New Celebration Date Page underneath */}
        <div className="ca-cal-page ca-cal-under" style={{ background: config.primaryColor }}>
          <div className="ca-cal-header" style={{ background: config.secondaryColor }}>
            {monthLabel}
          </div>
          <div className="ca-cal-day">{dayNum}</div>
          <div className="ca-cal-event-name">{event.title}</div>
        </div>

        {/* Outgoing Eve Page turning cleanly away */}
        {!reduced && (
          <div
            className="ca-cal-page ca-cal-over"
            style={{
              background: config.primaryColor,
              animationDuration: `${(3.6 / Math.max(0.5, config.speed)).toFixed(1)}s`,
            }}
            aria-hidden="true"
          >
            <div className="ca-cal-header" style={{ background: config.secondaryColor }}>
              EVE
            </div>
            <div className="ca-cal-day">{prevDay}</div>
            <div className="ca-cal-event-name">Almost here…</div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   26. MAGICAL GIFT REVEAL
   ============================================================================ */
export function MagicalGiftRevealAnimation({
  event,
  storyMessage,
  config,
  motionPreference,
  paused,
  compact,
}: AnimationRenderProps) {
  const reduced = paused || motionPreference !== 'full';
  const dur = `${(4.2 / Math.max(0.5, config.speed)).toFixed(1)}s`;

  return (
    <div
      className={`ca-mechanic-wrap ca-gift-reveal ${compact ? 'is-compact' : ''} ${reduced ? 'is-reduced' : ''}`}
      data-animation-id="26-magical-gift-reveal"
      aria-label="Magical Gift Reveal"
    >
      <div className="ca-gift-scene">
        <div
          className="ca-gift-glow"
          style={{
            background: `radial-gradient(circle, ${config.accentColor}99 0%, transparent 70%)`,
            animationDuration: dur,
          }}
          aria-hidden="true"
        />
        <div className="ca-gift-message" style={{ animationDuration: dur }}>
          <span className="ca-unit-label" style={{ color: config.accentColor }}>
            UNWRAPPED FOR YOU
          </span>
          <strong>{event.afterglow.greetingHeadline || storyMessage.headline}</strong>
        </div>

        <svg viewBox="0 0 180 140" className="ca-gift-svg" aria-hidden="true">
          {/* Box Base */}
          <rect x="34" y="64" width="112" height="66" rx="8" fill={config.primaryColor} stroke={config.accentColor} strokeWidth="1.5" />
          <rect x="82" y="64" width="16" height="66" fill={config.secondaryColor} />
          {/* Animated Lid */}
          <g className="ca-gift-lid" style={reduced ? undefined : { animationDuration: dur }}>
            <rect x="26" y="42" width="128" height="24" rx="6" fill={config.primaryColor} stroke={config.accentColor} strokeWidth="1.5" />
            <rect x="82" y="42" width="16" height="24" fill={config.secondaryColor} />
            {/* Bow */}
            <path d="M90 42 C72 18 52 24 66 42 Z" fill={config.accentColor} />
            <path d="M90 42 C108 18 128 24 114 42 Z" fill={config.accentColor} />
            <circle cx="90" cy="40" r="6" fill={config.secondaryColor} />
          </g>
        </svg>
      </div>
    </div>
  );
}

/* ============================================================================
   27. LOVE LETTER UNFOLD
   ============================================================================ */
export function LoveLetterUnfoldAnimation({
  event,
  storyMessage,
  config,
  motionPreference,
  paused,
  compact,
}: AnimationRenderProps) {
  const reduced = paused || motionPreference !== 'full';
  const dur = `${(4.5 / Math.max(0.5, config.speed)).toFixed(1)}s`;
  const noteText =
    event.personalMessage ||
    event.afterglow.celebrationMessage ||
    storyMessage.body;

  return (
    <div
      className={`ca-mechanic-wrap ca-love-letter ${compact ? 'is-compact' : ''} ${reduced ? 'is-reduced' : ''}`}
      data-animation-id="27-love-letter-unfold"
      aria-label="Love Letter Unfold"
    >
      <div className="ca-envelope">
        <div
          className="ca-letter-sheet"
          style={{
            background: config.primaryColor,
            animationDuration: dur,
          }}
        >
          <span className="ca-letter-kicker" style={{ color: config.secondaryColor }}>
            A NOTE FOR {event.title.toUpperCase().slice(0, 22)}
          </span>
          <p className="ca-letter-copy">{noteText.slice(0, compact ? 70 : 150)}</p>
        </div>

        <div className="ca-envelope-back" style={{ background: config.secondaryColor }} aria-hidden="true" />
        <div
          className="ca-envelope-flap"
          style={{
            borderTopColor: config.secondaryColor,
            animationDuration: dur,
          }}
          aria-hidden="true"
        />
        <div className="ca-envelope-front" style={{ background: config.secondaryColor }} aria-hidden="true">
          <span className="ca-wax-seal" style={{ background: config.accentColor }} />
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   28. GRADUATION FLIGHT
   ============================================================================ */
export function GraduationFlightAnimation({
  event,
  config,
  motionPreference,
  paused,
  compact,
}: AnimationRenderProps) {
  const reduced = paused || motionPreference !== 'full';
  const dur = `${(4.4 / Math.max(0.5, config.speed)).toFixed(1)}s`;
  const caps = [
    { left: '14%', delay: '0s', rot: -18 },
    { left: '36%', delay: '-0.9s', rot: 14 },
    { left: '62%', delay: '-1.8s', rot: -12 },
    { left: '82%', delay: '-2.6s', rot: 20 },
  ];

  return (
    <div
      className={`ca-mechanic-wrap ca-graduation-flight ${compact ? 'is-compact' : ''} ${reduced ? 'is-reduced' : ''}`}
      data-animation-id="28-graduation-flight"
      aria-label="Graduation Flight celebration"
    >
      <div className="ca-grad-caps-layer" aria-hidden="true">
        {caps.map((cap, idx) => (
          <svg
            key={idx}
            viewBox="0 0 80 56"
            className="ca-grad-cap"
            style={{
              left: cap.left,
              animationDelay: cap.delay,
              animationDuration: dur,
              transform: reduced ? `rotate(${cap.rot}deg)` : undefined,
            }}
          >
            <polygon points="40,6 76,22 40,36 4,22" fill={config.primaryColor} stroke={config.secondaryColor} strokeWidth="1.4" />
            <path d="M22 29 L22 43 Q40 50 58 43 L58 29" fill={config.primaryColor} stroke={config.secondaryColor} strokeWidth="1.2" />
            <line x1="68" y1="24" x2="68" y2="44" stroke={config.secondaryColor} strokeWidth="2" />
            <circle cx="68" cy="46" r="3.5" fill={config.secondaryColor} />
          </svg>
        ))}
      </div>

      <div className="ca-diploma-card" style={{ borderColor: config.secondaryColor }}>
        <span className="ca-unit-label" style={{ color: config.secondaryColor }}>
          ACHIEVEMENT HONOURED
        </span>
        <h4>{event.title}</h4>
        <span className="ca-diploma-seal" style={{ background: config.secondaryColor }} aria-hidden="true" />
      </div>
    </div>
  );
}

/* ============================================================================
   29. LIQUID PORTAL TRANSITION
   ============================================================================ */
export function LiquidPortalTransitionAnimation({
  event,
  storyMessage,
  config,
  motionPreference,
  paused,
  compact,
}: AnimationRenderProps) {
  const reduced = paused || motionPreference !== 'full';
  const dur = `${(5.4 / Math.max(0.5, config.speed)).toFixed(1)}s`;

  return (
    <div
      className={`ca-atmo-layer ca-liquid-portal ${compact ? 'is-compact' : ''} ${reduced ? 'is-reduced' : ''}`}
      data-animation-id="29-liquid-portal-transition"
      aria-label="Liquid Portal Transition"
    >
      <svg viewBox="0 0 600 320" preserveAspectRatio="xMidYMid slice" className="ca-liquid-svg" aria-hidden="true">
        <defs>
          <radialGradient id="caLiquidGrad" cx="50%" cy="50%" r="60%">
            <stop offset="0%" stopColor={config.accentColor} stopOpacity="0.45" />
            <stop offset="55%" stopColor={config.secondaryColor} stopOpacity="0.52" />
            <stop offset="100%" stopColor={config.primaryColor} stopOpacity="0.2" />
          </radialGradient>
        </defs>
        <path
          className="ca-liquid-blob ca-liquid-b1"
          style={reduced ? undefined : { animationDuration: dur }}
          fill="url(#caLiquidGrad)"
          d="M300,32 C392,28 486,78 504,158 C522,238 430,296 318,292 C206,288 94,250 96,162 C98,74 208,36 300,32 Z"
        />
        <path
          className="ca-liquid-blob ca-liquid-b2"
          style={reduced ? undefined : { animationDuration: `${(6.8 / Math.max(0.5, config.speed)).toFixed(1)}s` }}
          fill="none"
          stroke={config.accentColor}
          strokeOpacity="0.45"
          strokeWidth="1.8"
          d="M302,52 C382,48 456,94 468,162 C480,230 402,272 308,270 C214,268 134,230 138,160 C142,90 222,56 302,52 Z"
        />
      </svg>
      {compact && (
        <div className="ca-portal-label">
          <span>{storyMessage.headline || event.title}</span>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   30. GLOBAL CELEBRATION WAVE
   ============================================================================ */
interface WorldCityNode {
  city: string;
  x: number; // 0..640
  y: number; // 0..300
  utcOffsetHours: number; // +13 Auckland -> -10 Honolulu
}

const WORLD_WAVE_CITIES: WorldCityNode[] = [
  { city: 'Auckland', x: 584, y: 244, utcOffsetHours: 13 },
  { city: 'Sydney', x: 544, y: 232, utcOffsetHours: 11 },
  { city: 'Tokyo', x: 534, y: 122, utcOffsetHours: 9 },
  { city: 'Singapore', x: 472, y: 176, utcOffsetHours: 8 },
  { city: 'Mumbai', x: 432, y: 152, utcOffsetHours: 5.5 },
  { city: 'Dubai', x: 398, y: 140, utcOffsetHours: 4 },
  { city: 'Nairobi', x: 368, y: 184, utcOffsetHours: 3 },
  { city: 'Lagos', x: 320, y: 172, utcOffsetHours: 1 },
  { city: 'London', x: 306, y: 94, utcOffsetHours: 0 },
  { city: 'São Paulo', x: 224, y: 218, utcOffsetHours: -3 },
  { city: 'New York', x: 186, y: 116, utcOffsetHours: -5 },
  { city: 'Los Angeles', x: 118, y: 126, utcOffsetHours: -8 },
  { city: 'Honolulu', x: 56, y: 152, utcOffsetHours: -10 },
];

export function GlobalCelebrationWaveAnimation({
  snapshot,
  config,
  motionPreference,
  paused,
  seekProgress,
  compact,
}: AnimationRenderProps) {
  const reduced = paused || motionPreference !== 'full';

  // Compute real east-to-west wave progress: for New Year / global arrival, cities celebrate as midnight reaches their UTC offset
  const nowUtcHoursToTarget = (snapshot.targetInstantMs - snapshot.nowMs) / 3_600_000;
  // Normalize wave progress into [0, 1] when seeking or previewing, or use real UTC progression around arrival
  const waveX =
    typeof seekProgress === 'number'
      ? 610 - seekProgress * 570
      : nowUtcHoursToTarget <= 14 && nowUtcHoursToTarget >= -12
        ? Math.max(40, Math.min(610, 310 + nowUtcHoursToTarget * 22))
        : 310;

  return (
    <div
      className={`ca-mechanic-wrap ca-global-wave ${compact ? 'is-compact' : ''} ${reduced ? 'is-reduced' : ''}`}
      data-animation-id="30-global-celebration-wave"
      aria-label="Global Celebration Wave timezone map"
    >
      <svg viewBox="0 0 640 280" className="ca-world-svg" role="img" aria-label="Illuminated global timezone celebration wave">
        {/* Stylized continental silhouettes */}
        <g fill={config.secondaryColor} fillOpacity="0.45" stroke={config.accentColor} strokeOpacity="0.24" strokeWidth="1">
          {/* North & South America */}
          <path d="M62,72 L150,58 L208,92 L188,144 L142,154 L106,130 Z" />
          <path d="M174,162 L230,174 L248,224 L208,266 L184,232 Z" />
          {/* Europe & Africa */}
          <path d="M286,66 L368,62 L374,114 L298,116 Z" />
          <path d="M294,126 L372,126 L392,188 L354,244 L314,202 Z" />
          {/* Asia */}
          <path d="M376,68 L544,74 L552,146 L484,174 L412,156 L380,122 Z" />
          {/* Australia & NZ */}
          <path d="M498,200 L562,202 L568,244 L506,246 Z" />
          <path d="M578,234 L594,244 L582,258 Z" />
        </g>

        {/* Timezone meridian lines */}
        {[120, 220, 320, 420, 520].map(mx => (
          <line key={mx} x1={mx} y1="24" x2={mx} y2="264" stroke="#ffffff" strokeOpacity="0.08" strokeDasharray="3 5" />
        ))}

        {/* Sweeping illumination meridian */}
        <rect
          x={waveX}
          y="20"
          width={Math.max(20, 620 - waveX)}
          height="246"
          fill={config.accentColor}
          fillOpacity="0.08"
        />
        <line
          x1={waveX}
          y1="20"
          x2={waveX}
          y2="266"
          stroke={config.accentColor}
          strokeWidth="1.6"
          strokeOpacity="0.7"
          className="ca-wave-meridian"
        />

        {/* Illuminated city beacons */}
        {WORLD_WAVE_CITIES.map((c, idx) => {
          const isLit = c.x >= waveX;
          return (
            <g key={c.city}>
              {isLit && (
                <circle
                  cx={c.x}
                  cy={c.y}
                  r="10"
                  fill={config.accentColor}
                  className="ca-city-pulse"
                  style={
                    reduced
                      ? { opacity: 0.25 }
                      : { animationDelay: `${(idx * 0.2).toFixed(1)}s` }
                  }
                />
              )}
              <circle
                cx={c.x}
                cy={c.y}
                r={isLit ? 4 : 2.8}
                fill={isLit ? config.accentColor : '#c7d2ce'}
                fillOpacity={isLit ? 1 : 0.55}
              />
              {!compact && (idx % 2 === 0 || isLit) && (
                <text
                  x={c.x}
                  y={c.y - 8}
                  textAnchor="middle"
                  fill={isLit ? '#fff9ea' : '#b7c5c0'}
                  fontSize="9"
                  fontFamily="system-ui, sans-serif"
                >
                  {c.city}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
