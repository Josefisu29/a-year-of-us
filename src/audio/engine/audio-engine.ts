import type { AudioSearchResult } from '../contracts/audio.types';
import {
  audioPlaybackService,
  type AudioPlayerSnapshot,
} from '../../lib/sound/audioPlaybackService';
import { ensureAudioContextResumed } from './audio-context';

/**
 * Unified Sound Studio audio playback facade coordinating with the existing
 * singleton audioPlaybackService so only one audio preview plays at any time
 * across Sound Studio, Explore Online, My Audio, and Wrapped Studio.
 */
export class UnifiedAudioEngine {
  getSnapshot(): AudioPlayerSnapshot {
    return audioPlaybackService.getSnapshot();
  }

  subscribe(listener: (state: AudioPlayerSnapshot) => void): () => void {
    return audioPlaybackService.subscribe(listener);
  }

  async playResult(item: AudioSearchResult): Promise<void> {
    await ensureAudioContextResumed();
    const targetId = item.providerId === 'openverse' || item.providerId === 'wikimedia'
      ? `${item.providerId}:${item.id}`
      : item.id;

    const current = audioPlaybackService.getSnapshot();
    if (current.currentItem?.id === targetId && (current.status === 'playing' || current.status === 'paused')) {
      await audioPlaybackService.togglePlayPause();
      return;
    }

    if (item.synthPresetId) {
      await audioPlaybackService.playItem({
        id: targetId,
        title: item.title,
        artist: item.creator,
        source: item.id.startsWith('sfx-') ? 'original-sound' : 'licensed-catalogue',
        durationSec: item.durationSeconds || 0,
        subtitle: item.providerLabel,
        synthPresetId: item.synthPresetId,
        canUseInWrapped: item.exportEligible,
      });
      return;
    }

    if (item.mediaBlobId) {
      await audioPlaybackService.playItem({
        id: targetId,
        title: item.title,
        artist: item.creator,
        source: 'user-local',
        durationSec: item.durationSeconds || 0,
        subtitle: item.providerLabel,
        mediaBlobId: item.mediaBlobId,
        canUseInWrapped: item.exportEligible,
      });
      return;
    }

    if (item.previewUrl || item.streamUrl) {
      await audioPlaybackService.playItem({
        id: targetId,
        title: item.title,
        artist: item.creator,
        source: 'acquired-open-licence',
        durationSec: item.durationSeconds || 0,
        subtitle: `${item.providerLabel} · ${item.licence.name}`,
        previewUrl: item.previewUrl || item.streamUrl,
        canUseInWrapped: item.exportEligible,
      });
    }
  }

  stop(): void {
    audioPlaybackService.stop();
  }

  pause(): void {
    audioPlaybackService.pause();
  }

  seek(timeSec: number): void {
    audioPlaybackService.seek(timeSec);
  }

  setVolume(volume: number): void {
    audioPlaybackService.setVolume(volume);
  }
}

export const unifiedAudioEngine = new UnifiedAudioEngine();
