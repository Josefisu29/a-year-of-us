import type { CountdownEvent, CountdownSnapshot, CountdownStage } from '../../types/countdown';
import { COUNTDOWN_THEMES } from '../../lib/countdowns/countdownEngine';
import type {
  AnimationConfig,
  AnimationId,
  DirectedAnimationPlan,
  MotionPreference,
  PerformanceProfile,
  PublishedAnimationConfig,
  StoryMessagePayload,
  StoryMessageStage,
} from './types';
import { areAnimationsCompatible, getAnimationById } from './AnimationRegistry';
import { resolveEventThemeAnimations } from './EventThemeResolver';

export function mapCountdownStageToStoryStage(stage: CountdownStage): StoryMessageStage {
  switch (stage) {
    case 'distant':
      return 'welcome';
    case 'approaching':
      return 'journey';
    case 'final-day':
    case 'final-hour':
      return 'milestone';
    case 'final-ten-minutes':
    case 'final-minute':
      return 'final-anticipation';
    case 'final-ten-seconds':
      return 'final-countdown';
    case 'arrival':
    case 'live':
      return 'completion';
    case 'afterglow':
    case 'completed':
      return 'afterglow';
  }
}

export function resolveStoryMessageForStage(
  event: CountdownEvent,
  snapshot: CountdownSnapshot,
  effectiveStage: CountdownStage,
  locale?: string
): StoryMessagePayload {
  const storyStage = mapCountdownStageToStoryStage(effectiveStage);
  const customMilestone = (k: string) =>
    event.milestoneMessages.find(m => m.milestone === k);
  const story = event.story;
  const translation = locale && story?.translations?.[locale] ? story.translations[locale] : undefined;

  switch (storyStage) {
    case 'welcome':
      return {
        stage: 'welcome',
        kicker: story?.purpose ? `PURPOSE · ${story.purpose.slice(0, 64).toUpperCase()}` : 'MESSAGE OF THE MOMENT · ANTICIPATION',
        headline: story?.intro?.trim() || event.subtitle || `Looking ahead to ${event.title}`,
        body:
          translation?.welcomeMessage?.trim() ||
          story?.welcomeMessage?.trim() ||
          event.personalMessage ||
          `Every day brings us closer to ${snapshot.targetDateFormatted}. Gather your people and leave a wish for the moment.`,
      };
    case 'journey': {
      const m = customMilestone('14d') || customMilestone('7d') || customMilestone('3d');
      const journeyPool = story?.journeyMessages?.filter(Boolean) || [];
      const journeyPick = journeyPool.length > 0 ? journeyPool[snapshot.days % journeyPool.length] : '';
      return {
        stage: 'journey',
        kicker: 'MESSAGE OF THE MOMENT · ON THE WAY',
        headline: m?.headline || `${snapshot.days} ${snapshot.days === 1 ? 'day' : 'days'} until ${event.title}`,
        body:
          journeyPick ||
          m?.body ||
          'The horizon is taking shape—invite loved ones to count down together across every timezone.',
      };
    }
    case 'milestone': {
      const m = customMilestone('1d') || customMilestone('12h') || customMilestone('6h') || customMilestone('1h');
      const encPool = story?.encouragementMessages?.filter(Boolean) || [];
      const encPick = encPool.length > 0 ? encPool[snapshot.hours % encPool.length] : '';
      return {
        stage: 'milestone',
        kicker: 'MESSAGE OF THE MOMENT · MILESTONE REACHED',
        headline: m?.headline || `Final hours before ${event.title}`,
        body:
          encPick ||
          m?.body ||
          'Pause, take a breath, and soak in the quiet excitement before the celebration unfolds.',
      };
    }
    case 'final-anticipation': {
      const m = customMilestone('10m') || customMilestone('1m');
      return {
        stage: 'final-anticipation',
        kicker: 'MESSAGE OF THE MOMENT · FINAL ANTICIPATION',
        headline: m?.headline || 'Almost time — gather close',
        body:
          translation?.finalAnticipationMessage?.trim() ||
          story?.finalAnticipationMessage?.trim() ||
          m?.body ||
          'Minutes remain. Turn on stage ambience if you wish and welcome the final stretch together.',
      };
    }
    case 'final-countdown':
      return {
        stage: 'final-countdown',
        kicker: 'FINAL COUNTDOWN · TOGETHER',
        headline: 'Count every second out loud',
        body: `${event.title} arrives in moments.`,
      };
    case 'completion':
      return {
        stage: 'completion',
        kicker: 'GRAND REVEAL · THE MOMENT HAS ARRIVED',
        headline: event.afterglow.greetingHeadline || `Happy ${event.title}!`,
        body:
          translation?.completionStory?.trim() ||
          story?.completionStory?.trim() ||
          event.afterglow.celebrationMessage ||
          'Celebrating this shared milestone with everyone counting down together.',
      };
    case 'afterglow':
      return {
        stage: 'afterglow',
        kicker: 'AFTERGLOW · MEMORY PRESERVATION',
        headline: event.afterglow.greetingHeadline || `${event.title} — Celebrated`,
        body:
          translation?.postEventMessage?.trim() ||
          story?.postEventMessage?.trim() ||
          event.afterglow.thankYouMessage ||
          'Thank you for sharing this moment. Preserve your favorite wishes and memories to revisit later.',
      };
  }
}

export interface DirectAnimationInput {
  event: CountdownEvent;
  snapshot: CountdownSnapshot;
  effectiveStage: CountdownStage;
  publishedConfig?: PublishedAnimationConfig | null;
  manualPrimaryOverride?: AnimationId | 'auto';
  motionPreference: MotionPreference;
  performanceProfile: PerformanceProfile;
  locale?: string;
}

/**
 * Coordinates the primary visual composition and supporting atmospheric/celebration
 * layers while strictly enforcing performance budgets and reduced-motion accessibility.
 */
export function directEventAnimations(input: DirectAnimationInput): DirectedAnimationPlan {
  const {
    event,
    snapshot,
    effectiveStage,
    publishedConfig,
    manualPrimaryOverride,
    motionPreference,
    performanceProfile,
    locale,
  } = input;

  const theme = COUNTDOWN_THEMES[event.visual.themeId] || COUNTDOWN_THEMES['personal-evergreen'];
  const resolved = resolveEventThemeAnimations(event, publishedConfig);
  const storyMessage = resolveStoryMessageForStage(event, snapshot, effectiveStage, locale);
  const assignment = publishedConfig?.assignments?.[event.id];
  const disabledSet = new Set<AnimationId>([
    ...(publishedConfig?.disabledGlobalIds || []),
    ...(assignment?.disabledIds || []),
  ]);

  // Select primary animation according to stage + preset choreography
  let primary: AnimationId = resolved.countdownMechanic;

  const enabledPresetSteps = resolved.preset.steps.filter(
    s => s.enabled && !disabledSet.has(s.animationId)
  );
  const stageMatchingStep = enabledPresetSteps.find(s => s.storyStage === storyMessage.stage);

  const creatorPreferred = event.preferredAnimationId as AnimationId | undefined;
  if (manualPrimaryOverride && manualPrimaryOverride !== 'auto' && !disabledSet.has(manualPrimaryOverride)) {
    primary = manualPrimaryOverride;
  } else if (assignment?.primaryOverride && !disabledSet.has(assignment.primaryOverride)) {
    primary = assignment.primaryOverride;
  } else if (
    creatorPreferred &&
    getAnimationById(creatorPreferred) &&
    !disabledSet.has(creatorPreferred) &&
    storyMessage.stage !== 'final-countdown' &&
    storyMessage.stage !== 'completion'
  ) {
    primary = creatorPreferred;
  } else {
    switch (storyMessage.stage) {
      case 'welcome':
      case 'journey':
        primary = resolved.countdownMechanic;
        break;
      case 'milestone':
        primary = stageMatchingStep?.animationId || resolved.countdownMechanic;
        break;
      case 'final-anticipation':
        primary = resolved.countdownMechanic === '04-midnight-clock-sweep'
          ? '04-midnight-clock-sweep'
          : '01-grand-flip-clock';
        break;
      case 'final-countdown':
        primary = '08-giant-numeral-takeover';
        break;
      case 'completion':
        primary = '12-freeze-and-reveal-impact';
        break;
      case 'afterglow':
        primary = '07-cinematic-word-reveal';
        break;
    }
  }

  if (disabledSet.has(primary)) {
    primary = '01-grand-flip-clock';
  }

  // Supporting layer discipline: max 1 ambient layer normally; up to 2 during Grand Reveal
  const supporting: AnimationId[] = [];
  const allowSupporting = motionPreference !== 'minimal' && motionPreference !== 'paused';

  if (allowSupporting) {
    const ambientCandidate: AnimationId =
      assignment?.supportingOverride && assignment.supportingOverride !== 'auto' && assignment.supportingOverride !== 'none'
        ? assignment.supportingOverride
        : resolved.ambientEnvironment;

    if (
      assignment?.supportingOverride !== 'none' &&
      !disabledSet.has(ambientCandidate) &&
      ambientCandidate !== primary &&
      areAnimationsCompatible(primary, ambientCandidate)
    ) {
      supporting.push(ambientCandidate);
    }

    // Grand Reveal / Completion pairs impact typography with the event's signature celebration
    if (
      storyMessage.stage === 'completion' &&
      performanceProfile !== 'low' &&
      !disabledSet.has(resolved.celebrationEffect) &&
      resolved.celebrationEffect !== primary &&
      !supporting.includes(resolved.celebrationEffect)
    ) {
      supporting.push(resolved.celebrationEffect);
    }
  }

  // Build merged configuration respecting theme + registry defaults + admin overrides
  const entry = getAnimationById(primary);
  const baseDefaults = entry?.defaultSettings || {
    primaryColor: '#16231d',
    secondaryColor: '#253930',
    accentColor: theme.accent,
    speed: 1,
    density: 0.85,
    durationMs: 2400,
    intensity: 0.85,
  };

  const stepColors = stageMatchingStep?.customColors;
  const config: AnimationConfig = {
    ...baseDefaults,
    accentColor: stepColors?.accent || event.visual.accentColor || theme.accent || baseDefaults.accentColor,
    primaryColor: stepColors?.primary || baseDefaults.primaryColor,
    ...(assignment?.configOverrides || {}),
    intensity:
      motionPreference === 'reduced'
        ? Math.min(0.45, assignment?.configOverrides?.intensity ?? baseDefaults.intensity)
        : assignment?.configOverrides?.intensity ?? baseDefaults.intensity,
    density:
      performanceProfile === 'low'
        ? Math.min(0.45, assignment?.configOverrides?.density ?? baseDefaults.density)
        : assignment?.configOverrides?.density ?? baseDefaults.density,
  };

  return {
    presetId: resolved.preset.id,
    presetName: resolved.preset.name,
    storyMessage,
    primary,
    supporting,
    config,
    effectiveMotion: motionPreference,
    effectiveProfile: performanceProfile,
  };
}
