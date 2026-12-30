import type { CountdownStage } from '../../types/countdown';
import type { AnimationChoreographyStep, AnimationId } from './types';

export type SchedulerStatus = 'idle' | 'running' | 'paused' | 'stopped';

export interface SchedulerState {
  status: SchedulerStatus;
  stage: CountdownStage;
  activeStepIndex: number;
  activeAnimationId: AnimationId | null;
  progress: number; // 0..1 within current step
  elapsedMs: number;
  totalDurationMs: number;
  revision: number;
  lastSyncedNowMs: number;
}

type SchedulerListener = (state: SchedulerState) => void;

/**
 * Central AnimationScheduler synchronizing choreography sequences with the
 * authoritative countdown timeline. Never replaces or overrides the real clock.
 */
export class AnimationScheduler {
  private steps: AnimationChoreographyStep[] = [];
  private listeners = new Set<SchedulerListener>();
  private state: SchedulerState = {
    status: 'idle',
    stage: 'distant',
    activeStepIndex: 0,
    activeAnimationId: null,
    progress: 0,
    elapsedMs: 0,
    totalDurationMs: 4000,
    revision: 0,
    lastSyncedNowMs: Date.now(),
  };
  private timerHandle: ReturnType<typeof setInterval> | null = null;
  private lastTickMs = 0;

  constructor(initialSteps: AnimationChoreographyStep[] = [], initialStage: CountdownStage = 'distant') {
    this.loadSequence(initialSteps, initialStage);
  }

  public getState(): SchedulerState {
    return { ...this.state };
  }

  public subscribe(listener: SchedulerListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getState();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  public loadSequence(steps: AnimationChoreographyStep[], stage: CountdownStage): void {
    const enabled = steps.filter(s => s.enabled);
    this.steps = enabled;
    const first = enabled[0];
    this.state = {
      ...this.state,
      stage,
      activeStepIndex: 0,
      activeAnimationId: first ? first.animationId : null,
      progress: 0,
      elapsedMs: 0,
      totalDurationMs: first ? Math.max(400, first.durationMs) : 4000,
      revision: this.state.revision + 1,
    };
    this.emit();
  }

  public start(nowMs = Date.now()): void {
    if (this.state.status === 'running') return;
    this.lastTickMs = nowMs;
    this.state = {
      ...this.state,
      status: 'running',
      lastSyncedNowMs: nowMs,
    };
    this.emit();
    this.clearTimer();
    if (typeof setInterval !== 'undefined') {
      this.timerHandle = setInterval(() => {
        this.tick(Date.now());
      }, 100);
    }
  }

  public pause(): void {
    if (this.state.status !== 'running') return;
    this.clearTimer();
    this.state = { ...this.state, status: 'paused' };
    this.emit();
  }

  public resume(nowMs = Date.now()): void {
    if (this.state.status !== 'paused') return;
    this.start(nowMs);
  }

  public stop(): void {
    this.clearTimer();
    this.state = {
      ...this.state,
      status: 'stopped',
      progress: 0,
      elapsedMs: 0,
    };
    this.emit();
  }

  /**
   * Manual preview scrubbing in [0, 1] without affecting the real countdown clock.
   */
  public seek(progress01: number): void {
    const clamped = Math.max(0, Math.min(1, progress01));
    const step = this.steps[this.state.activeStepIndex];
    const duration = step ? Math.max(400, step.durationMs) : this.state.totalDurationMs;
    this.state = {
      ...this.state,
      progress: clamped,
      elapsedMs: Math.round(duration * clamped),
      totalDurationMs: duration,
    };
    this.emit();
  }

  public selectStep(index: number): void {
    if (index < 0 || index >= this.steps.length) return;
    const step = this.steps[index]!;
    this.state = {
      ...this.state,
      activeStepIndex: index,
      activeAnimationId: step.animationId,
      progress: 0,
      elapsedMs: 0,
      totalDurationMs: Math.max(400, step.durationMs),
      revision: this.state.revision + 1,
    };
    this.emit();
  }

  public transitionStage(nextStage: CountdownStage, nextAnimationId?: AnimationId): void {
    const matchingIdx = nextAnimationId
      ? this.steps.findIndex(s => s.animationId === nextAnimationId)
      : this.state.activeStepIndex;
    const targetIdx = matchingIdx >= 0 ? matchingIdx : 0;
    const step = this.steps[targetIdx];
    this.state = {
      ...this.state,
      stage: nextStage,
      activeStepIndex: targetIdx,
      activeAnimationId: nextAnimationId || step?.animationId || this.state.activeAnimationId,
      progress: 0,
      elapsedMs: 0,
      totalDurationMs: step ? Math.max(400, step.durationMs) : this.state.totalDurationMs,
      revision: this.state.revision + 1,
    };
    this.emit();
  }

  public cancelObsolete(): void {
    this.state = {
      ...this.state,
      revision: this.state.revision + 1,
      progress: 0,
      elapsedMs: 0,
    };
    this.emit();
  }

  /**
   * Reconciles playback smoothly after tab sleep or network reconnection.
   */
  public reconnect(authoritativeNowMs: number): void {
    this.lastTickMs = authoritativeNowMs;
    this.state = {
      ...this.state,
      lastSyncedNowMs: authoritativeNowMs,
      revision: this.state.revision + 1,
    };
    this.emit();
  }

  public tick(nowMs: number): void {
    if (this.state.status !== 'running' || this.steps.length === 0) return;
    const delta = Math.max(0, Math.min(2000, nowMs - this.lastTickMs));
    this.lastTickMs = nowMs;

    const currentStep = this.steps[this.state.activeStepIndex] || this.steps[0]!;
    const duration = Math.max(400, currentStep.durationMs);
    let nextElapsed = this.state.elapsedMs + delta;

    if (nextElapsed >= duration) {
      const nextIndex = (this.state.activeStepIndex + 1) % this.steps.length;
      const nextStep = this.steps[nextIndex]!;
      this.state = {
        ...this.state,
        activeStepIndex: nextIndex,
        activeAnimationId: nextStep.animationId,
        elapsedMs: 0,
        progress: 0,
        totalDurationMs: Math.max(400, nextStep.durationMs),
        lastSyncedNowMs: nowMs,
      };
    } else {
      this.state = {
        ...this.state,
        elapsedMs: nextElapsed,
        progress: nextElapsed / duration,
        totalDurationMs: duration,
        lastSyncedNowMs: nowMs,
      };
    }
    this.emit();
  }

  public dispose(): void {
    this.clearTimer();
    this.listeners.clear();
  }

  private clearTimer(): void {
    if (this.timerHandle !== null) {
      clearInterval(this.timerHandle);
      this.timerHandle = null;
    }
  }
}
