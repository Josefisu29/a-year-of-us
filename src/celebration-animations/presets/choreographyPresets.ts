import type {
  AnimationChoreographyStep,
  AnimationId,
  ChoreographyPreset,
  PublishedAnimationConfig,
  StoryMessageStage,
} from '../core/types';

function makeSteps(
  prefix: string,
  defs: { animationId: AnimationId; storyStage: StoryMessageStage; durationMs: number; intensity?: number }[]
): AnimationChoreographyStep[] {
  return defs.map((d, idx) => ({
    id: `${prefix}-step-${idx + 1}`,
    animationId: d.animationId,
    storyStage: d.storyStage,
    durationMs: d.durationMs,
    intensity: d.intensity ?? 0.85,
    enabled: true,
  }));
}

const SYSTEM_UPDATED_AT = '2026-12-30T00:00:00.000Z';

export const DEFAULT_CHOREOGRAPHY_PRESETS: ChoreographyPreset[] = [
  {
    id: 'preset-new-year-midnight-spectacle',
    name: 'New Year — The Midnight Spectacle',
    subtitle: '04 → 13 → 17 → 08 → 14 → 19 → 10 → 12',
    description:
      'Sweeping midnight dial, golden dust drift, celestial constellations, monumental countdown numerals, aurora sky, grand fireworks, particle morph, and the zero-second reveal.',
    eventThemes: ['new-year', 'personal-midnight'],
    categories: ['worldwide', 'entertainment'],
    keywords: ['new year', 'midnight', '2027', '2028', 'eve', 'countdown'],
    isSystem: true,
    updatedAt: SYSTEM_UPDATED_AT,
    steps: makeSteps('ny', [
      { animationId: '04-midnight-clock-sweep', storyStage: 'welcome', durationMs: 4200 },
      { animationId: '13-golden-dust-universe', storyStage: 'journey', durationMs: 6000 },
      { animationId: '17-constellation-formation', storyStage: 'milestone', durationMs: 5200 },
      { animationId: '08-giant-numeral-takeover', storyStage: 'final-anticipation', durationMs: 4000 },
      { animationId: '14-aurora-curtains', storyStage: 'final-countdown', durationMs: 5000 },
      { animationId: '19-grand-fireworks-engine', storyStage: 'completion', durationMs: 6000, intensity: 0.95 },
      { animationId: '10-particle-number-morph', storyStage: 'completion', durationMs: 3600 },
      { animationId: '12-freeze-and-reveal-impact', storyStage: 'afterglow', durationMs: 3400 },
    ]),
  },
  {
    id: 'preset-christmas-season-of-wonder',
    name: 'Christmas — The Season of Wonder',
    subtitle: '18 → 15 → 22 → 25 → 26 → 12 → 20',
    description:
      'Gentle crystalline snowfall, warm volumetric candlelight, illuminated evergreen symphony, archival calendar turn, magical gift unwrapping, reveal impact, and joyful confetti.',
    eventThemes: ['christmas', 'seasonal'],
    categories: ['religious', 'seasonal'],
    keywords: ['christmas', 'xmas', 'yuletide', 'winter', 'holiday', 'eve'],
    isSystem: true,
    updatedAt: SYSTEM_UPDATED_AT,
    steps: makeSteps('xmas', [
      { animationId: '18-snowfall-crystal-drift', storyStage: 'welcome', durationMs: 6000 },
      { animationId: '15-divine-light-reveal', storyStage: 'journey', durationMs: 5000 },
      { animationId: '22-christmas-light-symphony', storyStage: 'milestone', durationMs: 5500 },
      { animationId: '25-calendar-page-transformation', storyStage: 'final-anticipation', durationMs: 3400 },
      { animationId: '26-magical-gift-reveal', storyStage: 'final-countdown', durationMs: 4200 },
      { animationId: '12-freeze-and-reveal-impact', storyStage: 'completion', durationMs: 3200 },
      { animationId: '20-confetti-explosion', storyStage: 'afterglow', durationMs: 4800 },
    ]),
  },
  {
    id: 'preset-valentines-language-of-love',
    name: "Valentine's Day — The Language of Love",
    subtitle: '14 → 23 → 27 → 07 → 11 → 29',
    description:
      'Rose-tinted aurora curtains, swirling petals converging into a heart, wax-sealed love letter unfolding, editorial word reveal, metallic calligraphy, and organic liquid portal.',
    eventThemes: ['valentines', 'personal-rose'],
    categories: ['cultural', 'personal'],
    keywords: ['valentine', 'love', 'anniversary', 'wedding', 'engagement', 'romance'],
    isSystem: true,
    updatedAt: SYSTEM_UPDATED_AT,
    steps: makeSteps('val', [
      { animationId: '14-aurora-curtains', storyStage: 'welcome', durationMs: 5800 },
      { animationId: '23-rose-petal-heart', storyStage: 'journey', durationMs: 6200 },
      { animationId: '27-love-letter-unfold', storyStage: 'milestone', durationMs: 4200 },
      { animationId: '07-cinematic-word-reveal', storyStage: 'final-anticipation', durationMs: 3400 },
      { animationId: '11-metallic-letter-draw', storyStage: 'completion', durationMs: 3800 },
      { animationId: '29-liquid-portal-transition', storyStage: 'afterglow', durationMs: 3600 },
    ]),
  },
  {
    id: 'preset-birthday-moment-to-shine',
    name: 'Birthday — Your Moment to Shine',
    subtitle: '03 → 21 → 20 → 08 → 19 → 12',
    description:
      'Rotating 3D cube numerals, rising celebration balloons, festive confetti bursts, oversized milestone numerals, fireworks, and a bright birthday reveal.',
    eventThemes: ['personal-gold', 'personal-evergreen'],
    categories: ['personal', 'user-public'],
    keywords: ['birthday', 'bday', 'born', 'turning', 'party', 'milestone'],
    isSystem: true,
    updatedAt: SYSTEM_UPDATED_AT,
    steps: makeSteps('bday', [
      { animationId: '03-3d-cube-countdown', storyStage: 'welcome', durationMs: 4500 },
      { animationId: '21-floating-celebration-balloons', storyStage: 'journey', durationMs: 5800 },
      { animationId: '20-confetti-explosion', storyStage: 'milestone', durationMs: 4800 },
      { animationId: '08-giant-numeral-takeover', storyStage: 'final-countdown', durationMs: 3600 },
      { animationId: '19-grand-fireworks-engine', storyStage: 'completion', durationMs: 5500 },
      { animationId: '12-freeze-and-reveal-impact', storyStage: 'afterglow', durationMs: 3400 },
    ]),
  },
  {
    id: 'preset-graduation-next-chapter',
    name: 'Graduation — The Next Chapter',
    subtitle: '04 → 16 → 11 → 28 → 10 → 12',
    description:
      'Ceremonial clock sweep, architectural parallax horizon, metallic calligraphy, soaring mortarboard caps and diploma reveal, particle morph, and proud reveal impact.',
    eventThemes: ['personal-midnight', 'independence'],
    categories: ['personal', 'community'],
    keywords: ['graduation', 'graduate', 'convocation', 'commencement', 'diploma', 'degree', 'class of'],
    isSystem: true,
    updatedAt: SYSTEM_UPDATED_AT,
    steps: makeSteps('grad', [
      { animationId: '04-midnight-clock-sweep', storyStage: 'welcome', durationMs: 4200 },
      { animationId: '16-cinematic-parallax-world', storyStage: 'journey', durationMs: 5600 },
      { animationId: '11-metallic-letter-draw', storyStage: 'milestone', durationMs: 3800 },
      { animationId: '28-graduation-flight', storyStage: 'final-countdown', durationMs: 4600 },
      { animationId: '10-particle-number-morph', storyStage: 'completion', durationMs: 3600 },
      { animationId: '12-freeze-and-reveal-impact', storyStage: 'afterglow', durationMs: 3400 },
    ]),
  },
];

export function createInitialPublishedConfig(): PublishedAnimationConfig {
  return {
    presets: DEFAULT_CHOREOGRAPHY_PRESETS.map(p => ({
      ...p,
      steps: p.steps.map(s => ({ ...s })),
    })),
    assignments: {},
    disabledGlobalIds: [],
    publishedAt: null,
  };
}

export function duplicateChoreographyPreset(
  preset: ChoreographyPreset,
  newName?: string
): ChoreographyPreset {
  const suffix = Date.now().toString(36).slice(-4);
  return {
    ...preset,
    id: `preset-custom-${suffix}`,
    name: newName || `${preset.name} (Copy)`,
    isSystem: false,
    updatedAt: new Date().toISOString(),
    steps: preset.steps.map((s, idx) => ({
      ...s,
      id: `custom-${suffix}-step-${idx + 1}`,
      customColors: s.customColors ? { ...s.customColors } : undefined,
    })),
  };
}

export function reorderPresetSteps(
  steps: AnimationChoreographyStep[],
  fromIndex: number,
  toIndex: number
): AnimationChoreographyStep[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= steps.length ||
    toIndex >= steps.length ||
    fromIndex === toIndex
  ) {
    return steps;
  }
  const copy = [...steps];
  const [moved] = copy.splice(fromIndex, 1);
  if (!moved) return steps;
  copy.splice(toIndex, 0, moved);
  return copy;
}

export function formatPresetCodeSequence(steps: AnimationChoreographyStep[]): string {
  return steps
    .filter(s => s.enabled)
    .map(s => s.animationId.slice(0, 2))
    .join(' → ');
}
