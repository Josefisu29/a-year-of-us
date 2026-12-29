import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Pause, Play, Search, Sparkles, Volume2, X } from 'lucide-react';
import {
  EXPERIENCE_SOUND_EFFECTS,
  filterHardcodedSounds,
  groupHardcodedSoundsByShelf,
  recommendExperienceSfx,
  type HardcodedSoundEntry,
  type HardcodedSoundShelf,
} from '../lib/sound/hardcodedSoundLibrary';
import { getSynthesizedAudioUrl, hasSynthPreset } from '../lib/sound/audioSynthEngine';
import {
  AMBIENT_SOUNDSCAPE_TEMPLATES,
  PROCEDURAL_SFX_TEMPLATES,
  buildAmbientSoundscapeBlob,
  buildProceduralSfxBlob,
} from '../lib/sound/proceduralSfxGenerator';

type Props = {
  open: boolean;
  experienceTitle: string;
  experienceType?: string;
  selectedSoundEffectId?: string;
  selectedVolume?: number;
  onSelect: (entry: HardcodedSoundEntry | null, volume: number) => void;
  onClose: () => void;
};

export function resolvePreviewUrlForHardcodedSound(entry: HardcodedSoundEntry): {
  url: string;
  revokeAfter: boolean;
} | null {
  if (entry.previewKind === 'synth-preset' && hasSynthPreset(entry.previewRef)) {
    return { url: getSynthesizedAudioUrl(entry.previewRef), revokeAfter: false };
  }
  if (entry.previewKind === 'procedural-sfx' && entry.proceduralKind) {
    const tpl = PROCEDURAL_SFX_TEMPLATES.find(t => t.id === entry.proceduralKind);
    const { blob } = buildProceduralSfxBlob({
      kind: entry.proceduralKind,
      durationSec: Math.min(4, tpl?.defaultDurationSec || 2),
      intensity: tpl?.defaultIntensity ?? 0.6,
      volume: tpl?.defaultVolume ?? 0.8,
      fadeInSec: tpl?.defaultFadeInSec,
      fadeOutSec: tpl?.defaultFadeOutSec,
    });
    return { url: URL.createObjectURL(blob), revokeAfter: true };
  }
  if (entry.previewKind === 'ambient-loop' && entry.ambientKind) {
    const tpl = AMBIENT_SOUNDSCAPE_TEMPLATES.find(t => t.id === entry.ambientKind);
    // Keep picker previews crisp & instant (30s minimum loop).
    const { blob } = buildAmbientSoundscapeBlob({
      kind: entry.ambientKind,
      durationSec: 30,
      intensity: tpl?.defaultIntensity ?? 0.5,
      volume: 0.72,
      crossfadeSec: 2.5,
    });
    return { url: URL.createObjectURL(blob), revokeAfter: true };
  }
  return null;
}

export default function SoundEffectsPickerModal({
  open,
  experienceTitle,
  experienceType,
  selectedSoundEffectId,
  selectedVolume = 0.72,
  onSelect,
  onClose,
}: Props) {
  const [shelf, setShelf] = useState<HardcodedSoundShelf | 'all'>('all');
  const [query, setQuery] = useState('');
  const [volume, setVolume] = useState(selectedVolume);
  const [playingId, setPlayingId] = useState<string>('');
  const [playbackError, setPlaybackError] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const tempUrlRef = useRef<string | null>(null);

  useEffect(() => {
    setVolume(selectedVolume);
  }, [selectedVolume, open]);

  const stopPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    if (tempUrlRef.current) {
      try { URL.revokeObjectURL(tempUrlRef.current); } catch { /* ignore */ }
      tempUrlRef.current = null;
    }
    setPlayingId('');
  };

  useEffect(() => {
    if (!open) stopPreview();
    return () => stopPreview();
  }, [open]);

  const recommended = useMemo(() => recommendExperienceSfx(experienceType), [experienceType]);
  const filtered = useMemo(
    () =>
      filterHardcodedSounds({
        shelf,
        query,
        experienceOnly: true,
      }),
    [shelf, query]
  );
  const grouped = useMemo(() => groupHardcodedSoundsByShelf(filtered), [filtered]);

  if (!open) return null;

  const togglePreview = (entry: HardcodedSoundEntry) => {
    setPlaybackError('');
    if (playingId === entry.id) {
      stopPreview();
      return;
    }
    stopPreview();
    try {
      const resolved = resolvePreviewUrlForHardcodedSound(entry);
      if (!resolved) {
        setPlaybackError('Preview audio is unavailable for this sound.');
        return;
      }
      if (resolved.revokeAfter) tempUrlRef.current = resolved.url;
      const audio = audioRef.current || new Audio();
      audioRef.current = audio;
      audio.src = resolved.url;
      audio.volume = Math.max(0, Math.min(1, volume));
      audio.onended = () => setPlayingId('');
      audio.onerror = () => {
        setPlaybackError('Could not play this audio preview in your browser.');
        stopPreview();
      };
      setPlayingId(entry.id);
      void audio.play().catch(() => {
        setPlaybackError('Click play again to allow browser audio playback.');
        stopPreview();
      });
    } catch {
      setPlaybackError('Could not generate audio preview for this sound.');
      stopPreview();
    }
  };

  return (
    <div
      className="modal-backdrop sfx-picker-backdrop"
      onMouseDown={e => {
        if (e.target === e.currentTarget) {
          stopPreview();
          onClose();
        }
      }}
    >
      <section
        className="modal-card sfx-picker-modal card-fade-mount"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sfx-picker-title"
      >
        <div className="modal-top">
          <div>
            <span className="eyebrow-small">AUDIO SOUND EFFECTS · {EXPERIENCE_SOUND_EFFECTS.length} BUILT-IN SOUNDS</span>
            <h2 id="sfx-picker-title">Include sound effects</h2>
            <p className="sfx-picker-sub">
              Choose an original sound effect or ambient cue for <strong>{experienceTitle || 'this experience'}</strong>.
            </p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={() => { stopPreview(); onClose(); }}
            aria-label="Close sound effects picker"
          >
            <X size={19} />
          </button>
        </div>

        <div className="sfx-picker-controls">
          <div className="sound-search-inline">
            <Search size={14} />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search chimes, transitions, celebration, ambient…"
              aria-label="Search sound effects"
            />
          </div>
          <div className="sfx-picker-volume">
            <Volume2 size={14} />
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={volume}
              aria-label="Sound effect volume"
              onChange={e => {
                const nextVol = Number(e.target.value);
                setVolume(nextVol);
                if (audioRef.current) audioRef.current.volume = nextVol;
              }}
            />
            <span>{Math.round(volume * 100)}%</span>
          </div>
        </div>

        <div className="sfx-picker-shelves" role="tablist" aria-label="Filter sound effect library">
          {([
            ['all', `All (${EXPERIENCE_SOUND_EFFECTS.length})`],
            ['studio-sfx', 'Studio SFX (16)'],
            ['procedural-sfx', 'Procedural SFX (24)'],
            ['ambient-loop', 'Ambient Loops (6)'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={shelf === id}
              className={`sound-filter-btn ${shelf === id ? 'active' : ''}`}
              onClick={() => setShelf(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {playbackError && <p className="story-player-notice">{playbackError}</p>}

        {!query.trim() && shelf === 'all' && recommended.length > 0 && (
          <div className="sfx-picker-rec">
            <span className="eyebrow-small"><Sparkles size={12} /> RECOMMENDED FOR THIS EXPERIENCE</span>
            <div className="sfx-picker-rec-grid">
              {recommended.map(entry => {
                const isSelected = selectedSoundEffectId === entry.id;
                const isPlaying = playingId === entry.id;
                return (
                  <div key={entry.id} className={`sfx-picker-card ${isSelected ? 'is-selected' : ''}`}>
                    <button
                      type="button"
                      className="sound-play-circle"
                      onClick={() => togglePreview(entry)}
                      aria-label={isPlaying ? `Stop ${entry.title}` : `Preview ${entry.title}`}
                    >
                      {isPlaying ? <Pause size={14} /> : <Play size={14} />}
                    </button>
                    <div className="sfx-picker-card-copy">
                      <strong>{entry.title}</strong>
                      <small>{entry.group} · {entry.durationSec.toFixed(1)}s</small>
                    </div>
                    <button
                      type="button"
                      className={isSelected ? 'btn btn-dark sfx-pick-btn' : 'btn btn-outline sfx-pick-btn'}
                      onClick={() => {
                        onSelect(entry, volume);
                        stopPreview();
                        onClose();
                      }}
                    >
                      {isSelected ? <><Check size={13} /> Included</> : 'Include'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="sfx-picker-list">
          {grouped.length > 0 ? grouped.map(shelfGroup => (
            <section key={shelfGroup.shelf} className="sfx-picker-shelf">
              <h3>{shelfGroup.label} <span>({shelfGroup.items.length})</span></h3>
              {shelfGroup.categories.map(cat => (
                <div key={cat.label} className="sfx-picker-cat">
                  <span className="sfx-picker-cat-label">{cat.label}</span>
                  <div className="sfx-picker-grid">
                    {cat.items.map(entry => {
                      const isSelected = selectedSoundEffectId === entry.id;
                      const isPlaying = playingId === entry.id;
                      return (
                        <div key={entry.id} className={`sfx-picker-card ${isSelected ? 'is-selected' : ''}`}>
                          <button
                            type="button"
                            className="sound-play-circle"
                            onClick={() => togglePreview(entry)}
                            aria-label={isPlaying ? `Stop ${entry.title}` : `Preview ${entry.title}`}
                          >
                            {isPlaying ? <Pause size={14} /> : <Play size={14} />}
                          </button>
                          <div className="sfx-picker-card-copy">
                            <strong>{entry.title}</strong>
                            <small>{entry.description}</small>
                          </div>
                          <button
                            type="button"
                            className={isSelected ? 'btn btn-dark sfx-pick-btn' : 'btn btn-outline sfx-pick-btn'}
                            onClick={() => {
                              onSelect(entry, volume);
                              stopPreview();
                              onClose();
                            }}
                          >
                            {isSelected ? <><Check size={13} /> Included</> : 'Include'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </section>
          )) : (
            <p className="wrapped-muted-empty">No built-in sound effects match “{query}”.</p>
          )}
        </div>

        <div className="sfx-picker-footer">
          {selectedSoundEffectId ? (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                onSelect(null, volume);
                stopPreview();
                onClose();
              }}
            >
              Remove sound effect
            </button>
          ) : (
            <span className="muted tiny-text">All sounds are original and cleared for in-app playback and export.</span>
          )}
          <button type="button" className="btn btn-dark" onClick={() => { stopPreview(); onClose(); }}>
            Done
          </button>
        </div>
      </section>
    </div>
  );
}
