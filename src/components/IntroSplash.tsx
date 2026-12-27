import { useCallback, useEffect, useRef, useState } from 'react';
import { INTRO_SESSION_KEY } from '../lib/onboarding';

type Props = {
  /** Signals that workspace data is loaded (or errored) so the curtain can part cleanly. */
  ready: boolean;
  /** Increment to replay the intro animation on demand from Settings or Command Palette. */
  replayKey?: number;
  /** Controlled visibility flag from parent. */
  open: boolean;
  /** Called once the exit curtain animation completes. */
  onDone: () => void;
};

const MIN_CHOREOGRAPHY_MS = 2350;
const REDUCED_MOTION_MS = 750;
const EXIT_DURATION_MS = 760;

function markIntroSeen(): void {
  try {
    window.sessionStorage.setItem(INTRO_SESSION_KEY, '1');
  } catch {
    // Ignore storage restrictions in private iframes
  }
}

export default function IntroSplash({ ready, replayKey = 0, open, onDone }: Props) {
  const [exiting, setExiting] = useState(false);
  const [minElapsed, setMinElapsed] = useState(false);
  const doneCalledRef = useRef(false);
  const exitTimerRef = useRef<number | null>(null);

  const finishImmediately = useCallback(() => {
    if (doneCalledRef.current) return;
    doneCalledRef.current = true;
    markIntroSeen();
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    onDone();
  }, [onDone]);

  const startExit = useCallback(() => {
    if (doneCalledRef.current) return;
    setExiting(prev => {
      if (prev) return prev;
      markIntroSeen();
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const delay = prefersReduced ? 220 : EXIT_DURATION_MS;
      exitTimerRef.current = window.setTimeout(finishImmediately, delay);
      return true;
    });
  }, [finishImmediately]);

  // Reset internal phase each time open/replayKey starts a fresh intro playback
  useEffect(() => {
    if (!open) return;
    doneCalledRef.current = false;
    setExiting(false);
    setMinElapsed(false);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const minTimer = window.setTimeout(
      () => setMinElapsed(true),
      prefersReduced ? REDUCED_MOTION_MS : MIN_CHOREOGRAPHY_MS
    );

    return () => {
      window.clearTimeout(minTimer);
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
    };
  }, [open, replayKey]);

  // Part the curtain as soon as data is ready AND choreography has finished playing
  useEffect(() => {
    if (open && ready && minElapsed && !exiting) {
      startExit();
    }
  }, [open, ready, minElapsed, exiting, startExit]);

  // Keyboard skip (Escape / Enter / Space)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        startExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, startExit]);

  if (!open) return null;

  return (
    <div
      key={`intro-${replayKey}`}
      className={`intro-splash ${exiting ? 'is-exiting' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Opening A Year of Us"
      onClick={startExit}
    >
      <div className="intro-splash-backdrop" aria-hidden="true">
        <div className="intro-splash-grain" />
        <div className="intro-splash-halo" />
      </div>

      <div className="intro-splash-stage">
        <div className="intro-crest-wrap" aria-hidden="true">
          <svg className="intro-crest" viewBox="0 0 120 120" fill="none">
            <circle
              className="intro-crest-ring-outer"
              cx="60"
              cy="60"
              r="52"
              stroke="url(#introGoldGrad)"
              strokeWidth="1.1"
              strokeDasharray="327"
              strokeDashoffset="327"
            />
            <circle
              className="intro-crest-ring-inner"
              cx="60"
              cy="60"
              r="41"
              stroke="url(#introGoldGradSoft)"
              strokeWidth="0.8"
              strokeDasharray="258"
              strokeDashoffset="258"
            />
            <g className="intro-crest-ticks" stroke="#ead9b8" strokeOpacity="0.55" strokeWidth="1" strokeLinecap="round">
              <line x1="60" y1="2" x2="60" y2="11" />
              <line x1="60" y1="109" x2="60" y2="118" />
              <line x1="2" y1="60" x2="11" y2="60" />
              <line x1="109" y1="60" x2="118" y2="60" />
            </g>
            <g className="intro-crest-star" transform="translate(60 60)">
              <path
                d="M0 -24 C2.5 -7 7 -2.5 24 0 C7 2.5 2.5 7 0 24 C-2.5 7 -7 2.5 -24 0 C-7 -2.5 -2.5 -7 0 -24 Z"
                fill="url(#introGoldFill)"
              />
              <path
                d="M0 -13 C1.4 -4 4 -1.4 13 0 C4 1.4 1.4 4 0 13 C-1.4 4 -4 1.4 -13 0 C-4 -1.4 -1.4 -4 0 -13 Z"
                fill="#fffaf0"
                transform="rotate(45)"
                opacity="0.85"
              />
              <circle r="2.2" fill="#18382f" />
            </g>
            <defs>
              <linearGradient id="introGoldGrad" x1="8" y1="8" x2="112" y2="112" gradientUnits="userSpaceOnUse">
                <stop stopColor="#f2e4c4" />
                <stop offset="0.5" stopColor="#c6a66e" />
                <stop offset="1" stopColor="#9c7e47" />
              </linearGradient>
              <linearGradient id="introGoldGradSoft" x1="20" y1="20" x2="100" y2="100" gradientUnits="userSpaceOnUse">
                <stop stopColor="#ead9b8" stopOpacity="0.65" />
                <stop offset="1" stopColor="#c6a66e" stopOpacity="0.25" />
              </linearGradient>
              <radialGradient id="introGoldFill" cx="50%" cy="40%" r="60%">
                <stop stopColor="#fff3d6" />
                <stop offset="0.65" stopColor="#d7b87d" />
                <stop offset="1" stopColor="#b08e52" />
              </radialGradient>
            </defs>
          </svg>
        </div>

        <h1 className="intro-wordmark" aria-label="A Year of Us">
          <span className="intro-word-mask">
            <span className="intro-word intro-word-1">a year</span>
          </span>{' '}
          <span className="intro-word-mask">
            <span className="intro-word intro-word-2"><em>of</em></span>
          </span>{' '}
          <span className="intro-word-mask">
            <span className="intro-word intro-word-3">us</span>
          </span>
        </h1>

        <div className="intro-rule" aria-hidden="true" />

        <p className="intro-kicker">Every moment · Every person</p>
        <p className="intro-tagline">Every reason to be grateful.</p>

        <div className="intro-progress-track" aria-hidden="true">
          <span className="intro-progress-fill" />
        </div>
      </div>

      <button
        type="button"
        className="intro-skip-btn"
        onClick={event => {
          event.stopPropagation();
          startExit();
        }}
      >
        Skip intro
      </button>

      <span className="intro-credit">An experience by The TechSpace</span>
    </div>
  );
}
