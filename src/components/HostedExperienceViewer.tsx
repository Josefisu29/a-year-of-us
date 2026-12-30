import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type TouchEvent } from 'react';
import {
  AlertTriangle, ArrowLeft, ArrowRight, Check, Clock, Link2, LockKeyhole, Pause, Play, QrCode, ShieldOff
} from 'lucide-react';
import { getWrappedPalette, type WrappedTheme } from '../data/wrappedTemplates';
import {
  fetchHostedExperience, fetchHostedMediaBlobUrl, unlockHostedExperience,
  type HostedViewerResponse
} from '../lib/hostedLinksClient';
import { subscribeHostedRealtime } from '../lib/countdowns/countdownRealtime';
import { buildCanonicalShareUrl, copyTextSafely } from '../lib/shareEngine';
import QrCodeModal from './QrCodeModal';

type Props = {
  shareId: string;
  onExit: () => void;
};

type HostedSlide = {
  kind: string;
  title: string;
  body: string;
  mediaId?: string;
};

const AUTOPLAY_INTERVAL_MS = 5000;
const SWIPE_THRESHOLD_PX = 48;

const hostedTokenKey = (shareId: string) => `ayou_hosted_token_${shareId}`;

function readSessionToken(shareId: string): string {
  try {
    return window.sessionStorage.getItem(hostedTokenKey(shareId)) || '';
  } catch {
    return '';
  }
}

function writeSessionToken(shareId: string, token: string): void {
  try {
    if (token) window.sessionStorage.setItem(hostedTokenKey(shareId), token);
    else window.sessionStorage.removeItem(hostedTokenKey(shareId));
  } catch {
    // Ignore storage restrictions in private iframes
  }
}

export default function HostedExperienceViewer({ shareId, onExit }: Props) {
  const [loading, setLoading] = useState(true);
  const [response, setResponse] = useState<HostedViewerResponse | null>(null);
  // Access token is scoped strictly to the current browser tab (sessionStorage) — never persisted to localStorage
  const [accessToken, setAccessToken] = useState<string>(() => readSessionToken(shareId));
  const [password, setPassword] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [sceneIndex, setSceneIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const accessTokenRef = useRef(accessToken);
  accessTokenRef.current = accessToken;

  const refreshHosted = useCallback(
    async (opts?: { showSpinner?: boolean; tokenOverride?: string }) => {
      if (opts?.showSpinner) setLoading(true);
      const tokenToUse = opts?.tokenOverride !== undefined ? opts.tokenOverride : accessTokenRef.current;
      try {
        const data = await fetchHostedExperience(shareId, tokenToUse || undefined);
        // Clear any stale or revoked tab-scoped token if the server asks for password again
        if (data.requiresPassword && tokenToUse) {
          writeSessionToken(shareId, '');
          accessTokenRef.current = '';
          setAccessToken('');
        }
        if (
          data.requiresPassword ||
          data.status === 'revoked' ||
          data.status === 'deleted' ||
          data.status === 'expired'
        ) {
          setIsPlaying(false);
          setMediaUrls({});
        }
        setResponse(data);
      } catch {
        setResponse({ requiresPassword: false, status: 'deleted', error: 'Could not reach the hosted link service.' });
      } finally {
        setLoading(false);
      }
    },
    [shareId]
  );

  useEffect(() => {
    setAccessToken(readSessionToken(shareId));
    setSceneIndex(0);
    setIsPlaying(false);
  }, [shareId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchHostedExperience(shareId, accessToken || undefined)
      .then(data => {
        if (!active) return;
        if (data.requiresPassword && accessToken) {
          writeSessionToken(shareId, '');
          accessTokenRef.current = '';
          setAccessToken('');
        }
        if (
          data.requiresPassword ||
          data.status === 'revoked' ||
          data.status === 'deleted' ||
          data.status === 'expired'
        ) {
          setIsPlaying(false);
          setMediaUrls({});
        }
        setResponse(data);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setResponse({ requiresPassword: false, status: 'deleted', error: 'Could not reach the hosted link service.' });
        setLoading(false);
      });
    return () => { active = false; };
  }, [shareId, accessToken]);

  // Real-time hosted link status, media upload, republish, revocation & password rotation sync
  useEffect(() => {
    return subscribeHostedRealtime(
      [shareId],
      msg => {
        if (msg.type !== 'hosted:updated' || msg.shareId !== shareId || !msg.hosted) return;
        const { action, status } = msg.hosted;
        if (action === 'password_updated') {
          writeSessionToken(shareId, '');
          accessTokenRef.current = '';
          setAccessToken('');
          setIsPlaying(false);
          setMediaUrls({});
          setUnlockError('');
          void refreshHosted({ showSpinner: false, tokenOverride: '' });
          return;
        }
        if (
          action === 'revoked' ||
          action === 'deleted' ||
          status === 'revoked' ||
          status === 'deleted' ||
          status === 'expired'
        ) {
          setIsPlaying(false);
          setMediaUrls({});
          void refreshHosted({ showSpinner: false });
          return;
        }
        if (action === 'media_uploaded' || action === 'republished' || action === 'published') {
          void refreshHosted({ showSpinner: false });
        }
      },
      () => {
        void refreshHosted({ showSpinner: false });
      }
    );
  }, [shareId, refreshHosted]);

  // Fetch authenticated hosted media blobs when unlocked
  useEffect(() => {
    if (
      !response?.media?.length ||
      response.requiresPassword ||
      response.status === 'revoked' ||
      response.status === 'deleted' ||
      response.status === 'expired'
    ) {
      return;
    }
    let active = true;
    const createdUrls: string[] = [];

    Promise.all(
      response.media.map(async entry => {
        try {
          const url = await fetchHostedMediaBlobUrl(shareId, entry.id, accessToken || undefined);
          createdUrls.push(url);
          return [entry.id, url] as const;
        } catch {
          return null;
        }
      })
    ).then(pairs => {
      if (!active) {
        createdUrls.forEach(u => URL.revokeObjectURL(u));
        return;
      }
      const next: Record<string, string> = {};
      pairs.forEach(pair => {
        if (pair) next[pair[0]] = pair[1];
      });
      setMediaUrls(next);
    });

    return () => {
      active = false;
      createdUrls.forEach(u => URL.revokeObjectURL(u));
    };
  }, [response, shareId, accessToken]);

  const slides: HostedSlide[] = useMemo(() => {
    const payload = response?.payload;
    if (!payload) return [];
    if (Array.isArray(payload.scenes) && payload.scenes.length > 0) {
      return payload.scenes
        .filter(s => !s.hidden)
        .map(s => ({
          kind: String(s.label || s.kind || 'Scene'),
          title: String(s.title || payload.title),
          body: String(s.body || ''),
          mediaId: typeof s.mediaId === 'string' ? s.mediaId : undefined,
        }));
    }
    const story = payload.story || {};
    const list: HostedSlide[] = [
      {
        kind: 'Opening',
        title: payload.title,
        body: String(story.intro || story.openingLine || 'A personal story shared through A Year of Us.'),
      },
    ];
    for (const m of response?.media || []) {
      list.push({
        kind: m.kind === 'video' ? 'Moving memory' : 'Shared memory',
        title: m.caption || m.name,
        body: '',
        mediaId: m.id,
      });
    }
    if (story.highlights) list.push({ kind: 'Highlights', title: 'Moments that stayed', body: String(story.highlights) });
    if (story.message) list.push({ kind: 'Message', title: payload.recipient ? `For ${payload.recipient}` : 'From the heart', body: String(story.message) });
    if (story.gratitude) list.push({ kind: 'Appreciation', title: 'A thank you', body: String(story.gratitude) });
    if (story.wishes) list.push({ kind: 'Next chapter', title: 'Wishes ahead', body: String(story.wishes) });
    list.push({
      kind: 'Closing',
      title: 'Thank you for being part of the story.',
      body: `${String(story.signature || payload.ownerName || 'With gratitude')} · A Year of Us`,
    });
    return list;
  }, [response]);

  const isPlayable = Boolean(
    !loading &&
    response &&
    !response.requiresPassword &&
    response.status !== 'revoked' &&
    response.status !== 'deleted' &&
    response.status !== 'expired' &&
    slides.length > 1
  );

  const goToPrev = useCallback(() => {
    setIsPlaying(false);
    setSceneIndex(i => Math.max(0, i - 1));
  }, []);

  const goToNext = useCallback(() => {
    setIsPlaying(false);
    setSceneIndex(i => Math.min(Math.max(0, slides.length - 1), i + 1));
  }, [slides.length]);

  const togglePlay = useCallback(() => {
    if (slides.length <= 1) return;
    setIsPlaying(prev => {
      if (!prev && sceneIndex >= slides.length - 1) {
        setSceneIndex(0);
      }
      return !prev;
    });
  }, [sceneIndex, slides.length]);

  useEffect(() => {
    if (!isPlaying || !isPlayable) return;
    const timer = window.setInterval(() => {
      setSceneIndex(prev => {
        if (prev >= slides.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, AUTOPLAY_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isPlaying, isPlayable, slides.length]);

  useEffect(() => {
    if (!isPlayable || showQr) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goToPrev();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        goToNext();
      } else if (event.key === ' ' && tag !== 'button' && tag !== 'a') {
        event.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPlayable, showQr, goToPrev, goToNext, togglePlay]);

  const handleTouchStart = (event: TouchEvent<HTMLElement>) => {
    const touch = event.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (event: TouchEvent<HTMLElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || slides.length <= 1) return;
    const touch = event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < SWIPE_THRESHOLD_PX || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    if (dx < 0 && sceneIndex < slides.length - 1) goToNext();
    else if (dx > 0 && sceneIndex > 0) goToPrev();
  };

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!password.trim()) return setUnlockError('Enter the password shared with you.');
    setUnlocking(true);
    setUnlockError('');
    const result = await unlockHostedExperience(shareId, password);
    setUnlocking(false);
    if (!result.ok) {
      setUnlockError(result.error);
      return;
    }
    setPassword('');
    writeSessionToken(shareId, result.accessToken);
    setAccessToken(result.accessToken);
  };

  if (loading) {
    return (
      <main className="hosted-gate-shell">
        <div className="hosted-gate-card">
          <span className="eyebrow-small">A YEAR OF US · HOSTED KEEPSAKE</span>
          <h1>Opening shared experience…</h1>
          <p>Verifying link availability and permissions.</p>
        </div>
      </main>
    );
  }

  if (!response || response.status === 'revoked' || response.status === 'deleted' || response.status === 'expired') {
    const isExpired = response?.status === 'expired';
    return (
      <main className="hosted-gate-shell">
        <div className="hosted-gate-card">
          <div className="hosted-gate-icon">{isExpired ? <Clock size={28} /> : <ShieldOff size={28} />}</div>
          <span className="eyebrow-small">{isExpired ? 'TEMPORARY LINK EXPIRED' : 'ACCESS REVOKED'}</span>
          <h1>{isExpired ? 'This temporary story has expired.' : 'This shared link is no longer active.'}</h1>
          <p>{response?.error || 'The creator has revoked or removed this hosted experience.'}</p>
          <button type="button" className="btn btn-dark" onClick={onExit}>
            Open A Year of Us <ArrowRight size={15} />
          </button>
        </div>
      </main>
    );
  }

  if (response.requiresPassword) {
    return (
      <main className="hosted-gate-shell">
        <div className="hosted-gate-card">
          <div className="hosted-gate-icon"><LockKeyhole size={28} /></div>
          <span className="eyebrow-small">PASSWORD-PROTECTED KEEPSAKE</span>
          <h1>{response.meta?.title || 'Private Shared Story'}</h1>
          {response.meta?.recipient && <p className="hosted-gate-recipient">Prepared for {response.meta.recipient}</p>}
          <p>Enter the password provided by the sender to unlock this experience and its hosted media.</p>
          <form onSubmit={e => void handleUnlock(e)} className="hosted-password-form">
            <label>
              Password
              <input
                type="password"
                autoComplete="off"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Enter password"
              />
            </label>
            {unlockError && <p className="hosted-error-msg"><AlertTriangle size={14} /> {unlockError}</p>}
            <button type="submit" className="btn btn-dark" disabled={unlocking}>
              {unlocking ? 'Verifying…' : 'Unlock experience'}
            </button>
          </form>
          <button type="button" className="text-button" onClick={onExit}>Return to A Year of Us</button>
        </div>
      </main>
    );
  }

  const payload = response.payload;
  const themeKey = (['midnight', 'warm', 'celebration'].includes(String(payload?.theme)) ? payload?.theme : 'midnight') as WrappedTheme;
  const palette = getWrappedPalette(themeKey);
  const current = slides[sceneIndex] || slides[0];
  const mediaEntry = current?.mediaId ? response.media?.find(m => m.id === current.mediaId) : undefined;
  const mediaSrc = current?.mediaId ? mediaUrls[current.mediaId] : undefined;

  const copyLink = async () => {
    const canonical = buildCanonicalShareUrl({ type: 'hosted', resourceId: shareId });
    const res = await copyTextSafely(canonical);
    if (res.ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      setCopied(false);
    }
  };

  return (
    <main
      className="shared-wrapped-shell"
      style={{ background: palette.background, color: palette.foreground, '--shared-accent': palette.accent } as CSSProperties}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <header>
        <span>A YEAR OF US</span>
        <small>
          {response.meta?.storageMode === 'guest-cloud' ? 'GUEST HOSTED KEEPSAKE' : 'HOSTED KEEPSAKE'}
          {response.meta?.passwordProtected ? ' · PASSWORD VERIFIED' : ''}
        </small>
      </header>

      <div className="shared-wrapped-progress" aria-label={`Scene ${sceneIndex + 1} of ${slides.length}`}>
        {slides.map((s, idx) => (
          <span key={`${s.kind}-${idx}`} className={idx < sceneIndex ? 'active' : idx === sceneIndex ? (isPlaying ? 'active current-playing' : 'active') : ''}>
            {idx === sceneIndex && isPlaying && <i key={`bar-${sceneIndex}`} className="hosted-autoplay-bar" />}
          </span>
        ))}
      </div>

      {current && (
        <article
          key={`slide-${sceneIndex}`}
          className={`shared-wrapped-scene hosted-slide-enter ${sceneIndex === 0 ? 'opening' : sceneIndex === slides.length - 1 ? 'closing' : ''}`}
        >
          <span className="shared-wrapped-kicker">{current.kind.toUpperCase()}{payload?.year ? ` · ${payload.year}` : ''}</span>
          {mediaEntry && mediaSrc && (
            <div className="hosted-scene-media">
              {mediaEntry.kind === 'video' ? (
                <video controls playsInline src={mediaSrc} onPlay={() => setIsPlaying(false)} />
              ) : (
                <img src={mediaSrc} alt={mediaEntry.caption || mediaEntry.name} />
              )}
            </div>
          )}
          <h1>{current.title}</h1>
          {sceneIndex === 0 && payload?.recipient && <p className="shared-wrapped-recipient">PREPARED FOR {payload.recipient.toUpperCase()}</p>}
          {current.body && <p>{current.body}</p>}
          {sceneIndex === 0 && payload?.ownerName && <small>SHARED BY {payload.ownerName.toUpperCase()}</small>}
        </article>
      )}

      <nav className="shared-wrapped-controls" aria-label="Hosted experience navigation">
        <button type="button" onClick={goToPrev} disabled={sceneIndex === 0}>
          <ArrowLeft size={15} /> Previous
        </button>
        {slides.length > 1 && (
          <button
            type="button"
            className="hosted-playback-btn"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause slideshow' : 'Play slideshow'}
          >
            {isPlaying ? <Pause size={14} /> : <Play size={14} />}
            {isPlaying ? 'Pause' : sceneIndex >= slides.length - 1 ? 'Replay' : 'Play'}
          </button>
        )}
        <span>{sceneIndex + 1} / {Math.max(1, slides.length)}</span>
        <button type="button" onClick={goToNext} disabled={sceneIndex >= slides.length - 1}>
          Next <ArrowRight size={15} />
        </button>
      </nav>

      <footer>
        <strong>Thank you for being part of the story.</strong>
        <div className="hosted-footer-btns">
          <button type="button" onClick={() => void copyLink()}>
            {copied ? <Check size={14} /> : <Link2 size={14} />} {copied ? 'Link copied' : 'Copy link'}
          </button>
          <button type="button" onClick={() => setShowQr(true)}>
            <QrCode size={14} /> QR Code
          </button>
          <button type="button" onClick={onExit}>Create your own <ArrowRight size={13} /></button>
        </div>
      </footer>

      {response.meta?.expiresAt && (
        <p className="shared-wrapped-disclaimer">
          This hosted keepsake is scheduled to expire on {new Date(response.meta.expiresAt).toLocaleDateString()}. Its creator can revoke access at any time.
        </p>
      )}

      <QrCodeModal
        open={showQr}
        title={payload?.title || 'Shared Keepsake'}
        recipient={payload?.recipient}
        url={window.location.href}
        onClose={() => setShowQr(false)}
      />
    </main>
  );
}
