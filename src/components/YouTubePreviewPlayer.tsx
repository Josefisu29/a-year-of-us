import { useEffect, useState } from 'react';
import { AlertCircle, ExternalLink, Info, PlayCircle, Youtube } from 'lucide-react';
import type { MusicTrack } from '../types/soundStudio';
import { audioPlaybackService } from '../lib/sound/audioPlaybackService';
import {
  buildOfficialYouTubeEmbedUrl,
  buildYouTubeExternalLinks,
  extractYouTubeVideoId,
  fetchYouTubeVideoDetails,
} from '../lib/sound/musicDiscoveryService';

type Props = {
  activeTrack: MusicTrack | null;
  recentVideoIds: string[];
  onSelectVideoId: (videoId: string, track?: MusicTrack | null) => void;
  onClear?: () => void;
  notify?: (message: string) => void;
};

export default function YouTubePreviewPlayer({
  activeTrack,
  recentVideoIds,
  onSelectVideoId,
  onClear,
  notify,
}: Props) {
  const [urlInput, setUrlInput] = useState('');
  const [manualVideoId, setManualVideoId] = useState<string>(activeTrack?.youtubeVideoId || '');
  const [resolvedTrack, setResolvedTrack] = useState<MusicTrack | null>(activeTrack);
  const [lookupError, setLookupError] = useState('');
  const [metaNote, setMetaNote] = useState('');
  const [loadingMeta, setLoadingMeta] = useState(false);

  const effectiveVideoId = activeTrack?.youtubeVideoId || manualVideoId;
  const displayTrack = activeTrack || resolvedTrack;

  useEffect(() => {
    if (activeTrack?.youtubeVideoId) {
      setManualVideoId(activeTrack.youtubeVideoId);
      setResolvedTrack(activeTrack);
      setLookupError('');
      setMetaNote('');
      // Stop local playback so YouTube preview never clashes with Sound Studio audio
      audioPlaybackService.pause();
    }
  }, [activeTrack]);

  const handleLoadManual = async () => {
    setLookupError('');
    setMetaNote('');
    const extracted = extractYouTubeVideoId(urlInput);
    if (!extracted) {
      setLookupError('Enter a valid 11-character YouTube video ID or a youtube.com / youtu.be / music.youtube.com link.');
      return;
    }
    audioPlaybackService.pause();
    setManualVideoId(extracted);
    setLoadingMeta(true);
    try {
      const res = await fetchYouTubeVideoDetails(extracted);
      if (res.track) {
        setResolvedTrack(res.track);
        onSelectVideoId(extracted, res.track);
      } else {
        setResolvedTrack(null);
        onSelectVideoId(extracted, null);
        if (res.availabilityState === 'not_configured') {
          setMetaNote('Playing via official visible YouTube embed. Extended title and channel metadata is optional and unavailable while YOUTUBE_DATA_API_KEY is not configured on the server.');
        } else if (res.unavailableReason) {
          if (res.unavailableReason.includes('YOUTUBE_DATA_API_KEY')) {
            setMetaNote('Playing via official visible YouTube embed. Extended title and channel metadata requires YOUTUBE_DATA_API_KEY on the server.');
          } else {
            setMetaNote(res.unavailableReason);
          }
        }
      }
      notify?.('Loaded visible official YouTube preview player.');
    } catch {
      setResolvedTrack(null);
      onSelectVideoId(extracted, null);
    } finally {
      setLoadingMeta(false);
    }
  };

  const links = buildYouTubeExternalLinks(
    effectiveVideoId || undefined,
    displayTrack ? `${displayTrack.title} ${displayTrack.artist}` : undefined
  );

  return (
    <div className="yt-preview-shell">
      <div className="yt-preview-header">
        <div>
          <span className="eyebrow-small">OFFICIAL VISIBLE YOUTUBE PLAYER</span>
          <h2>YouTube Music &amp; Video Preview</h2>
          <p>
            Preview embeddable YouTube music videos using the official visible IFrame player with standard controls and attribution.
            Local Sound Studio playback pauses automatically when a YouTube preview opens.
          </p>
        </div>
        {effectiveVideoId && onClear && (
          <button type="button" className="btn btn-outline" onClick={() => { setManualVideoId(''); setResolvedTrack(null); setMetaNote(''); onClear(); }}>
            Close preview
          </button>
        )}
      </div>

      <div className="yt-url-bar">
        <input
          type="text"
          value={urlInput}
          onChange={e => setUrlInput(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void handleLoadManual(); } }}
          placeholder="Paste a YouTube or YouTube Music link (or 11-character video ID) to preview visibly…"
          aria-label="YouTube link or video ID"
        />
        <button type="button" className="btn btn-dark" onClick={() => void handleLoadManual()} disabled={loadingMeta}>
          <PlayCircle size={15} /> {loadingMeta ? 'Checking…' : 'Load preview'}
        </button>
      </div>

      {lookupError && (
        <p className="sound-notice sound-notice-warn" role="status">
          <AlertCircle size={15} /> {lookupError}
        </p>
      )}

      {effectiveVideoId ? (
        <div className="yt-stage-grid">
          <div className="yt-frame-wrap">
            <iframe
              key={effectiveVideoId}
              className="yt-iframe"
              src={buildOfficialYouTubeEmbedUrl(effectiveVideoId)}
              title={displayTrack ? `${displayTrack.title} — YouTube Preview` : `YouTube Video ${effectiveVideoId}`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          </div>

          <aside className="yt-meta-panel">
            <span className="eyebrow-small">DISCOVERY PREVIEW ONLY</span>
            <h3>{displayTrack?.title || `YouTube Video (${effectiveVideoId})`}</h3>
            <p className="sound-meta-line">
              {displayTrack?.artist || 'Official YouTube Embed'}
              {displayTrack?.chartLabel ? ` · ${displayTrack.chartLabel}` : ''}
              {displayTrack?.regionCode ? ` · Region ${displayTrack.regionCode}` : ''}
            </p>
            {metaNote && (
              <p className="sound-meta-line">{metaNote}</p>
            )}

            <div className="yt-rights-box">
              <strong><Info size={14} /> Licensing &amp; Export Boundary</strong>
              <p>
                This preview plays directly through YouTube&apos;s official player. A Year of Us does not extract, record,
                download, or mix YouTube audio into exported videos. To add soundtrack audio to a Wrapped video export,
                choose a track from <strong>Licensed Music</strong>, <strong>Original Sounds</strong>, or your confirmed <strong>My Audio</strong> library.
              </p>
            </div>

            <div className="yt-external-links">
              <a
                className="btn btn-dark"
                href={links.youtubeMusicUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Youtube size={15} /> Open on YouTube Music <ExternalLink size={13} />
              </a>
              <a
                className="btn btn-outline"
                href={links.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open on YouTube <ExternalLink size={13} />
              </a>
            </div>
          </aside>
        </div>
      ) : (
        <div className="yt-empty-stage">
          <Youtube size={28} />
          <h3>No YouTube preview loaded yet</h3>
          <p>
            Select any embeddable video from the <strong>Discover</strong> tab or paste a YouTube / YouTube Music link above
            to watch it inside the visible official player.
          </p>
        </div>
      )}

      {recentVideoIds.length > 0 && (
        <div className="yt-recent-row">
          <span className="eyebrow-small">RECENT PREVIEWED VIDEOS</span>
          <div className="yt-recent-list">
            {recentVideoIds.slice(0, 8).map(vid => (
              <button
                key={vid}
                type="button"
                className={`sound-filter-btn ${effectiveVideoId === vid ? 'active' : ''}`}
                onClick={() => {
                  audioPlaybackService.pause();
                  setManualVideoId(vid);
                  onSelectVideoId(vid, null);
                }}
              >
                {vid}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
