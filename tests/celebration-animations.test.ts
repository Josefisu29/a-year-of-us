import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ANIMATION_GROUP_META,
  ANIMATION_REGISTRY,
  areAnimationsCompatible,
  getAnimationById,
  getAnimationsByGroup,
  resolveParticleBudget,
  searchAnimations,
} from '../src/celebration-animations/core/AnimationRegistry.ts';
import { getRegisteredAnimationComponentIds } from '../src/celebration-animations/CelebrationAnimationEngine.tsx';
import {
  DEFAULT_CHOREOGRAPHY_PRESETS,
  createInitialPublishedConfig,
  duplicateChoreographyPreset,
  formatPresetCodeSequence,
  reorderPresetSteps,
} from '../src/celebration-animations/presets/choreographyPresets.ts';
import { resolveEventThemeAnimations } from '../src/celebration-animations/core/EventThemeResolver.ts';
import {
  directEventAnimations,
  mapCountdownStageToStoryStage,
  resolveStoryMessageForStage,
} from '../src/celebration-animations/core/AnimationDirector.ts';
import { AnimationScheduler } from '../src/celebration-animations/core/AnimationScheduler.ts';
import type { CountdownEvent, CountdownSnapshot, CountdownThemeId } from '../src/types/countdown.ts';
import type { AnimationGroup } from '../src/celebration-animations/core/types.ts';

function makeEvent(overrides: Partial<CountdownEvent> & { themeId?: CountdownThemeId } = {}): CountdownEvent {
  const nowIso = '2026-12-01T00:00:00.000Z';
  const themeId = overrides.themeId || overrides.visual?.themeId || 'new-year';
  return {
    id: overrides.id || 'ev-test',
    slug: overrides.slug || 'ev-test',
    kind: overrides.kind || 'general',
    title: overrides.title || 'New Year 2027',
    subtitle: overrides.subtitle || 'Counting down together',
    description: overrides.description || 'Shared celebration countdown',
    category: overrides.category || 'worldwide',
    regions: overrides.regions || ['GLOBAL'],
    locationLabel: overrides.locationLabel || 'Global',
    timingMode: overrides.timingMode || 'local-time',
    targetUtc: overrides.targetUtc || '2027-01-01T00:00:00.000Z',
    timeZone: overrides.timeZone || 'UTC',
    allowTimezoneSwitch: true,
    recurrence: 'annual',
    privacy: 'public',
    lifecycleStatus: 'published',
    featured: true,
    featuredOrder: 1,
    ownerId: 'system',
    ownerDisplayName: 'A Year of Us',
    visual: {
      themeId,
      accentColor: '#e2bc72',
      typography: 'editorial-serif',
      countdownStyle: 'classic-grid',
      particleStyle: 'gold-motes',
      enableParallax: true,
      ...(overrides.visual || {}),
    },
    audio: { defaultVolume: 0.4, silentByDefault: true },
    participation: {
      allowJoin: true,
      allowWishes: true,
      wishModerationMode: 'auto-filter',
      allowReactions: true,
      showParticipantList: true,
      allowCountryRepresentation: true,
    },
    milestones: ['7d', '1d', '1h', '10m', '1m', 'arrival'],
    milestoneMessages: overrides.milestoneMessages || [],
    encouragementCategory: 'celebration',
    afterglow: {
      durationHours: 24,
      greetingHeadline: 'Happy Celebration!',
      celebrationMessage: 'The moment has arrived.',
      thankYouMessage: 'Thank you for sharing this moment.',
      allowMemoryPreservation: true,
      showNextCelebrations: true,
      ...(overrides.afterglow || {}),
    },
    metrics: {
      verifiedParticipants: 50,
      activeMembers: 50,
      liveViewers: 5,
      wishCount: 10,
      reactionCount: 20,
      shareCount: 5,
      impressions: 100,
      visits: 80,
      stageVisits: 60,
      completions: 1,
    },
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

function makeSnapshot(stage: CountdownSnapshot['stage'] = 'distant'): CountdownSnapshot {
  const nowMs = Date.UTC(2026, 11, 1, 0, 0, 0);
  const targetInstantMs = Date.UTC(2027, 0, 1, 0, 0, 0);
  const remainingMs = stage === 'arrival' || stage === 'afterglow' ? 0 : 86_400_000 * 30;
  return {
    eventId: 'ev-test',
    isInvalidDate: false,
    stage,
    runtimeStatus: stage === 'afterglow' ? 'celebrated' : stage === 'arrival' ? 'live' : 'upcoming',
    effectiveTimeZone: 'UTC',
    targetInstantMs,
    endInstantMs: targetInstantMs + 3_600_000,
    afterglowEndsMs: targetInstantMs + 86_400_000,
    nowMs,
    remainingMs,
    totalSecondsRemaining: Math.floor(remainingMs / 1000),
    days: stage === 'distant' ? 30 : 0,
    hours: stage === 'distant' ? 12 : 0,
    minutes: stage === 'distant' ? 34 : 0,
    seconds: stage === 'final-ten-seconds' ? 7 : 45,
    progressPercent: stage === 'arrival' || stage === 'afterglow' ? 100 : 50,
    occurrenceKey: '2027-01-01',
    targetDateFormatted: 'January 1, 2027',
    targetTimeFormatted: '12:00 AM',
  };
}

test('Registry contains exactly 30 unique animations spanning all 5 groups (6 per group) and every component is mounted in Engine', () => {
  assert.equal(ANIMATION_REGISTRY.length, 30);

  const ids = new Set(ANIMATION_REGISTRY.map(a => a.id));
  const codes = new Set(ANIMATION_REGISTRY.map(a => a.code));
  assert.equal(ids.size, 30);
  assert.equal(codes.size, 30);

  const componentIds = new Set(getRegisteredAnimationComponentIds());
  assert.equal(componentIds.size, 30);

  const groups: AnimationGroup[] = ['countdown', 'typography', 'atmosphere', 'celebration', 'transition'];
  for (const g of groups) {
    assert.ok(ANIMATION_GROUP_META[g], `Missing group metadata for ${g}`);
    assert.equal(getAnimationsByGroup(g).length, 6, `Expected 6 modules in group ${g}`);
  }

  for (const entry of ANIMATION_REGISTRY) {
    assert.ok(componentIds.has(entry.id), `Engine missing component for ${entry.id}`);
  }
});

// Individual verification test for EACH of the 30 registered animations
for (const entry of ANIMATION_REGISTRY) {
  test(`Animation ${entry.code} (${entry.name}) — metadata, reduced-motion, particle budget & scheduler lifecycle`, () => {
    assert.equal(getAnimationById(entry.id)?.id, entry.id);
    assert.match(entry.code, /^(0[1-9]|[12][0-9]|30)$/);
    assert.ok(entry.description.length >= 20);
    assert.ok(entry.reducedMotionAlternative.length >= 12);
    assert.ok(entry.supportedThemes.length > 0);
    assert.ok(entry.supportedStages.length > 0);
    assert.ok(entry.defaultSettings.durationMs >= 400);
    assert.ok(entry.defaultSettings.density >= 0.1 && entry.defaultSettings.density <= 1.5);
    assert.ok(entry.defaultSettings.intensity >= 0.1 && entry.defaultSettings.intensity <= 1);

    const lowBudget = resolveParticleBudget(100, entry.defaultSettings.density, 'low', false);
    const balBudget = resolveParticleBudget(100, entry.defaultSettings.density, 'balanced', false);
    const highBudget = resolveParticleBudget(100, entry.defaultSettings.density, 'high', false);
    const compactBudget = resolveParticleBudget(100, entry.defaultSettings.density, 'balanced', true);
    assert.ok(lowBudget <= balBudget);
    assert.ok(balBudget <= highBudget);
    assert.ok(compactBudget <= balBudget);

    const scheduler = new AnimationScheduler(
      [
        {
          id: `test-${entry.code}`,
          animationId: entry.id,
          storyStage: 'welcome',
          durationMs: entry.defaultSettings.durationMs,
          intensity: entry.defaultSettings.intensity,
          enabled: true,
        },
      ],
      'distant'
    );
    assert.equal(scheduler.getState().activeAnimationId, entry.id);
    scheduler.start(1000);
    assert.equal(scheduler.getState().status, 'running');
    scheduler.tick(1000 + Math.round(entry.defaultSettings.durationMs / 2));
    assert.ok(scheduler.getState().progress > 0);
    scheduler.seek(0);
    assert.equal(scheduler.getState().progress, 0);
    scheduler.seek(1);
    assert.equal(scheduler.getState().progress, 1);
    scheduler.pause();
    assert.equal(scheduler.getState().status, 'paused');
    scheduler.resume(2000);
    assert.equal(scheduler.getState().status, 'running');
    scheduler.stop();
    assert.equal(scheduler.getState().status, 'stopped');
    scheduler.dispose();
  });
}

test('Five initial system choreography presets match exact requested sequences and support duplicate/reorder', () => {
  assert.equal(DEFAULT_CHOREOGRAPHY_PRESETS.length, 5);

  const byId = new Map(DEFAULT_CHOREOGRAPHY_PRESETS.map(p => [p.id, p]));
  assert.equal(
    formatPresetCodeSequence(byId.get('preset-new-year-midnight-spectacle')!.steps),
    '04 → 13 → 17 → 08 → 14 → 19 → 10 → 12'
  );
  assert.equal(
    formatPresetCodeSequence(byId.get('preset-christmas-season-of-wonder')!.steps),
    '18 → 15 → 22 → 25 → 26 → 12 → 20'
  );
  assert.equal(
    formatPresetCodeSequence(byId.get('preset-valentines-language-of-love')!.steps),
    '14 → 23 → 27 → 07 → 11 → 29'
  );
  assert.equal(
    formatPresetCodeSequence(byId.get('preset-birthday-moment-to-shine')!.steps),
    '03 → 21 → 20 → 08 → 19 → 12'
  );
  assert.equal(
    formatPresetCodeSequence(byId.get('preset-graduation-next-chapter')!.steps),
    '04 → 16 → 11 → 28 → 10 → 12'
  );

  const ny = byId.get('preset-new-year-midnight-spectacle')!;
  const dup = duplicateChoreographyPreset(ny);
  assert.notEqual(dup.id, ny.id);
  assert.equal(dup.isSystem, false);
  assert.equal(dup.steps.length, ny.steps.length);

  const reordered = reorderPresetSteps(ny.steps, 0, 2);
  assert.equal(reordered[2]?.animationId, ny.steps[0]?.animationId);
});

test('EventThemeResolver maps New Year, Christmas, Valentine, Birthday, Graduation, and fallback themes deterministically', () => {
  const cfg = createInitialPublishedConfig();

  const ny = resolveEventThemeAnimations(makeEvent({ title: 'New Year 2027', themeId: 'new-year' }), cfg);
  assert.equal(ny.preset.id, 'preset-new-year-midnight-spectacle');
  assert.equal(ny.celebrationEffect, '19-grand-fireworks-engine');

  const xmas = resolveEventThemeAnimations(makeEvent({ title: 'Christmas Day', themeId: 'christmas' }), cfg);
  assert.equal(xmas.preset.id, 'preset-christmas-season-of-wonder');
  assert.equal(xmas.ambientEnvironment, '18-snowfall-crystal-drift');

  const val = resolveEventThemeAnimations(makeEvent({ title: "Valentine's Day", themeId: 'valentines' }), cfg);
  assert.equal(val.preset.id, 'preset-valentines-language-of-love');
  assert.equal(val.celebrationEffect, '23-rose-petal-heart');

  const bday = resolveEventThemeAnimations(makeEvent({ title: 'Amara 30th Birthday', themeId: 'personal-midnight' }), cfg);
  assert.equal(bday.preset.id, 'preset-birthday-moment-to-shine');
  assert.equal(bday.countdownMechanic, '03-3d-cube-countdown');

  const grad = resolveEventThemeAnimations(makeEvent({ title: 'University Graduation 2026', themeId: 'personal-gold' }), cfg);
  assert.equal(grad.preset.id, 'preset-graduation-next-chapter');
  assert.equal(grad.narrativeTransition, '28-graduation-flight');
});

test('AnimationDirector coordinates stages, Message of the Moment, reduced motion, low performance, and disabled overrides', () => {
  const cfg = createInitialPublishedConfig();
  const ev = makeEvent({ title: 'New Year 2027', themeId: 'new-year' });

  assert.equal(mapCountdownStageToStoryStage('distant'), 'welcome');
  assert.equal(mapCountdownStageToStoryStage('final-ten-seconds'), 'final-countdown');
  assert.equal(mapCountdownStageToStoryStage('arrival'), 'completion');
  assert.equal(mapCountdownStageToStoryStage('afterglow'), 'afterglow');

  const finalTenPlan = directEventAnimations({
    event: ev,
    snapshot: makeSnapshot('final-ten-seconds'),
    effectiveStage: 'final-ten-seconds',
    publishedConfig: cfg,
    motionPreference: 'full',
    performanceProfile: 'balanced',
  });
  assert.equal(finalTenPlan.primary, '08-giant-numeral-takeover');
  assert.equal(finalTenPlan.storyMessage.stage, 'final-countdown');

  const arrivalPlan = directEventAnimations({
    event: ev,
    snapshot: makeSnapshot('arrival'),
    effectiveStage: 'arrival',
    publishedConfig: cfg,
    motionPreference: 'full',
    performanceProfile: 'high',
  });
  assert.equal(arrivalPlan.primary, '12-freeze-and-reveal-impact');
  assert.ok(arrivalPlan.supporting.includes('19-grand-fireworks-engine'));

  const minimalPlan = directEventAnimations({
    event: ev,
    snapshot: makeSnapshot('distant'),
    effectiveStage: 'distant',
    publishedConfig: cfg,
    motionPreference: 'minimal',
    performanceProfile: 'low',
  });
  assert.equal(minimalPlan.supporting.length, 0);
  assert.ok(minimalPlan.config.density <= 0.45);

  const reducedPlan = directEventAnimations({
    event: ev,
    snapshot: makeSnapshot('distant'),
    effectiveStage: 'distant',
    publishedConfig: cfg,
    motionPreference: 'reduced',
    performanceProfile: 'balanced',
  });
  assert.ok(reducedPlan.config.intensity <= 0.45);

  const disabledCfg = {
    ...cfg,
    disabledGlobalIds: ['08-giant-numeral-takeover' as const],
  };
  const guardedPlan = directEventAnimations({
    event: ev,
    snapshot: makeSnapshot('final-ten-seconds'),
    effectiveStage: 'final-ten-seconds',
    publishedConfig: disabledCfg,
    motionPreference: 'full',
    performanceProfile: 'balanced',
  });
  assert.notEqual(guardedPlan.primary, '08-giant-numeral-takeover');

  const msg = resolveStoryMessageForStage(ev, makeSnapshot('arrival'), 'arrival');
  assert.equal(msg.headline, 'Happy Celebration!');
});

test('Search & compatibility helpers filter accurately and prevent conflicting simultaneous mechanics', () => {
  const fireworks = searchAnimations({ query: 'fireworks' });
  assert.equal(fireworks.length, 1);
  assert.equal(fireworks[0]?.id, '19-grand-fireworks-engine');

  const mechanics = searchAnimations({ group: 'countdown' });
  assert.equal(mechanics.length, 6);

  assert.equal(areAnimationsCompatible('01-grand-flip-clock', '13-golden-dust-universe'), true);
  assert.equal(areAnimationsCompatible('01-grand-flip-clock', '03-3d-cube-countdown'), false);
});

test('AnimationScheduler handles stage transitions, cancelObsolete, and reconnect cleanly', () => {
  const preset = DEFAULT_CHOREOGRAPHY_PRESETS[0]!;
  const sched = new AnimationScheduler(preset.steps, 'distant');
  const rev0 = sched.getState().revision;

  sched.transitionStage('arrival', '19-grand-fireworks-engine');
  assert.equal(sched.getState().stage, 'arrival');
  assert.equal(sched.getState().activeAnimationId, '19-grand-fireworks-engine');
  assert.ok(sched.getState().revision > rev0);

  sched.seek(0.6);
  sched.cancelObsolete();
  assert.equal(sched.getState().progress, 0);

  const syncedAt = Date.UTC(2026, 11, 31, 23, 59, 50);
  sched.reconnect(syncedAt);
  assert.equal(sched.getState().lastSyncedNowMs, syncedAt);
  sched.dispose();
});
