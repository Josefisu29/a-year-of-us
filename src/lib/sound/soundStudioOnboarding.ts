import type { WrappedProject } from '../../data/seed';
import type { SoundStudioOnboardingState, SoundStudioState } from '../../types/soundStudio';

export type SoundStudioGoalId = 'wrapped-music' | 'sound-effects' | 'my-audio';

export type SoundStudioOnboardingStepId =
  | 'welcome'
  | 'search'
  | 'rights'
  | 'transform'
  | 'toolkit';

export interface SoundStudioOnboardingStep {
  id: SoundStudioOnboardingStepId;
  number: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  highlights: Array<{ title: string; detail: string }>;
}

export const SOUND_STUDIO_ONBOARDING_STEPS: SoundStudioOnboardingStep[] = [
  {
    id: 'welcome',
    number: '01',
    eyebrow: 'SOUND STUDIO WELCOME',
    title: 'Welcome to your Sound Studio',
    subtitle:
      'Discover rights-cleared music, sound effects, and voice notes, convert them automatically into Wrapped-ready audio, and sync them to any story in minutes.',
    highlights: [
      {
        title: 'No API key required',
        detail: 'Openverse, Wikimedia Commons, your Originals catalogue, and My Audio work right out of the box.',
      },
      {
        title: 'Private by default',
        detail: 'Acquired and imported audio stays locally inside your browser using IndexedDB.',
      },
    ],
  },
  {
    id: 'search',
    number: '02',
    eyebrow: 'UNIVERSAL DISCOVERY',
    title: 'Search & filter like a music editor',
    subtitle:
      'Use one search bar to scan open-licence audio, original instrumentals, and your local library with instant filters and inline waveform previews.',
    highlights: [
      {
        title: 'Mood, duration & creator filters',
        detail: 'Toggle mood/cinematic tags, filter by creator or length (Short, Medium, Long), and sort by duration.',
      },
      {
        title: 'Wrapped-Ready Only toggle',
        detail: 'Hide blocked or manual-download items instantly when you need music ready for immediate export.',
      },
      {
        title: 'YouTube preview stays separate',
        detail: 'Search directly on YouTube or paste a video link into the visible player for inspiration only.',
      },
    ],
  },
  {
    id: 'rights',
    number: '03',
    eyebrow: 'LICENCE & RIGHTS GUIDE',
    title: 'Know what is cleared for your Wrapped',
    subtitle:
      'Every open-licence result is independently checked before download so you never accidentally attach restricted music to an export.',
    highlights: [
      {
        title: 'CC0 & Public Domain',
        detail: 'Best for hassle-free Wrapped stories and exports. Confirm both composition and recording for PD marks.',
      },
      {
        title: 'CC BY Attribution',
        detail: 'Allowed for personal and commercial projects when you keep creator and licence credit.',
      },
      {
        title: 'CC BY-SA / NC / ND',
        detail: 'ShareAlike requires manual review; Non-Commercial is personal only; NoDerivatives & Unknown are blocked.',
      },
    ],
  },
  {
    id: 'transform',
    number: '04',
    eyebrow: 'AUTOMATIC CONVERSION',
    title: 'Download & transform automatically',
    subtitle:
      'When you acquire an authorised track—or convert a local file in My Audio—Sound Studio prepares it automatically for smooth Wrapped playback and export.',
    highlights: [
      {
        title: 'Wrapped-ready encoding',
        detail: 'Converts OGG, FLAC, WAV, or WebM into stereo 44.1 kHz MP3, M4A (AAC), or WAV automatically.',
      },
      {
        title: 'Loudness normalization (-16 LUFS)',
        detail: 'Balances track volume with EBU R128 normalization so music never blasts or whispers between scenes.',
      },
      {
        title: 'Optional story trim',
        detail: 'Trim acquired tracks directly to 30s, 60s, or 90s with a smooth fade-out before saving to My Audio.',
      },
    ],
  },
  {
    id: 'toolkit',
    number: '05',
    eyebrow: 'PRODUCTION TOOLKIT',
    title: 'You are ready to score your story',
    subtitle:
      'Pick a starting tab below to search for your first soundtrack, convert an existing audio file, or craft custom effects in Audio Studio.',
    highlights: [
      {
        title: 'Sound Library',
        detail: 'Instant cleared instrumentals, original sound effects, and custom collections.',
      },
      {
        title: 'My Audio & Extractor',
        detail: 'Import voice notes, extract audio from your own local videos, and run one-click Convert for Wrapped.',
      },
      {
        title: 'Audio Studio',
        detail: 'Trim, fade, preview timelines, and generate original procedural sound effects.',
      },
    ],
  },
];

export const TOTAL_SOUND_ONBOARDING_STEPS = SOUND_STUDIO_ONBOARDING_STEPS.length;

export const SOUND_STUDIO_GOALS: Array<{
  id: SoundStudioGoalId;
  title: string;
  summary: string;
  recommendedTab: 'discover' | 'sound-library' | 'my-audio';
  recommendedLabel: string;
}> = [
  {
    id: 'wrapped-music',
    title: 'Score a 2026 Wrapped',
    summary: 'Find cleared background music and convert it automatically to Wrapped-ready MP3.',
    recommendedTab: 'discover',
    recommendedLabel: 'Open Universal Search',
  },
  {
    id: 'sound-effects',
    title: 'Browse sound effects',
    summary: 'Grab celebration chimes, camera shutters, transitions, and ambient beds.',
    recommendedTab: 'sound-library',
    recommendedLabel: 'Browse Sound Library',
  },
  {
    id: 'my-audio',
    title: 'Use my own audio',
    summary: 'Import voice notes, extract audio from local videos, or convert files for Wrapped.',
    recommendedTab: 'my-audio',
    recommendedLabel: 'Open My Audio',
  },
];

export function createDefaultSoundStudioOnboarding(): SoundStudioOnboardingState {
  return {
    completed: false,
    skipped: false,
    bannerDismissed: false,
    currentStep: 0,
    goal: 'wrapped-music',
    hasSearched: false,
    hasPreviewed: false,
    hasAttachedToWrapped: false,
  };
}

export function sanitizeSoundStudioOnboarding(
  raw?: Partial<SoundStudioOnboardingState> | null
): SoundStudioOnboardingState {
  const base = createDefaultSoundStudioOnboarding();
  if (!raw || typeof raw !== 'object') return base;
  const maxStep = TOTAL_SOUND_ONBOARDING_STEPS - 1;
  const stepNum = Number(raw.currentStep);
  const goal: SoundStudioGoalId =
    raw.goal === 'wrapped-music' || raw.goal === 'sound-effects' || raw.goal === 'my-audio'
      ? raw.goal
      : 'wrapped-music';

  return {
    completed: Boolean(raw.completed),
    skipped: Boolean(raw.skipped),
    bannerDismissed: Boolean(raw.bannerDismissed),
    currentStep: Number.isFinite(stepNum) ? Math.max(0, Math.min(maxStep, Math.floor(stepNum))) : 0,
    goal,
    hasSearched: Boolean(raw.hasSearched),
    hasPreviewed: Boolean(raw.hasPreviewed),
    hasAttachedToWrapped: Boolean(raw.hasAttachedToWrapped),
    completedAt: typeof raw.completedAt === 'string' && raw.completedAt ? raw.completedAt : undefined,
  };
}

export interface SoundStudioChecklistItem {
  id: 'search' | 'preview' | 'save' | 'wrapped';
  title: string;
  description: string;
  ctaLabel: string;
  targetTab: 'discover' | 'sound-library' | 'my-audio';
  done: boolean;
}

export function computeSoundStudioChecklist(
  state: SoundStudioState,
  wrappedProjects: WrappedProject[]
): {
  items: SoundStudioChecklistItem[];
  completedCount: number;
  totalCount: number;
  percent: number;
} {
  const ob = sanitizeSoundStudioOnboarding(state.onboarding);
  const DEFAULT_STARTER_FAVOURITES = new Set(['lic-golden-december', 'lic-lagos-sunset']);
  const hasSavedAudio =
    state.userAudioAssets.length > 0 ||
    state.favouriteIds.some(id => !DEFAULT_STARTER_FAVOURITES.has(id)) ||
    state.collections.some(c => !c.isDefault && c.itemIds.length > 0);
  const hasAttachedInProject = wrappedProjects.some(p => Boolean(p.soundtrack?.trackId));

  const items: SoundStudioChecklistItem[] = [
    {
      id: 'search',
      title: 'Search open-licence audio',
      description: 'Try a keyword or mood tag in Universal Search.',
      ctaLabel: 'Search',
      targetTab: 'discover',
      done: Boolean(ob.hasSearched),
    },
    {
      id: 'preview',
      title: 'Preview a waveform track',
      description: 'Tap play on any result card or catalogue theme.',
      ctaLabel: 'Preview',
      targetTab: 'discover',
      done: Boolean(ob.hasPreviewed),
    },
    {
      id: 'save',
      title: 'Acquire or import audio',
      description: 'Save a cleared track, favourite, or local audio file.',
      ctaLabel: 'My Audio',
      targetTab: 'my-audio',
      done: hasSavedAudio,
    },
    {
      id: 'wrapped',
      title: 'Attach to a Wrapped story',
      description: 'Send any cleared track straight into Wrapped Studio.',
      ctaLabel: 'Pick track',
      targetTab: 'sound-library',
      done: Boolean(ob.hasAttachedToWrapped || hasAttachedInProject),
    },
  ];

  const completedCount = items.filter(i => i.done).length;
  const totalCount = items.length;
  const percent = Math.round((completedCount / totalCount) * 100);

  return { items, completedCount, totalCount, percent };
}
