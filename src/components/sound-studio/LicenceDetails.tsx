import { AlertTriangle, CheckCircle2, ExternalLink, HelpCircle, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { AudioLicence, AudioRights, RightsStatus } from '../../audio/contracts/licence.types';
import { formatPermissionLabel } from '../../audio/services/audio-rights.service';

type Props = {
  licence: AudioLicence;
  rights: AudioRights;
  rightsStatus: RightsStatus;
  warnings?: string[];
  blockingReasons?: string[];
};

function statusLabel(status: RightsStatus): string {
  switch (status) {
    case 'verified':
      return 'Verified for Wrapped';
    case 'user-declared':
      return 'User-declared personal rights';
    case 'restricted':
      return 'Restricted usage';
    case 'pending-review':
    default:
      return 'Manual review required';
  }
}

function PermissionValue({ value }: { value: boolean | 'unknown' }) {
  if (value === true) {
    return (
      <span className="ss-perm-yes">
        <CheckCircle2 size={13} /> {formatPermissionLabel(value)}
      </span>
    );
  }
  if (value === false) {
    return (
      <span className="ss-perm-no">
        <ShieldAlert size={13} /> {formatPermissionLabel(value)}
      </span>
    );
  }
  return (
    <span className="ss-perm-unknown">
      <HelpCircle size={13} /> {formatPermissionLabel(value)}
    </span>
  );
}

export default function LicenceDetails({
  licence,
  rights,
  rightsStatus,
  warnings = [],
  blockingReasons = [],
}: Props) {
  return (
    <div className="ss-licence-section">
      <div className="ss-licence-header">
        <div className="ss-licence-header-top">
          <div>
            <span className="eyebrow-small">LICENCE &amp; RIGHTS SUMMARY</span>
            <h4>{licence.name}</h4>
          </div>
          <span className={`ss-status-inline ${rightsStatus === 'verified' ? '' : 'is-warn'}`}>
            {rightsStatus === 'verified' ? <ShieldCheck size={14} /> : <AlertTriangle size={14} />}
            {statusLabel(rightsStatus)}
          </span>
        </div>
        <p className="ss-licence-summary">{licence.summary}</p>
        {licence.url && (
          <a href={licence.url} target="_blank" rel="noopener noreferrer" className="ss-inline-link">
            Read official licence deed <ExternalLink size={12} />
          </a>
        )}
      </div>

      {/* Composition vs Recording Rights Separation */}
      <div className="ss-rights-split">
        <div className="ss-rights-box">
          <strong>Recording Rights</strong>
          <p>{licence.recordingRights.note}</p>
        </div>
        <div className="ss-rights-box">
          <strong>Composition Rights</strong>
          <p>{licence.compositionRights.note}</p>
        </div>
      </div>

      {/* Conservative Rights Matrix */}
      <dl className="ss-rights-matrix">
        <div className="ss-rights-row">
          <dt>In-app preview</dt>
          <dd><PermissionValue value={rights.playback} /></dd>
        </div>
        <div className="ss-rights-row">
          <dt>Save to My Audio</dt>
          <dd><PermissionValue value={rights.download} /></dd>
        </div>
        <div className="ss-rights-row">
          <dt>Wrapped video sync</dt>
          <dd><PermissionValue value={rights.audiovisualSync} /></dd>
        </div>
        <div className="ss-rights-row">
          <dt>Trim / fade edits</dt>
          <dd><PermissionValue value={rights.modification} /></dd>
        </div>
        <div className="ss-rights-row">
          <dt>Commercial use</dt>
          <dd><PermissionValue value={rights.commercialUse} /></dd>
        </div>
        <div className="ss-rights-row">
          <dt>Export eligible</dt>
          <dd><PermissionValue value={rights.exportEligible} /></dd>
        </div>
      </dl>

      {blockingReasons.length > 0 && (
        <div className="ss-alert-box is-danger">
          <span className="ss-alert-title">
            <ShieldAlert size={14} /> Action blocked or requires review
          </span>
          {blockingReasons.map((reason, idx) => (
            <p key={idx}>{reason}</p>
          ))}
        </div>
      )}

      {warnings.length > 0 && (
        <div className="ss-alert-box is-warn">
          <span className="ss-alert-title">
            <AlertTriangle size={14} /> Rights guidance
          </span>
          {warnings.map((w, idx) => (
            <p key={idx}>{w}</p>
          ))}
        </div>
      )}
    </div>
  );
}
