import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  FastForward,
  Share2,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { CelebrationDelivery } from '../../types/countdown';
import { formatArrivalDateLabel } from '../../lib/countdowns/goodwillEngine';

interface MidnightArrivalExperienceProps {
  celebration: CelebrationDelivery;
  onMarkSeen: (celebrationId: string) => Promise<void> | void;
  onToggleSave: (celebrationId: string, saved: boolean) => Promise<void> | void;
  onShare: (celebration: CelebrationDelivery) => Promise<void> | void;
  onClose: () => void;
  /** Start directly on the message card when replaying quickly */
  initialStage?: 'complete' | 'transition' | 'reveal' | 'greeting' | 'message';
}

type ArrivalStage = 'complete' | 'transition' | 'reveal' | 'greeting' | 'message';

function playSoftCelebrationChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      gain.gain.setValueAtTime(0.0001, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.06, now + i * 0.14 + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.14 + 1.8);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 1.9);
    });
    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 3200);
  } catch {
    // Non-blocking audio fallback
  }
}

export default function MidnightArrivalExperience({
  celebration,
  onMarkSeen,
  onToggleSave,
  onShare,
  onClose,
  initialStage = 'complete',
}: MidnightArrivalExperienceProps) {
  const prefersReducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  const [stage, setStage] = useState<ArrivalStage>(
    prefersReducedMotion ? 'message' : initialStage
  );
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedLocal, setSavedLocal] = useState(celebration.saved);
  const [closing, setClosing] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const seenSentRef = useRef(false);

  const yearLabel = useMemo(() => {
    const match = celebration.occurrenceKey?.match(/^(\d{4})/);
    return match ? match[1] : '2027';
  }, [celebration.occurrenceKey]);

  const arrivalFormatted = useMemo(
    () =>
      formatArrivalDateLabel(
        Date.parse(celebration.arrivalUtc),
        celebration.participantTimeZone
      ),
    [celebration.arrivalUtc, celebration.participantTimeZone]
  );

  // Stage progression A -> B -> C -> D -> E/F
  useEffect(() => {
    if (prefersReducedMotion || stage === 'message') return;
    const timings: Record<Exclude<ArrivalStage, 'message'>, { next: ArrivalStage; delay: number }> = {
      complete: { next: 'transition', delay: 1400 },
      transition: { next: 'reveal', delay: 1600 },
      reveal: { next: 'greeting', delay: 2200 },
      greeting: { next: 'message', delay: 2000 },
    };
    const step = timings[stage];
    const timer = window.setTimeout(() => {
      setStage(step.next);
    }, step.delay);
    return () => window.clearTimeout(timer);
  }, [stage, prefersReducedMotion]);

  // Mark seen once the user reaches the official goodwill message presentation
  useEffect(() => {
    if (stage === 'message' && !seenSentRef.current && !celebration.seenAt) {
      seenSentRef.current = true;
      void onMarkSeen(celebration.id);
    }
  }, [stage, celebration.id, celebration.seenAt, onMarkSeen]);

  useEffect(() => {
    setSavedLocal(celebration.saved);
  }, [celebration.saved]);

  // Lightweight canvas fireworks & champagne gold motes (respects reduced motion)
  useEffect(() => {
    if (prefersReducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', handleResize);

    interface Particle {
      x: number;
      y: number;
      vx: number;
      vy: number;
      life: number;
      maxLife: number;
      size: number;
      color: string;
    }

    const palette = ['#f5d792', '#fff4d6', '#e2bc72', '#a8d5c2', '#f7c6c9'];
    const particles: Particle[] = [];

    const spawnBurst = (cx: number, cy: number, count: number) => {
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.2;
        const speed = 1.2 + Math.random() * 4.2;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 0.5,
          life: 0,
          maxLife: 55 + Math.random() * 55,
          size: 1.5 + Math.random() * 2.5,
          color: palette[Math.floor(Math.random() * palette.length)]!,
        });
      }
    };

    // Soft initial celebratory bursts
    spawnBurst(width * 0.28, height * 0.34, 34);
    spawnBurst(width * 0.72, height * 0.3, 34);
    let frame = 0;

    const render = () => {
      frame += 1;
      ctx.clearRect(0, 0, width, height);

      if (frame % 75 === 0 && particles.length < 180) {
        spawnBurst(
          width * (0.2 + Math.random() * 0.6),
          height * (0.18 + Math.random() * 0.36),
          28
        );
      }

      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i]!;
        p.life += 1;
        if (p.life >= p.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.035;
        p.vx *= 0.985;
        const alpha = Math.max(0, 1 - p.life / p.maxLife);
        ctx.globalAlpha = alpha * 0.85;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      rafId = window.requestAnimationFrame(render);
    };
    rafId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
    };
  }, [prefersReducedMotion]);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (next) {
      playSoftCelebrationChime();
    }
  };

  const handleSkipAnimation = () => {
    setStage('message');
  };

  const handleToggleSave = async () => {
    setSaving(true);
    try {
      const next = !savedLocal;
      setSavedLocal(next);
      await onToggleSave(celebration.id, next);
    } finally {
      setSaving(false);
    }
  };

  const handleShare = async () => {
    await onShare(celebration);
    setCopiedShare(true);
    window.setTimeout(() => setCopiedShare(false), 2400);
  };

  const handleContinue = async () => {
    setClosing(true);
    try {
      if (!seenSentRef.current) {
        seenSentRef.current = true;
        await onMarkSeen(celebration.id);
      }
    } finally {
      onClose();
    }
  };

  const accent = celebration.message.branding?.accentColor || '#e2bc72';

  return (
    <div
      className="fixed inset-0 z-[120] flex flex-col items-center justify-center overflow-y-auto px-4 py-8 text-[#fdf9f1]"
      style={{
        background:
          'radial-gradient(circle at 50% 24%, rgba(226,188,114,0.22) 0%, rgba(18,30,48,0.96) 46%, rgba(8,13,22,0.99) 100%)',
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`${celebration.eventTitle} celebration arrival`}
    >
      {/* Ambient fireworks canvas */}
      {!prefersReducedMotion && (
        <canvas
          ref={canvasRef}
          className="pointer-events-none fixed inset-0 h-full w-full"
          aria-hidden="true"
        />
      )}

      {/* Top utility controls: Sound toggle + Skip Animation + Close */}
      <div className="fixed left-0 right-0 top-0 z-20 flex items-center justify-between px-4 py-4 sm:px-6">
        <div className="flex items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-[#fdf9f1] backdrop-blur-md"
          >
            <Sparkles className="h-3.5 w-3.5" style={{ color: accent }} />
            {celebration.message.branding?.badgeText || celebration.eventTitle}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleSound}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-[#fdf9f1] backdrop-blur-md transition hover:bg-white/20"
            aria-label={soundEnabled ? 'Mute celebration chime' : 'Play celebration chime'}
          >
            {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{soundEnabled ? 'Chime On' : 'Chime Off'}</span>
          </button>

          {stage !== 'message' && (
            <button
              type="button"
              onClick={handleSkipAnimation}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#e2bc72]/50 bg-[#e2bc72]/20 px-3.5 py-1.5 text-xs font-semibold text-[#fdf9f1] backdrop-blur-md transition hover:bg-[#e2bc72]/35"
            >
              <FastForward className="h-3.5 w-3.5" />
              Skip Animation
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleContinue()}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/10 text-[#fdf9f1] backdrop-blur-md transition hover:bg-white/20"
            aria-label="Close celebration overlay"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Central staged experience */}
      <div className="relative z-10 flex w-full max-w-2xl flex-col items-center text-center">
        {stage === 'complete' && (
          <div className="space-y-4 animate-fade-in">
            <p className="text-xs font-semibold uppercase tracking-[0.28em] text-[#e2bc72]">
              {celebration.participantTimeZone}
            </p>
            <div className="font-mono text-6xl font-light tracking-[0.14em] text-[#fdf9f1] sm:text-7xl">
              00:00:00
            </div>
            <p className="text-sm text-[#cbd3de]">
              The final second has arrived.
            </p>
          </div>
        )}

        {stage === 'transition' && (
          <div className="space-y-5 animate-fade-in">
            <div
              className="mx-auto h-24 w-24 rounded-full opacity-90 blur-xl"
              style={{ background: `radial-gradient(circle, ${accent} 0%, transparent 72%)` }}
            />
            <p className="font-serif text-2xl italic tracking-wide text-[#fdf9f1] sm:text-3xl">
              Stepping across the midnight horizon…
            </p>
          </div>
        )}

        {stage === 'reveal' && (
          <div className="space-y-4 animate-fade-in">
            <p className="text-xs font-semibold uppercase tracking-[0.32em] text-[#e2bc72]">
              {celebration.eventTitle}
            </p>
            <h1
              className="font-serif text-8xl font-bold tracking-tight sm:text-9xl"
              style={{
                color: '#fff8e7',
                textShadow: `0 0 42px ${accent}66, 0 8px 32px rgba(0,0,0,0.45)`,
              }}
            >
              {yearLabel}
            </h1>
            <p className="text-base text-[#d9e0ea]">
              A new chapter begins right here, right now.
            </p>
          </div>
        )}

        {stage === 'greeting' && (
          <div className="space-y-4 animate-fade-in">
            <p className="text-xs font-semibold uppercase tracking-[0.28em]" style={{ color: accent }}>
              {celebration.message.branding?.brandName || 'A Year of Us'}
            </p>
            <h2 className="font-serif text-4xl font-semibold leading-tight text-[#fffbf2] sm:text-6xl">
              {celebration.message.greetingLine}
            </h2>
            <p className="text-sm text-[#cbd3de]">
              Preparing your keepsake goodwill message…
            </p>
          </div>
        )}

        {stage === 'message' && (
          <article className="w-full rounded-3xl border border-[#e2bc72]/35 bg-[#0f1b2d]/85 p-6 text-left shadow-2xl backdrop-blur-xl sm:p-10">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em]" style={{ color: accent }}>
                  {celebration.message.branding?.brandName || 'A Year of Us'}
                </p>
                {celebration.message.branding?.brandSubtitle && (
                  <p className="mt-0.5 text-xs text-[#aeb9c9]">
                    {celebration.message.branding.brandSubtitle}
                  </p>
                )}
              </div>
              <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] text-[#d3dbe6]">
                {celebration.message.source === 'ai-prepared'
                  ? 'Personalised Edition'
                  : celebration.message.source === 'official-approved'
                    ? 'Official Goodwill'
                    : 'Keepsake Edition'}
              </span>
            </div>

            <div className="mt-6 space-y-4">
              <p className="text-xs font-semibold uppercase tracking-[0.2em]" style={{ color: accent }}>
                {celebration.eventTitle} · {yearLabel}
              </p>
              <h2 className="font-serif text-3xl font-semibold leading-snug text-[#fffaf0] sm:text-4xl">
                {celebration.message.heading}
              </h2>
              <p className="font-serif text-xl italic text-[#f3e3bf]">
                {celebration.message.greetingLine}
              </p>
              <div className="space-y-3.5 pt-2 text-[15px] leading-relaxed text-[#e6ecf4]">
                {celebration.message.bodyParagraphs.map((paragraph, idx) => (
                  <p key={idx}>{paragraph}</p>
                ))}
              </div>
              {celebration.message.branding?.signature && (
                <p className="pt-4 font-serif text-base italic text-[#f3e3bf]">
                  {celebration.message.branding.signature}
                </p>
              )}
            </div>

            <div className="mt-6 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-xs text-[#b8c4d4]">
              <p>
                Delivered for <strong className="text-[#fdf9f1]">{celebration.participantName}</strong> ·{' '}
                {arrivalFormatted || celebration.arrivalUtc}
              </p>
              <p className="mt-1 text-[#95a4b8]">
                This keepsake message is permanently saved in your Celebration Inbox.
              </p>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleToggleSave()}
                  className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition ${
                    savedLocal
                      ? 'border-[#e2bc72] bg-[#e2bc72]/20 text-[#fdf9f1]'
                      : 'border-white/20 bg-white/5 text-[#e6ecf4] hover:bg-white/15'
                  }`}
                >
                  <Bookmark className={`h-3.5 w-3.5 ${savedLocal ? 'fill-current' : ''}`} />
                  {savedLocal ? 'Saved in Keepsakes' : 'Save Keepsake'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleShare()}
                  className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/5 px-4 py-2 text-xs font-semibold text-[#e6ecf4] transition hover:bg-white/15"
                >
                  {copiedShare ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Share2 className="h-3.5 w-3.5" />}
                  {copiedShare ? 'Copied Greeting' : 'Share Greeting'}
                </button>
              </div>

              <button
                type="button"
                disabled={closing}
                onClick={() => void handleContinue()}
                className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold text-[#10201a] shadow-lg transition hover:brightness-105"
                style={{ backgroundColor: accent }}
              >
                Continue to Celebration Inbox
              </button>
            </div>
          </article>
        )}
      </div>
    </div>
  );
}
