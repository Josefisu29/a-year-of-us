import { AlertTriangle, HardDrive, RefreshCw } from 'lucide-react';
import type { AudioAsset } from '../../types/soundStudio';
import { useAudioStorage } from '../../hooks/useAudioStorage';
import { getBrowserAudioFormatCapabilities } from '../../audio/services/audio-validation.service';
import { MAX_USER_AUDIO_BYTES } from '../../lib/sound/audioMetadataService';

type Props = {
  userAudioAssets: AudioAsset[];
};

function formatMb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0.0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function AudioStorageManager({ userAudioAssets }: Props) {
  const { quota, loading, refresh, localAudioCount, localAudioBytes } = useAudioStorage(userAudioAssets);
  const capabilities = getBrowserAudioFormatCapabilities();
  const maxImportMb = Math.round(MAX_USER_AUDIO_BYTES / (1024 * 1024));

  return (
    <section className="ss-storage-panel" aria-label="Device Audio Storage Manager">
      <div className="ss-panel-head">
        <div className="ss-panel-title-group">
          <HardDrive size={17} className="ss-panel-icon" />
          <div>
            <span className="eyebrow-small">LOCAL AUDIO STORAGE · INDEXEDDB</span>
            <h3>
              {localAudioCount} audio file{localAudioCount === 1 ? '' : 's'} · {formatMb(localAudioBytes)} stored privately on this device
            </h3>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => void refresh()}
          disabled={loading}
        >
          <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh storage
        </button>
      </div>

      {quota && (
        <div className="ss-quota-wrap">
          <div className="ss-quota-row">
            <span>
              Browser storage used: {formatMb(quota.usageBytes)}
              {quota.quotaBytes > 0 ? ` of ${formatMb(quota.quotaBytes)} (${quota.percentUsed}%)` : ''}
            </span>
            <span>
              Max per file: {maxImportMb} MB · {quota.persisted ? 'Persistent storage granted' : 'Standard browser storage'}
            </span>
          </div>
          {quota.quotaBytes > 0 && (
            <div className="ss-quota-bar" role="progressbar" aria-valuenow={quota.percentUsed} aria-valuemin={0} aria-valuemax={100}>
              <div
                className={`ss-quota-fill ${quota.isCritical ? 'is-critical' : quota.isLow ? 'is-low' : ''}`}
                style={{ width: `${Math.min(100, Math.max(2, quota.percentUsed))}%` }}
              />
            </div>
          )}
          {quota.isLow && (
            <div className="ss-alert-box is-warn">
              <span className="ss-alert-title">
                <AlertTriangle size={14} /> Storage getting full
              </span>
              <p>Create a workspace backup or remove unused local audio files to free space on this device.</p>
            </div>
          )}
        </div>
      )}

      <div className="ss-formats-line">
        <strong>Supported playback formats on this browser: </strong>
        {capabilities
          .map(cap => `${cap.extension.toUpperCase()}${cap.playable ? '' : ' (not supported)'}`)
          .join(' · ')}
      </div>
    </section>
  );
}
