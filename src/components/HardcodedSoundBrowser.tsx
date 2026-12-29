import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Heart, Music2, Pause, Play, Scissors, Search, ShieldCheck, Sparkles, Volume2, Waves,
} from 'lucide-react';
import {
  filterHardcodedSounds,
  getHardcodedSoundSummary,
  groupHardcodedSoundsByShelf,
  type HardcodedSoundEntry,
  type HardcodedSoundShelf,
} from '../lib/sound/hardcodedSoundLibrary';
import { resolvePreviewUrlForHardcodedSound } from './SoundEffectsPickerModal';

type Props = {
  favouriteIds: string[];
  onToggleFavourite: (id: string) => void;
  onUseMusicInWrapped: (trackId: string) => void;
  onOpenGenerator: () => void;
  notify: (message: string) => void;
};

function shelfIcon(shelf: HardcodedSoundShelf) {
  switch (shelf) {
    case 'music': return <Music2 size={15} />;
    case 'studio-sfx': return <Volume2 size={15} />;
    case 'procedural-sfx': return <Scissors size={15} />;
    case 'ambient-loop': return <Waves size={15} />;
  }
}

export default function HardcodedSoundBrowser({
  favouriteIds,
  onToggleFavourite,
  onUseMusicInWrapped,
  onOpenGenerator,
  notify,
}: Props) {
  const [shelf, setShelf] = useState<HardcodedSoundShelf | 'all'>('all');
  const [query, setQuery] = useState('');
  const [playingId, setPlayingId] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const tempUrlRef = useRef<string | null>(null);

  const summary = useMemo(() => getHardcodedSoundSummary(), []);
  const filtered = useMemo(
    () => filterHardcodedSounds({ shelf, query }),
    [shelf, query]
  );
  const groupedShelves = useMemo(() => groupHardcodedSoundsByShelf(filtered), [filtered]);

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

  useEffect(() => () => stopPreview(), []);

  const handlePreview = (entry: HardcodedSoundEntry) => {
    if (playingId === entry.id) {
      stopPreview();
      return;
    }
    stopPreview();
    try {
      const resolved = resolvePreviewUrlForHardcodedSound(entry);
      if (!resolved) {
        notify('Preview is unavailable for this sound.');
        return;
      }
      if (resolved.revokeAfter) tempUrlRef.current = resolved.url;
      const audio = audioRef.current || new Audio();
      audioRef.current = audio;
      audio.src = resolved.url;
      audio.volume = 0.78;
      audio.onended = () => setPlayingId('');
      audio.onerror = () => {
        notify('Could not play this built-in audio preview.');
        stopPreview();
      };
      setPlayingId(entry.id);
      void audio.play().catch(() => {
        notify('Click play again to enable browser audio playback.');
        stopPreview();
      });
    } catch {
      notify('Could not synthesize preview audio.');
      stopPreview();
    }
  };

  return (
    <div className="hardcoded-library-root">
      <div className="hardcoded-summary-strip">
        <div className="hardcoded-summary-card card-fade-mount">
          <strong>{summary.total}</strong>
          <span>Total built-in sounds</span>
        </div>
        <div className="hardcoded-summary-card card-fade-mount">
          <strong>{summary.music}</strong>
          <span>Music tracks</span>
        </div>
        <div className="hardcoded-summary-card card-fade-mount">
          <strong>{summary.studioSfx}</strong>
          <span>Studio SFX</span>
        </div>
        <div className="hardcoded-summary-card card-fade-mount">
          <strong>{summary.proceduralSfx}</strong>
          <span>Procedural SFX</span>
        </div>
        <div className="hardcoded-summary-card card-fade-mount">
          <strong>{summary.ambientLoops}</strong>
          <span>Ambient loops</span>
        </div>
      </div>

      <div className="sound-filter-toolbar">
        <div className="sound-search-inline">
          <Search size={15} />
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search all 60 built-in music tracks, SFX, procedural profiles & ambients…"
            aria-label="Search all built-in sounds"
          />
        </div>
        <button type="button" className="btn btn-outline" onClick={onOpenGenerator}>
          <Scissors size={14} /> Customize in Audio Studio
        </button>
      </div>

      <div className="sound-mood-strip" role="tablist" aria-label="Built-in sound shelves">
        {([
          ['all', `All Built-In (${summary.total})`],
          ['music', `Music Tracks (${summary.music})`],
          ['studio-sfx', `Studio SFX (${summary.studioSfx})`],
          ['procedural-sfx', `Procedural SFX (${summary.proceduralSfx})`],
          ['ambient-loop', `Ambient Loops (${summary.ambientLoops})`],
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

      {groupedShelves.length > 0 ? (
        <div className="hardcoded-shelves-stack">
          {groupedShelves.map(group => (
            <section key={group.shelf} className="hardcoded-shelf-section card-fade-mount">
              <header className="hardcoded-shelf-head">
                <div className="hardcoded-shelf-title">
                  <span className="hardcoded-shelf-icon">{shelfIcon(group.shelf)}</span>
                  <div>
                    <h3>{group.label} <span>({group.items.length})</span></h3>
                    <p>{group.description}</p>
                  </div>
                </div>
              </header>

              {group.categories.map(cat => (
                <div key={cat.label} className="hardcoded-category-block">
                  <div className="hardcoded-category-head">
                    <strong>{cat.label}</strong>
                    <span>{cat.items.length} {cat.items.length === 1 ? 'sound' : 'sounds'}</span>
                  </div>
                  <div className="hardcoded-sound-grid">
                    {cat.items.map(entry => {
                      const isPlaying = playingId === entry.id;
                      const isFav = favouriteIds.includes(entry.id);
                      return (
                        <article
                          key={entry.id}
                          className={`hardcoded-sound-card card-fade-mount ${isPlaying ? 'is-playing' : ''}`}
                        >
                          <div className="hardcoded-sound-top">
                            <button
                              type="button"
                              className="sound-play-circle"
                              onClick={() => handlePreview(entry)}
                              aria-label={isPlaying ? `Stop ${entry.title}` : `Preview ${entry.title}`}
                            >
                              {isPlaying ? <Pause size={14} /> : <Play size={14} />}
                            </button>
                            <div className="hardcoded-sound-copy">
                              <strong>{entry.title}</strong>
                              <small>{entry.sourceLabel} · {entry.durationSec.toFixed(1)}s</small>
                            </div>
                            <button
                              type="button"
                              className={`sound-icon-btn ${isFav ? 'active' : ''}`}
                              onClick={() => onToggleFavourite(entry.id)}
                              aria-label={isFav ? `Remove ${entry.title} from favourites` : `Favourite ${entry.title}`}
                            >
                              <Heart size={14} fill={isFav ? 'currentColor' : 'none'} />
                            </button>
                          </div>
                          <p className="hardcoded-sound-desc">{entry.description}</p>
                          <div className="hardcoded-sound-foot">
                            <span className="hardcoded-rights-tag">
                              <ShieldCheck size={12} /> Cleared
                            </span>
                            {entry.shelf === 'music' ? (
                              <button
                                type="button"
                                className="btn btn-dark hardcoded-action-btn"
                                onClick={() => onUseMusicInWrapped(entry.id)}
                              >
                                <Sparkles size={12} /> Use in Wrapped
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-outline hardcoded-action-btn"
                                onClick={onOpenGenerator}
                              >
                                Customize
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              ))}
            </section>
          ))}
        </div>
      ) : (
        <p className="wrapped-muted-empty">No built-in sounds match “{query}”.</p>
      )}
    </div>
  );
}
