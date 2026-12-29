import { useCallback, useEffect, useState } from 'react';
import type { AudioAsset } from '../types/soundStudio';
import type { AudioStorageQuotaStatus } from '../audio/contracts/audio.types';
import { estimateAudioStorageQuota } from '../audio/services/audio-storage.service';

export function useAudioStorage(userAudioAssets: AudioAsset[]) {
  const [quota, setQuota] = useState<AudioStorageQuotaStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const localAudioBytes = userAudioAssets.reduce((sum, item) => sum + (item.sizeBytes || 0), 0);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const est = await estimateAudioStorageQuota();
      setQuota(est);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh, userAudioAssets.length]);

  return {
    quota,
    loading,
    refresh,
    localAudioCount: userAudioAssets.length,
    localAudioBytes,
  };
}
