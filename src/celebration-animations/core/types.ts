import type {
  CountdownCategory,
  CountdownEvent,
  CountdownSnapshot,
  CountdownStage,
  CountdownThemeId,
} from '../../types/countdown';
import type { CountdownThemeDefinition } from '../../lib/countdowns/countdownEngine';

export type AnimationId =
  | '01-grand-flip-clock'
  | '02-split-flap-countdown'
  | '03-3d-cube-countdown'
  | '04-midnight-clock-sweep'
  | '05-infinite-countdown-rings'
  | '06-golden-hourglass'
  | '07-cinematic-word-reveal'
  | '08-giant-numeral-takeover'
  | '09-pulse-beat-numbers'
  | '10-particle-number-morph'
  | '11-metallic-letter-draw'
  | '12-freeze-and-reveal-impact'
  | '13-golden-dust-universe'
  | '14-aurora-curtains'
  | '15-divine-light-reveal'
  | '16-cinematic-parallax-world'
  | '17-constellation-formation'
  | '18-snowfall-crystal-drift'
  | '19-grand-fireworks-engine'
  | '20-confetti-explosion'
  | '21-floating-celebration-balloons'
  | '22-christmas-light-symphony'
  | '23-rose-petal-heart'
  | '24-ribbon-streamer-celebration'
  | '25-calendar-page-transformation'
  | '26-magical-gift-reveal'
  | '27-love-letter-unfold'
  | '28-graduation-flight'
  | '29-liquid-portal-transition'
  | '30-global-celebration-wave';

export type AnimationGroup =
  | 'countdown'
  | 'typography'
  | 'atmosphere'
  | 'celebration'
  | 'transition';

export type AnimationRendererType = 'css' | 'svg' | 'canvas' | 'hybrid';

export type PerformanceClass = 'lightweight' | 'balanced' | 'intensive';

export type PerformanceProfile = 'low' | 'balanced' | 'high';

export type MotionPreference = 'full' | 'reduced' | 'minimal' | 'paused';

export type StoryMessageStage =
  | 'welcome'
  | 'journey'
  | 'milestone'
  | 'final-anticipation'
  | 'final-countdown'
  | 'completion'
  | 'afterglow';

export interface AnimationConfig {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  speed: number; // 0.5 .. 2.0
  density: number; // 0.2 .. 1.5
  durationMs: number; // 1200 .. 18000
  intensity: number; // 0.2 .. 1.0
  showDigitalTimer?: boolean;
  metallicFinish?: 'gold' | 'silver' | 'bronze' | 'theme';
  enableSoundCue?: boolean;
}

export interface AnimationRegistryEntry {
  id: AnimationId;
  code: string; // '01' .. '30'
  name: string;
  group: AnimationGroup;
  description: string;
  rendererType: AnimationRendererType;
  supportedThemes: (CountdownThemeId | 'all')[];
  supportedStages: CountdownStage[];
  supportedStoryStages: StoryMessageStage[];
  defaultSettings: AnimationConfig;
  allowedCombinations: AnimationId[];
  performanceClass: PerformanceClass;
  reducedMotionAlternative: string;
  requiredDependencies: string[];
  optionalAudioCue?: string;
}

export interface AnimationChoreographyStep {
  id: string;
  animationId: AnimationId;
  storyStage: StoryMessageStage;
  durationMs: number;
  intensity: number;
  enabled: boolean;
  customColors?: {
    primary?: string;
    accent?: string;
  };
}

export interface ChoreographyPreset {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  eventThemes: CountdownThemeId[];
  categories: CountdownCategory[];
  keywords: string[];
  isSystem: boolean;
  steps: AnimationChoreographyStep[];
  updatedAt: string;
}

export interface EventAnimationAssignment {
  eventId: string;
  presetId: string;
  primaryOverride?: AnimationId;
  supportingOverride?: AnimationId | 'auto' | 'none';
  disabledIds: AnimationId[];
  configOverrides?: Partial<AnimationConfig>;
  updatedAt: string;
}

export interface PublishedAnimationConfig {
  presets: ChoreographyPreset[];
  assignments: Record<string, EventAnimationAssignment>;
  disabledGlobalIds: AnimationId[];
  publishedAt: string | null;
  publishedBy?: string;
}

export interface StoryMessagePayload {
  stage: StoryMessageStage;
  kicker: string;
  headline: string;
  body: string;
}

export interface DirectedAnimationPlan {
  presetId: string;
  presetName: string;
  storyMessage: StoryMessagePayload;
  primary: AnimationId;
  supporting: AnimationId[];
  config: AnimationConfig;
  effectiveMotion: MotionPreference;
  effectiveProfile: PerformanceProfile;
}

export interface AnimationRenderProps {
  animationId: AnimationId;
  event: CountdownEvent;
  snapshot: CountdownSnapshot;
  displayNumbers: { days: number; hours: number; minutes: number; seconds: number };
  theme: CountdownThemeDefinition;
  stage: CountdownStage;
  storyMessage: StoryMessagePayload;
  config: AnimationConfig;
  performanceProfile: PerformanceProfile;
  motionPreference: MotionPreference;
  paused: boolean;
  seekProgress?: number | null; // 0..1 manual preview scrubbing
  compact?: boolean;
  onTriggerAudioCue?: (cueId: string) => void;
}
