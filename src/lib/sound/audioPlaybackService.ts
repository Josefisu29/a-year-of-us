import type { AudioAsset, AudioSourceKind, MusicTrack, SoundEffect } from '../../types/soundStudio';
import { getMediaBlob } from '../mediaStore';
import { checkAudioRights } from './audioRightsService';
import { getSynthesizedAudioUrl, hasSynthPreset } from './audioSynthEngine';

export interface PlayableAudioItem {
  id: string;
  title: string;
  artist: string;
  source: AudioSourceKind;
  durationSec: number;
  subtitle?: string;
  synthPresetId?: string;
  mediaBlobId?: string;
  previewUrl?: string;
  canUseInWrapped: boolean;
}

export interface AudioPlayerSnapshot {
  currentItem: PlayableAudioItem | null;
  queue: PlayableAudioItem[];
  queueIndex: number;
  status: 'idle' | 'loading' | 'playing' | 'paused' | 'error';
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  repeat: 'off' | 'one' | 'all';
  shuffle: boolean;
  errorMessage: string | null;
}

type Listener = (snapshot: AudioPlayerSnapshot) => void;

export function trackToPlayable(track: MusicTrack): PlayableAudioItem {
  const canExport = checkAudioRights(track, 'userGeneratedExport').allowed;
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    source: track.source,
    durationSec: track.durationSec,
    subtitle: `${track.genre}${track.collection ? ` · ${track.collection}` : ''}`,
    synthPresetId: track.synthPresetId,
    canUseInWrapped: canExport,
  };
}

export function sfxToPlayable(sfx: SoundEffect): PlayableAudioItem {
  return {
    id: sfx.id,
    title: sfx.title,
    artist: 'A Year of Us Original Sound',
    source: 'original-sound',
    durationSec: sfx.durationSec,
    subtitle: sfx.categoryLabel,
    synthPresetId: sfx.synthPresetId,
    canUseInWrapped: false,
  };
}

export function userAudioToPlayable(asset: AudioAsset): PlayableAudioItem {
  const origin = asset.originLabel || (asset.source === 'ai-imported'
    ? 'ACE-Step AI Import'
    : asset.source === 'extracted-local'
      ? 'Extracted Video Audio'
      : asset.source === 'acquired-open-licence'
        ? 'Acquired Open-Licence'
        : asset.source === 'original-sound'
          ? 'Procedural Sound Effect'
          : 'My Audio');
  const canUse = asset.userRightsConfirmed || asset.source === 'original-sound';
  return {
    id: asset.id,
    title: asset.title,
    artist: asset.artist,
    source: asset.source,
    durationSec: asset.durationSec,
    subtitle: canUse ? `${origin} · Ready for Wrapped` : `${origin} · Local Preview`,
    mediaBlobId: asset.mediaBlobId,
    canUseInWrapped: canUse,
  };
}

class AudioPlaybackService {
  private audio: HTMLAudioElement | null = null;
  private activeObjectUrl: string | null = null;
  private listeners = new Set<Listener>();
  private state: AudioPlayerSnapshot = {
    currentItem: null,
    queue: [],
    queueIndex: -1,
    status: 'idle',
    currentTime: 0,
    duration: 0,
    volume: 0.85,
    muted: false,
    repeat: 'off',
    shuffle: false,
    errorMessage: null,
  };

  private ensureAudio(): HTMLAudioElement {
    if (!this.audio) {
      this.audio = new Audio();
      this.audio.preload = 'auto';
      this.audio.volume = this.state.volume;
      this.audio.muted = this.state.muted;

      this.audio.addEventListener('timeupdate', () => {
        if (!this.audio) return;
        this.patch({
          currentTime: this.audio.currentTime || 0,
          duration: Number.isFinite(this.audio.duration) && this.audio.duration > 0
            ? this.audio.duration
            : this.state.currentItem?.durationSec || 0,
        });
      });

      this.audio.addEventListener('loadedmetadata', () => {
        if (!this.audio) return;
        this.patch({
          duration: Number.isFinite(this.audio.duration) && this.audio.duration > 0
            ? this.audio.duration
            : this.state.currentItem?.durationSec || 0,
        });
      });

      this.audio.addEventListener('playing', () => {
        this.patch({ status: 'playing', errorMessage: null });
      });

      this.audio.addEventListener('pause', () => {
        if (this.state.status !== 'idle' && this.state.status !== 'error') {
          this.patch({ status: 'paused' });
        }
      });

      this.audio.addEventListener('ended', () => {
        this.handleEnded();
      });

      this.audio.addEventListener('error', () => {
        this.patch({
          status: 'error',
          errorMessage: 'This audio item could not be decoded in your browser.',
        });
      });
    }
    return this.audio;
  }

  private patch(partial: Partial<AudioPlayerSnapshot>): void {
    this.state = { ...this.state, ...partial };
    this.listeners.forEach(fn => fn(this.state));
  }

  private revokeDynamicUrl(): void {
    if (this.activeObjectUrl) {
      URL.revokeObjectURL(this.activeObjectUrl);
      this.activeObjectUrl = null;
    }
  }

  getSnapshot(): AudioPlayerSnapshot {
    return this.state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async playItem(item: PlayableAudioItem, queue?: PlayableAudioItem[]): Promise<void> {
    if (item.source === 'youtube-discovery' || item.source === 'public-chart-discovery') {
      this.patch({
        status: 'error',
        errorMessage: 'External discovery tracks can only be previewed through the visible YouTube player.',
      });
      return;
    }

    const effectiveQueue = queue && queue.length > 0 ? queue : [item];
    const queueIndex = Math.max(0, effectiveQueue.findIndex(q => q.id === item.id));

    const el = this.ensureAudio();
    el.pause();
    this.revokeDynamicUrl();

    this.patch({
      currentItem: item,
      queue: effectiveQueue,
      queueIndex,
      status: 'loading',
      currentTime: 0,
      duration: item.durationSec || 0,
      errorMessage: null,
    });

    try {
      let srcUrl = '';
      if (item.synthPresetId && hasSynthPreset(item.synthPresetId)) {
        srcUrl = getSynthesizedAudioUrl(item.synthPresetId);
      } else if (item.mediaBlobId) {
        const blob = await getMediaBlob(item.mediaBlobId);
        if (!blob) {
          throw new Error('This local audio file is no longer stored in IndexedDB on this device.');
        }
        srcUrl = URL.createObjectURL(blob);
        this.activeObjectUrl = srcUrl;
      } else if (item.previewUrl && /^https:\/\//i.test(item.previewUrl)) {
        srcUrl = item.previewUrl;
      } else {
        throw new Error('No playable audio source is attached to this item.');
      }

      el.src = srcUrl;
      el.currentTime = 0;
      el.volume = this.state.volume;
      el.muted = this.state.muted;
      await el.play();
      this.patch({ status: 'playing', errorMessage: null });
    } catch (error) {
      const msg = error instanceof Error
        ? error.name === 'NotAllowedError'
          ? 'Browser blocked automatic playback. Click Play to listen.'
          : error.message
        : 'Playback failed.';
      this.patch({ status: 'error', errorMessage: msg });
    }
  }

  async togglePlayPause(): Promise<void> {
    const el = this.audio;
    if (!el || !this.state.currentItem) return;
    if (el.paused) {
      try {
        await el.play();
        this.patch({ status: 'playing', errorMessage: null });
      } catch {
        this.patch({ status: 'error', errorMessage: 'Click Play again to start browser audio playback.' });
      }
    } else {
      el.pause();
      this.patch({ status: 'paused' });
    }
  }

  pause(): void {
    if (this.audio && !this.audio.paused) {
      this.audio.pause();
      this.patch({ status: 'paused' });
    }
  }

  stop(): void {
    if (this.audio) {
      this.audio.pause();
      this.audio.currentTime = 0;
    }
    this.revokeDynamicUrl();
    this.patch({
      currentItem: null,
      status: 'idle',
      currentTime: 0,
      duration: 0,
      errorMessage: null,
    });
  }

  seek(timeSec: number): void {
    if (!this.audio) return;
    const max = Number.isFinite(this.audio.duration) ? this.audio.duration : this.state.duration;
    const clamped = Math.max(0, Math.min(max || 0, timeSec));
    this.audio.currentTime = clamped;
    this.patch({ currentTime: clamped });
  }

  setVolume(volume: number): void {
    const clamped = Math.max(0, Math.min(1, volume));
    if (this.audio) {
      this.audio.volume = clamped;
      if (clamped > 0 && this.audio.muted) {
        this.audio.muted = false;
      }
    }
    this.patch({ volume: clamped, muted: clamped === 0 ? true : false });
  }

  toggleMute(): void {
    const nextMuted = !this.state.muted;
    if (this.audio) this.audio.muted = nextMuted;
    this.patch({ muted: nextMuted });
  }

  cycleRepeat(): void {
    const order: Array<'off' | 'one' | 'all'> = ['off', 'one', 'all'];
    const next = order[(order.indexOf(this.state.repeat) + 1) % order.length];
    this.patch({ repeat: next });
  }

  toggleShuffle(): void {
    this.patch({ shuffle: !this.state.shuffle });
  }

  next(): void {
    const { queue, queueIndex, shuffle, repeat } = this.state;
    if (queue.length === 0) return;
    if (shuffle && queue.length > 1) {
      let idx = queueIndex;
      while (idx === queueIndex) {
        idx = Math.floor(Math.random() * queue.length);
      }
      void this.playItem(queue[idx], queue);
      return;
    }
    const nextIdx = queueIndex + 1;
    if (nextIdx < queue.length) {
      void this.playItem(queue[nextIdx], queue);
    } else if (repeat === 'all') {
      void this.playItem(queue[0], queue);
    } else {
      this.pause();
    }
  }

  previous(): void {
    const { queue, queueIndex, currentTime } = this.state;
    if (currentTime > 3 && this.audio) {
      this.seek(0);
      return;
    }
    if (queue.length === 0) return;
    const prevIdx = queueIndex > 0 ? queueIndex - 1 : queue.length - 1;
    void this.playItem(queue[prevIdx], queue);
  }

  private handleEnded(): void {
    if (this.state.repeat === 'one' && this.audio) {
      this.audio.currentTime = 0;
      void this.audio.play();
      return;
    }
    if (this.state.queue.length > 1 && (this.state.queueIndex < this.state.queue.length - 1 || this.state.repeat === 'all' || this.state.shuffle)) {
      this.next();
      return;
    }
    this.patch({ status: 'paused', currentTime: this.state.duration });
  }
}

export const audioPlaybackService = new AudioPlaybackService();
