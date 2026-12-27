import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ONBOARDING_STEPS,
  TOTAL_ONBOARDING_STEPS,
  computeOnboardingChecklist,
  createDefaultOnboardingState,
  getPersonaRecommendation,
  sanitizeOnboardingState,
  shouldAutoOpenOnboarding,
  shouldShowIntroSplash,
} from '../src/lib/onboarding';

test('onboarding exposes 6 ordered steps covering the core system', () => {
  assert.equal(TOTAL_ONBOARDING_STEPS, 6);
  assert.deepEqual(
    ONBOARDING_STEPS.map(s => s.id),
    ['welcome', 'privacy', 'people-memories', 'wrapped', 'sound', 'ready']
  );
});

test('sanitizeOnboardingState clamps invalid values and strips bad inputs', () => {
  const sanitized = sanitizeOnboardingState({
    completed: 1,
    skipped: false,
    currentStep: 99,
    persona: 'invalid-role',
    exploredSoundStudio: 'yes',
    updatedAt: 12345,
  });
  assert.equal(sanitized.completed, true);
  assert.equal(sanitized.currentStep, TOTAL_ONBOARDING_STEPS - 1);
  assert.equal(sanitized.persona, 'personal');
  assert.equal(sanitized.updatedAt, null);

  const negative = sanitizeOnboardingState({ currentStep: -4, persona: 'creator' });
  assert.equal(negative.currentStep, 0);
  assert.equal(negative.persona, 'creator');
});

test('shouldAutoOpenOnboarding respects completion, skip, and autostart=1 query param', () => {
  const fresh = createDefaultOnboardingState();
  assert.equal(shouldAutoOpenOnboarding(fresh, ''), true);
  assert.equal(shouldAutoOpenOnboarding(fresh, '?autostart=1'), false);
  assert.equal(shouldAutoOpenOnboarding(fresh, '?foo=bar&autostart=1'), false);
  assert.equal(shouldAutoOpenOnboarding({ ...fresh, completed: true }, ''), false);
  assert.equal(shouldAutoOpenOnboarding({ ...fresh, skipped: true }, ''), false);
});

test('computeOnboardingChecklist derives live progress accurately from workspace records', () => {
  const state = createDefaultOnboardingState();
  const emptyProgress = computeOnboardingChecklist(
    {
      ownerDisplayName: '',
      workspaceName: 'My Year of Us',
      people: [],
      memories: [],
      wrappedProjects: [],
      lastBackupAt: undefined,
      soundStudio: undefined,
    },
    state
  );
  assert.equal(emptyProgress.completedCount, 0);
  assert.equal(emptyProgress.totalCount, 6);
  assert.equal(emptyProgress.percent, 0);

  const partial = computeOnboardingChecklist(
    {
      ownerDisplayName: 'Ada',
      workspaceName: 'Ada’s Year',
      people: [{ id: 'p1' } as never],
      memories: [{ id: 'm1' } as never],
      wrappedProjects: [],
      lastBackupAt: undefined,
      soundStudio: undefined,
    },
    { ...state, exploredSoundStudio: true }
  );
  assert.equal(partial.completedCount, 4);
  assert.equal(partial.percent, 67);

  const creatorRec = getPersonaRecommendation('creator');
  assert.ok(creatorRec.recommendedPages.includes('wrapped'));
  assert.ok(creatorRec.recommendedPages.includes('sound-studio'));
});

test('shouldShowIntroSplash gates once per session and honors intro=1 / autostart=1', () => {
  assert.equal(shouldShowIntroSplash('', false), true);
  assert.equal(shouldShowIntroSplash('', true), false);
  assert.equal(shouldShowIntroSplash('?autostart=1', false), false);
  assert.equal(shouldShowIntroSplash('?intro=1', true), true);
  assert.equal(shouldShowIntroSplash('?autostart=1&intro=1', true), true);
});
