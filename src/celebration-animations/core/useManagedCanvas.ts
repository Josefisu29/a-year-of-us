import { useEffect, useRef } from 'react';
import type { MotionPreference, PerformanceProfile } from './types';

export interface CanvasDrawContext {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  timeSec: number;
  deltaSec: number;
  isStaticFrame: boolean;
}

interface UseManagedCanvasOptions {
  paused: boolean;
  motionPreference: MotionPreference;
  performanceProfile: PerformanceProfile;
  seekProgress?: number | null;
  deps?: readonly unknown[];
  onInit?: (width: number, height: number) => void;
  onDraw: (frame: CanvasDrawContext) => void;
}

/**
 * Shared performance-safe Canvas 2D hook:
 * - Caps DPR based on performance profile
 * - Auto-resizes via ResizeObserver
 * - Auto-pauses when offscreen (IntersectionObserver) or background tab
 * - Renders a clean static frame under reduced/minimal/paused motion
 * - Cleans up RAF & observers with zero leaks
 */
export function useManagedCanvas(options: UseManagedCanvasOptions) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawRef = useRef(options.onDraw);
  const initRef = useRef(options.onInit);
  drawRef.current = options.onDraw;
  initRef.current = options.onInit;

  const { paused, motionPreference, performanceProfile, seekProgress } = options;
  const staticMode =
    paused ||
    motionPreference === 'paused' ||
    motionPreference === 'reduced' ||
    motionPreference === 'minimal';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      return;
    }
    if (!ctx) return;

    let width = 320;
    let height = 200;
    let rafId: number | null = null;
    let isVisible = true;
    let startTime = performance.now();
    let prevTime = startTime;
    const maxDpr = performanceProfile === 'low' ? 1.25 : performanceProfile === 'balanced' ? 1.75 : 2;
    const frameIntervalMs = performanceProfile === 'low' ? 33 : 16;
    let lastDrawMs = 0;

    let lastPixelW = 0;
    let lastPixelH = 0;

    const resize = (forceInit = false) => {
      const rect = canvas.getBoundingClientRect();
      const nextW = Math.max(120, Math.round(rect.width || canvas.parentElement?.clientWidth || 320));
      const nextH = Math.max(100, Math.round(rect.height || canvas.parentElement?.clientHeight || 200));
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      const pixelW = Math.round(nextW * dpr);
      const pixelH = Math.round(nextH * dpr);
      if (!forceInit && pixelW === lastPixelW && pixelH === lastPixelH) return;
      width = nextW;
      height = nextH;
      lastPixelW = pixelW;
      lastPixelH = pixelH;
      canvas.width = pixelW;
      canvas.height = pixelH;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      initRef.current?.(width, height);
      if (staticMode || typeof seekProgress === 'number') {
        const t = typeof seekProgress === 'number' ? seekProgress * 6 : 2.2;
        drawRef.current({ ctx: ctx!, width, height, timeSec: t, deltaSec: 0.016, isStaticFrame: true });
      }
    };

    resize(true);

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
    if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(entries => {
            isVisible = entries[0]?.isIntersecting ?? true;
          })
        : null;
    if (io) io.observe(canvas);

    const onVisibility = () => {
      prevTime = performance.now();
    };
    document.addEventListener('visibilitychange', onVisibility);

    if (staticMode || typeof seekProgress === 'number') {
      const t = typeof seekProgress === 'number' ? seekProgress * 6 : 2.2;
      drawRef.current({ ctx, width, height, timeSec: t, deltaSec: 0.016, isStaticFrame: true });
    } else {
      const loop = (now: number) => {
        rafId = window.requestAnimationFrame(loop);
        if (!isVisible || document.visibilityState !== 'visible') {
          prevTime = now;
          return;
        }
        if (now - lastDrawMs < frameIntervalMs) return;
        const deltaSec = Math.min(0.05, Math.max(0.008, (now - prevTime) / 1000));
        prevTime = now;
        lastDrawMs = now;
        const timeSec = (now - startTime) / 1000;
        drawRef.current({ ctx: ctx!, width, height, timeSec, deltaSec, isStaticFrame: false });
      };
      rafId = window.requestAnimationFrame(loop);
    }

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staticMode, performanceProfile, seekProgress, ...(options.deps || [])]);

  return canvasRef;
}
