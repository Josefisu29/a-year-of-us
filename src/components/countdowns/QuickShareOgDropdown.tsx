import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  Code2,
  Copy,
  Download,
  Image as ImageIcon,
  Link2,
  Loader2,
  Lock,
  Mail,
  MessageCircle,
  Send,
  Share2,
  X,
} from 'lucide-react';
import type { CountdownEvent, CountdownSnapshot } from '../../types/countdown';
import { trackCountdownAnalytics } from '../../lib/countdowns/countdownClient';
import {
  buildCanonicalShareUrl,
  buildSocialShareUrls,
  copyTextSafely,
  generateShareMessage,
} from '../../lib/shareEngine';
import {
  buildOpenGraphMetaData,
  copyOpenGraphCardPng,
  downloadOpenGraphCardPng,
  renderOpenGraphCardDataUrl,
  slugifyOgFilename,
} from '../../lib/countdowns/ogCardGenerator';

interface QuickShareOgDropdownProps {
  event: CountdownEvent;
  snapshot: CountdownSnapshot | null;
  artworkUrl?: string | null;
  variant?: 'hero' | 'card';
  align?: 'left' | 'right';
  onToast: (message: string) => void;
}

export default function QuickShareOgDropdown({
  event,
  snapshot,
  artworkUrl,
  variant = 'card',
  align = 'right',
  onToast,
}: QuickShareOgDropdownProps) {
  const [open, setOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<'preview' | 'download' | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [copiedMeta, setCopiedMeta] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!previewOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [previewOpen]);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://ayearofus.app';
  const slugOrId = event.slug || event.id;
  const shareDestination = {
    type:
      event.privacy === 'public' &&
      /new[- ]?year/i.test(`${slugOrId} ${event.title}`) &&
      (snapshot?.stage === 'arrival' || snapshot?.stage === 'afterglow')
        ? ('celebration' as const)
        : ('countdown' as const),
    resourceId: slugOrId,
  };
  const shareUrl = buildCanonicalShareUrl(shareDestination, { origin });
  const ogMeta = buildOpenGraphMetaData(event, snapshot, shareUrl);
  const shareText = generateShareMessage(shareDestination, ogMeta.title);
  const socialLinks = buildSocialShareUrls({
    url: shareUrl,
    text: shareText,
    subject: ogMeta.title,
  });
  const filename = slugifyOgFilename(event.privacy === 'public' ? event.title : 'private-invitation', event.id);

  const handleOpenPreview = async () => {
    setOpen(false);
    setBusyAction('preview');
    setPreviewOpen(true);
    setPreviewDataUrl(null);
    setCopiedMeta(false);
    setCopiedImage(false);
    try {
      const dataUrl = await renderOpenGraphCardDataUrl(event, snapshot, artworkUrl);
      setPreviewDataUrl(dataUrl);
      void trackCountdownAnalytics(event.id, 'share');
    } catch {
      setPreviewOpen(false);
      onToast('Could not generate the Open Graph social preview card.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDirectDownload = async () => {
    setOpen(false);
    setBusyAction('download');
    try {
      const dataUrl = await renderOpenGraphCardDataUrl(event, snapshot, artworkUrl);
      downloadOpenGraphCardPng(dataUrl, filename);
      void trackCountdownAnalytics(event.id, 'share');
      onToast('Open Graph social card (1200×630 PNG) downloaded.');
    } catch {
      onToast('Could not render Open Graph PNG right now.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyMetaTags = async () => {
    setOpen(false);
    const copied = await copyTextSafely(ogMeta.htmlMetaTags);
    if (copied.ok) {
      setCopiedMeta(true);
      void trackCountdownAnalytics(event.id, 'share');
      onToast('Open Graph meta tags copied to clipboard.');
      window.setTimeout(() => setCopiedMeta(false), 2200);
    } else {
      onToast('Open Graph meta tags are ready inside the preview dialog.');
    }
  };

  const handleCopyLink = async () => {
    setOpen(false);
    const copied = await copyTextSafely(shareUrl);
    if (copied.ok) {
      void trackCountdownAnalytics(event.id, 'share');
      onToast('Countdown share link copied.');
    } else {
      onToast(copied.error || `Share link ready: ${shareUrl}`);
    }
  };

  const handleCopyPreviewImage = async () => {
    if (!previewDataUrl) return;
    const outcome = await copyOpenGraphCardPng(previewDataUrl, filename);
    void trackCountdownAnalytics(event.id, 'share');
    if (outcome === 'copied') {
      setCopiedImage(true);
      onToast('Open Graph PNG copied to clipboard.');
      window.setTimeout(() => setCopiedImage(false), 2200);
    } else {
      onToast('Clipboard image copy unavailable—downloaded PNG instead.');
    }
  };

  return (
    <div
      ref={wrapRef}
      className={`cd-quick-share-wrap ${open ? 'is-open' : ''}`}
      onClick={e => e.stopPropagation()}
    >
      <button
        type="button"
        className={
          variant === 'hero'
            ? `cd-btn-ghost cd-quick-share-trigger-hero ${open ? 'is-active' : ''}`
            : `btn btn-ghost btn-sm cd-quick-share-trigger-card ${open ? 'is-active' : ''}`
        }
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={variant === 'hero' ? `Quick share ${event.title}` : `Quick share ${event.title}`}
        title="Quick share & Open Graph preview"
        onClick={e => {
          e.stopPropagation();
          setOpen(prev => !prev);
        }}
      >
        {busyAction ? <Loader2 size={14} className="cd-spin" /> : <Share2 size={variant === 'hero' ? 15 : 14} />}
        {variant === 'hero' ? (
          <>
            <span>Quick share</span>
            <ChevronDown size={14} />
          </>
        ) : (
          <ChevronDown size={12} />
        )}
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={`Share options for ${event.title}`}
          className={`cd-quick-share-menu ${align === 'left' ? 'align-left' : 'align-right'}`}
        >
          <div className="cd-quick-share-header">
            <span>Open Graph & Quick Share</span>
            <span className="cd-quick-share-size">1200×630</span>
          </div>
          <button
            type="button"
            role="menuitem"
            className="cd-quick-share-item"
            onClick={() => void handleOpenPreview()}
          >
            <ImageIcon size={15} />
            <div>
              <strong>Preview OG social card</strong>
              <span>Inspect & copy 1200×630 card</span>
            </div>
          </button>
          <button
            type="button"
            role="menuitem"
            className="cd-quick-share-item"
            onClick={() => void handleDirectDownload()}
          >
            <Download size={15} />
            <div>
              <strong>Download OG card PNG</strong>
              <span>Save high-res social preview</span>
            </div>
          </button>
          <button
            type="button"
            role="menuitem"
            className="cd-quick-share-item"
            onClick={() => void handleCopyMetaTags()}
          >
            <Code2 size={15} />
            <div>
              <strong>Copy Open Graph meta tags</strong>
              <span>og:title, og:description & Twitter card</span>
            </div>
          </button>
          <div className="cd-quick-share-divider" role="separator" />
          <button
            type="button"
            role="menuitem"
            className="cd-quick-share-item"
            onClick={() => void handleCopyLink()}
          >
            <Link2 size={15} />
            <div>
              <strong>Copy countdown link</strong>
              <span>Direct link to celebration stage</span>
            </div>
          </button>
          <a
            role="menuitem"
            href={socialLinks.whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            className="cd-quick-share-item"
            onClick={() => {
              setOpen(false);
              void trackCountdownAnalytics(event.id, 'share');
            }}
          >
            <MessageCircle size={15} />
            <div>
              <strong>Share on WhatsApp</strong>
              <span>Send invite with live summary</span>
            </div>
          </a>
          <a
            role="menuitem"
            href={socialLinks.telegram}
            target="_blank"
            rel="noopener noreferrer"
            className="cd-quick-share-item"
            onClick={() => {
              setOpen(false);
              void trackCountdownAnalytics(event.id, 'share');
            }}
          >
            <Send size={15} />
            <div>
              <strong>Share on Telegram</strong>
              <span>Send canonical link to chats</span>
            </div>
          </a>
          <a
            role="menuitem"
            href={socialLinks.facebook}
            target="_blank"
            rel="noopener noreferrer"
            className="cd-quick-share-item"
            onClick={() => {
              setOpen(false);
              void trackCountdownAnalytics(event.id, 'share');
            }}
          >
            <Share2 size={15} />
            <div>
              <strong>Share on Facebook</strong>
              <span>Post link preview card</span>
            </div>
          </a>
          <a
            role="menuitem"
            href={socialLinks.x}
            target="_blank"
            rel="noopener noreferrer"
            className="cd-quick-share-item"
            onClick={() => {
              setOpen(false);
              void trackCountdownAnalytics(event.id, 'share');
            }}
          >
            <Share2 size={15} />
            <div>
              <strong>Share on X</strong>
              <span>Share update with direct link</span>
            </div>
          </a>
          <a
            role="menuitem"
            href={socialLinks.email}
            className="cd-quick-share-item"
            onClick={() => {
              setOpen(false);
              void trackCountdownAnalytics(event.id, 'share');
            }}
          >
            <Mail size={15} />
            <div>
              <strong>Share by Email</strong>
              <span>Compose message with link</span>
            </div>
          </a>
        </div>
      )}

      {previewOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="cd-og-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={`Open Graph social preview for ${event.title}`}
            onClick={() => setPreviewOpen(false)}
          >
            <div className="cd-og-modal" onClick={e => e.stopPropagation()}>
              <div className="cd-og-modal-head">
                <div>
                  <p className="eyebrow">OPEN GRAPH SOCIAL PREVIEW · 1200×630</p>
                  <h3>{ogMeta.privacyMasked ? 'Privacy-Protected Invitation Card' : event.title}</h3>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setPreviewOpen(false)}
                  aria-label="Close Open Graph preview"
                >
                  <X size={16} />
                </button>
              </div>

              {ogMeta.privacyMasked && (
                <div className="cd-og-privacy-note">
                  <Lock size={14} />
                  <span>
                    This countdown is {event.privacy}. Private details are masked on the social preview card and meta tags.
                  </span>
                </div>
              )}

              <div className="cd-og-preview-frame">
                {previewDataUrl ? (
                  <img
                    src={previewDataUrl}
                    alt={ogMeta.imageAlt}
                    className="cd-og-preview-img"
                  />
                ) : (
                  <div className="cd-og-preview-loading">
                    <Loader2 size={22} className="cd-spin" />
                    <span>Rendering 1200×630 Open Graph card…</span>
                  </div>
                )}
              </div>

              <div className="cd-og-modal-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!previewDataUrl}
                  onClick={() => {
                    if (!previewDataUrl) return;
                    downloadOpenGraphCardPng(previewDataUrl, filename);
                    void trackCountdownAnalytics(event.id, 'share');
                    onToast('Open Graph social card downloaded.');
                  }}
                >
                  <Download size={14} /> Download PNG
                </button>
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  disabled={!previewDataUrl}
                  onClick={() => void handleCopyPreviewImage()}
                >
                  {copiedImage ? <Check size={14} /> : <Copy size={14} />}
                  {copiedImage ? 'Image copied' : 'Copy PNG image'}
                </button>
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  onClick={() => void handleCopyMetaTags()}
                >
                  {copiedMeta ? <Check size={14} /> : <Code2 size={14} />}
                  {copiedMeta ? 'Meta tags copied' : 'Copy OG meta tags'}
                </button>
              </div>

              <details className="cd-og-meta-details">
                <summary>View Open Graph &amp; Twitter Card HTML tags</summary>
                <pre className="cd-og-meta-code">{ogMeta.htmlMetaTags}</pre>
              </details>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
