import { useRef } from 'react';
import type { AnimationRenderProps } from '../core/types';
import { resolveParticleBudget } from '../core/AnimationRegistry';
import { useManagedCanvas } from '../core/useManagedCanvas';

/* ============================================================================
   13. GOLDEN DUST UNIVERSE
   ============================================================================ */
interface DustMote {
  x: number;
  y: number;
  z: number; // 0.35 (far) .. 1.0 (near)
  vx: number;
  vy: number;
  phase: number;
  r: number;
}

export function GoldenDustUniverseAnimation({
  config,
  performanceProfile,
  motionPreference,
  paused,
  seekProgress,
  compact,
}: AnimationRenderProps) {
  const motesRef = useRef<DustMote[]>([]);

  const canvasRef = useManagedCanvas({
    paused,
    motionPreference,
    performanceProfile,
    seekProgress,
    deps: [config.primaryColor, config.secondaryColor, config.accentColor, config.density, config.speed, compact],
    onInit: (w, h) => {
      const count = resolveParticleBudget(72, config.density, performanceProfile, compact);
      motesRef.current = Array.from({ length: count }, (_, i) => {
        const layer = i % 3;
        const z = layer === 0 ? 0.38 : layer === 1 ? 0.68 : 1.0;
        return {
          x: ((i * 97) % 1000) / 1000 * w,
          y: ((i * 173) % 1000) / 1000 * h,
          z,
          vx: (layer === 2 ? 12 : layer === 1 ? 7 : 3.5) * (i % 2 === 0 ? 1 : -0.7),
          vy: -(layer === 2 ? 14 : layer === 1 ? 9 : 4.5),
          phase: (i * 0.7) % (Math.PI * 2),
          r: (layer === 2 ? 3.2 : layer === 1 ? 2.1 : 1.2) * (compact ? 0.85 : 1),
        };
      });
    },
    onDraw: ({ ctx, width, height, timeSec, deltaSec, isStaticFrame }) => {
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < motesRef.current.length; i++) {
        const m = motesRef.current[i]!;
        if (!isStaticFrame) {
          m.x += (m.vx + Math.sin(timeSec * 0.7 + m.phase) * 6 * m.z) * config.speed * deltaSec;
          m.y += m.vy * config.speed * deltaSec;
          if (m.y < -10) m.y = height + 10;
          if (m.x < -10) m.x = width + 10;
          if (m.x > width + 10) m.x = -10;
        }
        const twinkle = 0.45 + 0.55 * Math.sin(timeSec * 1.8 + m.phase);
        const alpha = Math.max(0.12, Math.min(0.95, twinkle * (0.28 + m.z * 0.52) * config.intensity));
        // Soft outer halo
        ctx.globalAlpha = alpha * 0.28;
        ctx.fillStyle = config.secondaryColor;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r * 2.6, 0, Math.PI * 2);
        ctx.fill();
        // Crisp luminous core
        ctx.globalAlpha = alpha;
        ctx.fillStyle = i % 3 === 0 ? config.accentColor : config.primaryColor;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
  });

  return (
    <div
      className="ca-atmo-layer ca-golden-dust"
      data-animation-id="13-golden-dust-universe"
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="ca-full-canvas" />
    </div>
  );
}

/* ============================================================================
   14. AURORA CURTAINS
   ============================================================================ */
export function AuroraCurtainsAnimation({
  config,
  motionPreference,
  paused,
}: AnimationRenderProps) {
  const reduced = paused || motionPreference !== 'full';
  const dur = `${(13 / Math.max(0.5, config.speed)).toFixed(1)}s`;

  return (
    <div
      className={`ca-atmo-layer ca-aurora ${reduced ? 'is-reduced' : ''}`}
      data-animation-id="14-aurora-curtains"
      aria-hidden="true"
      style={{ opacity: Math.max(0.35, config.intensity) }}
    >
      <div
        className="ca-aurora-ribbon ca-aurora-r1"
        style={{
          background: `linear-gradient(110deg, transparent 8%, ${config.primaryColor}88 38%, ${config.accentColor}66 64%, transparent 92%)`,
          animationDuration: dur,
        }}
      />
      <div
        className="ca-aurora-ribbon ca-aurora-r2"
        style={{
          background: `linear-gradient(75deg, transparent 10%, ${config.secondaryColor}80 42%, ${config.primaryColor}66 68%, transparent 94%)`,
          animationDuration: `${(16 / Math.max(0.5, config.speed)).toFixed(1)}s`,
        }}
      />
      <div
        className="ca-aurora-ribbon ca-aurora-r3"
        style={{
          background: `radial-gradient(ellipse at 50% 0%, ${config.accentColor}55 0%, transparent 72%)`,
          animationDuration: `${(11 / Math.max(0.5, config.speed)).toFixed(1)}s`,
        }}
      />
    </div>
  );
}

/* ============================================================================
   15. DIVINE LIGHT REVEAL
   ============================================================================ */
export function DivineLightRevealAnimation({
  config,
  motionPreference,
  paused,
}: AnimationRenderProps) {
  const reduced = paused || motionPreference !== 'full';
  const dur = `${(9 / Math.max(0.5, config.speed)).toFixed(1)}s`;

  return (
    <div
      className={`ca-atmo-layer ca-divine-light ${reduced ? 'is-reduced' : ''}`}
      data-animation-id="15-divine-light-reveal"
      aria-hidden="true"
      style={{ opacity: Math.max(0.4, config.intensity) }}
    >
      <div
        className="ca-light-corona"
        style={{
          background: `radial-gradient(circle at 50% -10%, ${config.accentColor}66 0%, ${config.primaryColor}22 40%, transparent 74%)`,
        }}
      />
      {[
        { left: '16%', rot: -20, delay: '0s' },
        { left: '38%', rot: -7, delay: '-2.2s' },
        { left: '58%', rot: 8, delay: '-4.4s' },
        { left: '78%', rot: 22, delay: '-1.5s' },
      ].map((beam, idx) => (
        <span
          key={idx}
          className="ca-light-beam"
          style={{
            left: beam.left,
            transform: `rotate(${beam.rot}deg)`,
            background: `linear-gradient(180deg, ${config.primaryColor}58 0%, ${config.secondaryColor}1e 55%, transparent 100%)`,
            animationDuration: dur,
            animationDelay: beam.delay,
          }}
        />
      ))}
    </div>
  );
}

/* ============================================================================
   16. CINEMATIC PARALLAX WORLD
   ============================================================================ */
export function CinematicParallaxWorldAnimation({
  config,
  motionPreference,
  paused,
}: AnimationRenderProps) {
  const reduced = paused || motionPreference !== 'full';
  const dur = `${(16 / Math.max(0.5, config.speed)).toFixed(1)}s`;

  return (
    <div
      className={`ca-atmo-layer ca-parallax-world ${reduced ? 'is-reduced' : ''}`}
      data-animation-id="16-cinematic-parallax-world"
      aria-hidden="true"
      style={{ opacity: Math.max(0.45, config.intensity) }}
    >
      {/* Distant horizon mountains */}
      <svg
        viewBox="0 0 1200 360"
        preserveAspectRatio="none"
        className="ca-parallax-layer ca-parallax-back"
        style={reduced ? undefined : { animationDuration: dur }}
      >
        <path
          d="M0 360 L0 210 Q180 125 380 190 T760 165 T1200 185 L1200 360 Z"
          fill={config.primaryColor}
          fillOpacity="0.48"
        />
      </svg>

      {/* Mid-ground architectural skyline & hills */}
      <svg
        viewBox="0 0 1200 360"
        preserveAspectRatio="none"
        className="ca-parallax-layer ca-parallax-mid"
        style={reduced ? undefined : { animationDuration: `${(13 / Math.max(0.5, config.speed)).toFixed(1)}s` }}
      >
        <path
          d="M0 360 L0 250 Q240 205 460 245 T900 220 T1200 255 L1200 360 Z"
          fill={config.secondaryColor}
          fillOpacity="0.52"
        />
        <circle cx="960" cy="92" r="36" fill={config.accentColor} fillOpacity="0.22" />
      </svg>

      {/* Foreground framing contour */}
      <svg
        viewBox="0 0 1200 360"
        preserveAspectRatio="none"
        className="ca-parallax-layer ca-parallax-front"
        style={reduced ? undefined : { animationDuration: `${(10 / Math.max(0.5, config.speed)).toFixed(1)}s` }}
      >
        <path
          d="M0 360 L0 295 Q320 265 620 308 T1200 282 L1200 360 Z"
          fill="#0b1511"
          fillOpacity="0.58"
        />
      </svg>
    </div>
  );
}

/* ============================================================================
   17. CONSTELLATION FORMATION
   ============================================================================ */
function getConstellationNodes(symbol: 'star' | 'heart' | 'crown'): { x: number; y: number }[] {
  if (symbol === 'heart') {
    return [
      { x: 0.5, y: 0.34 },
      { x: 0.38, y: 0.24 },
      { x: 0.27, y: 0.34 },
      { x: 0.31, y: 0.52 },
      { x: 0.5, y: 0.72 },
      { x: 0.69, y: 0.52 },
      { x: 0.73, y: 0.34 },
      { x: 0.62, y: 0.24 },
    ];
  }
  if (symbol === 'crown') {
    return [
      { x: 0.26, y: 0.64 },
      { x: 0.24, y: 0.34 },
      { x: 0.38, y: 0.48 },
      { x: 0.5, y: 0.24 },
      { x: 0.62, y: 0.48 },
      { x: 0.76, y: 0.34 },
      { x: 0.74, y: 0.64 },
    ];
  }
  // 8-point celestial star
  return [
    { x: 0.5, y: 0.18 },
    { x: 0.58, y: 0.4 },
    { x: 0.78, y: 0.46 },
    { x: 0.6, y: 0.56 },
    { x: 0.66, y: 0.78 },
    { x: 0.5, y: 0.64 },
    { x: 0.34, y: 0.78 },
    { x: 0.4, y: 0.56 },
    { x: 0.22, y: 0.46 },
    { x: 0.42, y: 0.4 },
  ];
}

export function ConstellationFormationAnimation({
  event,
  config,
  performanceProfile,
  motionPreference,
  paused,
  seekProgress,
  compact,
}: AnimationRenderProps) {
  const symbol: 'star' | 'heart' | 'crown' =
    event.visual.themeId === 'valentines' || event.visual.themeId === 'personal-rose'
      ? 'heart'
      : event.title.toLowerCase().includes('birthday') || event.title.toLowerCase().includes('graduation')
        ? 'crown'
        : 'star';

  const bgStarsRef = useRef<{ x: number; y: number; r: number; phase: number }[]>([]);

  const canvasRef = useManagedCanvas({
    paused,
    motionPreference,
    performanceProfile,
    seekProgress,
    deps: [symbol, config.primaryColor, config.accentColor, config.density, config.speed, compact],
    onInit: (w, h) => {
      const count = resolveParticleBudget(56, config.density, performanceProfile, compact);
      bgStarsRef.current = Array.from({ length: count }, (_, i) => ({
        x: ((i * 137.5) % 100) / 100 * w,
        y: ((i * 61.8) % 100) / 100 * h,
        r: 0.8 + (i % 3) * 0.65,
        phase: i * 0.9,
      }));
    },
    onDraw: ({ ctx, width, height, timeSec, isStaticFrame }) => {
      ctx.clearRect(0, 0, width, height);

      // Background starfield
      for (const s of bgStarsRef.current) {
        const twinkle = isStaticFrame ? 0.65 : 0.35 + 0.65 * Math.sin(timeSec * 1.6 + s.phase);
        ctx.fillStyle = config.secondaryColor;
        ctx.globalAlpha = twinkle * 0.55;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      const nodes = getConstellationNodes(symbol).map(n => ({
        x: n.x * width,
        y: n.y * height,
      }));

      // Progressive line formation
      const cycle =
        isStaticFrame && typeof seekProgress !== 'number'
          ? 1
          : typeof seekProgress === 'number'
            ? seekProgress
            : Math.min(1, ((timeSec * 0.28 * config.speed) % 1.35));

      const totalEdges = nodes.length;
      const drawnEdges = cycle * totalEdges;

      ctx.strokeStyle = config.accentColor;
      ctx.lineWidth = compact ? 1.1 : 1.5;
      for (let i = 0; i < totalEdges; i++) {
        const edgeProg = Math.max(0, Math.min(1, drawnEdges - i));
        if (edgeProg <= 0) continue;
        const a = nodes[i]!;
        const b = nodes[(i + 1) % totalEdges]!;
        ctx.globalAlpha = 0.55 * config.intensity;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(a.x + (b.x - a.x) * edgeProg, a.y + (b.y - a.y) * edgeProg);
        ctx.stroke();
      }

      // Luminous constellation nodes
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i]!;
        const glow = 8 + (isStaticFrame ? 2 : Math.sin(timeSec * 2.5 + i) * 3);
        const grad = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, glow);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.35, config.primaryColor);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.9 * config.intensity;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(n.x, n.y, glow, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
  });

  return (
    <div
      className="ca-atmo-layer ca-constellation"
      data-animation-id="17-constellation-formation"
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="ca-full-canvas" />
    </div>
  );
}

/* ============================================================================
   18. SNOWFALL AND CRYSTAL DRIFT
   ============================================================================ */
interface SnowFlake {
  x: number;
  y: number;
  r: number;
  layer: number;
  vy: number;
  driftPhase: number;
  swirlAmp: number;
}

export function SnowfallCrystalDriftAnimation({
  config,
  performanceProfile,
  motionPreference,
  paused,
  seekProgress,
  compact,
}: AnimationRenderProps) {
  const flakesRef = useRef<SnowFlake[]>([]);

  const canvasRef = useManagedCanvas({
    paused,
    motionPreference,
    performanceProfile,
    seekProgress,
    deps: [config.primaryColor, config.secondaryColor, config.density, config.speed, compact],
    onInit: (w, h) => {
      const count = resolveParticleBudget(84, config.density, performanceProfile, compact);
      flakesRef.current = Array.from({ length: count }, (_, i) => {
        const layer = i % 3;
        return {
          x: ((i * 73) % 1000) / 1000 * w,
          y: ((i * 191) % 1000) / 1000 * h,
          r: (layer === 2 ? 3.2 : layer === 1 ? 2.1 : 1.2) * (compact ? 0.85 : 1),
          layer,
          vy: layer === 2 ? 42 : layer === 1 ? 26 : 14,
          driftPhase: i * 0.8,
          swirlAmp: layer === 2 ? 24 : layer === 1 ? 15 : 8,
        };
      });
    },
    onDraw: ({ ctx, width, height, timeSec, deltaSec, isStaticFrame }) => {
      ctx.clearRect(0, 0, width, height);
      const wind = Math.sin(timeSec * 0.35) * 18;
      for (const f of flakesRef.current) {
        if (!isStaticFrame) {
          f.y += f.vy * config.speed * deltaSec;
          f.x += (wind + Math.sin(timeSec * 1.1 + f.driftPhase) * f.swirlAmp) * config.speed * deltaSec;
          if (f.y > height + 8) {
            f.y = -8;
            f.x = Math.random() * width;
          }
          if (f.x > width + 8) f.x = -8;
          if (f.x < -8) f.x = width + 8;
        }
        ctx.fillStyle = f.layer === 2 ? config.primaryColor : config.secondaryColor;
        ctx.globalAlpha = (f.layer === 2 ? 0.86 : f.layer === 1 ? 0.62 : 0.38) * config.intensity;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
  });

  return (
    <div
      className="ca-atmo-layer ca-snowfall"
      data-animation-id="18-snowfall-crystal-drift"
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="ca-full-canvas" />
    </div>
  );
}
