import { useEffect, useMemo, useState } from 'react';
import { Check, Eye, Globe, History, RotateCcw, Save } from 'lucide-react';
import type {
  CountdownEvent,
  CountdownStage,
  CountdownStoryTranslation,
} from '../../types/countdown';
import { computeCountdownSnapshot, COUNTDOWN_THEMES } from '../../lib/countdowns/countdownEngine';
import { resolveStoryMessageForStage } from '../../celebration-animations/core/AnimationDirector';
import {
  restoreAdminEventStoryVersion,
  saveAdminEventStory,
} from '../../lib/countdowns/countdownClient';

interface CountdownMessageStudioProps {
  events: CountdownEvent[];
  onUpdated: () => void;
  onToast: (message: string) => void;
}

const PREVIEW_STAGES: { stage: CountdownStage; label: string }[] = [
  { stage: 'distant', label: 'Welcome' },
  { stage: 'approaching', label: 'Journey' },
  { stage: 'final-day', label: 'Milestone' },
  { stage: 'final-ten-minutes', label: 'Final Anticipation' },
  { stage: 'final-ten-seconds', label: 'Final 10s' },
  { stage: 'arrival', label: 'Completion Story' },
  { stage: 'afterglow', label: 'Post-Event' },
];

export default function CountdownMessageStudio({
  events,
  onUpdated,
  onToast,
}: CountdownMessageStudioProps) {
  const [selectedEventId, setSelectedEventId] = useState<string>(events[0]?.id || '');
  const selectedEvent = useMemo(
    () => events.find(e => e.id === selectedEventId) || events[0] || null,
    [events, selectedEventId]
  );

  const [purpose, setPurpose] = useState('');
  const [intro, setIntro] = useState('');
  const [welcomeMessage, setWelcomeMessage] = useState('');
  const [journeyText, setJourneyText] = useState('');
  const [encouragementText, setEncouragementText] = useState('');
  const [finalAnticipationMessage, setFinalAnticipationMessage] = useState('');
  const [completionStory, setCompletionStory] = useState('');
  const [postEventMessage, setPostEventMessage] = useState('');
  const [approvalStatus, setApprovalStatus] = useState<'draft' | 'approved'>('approved');
  const [versionNote, setVersionNote] = useState('');

  // Translations editor
  const [translations, setTranslations] = useState<Record<string, CountdownStoryTranslation>>({});
  const [activeLocale, setActiveLocale] = useState<string>('default');
  const [newLocaleCode, setNewLocaleCode] = useState('');
  const [newLocaleLabel, setNewLocaleLabel] = useState('');

  const [previewStage, setPreviewStage] = useState<CountdownStage>('arrival');
  const [saving, setSaving] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedEvent) return;
    if (selectedEvent.id !== selectedEventId) {
      setSelectedEventId(selectedEvent.id);
    }
    const s = selectedEvent.story;
    setPurpose(s?.purpose || `${selectedEvent.title} Story`);
    setIntro(s?.intro || selectedEvent.subtitle || '');
    setWelcomeMessage(s?.welcomeMessage || selectedEvent.personalMessage || '');
    setJourneyText((s?.journeyMessages || []).join('\n'));
    setEncouragementText((s?.encouragementMessages || []).join('\n'));
    setFinalAnticipationMessage(s?.finalAnticipationMessage || '');
    setCompletionStory(s?.completionStory || selectedEvent.afterglow.celebrationMessage || '');
    setPostEventMessage(s?.postEventMessage || selectedEvent.afterglow.thankYouMessage || '');
    setApprovalStatus(s?.approvalStatus || 'approved');
    setTranslations(s?.translations ? { ...s.translations } : {});
    setActiveLocale('default');
    setVersionNote('');
  }, [selectedEvent?.id, selectedEvent?.updatedAt]);

  const draftEvent = useMemo<CountdownEvent | null>(() => {
    if (!selectedEvent) return null;
    return {
      ...selectedEvent,
      story: {
        purpose,
        intro,
        welcomeMessage,
        journeyMessages: journeyText
          .split('\n')
          .map(x => x.trim())
          .filter(Boolean),
        encouragementMessages: encouragementText
          .split('\n')
          .map(x => x.trim())
          .filter(Boolean),
        finalAnticipationMessage,
        completionStory,
        postEventMessage,
        approvalStatus,
        translations,
        versions: selectedEvent.story?.versions || [],
      },
    };
  }, [
    selectedEvent,
    purpose,
    intro,
    welcomeMessage,
    journeyText,
    encouragementText,
    finalAnticipationMessage,
    completionStory,
    postEventMessage,
    approvalStatus,
    translations,
  ]);

  const livePreviewPayload = useMemo(() => {
    if (!draftEvent) return null;
    const snap = computeCountdownSnapshot(draftEvent, Date.now());
    return resolveStoryMessageForStage(
      draftEvent,
      snap,
      previewStage,
      activeLocale === 'default' ? undefined : activeLocale
    );
  }, [draftEvent, previewStage, activeLocale]);

  const handleSaveStory = async () => {
    if (!selectedEvent) return;
    setSaving(true);
    try {
      await saveAdminEventStory(selectedEvent.id, {
        purpose,
        intro,
        welcomeMessage,
        journeyMessages: journeyText
          .split('\n')
          .map(s => s.trim())
          .filter(Boolean),
        encouragementMessages: encouragementText
          .split('\n')
          .map(s => s.trim())
          .filter(Boolean),
        finalAnticipationMessage,
        completionStory,
        postEventMessage,
        approvalStatus,
        translations,
        versionNote: versionNote.trim() || undefined,
      });
      setVersionNote('');
      onToast(`Saved countdown story for "${selectedEvent.title}" (previous state archived in version history).`);
      onUpdated();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save event story.');
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreVersion = async (versionId: string) => {
    if (!selectedEvent) return;
    setRestoringId(versionId);
    try {
      await restoreAdminEventStoryVersion(selectedEvent.id, versionId);
      onToast('Story version restored (current draft safely backed up).');
      onUpdated();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not restore version.');
    } finally {
      setRestoringId(null);
    }
  };

  const handleAddLocale = () => {
    const code = newLocaleCode.trim().toLowerCase().replace(/[^a-z-]/g, '').slice(0, 8);
    if (!code) return;
    const label = newLocaleLabel.trim() || code.toUpperCase();
    setTranslations(prev => ({
      ...prev,
      [code]: prev[code] || {
        locale: code,
        label,
        welcomeMessage: '',
        finalAnticipationMessage: '',
        completionStory: '',
        postEventMessage: '',
      },
    }));
    setActiveLocale(code);
    setNewLocaleCode('');
    setNewLocaleLabel('');
  };

  const updateTranslationField = (
    field: keyof Omit<CountdownStoryTranslation, 'locale' | 'label'>,
    value: string
  ) => {
    if (activeLocale === 'default') return;
    setTranslations(prev => ({
      ...prev,
      [activeLocale]: {
        ...(prev[activeLocale] || { locale: activeLocale, label: activeLocale.toUpperCase() }),
        [field]: value,
      },
    }));
  };

  if (!selectedEvent) {
    return (
      <div className="cd-panel">
        <p className="muted">Create a countdown event first to configure its storytelling timeline.</p>
      </div>
    );
  }

  const theme = COUNTDOWN_THEMES[selectedEvent.visual.themeId] || COUNTDOWN_THEMES['personal-evergreen'];
  const versions = selectedEvent.story?.versions || [];

  return (
    <div className="cd-dual-grid">
      <div className="cd-panel">
        <div className="cd-panel-head">
          <div>
            <p className="eyebrow">COUNTDOWN MESSAGE STUDIO</p>
            <h3>Stage-Synchronized Storytelling & Completion Reveal</h3>
          </div>
          <span className={`cd-status-tag ${approvalStatus === 'approved' ? 'status-live' : 'status-upcoming'}`}>
            {approvalStatus}
          </span>
        </div>

        <div className="cd-form-section">
          <div className="cd-two-col">
            <label className="cd-field">
              <span>Select Event</span>
              <select
                value={selectedEvent.id}
                onChange={e => setSelectedEventId(e.target.value)}
              >
                {events.map(ev => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title} ({ev.kind})
                  </option>
                ))}
              </select>
            </label>
            <label className="cd-field">
              <span>Editorial Approval</span>
              <select
                value={approvalStatus}
                onChange={e => setApprovalStatus(e.target.value === 'draft' ? 'draft' : 'approved')}
              >
                <option value="approved">Approved · Live on Stage</option>
                <option value="draft">Draft · Editorial Review</option>
              </select>
            </label>
          </div>

          <div className="cd-two-col">
            <label className="cd-field">
              <span>Event Purpose (Short Label)</span>
              <input
                type="text"
                value={purpose}
                onChange={e => setPurpose(e.target.value)}
                maxLength={140}
                placeholder="e.g. Global New Year Gathering"
              />
            </label>
            <label className="cd-field">
              <span>Story Introduction Headline</span>
              <input
                type="text"
                value={intro}
                onChange={e => setIntro(e.target.value)}
                maxLength={240}
                placeholder="Opening narrative line shown while distant"
              />
            </label>
          </div>

          <label className="cd-field">
            <span>Welcome Message (Distant Stage)</span>
            <textarea
              rows={2}
              value={welcomeMessage}
              onChange={e => setWelcomeMessage(e.target.value)}
              maxLength={700}
            />
          </label>

          <div className="cd-two-col">
            <label className="cd-field">
              <span>Journey Messages (1 per line · Approaching)</span>
              <textarea
                rows={3}
                value={journeyText}
                onChange={e => setJourneyText(e.target.value)}
                placeholder="One message per line rotated across approaching days…"
              />
            </label>
            <label className="cd-field">
              <span>Encouragement Messages (1 per line · Final Day/Hour)</span>
              <textarea
                rows={3}
                value={encouragementText}
                onChange={e => setEncouragementText(e.target.value)}
                placeholder="Warm encouragement messages for the final 24 hours…"
              />
            </label>
          </div>

          <label className="cd-field">
            <span>Final Anticipation Message (Final 10 Minutes)</span>
            <textarea
              rows={2}
              value={finalAnticipationMessage}
              onChange={e => setFinalAnticipationMessage(e.target.value)}
              maxLength={700}
            />
          </label>

          <label className="cd-field">
            <span>Full Completion Story (Revealed at Grand Reveal / Zero)</span>
            <textarea
              rows={4}
              value={completionStory}
              onChange={e => setCompletionStory(e.target.value)}
              maxLength={2000}
              placeholder="Write the full celebration story revealed when the countdown reaches zero…"
            />
          </label>

          <label className="cd-field">
            <span>Post-Event Afterglow Reflection</span>
            <textarea
              rows={2}
              value={postEventMessage}
              onChange={e => setPostEventMessage(e.target.value)}
              maxLength={900}
            />
          </label>

          {/* Multi-locale translations */}
          <div className="cd-subblock">
            <h4>
              <Globe size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />
              Story Translations ({Object.keys(translations).length})
            </h4>
            <div className="row gap-xs" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
              <button
                type="button"
                className={`btn btn-sm ${activeLocale === 'default' ? 'btn-primary' : 'btn-soft'}`}
                onClick={() => setActiveLocale('default')}
              >
                Default (EN)
              </button>
              {Object.values(translations).map(t => (
                <button
                  key={t.locale}
                  type="button"
                  className={`btn btn-sm ${activeLocale === t.locale ? 'btn-primary' : 'btn-soft'}`}
                  onClick={() => setActiveLocale(t.locale)}
                >
                  {t.label} ({t.locale})
                </button>
              ))}
            </div>

            <div className="row gap-xs" style={{ marginBottom: 10 }}>
              <input
                type="text"
                placeholder="Code (e.g. es, fr, yo)"
                value={newLocaleCode}
                onChange={e => setNewLocaleCode(e.target.value)}
                style={{ maxWidth: 140 }}
              />
              <input
                type="text"
                placeholder="Language label (e.g. Yorùbá)"
                value={newLocaleLabel}
                onChange={e => setNewLocaleLabel(e.target.value)}
              />
              <button type="button" className="btn btn-soft btn-sm" onClick={handleAddLocale}>
                Add locale
              </button>
            </div>

            {activeLocale !== 'default' && translations[activeLocale] && (
              <div className="cd-form-section">
                <label className="cd-field">
                  <span>{translations[activeLocale].label} · Welcome Message</span>
                  <textarea
                    rows={2}
                    value={translations[activeLocale].welcomeMessage || ''}
                    onChange={e => updateTranslationField('welcomeMessage', e.target.value)}
                  />
                </label>
                <label className="cd-field">
                  <span>{translations[activeLocale].label} · Completion Story</span>
                  <textarea
                    rows={3}
                    value={translations[activeLocale].completionStory || ''}
                    onChange={e => updateTranslationField('completionStory', e.target.value)}
                  />
                </label>
              </div>
            )}
          </div>

          <div className="cd-two-col" style={{ alignItems: 'end' }}>
            <label className="cd-field">
              <span>Version Snapshot Note (optional)</span>
              <input
                type="text"
                value={versionNote}
                onChange={e => setVersionNote(e.target.value)}
                maxLength={120}
                placeholder="e.g. Refined completion story for 2027"
              />
            </label>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void handleSaveStory()}
              disabled={saving}
            >
              <Save size={15} /> {saving ? 'Saving story…' : 'Save & Snapshot Version'}
            </button>
          </div>
        </div>
      </div>

      {/* Right Column: Live Stage Preview + Version History & Restore */}
      <div className="cd-form-section">
        <div className="cd-panel">
          <p className="eyebrow">
            <Eye size={12} style={{ display: 'inline', verticalAlign: '-1px', marginRight: 5 }} />
            LIVE STAGE MESSAGE PREVIEW
          </p>
          <div className="row gap-xs" style={{ flexWrap: 'wrap', marginBottom: 12 }}>
            {PREVIEW_STAGES.map(item => (
              <button
                key={item.stage}
                type="button"
                className={`btn btn-sm ${previewStage === item.stage ? 'btn-primary' : 'btn-soft'}`}
                onClick={() => setPreviewStage(item.stage)}
              >
                {item.label}
              </button>
            ))}
          </div>

          {livePreviewPayload && (
            <div
              className="cd-preview-stage"
              style={{
                background: theme.surfaceBg,
                color: theme.textPrimary,
                borderRadius: 18,
                padding: '22px 24px',
                border: `1px solid ${theme.accentSoft}`,
              }}
            >
              <p
                style={{
                  fontSize: '0.72rem',
                  letterSpacing: '0.16em',
                  color: theme.accent,
                  marginBottom: 8,
                  fontWeight: 700,
                }}
              >
                {livePreviewPayload.kicker}
              </p>
              <h4 style={{ fontSize: '1.3rem', marginBottom: 10, color: theme.textPrimary }}>
                {livePreviewPayload.headline}
              </h4>
              <p style={{ color: theme.textMuted, lineHeight: 1.6 }}>{livePreviewPayload.body}</p>
            </div>
          )}
        </div>

        <div className="cd-panel">
          <p className="eyebrow">
            <History size={12} style={{ display: 'inline', verticalAlign: '-1px', marginRight: 5 }} />
            VERSION HISTORY & RESTORE ({versions.length})
          </p>
          {versions.length === 0 ? (
            <div className="cd-inline-empty">
              <p>Previous versions are automatically archived here every time you save a story update.</p>
            </div>
          ) : (
            <ul className="cd-notif-list">
              {versions.map(v => (
                <li key={v.versionId} className="cd-notif-item">
                  <div style={{ flex: 1 }}>
                    <strong>
                      {v.note || 'Story snapshot'} · <code>{v.versionId}</code>
                    </strong>
                    <p className="muted" style={{ marginTop: 4 }}>
                      {v.completionStory.slice(0, 120)}
                      {v.completionStory.length > 120 ? '…' : ''}
                    </p>
                    <span className="muted">
                      Saved by {v.savedBy} · {new Date(v.savedAt).toLocaleString()}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    disabled={restoringId === v.versionId}
                    onClick={() => void handleRestoreVersion(v.versionId)}
                  >
                    {restoringId === v.versionId ? (
                      <Check size={13} />
                    ) : (
                      <RotateCcw size={13} />
                    )}{' '}
                    Restore
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
