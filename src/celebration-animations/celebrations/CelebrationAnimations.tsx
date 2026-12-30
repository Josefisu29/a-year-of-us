import { useRef } from 'react';
import type { AnimationRenderProps } from '../core/types';
import { resolveParticleBudget } from '../core/AnimationRegistry';
import { useManagedCanvas } from '../core/useManagedCanvas';

/* ============================================================================
   19. GRAND FIREWORKS ENGINE
   ============================================================================ */
interface Rocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  color: string;
  trail: { x: number; y: number }[];
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

export function GrandFireworksEngineAnimation({
  config,
  performanceProfile,
  motionPreference,
  paused,
  seekProgress,
  compact,
}: AnimationRenderProps) {
  const rocketsRef = useRef<Rocket[]>([]);
  const sparksRef = useRef<Spark[]>([]);
  const nextLaunchRef = useRef<number>(0);

  const canvasRef = useManagedCanvas({
    paused,
    motionPreference,
    performanceProfile,
    seekProgress,
    deps: [config.primaryColor, config.secondaryColor, config.accentColor, config.density, config.speed, compact],
    onInit: (w, h) => {
      rocketsRef.current = [];
      sparksRef.current = [];
      nextLaunchRef.current = 0;
      // Seed an immediate elegant burst so previews & first frames shine immediately
      const palette = [config.primaryColor, config.secondaryColor, config.accentColor, '#ffffff'];
      const burstCount = resolveParticleBudget(40, config.density, performanceProfile, compact);
      const cx = w * 0.5;
      const cy = h * 0.34;
      for (let i = 0; i < burstCount; i++) {
        const ang = (i / burstCount) * Math.PI * 2;
        const spd = 48 + (i % 4) * 28;
        sparksRef.current.push({
          x: cx + Math.cos(ang) * 18,
          y: cy + Math.sin(ang) * 18,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 0.4,
          maxLife: 1.7 + (i % 3) * 0.35,
          color: palette[i % palette.length]!,
          size: compact ? 1.8 : 2.3,
        });
      }
    },
    onDraw: ({ ctx, width, height, timeSec, deltaSec, isStaticFrame }) => {
      ctx.clearRect(0, 0, width, height);
      const palette = [config.primaryColor, config.secondaryColor, config.accentColor, '#fff6dc'];
      const burstBudget = resolveParticleBudget(44, config.density, performanceProfile, compact);

      if (isStaticFrame) {
        // Crisp starburst emblem for reduced-motion / static frame
        const centers = [
          { x: width * 0.28, y: height * 0.36, r: Math.min(width, height) * 0.22 },
          { x: width * 0.72, y: height * 0.3, r: Math.min(width, height) * 0.26 },
        ];
        for (const c of centers) {
          for (let i = 0; i < 20; i++) {
            const ang = (i / 20) * Math.PI * 2;
            ctx.strokeStyle = palette[i % palette.length]!;
            ctx.globalAlpha = 0.65 * config.intensity;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(c.x + Math.cos(ang) * 8, c.y + Math.sin(ang) * 8);
            ctx.lineTo(c.x + Math.cos(ang) * c.r, c.y + Math.sin(ang) * c.r);
            ctx.stroke();
          }
        }
        ctx.globalAlpha = 1;
        return;
      }

      if (timeSec >= nextLaunchRef.current && rocketsRef.current.length < (compact ? 2 : 4)) {
        const startX = width * (0.18 + Math.random() * 0.64);
        rocketsRef.current.push({
          x: startX,
          y: height + 4,
          vx: (Math.random() - 0.5) * 44,
          vy: -(height * (0.82 + Math.random() * 0.32)),
          targetY: height * (0.18 + Math.random() * 0.32),
          color: palette[Math.floor(Math.random() * palette.length)]!,
          trail: [],
        });
        nextLaunchRef.current = timeSec + Math.max(0.45, 1.15 / Math.max(0.5, config.speed * config.density));
      }

      // Update rockets
      const remainingRockets: Rocket[] = [];
      for (const r of rocketsRef.current) {
        r.trail.push({ x: r.x, y: r.y });
        if (r.trail.length > 8) r.trail.shift();
        r.x += r.vx * config.speed * deltaSec;
        r.y += r.vy * config.speed * deltaSec;
        r.vy += 120 * deltaSec;

        // Draw curved flight trail
        ctx.strokeStyle = r.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        r.trail.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.globalAlpha = 0.7;
        ctx.stroke();

        if (r.y <= r.targetY || r.vy >= -20) {
          for (let i = 0; i < burstBudget; i++) {
            const ang = (i / burstBudget) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
            const speed = (40 + Math.random() * 125) * (compact ? 0.7 : 1);
            sparksRef.current.push({
              x: r.x,
              y: r.y,
              vx: Math.cos(ang) * speed,
              vy: Math.sin(ang) * speed,
              life: 0,
              maxLife: 1.2 + Math.random() * 0.9,
              color: i % 5 === 0 ? '#ffffff' : r.color,
              size: compact ? 1.6 : 2.2,
            });
          }
        } else {
          remainingRockets.push(r);
        }
      }
      rocketsRef.current = remainingRockets;

      // Update burst sparks with gravity & drag
      const aliveSparks: Spark[] = [];
      for (const s of sparksRef.current) {
        s.life += deltaSec * config.speed;
        if (s.life >= s.maxLife) continue;
        s.vx *= 0.982;
        s.vy = s.vy * 0.982 + 68 * deltaSec;
        s.x += s.vx * deltaSec;
        s.y += s.vy * deltaSec;
        const alpha = (1 - s.life / s.maxLife) * config.intensity;
        ctx.fillStyle = s.color;
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
        ctx.fill();
        aliveSparks.push(s);
      }
      sparksRef.current = aliveSparks.slice(-360);
      ctx.globalAlpha = 1;
    },
  });

  return (
    <div
      className="ca-atmo-layer ca-fireworks"
      data-animation-id="19-grand-fireworks-engine"
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="ca-full-canvas" />
    </div>
  );
}

/* ============================================================================
   20. CONFETTI EXPLOSION
   ============================================================================ */
interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  rot: number;
  vRot: number;
  tilt: number;
  vTilt: number;
  color: string;
}

export function ConfettiExplosionAnimation({
  config,
  performanceProfile,
  motionPreference,
  paused,
  seekProgress,
  compact,
}: AnimationRenderProps) {
  const piecesRef = useRef<ConfettiPiece[]>([]);

  const spawnPiece = (w: number, h: number, idx: number, palette: string[]): ConfettiPiece => {
    const fromLeft = idx % 2 === 0;
    return {
      x: fromLeft ? w * 0.14 : w * 0.86,
      y: h * 0.82,
      vx: (fromLeft ? 1 : -1) * (55 + Math.random() * 140),
      vy: -(160 + Math.random() * 190),
      w: compact ? 5 : 8,
      h: compact ? 3 : 4.5,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 8,
      tilt: Math.random() * Math.PI * 2,
      vTilt: 4 + Math.random() * 5,
      color: palette[idx % palette.length]!,
    };
  };

  const canvasRef = useManagedCanvas({
    paused,
    motionPreference,
    performanceProfile,
    seekProgress,
    deps: [config.primaryColor, config.secondaryColor, config.accentColor, config.density, config.speed, compact],
    onInit: (w, h) => {
      const palette = [config.primaryColor, config.secondaryColor, config.accentColor, '#fff8e8'];
      const count = resolveParticleBudget(76, config.density, performanceProfile, compact);
      piecesRef.current = Array.from({ length: count }, (_, i) => {
        const p = spawnPiece(w, h, i, palette);
        // Pre-spread vertically for immediate visual richness
        p.x = ((i * 53) % 100) / 100 * w;
        p.y = ((i * 37) % 90) / 100 * h;
        p.vy = 20 + (i % 5) * 16;
        p.vx = ((i % 7) - 3) * 14;
        return p;
      });
    },
    onDraw: ({ ctx, width, height, deltaSec, isStaticFrame }) => {
      ctx.clearRect(0, 0, width, height);
      const palette = [config.primaryColor, config.secondaryColor, config.accentColor, '#fff8e8'];
      for (let i = 0; i < piecesRef.current.length; i++) {
        const p = piecesRef.current[i]!;
        if (!isStaticFrame) {
          p.vy += 175 * deltaSec * config.speed;
          p.vx *= 0.99;
          p.x += p.vx * deltaSec * config.speed;
          p.y += p.vy * deltaSec * config.speed;
          p.rot += p.vRot * deltaSec;
          p.tilt += p.vTilt * deltaSec;
          if (p.y > height + 16) {
            piecesRef.current[i] = spawnPiece(width, height, i, palette);
            continue;
          }
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, Math.cos(p.tilt));
        ctx.fillStyle = p.color;
        ctx.globalAlpha = 0.88 * config.intensity;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    },
  });

  return (
    <div
      className="ca-atmo-layer ca-confetti"
      data-animation-id="20-confetti-explosion"
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="ca-full-canvas" />
    </div>
  );
}

/* ============================================================================
   21. FLOATING CELEBRATION BALLOONS
   ============================================================================ */
export function FloatingCelebrationBalloonsAnimation({
  config,
  performanceProfile,
  motionPreference,
  paused,
  compact,
}: AnimationRenderProps) {
  const reduced = paused || motionPreference !== 'full';
  const count = resolveParticleBudget(12, config.density, performanceProfile, compact);
  const colors = [config.primaryColor, config.secondaryColor, config.accentColor, '#f4e6cc'];

  return (
    <div
      className={`ca-atmo-layer ca-balloons ${reduced ? 'is-reduced' : ''}`}
      data-animation-id="21-floating-celebration-balloons"
      aria-hidden="true"
    >
      {Array.from({ length: Math.min(14, count) }).map((_, i) => {
        const left = ((i * 19 + 6) % 88) + 4;
        const size = (compact ? 26 : 42) + (i % 3) * 8;
        const dur = (8.5 + (i % 4) * 2.1) / Math.max(0.5, config.speed);
        const delay = -((i * 1.4) % 9);
        const fill = colors[i % colors.length]!;
        return (
          <div
            key={i}
            className="ca-balloon-item"
            style={{
              left: `${left}%`,
              width: `${size}px`,
              animationDuration: `${dur.toFixed(1)}s`,
              animationDelay: `${delay.toFixed(1)}s`,
              top: reduced ? `${18 + (i % 4) * 18}%` : undefined,
            }}
          >
            <svg viewBox="0 0 48 92" className="ca-balloon-svg">
              <ellipse cx="24" cy="26" rx="18" ry="22" fill={fill} fillOpacity="0.88" />
              <ellipse cx="18" cy="18" rx="4.5" ry="7.5" fill="#ffffff" fillOpacity="0.28" transform="rotate(-18 18 18)" />
              <polygon points="24,48 20,53 28,53" fill={fill} />
              <path d="M24 53 Q29 66 22 76 T25 91" fill="none" stroke="#fff7e6" strokeWidth="1.2" strokeOpacity="0.55" />
            </svg>
          </div>
        );
      })}
    </div>
  );
}

/* ============================================================================
   22. CHRISTMAS LIGHT SYMPHONY
   ============================================================================ */
export function ChristmasLightSymphonyAnimation({
  config,
  motionPreference,
  paused,
  compact,
}: AnimationRenderProps) {
  const reduced = paused || motionPreference !== 'full';
  const lights = [
    { x: 110, y: 58, c: config.accentColor },
    { x: 96, y: 80, c: config.secondaryColor },
    { x: 124, y: 84, c: '#fff4d2' },
    { x: 84, y: 108, c: config.accentColor },
    { x: 110, y: 104, c: '#fff4d2' },
    { x: 136, y: 112, c: config.secondaryColor },
    { x: 74, y: 138, c: '#fff4d2' },
    { x: 100, y: 134, c: config.accentColor },
    { x: 126, y: 136, c: config.secondaryColor },
    { x: 148, y: 142, c: config.accentColor },
    { x: 64, y: 168, c: config.secondaryColor },
    { x: 92, y: 166, c: '#fff4d2' },
    { x: 118, y: 168, c: config.accentColor },
    { x: 144, y: 166, c: '#fff4d2' },
    { x: 162, y: 170, c: config.secondaryColor },
  ];

  return (
    <div
      className={`ca-mechanic-wrap ca-christmas-symphony ${compact ? 'is-compact' : ''} ${reduced ? 'is-reduced' : ''}`}
      data-animation-id="22-christmas-light-symphony"
      aria-label="Christmas Light Symphony"
    >
      <svg viewBox="0 0 220 220" className="ca-tree-svg" role="img" aria-label="Illuminated evergreen tree with star topper">
        {/* Subtle ambient snow dots */}
        {[24, 54, 174, 198, 40, 188].map((sx, idx) => (
          <circle
            key={idx}
            cx={sx}
            cy={30 + idx * 24}
            r="2"
            fill="#ffffff"
            fillOpacity="0.45"
          />
        ))}

        {/* Trunk */}
        <rect x="100" y="180" width="20" height="24" rx="3" fill="#4f3422" />
        {/* Layered pine silhouette */}
        <polygon points="110,32 72,92 148,92" fill={config.primaryColor} stroke="#367058" strokeWidth="1" />
        <polygon points="110,64 60,136 160,136" fill={config.primaryColor} stroke="#367058" strokeWidth="1" />
        <polygon points="110,100 48,184 172,184" fill={config.primaryColor} stroke="#367058" strokeWidth="1" />

        {/* Garland curves */}
        <path d="M 78 88 Q 110 100 142 88" fill="none" stroke={config.accentColor} strokeWidth="1.2" strokeOpacity="0.45" />
        <path d="M 66 132 Q 110 148 154 132" fill="none" stroke={config.accentColor} strokeWidth="1.2" strokeOpacity="0.45" />
        <path d="M 56 172 Q 110 190 164 172" fill="none" stroke={config.accentColor} strokeWidth="1.2" strokeOpacity="0.45" />

        {/* Sequenced fairy lights */}
        {lights.map((l, idx) => (
          <g key={idx}>
            <circle
              cx={l.x}
              cy={l.y}
              r="7"
              fill={l.c}
              className="ca-tree-glow"
              style={
                reduced
                  ? { opacity: 0.35 }
                  : {
                      animationDelay: `${(idx * 0.18).toFixed(2)}s`,
                      animationDuration: `${(2.4 / Math.max(0.5, config.speed)).toFixed(2)}s`,
                    }
              }
            />
            <circle cx={l.x} cy={l.y} r="3.2" fill={l.c} />
          </g>
        ))}

        {/* Radiant Star Topper */}
        <g className="ca-tree-star">
          <circle cx="110" cy="24" r="16" fill={config.accentColor} fillOpacity="0.22" />
          <polygon
            points="110,10 113.8,20 124,20.5 116,27 118.8,37 110,31 101.2,37 104,27 96,20.5 106.2,20"
            fill={config.accentColor}
          />
        </g>
      </svg>
    </div>
  );
}

/* ============================================================================
   23. ROSE PETAL HEART
   ============================================================================ */
interface Petal {
  x: number;
  y: number;
  tx: number;
  ty: number;
  angle: number;
  vAngle: number;
  size: number;
  color: string;
  phase: number;
}

export function RosePetalHeartAnimation({
  config,
  performanceProfile,
  motionPreference,
  paused,
  seekProgress,
  compact,
}: AnimationRenderProps) {
  const petalsRef = useRef<Petal[]>([]);

  const canvasRef = useManagedCanvas({
    paused,
    motionPreference,
    performanceProfile,
    seekProgress,
    deps: [config.primaryColor, config.secondaryColor, config.accentColor, config.density, config.speed, compact],
    onInit: (w, h) => {
      const count = resolveParticleBudget(72, config.density, performanceProfile, compact);
      const scale = Math.min(w, h) * 0.022;
      const cx = w / 2;
      const cy = h * 0.48;
      const colors = [config.primaryColor, config.secondaryColor, config.accentColor];
      petalsRef.current = Array.from({ length: count }, (_, i) => {
        const t = (i / count) * Math.PI * 2;
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        return {
          x: ((i * 83) % 100) / 100 * w,
          y: ((i * 47) % 100) / 100 * h,
          tx: cx + hx * scale,
          ty: cy + hy * scale,
          angle: t,
          vAngle: 1.2 + (i % 4) * 0.4,
          size: (compact ? 4.5 : 6.5) + (i % 3),
          color: colors[i % colors.length]!,
          phase: i * 0.35,
        };
      });
    },
    onDraw: ({ ctx, width, height, timeSec, deltaSec, isStaticFrame }) => {
      ctx.clearRect(0, 0, width, height);
      // Cycle smoothly between swirling and heart composition
      const progress =
        isStaticFrame && typeof seekProgress !== 'number'
          ? 0.96
          : typeof seekProgress === 'number'
            ? seekProgress
            : 0.5 + 0.5 * Math.sin(timeSec * 0.55 * config.speed - Math.PI / 2);

      for (const p of petalsRef.current) {
        const swirlX = p.tx + Math.cos(timeSec * 1.1 + p.phase) * 90 * (1 - progress);
        const swirlY = p.ty + Math.sin(timeSec * 0.9 + p.phase) * 60 * (1 - progress);
        if (!isStaticFrame) {
          p.x += (swirlX - p.x) * Math.min(1, deltaSec * 4.5);
          p.y += (swirlY - p.y) * Math.min(1, deltaSec * 4.5);
          p.angle += p.vAngle * deltaSec;
        } else {
          p.x = swirlX;
          p.y = swirlY;
        }

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = 0.82 * config.intensity;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.58, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    },
  });

  return (
    <div
      className="ca-atmo-layer ca-rose-heart"
      data-animation-id="23-rose-petal-heart"
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="ca-full-canvas" />
    </div>
  );
}

/* ============================================================================
   24. RIBBON AND STREAMER CELEBRATION
   ============================================================================ */
interface Streamer {
  x: number;
  y: number;
  vx: number;
  vy: number;
  length: number;
  amp: number;
  freq: number;
  phase: number;
  color: string;
}

export function RibbonStreamerCelebrationAnimation({
  config,
  performanceProfile,
  motionPreference,
  paused,
  seekProgress,
  compact,
}: AnimationRenderProps) {
  const streamersRef = useRef<Streamer[]>([]);

  const canvasRef = useManagedCanvas({
    paused,
    motionPreference,
    performanceProfile,
    seekProgress,
    deps: [config.primaryColor, config.secondaryColor, config.accentColor, config.density, config.speed, compact],
    onInit: (w, h) => {
      const count = resolveParticleBudget(22, config.density, performanceProfile, compact);
      const colors = [config.primaryColor, config.secondaryColor, config.accentColor];
      streamersRef.current = Array.from({ length: count }, (_, i) => ({
        x: ((i * 61) % 100) / 100 * w,
        y: ((i * 41) % 100) / 100 * h,
        vx: ((i % 5) - 2) * 14,
        vy: 38 + (i % 4) * 18,
        length: compact ? 36 : 56,
        amp: 8 + (i % 4) * 3,
        freq: 0.14 + (i % 3) * 0.04,
        phase: i * 1.1,
        color: colors[i % colors.length]!,
      }));
    },
    onDraw: ({ ctx, width, height, timeSec, deltaSec, isStaticFrame }) => {
      ctx.clearRect(0, 0, width, height);
      for (const s of streamersRef.current) {
        if (!isStaticFrame) {
          s.y += s.vy * config.speed * deltaSec;
          s.x += (s.vx + Math.sin(timeSec * 1.8 + s.phase) * 18) * deltaSec;
          if (s.y - s.length > height + 10) {
            s.y = -20;
            s.x = Math.random() * width;
          }
        }
        ctx.strokeStyle = s.color;
        ctx.lineWidth = compact ? 2.4 : 3.4;
        ctx.lineCap = 'round';
        ctx.globalAlpha = 0.84 * config.intensity;
        ctx.beginPath();
        const segments = 10;
        for (let k = 0; k <= segments; k++) {
          const dy = -(k / segments) * s.length;
          const dx = Math.sin(timeSec * 4 * config.speed + s.phase + k * s.freq * 6) * s.amp;
          if (k === 0) ctx.moveTo(s.x + dx, s.y + dy);
          else ctx.lineTo(s.x + dx, s.y + dy);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    },
  });

  return (
    <div
      className="ca-atmo-layer ca-ribbons"
      data-animation-id="24-ribbon-streamer-celebration"
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="ca-full-canvas" />
    </div>
  );
}
