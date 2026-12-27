import type { Workspace } from '../data/seed';

export const ONBOARDING_STORAGE_KEY = 'ayou_system_onboarding_v1';

export type OnboardingPersona = 'personal' | 'family' | 'creator' | 'business';

export type OnboardingTargetPage =
  | 'home'
  | 'wrapped'
  | 'sound-studio'
  | 'appreciation'
  | 'appreciation-campaigns'
  | 'people'
  | 'memories'
  | 'calendar'
  | 'letters'
  | 'circles'
  | 'business'
  | 'space'
  | 'usage';

export interface OnboardingState {
  completed: boolean;
  skipped: boolean;
  checklistDismissed: boolean;
  currentStep: number;
  persona: OnboardingPersona;
  exploredSoundStudio: boolean;
  reviewedPrivacy: boolean;
  updatedAt: string | null;
}

export interface OnboardingStepDefinition {
  id: string;
  number: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  highlights: Array<{ title: string; detail: string }>;
}

export interface OnboardingChecklistItem {
  id: string;
  title: string;
  description: string;
  done: boolean;
  targetPage: OnboardingTargetPage;
  ctaLabel: string;
}

export const ONBOARDING_PERSONAS: Array<{
  id: OnboardingPersona;
  title: string;
  summary: string;
  recommendedPages: OnboardingTargetPage[];
}> = [
  {
    id: 'personal',
    title: 'Personal keepsakes',
    summary: 'Save memories, write letters to tomorrow, and build a personal 2026 Wrapped.',
    recommendedPages: ['wrapped', 'memories', 'letters'],
  },
  {
    id: 'family',
    title: 'Family & close friends',
    summary: 'Track birthdays, gather shared circles, and send heartfelt appreciations.',
    recommendedPages: ['people', 'calendar', 'circles'],
  },
  {
    id: 'creator',
    title: 'Creator storytelling',
    summary: 'Choreograph scenes, mix licensed soundtracks, trim clips, and export MP4 videos.',
    recommendedPages: ['wrapped', 'sound-studio', 'memories'],
  },
  {
    id: 'business',
    title: 'Team & client gratitude',
    summary: 'Run personalised appreciation campaigns, greetings, and scannable QR cards.',
    recommendedPages: ['appreciation-campaigns', 'business', 'wrapped'],
  },
];

export const ONBOARDING_STEPS: OnboardingStepDefinition[] = [
  {
    id: 'welcome',
    number: '01',
    eyebrow: 'WELCOME TO A YEAR OF US',
    title: 'Make room for every moment and person.',
    subtitle: 'Tell us how you plan to use your space so we can tailor your workspace shortcuts.',
    highlights: [
      { title: 'Guest friendly', detail: 'Start immediately without creating an account.' },
      { title: 'Private by default', detail: 'Your stories stay on this device unless you choose to share or sync.' },
    ],
  },
  {
    id: 'privacy',
    number: '02',
    eyebrow: 'YOUR SPACE & PRIVACY',
    title: 'You stay in control of where data lives.',
    subtitle: 'Choose local-only privacy, temporary guest hosting, or optional account sync whenever you are ready.',
    highlights: [
      { title: 'Local IndexedDB Vault', detail: 'Notes, people, photos, and drafts autosave right in your browser.' },
      { title: 'Optional Cloud Sync & Hosting', detail: 'Publish password-protected, revocable links with configurable expiry.' },
      { title: 'Encrypted Portable Backups', detail: 'Export passphrase-protected archives from Settings at any time.' },
    ],
  },
  {
    id: 'people-memories',
    number: '03',
    eyebrow: 'PEOPLE, MEMORIES & MOMENTS',
    title: 'Keep the heart of your year organised.',
    subtitle: 'Build a living archive connecting the people you care about to photographs, dates, and future letters.',
    highlights: [
      { title: 'My People & Circles', detail: 'Organise contacts, add birthdays, and collaborate in shared circles.' },
      { title: 'Memory Library & Calendar', detail: 'Store photos, videos, albums, and automatic upcoming countdowns.' },
      { title: 'Letters & Appreciation', detail: 'Write time-sealed letters, greetings, and multi-recipient campaigns.' },
    ],
  },
  {
    id: 'wrapped',
    number: '04',
    eyebrow: '2026 WRAPPED STUDIO',
    title: 'Turn real memories into playable stories.',
    subtitle: 'An 8-step studio built for effortless editing, scene choreography, and reliable browser video exports.',
    highlights: [
      { title: '18 Story Templates', detail: 'From photo journals and milestones to letters and data stories.' },
      { title: 'Scenes, Video Trim & Themes', detail: 'Reorder scenes with drag-and-drop, trim clips, and capture covers.' },
      { title: 'MP4 / WebM & QR Sharing', detail: 'Render playable videos locally or share revocable links with QR codes.' },
    ],
  },
  {
    id: 'sound',
    number: '05',
    eyebrow: 'FREE-FIRST SOUND STUDIO',
    title: 'Add music and sound effects safely.',
    subtitle: 'Discover regional music previews, browse original studio tracks, or import your own audio with clear rights tracking.',
    highlights: [
      { title: '14 Original Themes & 16 SFX', detail: 'Built-in licensed audio works offline and mixes cleanly into exports.' },
      { title: 'Local Audio & AI Import', detail: 'Trim personal files, extract video audio, or import rights-confirmed tracks.' },
      { title: 'Rights-Safe Separation', detail: 'Discovery previews stay separate and are never mixed into exported videos.' },
    ],
  },
  {
    id: 'ready',
    number: '06',
    eyebrow: 'READY TO BEGIN',
    title: 'Your workspace is set up.',
    subtitle: 'Jump straight into your first creation. You can reopen this guide anytime from Overview or My space & settings.',
    highlights: [
      { title: 'Command Search (⌘K)', detail: 'Jump instantly to any person, memory, occasion, or Wrapped draft.' },
      { title: 'Public Usage Tracker', detail: 'Explore live anonymous community totals with zero personal data collected.' },
    ],
  },
];

export const TOTAL_ONBOARDING_STEPS = ONBOARDING_STEPS.length;

export function createDefaultOnboardingState(): OnboardingState {
  return {
    completed: false,
    skipped: false,
    checklistDismissed: false,
    currentStep: 0,
    persona: 'personal',
    exploredSoundStudio: false,
    reviewedPrivacy: false,
    updatedAt: null,
  };
}

export function sanitizeOnboardingState(raw: unknown): OnboardingState {
  const base = createDefaultOnboardingState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const input = raw as Record<string, unknown>;
  const validPersonas: OnboardingPersona[] = ['personal', 'family', 'creator', 'business'];
  const persona = validPersonas.includes(input.persona as OnboardingPersona)
    ? (input.persona as OnboardingPersona)
    : base.persona;
  const stepNum = typeof input.currentStep === 'number' && Number.isFinite(input.currentStep)
    ? Math.max(0, Math.min(TOTAL_ONBOARDING_STEPS - 1, Math.floor(input.currentStep)))
    : 0;
  return {
    completed: Boolean(input.completed),
    skipped: Boolean(input.skipped),
    checklistDismissed: Boolean(input.checklistDismissed),
    currentStep: stepNum,
    persona,
    exploredSoundStudio: Boolean(input.exploredSoundStudio),
    reviewedPrivacy: Boolean(input.reviewedPrivacy),
    updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : null,
  };
}

export const INTRO_SESSION_KEY = 'ayou_intro_seen';

export function shouldAutoOpenOnboarding(state: OnboardingState, search = ''): boolean {
  if (typeof search === 'string' && /[?&]autostart=1(?:&|$)/.test(search)) {
    return false;
  }
  return !state.completed && !state.skipped;
}

export function shouldShowIntroSplash(search = '', alreadySeen = false): boolean {
  if (typeof search === 'string' && /[?&]intro=1(?:&|$)/.test(search)) {
    return true;
  }
  if (typeof search === 'string' && /[?&]autostart=1(?:&|$)/.test(search)) {
    return false;
  }
  return !alreadySeen;
}

export function loadOnboardingState(storage?: Storage): OnboardingState {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return createDefaultOnboardingState();
  try {
    const raw = target.getItem(ONBOARDING_STORAGE_KEY);
    if (!raw) return createDefaultOnboardingState();
    return sanitizeOnboardingState(JSON.parse(raw));
  } catch {
    return createDefaultOnboardingState();
  }
}

export function saveOnboardingState(state: OnboardingState, storage?: Storage): OnboardingState {
  const normalized: OnboardingState = {
    ...sanitizeOnboardingState(state),
    updatedAt: new Date().toISOString(),
  };
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (target) {
    try {
      target.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore private browsing or quota errors
    }
  }
  return normalized;
}

export function getPersonaRecommendation(persona: OnboardingPersona) {
  return ONBOARDING_PERSONAS.find(item => item.id === persona) ?? ONBOARDING_PERSONAS[0];
}

export function computeOnboardingChecklist(
  workspace: Pick<
    Workspace,
    'ownerDisplayName' | 'workspaceName' | 'people' | 'memories' | 'wrappedProjects' | 'lastBackupAt' | 'soundStudio'
  >,
  state: OnboardingState
): { items: OnboardingChecklistItem[]; completedCount: number; totalCount: number; percent: number } {
  const hasProfile = Boolean(workspace.ownerDisplayName?.trim());
  const hasPerson = workspace.people.length > 0;
  const hasMemory = workspace.memories.length > 0;
  const hasWrapped = (workspace.wrappedProjects?.length || 0) > 0;
  const hasSound =
    state.exploredSoundStudio ||
    (workspace.soundStudio?.userAudioAssets.length || 0) > 0 ||
    (workspace.soundStudio?.favouriteIds.length || 0) > 0;
  const hasBackup = Boolean(workspace.lastBackupAt);

  const items: OnboardingChecklistItem[] = [
    {
      id: 'profile',
      title: 'Personalise your space',
      description: 'Add your display name so Wrapped stories and cards carry your signature.',
      done: hasProfile,
      targetPage: 'space',
      ctaLabel: 'Set name',
    },
    {
      id: 'person',
      title: 'Add your first person',
      description: 'Save a friend, family member, or colleague with optional birthday reminders.',
      done: hasPerson,
      targetPage: 'people',
      ctaLabel: 'Add person',
    },
    {
      id: 'memory',
      title: 'Keep a favourite memory',
      description: 'Capture a moment, photo, or short video clip inside your local library.',
      done: hasMemory,
      targetPage: 'memories',
      ctaLabel: 'Add memory',
    },
    {
      id: 'wrapped',
      title: 'Create your 2026 Wrapped',
      description: 'Pick one of 18 templates to build scenes, trim clips, and export MP4 video.',
      done: hasWrapped,
      targetPage: 'wrapped',
      ctaLabel: 'Open Studio',
    },
    {
      id: 'sound',
      title: 'Explore Sound Studio',
      description: 'Preview original themes, sound effects, or import rights-confirmed audio.',
      done: hasSound,
      targetPage: 'sound-studio',
      ctaLabel: 'Browse audio',
    },
    {
      id: 'backup',
      title: 'Protect your collection',
      description: 'Export an encrypted portable backup or configure optional Cloud Sync.',
      done: hasBackup,
      targetPage: 'space',
      ctaLabel: 'Backup options',
    },
  ];

  const completedCount = items.filter(item => item.done).length;
  const totalCount = items.length;
  const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  return { items, completedCount, totalCount, percent };
}
