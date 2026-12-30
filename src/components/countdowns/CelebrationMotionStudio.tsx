import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Eye,
  Layers,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Send,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  CountdownEvent,
  CountdownSnapshot,
  CountdownStage,
  CountdownThemeId,
} from '../../types/countdown';
import { COUNTDOWN_THEMES } from '../../lib/countdowns/countdownEngine';
import {
  fetchCountdowns,
  subscribeAuthoritativeTick,
} from '../../lib/countdowns/countdownClient';
import {
  subscribeAnimationsRealtime,
  subscribeCatalogRealtime,
  subscribeLocalSync,
} from '../../lib/countdowns/countdownRealtime';
import { CelebrationAnimationRenderer } from '../../celebration-animations/CelebrationAnimationEngine';
import {
  ANIMATION_GROUP_META,
  ANIMATION_REGISTRY,
  areAnimationsCompatible,
  getAnimationById,
  searchAnimations,
} from '../../celebration-animations/core/AnimationRegistry';
import {
  createInitialPublishedConfig,
  duplicateChoreographyPreset,
  formatPresetCodeSequence,
  reorderPresetSteps,
} from '../../celebration-animations/presets/choreographyPresets';
import { resolveEventThemeAnimations } from '../../celebration-animations/core/EventThemeResolver';
import { resolveStoryMessageForStage } from '../../celebration-animations/core/AnimationDirector';
import { AnimationScheduler } from '../../celebration-animations/core/AnimationScheduler';
import {
  clearAdminDraftAnimationConfig,
  fetchPublishedAnimationConfig,
  loadAdminDraftAnimationConfig,
  loadCachedPublishedAnimationConfig,
  publishAdminAnimationConfig,
  saveAdminDraftAnimationConfig,
} from '../../celebration-animations/configuration/animationConfigStore';
import type {
  AnimationChoreographyStep,
  AnimationConfig,
  AnimationGroup,
  AnimationId,
  ChoreographyPreset,
  MotionPreference,
  PerformanceClass,
  PerformanceProfile,
  PublishedAnimationConfig,
  StoryMessageStage,
} from '../../celebration-animations/core/types';

interface CelebrationMotionStudioProps {
  isAdminMode?: boolean;
  events?: CountdownEvent[];
  onPublished?: () => void;
  onOpenStage?: (eventId: string) => void;
  onToast: (message: string) => void;
}

const PREVIEW_STAGES: { id: CountdownStage; label: string }[] = [
  { id: 'distant', label: 'Anticipation (Days away)' },
  { id: 'approaching', label: 'Approaching (This week)' },
  { id: 'final-day', label: 'Final 24 Hours' },
  { id: 'final-ten-seconds', label: 'Final 10 Seconds' },
  { id: 'arrival', label: 'Grand Reveal (Arrival)' },
  { id: 'afterglow', label: 'Afterglow (Celebrated)' },
];

const STORY_STAGE_OPTIONS: { id: StoryMessageStage; label: string }[] = [
  { id: 'welcome', label: 'Welcome / Anticipation' },
  { id: 'journey', label: 'Journey / Approaching' },
  { id: 'milestone', label: 'Milestone / Final Day' },
  { id: 'final-anticipation', label: 'Final Minutes' },
  { id: 'final-countdown', label: 'Final 10 Seconds' },
  { id: 'completion', label: 'Grand Reveal' },
  { id: 'afterglow', label: 'Afterglow' },
];

const THEME_PREVIEW_META: Record<
  CountdownThemeId,
  { title: string; subtitle: string; greeting: string; category: CountdownEvent['category'] }
> = {
  'new-year': {
    title: 'New Year 2027',
    subtitle: 'Counting down to midnight together around the world',
    greeting: 'Happy New Year 2027',
    category: 'worldwide',
  },
  christmas: {
    title: 'Christmas Day',
    subtitle: 'Warm lights, gratitude, and quiet winter wonder',
    greeting: 'Merry Christmas',
    category: 'religious',
  },
  valentines: {
    title: "Valentine's Day",
    subtitle: 'Celebrating love, devotion, and shared moments',
    greeting: "Happy Valentine's Day",
    category: 'worldwide',
  },
  independence: {
    title: 'Independence Day',
    subtitle: 'Honoring heritage, unity, and national celebration',
    greeting: 'Happy Independence Day',
    category: 'national',
  },
  cultural: {
    title: 'Festival of Lights',
    subtitle: 'Gathering across traditions, lantern light, and joy',
    greeting: 'Joyous Celebration',
    category: 'cultural',
  },
  seasonal: {
    title: 'Summer Solstice',
    subtitle: 'Welcoming the brightest horizon of the year',
    greeting: 'Welcome the New Season',
    category: 'seasonal',
  },
  'personal-gold': {
    title: 'Class of 2026 Graduation',
    subtitle: 'Stepping boldly into the next chapter together',
    greeting: 'Congratulations, Graduates!',
    category: 'personal',
  },
  'personal-evergreen': {
    title: 'Our 10th Anniversary',
    subtitle: 'Ten years of laughter, home, and memories kept',
    greeting: 'Happy Anniversary',
    category: 'personal',
  },
  'personal-midnight': {
    title: 'Milestone Birthday',
    subtitle: 'Here is to another bright year worth celebrating',
    greeting: 'Happy Birthday!',
    category: 'personal',
  },
  'personal-rose': {
    title: 'Our Wedding Day',
    subtitle: 'Two stories becoming one unforgettable celebration',
    greeting: 'Forever Begins Today',
    category: 'personal',
  },
  'dawn-lilac': {
    title: 'Dawn Lilac Celebration',
    subtitle: 'Soft violet twilight welcoming a fresh chapter together',
    greeting: 'A Bright New Dawn',
    category: 'personal',
  },
};

function buildSyntheticPreviewEvent(themeId: CountdownThemeId): CountdownEvent {
  const theme = COUNTDOWN_THEMES[themeId] || COUNTDOWN_THEMES['new-year'];
  const meta = THEME_PREVIEW_META[themeId] || THEME_PREVIEW_META['new-year'];
  const nowIso = new Date().toISOString();
  return {
    id: `preview-${themeId}`,
    slug: `preview-${themeId}`,
    kind: 'general',
    title: meta.title,
    subtitle: meta.subtitle,
    description: meta.subtitle,
    category: meta.category,
    regions: ['GLOBAL'],
    locationLabel: 'Global Preview Stage',
    timingMode: 'local-time',
    targetUtc: '2027-01-01T00:00:00.000Z',
    timeZone: 'UTC',
    allowTimezoneSwitch: true,
    recurrence: 'annual',
    privacy: 'public',
    lifecycleStatus: 'published',
    featured: true,
    featuredOrder: 1,
    ownerId: 'preview',
    ownerDisplayName: 'A Year of Us',
    visual: {
      themeId,
      accentColor: theme.accent,
      typography: 'editorial-serif',
      countdownStyle: 'classic-grid',
      particleStyle: 'gold-motes',
      enableParallax: true,
    },
    audio: {
      defaultVolume: 0.4,
      silentByDefault: true,
    },
    participation: {
      allowJoin: true,
      allowWishes: true,
      wishModerationMode: 'auto-filter',
      allowReactions: true,
      showParticipantList: true,
      allowCountryRepresentation: true,
    },
    milestones: ['7d', '1d', '1h', '10m', '1m', 'arrival'],
    milestoneMessages: [],
    encouragementCategory: 'celebration',
    afterglow: {
      durationHours: 24,
      greetingHeadline: meta.greeting,
      celebrationMessage: meta.subtitle,
      thankYouMessage: 'Thank you for counting down together on A Year of Us.',
      allowMemoryPreservation: true,
      showNextCelebrations: true,
    },
    metrics: {
      verifiedParticipants: 128,
      activeMembers: 128,
      liveViewers: 14,
      wishCount: 24,
      reactionCount: 68,
      shareCount: 19,
      impressions: 420,
      visits: 210,
      stageVisits: 185,
      completions: 12,
    },
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

function buildSyntheticSnapshot(eventId: string, stage: CountdownStage, tickSec: number): CountdownSnapshot {
  const nowMs = Date.now();
  const baseSeconds =
    stage === 'final-ten-seconds'
      ? 10 - (tickSec % 10)
      : stage === 'arrival' || stage === 'afterglow'
        ? 0
        : 59 - (tickSec % 60);
  const days = stage === 'distant' ? 42 : stage === 'approaching' ? 5 : 0;
  const hours = stage === 'distant' ? 14 : stage === 'approaching' ? 8 : stage === 'final-day' ? 11 : 0;
  const minutes = stage === 'final-ten-seconds' || stage === 'arrival' || stage === 'afterglow' ? 0 : 28;
  const totalSecondsRemaining =
    stage === 'arrival' || stage === 'afterglow'
      ? 0
      : days * 86400 + hours * 3600 + minutes * 60 + baseSeconds;
  const remainingMs = totalSecondsRemaining * 1000;
  return {
    eventId,
    isInvalidDate: false,
    stage,
    runtimeStatus: stage === 'afterglow' ? 'celebrated' : stage === 'arrival' ? 'live' : 'upcoming',
    effectiveTimeZone: 'UTC',
    targetInstantMs: nowMs + remainingMs,
    endInstantMs: nowMs + remainingMs + 3_600_000,
    afterglowEndsMs: nowMs + remainingMs + 86_400_000,
    nowMs,
    remainingMs,
    totalSecondsRemaining,
    days,
    hours,
    minutes,
    seconds: baseSeconds,
    progressPercent: stage === 'arrival' || stage === 'afterglow' ? 100 : stage === 'final-ten-seconds' ? 98 : 64,
    occurrenceKey: '2027-01-01',
    targetDateFormatted: 'January 1, 2027',
    targetTimeFormatted: '12:00 AM',
  };
}

export default function CelebrationMotionStudio({
  isAdminMode = false,
  events: providedEvents,
  onPublished,
  onOpenStage,
  onToast,
}: CelebrationMotionStudioProps) {
  const [activeTab, setActiveTab] = useState<'gallery' | 'presets' | 'assignments'>('gallery');

  const [publishedConfig, setPublishedConfig] = useState<PublishedAnimationConfig>(() =>
    loadCachedPublishedAnimationConfig()
  );
  const [draftConfig, setDraftConfig] = useState<PublishedAnimationConfig>(() =>
    loadAdminDraftAnimationConfig(loadCachedPublishedAnimationConfig())
  );
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);
  const [publishBusy, setPublishBusy] = useState(false);
  const [events, setEvents] = useState<CountdownEvent[]>(providedEvents || []);

  // Gallery filters & live sandbox state
  const [searchQuery, setSearchQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<AnimationGroup | 'all'>('all');
  const [perfFilter, setPerfFilter] = useState<PerformanceClass | 'all'>('all');

  const [selectedId, setSelectedId] = useState<AnimationId>('01-grand-flip-clock');
  const [supportingLayerId, setSupportingLayerId] = useState<AnimationId | 'none'>('13-golden-dust-universe');
  const [previewTheme, setPreviewTheme] = useState<CountdownThemeId>('new-year');
  const [previewStage, setPreviewStage] = useState<CountdownStage>('distant');
  const [motionPref, setMotionPref] = useState<MotionPreference>('full');
  const [perfProfile, setPerfProfile] = useState<PerformanceProfile>('balanced');
  const [isPlaying, setIsPlaying] = useState(true);
  const [manualSeek, setManualSeek] = useState<number | null>(null);
  const [progressDisplay, setProgressDisplay] = useState(0.5);
  const [tickSec, setTickSec] = useState(0);
  const [liveConfig, setLiveConfig] = useState<AnimationConfig>(() => {
    const first = getAnimationById('01-grand-flip-clock');
    return first
      ? { ...first.defaultSettings }
      : {
          primaryColor: '#16231d',
          secondaryColor: '#253930',
          accentColor: '#e2bc72',
          speed: 1,
          density: 0.85,
          durationMs: 2400,
          intensity: 0.85,
        };
  });

  // Choreography Preset builder state
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    () => draftConfig.presets[0]?.id || 'preset-new-year-midnight-spectacle'
  );
  const [newStepAnimId, setNewStepAnimId] = useState<AnimationId>('19-grand-fireworks-engine');
  const [presetPlaying, setPresetPlaying] = useState(false);
  const [presetStepIdx, setPresetStepIdx] = useState(0);
  const [presetProgress, setPresetProgress] = useState(0.35);
  const presetSchedulerRef = useRef<AnimationScheduler | null>(null);
  const previewPanelRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (providedEvents) {
      setEvents(providedEvents);
      if (providedEvents.length > 0) return;
    }
    void fetchCountdowns({ sort: 'featured', pageSize: 24 })
      .then(res => setEvents(res.events))
      .catch(() => {
        /* synthetic preview stays active */
      });
  }, [providedEvents]);

  useEffect(() => {
    void fetchPublishedAnimationConfig().then(cfg => {
      setPublishedConfig(cfg);
      setDraftConfig(isAdminMode ? loadAdminDraftAnimationConfig(cfg) : cfg);
    });
  }, [isAdminMode]);

  const updateDraft = useCallback(
    (updater: (prev: PublishedAnimationConfig) => PublishedAnimationConfig) => {
      setDraftConfig(prev => {
        const next = updater(prev);
        if (isAdminMode) {
          saveAdminDraftAnimationConfig(next);
        }
        return next;
      });
    },
    [isAdminMode]
  );

  const hasDraftChanges = useMemo(() => {
    if (!isAdminMode) return false;
    return (
      JSON.stringify({
        presets: draftConfig.presets,
        assignments: draftConfig.assignments,
        disabledGlobalIds: draftConfig.disabledGlobalIds,
      }) !==
      JSON.stringify({
        presets: publishedConfig.presets,
        assignments: publishedConfig.assignments,
        disabledGlobalIds: publishedConfig.disabledGlobalIds,
      })
    );
  }, [isAdminMode, draftConfig, publishedConfig]);

  useEffect(() => {
    const applyPublishedConfig = (cfg: PublishedAnimationConfig) => {
      setPublishedConfig(cfg);
      if (!isAdminMode || !hasDraftChanges) {
        setDraftConfig(isAdminMode ? loadAdminDraftAnimationConfig(cfg) : cfg);
      }
    };

    const unsubAnim = subscribeAnimationsRealtime(
      msg => {
        if (msg.type === 'animations:updated' && msg.config) {
          applyPublishedConfig(msg.config);
        }
      },
      () => {
        void fetchPublishedAnimationConfig().then(applyPublishedConfig).catch(() => {});
      }
    );

    const unsubCatalog = subscribeCatalogRealtime(msg => {
      if ((msg.type === 'catalog:upsert' || msg.type === 'event:updated') && msg.event) {
        const incoming = msg.event;
        setEvents(prev => {
          const idx = prev.findIndex(e => e.id === incoming.id);
          if (idx >= 0) {
            const next = prev.slice();
            next[idx] = incoming;
            return next;
          }
          if (incoming.privacy === 'public' && incoming.lifecycleStatus === 'published') {
            return [incoming, ...prev];
          }
          return prev;
        });
      } else if ((msg.type === 'catalog:remove' || msg.type === 'event:deleted') && msg.eventId) {
        setEvents(prev => prev.filter(e => e.id !== msg.eventId));
      } else if (msg.type === 'catalog:synced') {
        void fetchCountdowns({ sort: 'featured', pageSize: 24 })
          .then(res => setEvents(res.events))
          .catch(() => {});
      }
    });

    const unsubLocal = subscribeLocalSync(sig => {
      if (sig.kind === 'animations-updated') {
        applyPublishedConfig(sig.config);
      }
    });

    return () => {
      unsubAnim();
      unsubCatalog();
      unsubLocal();
    };
  }, [isAdminMode, hasDraftChanges]);

  useEffect(() => {
    if (!isPlaying) return;
    const unsubTick = subscribeAuthoritativeTick(() => {
      setTickSec(t => t + 1);
    });
    const progTimer = window.setInterval(() => {
      setProgressDisplay(p => {
        const step = 0.025 * Math.max(0.3, liveConfig.speed);
        return p + step >= 1 ? 0 : p + step;
      });
    }, 120);
    return () => {
      unsubTick();
      window.clearInterval(progTimer);
    };
  }, [isPlaying, liveConfig.speed]);

  const selectedEntry = useMemo(
    () => getAnimationById(selectedId) || ANIMATION_REGISTRY[0]!,
    [selectedId]
  );

  const handleSelectAnimation = (id: AnimationId) => {
    const entry = getAnimationById(id);
    if (!entry) return;
    setSelectedId(id);
    setLiveConfig({ ...entry.defaultSettings });
    setManualSeek(null);
    setProgressDisplay(0.35);
    if (
      supportingLayerId !== 'none' &&
      (supportingLayerId === id || !areAnimationsCompatible(id, supportingLayerId))
    ) {
      setSupportingLayerId('none');
    }
    if (entry.group === 'celebration' || id === '12-freeze-and-reveal-impact') {
      setPreviewStage('arrival');
    } else if (id === '08-giant-numeral-takeover' || id === '09-pulse-beat-numbers') {
      setPreviewStage('final-ten-seconds');
    } else if (entry.group === 'countdown') {
      setPreviewStage('distant');
    }
    previewPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const filteredAnimations = useMemo(
    () =>
      searchAnimations({
        query: searchQuery,
        group: groupFilter,
        performance: perfFilter,
      }),
    [searchQuery, groupFilter, perfFilter]
  );

  const previewEvent = useMemo(() => buildSyntheticPreviewEvent(previewTheme), [previewTheme]);
  const previewSnapshot = useMemo(
    () => buildSyntheticSnapshot(previewEvent.id, previewStage, tickSec),
    [previewEvent.id, previewStage, tickSec]
  );
  const previewDisplayNumbers = useMemo(
    () => ({
      days: previewSnapshot.days,
      hours: previewSnapshot.hours,
      minutes: previewSnapshot.minutes,
      seconds: previewSnapshot.seconds,
    }),
    [previewSnapshot]
  );
  const previewStoryMessage = useMemo(
    () => resolveStoryMessageForStage(previewEvent, previewSnapshot, previewStage),
    [previewEvent, previewSnapshot, previewStage]
  );
  const previewThemeDef = COUNTDOWN_THEMES[previewTheme] || COUNTDOWN_THEMES['new-year'];

  const compatibleSupportingOptions = useMemo(
    () =>
      ANIMATION_REGISTRY.filter(
        a =>
          a.id !== selectedId &&
          (a.group === 'atmosphere' || a.group === 'celebration') &&
          areAnimationsCompatible(selectedId, a.id)
      ),
    [selectedId]
  );

  const activePreset: ChoreographyPreset = useMemo(
    () =>
      draftConfig.presets.find(p => p.id === selectedPresetId) ||
      draftConfig.presets[0] ||
      createInitialPublishedConfig().presets[0]!,
    [draftConfig.presets, selectedPresetId]
  );

  useEffect(() => {
    if (activeTab !== 'presets') {
      presetSchedulerRef.current?.pause();
      setPresetPlaying(false);
      return;
    }
    const sched = new AnimationScheduler(activePreset.steps, 'distant');
    presetSchedulerRef.current = sched;
    const unsub = sched.subscribe(st => {
      setPresetStepIdx(st.activeStepIndex);
      setPresetProgress(st.progress);
    });
    return () => {
      unsub();
      sched.dispose();
      presetSchedulerRef.current = null;
    };
  }, [activeTab, activePreset.id, activePreset.steps.length]);

  const handleTogglePresetPlay = () => {
    const sched = presetSchedulerRef.current;
    if (!sched) return;
    if (presetPlaying) {
      sched.pause();
      setPresetPlaying(false);
    } else {
      sched.start(Date.now());
      setPresetPlaying(true);
    }
  };

  const handleStepPreset = (delta: number) => {
    const enabledSteps = activePreset.steps.filter(s => s.enabled);
    if (enabledSteps.length === 0) return;
    const nextIdx = (presetStepIdx + delta + enabledSteps.length) % enabledSteps.length;
    presetSchedulerRef.current?.selectStep(nextIdx);
    setPresetStepIdx(nextIdx);
    setPresetProgress(0.3);
  };

  const updateActivePreset = (updater: (preset: ChoreographyPreset) => ChoreographyPreset) => {
    updateDraft(prev => ({
      ...prev,
      presets: prev.presets.map(p => (p.id === activePreset.id ? updater(p) : p)),
    }));
  };

  const handleDuplicatePreset = () => {
    const copy = duplicateChoreographyPreset(activePreset);
    updateDraft(prev => ({ ...prev, presets: [...prev.presets, copy] }));
    setSelectedPresetId(copy.id);
    onToast(`Duplicated "${activePreset.name}" into your draft.`);
  };

  const handleCreateCustomPreset = () => {
    const suffix = Date.now().toString(36).slice(-4);
    const custom: ChoreographyPreset = {
      id: `preset-custom-${suffix}`,
      name: 'Custom Celebration Choreography',
      subtitle: '01 → 13 → 08 → 19',
      description: 'Bespoke sequence built in Celebration Motion Studio.',
      eventThemes: ['personal-evergreen'],
      categories: ['personal'],
      keywords: ['custom'],
      isSystem: false,
      updatedAt: new Date().toISOString(),
      steps: [
        { id: `custom-${suffix}-1`, animationId: '01-grand-flip-clock', storyStage: 'welcome', durationMs: 4000, intensity: 0.85, enabled: true },
        { id: `custom-${suffix}-2`, animationId: '13-golden-dust-universe', storyStage: 'journey', durationMs: 4000, intensity: 0.75, enabled: true },
        { id: `custom-${suffix}-3`, animationId: '08-giant-numeral-takeover', storyStage: 'final-countdown', durationMs: 3000, intensity: 0.95, enabled: true },
        { id: `custom-${suffix}-4`, animationId: '19-grand-fireworks-engine', storyStage: 'completion', durationMs: 5000, intensity: 0.95, enabled: true },
      ],
    };
    updateDraft(prev => ({ ...prev, presets: [...prev.presets, custom] }));
    setSelectedPresetId(custom.id);
    onToast('Created new custom choreography preset.');
  };

  const handleDeleteCustomPreset = (presetId: string) => {
    const target = draftConfig.presets.find(p => p.id === presetId);
    if (!target || target.isSystem) return;
    updateDraft(prev => ({
      ...prev,
      presets: prev.presets.filter(p => p.id !== presetId),
    }));
    setSelectedPresetId(draftConfig.presets[0]?.id || 'preset-new-year-midnight-spectacle');
    onToast(`Removed custom preset "${target.name}".`);
  };

  const handleToggleGlobalDisable = (id: AnimationId) => {
    updateDraft(prev => {
      const exists = prev.disabledGlobalIds.includes(id);
      return {
        ...prev,
        disabledGlobalIds: exists
          ? prev.disabledGlobalIds.filter(x => x !== id)
          : [...prev.disabledGlobalIds, id],
      };
    });
  };

  const handleUpdateEventAssignment = (
    eventId: string,
    patch: {
      presetId?: string;
      primaryOverride?: AnimationId | 'auto';
      supportingOverride?: AnimationId | 'auto' | 'none';
    }
  ) => {
    updateDraft(prev => {
      const existing = prev.assignments[eventId] || {
        eventId,
        presetId: prev.presets[0]?.id || 'preset-new-year-midnight-spectacle',
        disabledIds: [],
        updatedAt: new Date().toISOString(),
      };
      const nextPrimary: AnimationId | undefined =
        patch.primaryOverride !== undefined
          ? patch.primaryOverride === 'auto'
            ? undefined
            : patch.primaryOverride
          : existing.primaryOverride;
      return {
        ...prev,
        assignments: {
          ...prev.assignments,
          [eventId]: {
            ...existing,
            presetId: patch.presetId ?? existing.presetId,
            primaryOverride: nextPrimary,
            supportingOverride: patch.supportingOverride ?? existing.supportingOverride,
            updatedAt: new Date().toISOString(),
          },
        },
      };
    });
  };

  const handleDiscardDraft = () => {
    clearAdminDraftAnimationConfig();
    setDraftConfig(publishedConfig);
    setConfirmPublishOpen(false);
    onToast('Draft changes discarded. Restored live published configuration.');
  };

  const handleRestoreDefaults = () => {
    const defaults = createInitialPublishedConfig();
    updateDraft(() => defaults);
    setSelectedPresetId(defaults.presets[0]!.id);
    onToast('Restored all 5 default choreography presets into draft.');
  };

  const handlePublishDraft = async () => {
    if (!isAdminMode || publishBusy) return;
    setPublishBusy(true);
    try {
      const saved = await publishAdminAnimationConfig(draftConfig);
      setPublishedConfig(saved);
      setDraftConfig(saved);
      setConfirmPublishOpen(false);
      onPublished?.();
      onToast('Celebration Motion configuration published to live events.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to publish animation configuration.');
    } finally {
      setPublishBusy(false);
    }
  };

  const enabledPresetSteps = activePreset.steps.filter(s => s.enabled);
  const currentPresetStep: AnimationChoreographyStep | undefined =
    enabledPresetSteps[presetStepIdx] || enabledPresetSteps[0] || activePreset.steps[0];
  const currentPresetAnimMeta = currentPresetStep
    ? getAnimationById(currentPresetStep.animationId)
    : undefined;
  const presetPreviewStage: CountdownStage =
    currentPresetStep?.storyStage === 'final-countdown'
      ? 'final-ten-seconds'
      : currentPresetStep?.storyStage === 'completion'
        ? 'arrival'
        : currentPresetStep?.storyStage === 'afterglow'
          ? 'afterglow'
          : 'distant';
  const presetPreviewSnap = useMemo(
    () => buildSyntheticSnapshot(previewEvent.id, presetPreviewStage, tickSec),
    [previewEvent.id, presetPreviewStage, tickSec]
  );
  const presetDisplayNumbers = useMemo(
    () => ({
      days: presetPreviewSnap.days,
      hours: presetPreviewSnap.hours,
      minutes: presetPreviewSnap.minutes,
      seconds: presetPreviewSnap.seconds,
    }),
    [presetPreviewSnap]
  );

  return (
    <div className="ca-studio-page">
      <header className="cd-page-header">
        <div>
          <p className="eyebrow">
            {isAdminMode
              ? 'ADMIN CELEBRATION MOTION STUDIO · DRAFT-SAFE PUBLISHING'
              : 'CELEBRATION MOTION LIBRARY · 30 ORIGINAL EXPERIENCES'}
          </p>
          <h2>{isAdminMode ? 'Celebration Motion Studio' : '30 Celebration Animations & Director'}</h2>
          <p className="muted">
            Inspect, configure, and preview all 30 hard-coded countdown mechanics, cinematic typography modules, atmospheric worlds, celebrations, and narrative transitions.
          </p>
        </div>
        <div className="row gap-sm">
          {publishedConfig.publishedAt && (
            <span className="muted" style={{ fontSize: '0.82rem' }}>
              Published {new Date(publishedConfig.publishedAt).toLocaleDateString()}
            </span>
          )}
          {isAdminMode && (
            <button type="button" className="btn btn-soft btn-sm" onClick={handleRestoreDefaults}>
              <RotateCcw size={14} /> Reset defaults
            </button>
          )}
        </div>
      </header>

      {isAdminMode && hasDraftChanges && (
        <div className="ca-draft-banner" role="region" aria-label="Unpublished draft changes">
          <div>
            <strong>Unpublished draft changes</strong>
            <p className="muted">
              Changes remain isolated in your studio draft until you confirm & publish. Live countdowns are unaffected.
            </p>
          </div>
          <div className="row gap-sm">
            <button type="button" className="btn btn-soft btn-sm" onClick={handleDiscardDraft}>
              Discard draft
            </button>
            {confirmPublishOpen ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={publishBusy}
                  onClick={() => void handlePublishDraft()}
                >
                  <Check size={14} /> {publishBusy ? 'Publishing…' : 'Confirm & Publish Live'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setConfirmPublishOpen(false)}
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setConfirmPublishOpen(true)}
              >
                <Send size={14} /> Publish configuration
              </button>
            )}
          </div>
        </div>
      )}

      <div className="cd-category-strip" role="tablist" aria-label="Motion studio sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'gallery'}
          className={`cd-cat-btn ${activeTab === 'gallery' ? 'active' : ''}`}
          onClick={() => setActiveTab('gallery')}
        >
          <Sparkles size={14} /> All 30 Animations ({ANIMATION_REGISTRY.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'presets'}
          className={`cd-cat-btn ${activeTab === 'presets' ? 'active' : ''}`}
          onClick={() => setActiveTab('presets')}
        >
          <Layers size={14} /> Choreography Presets ({draftConfig.presets.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'assignments'}
          className={`cd-cat-btn ${activeTab === 'assignments' ? 'active' : ''}`}
          onClick={() => setActiveTab('assignments')}
        >
          <Sliders size={14} /> Event Assignments ({events.length})
        </button>
      </div>

      {/* TAB 1: 30-ANIMATION PREVIEW GALLERY */}
      {activeTab === 'gallery' && (
        <div className="ca-gallery-workspace">
          <section ref={previewPanelRef} className="ca-preview-panel" aria-label="Interactive animation preview stage">
            <div className="ca-preview-stage-col">
              <div
                className="ca-live-stage"
                style={{
                  background: previewThemeDef.surfaceBg,
                  color: previewThemeDef.textPrimary,
                }}
              >
                <div className="ca-live-stage-scrim" style={{ background: previewThemeDef.scrim }} />

                {supportingLayerId !== 'none' && motionPref !== 'minimal' && (
                  <div className="ca-supporting-stack" aria-hidden="true">
                    <CelebrationAnimationRenderer
                      animationId={supportingLayerId}
                      event={previewEvent}
                      snapshot={previewSnapshot}
                      displayNumbers={previewDisplayNumbers}
                      theme={previewThemeDef}
                      stage={previewStage}
                      storyMessage={previewStoryMessage}
                      config={{
                        ...(getAnimationById(supportingLayerId)?.defaultSettings || liveConfig),
                        accentColor: liveConfig.accentColor,
                      }}
                      motionPreference={motionPref}
                      performanceProfile={perfProfile}
                      paused={!isPlaying || motionPref === 'paused'}
                      seekProgress={manualSeek}
                    />
                  </div>
                )}

                <div className="ca-live-stage-meta">
                  <span style={{ color: liveConfig.accentColor }}>
                    {selectedEntry.code} · {selectedEntry.name}
                  </span>
                  <span>
                    {ANIMATION_GROUP_META[selectedEntry.group].shortLabel} · {selectedEntry.rendererType.toUpperCase()} · {selectedEntry.performanceClass}
                  </span>
                </div>

                <div className="ca-live-stage-canvas">
                  <CelebrationAnimationRenderer
                    animationId={selectedEntry.id}
                    event={previewEvent}
                    snapshot={previewSnapshot}
                    displayNumbers={previewDisplayNumbers}
                    theme={previewThemeDef}
                    stage={previewStage}
                    storyMessage={previewStoryMessage}
                    config={liveConfig}
                    motionPreference={motionPref}
                    performanceProfile={perfProfile}
                    paused={!isPlaying || motionPref === 'paused'}
                    seekProgress={manualSeek}
                  />
                </div>

                <div className="ca-live-stage-controls">
                  <button
                    type="button"
                    className="cd-btn-ghost"
                    onClick={() => {
                      setManualSeek(null);
                      setIsPlaying(p => !p);
                    }}
                  >
                    {isPlaying ? <Pause size={14} /> : <Play size={14} />}
                    {isPlaying ? 'Pause' : 'Play'}
                  </button>
                  <button
                    type="button"
                    className="cd-btn-ghost"
                    onClick={() => {
                      setManualSeek(null);
                      setProgressDisplay(0);
                      setIsPlaying(true);
                    }}
                  >
                    <RotateCcw size={14} /> Replay
                  </button>
                  <label className="ca-scrubber-label">
                    <span>Timeline {Math.round((manualSeek ?? progressDisplay) * 100)}%</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round((manualSeek ?? progressDisplay) * 100)}
                      onChange={e => {
                        const v = Number(e.target.value) / 100;
                        setIsPlaying(false);
                        setManualSeek(v);
                        setProgressDisplay(v);
                      }}
                      aria-label="Scrub animation preview progress"
                    />
                  </label>
                </div>
              </div>

              <div className="ca-selected-summary">
                <p className="ca-selected-desc">{selectedEntry.description}</p>
                <p className="ca-selected-footnote">
                  <strong>Reduced-motion alternative:</strong> {selectedEntry.reducedMotionAlternative}
                  {selectedEntry.optionalAudioCue ? ` · Audio cue: ${selectedEntry.optionalAudioCue}` : ''}
                </p>
              </div>
            </div>

            <aside className="ca-inspector-col">
              <h4>Live Stage Inspector</h4>

              <div className="ca-inspector-grid">
                <label className="cd-field">
                  <span>Event theme</span>
                  <select
                    value={previewTheme}
                    onChange={e => setPreviewTheme(e.target.value as CountdownThemeId)}
                  >
                    {Object.entries(COUNTDOWN_THEMES).map(([tid, meta]) => (
                      <option key={tid} value={tid}>
                        {meta.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="cd-field">
                  <span>Countdown stage</span>
                  <select
                    value={previewStage}
                    onChange={e => setPreviewStage(e.target.value as CountdownStage)}
                  >
                    {PREVIEW_STAGES.map(st => (
                      <option key={st.id} value={st.id}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="cd-field">
                  <span>Supporting backdrop layer</span>
                  <select
                    value={supportingLayerId}
                    onChange={e => setSupportingLayerId(e.target.value as AnimationId | 'none')}
                  >
                    <option value="none">None (solo preview)</option>
                    {compatibleSupportingOptions.map(opt => (
                      <option key={opt.id} value={opt.id}>
                        {opt.code} · {opt.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="cd-field">
                  <span>Motion accessibility</span>
                  <select
                    value={motionPref}
                    onChange={e => setMotionPref(e.target.value as MotionPreference)}
                  >
                    <option value="full">Full Motion</option>
                    <option value="reduced">Reduced Motion</option>
                    <option value="minimal">Minimal Mode</option>
                    <option value="paused">Paused Frame</option>
                  </select>
                </label>

                <label className="cd-field">
                  <span>Performance profile</span>
                  <select
                    value={perfProfile}
                    onChange={e => setPerfProfile(e.target.value as PerformanceProfile)}
                  >
                    <option value="low">Low (Mobile / Battery)</option>
                    <option value="balanced">Balanced (Default)</option>
                    <option value="high">High (Desktop Showcase)</option>
                  </select>
                </label>

                <label className="cd-field">
                  <span>Metallic finish</span>
                  <select
                    value={liveConfig.metallicFinish || 'gold'}
                    onChange={e =>
                      setLiveConfig(prev => ({
                        ...prev,
                        metallicFinish: e.target.value as AnimationConfig['metallicFinish'],
                      }))
                    }
                  >
                    <option value="gold">Gold</option>
                    <option value="silver">Silver</option>
                    <option value="bronze">Bronze</option>
                    <option value="theme">Theme Accent</option>
                  </select>
                </label>
              </div>

              <div className="ca-color-row">
                <label className="ca-color-chip">
                  <span>Primary</span>
                  <input
                    type="color"
                    value={liveConfig.primaryColor}
                    onChange={e => setLiveConfig(p => ({ ...p, primaryColor: e.target.value }))}
                  />
                </label>
                <label className="ca-color-chip">
                  <span>Secondary</span>
                  <input
                    type="color"
                    value={liveConfig.secondaryColor}
                    onChange={e => setLiveConfig(p => ({ ...p, secondaryColor: e.target.value }))}
                  />
                </label>
                <label className="ca-color-chip">
                  <span>Accent</span>
                  <input
                    type="color"
                    value={liveConfig.accentColor}
                    onChange={e => setLiveConfig(p => ({ ...p, accentColor: e.target.value }))}
                  />
                </label>
              </div>

              <div className="ca-sliders-stack">
                <label className="ca-slider-row">
                  <span>Speed ({liveConfig.speed.toFixed(1)}×)</span>
                  <input
                    type="range"
                    min={0.5}
                    max={2}
                    step={0.1}
                    value={liveConfig.speed}
                    onChange={e => setLiveConfig(p => ({ ...p, speed: Number(e.target.value) }))}
                  />
                </label>
                <label className="ca-slider-row">
                  <span>Density ({Math.round(liveConfig.density * 100)}%)</span>
                  <input
                    type="range"
                    min={0.2}
                    max={1.4}
                    step={0.05}
                    value={liveConfig.density}
                    onChange={e => setLiveConfig(p => ({ ...p, density: Number(e.target.value) }))}
                  />
                </label>
                <label className="ca-slider-row">
                  <span>Intensity ({Math.round(liveConfig.intensity * 100)}%)</span>
                  <input
                    type="range"
                    min={0.2}
                    max={1}
                    step={0.05}
                    value={liveConfig.intensity}
                    onChange={e => setLiveConfig(p => ({ ...p, intensity: Number(e.target.value) }))}
                  />
                </label>
                <label className="ca-slider-row">
                  <span>Duration ({(liveConfig.durationMs / 1000).toFixed(1)}s)</span>
                  <input
                    type="range"
                    min={1200}
                    max={10000}
                    step={200}
                    value={liveConfig.durationMs}
                    onChange={e => setLiveConfig(p => ({ ...p, durationMs: Number(e.target.value) }))}
                  />
                </label>
              </div>

              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => setLiveConfig({ ...selectedEntry.defaultSettings })}
              >
                <RotateCcw size={13} /> Reset module settings
              </button>
            </aside>
          </section>

          <div className="ca-filter-bar">
            <label className="ca-search-box">
              <Search size={15} />
              <input
                type="search"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search 30 animations by name, code (01–30), renderer, or mood…"
                aria-label="Search celebration animations"
              />
            </label>

            <div className="ca-group-filters" role="tablist" aria-label="Filter animations by group">
              <button
                type="button"
                className={`cd-cat-btn ${groupFilter === 'all' ? 'active' : ''}`}
                onClick={() => setGroupFilter('all')}
              >
                All ({ANIMATION_REGISTRY.length})
              </button>
              {(Object.keys(ANIMATION_GROUP_META) as AnimationGroup[]).map(g => (
                <button
                  key={g}
                  type="button"
                  className={`cd-cat-btn ${groupFilter === g ? 'active' : ''}`}
                  onClick={() => setGroupFilter(g)}
                >
                  {ANIMATION_GROUP_META[g].shortLabel} (6)
                </button>
              ))}
            </div>

            <select
              aria-label="Filter by performance class"
              className="ca-perf-filter"
              value={perfFilter}
              onChange={e => setPerfFilter(e.target.value as PerformanceClass | 'all')}
            >
              <option value="all">All perf tiers</option>
              <option value="lightweight">Lightweight</option>
              <option value="balanced">Balanced</option>
              <option value="intensive">Intensive</option>
            </select>
          </div>

          <div className="ca-gallery-grid">
            {filteredAnimations.map(anim => {
              const isSelected = anim.id === selectedId;
              const isDisabled = draftConfig.disabledGlobalIds.includes(anim.id);
              return (
                <article
                  key={anim.id}
                  className={`ca-anim-card ${isSelected ? 'is-selected' : ''} ${isDisabled ? 'is-disabled' : ''}`}
                >
                  <div className="ca-anim-card-head">
                    <span className="ca-anim-code">{anim.code}</span>
                    <span className="ca-anim-meta">
                      {ANIMATION_GROUP_META[anim.group].shortLabel} · {anim.rendererType} · {anim.performanceClass}
                    </span>
                  </div>
                  <h4>{anim.name}</h4>
                  <p>{anim.description}</p>
                  <div className="ca-anim-card-foot">
                    <button
                      type="button"
                      className={`btn btn-sm ${isSelected ? 'btn-primary' : 'btn-soft'}`}
                      onClick={() => handleSelectAnimation(anim.id)}
                    >
                      <Eye size={13} /> {isSelected ? 'Previewing' : 'Preview'}
                    </button>
                    {isAdminMode && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => handleToggleGlobalDisable(anim.id)}
                      >
                        {isDisabled ? 'Enable' : 'Disable'}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: CHOREOGRAPHY PRESETS */}
      {activeTab === 'presets' && (
        <div className="ca-presets-layout">
          <aside className="ca-presets-rail cd-panel">
            <div className="cd-panel-head">
              <div>
                <p className="eyebrow">CHOREOGRAPHY PRESETS</p>
                <h3>Sequences ({draftConfig.presets.length})</h3>
              </div>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleCreateCustomPreset}>
                <Plus size={14} /> New
              </button>
            </div>

            <div className="ca-preset-list">
              {draftConfig.presets.map(preset => (
                <button
                  key={preset.id}
                  type="button"
                  className={`ca-preset-item ${preset.id === activePreset.id ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedPresetId(preset.id);
                    setPresetStepIdx(0);
                    setPresetPlaying(false);
                  }}
                >
                  <div className="ca-preset-item-top">
                    <strong>{preset.name}</strong>
                    <span>{preset.isSystem ? 'System' : 'Custom'}</span>
                  </div>
                  <code className="ca-preset-codes">{formatPresetCodeSequence(preset.steps)}</code>
                </button>
              ))}
            </div>
          </aside>

          <section className="ca-preset-editor cd-panel">
            <div className="cd-panel-head">
              <div>
                <p className="eyebrow">
                  {activePreset.isSystem ? 'EDITABLE SYSTEM PRESET' : 'CUSTOM CHOREOGRAPHY PRESET'}
                </p>
                <h3>{activePreset.name}</h3>
                <code className="ca-preset-codes">{formatPresetCodeSequence(activePreset.steps)}</code>
              </div>
              <div className="row gap-xs">
                <button type="button" className="btn btn-soft btn-sm" onClick={handleDuplicatePreset}>
                  <Copy size={13} /> Duplicate
                </button>
                {!activePreset.isSystem && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => handleDeleteCustomPreset(activePreset.id)}
                  >
                    <Trash2 size={13} /> Delete
                  </button>
                )}
              </div>
            </div>

            {currentPresetStep && currentPresetAnimMeta && (
              <div
                className="ca-live-stage ca-preset-stage"
                style={{
                  background: previewThemeDef.surfaceBg,
                  color: previewThemeDef.textPrimary,
                }}
              >
                <div className="ca-live-stage-meta">
                  <span style={{ color: '#e2bc72' }}>
                    Step {presetStepIdx + 1}/{Math.max(1, enabledPresetSteps.length)} · {currentPresetAnimMeta.code}{' '}
                    {currentPresetAnimMeta.name}
                  </span>
                  <span>
                    {currentPresetStep.storyStage} · {(currentPresetStep.durationMs / 1000).toFixed(1)}s
                  </span>
                </div>
                <div className="ca-live-stage-canvas">
                  <CelebrationAnimationRenderer
                    animationId={currentPresetStep.animationId}
                    event={previewEvent}
                    snapshot={presetPreviewSnap}
                    displayNumbers={presetDisplayNumbers}
                    theme={previewThemeDef}
                    stage={presetPreviewStage}
                    storyMessage={resolveStoryMessageForStage(previewEvent, presetPreviewSnap, presetPreviewStage)}
                    config={{
                      ...currentPresetAnimMeta.defaultSettings,
                      intensity: currentPresetStep.intensity,
                      durationMs: currentPresetStep.durationMs,
                      accentColor:
                        currentPresetStep.customColors?.accent || currentPresetAnimMeta.defaultSettings.accentColor,
                      primaryColor:
                        currentPresetStep.customColors?.primary || currentPresetAnimMeta.defaultSettings.primaryColor,
                    }}
                    motionPreference={motionPref}
                    performanceProfile={perfProfile}
                    paused={!presetPlaying}
                    seekProgress={presetPlaying ? null : presetProgress}
                  />
                </div>
                <div className="ca-live-stage-controls">
                  <button type="button" className="cd-btn-ghost" onClick={handleTogglePresetPlay}>
                    {presetPlaying ? <Pause size={14} /> : <Play size={14} />}
                    {presetPlaying ? 'Pause sequence' : 'Play sequence'}
                  </button>
                  <button type="button" className="cd-btn-ghost" onClick={() => handleStepPreset(-1)}>
                    Prev step
                  </button>
                  <button type="button" className="cd-btn-ghost" onClick={() => handleStepPreset(1)}>
                    Next step
                  </button>
                </div>
              </div>
            )}

            <div className="cd-form-two-col">
              <label className="cd-field">
                <span>Preset name</span>
                <input
                  type="text"
                  value={activePreset.name}
                  maxLength={80}
                  onChange={e => updateActivePreset(p => ({ ...p, name: e.target.value }))}
                />
              </label>
              <label className="cd-field">
                <span>Subtitle / Sequence summary</span>
                <input
                  type="text"
                  value={activePreset.subtitle}
                  maxLength={80}
                  onChange={e => updateActivePreset(p => ({ ...p, subtitle: e.target.value }))}
                />
              </label>
            </div>
            <label className="cd-field">
              <span>Description</span>
              <input
                type="text"
                value={activePreset.description}
                maxLength={240}
                onChange={e => updateActivePreset(p => ({ ...p, description: e.target.value }))}
              />
            </label>

            <div className="ca-steps-list">
              {activePreset.steps.map((step, idx) => {
                const meta = getAnimationById(step.animationId);
                return (
                  <div
                    key={step.id}
                    className={`ca-step-row ${idx === presetStepIdx ? 'is-active' : ''} ${!step.enabled ? 'is-muted' : ''}`}
                  >
                    <div className="ca-step-order">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={idx === 0}
                        aria-label="Move step up"
                        onClick={() =>
                          updateActivePreset(p => ({
                            ...p,
                            steps: reorderPresetSteps(p.steps, idx, idx - 1),
                          }))
                        }
                      >
                        <ArrowUp size={13} />
                      </button>
                      <span>{idx + 1}</span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={idx === activePreset.steps.length - 1}
                        aria-label="Move step down"
                        onClick={() =>
                          updateActivePreset(p => ({
                            ...p,
                            steps: reorderPresetSteps(p.steps, idx, idx + 1),
                          }))
                        }
                      >
                        <ArrowDown size={13} />
                      </button>
                    </div>

                    <select
                      aria-label={`Animation for step ${idx + 1}`}
                      value={step.animationId}
                      onChange={e =>
                        updateActivePreset(p => ({
                          ...p,
                          steps: p.steps.map((s, i) =>
                            i === idx ? { ...s, animationId: e.target.value as AnimationId } : s
                          ),
                        }))
                      }
                    >
                      {ANIMATION_REGISTRY.map(a => (
                        <option key={a.id} value={a.id}>
                          {a.code} · {a.name}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label={`Story stage for step ${idx + 1}`}
                      value={step.storyStage}
                      onChange={e =>
                        updateActivePreset(p => ({
                          ...p,
                          steps: p.steps.map((s, i) =>
                            i === idx ? { ...s, storyStage: e.target.value as StoryMessageStage } : s
                          ),
                        }))
                      }
                    >
                      {STORY_STAGE_OPTIONS.map(st => (
                        <option key={st.id} value={st.id}>
                          {st.label}
                        </option>
                      ))}
                    </select>

                    <label className="ca-step-num-input">
                      <span>Duration (ms)</span>
                      <input
                        type="number"
                        min={800}
                        max={20000}
                        step={200}
                        value={step.durationMs}
                        onChange={e =>
                          updateActivePreset(p => ({
                            ...p,
                            steps: p.steps.map((s, i) =>
                              i === idx ? { ...s, durationMs: Number(e.target.value) || 3000 } : s
                            ),
                          }))
                        }
                      />
                    </label>

                    <label className="ca-step-num-input">
                      <span>Intensity</span>
                      <input
                        type="range"
                        min={0.2}
                        max={1}
                        step={0.05}
                        value={step.intensity}
                        onChange={e =>
                          updateActivePreset(p => ({
                            ...p,
                            steps: p.steps.map((s, i) =>
                              i === idx ? { ...s, intensity: Number(e.target.value) } : s
                            ),
                          }))
                        }
                      />
                    </label>

                    <div className="row gap-xs">
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        title={meta ? `Preview ${meta.name}` : 'Preview step'}
                        onClick={() => {
                          presetSchedulerRef.current?.selectStep(idx);
                          setPresetStepIdx(idx);
                        }}
                      >
                        <Eye size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() =>
                          updateActivePreset(p => ({
                            ...p,
                            steps: p.steps.map((s, i) => (i === idx ? { ...s, enabled: !s.enabled } : s)),
                          }))
                        }
                      >
                        {step.enabled ? 'On' : 'Off'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={activePreset.steps.length <= 1}
                        aria-label="Remove step"
                        onClick={() =>
                          updateActivePreset(p => ({
                            ...p,
                            steps: p.steps.filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="ca-add-step-bar">
              <select
                aria-label="Choose animation to append to choreography"
                value={newStepAnimId}
                onChange={e => setNewStepAnimId(e.target.value as AnimationId)}
              >
                {ANIMATION_REGISTRY.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.code} · {a.name} ({ANIMATION_GROUP_META[a.group].shortLabel})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() =>
                  updateActivePreset(p => ({
                    ...p,
                    steps: [
                      ...p.steps,
                      {
                        id: `${p.id}-step-${Date.now().toString(36)}`,
                        animationId: newStepAnimId,
                        storyStage: 'milestone',
                        durationMs: 3600,
                        intensity: 0.85,
                        enabled: true,
                      },
                    ],
                  }))
                }
              >
                <Plus size={14} /> Add to sequence
              </button>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: EVENT ASSIGNMENTS */}
      {activeTab === 'assignments' && (
        <section className="cd-panel">
          <div className="cd-panel-head">
            <div>
              <p className="eyebrow">EVENT THEME RESOLVER & ASSIGNMENTS</p>
              <h3>Choreography mapping per countdown event</h3>
              <p className="muted">
                {isAdminMode
                  ? 'Assign a choreography preset or override primary/supporting animations for any celebration. Publish your draft when ready.'
                  : 'Inspect how the EventThemeResolver automatically pairs each live countdown with its choreography preset and supporting atmosphere.'}
              </p>
            </div>
          </div>

          {events.length === 0 ? (
            <div className="cd-inline-empty">
              <p>No countdown events loaded yet.</p>
            </div>
          ) : (
            <div className="ca-assignment-list">
              {events.map(ev => {
                const resolved = resolveEventThemeAnimations(ev, draftConfig);
                const assign = draftConfig.assignments[ev.id];
                return (
                  <div key={ev.id} className="ca-assignment-row">
                    <div className="ca-assignment-info">
                      <h4>{ev.title}</h4>
                      <p className="muted">
                        Theme: {ev.visual.themeId} · Resolved primary:{' '}
                        {getAnimationById(resolved.countdownMechanic)?.code}{' '}
                        {getAnimationById(resolved.countdownMechanic)?.name} · Atmosphere:{' '}
                        {getAnimationById(resolved.ambientEnvironment)?.name}
                      </p>
                    </div>
                    <div className="ca-assignment-controls">
                      <label className="cd-field">
                        <span>Choreography preset</span>
                        <select
                          disabled={!isAdminMode}
                          value={assign?.presetId || resolved.preset.id}
                          onChange={e =>
                            handleUpdateEventAssignment(ev.id, { presetId: e.target.value })
                          }
                        >
                          {draftConfig.presets.map(p => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="cd-field">
                        <span>Primary override</span>
                        <select
                          disabled={!isAdminMode}
                          value={assign?.primaryOverride || 'auto'}
                          onChange={e =>
                            handleUpdateEventAssignment(ev.id, {
                              primaryOverride: e.target.value as AnimationId | 'auto',
                            })
                          }
                        >
                          <option value="auto">Director Auto</option>
                          {ANIMATION_REGISTRY.map(a => (
                            <option key={a.id} value={a.id}>
                              {a.code} · {a.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="cd-field">
                        <span>Supporting layer</span>
                        <select
                          disabled={!isAdminMode}
                          value={assign?.supportingOverride || 'auto'}
                          onChange={e =>
                            handleUpdateEventAssignment(ev.id, {
                              supportingOverride: e.target.value as AnimationId | 'auto' | 'none',
                            })
                          }
                        >
                          <option value="auto">Director Auto</option>
                          <option value="none">None</option>
                          {ANIMATION_REGISTRY.filter(
                            a => a.group === 'atmosphere' || a.group === 'celebration'
                          ).map(a => (
                            <option key={a.id} value={a.id}>
                              {a.code} · {a.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      {onOpenStage && (
                        <button
                          type="button"
                          className="btn btn-soft btn-sm"
                          onClick={() => onOpenStage(ev.id)}
                        >
                          <Eye size={13} /> Open Stage
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
