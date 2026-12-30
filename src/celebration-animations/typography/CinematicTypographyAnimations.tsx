import { useEffect, useRef } from 'react';
import type { AnimationRenderProps } from '../core/types';
import { resolveParticleBudget } from '../core/AnimationRegistry';
import { useManagedCanvas } from '../core/useManagedCanvas';

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

/* ============================================================================
   07. CINEMATIC WORD REVEAL
   ============================================================================ */
export function CinematicWordRevealAnimation({
  storyMessage,
  event,
  config,
  motionPreference,
  paused,
  compact,
}: AnimationRenderProps) {
  const reduced = paused || motionPreference !== 'full';
  const headline = storyMessage.headline || event.title;
  const words = headline.split(/\s+/).filter(Boolean);
  const stepDelay = Math.max(0.04, 0.11 / Math.max(0.5, config.speed));

  return (
    <div
      className={`ca-typo-wrap ca-word-reveal ${compact ? 'is-compact' : ''} ${reduced ? 'is-reduced' : ''}`}
      data-animation-id="07-cinematic-word-reveal"
    >
      <p className="ca-typo-kicker" style={{ color: config.accentColor }}>
        {storyMessage.kicker}
      </p>
      <h2 className="ca-word-reveal-heading" style={{ color: config.primaryColor }}>
        {words.map((word, idx) => (
          <span key={`${headline}-${idx}`} className="ca-word-mask">
            <span
              className="ca-word-item"
              style={
                reduced
                  ? undefined
                  : {
                      animationDelay: `${(idx * stepDelay).toFixed(2)}s`,
                      animationDuration: `${(0.75 / Math.max(0.5, config.speed)).toFixed(2)}s`,
                    }
              }
            >
              {word}
            </span>
          </span>
        ))}
      </h2>
      {!compact && (
        <p className="ca-typo-body" style={{ color: config.secondaryColor }}>
          {storyMessage.body}
        </p>
      )}
    </div>
  );
}

/* ============================================================================
   08. GIANT NUMERAL TAKEOVER
   ============================================================================ */
export function GiantNumeralTakeoverAnimation({
  displayNumbers,
  stage,
  config,
  motionPreference,
  paused,
  compact,
}: AnimationRenderProps) {
  const reduced = paused || motionPreference !== 'full';
  const isFinalTen = stage === 'final-ten-seconds' || (displayNumbers.days === 0 && displayNumbers.hours === 0 && displayNumbers.minutes === 0);
  const bigNum = isFinalTen ? String(Math.max(0, displayNumbers.seconds)) : pad2(displayNumbers.seconds);
  const subSummary = `${displayNumbers.days}d · ${pad2(displayNumbers.hours)}h · ${pad2(displayNumbers.minutes)}m`;

  return (
    <div
      className={`ca-typo-wrap ca-giant-numeral ${compact ? 'is-compact' : ''} ${reduced ? 'is-reduced' : ''}`}
      data-animation-id="08-giant-numeral-takeover"
    >
      <div
        key={reduced ? 'static' : bigNum}
        className="ca-giant-digit"
        style={{
          color: config.primaryColor,
          textShadow: `0 12px 44px ${config.accentColor}55`,
          animationDuration: `${(0.85 / Math.max(0.5, config.speed)).toFixed(2)}s`,
        }}
      >
        {bigNum}
      </div>
      <div className="ca-giant-caption" style={{ color: config.accentColor }}>
        {isFinalTen ? 'SECONDS UNTIL ARRIVAL' : `SECONDS · ${subSummary}`}
      </div>
    </div>
  );
}

/* ============================================================================
   09. PULSE-BEAT NUMBERS
   ============================================================================ */
export function PulseBeatNumbersAnimation({
  displayNumbers,
  stage,
  config,
  motionPreference,
  paused,
  compact,
  onTriggerAudioCue,
}: AnimationRenderProps) {
  const reduced = paused || motionPreference !== 'full';
  const isIntense = stage === 'final-ten-seconds' || stage === 'final-minute' || stage === 'final-ten-minutes';
  const lastSecRef = useRef<number>(displayNumbers.seconds);

  useEffect(() => {
    if (lastSecRef.current !== displayNumbers.seconds) {
      lastSecRef.current = displayNumbers.seconds;
      if (config.enableSoundCue && !paused && motionPreference === 'full') {
        onTriggerAudioCue?.('sfx-gentle-pulse');
      }
    }
  }, [displayNumbers.seconds, config.enableSoundCue, paused, motionPreference, onTriggerAudioCue]);

  const pulseDuration = `${(1 / Math.max(0.6, config.speed)).toFixed(2)}s`;

  return (
    <div
      className={`ca-typo-wrap ca-pulse-numbers ${isIntense ? 'is-intense' : ''} ${compact ? 'is-compact' : ''} ${reduced ? 'is-reduced' : ''}`}
      data-animation-id="09-pulse-beat-numbers"
    >
      <div
        key={reduced ? 'static' : displayNumbers.seconds}
        className="ca-pulse-ring"
        style={{
          borderColor: `${config.accentColor}66`,
          animationDuration: pulseDuration,
        }}
      >
        <div className="ca-pulse-digits" style={{ color: config.primaryColor }}>
          <span>{pad2(displayNumbers.hours)}</span>
          <span className="ca-pulse-colon" style={{ color: config.accentColor }}>:</span>
          <span>{pad2(displayNumbers.minutes)}</span>
          <span className="ca-pulse-colon" style={{ color: config.accentColor }}>:</span>
          <span style={{ color: config.secondaryColor }}>{pad2(displayNumbers.seconds)}</span>
        </div>
        <span className="ca-unit-label" style={{ color: config.accentColor }}>
          {displayNumbers.days > 0 ? `${displayNumbers.days} DAYS REMAINING` : 'HEARTBEAT TO ARRIVAL'}
        </span>
      </div>
    </div>
  );
}

/* ============================================================================
   10. PARTICLE NUMBER MORPH
   ============================================================================ */
interface MorphParticle {
  x: number;
  y: number;
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
}

function sampleTextTargets(
  text: string,
  width: number,
  height: number,
  maxPoints: number
): { x: number; y: number }[] {
  const off = document.createElement('canvas');
  off.width = Math.max(120, Math.round(width));
  off.height = Math.max(80, Math.round(height));
  const octx = off.getContext('2d');
  if (!octx) return [];
  const fontSize = Math.min(height * 0.62, width / Math.max(2.2, text.length * 0.68));
  octx.fillStyle = '#ffffff';
  octx.textAlign = 'center';
  octx.textBaseline = 'middle';
  octx.font = `700 ${Math.round(fontSize)}px Georgia, serif`;
  octx.fillText(text, off.width / 2, off.height / 2);

  const img = octx.getImageData(0, 0, off.width, off.height).data;
  const pts: { x: number; y: number }[] = [];
  const step = Math.max(3, Math.round(Math.sqrt((off.width * off.height) / (maxPoints * 8))));
  for (let y = 0; y < off.height; y += step) {
    for (let x = 0; x < off.width; x += step) {
      const a = img[(y * off.width + x) * 4 + 3] || 0;
      if (a > 128) pts.push({ x, y });
    }
  }
  if (pts.length <= maxPoints) return pts;
  const sampled: { x: number; y: number }[] = [];
  const stride = pts.length / maxPoints;
  for (let i = 0; i < maxPoints; i++) {
    sampled.push(pts[Math.floor(i * stride)]!);
  }
  return sampled;
}

export function ParticleNumberMorphAnimation({
  displayNumbers,
  event,
  stage,
  config,
  performanceProfile,
  motionPreference,
  paused,
  seekProgress,
  compact,
}: AnimationRenderProps) {
  const textToMorph =
    stage === 'arrival' || stage === 'live'
      ? event.title.slice(0, 12).toUpperCase()
      : `${pad2(displayNumbers.minutes)}:${pad2(displayNumbers.seconds)}`;

  const particlesRef = useRef<MorphParticle[]>([]);
  const lastTextRef = useRef<string>('');
  const sizeRef = useRef({ w: 320, h: 160 });

  const retarget = (w: number, h: number, label: string) => {
    const budget = resolveParticleBudget(220, config.density, performanceProfile, compact);
    const targets = sampleTextTargets(label, w, h, budget);
    const existing = particlesRef.current;
    const next: MorphParticle[] = targets.map((t, idx) => {
      const prev = existing[idx % Math.max(1, existing.length)];
      return {
        x: prev ? prev.x : w / 2 + (Math.random() - 0.5) * w * 0.6,
        y: prev ? prev.y : h / 2 + (Math.random() - 0.5) * h * 0.6,
        tx: t.x,
        ty: t.y,
        vx: (Math.random() - 0.5) * 40,
        vy: (Math.random() - 0.5) * 40,
        size: compact ? 1.8 : 2.3,
        alpha: 0.72 + (idx % 4) * 0.07,
      };
    });
    particlesRef.current = next;
    lastTextRef.current = label;
  };

  useEffect(() => {
    if (lastTextRef.current !== textToMorph) {
      retarget(sizeRef.current.w, sizeRef.current.h, textToMorph);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textToMorph, config.density, performanceProfile]);

  const canvasRef = useManagedCanvas({
    paused,
    motionPreference,
    performanceProfile,
    seekProgress,
    deps: [textToMorph, config.accentColor, config.primaryColor, config.speed, compact],
    onInit: (w, h) => {
      sizeRef.current = { w, h };
      retarget(w, h, textToMorph);
    },
    onDraw: ({ ctx, width, height, deltaSec, isStaticFrame }) => {
      ctx.clearRect(0, 0, width, height);
      if (isStaticFrame && typeof seekProgress !== 'number') {
        ctx.fillStyle = config.primaryColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 ${Math.round(Math.min(height * 0.55, 72))}px Georgia, serif`;
        ctx.fillText(textToMorph, width / 2, height / 2);
        return;
      }

      const ease = Math.min(1, deltaSec * 6.5 * config.speed);
      for (let i = 0; i < particlesRef.current.length; i++) {
        const p = particlesRef.current[i]!;
        if (typeof seekProgress === 'number') {
          const scatter = Math.sin(seekProgress * Math.PI);
          const dx = p.tx + Math.cos(i * 1.7) * 56 * scatter;
          const dy = p.ty + Math.sin(i * 2.1) * 34 * scatter;
          ctx.fillStyle = i % 3 === 0 ? config.accentColor : config.primaryColor;
          ctx.globalAlpha = p.alpha;
          ctx.beginPath();
          ctx.arc(dx, dy, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else {
          p.x += (p.tx - p.x) * ease;
          p.y += (p.ty - p.y) * ease;
          ctx.fillStyle = i % 3 === 0 ? config.accentColor : config.primaryColor;
          ctx.globalAlpha = p.alpha;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    },
  });

  return (
    <div
      className={`ca-typo-wrap ca-particle-morph ${compact ? 'is-compact' : ''}`}
      data-animation-id="10-particle-number-morph"
      aria-label={`Particle Number Morph showing ${textToMorph}`}
    >
      <canvas ref={canvasRef} className="ca-morph-canvas" />
      <span className="sr-only">{textToMorph}</span>
    </div>
  );
}

/* ============================================================================
   11. METALLIC LETTER DRAW
   ============================================================================ */
const METALLIC_PALETTES = {
  gold: ['#fff6d6', '#e6be6c', '#9c6e26'],
  silver: ['#ffffff', '#cfd7e2', '#7a8798'],
  bronze: ['#ffe7cf', '#c98856', '#7b4827'],
};

export function MetallicLetterDrawAnimation({
  event,
  storyMessage,
  config,
  motionPreference,
  paused,
  compact,
}: AnimationRenderProps) {
  const reduced = paused || motionPreference !== 'full';
  const finish = config.metallicFinish || 'gold';
  const stops =
    finish === 'theme'
      ? [config.accentColor, config.primaryColor, config.secondaryColor]
      : METALLIC_PALETTES[finish] || METALLIC_PALETTES.gold;
  const label = (event.title || storyMessage.headline).slice(0, 28);
  const drawDuration = `${(2.6 / Math.max(0.5, config.speed)).toFixed(2)}s`;

  return (
    <div
      className={`ca-typo-wrap ca-metallic-draw ${compact ? 'is-compact' : ''} ${reduced ? 'is-reduced' : ''}`}
      data-animation-id="11-metallic-letter-draw"
    >
      <svg viewBox="0 0 640 170" className="ca-metallic-svg" role="img" aria-label={label}>
        <defs>
          <linearGradient id="caMetallicGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={stops[0]} />
            <stop offset="50%" stopColor={stops[1]} />
            <stop offset="100%" stopColor={stops[2]} />
          </linearGradient>
        </defs>

        {/* Ornamental calligraphic top & bottom strokes */}
        <path
          d="M 110 34 C 210 14, 430 14, 530 34"
          fill="none"
          stroke="url(#caMetallicGrad)"
          strokeWidth="2"
          strokeLinecap="round"
          className="ca-svg-draw-path"
          style={reduced ? undefined : { animationDuration: drawDuration }}
        />
        <path
          d="M 140 140 C 240 156, 400 156, 500 140"
          fill="none"
          stroke="url(#caMetallicGrad)"
          strokeWidth="2"
          strokeLinecap="round"
          className="ca-svg-draw-path"
          style={reduced ? undefined : { animationDuration: drawDuration }}
        />
        <polygon
          points="320,16 325,24 320,32 315,24"
          fill="url(#caMetallicGrad)"
          opacity="0.9"
        />

        {/* Outlined + gradient filled editorial title */}
        <text
          x="320"
          y="96"
          textAnchor="middle"
          fontFamily="Georgia, 'Times New Roman', serif"
          fontSize={label.length > 18 ? '38' : '50'}
          fontWeight="700"
          fill="url(#caMetallicGrad)"
          stroke="url(#caMetallicGrad)"
          strokeWidth="1.2"
          className="ca-metallic-text"
          style={reduced ? undefined : { animationDuration: drawDuration }}
        >
          {label}
        </text>
      </svg>
    </div>
  );
}

/* ============================================================================
   12. FREEZE-AND-REVEAL IMPACT
   ============================================================================ */
export function FreezeAndRevealImpactAnimation({
  event,
  storyMessage,
  config,
  motionPreference,
  paused,
  compact,
}: AnimationRenderProps) {
  const reduced = paused || motionPreference !== 'full';
  const headline = event.afterglow.greetingHeadline || storyMessage.headline;
  const body = event.afterglow.celebrationMessage || storyMessage.body;

  return (
    <div
      className={`ca-typo-wrap ca-freeze-impact ${compact ? 'is-compact' : ''} ${reduced ? 'is-reduced' : ''}`}
      data-animation-id="12-freeze-and-reveal-impact"
      role="status"
      aria-live="polite"
    >
      {/* Seizure-safe controlled luminous veil (gentle ramp, never strobing) */}
      {!reduced && (
        <div
          className="ca-freeze-veil"
          style={{
            background: `radial-gradient(circle, ${config.accentColor}55 0%, transparent 72%)`,
            animationDuration: `${(2.8 / Math.max(0.5, config.speed)).toFixed(2)}s`,
          }}
          aria-hidden="true"
        />
      )}
      <div className="ca-freeze-zero" style={{ color: config.accentColor }} aria-hidden="true">
        00 : 00 : 00
      </div>
      <div className="ca-freeze-reveal-card">
        <p className="ca-typo-kicker" style={{ color: config.accentColor }}>
          THE MOMENT HAS ARRIVED
        </p>
        <h2 className="ca-freeze-headline" style={{ color: config.primaryColor }}>
          {headline}
        </h2>
        {!compact && (
          <p className="ca-typo-body" style={{ color: '#e9e3d5' }}>
            {body}
          </p>
        )}
      </div>
    </div>
  );
}
