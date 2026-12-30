import { Component, type ErrorInfo, type ReactNode } from 'react';
import type { AnimationId, AnimationRenderProps, DirectedAnimationPlan } from './core/types';
import { getAnimationById } from './core/AnimationRegistry';
import {
  Cube3DCountdownAnimation,
  GoldenHourglassAnimation,
  GrandFlipClockAnimation,
  InfiniteCountdownRingsAnimation,
  MidnightClockSweepAnimation,
  SplitFlapCountdownAnimation,
} from './countdown/CountdownMechanicsAnimations';
import {
  CinematicWordRevealAnimation,
  FreezeAndRevealImpactAnimation,
  GiantNumeralTakeoverAnimation,
  MetallicLetterDrawAnimation,
  ParticleNumberMorphAnimation,
  PulseBeatNumbersAnimation,
} from './typography/CinematicTypographyAnimations';
import {
  AuroraCurtainsAnimation,
  CinematicParallaxWorldAnimation,
  ConstellationFormationAnimation,
  DivineLightRevealAnimation,
  GoldenDustUniverseAnimation,
  SnowfallCrystalDriftAnimation,
} from './atmosphere/AtmosphericAnimations';
import {
  ChristmasLightSymphonyAnimation,
  ConfettiExplosionAnimation,
  FloatingCelebrationBalloonsAnimation,
  GrandFireworksEngineAnimation,
  RibbonStreamerCelebrationAnimation,
  RosePetalHeartAnimation,
} from './celebrations/CelebrationAnimations';
import {
  CalendarPageTransformationAnimation,
  GlobalCelebrationWaveAnimation,
  GraduationFlightAnimation,
  LiquidPortalTransitionAnimation,
  LoveLetterUnfoldAnimation,
  MagicalGiftRevealAnimation,
} from './transitions/NarrativeTransitionAnimations';

const ANIMATION_COMPONENT_MAP: Record<AnimationId, (props: AnimationRenderProps) => ReactNode> = {
  '01-grand-flip-clock': GrandFlipClockAnimation,
  '02-split-flap-countdown': SplitFlapCountdownAnimation,
  '03-3d-cube-countdown': Cube3DCountdownAnimation,
  '04-midnight-clock-sweep': MidnightClockSweepAnimation,
  '05-infinite-countdown-rings': InfiniteCountdownRingsAnimation,
  '06-golden-hourglass': GoldenHourglassAnimation,
  '07-cinematic-word-reveal': CinematicWordRevealAnimation,
  '08-giant-numeral-takeover': GiantNumeralTakeoverAnimation,
  '09-pulse-beat-numbers': PulseBeatNumbersAnimation,
  '10-particle-number-morph': ParticleNumberMorphAnimation,
  '11-metallic-letter-draw': MetallicLetterDrawAnimation,
  '12-freeze-and-reveal-impact': FreezeAndRevealImpactAnimation,
  '13-golden-dust-universe': GoldenDustUniverseAnimation,
  '14-aurora-curtains': AuroraCurtainsAnimation,
  '15-divine-light-reveal': DivineLightRevealAnimation,
  '16-cinematic-parallax-world': CinematicParallaxWorldAnimation,
  '17-constellation-formation': ConstellationFormationAnimation,
  '18-snowfall-crystal-drift': SnowfallCrystalDriftAnimation,
  '19-grand-fireworks-engine': GrandFireworksEngineAnimation,
  '20-confetti-explosion': ConfettiExplosionAnimation,
  '21-floating-celebration-balloons': FloatingCelebrationBalloonsAnimation,
  '22-christmas-light-symphony': ChristmasLightSymphonyAnimation,
  '23-rose-petal-heart': RosePetalHeartAnimation,
  '24-ribbon-streamer-celebration': RibbonStreamerCelebrationAnimation,
  '25-calendar-page-transformation': CalendarPageTransformationAnimation,
  '26-magical-gift-reveal': MagicalGiftRevealAnimation,
  '27-love-letter-unfold': LoveLetterUnfoldAnimation,
  '28-graduation-flight': GraduationFlightAnimation,
  '29-liquid-portal-transition': LiquidPortalTransitionAnimation,
  '30-global-celebration-wave': GlobalCelebrationWaveAnimation,
};

interface BoundaryProps {
  fallback?: ReactNode;
  children: ReactNode;
}

interface BoundaryState {
  hasError: boolean;
}

/**
 * Guarantees a decorative animation module can NEVER crash the countdown stage.
 */
export class AnimationErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  public state: BoundaryState = { hasError: false };

  public static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  public componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Graceful silent fallback; countdown remains fully usable
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      return this.props.fallback ?? null;
    }
    return this.props.children;
  }
}

export function CelebrationAnimationRenderer(props: AnimationRenderProps) {
  const Renderer = ANIMATION_COMPONENT_MAP[props.animationId];
  if (!Renderer) return null;
  return (
    <AnimationErrorBoundary>
      <Renderer {...props} />
    </AnimationErrorBoundary>
  );
}

interface CelebrationSupportingLayersProps {
  plan: DirectedAnimationPlan;
  baseProps: Omit<AnimationRenderProps, 'animationId' | 'config'>;
}

/**
 * Renders the Director's supporting atmospheric/celebration backdrop layers
 * cleanly underneath the primary stage typography without obstructing readability.
 */
export function CelebrationSupportingLayers({
  plan,
  baseProps,
}: CelebrationSupportingLayersProps) {
  if (plan.supporting.length === 0) return null;
  return (
    <div className="ca-supporting-stack" aria-hidden="true">
      {plan.supporting.map(id => {
        const meta = getAnimationById(id);
        const layerConfig = meta
          ? {
              ...meta.defaultSettings,
              accentColor: plan.config.accentColor || meta.defaultSettings.accentColor,
              density: Math.min(meta.defaultSettings.density, plan.config.density),
              intensity: Math.min(meta.defaultSettings.intensity, plan.config.intensity),
            }
          : plan.config;
        return (
          <CelebrationAnimationRenderer
            key={id}
            {...baseProps}
            animationId={id}
            config={layerConfig}
          />
        );
      })}
    </div>
  );
}

export function getRegisteredAnimationComponentIds(): AnimationId[] {
  return Object.keys(ANIMATION_COMPONENT_MAP) as AnimationId[];
}
