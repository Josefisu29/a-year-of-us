import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Maximize2,
  Minimize2,
  Bookmark,
  BookmarkCheck,
  Flag,
  Sparkles,
  Heart,
  Star,
  Layers,
  Image as ImageIcon,
  PartyPopper,
  EyeOff,
  Mic,
  X,
  BookOpen,
  Sliders,
} from 'lucide-react';
import type { MotionWishSlide } from '../../types/wishesInMotion';
import {
  estimateReadingDurationSec,
  formatSlideStyleLabel,
  splitMessageIntoSections,
  MIN_SLIDE_DURATION_SEC,
  MAX_SLIDE_DURATION_SEC,
  DEFAULT_SLIDE_DURATION_SEC,
} from '../../lib/countdowns/wishesScheduler';

interface WishesInMotionStageProps {
  slides: MotionWishSlide[];
  eventTitle?: string;
  year?: number;
  onClose: () => void;
  onSaveKeepsake?: (slide: MotionWishSlide) => Promise<boolean>;
  onReportSlide?: (slideId: string, reason: string) => Promise<void>;
  onOpenSendWish?: () => void;
  onToast?: (message: string) => void;
  initialSlideIndex?: number;
}

export const WishesInMotionStage: React.FC<WishesInMotionStageProps> = ({
  slides: initialSlides,
  eventTitle = 'New Year 2027',
  year = 2027,
  onClose,
  onSaveKeepsake,
  onReportSlide,
  onOpenSendWish,
  onToast,
  initialSlideIndex = 0,
}) => {
  const [slides, setSlides] = useState<MotionWishSlide[]>(initialSlides);
  const [currentIndex, setCurrentIndex] = useState(
    Math.max(0, Math.min(initialSlides.length - 1, initialSlideIndex))
  );
  const [isPlaying, setIsPlaying] = useState(true);
  const [isHovered, setIsHovered] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [readerModalOpen, setReaderModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [progress, setProgress] = useState(0); // 0 to 100%
  const [durationMode, setDurationMode] = useState<'smart' | number>('smart');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [savedSlides, setSavedSlides] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    for (const s of initialSlides) {
      if (s.savedKeepsake || s.savedToKeepsakes) map[s.id] = true;
    }
    return map;
  });
  const [newArrivalToast, setNewArrivalToast] = useState<MotionWishSlide | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  // Sync slides if props change
  useEffect(() => {
    setSlides(initialSlides);
  }, [initialSlides]);

  // Reduced motion preference detection
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      const query = window.matchMedia('(prefers-reduced-motion: reduce)');
      setReducedMotion(query.matches);
      const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
      query.addEventListener('change', handler);
      return () => query.removeEventListener('change', handler);
    }
  }, []);

  const activeSlide: MotionWishSlide | undefined = slides[currentIndex];

  // Calculate slide duration in seconds (clamped 5 - 10s)
  const currentDurationSec = useMemo(() => {
    if (!activeSlide) return DEFAULT_SLIDE_DURATION_SEC;
    if (typeof durationMode === 'number') {
      return Math.max(MIN_SLIDE_DURATION_SEC, Math.min(MAX_SLIDE_DURATION_SEC, durationMode));
    }
    return estimateReadingDurationSec(activeSlide.message, MIN_SLIDE_DURATION_SEC, MAX_SLIDE_DURATION_SEC);
  }, [activeSlide, durationMode]);

  // Timer loop for auto rotation
  useEffect(() => {
    if (!isPlaying || isHovered || readerModalOpen || settingsOpen || !activeSlide) {
      return;
    }

    const intervalMs = 50;
    const step = 100 / ((currentDurationSec * 1000) / intervalMs);

    const timer = setInterval(() => {
      // Visibility guard: pause rotation if document is hidden
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }

      setProgress(prev => {
        if (prev + step >= 100) {
          // Advance slide safely
          setCurrentIndex(curr => (curr + 1 < slides.length ? curr + 1 : 0));
          return 0;
        }
        return prev + step;
      });
    }, intervalMs);

    return () => clearInterval(timer);
  }, [isPlaying, isHovered, readerModalOpen, settingsOpen, activeSlide, currentDurationSec, slides.length]);

  // Reset progress when index changes
  useEffect(() => {
    setProgress(0);
  }, [currentIndex]);

  const handlePrev = useCallback(() => {
    setProgress(0);
    setCurrentIndex(curr => (curr > 0 ? curr - 1 : slides.length - 1));
  }, [slides.length]);

  const handleNext = useCallback(() => {
    setProgress(0);
    setCurrentIndex(curr => (curr + 1 < slides.length ? curr + 1 : 0));
  }, [slides.length]);

  const handleReplayAll = useCallback(() => {
    setProgress(0);
    setCurrentIndex(0);
    setIsPlaying(true);
    onToast?.('Replaying celebration presentation from the beginning.');
  }, [onToast]);

  const toggleFullscreen = useCallback(async () => {
    if (!containerRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await containerRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Ignore fullscreen denial
    }
  }, []);

  // Keyboard controls (Arrow keys, Space to pause/play, F for fullscreen, Esc to close)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (readerModalOpen || settingsOpen) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsPlaying(p => !p);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        void toggleFullscreen();
      } else if (e.key === 'Escape' && !document.fullscreenElement) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleNext, handlePrev, toggleFullscreen, readerModalOpen, settingsOpen, onClose]);

  // Touch swipe support for mobile
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null) return;
    const touchEndX = e.changedTouches[0].clientX;
    const diff = touchEndX - touchStartXRef.current;
    if (Math.abs(diff) > 40) {
      if (diff > 0) {
        handlePrev();
      } else {
        handleNext();
      }
    }
    touchStartXRef.current = null;
  };

  const handleSaveKeepsake = async () => {
    if (!activeSlide) return;
    const currentlySaved = Boolean(savedSlides[activeSlide.id]);
    const nextSaved = !currentlySaved;

    setSavedSlides(prev => ({ ...prev, [activeSlide.id]: nextSaved }));
    if (onSaveKeepsake) {
      const ok = await onSaveKeepsake(activeSlide);
      if (ok) {
        onToast?.(nextSaved ? 'Saved to your Celebration Keepsakes 🌟' : 'Removed from Keepsakes.');
      }
    } else {
      onToast?.(nextSaved ? 'Saved to your Celebration Keepsakes 🌟' : 'Removed from Keepsakes.');
    }
  };

  const handleReport = async () => {
    if (!activeSlide || activeSlide.isOfficial) return;
    if (onReportSlide) {
      await onReportSlide(activeSlide.id, 'inappropriate_content');
      onToast?.('Thank you. This wish has been flagged for review.');
    } else {
      onToast?.('Thank you for your report.');
    }
  };

  // Render Template Card Component
  const renderTemplateCard = (slide: MotionWishSlide) => {
    const sections = splitMessageIntoSections(slide.message, 260);
    const isLongMessage = slide.message.length > 240;

    switch (slide.templateStyle) {
      case 'love-letter':
        return (
          <div className="relative mx-auto w-full max-w-xl rounded-3xl border border-rose-300/30 bg-gradient-to-b from-[#fdfbf7] to-[#f4ede4] p-8 sm:p-12 text-[#2c1810] shadow-2xl transition-all duration-700">
            {/* Wax Seal Badge */}
            <div className="absolute -top-6 left-1/2 -translate-x-1/2 flex items-center justify-center h-12 w-12 rounded-full bg-gradient-to-br from-rose-700 to-rose-900 text-amber-200 border-2 border-amber-300/40 shadow-lg">
              <Heart className="h-6 w-6 fill-current" />
            </div>

            <div className="text-center pt-2">
              <span className="text-[11px] font-semibold tracking-widest uppercase text-rose-800/70">
                {slide.relationship ? `${slide.relationship} Letter` : 'Personal Greeting'}
              </span>
              {slide.recipientName && (
                <div className="mt-1 text-sm font-serif italic text-rose-950 font-medium">
                  To my dearest {slide.recipientName},
                </div>
              )}
            </div>

            <p className="mt-6 text-base sm:text-lg font-serif italic leading-relaxed text-[#2c1810] text-center">
              "{sections[0] || slide.message}"
            </p>

            {isLongMessage && (
              <button
                type="button"
                onClick={() => setReaderModalOpen(true)}
                className="mt-3 block mx-auto text-xs font-serif text-rose-800 underline hover:text-rose-950"
              >
                Read full letter ({slide.message.length} characters)...
              </button>
            )}

            <div className="mt-8 pt-4 border-t border-rose-900/10 flex items-center justify-between text-xs text-rose-900/70">
              <span className="font-serif italic font-semibold">
                With love, {slide.isAnonymous ? 'A Well-Wisher' : slide.authorName}
              </span>
              <span className="text-[10px]">Welcoming {year}</span>
            </div>
          </div>
        );

      case 'star-message':
        return (
          <div className="relative mx-auto w-full max-w-xl rounded-3xl border border-indigo-400/30 bg-gradient-to-b from-[#090d1f] via-[#050713] to-[#020308] p-8 sm:p-12 text-white shadow-2xl transition-all duration-700 overflow-hidden">
            {/* Celestial twinkle aura */}
            <div className="absolute -top-20 -right-20 h-56 w-56 rounded-full bg-indigo-500/15 blur-3xl" />
            <div className="absolute -bottom-20 -left-20 h-56 w-56 rounded-full bg-blue-500/10 blur-3xl" />

            <div className="relative z-10 text-center">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-indigo-400/30 bg-indigo-950/60 text-indigo-300 text-[11px] font-medium tracking-wide">
                <Star className="h-3 w-3 fill-current text-indigo-300" />
                <span>{slide.title || `Written in the Stars · ${year}`}</span>
              </div>

              <p className="mt-6 text-base sm:text-xl font-light leading-relaxed tracking-wide text-indigo-100">
                "{sections[0] || slide.message}"
              </p>

              {isLongMessage && (
                <button
                  type="button"
                  onClick={() => setReaderModalOpen(true)}
                  className="mt-3 text-xs text-indigo-300 underline hover:text-indigo-200"
                >
                  Read full message...
                </button>
              )}

              <div className="mt-8 pt-4 border-t border-indigo-500/20 flex items-center justify-between text-xs text-indigo-300/70">
                <span>{slide.isAnonymous ? 'Anonymous Celestial Wish' : slide.authorName}</span>
                {slide.recipientName && <span>For {slide.recipientName}</span>}
              </div>
            </div>
          </div>
        );

      case 'modern-glass':
        return (
          <div className="relative mx-auto w-full max-w-xl rounded-3xl border border-white/20 bg-white/10 backdrop-blur-xl p-8 sm:p-12 text-white shadow-2xl transition-all duration-700">
            <div className="flex items-center justify-between text-xs text-teal-300/80 mb-4 border-b border-white/10 pb-3">
              <span className="flex items-center gap-1.5 uppercase tracking-wider text-[10px] font-semibold">
                <Layers className="h-3.5 w-3.5 text-teal-400" /> {formatSlideStyleLabel(slide.templateStyle)}
              </span>
              <span>{slide.isOfficial ? 'Official' : slide.source}</span>
            </div>

            <p className="text-base sm:text-lg font-normal leading-relaxed text-slate-100">
              "{sections[0] || slide.message}"
            </p>

            {isLongMessage && (
              <button
                type="button"
                onClick={() => setReaderModalOpen(true)}
                className="mt-3 text-xs text-teal-300 underline hover:text-teal-200"
              >
                Expand full message...
              </button>
            )}

            <div className="mt-6 flex items-center justify-between text-xs text-white/60">
              <span className="font-semibold text-white">
                {slide.isAnonymous ? 'A Well-Wisher' : slide.authorName}
              </span>
              {slide.recipientName && <span>For {slide.recipientName}</span>}
            </div>
          </div>
        );

      case 'memory-message':
        return (
          <div className="relative mx-auto w-full max-w-md rounded-2xl border-4 border-white bg-slate-900 p-4 sm:p-5 text-white shadow-2xl transition-all duration-700">
            {/* Polaroid Frame */}
            {slide.photoUrl ? (
              <div className="relative aspect-video w-full rounded-lg overflow-hidden bg-black/60 mb-4 border border-white/10">
                <img
                  src={slide.photoUrl}
                  alt={slide.photoCaption || 'Keepsake memory photo'}
                  className="h-full w-full object-cover"
                />
                {slide.photoCaption && (
                  <div className="absolute bottom-0 inset-x-0 bg-black/70 p-2 text-[11px] text-white/90">
                    {slide.photoCaption}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex h-32 items-center justify-center rounded-lg bg-white/5 border border-white/10 mb-4 text-white/40">
                <ImageIcon className="h-8 w-8 text-amber-400" />
              </div>
            )}

            <p className="text-sm sm:text-base font-serif italic text-amber-100/90 leading-relaxed text-center px-2">
              "{sections[0] || slide.message}"
            </p>

            <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between text-[11px] text-white/50">
              <span>Keepsake Memory</span>
              <span>— {slide.isAnonymous ? 'A Well-Wisher' : slide.authorName}</span>
            </div>
          </div>
        );

      case 'celebration-message':
        return (
          <div className="relative mx-auto w-full max-w-xl rounded-3xl border border-emerald-400/30 bg-gradient-to-br from-[#0a2318] via-[#06160f] to-[#020b07] p-8 sm:p-12 text-white shadow-2xl transition-all duration-700 overflow-hidden">
            <div className="flex items-center justify-center gap-2 mb-4">
              <PartyPopper className="h-6 w-6 text-emerald-400" />
              <span className="text-xs uppercase tracking-widest text-emerald-300 font-bold">
                Grand Midnight Toast
              </span>
              <PartyPopper className="h-6 w-6 text-emerald-400 -scale-x-100" />
            </div>

            <p className="text-base sm:text-xl font-medium text-emerald-50 leading-relaxed text-center">
              "{sections[0] || slide.message}"
            </p>

            {isLongMessage && (
              <button
                type="button"
                onClick={() => setReaderModalOpen(true)}
                className="mt-3 block mx-auto text-xs text-emerald-300 underline hover:text-emerald-200"
              >
                Read full toast...
              </button>
            )}

            <div className="mt-8 pt-4 border-t border-emerald-500/20 flex items-center justify-between text-xs text-emerald-300/70">
              <span>From {slide.isAnonymous ? 'A Well-Wisher' : slide.authorName}</span>
              <span>Happy {year}!</span>
            </div>
          </div>
        );

      case 'anonymous-wish':
        return (
          <div className="relative mx-auto w-full max-w-xl rounded-3xl border border-purple-500/30 bg-gradient-to-b from-[#160d24] via-[#0c0714] to-[#06030a] p-8 sm:p-12 text-white shadow-2xl transition-all duration-700">
            <div className="flex items-center justify-center gap-2 mb-4 text-purple-300 text-xs">
              <EyeOff className="h-4 w-4 text-purple-400" />
              <span className="tracking-wide">Anonymous Well-Wisher</span>
            </div>

            <p className="text-base sm:text-lg font-light italic leading-relaxed text-purple-100 text-center">
              "{sections[0] || slide.message}"
            </p>

            {isLongMessage && (
              <button
                type="button"
                onClick={() => setReaderModalOpen(true)}
                className="mt-3 block mx-auto text-xs text-purple-300 underline hover:text-purple-200"
              >
                Read full message...
              </button>
            )}

            <div className="mt-8 pt-3 border-t border-purple-900/40 text-center text-[11px] text-purple-400/60">
              Shared into the {year} Community Wall
            </div>
          </div>
        );

      case 'voice-greeting':
        return (
          <div className="relative mx-auto w-full max-w-xl rounded-3xl border border-pink-400/30 bg-gradient-to-b from-[#240d1e] via-[#140610] to-[#080206] p-8 sm:p-12 text-white shadow-2xl transition-all duration-700">
            <div className="flex items-center justify-center gap-2 text-pink-300 text-xs mb-4">
              <Mic className="h-4 w-4 text-pink-400 animate-pulse" />
              <span className="font-semibold tracking-wider uppercase">Voice Greeting & Audio Card</span>
            </div>

            {/* Simulated Animated Waveform */}
            <div className="flex items-center justify-center gap-1.5 h-12 my-4">
              {[18, 36, 48, 24, 40, 56, 32, 20, 44, 28, 50, 16, 34, 46].map((h, i) => (
                <div
                  key={i}
                  className="w-1.5 rounded-full bg-gradient-to-t from-pink-500 to-amber-300"
                  style={{
                    height: isPlaying ? `${Math.max(10, (h * (isPlaying ? 1 : 0.4)))}px` : '10px',
                    transition: reducedMotion ? 'none' : 'height 0.3s ease',
                  }}
                />
              ))}
            </div>

            <p className="text-base sm:text-lg font-medium leading-relaxed text-pink-50 text-center mt-2">
              "{sections[0] || slide.message}"
            </p>

            <div className="mt-6 pt-3 border-t border-pink-500/20 flex items-center justify-between text-xs text-pink-300/70">
              <span>{slide.isAnonymous ? 'A Well-Wisher' : slide.authorName}</span>
              <span>Spoken for {year}</span>
            </div>
          </div>
        );

      case 'golden-wish':
      default:
        return (
          <div className="relative mx-auto w-full max-w-xl rounded-3xl border-2 border-amber-400/40 bg-gradient-to-b from-[#1f1606] via-[#120d04] to-[#070501] p-8 sm:p-12 text-white shadow-[0_0_50px_rgba(212,175,55,0.18)] transition-all duration-700">
            {/* Luminous Golden Accents */}
            <div className="absolute top-0 right-0 h-40 w-40 bg-amber-400/10 rounded-full blur-2xl" />

            <div className="relative z-10 text-center">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-amber-400/40 bg-amber-950/60 text-amber-300 text-xs font-semibold tracking-wider uppercase mb-3">
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                <span>{slide.title || `Golden Wish · ${year}`}</span>
              </div>

              <p className="mt-4 text-base sm:text-xl font-serif italic leading-relaxed text-amber-100">
                "{sections[0] || slide.message}"
              </p>

              {isLongMessage && (
                <button
                  type="button"
                  onClick={() => setReaderModalOpen(true)}
                  className="mt-3 text-xs text-amber-300 underline hover:text-amber-200"
                >
                  Read entire message...
                </button>
              )}

              {slide.closingNote && (
                <div className="mt-6 text-xs text-amber-300/80 tracking-wide font-sans">
                  {slide.closingNote}
                </div>
              )}

              <div className="mt-8 pt-4 border-t border-amber-500/20 flex items-center justify-between text-xs text-amber-300/70">
                <span className="font-semibold text-amber-200">
                  {slide.isAnonymous ? 'A Well-Wisher' : slide.authorName}
                </span>
                {slide.recipientName ? (
                  <span>For {slide.recipientName}</span>
                ) : (
                  <span>Shared with A Year of Us</span>
                )}
              </div>
            </div>
          </div>
        );
    }
  };

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 flex flex-col justify-between bg-black text-white select-none overflow-hidden"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      role="region"
      aria-label="Wishes in Motion Carousel Presentation"
    >
      {/* TOP BAR / THEATER HEADER */}
      <header className="relative z-20 flex items-center justify-between px-4 sm:px-8 py-4 bg-gradient-to-b from-black/80 to-transparent">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400 text-black shadow-md">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-sm sm:text-base font-bold tracking-tight text-white flex items-center gap-2">
              <span>Wishes in Motion</span>
              <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                {year}
              </span>
            </h1>
            <p className="text-[11px] text-white/50 hidden sm:block">
              {eventTitle} · {slides.length} timeless greetings
            </p>
          </div>
        </div>

        {/* TOP ACTIONS */}
        <div className="flex items-center gap-2">
          {onOpenSendWish && (
            <button
              type="button"
              onClick={onOpenSendWish}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 text-xs font-semibold hover:bg-amber-500/30 transition-colors"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Send a Wish</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSettingsOpen(!settingsOpen)}
            className="p-2 rounded-xl text-white/70 hover:bg-white/10 hover:text-white transition-colors"
            aria-label="Playback Settings"
            title="Timing & Settings"
          >
            <Sliders className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-2 rounded-xl text-white/70 hover:bg-white/10 hover:text-white transition-colors hidden sm:block"
            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-white/70 hover:bg-white/10 hover:text-white transition-colors"
            aria-label="Exit Presentation"
          >
            <X className="h-6 w-6" />
          </button>
        </div>
      </header>

      {/* NEW ARRIVAL TOAST (Discreet) */}
      {newArrivalToast && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 rounded-full border border-amber-400/50 bg-[#161f30] px-4 py-2 text-xs text-amber-200 shadow-xl backdrop-blur-md animate-fade-in">
          <Sparkles className="h-4 w-4 text-amber-400" />
          <span>New wish arrived from {newArrivalToast.authorName}</span>
          <button
            type="button"
            onClick={() => {
              setSlides(prev => [newArrivalToast, ...prev]);
              setCurrentIndex(0);
              setNewArrivalToast(null);
            }}
            className="font-bold underline text-amber-300 hover:text-white"
          >
            View now
          </button>
          <button
            type="button"
            onClick={() => setNewArrivalToast(null)}
            className="text-white/40 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}

      {/* STAGE MAIN PRESENTATION VIEW */}
      <main className="relative flex-1 flex items-center justify-center px-4 py-6">
        {/* Left Arrow */}
        <button
          type="button"
          onClick={handlePrev}
          className="absolute left-2 sm:left-6 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/20 hover:text-white transition-all backdrop-blur-sm shadow-lg"
          aria-label="Previous Slide"
        >
          <ChevronLeft className="h-6 w-6" />
        </button>

        {/* Current Active Slide Card */}
        {activeSlide ? (
          <div className="w-full transition-opacity duration-500 ease-out">
            {renderTemplateCard(activeSlide)}
          </div>
        ) : (
          <div className="text-center text-white/50">No celebration wishes in presentation.</div>
        )}

        {/* Right Arrow */}
        <button
          type="button"
          onClick={handleNext}
          className="absolute right-2 sm:right-6 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/20 hover:text-white transition-all backdrop-blur-sm shadow-lg"
          aria-label="Next Slide"
        >
          <ChevronRight className="h-6 w-6" />
        </button>
      </main>

      {/* BOTTOM CONTROL DOCK & PROGRESS BAR */}
      <footer className="relative z-20 px-4 sm:px-8 pb-6 pt-3 bg-gradient-to-t from-black/90 to-transparent space-y-3">
        {/* Timing Progress Bar */}
        <div className="relative h-1 w-full max-w-xl mx-auto rounded-full bg-white/15 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-amber-400 to-amber-200 transition-all duration-75"
            style={{ width: `${progress}%` }}
          />
        </div>

        {/* DOCK CONTROLS */}
        <div className="flex flex-wrap items-center justify-between gap-3 max-w-4xl mx-auto">
          {/* Left: Play/Pause, Replay */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsPlaying(!isPlaying)}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors"
              aria-label={isPlaying ? 'Pause Presentation' : 'Play Presentation'}
            >
              {isPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 fill-current ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={handleReplayAll}
              className="flex h-9 w-9 items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-white transition-colors"
              aria-label="Replay All Slides"
              title="Replay from start"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
            <span className="text-xs text-white/60 font-mono pl-1">
              {currentIndex + 1} / {slides.length}
            </span>
          </div>

          {/* Center: Slide indicator dots (capped at 16 visible) */}
          <div className="hidden md:flex items-center gap-1.5">
            {slides.slice(0, 16).map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setProgress(0);
                  setCurrentIndex(idx);
                }}
                className={`h-2 rounded-full transition-all ${
                  currentIndex === idx ? 'w-6 bg-amber-400' : 'w-2 bg-white/30 hover:bg-white/50'
                }`}
                aria-label={`Go to slide ${idx + 1}`}
              />
            ))}
            {slides.length > 16 && (
              <span className="text-[10px] text-white/40 pl-1">+{slides.length - 16}</span>
            )}
          </div>

          {/* Right: Keepsake Save, Reader, Flag */}
          <div className="flex items-center gap-2">
            {activeSlide && (
              <>
                <button
                  type="button"
                  onClick={handleSaveKeepsake}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs transition-colors ${
                    savedSlides[activeSlide.id]
                      ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                      : 'border-white/15 text-white/70 hover:text-white hover:bg-white/10'
                  }`}
                  aria-label={savedSlides[activeSlide.id] ? 'Saved to Keepsakes' : 'Save to Keepsakes'}
                >
                  {savedSlides[activeSlide.id] ? (
                    <BookmarkCheck className="h-4 w-4 text-amber-400" />
                  ) : (
                    <Bookmark className="h-4 w-4" />
                  )}
                  <span className="hidden sm:inline">
                    {savedSlides[activeSlide.id] ? 'Saved' : 'Keep'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setReaderModalOpen(true)}
                  className="p-2 rounded-xl text-white/70 hover:bg-white/10 hover:text-white transition-colors"
                  aria-label="Open Reader View"
                  title="Full Reader View"
                >
                  <BookOpen className="h-4 w-4" />
                </button>

                {!activeSlide.isOfficial && (
                  <button
                    type="button"
                    onClick={handleReport}
                    className="p-2 rounded-xl text-white/40 hover:bg-white/10 hover:text-red-400 transition-colors"
                    aria-label="Report Slide"
                    title="Report Message"
                  >
                    <Flag className="h-4 w-4" />
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </footer>

      {/* SETTINGS DRAWER / MODAL */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-dialog-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#101622] p-5 text-white shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 id="settings-dialog-title" className="text-sm font-bold flex items-center gap-2">
                <Sliders className="h-4 w-4 text-amber-400" /> Presentation Settings
              </h3>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="text-white/50 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Slide Duration Controls (5 - 10s) */}
            <div>
              <label className="text-xs text-white/70 font-semibold block mb-2">
                Slide Rotation Speed
              </label>
              <div className="grid grid-cols-4 gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setDurationMode('smart')}
                  className={`py-1.5 px-2 rounded-lg border text-center transition-colors ${
                    durationMode === 'smart'
                      ? 'border-amber-400 bg-amber-500/20 text-amber-300 font-bold'
                      : 'border-white/10 text-white/70 hover:bg-white/5'
                  }`}
                >
                  Smart Auto
                </button>
                {[5, 7, 10].map(sec => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setDurationMode(sec)}
                    className={`py-1.5 px-2 rounded-lg border text-center transition-colors ${
                      durationMode === sec
                        ? 'border-amber-400 bg-amber-500/20 text-amber-300 font-bold'
                        : 'border-white/10 text-white/70 hover:bg-white/5'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-white/40 mt-1.5">
                Current slide duration: {currentDurationSec} seconds (bounded strictly 5–10s).
              </p>
            </div>

            {/* Reduced Motion Toggle */}
            <div className="flex items-center justify-between pt-2 border-t border-white/10">
              <span className="text-xs text-white/80">Reduced Motion Mode</span>
              <input
                type="checkbox"
                checked={reducedMotion}
                onChange={e => setReducedMotion(e.target.checked)}
                className="rounded border-white/30 bg-black/40 text-amber-500 focus:ring-0"
              />
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="w-full rounded-xl bg-amber-500 py-2 text-xs font-bold text-black hover:bg-amber-400 transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* FULL-MESSAGE READER MODAL */}
      {readerModalOpen && activeSlide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reader-title"
        >
          <div className="w-full max-w-lg rounded-3xl border border-white/20 bg-[#0f1523] p-6 text-white shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs uppercase tracking-wider text-amber-400 font-semibold">
                {formatSlideStyleLabel(activeSlide.templateStyle)}
              </span>
              <button
                type="button"
                onClick={() => setReaderModalOpen(false)}
                className="text-white/50 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3">
              <h3 id="reader-title" className="text-lg font-bold text-white">
                {activeSlide.title || `Greeting for ${year}`}
              </h3>
              <p className="text-sm leading-relaxed text-slate-200 whitespace-pre-wrap font-serif italic">
                "{activeSlide.message}"
              </p>
            </div>

            {activeSlide.photoUrl && (
              <div className="rounded-xl overflow-hidden border border-white/15">
                <img
                  src={activeSlide.photoUrl}
                  alt={activeSlide.photoCaption || 'Memory photo'}
                  className="w-full max-h-60 object-cover"
                />
                {activeSlide.photoCaption && (
                  <div className="p-2 bg-black/60 text-xs text-white/70">
                    {activeSlide.photoCaption}
                  </div>
                )}
              </div>
            )}

            <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs text-white/60">
              <span>From: {activeSlide.isAnonymous ? 'A Well-Wisher' : activeSlide.authorName}</span>
              {activeSlide.recipientName && <span>For: {activeSlide.recipientName}</span>}
            </div>

            <button
              type="button"
              onClick={() => setReaderModalOpen(false)}
              className="w-full rounded-xl bg-white/15 py-2.5 text-xs font-semibold text-white hover:bg-white/25 transition-colors"
            >
              Return to Presentation
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
