import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookHeart,
  BriefcaseBusiness,
  Check,
  CheckCircle2,
  Clapperboard,
  Compass,
  Heart,
  Music2,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type { Workspace } from '../data/seed';
import {
  ONBOARDING_PERSONAS,
  ONBOARDING_STEPS,
  TOTAL_ONBOARDING_STEPS,
  computeOnboardingChecklist,
  getPersonaRecommendation,
  type OnboardingPersona,
  type OnboardingState,
  type OnboardingTargetPage,
} from '../lib/onboarding';

const PERSONA_ICONS: Record<OnboardingPersona, typeof Heart> = {
  personal: Heart,
  family: Users,
  creator: Clapperboard,
  business: BriefcaseBusiness,
};

const QUICK_LAUNCH_LABELS: Record<OnboardingTargetPage, string> = {
  home: 'Overview',
  wrapped: '2026 Wrapped Studio',
  'sound-studio': 'Sound Studio',
  appreciation: 'Appreciation Studio',
  'appreciation-campaigns': 'Appreciation Campaigns',
  people: 'My People',
  memories: 'Memory Library',
  calendar: 'Moments Calendar',
  letters: 'Letters & Journal',
  circles: 'Our Circle',
  business: 'Business Suite',
  space: 'My Space & Settings',
  usage: 'Public Usage Tracker',
};

type ModalProps = {
  open: boolean;
  state: OnboardingState;
  workspace: Workspace;
  onStateChange: (next: OnboardingState) => void;
  onUpdateWorkspace: (patch: Partial<Workspace>) => void;
  onNavigate: (page: OnboardingTargetPage) => void;
  onClose: (mode: 'completed' | 'skipped') => void;
};

export function SystemOnboardingModal({
  open,
  state,
  workspace,
  onStateChange,
  onUpdateWorkspace,
  onNavigate,
  onClose,
}: ModalProps) {
  const [stepIndex, setStepIndex] = useState(state.currentStep);
  const [displayName, setDisplayName] = useState(workspace.ownerDisplayName || '');
  const [spaceName, setSpaceName] = useState(workspace.workspaceName || 'My Year of Us');

  useEffect(() => {
    if (!open) return;
    setStepIndex(state.currentStep);
    setDisplayName(workspace.ownerDisplayName || '');
    setSpaceName(workspace.workspaceName || 'My Year of Us');
  }, [open, state.currentStep, workspace.ownerDisplayName, workspace.workspaceName]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose('skipped');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const step = ONBOARDING_STEPS[stepIndex] || ONBOARDING_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOTAL_ONBOARDING_STEPS - 1;
  const progressPct = Math.round(((stepIndex + 1) / TOTAL_ONBOARDING_STEPS) * 100);
  const recommendation = getPersonaRecommendation(state.persona);
  const checklist = computeOnboardingChecklist(workspace, state);

  const commitIdentity = () => {
    const cleanOwner = displayName.trim().slice(0, 100);
    const cleanSpace = spaceName.trim().slice(0, 80) || 'My Year of Us';
    if (cleanOwner !== (workspace.ownerDisplayName || '') || cleanSpace !== workspace.workspaceName) {
      onUpdateWorkspace({
        ownerDisplayName: cleanOwner,
        workspaceName: cleanSpace,
      });
    }
  };

  const goToStep = (nextIndex: number) => {
    if (stepIndex === 0) commitIdentity();
    const clamped = Math.max(0, Math.min(TOTAL_ONBOARDING_STEPS - 1, nextIndex));
    setStepIndex(clamped);
    onStateChange({
      ...state,
      currentStep: clamped,
      reviewedPrivacy: state.reviewedPrivacy || clamped >= 1,
    });
  };

  const finishAndGo = (targetPage?: OnboardingTargetPage) => {
    commitIdentity();
    onClose('completed');
    if (targetPage) onNavigate(targetPage);
  };

  const StepIcon =
    step.id === 'welcome'
      ? Sparkles
      : step.id === 'privacy'
        ? ShieldCheck
        : step.id === 'people-memories'
          ? BookHeart
          : step.id === 'wrapped'
            ? Clapperboard
            : step.id === 'sound'
              ? Music2
              : Compass;

  return (
    <div
      className="onboarding-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="onboarding-modal">
        <div className="onboarding-top">
          <div className="onboarding-brand">
            <span className="onboarding-brand-mark" aria-hidden="true">
              <StepIcon size={16} />
            </span>
            <div>
              <span className="eyebrow-small">{step.eyebrow}</span>
              <strong>Step {step.number} of {String(TOTAL_ONBOARDING_STEPS).padStart(2, '0')}</strong>
            </div>
          </div>
          <button
            type="button"
            className="onboarding-close-btn"
            onClick={() => {
              commitIdentity();
              onClose('skipped');
            }}
            aria-label="Skip onboarding guide"
          >
            <X size={17} />
          </button>
        </div>

        <div className="onboarding-progress-track" aria-hidden="true">
          <div className="onboarding-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>

        <div className="onboarding-step-dots" role="tablist" aria-label="Onboarding steps">
          {ONBOARDING_STEPS.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={idx === stepIndex}
              aria-label={`Go to step ${idx + 1}: ${item.eyebrow}`}
              className={`onboarding-step-dot ${idx === stepIndex ? 'active' : idx < stepIndex ? 'done' : ''}`}
              onClick={() => goToStep(idx)}
            >
              {idx < stepIndex ? <Check size={11} /> : item.number}
            </button>
          ))}
        </div>

        <div className="onboarding-body">
          <h2 id="onboarding-title">{step.title}</h2>
          <p className="onboarding-subtitle">{step.subtitle}</p>

          {step.id === 'welcome' && (
            <div className="onboarding-welcome-grid">
              <div className="onboarding-form-fields">
                <label>
                  Your display name (optional)
                  <input
                    type="text"
                    value={displayName}
                    maxLength={100}
                    placeholder="e.g. Ada or Joseph"
                    onChange={e => setDisplayName(e.target.value)}
                  />
                </label>
                <label>
                  Workspace title
                  <input
                    type="text"
                    value={spaceName}
                    maxLength={80}
                    placeholder="My Year of Us"
                    onChange={e => setSpaceName(e.target.value)}
                  />
                </label>
              </div>

              <div className="onboarding-persona-group" role="radiogroup" aria-label="Primary goal">
                <span className="onboarding-field-label">What brings you here first?</span>
                <div className="onboarding-persona-grid">
                  {ONBOARDING_PERSONAS.map(persona => {
                    const Icon = PERSONA_ICONS[persona.id];
                    const selected = state.persona === persona.id;
                    return (
                      <button
                        key={persona.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={`onboarding-persona-card ${selected ? 'selected' : ''}`}
                        onClick={() => onStateChange({ ...state, persona: persona.id })}
                      >
                        <span className="onboarding-persona-icon"><Icon size={16} /></span>
                        <strong>{persona.title}</strong>
                        <small>{persona.summary}</small>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step.id === 'ready' ? (
            <div className="onboarding-ready-layout">
              <div className="onboarding-ready-summary">
                <div className="onboarding-ready-stat">
                  <strong>{checklist.percent}%</strong>
                  <span>{checklist.completedCount} of {checklist.totalCount} starter steps complete</span>
                </div>
                <p>Recommended starting points for <strong>{recommendation.title.toLowerCase()}</strong>:</p>
                <div className="onboarding-quick-links">
                  {recommendation.recommendedPages.map(pageId => (
                    <button
                      key={pageId}
                      type="button"
                      className="btn btn-outline onboarding-launch-btn"
                      onClick={() => finishAndGo(pageId)}
                    >
                      {QUICK_LAUNCH_LABELS[pageId]} <ArrowRight size={14} />
                    </button>
                  ))}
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

          {step.id === 'people-memories' && (
            <div className="onboarding-shortcut-row">
              <button type="button" className="btn btn-outline" onClick={() => finishAndGo('people')}>
                <Users size={14} /> Open My People
              </button>
              <button type="button" className="btn btn-outline" onClick={() => finishAndGo('memories')}>
                <BookHeart size={14} /> Open Memory Library
              </button>
            </div>
          )}

          {step.id === 'wrapped' && (
            <div className="onboarding-shortcut-row">
              <button type="button" className="btn btn-outline" onClick={() => finishAndGo('wrapped')}>
                <Clapperboard size={14} /> Launch 2026 Wrapped Studio
              </button>
            </div>
          )}

          {step.id === 'sound' && (
            <div className="onboarding-shortcut-row">
              <button type="button" className="btn btn-outline" onClick={() => finishAndGo('sound-studio')}>
                <Music2 size={14} /> Explore Sound Studio
              </button>
            </div>
          )}
        </div>

        <div className="onboarding-footer">
          <button
            type="button"
            className="text-button"
            onClick={() => {
              commitIdentity();
              onClose('skipped');
            }}
          >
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
                Enter my space <ArrowRight size={14} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

type ChecklistCardProps = {
  workspace: Workspace;
  state: OnboardingState;
  onNavigate: (page: OnboardingTargetPage) => void;
  onReplayTour: () => void;
  onDismiss: () => void;
};

export function OnboardingChecklistCard({
  workspace,
  state,
  onNavigate,
  onReplayTour,
  onDismiss,
}: ChecklistCardProps) {
  if (state.checklistDismissed) return null;
  const { items, completedCount, totalCount, percent } = computeOnboardingChecklist(workspace, state);
  if (completedCount === totalCount) return null;

  return (
    <section className="onboarding-checklist-card" aria-label="Getting started checklist">
      <div className="onboarding-checklist-head">
        <div>
          <span className="eyebrow-small">GETTING STARTED · {completedCount}/{totalCount} COMPLETE</span>
          <h2>Set up your A Year of Us workspace</h2>
          <p>Complete these quick steps at your own pace to get the most out of every studio.</p>
        </div>
        <div className="onboarding-checklist-actions">
          <button type="button" className="btn btn-outline" onClick={onReplayTour}>
            <Compass size={14} /> Replay guide
          </button>
          <button
            type="button"
            className="onboarding-close-btn"
            onClick={onDismiss}
            aria-label="Hide getting started checklist"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="onboarding-progress-track" aria-label={`${percent}% complete`}>
        <div className="onboarding-progress-fill" style={{ width: `${percent}%` }} />
      </div>

      <div className="onboarding-checklist-grid">
        {items.map(item => (
          <div key={item.id} className={`onboarding-checklist-item ${item.done ? 'done' : ''}`}>
            <span className="onboarding-check-badge" aria-hidden="true">
              {item.done ? <Check size={13} /> : <span className="onboarding-check-dot" />}
            </span>
            <div className="onboarding-checklist-copy">
              <strong>{item.title}</strong>
              <small>{item.description}</small>
            </div>
            {!item.done && (
              <button
                type="button"
                className="onboarding-item-cta"
                onClick={() => onNavigate(item.targetPage)}
              >
                {item.ctaLabel} <ArrowRight size={12} />
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
