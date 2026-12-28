import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Compass,
  Headphones,
  Music2,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import type { WrappedProject } from '../data/seed';
import type { SoundStudioOnboardingState, SoundStudioState } from '../types/soundStudio';
import {
  SOUND_STUDIO_GOALS,
  SOUND_STUDIO_ONBOARDING_STEPS,
  TOTAL_SOUND_ONBOARDING_STEPS,
  computeSoundStudioChecklist,
  sanitizeSoundStudioOnboarding,
  type SoundStudioGoalId,
} from '../lib/sound/soundStudioOnboarding';

const GOAL_ICONS: Record<SoundStudioGoalId, typeof Music2> = {
  'wrapped-music': Sparkles,
  'sound-effects': Volume2,
  'my-audio': Upload,
};

type ModalProps = {
  open: boolean;
  onboarding?: SoundStudioOnboardingState;
  soundStudioState: SoundStudioState;
  wrappedProjects: WrappedProject[];
  onChange: (next: SoundStudioOnboardingState) => void;
  onNavigateTab: (tab: 'discover' | 'ai-music' | 'sound-library' | 'my-audio' | 'audio-studio') => void;
  onClose: (mode: 'completed' | 'skipped') => void;
};

export function SoundStudioOnboardingModal({
  open,
  onboarding,
  soundStudioState,
  wrappedProjects,
  onChange,
  onNavigateTab,
  onClose,
}: ModalProps) {
  const safe = sanitizeSoundStudioOnboarding(onboarding);
  const [stepIndex, setStepIndex] = useState(safe.currentStep);

  useEffect(() => {
    if (!open) return;
    setStepIndex(sanitizeSoundStudioOnboarding(onboarding).currentStep);
  }, [open, onboarding?.currentStep]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose('skipped');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const step = SOUND_STUDIO_ONBOARDING_STEPS[stepIndex] || SOUND_STUDIO_ONBOARDING_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOTAL_SOUND_ONBOARDING_STEPS - 1;
  const progressPct = Math.round(((stepIndex + 1) / TOTAL_SOUND_ONBOARDING_STEPS) * 100);
  const checklist = computeSoundStudioChecklist(soundStudioState, wrappedProjects);
  const activeGoal = SOUND_STUDIO_GOALS.find(g => g.id === safe.goal) || SOUND_STUDIO_GOALS[0];

  const StepIcon =
    step.id === 'welcome'
      ? Headphones
      : step.id === 'search'
        ? Search
        : step.id === 'rights'
          ? ShieldCheck
          : step.id === 'transform'
            ? Wand2
            : Compass;

  const goToStep = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(TOTAL_SOUND_ONBOARDING_STEPS - 1, nextIdx));
    setStepIndex(clamped);
    onChange({ ...safe, currentStep: clamped });
  };

  const finishAndGo = (targetTab?: 'discover' | 'ai-music' | 'sound-library' | 'my-audio' | 'audio-studio') => {
    onClose('completed');
    if (targetTab) onNavigateTab(targetTab);
  };

  return createPortal(
    <div
      className="onboarding-backdrop sound-onboarding-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sound-onboarding-title"
      onClick={e => {
        if (e.target === e.currentTarget) onClose('skipped');
      }}
    >
      <div className="onboarding-modal sound-onboarding-modal">
        <div className="onboarding-top">
          <div className="onboarding-brand">
            <span className="onboarding-brand-mark" aria-hidden="true">
              <StepIcon size={16} />
            </span>
            <div>
              <span className="eyebrow-small">{step.eyebrow}</span>
              <strong>
                Step {step.number} of {String(TOTAL_SOUND_ONBOARDING_STEPS).padStart(2, '0')}
              </strong>
            </div>
          </div>
          <button
            type="button"
            className="onboarding-close-btn"
            onClick={() => onClose('skipped')}
            aria-label="Close Sound Studio guide"
          >
            <X size={17} />
          </button>
        </div>

        <div className="onboarding-progress-track" aria-hidden="true">
          <div className="onboarding-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>

        <div className="onboarding-step-dots" role="tablist" aria-label="Sound Studio guide steps">
          {SOUND_STUDIO_ONBOARDING_STEPS.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={idx === stepIndex}
              aria-label={`Step ${idx + 1}: ${item.eyebrow}`}
              className={`onboarding-step-dot ${idx === stepIndex ? 'active' : idx < stepIndex ? 'done' : ''}`}
              onClick={() => goToStep(idx)}
            >
              {idx < stepIndex ? <Check size={11} /> : item.number}
            </button>
          ))}
        </div>

        <div className="onboarding-body">
          <h2 id="sound-onboarding-title">{step.title}</h2>
          <p className="onboarding-subtitle">{step.subtitle}</p>

          {step.id === 'welcome' && (
            <div className="onboarding-persona-group" role="radiogroup" aria-label="What do you want to do in Sound Studio?">
              <span className="onboarding-field-label">What would you like to do first?</span>
              <div className="sound-onboarding-goal-grid">
                {SOUND_STUDIO_GOALS.map(goal => {
                  const Icon = GOAL_ICONS[goal.id];
                  const selected = safe.goal === goal.id;
                  return (
                    <button
                      key={goal.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={`onboarding-persona-card ${selected ? 'selected' : ''}`}
                      onClick={() => onChange({ ...safe, goal: goal.id })}
                    >
                      <span className="onboarding-persona-icon">
                        <Icon size={16} />
                      </span>
                      <strong>{goal.title}</strong>
                      <small>{goal.summary}</small>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step.id === 'rights' && (
            <div className="sound-onboarding-rights-grid" aria-label="Licence status quick reference">
              <div className="sound-rights-ref tone-ok">
                <strong>CC0 / PD</strong>
                <span>Free for Wrapped &amp; export. Check both composition and recording for PD.</span>
              </div>
              <div className="sound-rights-ref tone-ok">
                <strong>CC BY</strong>
                <span>Permitted when creator name and licence credit remain intact.</span>
              </div>
              <div className="sound-rights-ref tone-warn">
                <strong>CC BY-SA / NC</strong>
                <span>ShareAlike needs manual check; NC is personal stories only.</span>
              </div>
              <div className="sound-rights-ref tone-blocked">
                <strong>ND / Unknown / YT</strong>
                <span>Blocked from Wrapped export. YouTube stays preview-only.</span>
              </div>
            </div>
          )}

          {step.id === 'transform' && (
            <div className="sound-onboarding-pipeline" aria-label="Automatic audio transformation pipeline">
              <div className="sound-pipeline-node">
                <ShieldCheck size={15} />
                <span>Verify licence</span>
              </div>
              <ArrowRight size={13} className="sound-pipeline-arrow" aria-hidden="true" />
              <div className="sound-pipeline-node">
                <SlidersHorizontal size={15} />
                <span>Convert &amp; normalize</span>
              </div>
              <ArrowRight size={13} className="sound-pipeline-arrow" aria-hidden="true" />
              <div className="sound-pipeline-node">
                <Upload size={15} />
                <span>Save locally</span>
              </div>
              <ArrowRight size={13} className="sound-pipeline-arrow" aria-hidden="true" />
              <div className="sound-pipeline-node is-accent">
                <Sparkles size={15} />
                <span>Wrapped ready</span>
              </div>
            </div>
          )}

          {step.id === 'toolkit' ? (
            <div className="onboarding-ready-layout">
              <div className="onboarding-ready-summary">
                <div className="onboarding-ready-stat">
                  <strong>{checklist.percent}%</strong>
                  <span>
                    {checklist.completedCount} of {checklist.totalCount} Sound Studio steps done
                  </span>
                </div>
                <p>
                  Recommended next step: <strong>{activeGoal.recommendedLabel}</strong>
                </p>
                <div className="onboarding-quick-links">
                  <button
                    type="button"
                    className="btn btn-dark onboarding-launch-btn"
                    onClick={() => finishAndGo(activeGoal.recommendedTab)}
                  >
                    {activeGoal.recommendedLabel} <ArrowRight size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline onboarding-launch-btn"
                    onClick={() => finishAndGo('discover')}
                  >
                    Universal Search <ArrowRight size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline onboarding-launch-btn"
                    onClick={() => finishAndGo('audio-studio')}
                  >
                    Audio Studio &amp; Trimmer <ArrowRight size={14} />
                  </button>
                </div>
              </div>
              <ul className="onboarding-highlights-list compact">
                {step.highlights.map(item => (
                  <li key={item.title}>
                    <CheckCircle2 size={16} aria-hidden="true" />
                    <div>
                      <strong>{item.title}</strong>
                      <span>{item.detail}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <ul className={`onboarding-highlights-list ${step.id === 'welcome' ? 'inline' : ''}`}>
              {step.highlights.map(item => (
                <li key={item.title}>
                  <CheckCircle2 size={16} aria-hidden="true" />
                  <div>
                    <strong>{item.title}</strong>
                    <span>{item.detail}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="onboarding-footer">
          <button type="button" className="text-button" onClick={() => onClose('skipped')}>
            Skip for now
          </button>
          <div className="onboarding-footer-actions">
            {!isFirst && (
              <button type="button" className="btn btn-outline" onClick={() => goToStep(stepIndex - 1)}>
                <ArrowLeft size={14} /> Back
              </button>
            )}
            {!isLast ? (
              <button type="button" className="btn btn-dark" onClick={() => goToStep(stepIndex + 1)}>
                Next step <ArrowRight size={14} />
              </button>
            ) : (
              <button type="button" className="btn btn-dark" onClick={() => finishAndGo()}>
                Start using Sound Studio <ArrowRight size={14} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

type BannerProps = {
  state: SoundStudioState;
  wrappedProjects: WrappedProject[];
  onOpenTour: () => void;
  onDismiss: () => void;
  onNavigateTab: (tab: 'discover' | 'sound-library' | 'my-audio') => void;
};

export function SoundStudioOnboardingBanner({
  state,
  wrappedProjects,
  onOpenTour,
  onDismiss,
  onNavigateTab,
}: BannerProps) {
  const safe = sanitizeSoundStudioOnboarding(state.onboarding);
  const { items, completedCount, totalCount, percent } = computeSoundStudioChecklist(state, wrappedProjects);
  if (safe.bannerDismissed || completedCount === totalCount) return null;

  return (
    <section className="sound-onboarding-banner" aria-label="Sound Studio quick start checklist">
      <div className="sound-onboarding-banner-head">
        <div>
          <span className="eyebrow-small">
            SOUND STUDIO GUIDE · {completedCount}/{totalCount} READY
          </span>
          <h3>Get your first soundtrack Wrapped-ready</h3>
        </div>
        <div className="sound-onboarding-banner-actions">
          <button type="button" className="btn btn-dark compact" onClick={onOpenTour}>
            <Compass size={14} /> Take the tour
          </button>
          <button
            type="button"
            className="onboarding-close-btn"
            onClick={onDismiss}
            aria-label="Dismiss Sound Studio checklist"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      <div className="onboarding-progress-track" aria-label={`Sound Studio setup ${percent}% complete`}>
        <div className="onboarding-progress-fill" style={{ width: `${percent}%` }} />
      </div>

      <div className="sound-onboarding-steps-strip">
        {items.map(item => (
          <button
            key={item.id}
            type="button"
            className={`sound-onboarding-step-item ${item.done ? 'done' : ''}`}
            onClick={() => onNavigateTab(item.targetTab)}
          >
            <span className="sound-onboarding-step-mark" aria-hidden="true">
              {item.done ? <Check size={11} /> : <span className="onboarding-check-dot" />}
            </span>
            <span className="sound-onboarding-step-copy">
              <strong>{item.title}</strong>
              <small>{item.done ? 'Completed' : item.ctaLabel}</small>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
