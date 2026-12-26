import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import {
  AlertTriangle, ArrowLeft, ArrowRight, Check, Clock, Link2, LockKeyhole, QrCode, ShieldOff
} from 'lucide-react';
import { getWrappedPalette, type WrappedTheme } from '../data/wrappedTemplates';
import {
  fetchHostedExperience, fetchHostedMediaBlobUrl, unlockHostedExperience,
  type HostedViewerResponse
} from '../lib/hostedLinksClient';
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

export default function HostedExperienceViewer({ shareId, onExit }: Props) {
  const [loading, setLoading] = useState(true);
  const [response, setResponse] = useState<HostedViewerResponse | null>(null);
  // Access token is kept strictly in React memory — never persisted to localStorage
  const [accessToken, setAccessToken] = useState<string>('');
  const [password, setPassword] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [sceneIndex, setSceneIndex] = useState(0);
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchHostedExperience(shareId, accessToken || undefined)
      .then(data => {
        if (!active) return;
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

  // Fetch authenticated hosted media blobs when unlocked
  useEffect(() => {
    if (!response?.media?.length || response.requiresPassword) return;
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
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <main className="shared-wrapped-shell" style={{ background: palette.background, color: palette.foreground, '--shared-accent': palette.accent } as CSSProperties}>
      <header>
        <span>A YEAR OF US</span>
        <small>
          {response.meta?.storageMode === 'guest-cloud' ? 'GUEST HOSTED KEEPSAKE' : 'HOSTED KEEPSAKE'}
          {response.meta?.passwordProtected ? ' · PASSWORD VERIFIED' : ''}
        </small>
      </header>

      <div className="shared-wrapped-progress" aria-label={`Scene ${sceneIndex + 1} of ${slides.length}`}>
        {slides.map((s, idx) => <span key={`${s.kind}-${idx}`} className={idx <= sceneIndex ? 'active' : ''} />)}
      </div>

      {current && (
        <article className={`shared-wrapped-scene ${sceneIndex === 0 ? 'opening' : sceneIndex === slides.length - 1 ? 'closing' : ''}`}>
          <span className="shared-wrapped-kicker">{current.kind.toUpperCase()}{payload?.year ? ` · ${payload.year}` : ''}</span>
          {mediaEntry && mediaSrc && (
            <div className="hosted-scene-media">
              {mediaEntry.kind === 'video' ? (
                <video controls playsInline src={mediaSrc} />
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
        <button type="button" onClick={() => setSceneIndex(i => Math.max(0, i - 1))} disabled={sceneIndex === 0}>
          <ArrowLeft size={15} /> Previous
        </button>
        <span>{sceneIndex + 1} / {Math.max(1, slides.length)}</span>
        <button type="button" onClick={() => setSceneIndex(i => Math.min(slides.length - 1, i + 1))} disabled={sceneIndex >= slides.length - 1}>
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
