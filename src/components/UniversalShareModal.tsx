import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Mail,
  MessageCircle,
  QrCode,
  Send,
  Share2,
  ShieldOff,
  X,
} from 'lucide-react';
import QrCodeModal from './QrCodeModal';
import {
  buildCanonicalShareUrl,
  buildSocialShareUrls,
  copyTextSafely,
  createAttributedShareLink,
  generateShareMessage,
  revokeShareLink,
  trackShareClientEvent,
  triggerNativeShare,
  type CreatedShareLink,
  type ShareDestination,
} from '../lib/shareEngine';

interface UniversalShareModalProps {
  open: boolean;
  onClose: () => void;
  destination: ShareDestination;
  title: string;
  participantId?: string;
  defaultDisplayName?: string;
  onToast?: (msg: string) => void;
}

export default function UniversalShareModal({
  open,
  onClose,
  destination,
  title,
  participantId,
  defaultDisplayName = '',
  onToast,
}: UniversalShareModalProps) {
  const [showName, setShowName] = useState(false);
  const [displayName, setDisplayName] = useState(defaultDisplayName);
  const [customMessage, setCustomMessage] = useState(() => generateShareMessage(destination, title));
  const [linkRecord, setLinkRecord] = useState<CreatedShareLink | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [ttlDays, setTtlDays] = useState<number>(30);
  const [showQr, setShowQr] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [revoked, setRevoked] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !showQr) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, showQr, onClose]);

  useEffect(() => {
    if (!open) return;
    setCustomMessage(generateShareMessage(destination, title));
    setDisplayName(defaultDisplayName);
    setCopied(false);
    setStatusMessage('');
    setRevoked(false);
    setShowQr(false);
  }, [open, destination.type, destination.resourceId, destination.inviteToken, title, defaultDisplayName]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setRevoked(false);
    void createAttributedShareLink({
      destination,
      participantId,
      showReferrerName: showName && Boolean(displayName.trim()),
      displayName: displayName.trim() || undefined,
      title,
      ttlDays,
    }).then(created => {
      if (!active) return;
      setLinkRecord(created);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [open, destination.type, destination.resourceId, destination.inviteToken, participantId, showName, displayName, title, ttlDays]);

  if (!open) return null;

  const fallbackUrl = buildCanonicalShareUrl(destination);
  const activeUrl = linkRecord?.canonicalUrl || fallbackUrl;
  const social = buildSocialShareUrls({
    url: activeUrl,
    text: customMessage || generateShareMessage(destination, title),
    subject: title ? `${title} · A Year of Us` : 'Shared from A Year of Us',
  });

  const handleCopy = async () => {
    void trackShareClientEvent({ refToken: linkRecord?.refToken, eventType: 'initiated', visitorId: participantId });
    const res = await copyTextSafely(activeUrl);
    if (res.ok) {
      setCopied(true);
      setStatusMessage('Link copied to clipboard.');
      void trackShareClientEvent({ refToken: linkRecord?.refToken, eventType: 'copied', visitorId: participantId });
      onToast?.('Share link copied to clipboard.');
      window.setTimeout(() => setCopied(false), 2200);
    } else {
      setStatusMessage(res.error || 'Could not copy link automatically.');
      onToast?.(res.error || 'Could not copy link automatically.');
    }
  };

  const handleNative = async () => {
    void trackShareClientEvent({ refToken: linkRecord?.refToken, eventType: 'initiated', visitorId: participantId });
    const outcome = await triggerNativeShare({
      title: title || 'A Year of Us',
      text: customMessage,
      url: activeUrl,
    });
    if (outcome === 'completed') {
      setStatusMessage('Shared successfully.');
      void trackShareClientEvent({
        refToken: linkRecord?.refToken,
        eventType: 'native_completed',
        visitorId: participantId,
      });
      onToast?.('Shared successfully.');
    } else if (outcome === 'cancelled') {
      setStatusMessage('Share cancelled.');
    } else if (outcome === 'unsupported') {
      await handleCopy();
    } else {
      setStatusMessage('Could not open the device share sheet. Use a platform button below.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Share ${title || 'link'}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-[#21483d]/20 bg-[#faf7f0] p-6 text-[#1a2e26] shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#9f6a47]">
              Universal Share Link
            </p>
            <h2 className="mt-1 font-serif text-xl font-semibold">{title || 'Share this moment'}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="rounded-lg p-1.5 text-[#1a2e26]/70 hover:bg-[#21483d]/10"
          >
            <X size={18} />
          </button>
        </div>

        <label className="block text-xs font-medium text-[#1a2e26]/80">
          Share message
          <textarea
            rows={2}
            value={customMessage}
            onChange={e => setCustomMessage(e.target.value)}
            maxLength={240}
            className="mt-1 w-full rounded-lg border border-[#21483d]/20 bg-white px-3 py-2 text-sm text-[#1a2e26]"
          />
        </label>

        <div className="mt-3 rounded-lg border border-[#21483d]/15 bg-white p-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={showName}
              onChange={e => setShowName(e.target.checked)}
              className="h-4 w-4 accent-[#21483d]"
            />
            Show my display name to recipients
          </label>
          {showName && (
            <input
              type="text"
              value={displayName}
              onChange={e => setDisplayName(e.target.value)}
              maxLength={60}
              placeholder="First name or public nickname"
              className="mt-2 w-full rounded-md border border-[#21483d]/20 px-3 py-1.5 text-sm"
            />
          )}
          <p className="mt-1.5 text-xs text-[#1a2e26]/65">
            {showName && displayName.trim()
              ? `Recipients see: “Shared with you by ${displayName.trim().slice(0, 60)}.”`
              : 'Recipients see: “Someone shared this with you.” No email or account ID is placed in the link.'}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#21483d]/10 pt-2.5">
            <label className="flex items-center gap-2 text-xs text-[#1a2e26]/80">
              <span>Link expires</span>
              <select
                value={ttlDays}
                onChange={e => setTtlDays(Number(e.target.value) || 30)}
                aria-label="Share link expiration"
                className="rounded-md border border-[#21483d]/20 bg-white px-2 py-1 text-xs"
              >
                <option value={7}>In 7 days</option>
                <option value={30}>In 30 days</option>
                <option value={90}>In 90 days</option>
                <option value={365}>In 1 year</option>
              </select>
            </label>
            {linkRecord?.shareId && linkRecord?.ownerToken && !revoked && (
              <button
                type="button"
                disabled={revoking}
                onClick={async () => {
                  setRevoking(true);
                  const res = await revokeShareLink(linkRecord.shareId, linkRecord.ownerToken);
                  setRevoking(false);
                  if (res.ok) {
                    setRevoked(true);
                    setStatusMessage('This share link has been revoked and can no longer attribute visits.');
                    onToast?.('Share link revoked.');
                  } else {
                    setStatusMessage(res.error || 'Could not revoke link.');
                  }
                }}
                className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-800 hover:bg-red-100"
              >
                <ShieldOff size={12} /> {revoking ? 'Revoking…' : 'Revoke link'}
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2">
          <input
            type="text"
            readOnly
            value={loading ? 'Generating verified link…' : activeUrl}
            aria-label="Shareable URL"
            onFocus={e => e.currentTarget.select()}
            className="min-w-0 flex-1 rounded-lg border border-[#21483d]/20 bg-white px-3 py-2 text-xs text-[#1a2e26]"
          />
          <button
            type="button"
            onClick={() => void handleCopy()}
            disabled={loading}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#21483d] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#193830]"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => void handleNative()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#21483d]/20 bg-white px-3 py-2 text-xs font-medium hover:bg-[#21483d]/5"
          >
            <Share2 size={14} /> Share
          </button>
          <a
            href={social.whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() =>
              void trackShareClientEvent({
                refToken: linkRecord?.refToken,
                eventType: 'initiated',
                visitorId: participantId,
              })
            }
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#21483d]/20 bg-white px-3 py-2 text-xs font-medium hover:bg-[#21483d]/5"
          >
            <MessageCircle size={14} /> WhatsApp
          </a>
          <a
            href={social.telegram}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() =>
              void trackShareClientEvent({
                refToken: linkRecord?.refToken,
                eventType: 'initiated',
                visitorId: participantId,
              })
            }
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#21483d]/20 bg-white px-3 py-2 text-xs font-medium hover:bg-[#21483d]/5"
          >
            <Send size={14} /> Telegram
          </a>
          <a
            href={social.facebook}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() =>
              void trackShareClientEvent({
                refToken: linkRecord?.refToken,
                eventType: 'initiated',
                visitorId: participantId,
              })
            }
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#21483d]/20 bg-white px-3 py-2 text-xs font-medium hover:bg-[#21483d]/5"
          >
            Facebook
          </a>
          <a
            href={social.x}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() =>
              void trackShareClientEvent({
                refToken: linkRecord?.refToken,
                eventType: 'initiated',
                visitorId: participantId,
              })
            }
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#21483d]/20 bg-white px-3 py-2 text-xs font-medium hover:bg-[#21483d]/5"
          >
            X (Twitter)
          </a>
          <a
            href={social.email}
            onClick={() =>
              void trackShareClientEvent({
                refToken: linkRecord?.refToken,
                eventType: 'initiated',
                visitorId: participantId,
              })
            }
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#21483d]/20 bg-white px-3 py-2 text-xs font-medium hover:bg-[#21483d]/5"
          >
            <Mail size={14} /> Email
          </a>
        </div>

        <button
          type="button"
          onClick={() => setShowQr(true)}
          disabled={loading || revoked}
          className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#21483d]/25 bg-white px-3 py-2 text-xs font-semibold text-[#21483d] hover:bg-[#21483d]/5"
        >
          <QrCode size={14} /> Show scannable QR code
        </button>

        {statusMessage && (
          <p className="mt-3 text-center text-xs font-medium text-[#21483d]" role="status">
            {statusMessage}
          </p>
        )}
      </div>

      <QrCodeModal
        open={showQr}
        title={title || 'A Year of Us'}
        subtitle={customMessage}
        url={activeUrl}
        onClose={() => setShowQr(false)}
        notify={onToast}
      />
    </div>
  );
}
