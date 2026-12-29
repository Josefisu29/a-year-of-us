import { createPortal } from 'react-dom';
import { Check, Copy, ExternalLink, Pause, Play, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import type { AudioSearchResult } from '../../audio/contracts/audio.types';
import { formatDurationTime } from '../../lib/sound/audioMetadataService';
import LicenceDetails from './LicenceDetails';

type Props = {
  item: AudioSearchResult;
  isPlaying: boolean;
  onPlayToggle: () => void;
  onUseInWrapped?: () => void;
  onClose: () => void;
};

export default function AudioDetailsPanel({
  item,
  isPlaying,
  onPlayToggle,
  onUseInWrapped,
  onClose,
}: Props) {
  const [copiedAttr, setCopiedAttr] = useState(false);

  const copyAttribution = async () => {
    if (!item.licence.attributionText) return;
    try {
      await navigator.clipboard.writeText(item.licence.attributionText);
      setCopiedAttr(true);
      window.setTimeout(() => setCopiedAttr(false), 1800);
    } catch {
      /* ignore */
    }
  };

  const modal = (
    <div
      className="ss-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Audio details for ${item.title}`}
      onClick={onClose}
    >
      <div className="ss-modal-dialog" onClick={e => e.stopPropagation()}>
        <div className="ss-modal-head">
          <div>
            <span className="eyebrow-small">
              {item.providerLabel} · {item.category}
              {item.format ? ` · ${item.format.toUpperCase()}` : ''}
              {item.durationSeconds ? ` · ${formatDurationTime(item.durationSeconds)}` : ''}
            </span>
            <h3>{item.title}</h3>
            <p className="ss-modal-creator">
              Creator:{' '}
              {item.creatorUrl ? (
                <a href={item.creatorUrl} target="_blank" rel="noopener noreferrer">
                  {item.creator}
                </a>
              ) : (
                item.creator
              )}
            </p>
          </div>
          <button
            type="button"
            className="sound-icon-btn"
            onClick={onClose}
            aria-label="Close audio details"
          >
            <X size={18} />
          </button>
        </div>

        <div className="ss-modal-actions">
          <button type="button" className="btn btn-dark" onClick={onPlayToggle}>
            {isPlaying ? <Pause size={15} /> : <Play size={15} />}
            {isPlaying ? 'Pause preview' : 'Preview audio'}
          </button>
          {onUseInWrapped && item.exportEligible && (
            <button type="button" className="btn btn-outline" onClick={onUseInWrapped}>
              <Sparkles size={15} /> Use in Wrapped
            </button>
          )}
          {item.sourceUrl && (
            <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" className="btn btn-outline">
              View original source <ExternalLink size={14} />
            </a>
          )}
        </div>

        <LicenceDetails
          licence={item.licence}
          rights={item.rights}
          rightsStatus={item.rightsStatus}
          warnings={item.warnings}
          blockingReasons={item.blockingReasons}
        />

        {item.licence.attributionText && (
          <div className="ss-credit-box">
            <div className="ss-panel-head">
              <strong>Attribution credit</strong>
              <button type="button" className="btn btn-outline" onClick={copyAttribution}>
                {copiedAttr ? <Check size={13} /> : <Copy size={13} />}
                {copiedAttr ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p>{item.licence.attributionText}</p>
          </div>
        )}

        {item.tags.length > 0 && (
          <p className="ss-formats-line">
            <strong>Tags: </strong>
            {item.tags.slice(0, 12).join(' · ')}
          </p>
        )}
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modal;
  return createPortal(modal, document.body);
}
