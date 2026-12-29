import { useState } from 'react';
import { AlertTriangle, Check, Copy, ExternalLink, FileText, ShieldCheck } from 'lucide-react';
import type { ProjectAttributionReport } from '../../audio/contracts/audio-project.types';
import { formatAttributionReportAsText } from '../../audio/services/audio-attribution.service';

type Props = {
  report: ProjectAttributionReport;
  compact?: boolean;
};

export default function AttributionPanel({ report, compact = false }: Props) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const text = formatAttributionReportAsText(report);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  if (report.entries.length === 0 && report.warnings.length === 0) {
    return null;
  }

  return (
    <section className="ss-attribution-panel" aria-label="Audio Attribution and Rights Report">
      <div className="ss-panel-head">
        <div className="ss-panel-title-group">
          <FileText size={16} className="ss-panel-icon" />
          <div>
            <span className="eyebrow-small">PRE-EXPORT ATTRIBUTION REPORT</span>
            <h4>
              {report.entries.length} Audio Credit{report.entries.length === 1 ? '' : 's'} ·{' '}
              {report.hasUnverifiedRights ? 'Review needed before export' : 'Ready for export'}
            </h4>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-outline"
          onClick={handleCopy}
          aria-label="Copy audio attribution credits"
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? 'Copied credits' : 'Copy credits'}
        </button>
      </div>

      {report.warnings.length > 0 && (
        <div className="ss-alert-box is-warn">
          <span className="ss-alert-title">
            <AlertTriangle size={14} /> Rights &amp; verification notices
          </span>
          {report.warnings.map((warning, idx) => (
            <p key={idx}>{warning}</p>
          ))}
        </div>
      )}

      <div className="ss-attribution-list">
        {report.entries.map(entry => (
          <div key={entry.assetId} className="ss-attribution-item" style={compact ? { padding: '8px 0' } : undefined}>
            <div className="ss-attribution-item-top">
              <strong>{entry.title}</strong>
              <span className="ss-attribution-item-meta">
                {entry.sourceName} · {entry.licenceName}
                {entry.attributionRequired ? ' · Attribution required' : ''}
              </span>
            </div>
            <p>{entry.attributionText}</p>
            {entry.modificationsMade && (
              <p className="ss-attribution-item-meta">Edits: {entry.modificationsMade}</p>
            )}
            <div className="ss-attribution-links">
              {entry.sourceUrl && (
                <a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer" className="ss-inline-link">
                  Source page <ExternalLink size={11} />
                </a>
              )}
              {entry.licenceUrl && (
                <a href={entry.licenceUrl} target="_blank" rel="noopener noreferrer" className="ss-inline-link">
                  Licence terms <ExternalLink size={11} />
                </a>
              )}
              {!entry.attributionRequired && (
                <span className="ss-perm-yes">
                  <ShieldCheck size={11} /> Cleared
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
