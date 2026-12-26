import { useEffect, useState } from 'react';
import {
  Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward,
  Sparkles, Square, Volume2, VolumeX, X
} from 'lucide-react';
import { audioPlaybackService, type AudioPlayerSnapshot } from '../lib/sound/audioPlaybackService';
import { formatDurationTime } from '../lib/sound/audioMetadataService';

type Props = {
  onApplyToWrapped?: (itemId: string) => void;
};

export default function SoundPlayerBar({ onApplyToWrapped }: Props) {
  const [snap, setSnap] = useState<AudioPlayerSnapshot>(() => audioPlaybackService.getSnapshot());

  useEffect(() => audioPlaybackService.subscribe(setSnap), []);

  if (!snap.currentItem) return null;

  const isPlaying = snap.status === 'playing';
  const duration = Math.max(0.1, snap.duration || snap.currentItem.durationSec || 1);
  const progressPct = Math.min(100, Math.max(0, (snap.currentTime / duration) * 100));

  return (
    <aside className="sound-player-dock" aria-label="Sound Studio audio player">
      <div className="sound-player-track">
        <div className="sound-player-title-row">
          <strong>{snap.currentItem.title}</strong>
          <span className="sound-player-sub">
            {snap.currentItem.artist}
            {snap.currentItem.subtitle ? ` · ${snap.currentItem.subtitle}` : ''}
          </span>
        </div>
        {snap.errorMessage && <small className="sound-player-error">{snap.errorMessage}</small>}
      </div>

      <div className="sound-player-center">
        <div className="sound-player-controls">
          <button
            type="button"
            className={`sound-icon-btn ${snap.shuffle ? 'active' : ''}`}
            onClick={() => audioPlaybackService.toggleShuffle()}
            aria-label="Toggle shuffle"
            title="Shuffle"
          >
            <Shuffle size={14} />
          </button>
          <button
            type="button"
            className="sound-icon-btn"
            onClick={() => audioPlaybackService.previous()}
            disabled={snap.queue.length <= 1}
            aria-label="Previous track"
            title="Previous"
          >
            <SkipBack size={15} />
          </button>
          <button
            type="button"
            className="sound-play-primary"
            onClick={() => void audioPlaybackService.togglePlayPause()}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <button
            type="button"
            className="sound-icon-btn"
            onClick={() => audioPlaybackService.next()}
            disabled={snap.queue.length <= 1}
            aria-label="Next track"
            title="Next"
          >
            <SkipForward size={15} />
          </button>
          <button
            type="button"
            className={`sound-icon-btn ${snap.repeat !== 'off' ? 'active' : ''}`}
            onClick={() => audioPlaybackService.cycleRepeat()}
            aria-label={`Repeat mode: ${snap.repeat}`}
            title={`Repeat: ${snap.repeat}`}
          >
            {snap.repeat === 'one' ? <Repeat1 size={14} /> : <Repeat size={14} />}
          </button>
          <button
            type="button"
            className="sound-icon-btn"
            onClick={() => audioPlaybackService.stop()}
            aria-label="Stop playback"
            title="Stop"
          >
            <Square size={13} />
          </button>
        </div>

        <div className="sound-player-scrubber">
          <span className="sound-time-num">{formatDurationTime(snap.currentTime)}</span>
          <input
            type="range"
            min={0}
            max={duration}
            step={0.1}
            value={Math.min(duration, snap.currentTime)}
            onChange={e => audioPlaybackService.seek(Number(e.target.value))}
            aria-label="Seek playback position"
            style={{ '--seek-pct': `${progressPct}%` } as React.CSSProperties}
          />
          <span className="sound-time-num">{formatDurationTime(duration)}</span>
        </div>
      </div>

      <div className="sound-player-right">
        <div className="sound-volume-group">
          <button
            type="button"
            className="sound-icon-btn"
            onClick={() => audioPlaybackService.toggleMute()}
            aria-label={snap.muted ? 'Unmute' : 'Mute'}
          >
            {snap.muted || snap.volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={snap.muted ? 0 : snap.volume}
            onChange={e => audioPlaybackService.setVolume(Number(e.target.value))}
            aria-label="Audio volume"
          />
        </div>

        {snap.currentItem.canUseInWrapped && onApplyToWrapped && (
          <button
            type="button"
            className="btn btn-dark sound-dock-apply"
            onClick={() => onApplyToWrapped(snap.currentItem!.id)}
          >
            <Sparkles size={13} /> Use in Wrapped
          </button>
        )}

        <button
          type="button"
          className="sound-icon-btn"
          onClick={() => audioPlaybackService.stop()}
          aria-label="Dismiss player"
          title="Close player"
        >
          <X size={15} />
        </button>
      </div>
    </aside>
  );
}
