import type { CSSProperties } from 'react';
import type { CountdownParticleStyle } from '../../types/countdown';
import type { CountdownThemeDefinition } from '../../lib/countdowns/countdownEngine';

interface CardAtmosphereLayerProps {
  enabled: boolean;
  theme: CountdownThemeDefinition;
  particleStyle: CountdownParticleStyle;
  compact?: boolean;
}

export function prefersReducedMotionDefault(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function CardAtmosphereLayer({
  enabled,
  theme,
  particleStyle,
  compact = false,
}: CardAtmosphereLayerProps) {
  if (!enabled) return null;

  const effectiveStyle: CountdownParticleStyle =
    particleStyle && particleStyle !== 'none'
      ? particleStyle
      : theme.defaultParticles && theme.defaultParticles !== 'none'
        ? theme.defaultParticles
        : 'gold-motes';

  const count = compact ? 10 : 16;

  const lightingStyle = {
    '--cd-ambient-accent': theme.accent,
    '--cd-ambient-soft': theme.accentSoft,
  } as CSSProperties;

  return (
    <>
      <div
        className={`cd-ambient-lighting ${compact ? 'is-compact' : ''}`}
        style={lightingStyle}
        aria-hidden="true"
        data-testid="card-ambient-lighting"
      >
        <span className="cd-ambient-orb cd-ambient-orb-1" />
        <span className="cd-ambient-orb cd-ambient-orb-2" />
        <span className="cd-ambient-sheen" />
      </div>

      <div
        className={`cd-particles cd-particles-${effectiveStyle} ${compact ? 'cd-particles-compact' : ''}`}
        aria-hidden="true"
        data-testid="card-particles"
      >
        {Array.from({ length: count }).map((_, idx) => {
          const left = ((idx * 17 + 7) % 92) + 4;
          const delay = -((idx * 1.15) % 8);
          const duration = (compact ? 6.5 : 8.5) + (idx % 5) * 1.3;
          const size = compact ? 4 + (idx % 3) * 1.5 : 5 + (idx % 4) * 1.5;
          return (
            <span
              key={idx}
              className="cd-particle"
              style={{
                left: `${left}%`,
                animationDelay: `${delay.toFixed(2)}s`,
                animationDuration: `${duration.toFixed(2)}s`,
                width: `${size}px`,
                height: effectiveStyle === 'lanterns' ? `${Math.round(size * 1.3)}px` : `${size}px`,
              }}
            />
          );
        })}
      </div>
    </>
  );
}
