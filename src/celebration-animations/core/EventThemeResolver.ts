import type { CountdownEvent } from '../../types/countdown';
import type {
  AnimationId,
  ChoreographyPreset,
  PublishedAnimationConfig,
} from './types';
import { DEFAULT_CHOREOGRAPHY_PRESETS } from '../presets/choreographyPresets';

export interface ResolvedThemeAnimations {
  preset: ChoreographyPreset;
  countdownMechanic: AnimationId;
  ambientEnvironment: AnimationId;
  celebrationEffect: AnimationId;
  narrativeTransition: AnimationId;
}

/**
 * Deterministically resolves the best-fitting choreography preset and compatible
 * animation roles for any general or personal countdown event.
 */
export function resolveEventThemeAnimations(
  event: CountdownEvent,
  publishedConfig?: PublishedAnimationConfig | null
): ResolvedThemeAnimations {
  const presets =
    publishedConfig && publishedConfig.presets.length > 0
      ? publishedConfig.presets
      : DEFAULT_CHOREOGRAPHY_PRESETS;
  const assignment = publishedConfig?.assignments?.[event.id];

  // 1. Respect explicit administrator preset assignment
  if (assignment) {
    const assignedPreset = presets.find(p => p.id === assignment.presetId);
    if (assignedPreset) {
      return deriveRolesFromPreset(assignedPreset, event);
    }
  }

  // 1b. Respect event creator's chosen choreography preset when available
  if (event.preferredPresetId) {
    const creatorPreset = presets.find(p => p.id === event.preferredPresetId);
    if (creatorPreset) {
      return deriveRolesFromPreset(creatorPreset, event);
    }
  }

  // 2. Match by event title / subtitle / slug keywords first (e.g. Graduation, Birthday, Christmas)
  const haystack = `${event.title} ${event.subtitle} ${event.slug} ${event.category}`.toLowerCase();
  for (const preset of presets) {
    if (preset.keywords.some(kw => kw && haystack.includes(kw.toLowerCase()))) {
      return deriveRolesFromPreset(preset, event);
    }
  }

  // 3. Match by configured visual themeId
  const byTheme = presets.find(p => p.eventThemes.includes(event.visual.themeId));
  if (byTheme) {
    return deriveRolesFromPreset(byTheme, event);
  }

  // 4. Match by event category
  const byCategory = presets.find(p => p.categories.includes(event.category));
  if (byCategory) {
    return deriveRolesFromPreset(byCategory, event);
  }

  // 5. Fallback cleanly to New Year or first available preset
  return deriveRolesFromPreset(presets[0] || DEFAULT_CHOREOGRAPHY_PRESETS[0]!, event);
}

function deriveRolesFromPreset(
  preset: ChoreographyPreset,
  event: CountdownEvent
): ResolvedThemeAnimations {
  const text = `${event.title} ${event.slug}`.toLowerCase();
  const themeId = event.visual.themeId;

  if (themeId === 'christmas' || text.includes('christmas')) {
    return {
      preset,
      countdownMechanic: '01-grand-flip-clock',
      ambientEnvironment: '18-snowfall-crystal-drift',
      celebrationEffect: '22-christmas-light-symphony',
      narrativeTransition: '26-magical-gift-reveal',
    };
  }
  if (themeId === 'valentines' || themeId === 'personal-rose' || text.includes('valentine') || text.includes('anniversary') || text.includes('wedding')) {
    return {
      preset,
      countdownMechanic: '05-infinite-countdown-rings',
      ambientEnvironment: '14-aurora-curtains',
      celebrationEffect: '23-rose-petal-heart',
      narrativeTransition: '27-love-letter-unfold',
    };
  }
  if (text.includes('graduation') || text.includes('convocation') || text.includes('commencement')) {
    return {
      preset,
      countdownMechanic: '04-midnight-clock-sweep',
      ambientEnvironment: '16-cinematic-parallax-world',
      celebrationEffect: '20-confetti-explosion',
      narrativeTransition: '28-graduation-flight',
    };
  }
  if (text.includes('birthday') || text.includes('party')) {
    return {
      preset,
      countdownMechanic: '03-3d-cube-countdown',
      ambientEnvironment: '13-golden-dust-universe',
      celebrationEffect: '21-floating-celebration-balloons',
      narrativeTransition: '26-magical-gift-reveal',
    };
  }
  if (event.category === 'independence' as never || themeId === 'independence' || text.includes('independence')) {
    return {
      preset,
      countdownMechanic: '02-split-flap-countdown',
      ambientEnvironment: '16-cinematic-parallax-world',
      celebrationEffect: '24-ribbon-streamer-celebration',
      narrativeTransition: '30-global-celebration-wave',
    };
  }
  if (themeId === 'cultural' || themeId === 'seasonal') {
    return {
      preset,
      countdownMechanic: '06-golden-hourglass',
      ambientEnvironment: '15-divine-light-reveal',
      celebrationEffect: '24-ribbon-streamer-celebration',
      narrativeTransition: '29-liquid-portal-transition',
    };
  }
  if (themeId === 'new-year' || text.includes('new year')) {
    return {
      preset,
      countdownMechanic: '01-grand-flip-clock',
      ambientEnvironment: '13-golden-dust-universe',
      celebrationEffect: '19-grand-fireworks-engine',
      narrativeTransition: '30-global-celebration-wave',
    };
  }

  return {
    preset,
    countdownMechanic: '01-grand-flip-clock',
    ambientEnvironment: '13-golden-dust-universe',
    celebrationEffect: '20-confetti-explosion',
    narrativeTransition: '25-calendar-page-transformation',
  };
}
