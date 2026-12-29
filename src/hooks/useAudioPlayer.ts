import { useCallback, useEffect, useState } from 'react';
import type { AudioSearchResult } from '../audio/contracts/audio.types';
import type { AudioPlayerSnapshot } from '../lib/sound/audioPlaybackService';
import { unifiedAudioEngine } from '../audio/engine/audio-engine';

export function useAudioPlayer() {
  const [playback, setPlayback] = useState<AudioPlayerSnapshot>(() => unifiedAudioEngine.getSnapshot());

  useEffect(() => {
    return unifiedAudioEngine.subscribe(setPlayback);
  }, []);

  const toggleResult = useCallback(async (item: AudioSearchResult) => {
    await unifiedAudioEngine.playResult(item);
  }, []);

  const stop = useCallback(() => unifiedAudioEngine.stop(), []);
  const pause = useCallback(() => unifiedAudioEngine.pause(), []);
  const seek = useCallback((sec: number) => unifiedAudioEngine.seek(sec), []);
  const setVolume = useCallback((vol: number) => unifiedAudioEngine.setVolume(vol), []);

  return {
    playback,
    toggleResult,
    stop,
    pause,
    seek,
    setVolume,
  };
}
