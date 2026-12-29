import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, Globe, Pause, Play, Search, ShieldCheck, AlertTriangle, X } from 'lucide-react';
import type { AudioSearchResult } from '../audio/contracts/audio.types';
import { formatDurationTime } from '../lib/sound/audioMetadataService';
import { isSafePublicAudioUrl } from '../lib/sharing';

type Props = {
  open: boolean;
  experienceTitle: string;
  selectedOnlineUrl?: string;
  onSelect: (item: AudioSearchResult) => void;
  onClose: () => void;
};

const QUICK_SUGGESTIONS = ['warm piano', 'acoustic guitar', 'ambient rain', 'celebration', 'strings'];

export default function ExperienceOnlineAudioModal({
  open,
  experienceTitle,
  selectedOnlineUrl,
  onSelect,
  onClose,
}: Props) {
  const [query, setQuery] = useState('warm piano');
  const [providerFilter, setProviderFilter] = useState<'all' | 'openverse' | 'wikimedia'>('all');
  const [results, setResults] = useState<AudioSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [playingId, setPlayingId] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stopPreview = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    setPlayingId('');
  }, []);

  const runSearch = useCallback(async (searchTerm: string, prov: 'all' | 'openverse' | 'wikimedia') => {
    const clean = searchTerm.trim();
    if (!clean) return;
    stopPreview();
    setLoading(true);
    setError('');
    try {
      const providersParam = prov === 'all' ? 'openverse,wikimedia' : prov;
      const res = await fetch(
        `/api/audio/search?q=${encodeURIComponent(clean)}&providers=${encodeURIComponent(providersParam)}&pageSize=12`
      );
      const data = (await res.json()) as {
        results?: AudioSearchResult[];
        error?: string;
        providers?: Array<{ providerId: string; status: string; error?: string }>;
      };
      if (!res.ok) {
        setError(data.error || `Search returned HTTP ${res.status}.`);
        setResults([]);
        return;
      }
      const playable = (data.results || []).filter(item =>
        isSafePublicAudioUrl(item.streamUrl || item.previewUrl)
      );
      setResults(playable);
      if (playable.length === 0) {
        const providerErr = (data.providers || []).find(p => p.error)?.error;
        setError(providerErr || 'No playable open-licence tracks matched that query. Try another search term.');
      }
    } catch {
      setError('Could not reach online audio discovery. Check your connection or pick a built-in TechSpace track.');
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, [stopPreview]);

  useEffect(() => {
    if (!open) {
      stopPreview();
      return;
    }
    void runSearch(query, providerFilter);
    return () => stopPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const togglePreview = (item: AudioSearchResult) => {
    const key = `${item.providerId}:${item.id}`;
    if (playingId === key) {
      stopPreview();
      return;
    }
    const url = item.streamUrl || item.previewUrl;
    if (!url) return;
    stopPreview();
    const audio = audioRef.current || new Audio();
    audioRef.current = audio;
    audio.src = url;
    audio.volume = 0.6;
    audio.onended = () => setPlayingId('');
    audio.onerror = () => {
      setPlayingId('');
      setError(`Could not stream “${item.title}” in this browser. Try another track.`);
    };
    setPlayingId(key);
    void audio.play().catch(() => setPlayingId(''));
  };

  if (!open) return null;

  const modal = (
    <div
      className="ss-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Discover online background audio for ${experienceTitle}`}
      onClick={onClose}
    >
      <div className="ss-modal-dialog exp-online-modal" onClick={e => e.stopPropagation()}>
        <div className="ss-modal-head">
          <div>
            <span className="eyebrow-small">DIRECT ONLINE DISCOVERY · OPENVERSE &amp; WIKIMEDIA COMMONS</span>
            <h3>Choose online background music</h3>
            <p className="ss-modal-creator">
              Attaching directly to “{experienceTitle}” — no need to import to My Audio first.
            </p>
          </div>
          <button type="button" className="sound-icon-btn" onClick={onClose} aria-label="Close online audio picker">
            <X size={18} />
          </button>
        </div>

        <form
          className="exp-online-search-form"
          onSubmit={e => {
            e.preventDefault();
            void runSearch(query, providerFilter);
          }}
        >
          <div className="exp-online-search-input-wrap">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search Openverse & Wikimedia Commons (e.g. piano, rain, guitar)…"
              aria-label="Search online background audio"
            />
          </div>
          <button type="submit" className="btn btn-dark" disabled={loading}>
            {loading ? 'Searching…' : 'Search'}
          </button>
        </form>

        <div className="exp-online-filter-row">
          <div className="exp-online-provider-tabs" role="tablist" aria-label="Audio source filter">
            {([
              ['all', 'All sources'],
              ['openverse', 'Openverse'],
              ['wikimedia', 'Wikimedia Commons'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={providerFilter === id}
                className={providerFilter === id ? 'active' : ''}
                onClick={() => {
                  setProviderFilter(id);
                  void runSearch(query, id);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="exp-online-quick-terms">
            {QUICK_SUGGESTIONS.map(term => (
              <button
                key={term}
                type="button"
                onClick={() => {
                  setQuery(term);
                  void runSearch(term, providerFilter);
                }}
              >
                {term}
              </button>
            ))}
          </div>
        </div>

        <p className="exp-online-disclosure">
          <Globe size={13} aria-hidden="true" /> Audio discovery powered in part by Openverse. A Year of Us is not endorsed or certified by Openverse.
        </p>

        {error && (
          <div className="ss-alert-box is-warn" role="status">
            <span className="ss-alert-title"><AlertTriangle size={14} /> {error}</span>
          </div>
        )}

        <div className="exp-online-results">
          {loading ? (
            <p className="exp-online-empty">Searching Openverse and Wikimedia Commons…</p>
          ) : results.length === 0 ? (
            <p className="exp-online-empty">Search for an instrument, mood, or soundscape above to pick a track for this card.</p>
          ) : (
            results.map(item => {
              const key = `${item.providerId}:${item.id}`;
              const isPlaying = playingId === key;
              const isCurrent = Boolean(selectedOnlineUrl && (item.streamUrl === selectedOnlineUrl || item.previewUrl === selectedOnlineUrl));
              return (
                <article key={key} className={`exp-online-row ${isCurrent ? 'is-selected' : ''}`}>
                  <button
                    type="button"
                    className={`experience-bg-audio-play ${isPlaying ? 'is-playing' : ''}`}
                    onClick={() => togglePreview(item)}
                    aria-label={isPlaying ? `Pause ${item.title}` : `Preview ${item.title}`}
                  >
                    {isPlaying ? <Pause size={13} /> : <Play size={13} />}
                  </button>
                  <div className="exp-online-row-meta">
                    <strong>{item.title}</strong>
                    <span className="exp-online-row-sub">
                      {item.creator} · {item.providerLabel} · {item.licence.name}
                      {item.durationSeconds ? ` · ${formatDurationTime(item.durationSeconds)}` : ''}
                      {item.format ? ` · ${item.format.toUpperCase()}` : ''}
                    </span>
                    <span className="exp-online-row-rights">
                      {item.rightsStatus === 'verified' ? (
                        <><ShieldCheck size={12} /> Verified open licence</>
                      ) : (
                        <><AlertTriangle size={12} /> Check licence terms before public sharing</>
                      )}
                      {item.sourceUrl && (
                        <>
                          {' · '}
                          <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" className="ss-inline-link">
                            Source <ExternalLink size={11} />
                          </a>
                        </>
                      )}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={isCurrent ? 'btn btn-gold' : 'btn btn-outline'}
                    onClick={() => {
                      stopPreview();
                      onSelect(item);
                      onClose();
                    }}
                  >
                    {isCurrent ? 'Selected' : 'Use on this card'}
                  </button>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modal;
  return createPortal(modal, document.body);
}
