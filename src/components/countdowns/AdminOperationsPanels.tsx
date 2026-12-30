import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Globe,
  History,
  Link2,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import type {
  CountdownEvent,
  GoodwillMessageSource,
  GoodwillTemplateId,
  ReminderTemplateMap,
  ScheduledNotificationMilestone,
} from '../../types/countdown';
import {
  DEFAULT_REMINDER_TEMPLATES,
  GOODWILL_TEMPLATES,
  getDefaultGoodwillConfig,
  resolveGoodwillMessageSnapshot,
} from '../../lib/countdowns/goodwillEngine';
import {
  fetchAdminDeliveryMonitor,
  fetchAdminParticipants,
  generateAdminGoodwillAiDraft,
  getAdminSessionToken,
  restoreAdminGoodwillVersion,
  retryAdminNotification,
  saveAdminGoodwillConfig,
  triggerAdminSchedulerTick,
  type AdminDeliveryMonitorResponse,
  type AdminParticipantRow,
} from '../../lib/countdowns/countdownClient';
import {
  fetchShareAdminAnalytics,
  type ShareAnalyticsSnapshot,
} from '../../lib/shareEngine';

export function AdminParticipantsPanel({
  events,
  onToast,
}: {
  events: CountdownEvent[];
  onToast: (message: string) => void;
}) {
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<AdminParticipantRow[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminParticipants(selectedEventId || undefined);
      setRows(res.participants);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not load participants.');
    } finally {
      setLoading(false);
    }
  }, [selectedEventId, onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      r =>
        r.displayName.toLowerCase().includes(q) ||
        r.timeZone.toLowerCase().includes(q) ||
        r.eventTitle.toLowerCase().includes(q) ||
        r.participantId.toLowerCase().includes(q)
    );
  }, [rows, search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-serif text-xl font-semibold text-[#18221e]">
            Registered Participants & Timezones
          </h3>
          <p className="text-xs text-[#5d6c65]">
            Real persisted participant memberships across all countdowns. Every arrival instant is calculated from each participant’s IANA timezone.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#d4ddd8] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#21483d] hover:bg-[#edf3f0]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={selectedEventId}
          onChange={e => setSelectedEventId(e.target.value)}
          className="rounded-xl border border-[#d4ddd8] bg-white px-3 py-2 text-xs text-[#1d2a24]"
        >
          <option value="">All events</option>
          {events.map(ev => (
            <option key={ev.id} value={ev.id}>
              {ev.title} ({ev.timingMode})
            </option>
          ))}
        </select>
        <input
          type="search"
          placeholder="Search name, timezone, or participant ID…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="min-w-[220px] flex-1 rounded-xl border border-[#d4ddd8] bg-white px-3 py-2 text-xs text-[#1d2a24]"
        />
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#edf3f0] px-3 py-1.5 text-xs font-semibold text-[#21483d]">
          <Users className="h-3.5 w-3.5" />
          {filtered.length} real record{filtered.length === 1 ? '' : 's'}
        </span>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-[#e0e5e2] bg-white p-8 text-center text-xs text-[#5d6c65]">
          Loading registered participants…
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#c9d3ce] bg-[#f9faf8] p-8 text-center text-xs text-[#5d6c65]">
          No participants have joined yet for this filter.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#dde3df] bg-white">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="border-b border-[#e5eae7] bg-[#f6f8f7] text-[11px] uppercase tracking-wider text-[#54635c]">
              <tr>
                <th className="px-4 py-3">Participant</th>
                <th className="px-4 py-3">Event & Mode</th>
                <th className="px-4 py-3">IANA Timezone</th>
                <th className="px-4 py-3">Arrival UTC</th>
                <th className="px-4 py-3">Notifications</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef2ef]">
              {filtered.map(r => (
                <tr key={`${r.eventId}-${r.participantId}`} className="hover:bg-[#fafcfb]">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#18221e]">{r.displayName}</div>
                    <div className="font-mono text-[10px] text-[#708078]">
                      {r.participantId.slice(0, 22)} · {r.isAuthenticated ? 'Authenticated' : 'Guest'}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-[#213029]">{r.eventTitle}</div>
                    <div className="text-[10px] text-[#6d7d75]">{r.timingMode}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#edf3f0] px-2.5 py-0.5 font-medium text-[#21483d]">
                      <Globe className="h-3 w-3" />
                      {r.timeZone}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-[#3a4a43]">
                    {r.arrivalUtc ? r.arrivalUtc.replace('T', ' ').slice(0, 19) + 'Z' : '—'}
                  </td>
                  <td className="px-4 py-3 text-[11px] text-[#3a4a43]">
                    <div>{r.notificationsEnabled ? 'Enabled' : 'Paused'}</div>
                    <div className="text-[10px] text-[#708078]">
                      Push devices: {r.pushSubscriptionCount}
                      {r.hasPreparedAiMessage ? ' · AI Ready' : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        r.status === 'celebrated'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-[#f1f4f2] text-[#3c4e46]'
                      }`}
                    >
                      {r.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function AdminGoodwillStudioPanel({
  events,
  onUpdated,
  onToast,
}: {
  events: CountdownEvent[];
  onUpdated: () => void;
  onToast: (message: string) => void;
}) {
  const [selectedEventId, setSelectedEventId] = useState<string>(
    events.find(e => e.id === 'gen-new-year-2027')?.id || events[0]?.id || ''
  );
  const selectedEvent = useMemo(
    () => events.find(e => e.id === selectedEventId) || events[0] || null,
    [events, selectedEventId]
  );

  const [activeSource, setActiveSource] = useState<GoodwillMessageSource>('official-approved');
  const [approvalStatus, setApprovalStatus] = useState<'draft' | 'approved'>('approved');
  const [selectedTemplateId, setSelectedTemplateId] = useState<GoodwillTemplateId>('new-year-warm');
  const [heading, setHeading] = useState('');
  const [greetingLine, setGreetingLine] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [brandName, setBrandName] = useState('A Year of Us');
  const [brandSubtitle, setBrandSubtitle] = useState('');
  const [signature, setSignature] = useState('');
  const [badgeText, setBadgeText] = useState('');
  const [allowAi, setAllowAi] = useState(true);
  const [aiContext, setAiContext] = useState('');
  const [reminderTemplates, setReminderTemplates] = useState<ReminderTemplateMap>({});
  const [previewName, setPreviewName] = useState('Amara');
  const [previewTz, setPreviewTz] = useState('Africa/Lagos');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [draftingAi, setDraftingAi] = useState(false);

  useEffect(() => {
    if (!selectedEvent) return;
    const cfg = selectedEvent.goodwillConfig || getDefaultGoodwillConfig(selectedEvent);
    setActiveSource(cfg.activeSource);
    setApprovalStatus(cfg.approvalStatus);
    setSelectedTemplateId(cfg.selectedTemplateId);
    setHeading(cfg.heading);
    setGreetingLine(cfg.greetingLine);
    setBodyText(cfg.bodyParagraphs.join('\n\n'));
    setBrandName(cfg.branding.brandName || 'A Year of Us');
    setBrandSubtitle(cfg.branding.brandSubtitle || '');
    setSignature(cfg.branding.signature || '');
    setBadgeText(cfg.branding.badgeText || '');
    setAllowAi(cfg.allowAiPersonalization);
    setAiContext(cfg.aiPromptContext || '');
    setReminderTemplates(cfg.reminderTemplates || { ...DEFAULT_REMINDER_TEMPLATES });
    setNote('');
  }, [selectedEvent?.id, selectedEvent?.updatedAt]);

  const previewSnapshot = useMemo(() => {
    if (!selectedEvent) return null;
    const draftEvent: CountdownEvent = {
      ...selectedEvent,
      goodwillConfig: {
        enabled: true,
        activeSource,
        approvalStatus,
        selectedTemplateId,
        heading,
        greetingLine,
        bodyParagraphs: bodyText
          .split(/\n{2,}/)
          .map(p => p.trim())
          .filter(Boolean),
        branding: {
          brandName,
          brandSubtitle,
          signature,
          badgeText,
          accentColor: selectedEvent.visual?.accentColor || '#e2bc72',
        },
        allowAiPersonalization: allowAi,
        aiPromptContext: aiContext,
        reminderTemplates,
        versionNumber: selectedEvent.goodwillConfig?.versionNumber || 1,
        versions: selectedEvent.goodwillConfig?.versions || [],
        updatedAt: new Date().toISOString(),
        updatedBy: 'preview',
      },
    };
    return resolveGoodwillMessageSnapshot({
      event: draftEvent,
      participantName: previewName,
      participantTimeZone: previewTz,
      arrivalUtcMs: Date.parse('2027-01-01T00:00:00.000Z'),
      occurrenceKey: '2027-01-01',
    });
  }, [
    selectedEvent,
    activeSource,
    approvalStatus,
    selectedTemplateId,
    heading,
    greetingLine,
    bodyText,
    brandName,
    brandSubtitle,
    signature,
    badgeText,
    allowAi,
    aiContext,
    reminderTemplates,
    previewName,
    previewTz,
  ]);

  const handleSave = async () => {
    if (!selectedEvent) return;
    setSaving(true);
    try {
      await saveAdminGoodwillConfig(selectedEvent.id, {
        enabled: true,
        activeSource,
        approvalStatus,
        selectedTemplateId,
        heading,
        greetingLine,
        bodyParagraphs: bodyText
          .split(/\n{2,}/)
          .map(p => p.trim())
          .filter(Boolean),
        branding: {
          brandName,
          brandSubtitle,
          signature,
          badgeText,
          accentColor: selectedEvent.visual?.accentColor || '#e2bc72',
        },
        allowAiPersonalization: allowAi,
        aiPromptContext: aiContext,
        reminderTemplates,
        note: note.trim() || undefined,
      });
      setNote('');
      onToast(`Saved Goodwill Message config for "${selectedEvent.title}".`);
      onUpdated();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save goodwill configuration.');
    } finally {
      setSaving(false);
    }
  };

  const handleAiDraft = async () => {
    if (!selectedEvent) return;
    setDraftingAi(true);
    try {
      const res = await generateAdminGoodwillAiDraft(selectedEvent.id, {
        brandName,
        tone: 'warm, hopeful, editorial',
        contextNote: aiContext,
      });
      setHeading(res.draft.heading);
      setGreetingLine(res.draft.greetingLine);
      setBodyText(res.draft.bodyParagraphs.join('\n\n'));
      setApprovalStatus('draft');
      onToast('AI goodwill draft ready for review — approve and save before midnight delivery.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'AI draft unavailable.');
    } finally {
      setDraftingAi(false);
    }
  };

  const handleRestoreVersion = async (versionId: string) => {
    if (!selectedEvent) return;
    try {
      await restoreAdminGoodwillVersion(selectedEvent.id, versionId);
      onToast('Restored previous goodwill message version.');
      onUpdated();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not restore version.');
    }
  };

  if (!selectedEvent) {
    return (
      <div className="rounded-2xl border border-dashed border-[#c9d3ce] p-8 text-center text-xs text-[#5d6c65]">
        No events available to configure goodwill messages.
      </div>
    );
  }

  const versions = selectedEvent.goodwillConfig?.versions || [];
  const milestones: ScheduledNotificationMilestone[] = ['confirmation', '1d', '1h', '10m', '1m', 'arrival'];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-serif text-xl font-semibold text-[#18221e]">
            Goodwill Message & Reminder Templates
          </h3>
          <p className="text-xs text-[#5d6c65]">
            Configure official approved goodwill messages, prepared fallback templates, branding, and optional pre-generated AI drafts. Delivery never depends on live AI at midnight.
          </p>
        </div>
        <select
          value={selectedEvent.id}
          onChange={e => setSelectedEventId(e.target.value)}
          className="rounded-xl border border-[#d4ddd8] bg-white px-3 py-2 text-xs font-medium text-[#18221e]"
        >
          {events.map(ev => (
            <option key={ev.id} value={ev.id}>
              {ev.title}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-4 rounded-2xl border border-[#dde3df] bg-white p-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs">
              <span className="mb-1 block font-semibold text-[#2d3c35]">Active Source</span>
              <select
                value={activeSource}
                onChange={e => setActiveSource(e.target.value as GoodwillMessageSource)}
                className="w-full rounded-xl border border-[#d4ddd8] px-3 py-2 text-xs"
              >
                <option value="official-approved">Official Approved</option>
                <option value="prepared-template">Prepared Template</option>
                <option value="ai-prepared">Pre-generated AI</option>
              </select>
            </label>
            <label className="text-xs">
              <span className="mb-1 block font-semibold text-[#2d3c35]">Approval Status</span>
              <select
                value={approvalStatus}
                onChange={e => setApprovalStatus(e.target.value as 'draft' | 'approved')}
                className="w-full rounded-xl border border-[#d4ddd8] px-3 py-2 text-xs"
              >
                <option value="approved">Approved for delivery</option>
                <option value="draft">Draft (uses template fallback)</option>
              </select>
            </label>
            <label className="text-xs">
              <span className="mb-1 block font-semibold text-[#2d3c35]">Fallback Template</span>
              <select
                value={selectedTemplateId}
                onChange={e => setSelectedTemplateId(e.target.value as GoodwillTemplateId)}
                className="w-full rounded-xl border border-[#d4ddd8] px-3 py-2 text-xs"
              >
                {Object.values(GOODWILL_TEMPLATES).map(t => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs">
              <span className="mb-1 block font-semibold text-[#2d3c35]">Custom Heading</span>
              <input
                value={heading}
                onChange={e => setHeading(e.target.value)}
                className="w-full rounded-xl border border-[#d4ddd8] px-3 py-2 text-xs"
              />
            </label>
            <label className="text-xs">
              <span className="mb-1 block font-semibold text-[#2d3c35]">Greeting Line</span>
              <input
                value={greetingLine}
                onChange={e => setGreetingLine(e.target.value)}
                placeholder="Happy New Year, {{participantName}}!"
                className="w-full rounded-xl border border-[#d4ddd8] px-3 py-2 text-xs"
              />
            </label>
          </div>

          <label className="block text-xs">
            <span className="mb-1 block font-semibold text-[#2d3c35]">
              Message Body (separate paragraphs with a blank line · tokens: {'{{participantName}}'}, {'{{year}}'}, {'{{brandName}}'}, {'{{timeZone}}'})
            </span>
            <textarea
              rows={5}
              value={bodyText}
              onChange={e => setBodyText(e.target.value)}
              className="w-full rounded-xl border border-[#d4ddd8] px-3 py-2 text-xs leading-relaxed"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs">
              <span className="mb-1 block font-semibold text-[#2d3c35]">Brand / Sender</span>
              <input
                value={brandName}
                onChange={e => setBrandName(e.target.value)}
                className="w-full rounded-xl border border-[#d4ddd8] px-3 py-2 text-xs"
              />
            </label>
            <label className="text-xs">
              <span className="mb-1 block font-semibold text-[#2d3c35]">Badge Label</span>
              <input
                value={badgeText}
                onChange={e => setBadgeText(e.target.value)}
                className="w-full rounded-xl border border-[#d4ddd8] px-3 py-2 text-xs"
              />
            </label>
            <label className="text-xs">
              <span className="mb-1 block font-semibold text-[#2d3c35]">Signature</span>
              <input
                value={signature}
                onChange={e => setSignature(e.target.value)}
                className="w-full rounded-xl border border-[#d4ddd8] px-3 py-2 text-xs"
              />
            </label>
          </div>

          <div className="rounded-xl border border-[#e3e9e5] bg-[#f7faf8] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 font-medium text-[#243830]">
                <input
                  type="checkbox"
                  checked={allowAi}
                  onChange={e => setAllowAi(e.target.checked)}
                />
                Allow optional pre-generated AI personalisation
              </label>
              <button
                type="button"
                disabled={draftingAi}
                onClick={() => void handleAiDraft()}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#21483d]/30 bg-white px-3 py-1 text-[11px] font-semibold text-[#21483d] hover:bg-[#edf3f0]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {draftingAi ? 'Drafting…' : 'Draft with AI (review first)'}
              </button>
            </div>
            <input
              value={aiContext}
              onChange={e => setAiContext(e.target.value)}
              placeholder="Optional theme or community context note for AI drafting…"
              className="mt-2 w-full rounded-lg border border-[#d4ddd8] bg-white px-2.5 py-1.5 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              value={note}
              onChange={e => setNote(e.target.value)}
              placeholder="Version note (optional)"
              className="min-w-[180px] flex-1 rounded-xl border border-[#d4ddd8] px-3 py-2 text-xs"
            />
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#21483d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#18352d]"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving…' : 'Save Goodwill Config'}
            </button>
          </div>
        </div>

        {/* Live Personalized Preview */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#d6c9ab] bg-[#122030] p-5 text-[#fdf9f1] shadow-md">
            <div className="flex items-center justify-between gap-2 pb-3">
              <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#e2bc72]">
                Live Arrival Preview
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  value={previewName}
                  onChange={e => setPreviewName(e.target.value)}
                  className="w-20 rounded-md border border-white/20 bg-white/10 px-2 py-0.5 text-[10px] text-white"
                  aria-label="Preview participant name"
                />
                <input
                  value={previewTz}
                  onChange={e => setPreviewTz(e.target.value)}
                  className="w-24 rounded-md border border-white/20 bg-white/10 px-2 py-0.5 text-[10px] text-white"
                  aria-label="Preview timezone"
                />
              </div>
            </div>
            {previewSnapshot && (
              <div className="space-y-2.5 border-t border-white/10 pt-3">
                <p className="text-[10px] uppercase tracking-[0.18em] text-[#e2bc72]">
                  {previewSnapshot.branding.brandName} · {previewSnapshot.source}
                  {previewSnapshot.fallbackUsed ? ' (fallback)' : ''}
                </p>
                <h4 className="font-serif text-2xl font-semibold text-[#fffaf0]">
                  {previewSnapshot.heading}
                </h4>
                <p className="font-serif text-base italic text-[#f1deb5]">
                  {previewSnapshot.greetingLine}
                </p>
                <div className="space-y-2 text-xs leading-relaxed text-[#dbe3ee]">
                  {previewSnapshot.bodyParagraphs.map((p, idx) => (
                    <p key={idx}>{p}</p>
                  ))}
                </div>
                {previewSnapshot.branding.signature && (
                  <p className="pt-2 font-serif text-sm italic text-[#f1deb5]">
                    {previewSnapshot.branding.signature}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Version History */}
          <div className="rounded-2xl border border-[#dde3df] bg-white p-4">
            <h4 className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#18221e]">
              <History className="h-3.5 w-3.5 text-[#21483d]" />
              Version History (v{selectedEvent.goodwillConfig?.versionNumber || 1})
            </h4>
            {versions.length === 0 ? (
              <p className="mt-2 text-[11px] text-[#6d7c74]">
                Previous versions are archived automatically each time you save.
              </p>
            ) : (
              <div className="mt-2 space-y-2 max-h-48 overflow-y-auto">
                {versions.map(v => (
                  <div
                    key={v.versionId}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#ebf0ed] bg-[#f9fbfa] px-3 py-2 text-[11px]"
                  >
                    <div>
                      <strong className="text-[#18221e]">v{v.versionNumber}</strong> · {v.heading}
                      <div className="text-[10px] text-[#6c7b73]">
                        {v.savedBy} · {new Date(v.savedAt).toLocaleString()}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRestoreVersion(v.versionId)}
                      className="inline-flex items-center gap-1 rounded-full border border-[#d4ddd8] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#21483d] hover:bg-[#edf3f0]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Reminder Templates Editor */}
      <div className="rounded-2xl border border-[#dde3df] bg-white p-5">
        <h4 className="text-sm font-semibold text-[#18221e]">
          Reminder Notification Templates
        </h4>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {milestones.map(m => {
            const entry = reminderTemplates[m] || DEFAULT_REMINDER_TEMPLATES[m];
            return (
              <div key={m} className="rounded-xl border border-[#e5eae7] bg-[#f9fbfa] p-3 text-xs space-y-2">
                <div className="font-bold uppercase tracking-wider text-[10px] text-[#21483d]">
                  {m}
                </div>
                <input
                  value={entry.headline}
                  onChange={e =>
                    setReminderTemplates(prev => ({
                      ...prev,
                      [m]: { ...entry, headline: e.target.value },
                    }))
                  }
                  className="w-full rounded-lg border border-[#d4ddd8] bg-white px-2.5 py-1.5 text-xs"
                  placeholder="Headline"
                />
                <textarea
                  rows={2}
                  value={entry.body}
                  onChange={e =>
                    setReminderTemplates(prev => ({
                      ...prev,
                      [m]: { ...entry, body: e.target.value },
                    }))
                  }
                  className="w-full rounded-lg border border-[#d4ddd8] bg-white px-2.5 py-1.5 text-xs"
                  placeholder="Body"
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function AdminDeliveryMonitorPanel({
  onToast,
}: {
  onToast: (message: string) => void;
}) {
  const [data, setData] = useState<AdminDeliveryMonitorResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [runningTick, setRunningTick] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminDeliveryMonitor();
      setData(res);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not load delivery monitor.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRunScheduler = async () => {
    setRunningTick(true);
    try {
      const res = await triggerAdminSchedulerTick();
      onToast(
        `Scheduler checked ${res.summary?.participantsEvaluated ?? 0} participants: ${res.summary?.remindersCreated ?? 0} reminders, ${res.summary?.celebrationsCreated ?? 0} celebrations.`
      );
      await load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Scheduler run failed.');
    } finally {
      setRunningTick(false);
    }
  };

  const handleRetry = async (id: string) => {
    try {
      await retryAdminNotification(id);
      onToast('Queued notification retry and executed scheduler sweep.');
      await load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Retry failed.');
    }
  };

  if (loading && !data) {
    return (
      <div className="rounded-2xl border border-[#e0e5e2] bg-white p-8 text-center text-xs text-[#5d6c65]">
        Loading real delivery telemetry…
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-serif text-xl font-semibold text-[#18221e]">
            Delivery Monitoring & Scheduler Operations
          </h3>
          <p className="text-xs text-[#5d6c65]">
            Live counts derived strictly from persisted notification, celebration, push subscription, and error records.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={runningTick}
            onClick={() => void handleRunScheduler()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#21483d] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#18352d]"
          >
            <Play className="h-3.5 w-3.5" />
            {runningTick ? 'Processing…' : 'Run Scheduler Now'}
          </button>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#d4ddd8] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#21483d] hover:bg-[#edf3f0]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Delivered Reminders', value: data.counts.deliveredNotifications },
          { label: 'Failed / Retryable', value: data.counts.failedNotifications },
          { label: 'Celebrations Delivered', value: data.counts.totalCelebrations },
          { label: 'Active Push Devices', value: data.counts.activePushSubscriptions },
        ].map(stat => (
          <div key={stat.label} className="rounded-2xl border border-[#dde3df] bg-white p-4">
            <div className="text-[11px] font-medium text-[#63726b]">{stat.label}</div>
            <div className="mt-1 font-serif text-3xl font-semibold text-[#18221e]">{stat.value}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#dfe6e2] bg-[#f7faf8] px-4 py-3 text-xs text-[#2b3c35]">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <CheckCircle2 className="h-4 w-4 text-emerald-700" />
          Scheduler: {data.scheduler.running ? 'Running (15s loop)' : 'Idle'}
        </span>
        <span>·</span>
        <span>Web Push VAPID: {data.pushVapidInfo.configured ? `Ready (${data.pushVapidInfo.source})` : 'Unconfigured'}</span>
        <span>·</span>
        <span>AI Goodwill Drafting: {data.aiConfigured ? 'Configured' : 'Not configured (official fallback active)'}</span>
        {data.scheduler.lastTick && (
          <>
            <span>·</span>
            <span className="inline-flex items-center gap-1 text-[#5c6b64]">
              <Clock className="h-3.5 w-3.5" />
              Last sweep: {new Date(data.scheduler.lastTick.ranAt).toLocaleTimeString()}
            </span>
          </>
        )}
      </div>

      {/* Notifications Table */}
      <div className="rounded-2xl border border-[#dde3df] bg-white p-4">
        <h4 className="mb-3 text-sm font-semibold text-[#18221e]">
          Recent Scheduled Notifications ({data.notifications.length})
        </h4>
        {data.notifications.length === 0 ? (
          <p className="text-xs text-[#6a7971]">No notifications scheduled or sent yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-[#e5eae7] text-[10px] uppercase tracking-wider text-[#5b6a63]">
                <tr>
                  <th className="py-2 pr-3">Milestone</th>
                  <th className="py-2 pr-3">Headline</th>
                  <th className="py-2 pr-3">Timezone</th>
                  <th className="py-2 pr-3">Channel</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef2ef]">
                {data.notifications.map(n => (
                  <tr key={n.id}>
                    <td className="py-2 pr-3 font-mono text-[11px] font-semibold text-[#21483d]">
                      {n.milestone}
                    </td>
                    <td className="py-2 pr-3">
                      <div className="font-medium text-[#18221e]">{n.headline}</div>
                      {n.lastError && <div className="text-[10px] text-red-700">{n.lastError}</div>}
                    </td>
                    <td className="py-2 pr-3 text-[#4d5d55]">{n.participantTimeZone}</td>
                    <td className="py-2 pr-3 text-[#4d5d55]">{n.channel}</td>
                    <td className="py-2 pr-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          n.status === 'delivered' || n.status === 'sent'
                            ? 'bg-emerald-100 text-emerald-800'
                            : n.status === 'failed'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-gray-100 text-gray-700'
                        }`}
                      >
                        {n.status}
                      </span>
                    </td>
                    <td className="py-2">
                      {n.status === 'failed' && (
                        <button
                          type="button"
                          onClick={() => void handleRetry(n.id)}
                          className="rounded-full border border-[#d4ddd8] px-2.5 py-0.5 text-[10px] font-semibold text-[#21483d] hover:bg-[#edf3f0]"
                        >
                          Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Operational Errors */}
      <div className="rounded-2xl border border-[#dde3df] bg-white p-4">
        <h4 className="mb-2 inline-flex items-center gap-1.5 text-sm font-semibold text-[#18221e]">
          <AlertTriangle className="h-4 w-4 text-amber-600" />
          Operational Errors ({data.errors.length})
        </h4>
        {data.errors.length === 0 ? (
          <p className="text-xs text-[#6a7971]">Zero operational errors recorded.</p>
        ) : (
          <div className="space-y-2 max-h-56 overflow-y-auto">
            {data.errors.map(err => (
              <div key={err.id} className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs">
                <div className="font-semibold text-amber-950">
                  [{err.scope}] {err.message}
                </div>
                {err.details && <div className="mt-0.5 text-[11px] text-amber-900">{err.details}</div>}
                <div className="mt-0.5 text-[10px] text-amber-800">
                  {new Date(err.createdAt).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminShareAnalyticsPanel({
  onToast,
}: {
  onToast: (message: string) => void;
}) {
  const [data, setData] = useState<ShareAnalyticsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = getAdminSessionToken();
      if (!token) {
        setError('Administrator sign-in is required to view share analytics.');
        setLoading(false);
        return;
      }
      const snapshot = await fetchShareAdminAnalytics(token);
      setData(snapshot);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not load share analytics.';
      setError(message);
      onToast(message);
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#e0e5e2] bg-white p-8 text-center text-xs text-[#5d6c65]">
        Loading share link attribution analytics…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-6 text-xs text-amber-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>{error || 'Share analytics unavailable.'}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      </div>
    );
  }

  const { totals } = data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-serif text-xl font-semibold text-[#18221e]">
            Share Links &amp; Attribution Analytics
          </h3>
          <p className="text-xs text-[#5d6c65]">
            Live server-verified share link performance, privacy-safe opaque referrer aliases, and blocked or expired attempts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#d4ddd8] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#21483d] hover:bg-[#edf3f0]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-2xl border border-[#dde3df] bg-white p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#5d6c65]">Total Links</div>
          <div className="mt-1 font-serif text-2xl font-semibold text-[#18221e]">{totals.totalLinks}</div>
          <div className="mt-0.5 text-[11px] text-[#6d7d75]">
            {totals.activeLinks} active · {totals.expiredLinks} expired · {totals.revokedLinks} revoked
          </div>
        </div>
        <div className="rounded-2xl border border-[#dde3df] bg-white p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#5d6c65]">Shares &amp; Copies</div>
          <div className="mt-1 font-serif text-2xl font-semibold text-[#18221e]">{totals.generated}</div>
          <div className="mt-0.5 text-[11px] text-[#6d7d75]">
            {totals.copied} copied · {totals.nativeCompleted} native · {totals.initiated} initiated
          </div>
        </div>
        <div className="rounded-2xl border border-[#dde3df] bg-white p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#5d6c65]">Opens &amp; Joins</div>
          <div className="mt-1 font-serif text-2xl font-semibold text-[#18221e]">{totals.opened}</div>
          <div className="mt-0.5 text-[11px] text-[#6d7d75]">
            {totals.attributed} attributed · {totals.registered} registered · {totals.converted} converted
          </div>
        </div>
        <div className="rounded-2xl border border-[#dde3df] bg-white p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#5d6c65]">Blocked Attempts</div>
          <div className="mt-1 font-serif text-2xl font-semibold text-[#18221e]">
            {totals.invalidAttempts + totals.tamperedAttempts + totals.selfReferralBlocks}
          </div>
          <div className="mt-0.5 text-[11px] text-[#6d7d75]">
            {totals.tamperedAttempts} tampered · {totals.invalidAttempts} invalid · {totals.selfReferralBlocks} self-ref
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#dde3df] bg-white p-4">
          <h4 className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-[#18221e]">
            <Link2 className="h-4 w-4 text-[#21483d]" />
            Top Shared Destinations
          </h4>
          {data.topDestinations.length === 0 ? (
            <p className="text-xs text-[#6a7971]">No attributed share links created yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#e5eae7] text-[10px] uppercase tracking-wider text-[#54635c]">
                  <tr>
                    <th className="py-2 pr-3">Destination</th>
                    <th className="py-2 pr-3">Links</th>
                    <th className="py-2 pr-3">Opened</th>
                    <th className="py-2">Joined</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef2ef]">
                  {data.topDestinations.map((dest, idx) => (
                    <tr key={`${dest.destinationType}-${dest.resourceId || 'root'}-${idx}`}>
                      <td className="py-2 pr-3">
                        <div className="font-medium text-[#18221e]">{dest.title || dest.destinationType}</div>
                        <div className="text-[10px] text-[#6d7d75]">
                          {dest.destinationType}
                          {dest.resourceId ? ` · ${dest.resourceId}` : ''}
                        </div>
                      </td>
                      <td className="py-2 pr-3 text-[#3a4a43]">{dest.links}</td>
                      <td className="py-2 pr-3 text-[#3a4a43]">{dest.opened}</td>
                      <td className="py-2 font-semibold text-[#21483d]">{dest.registered + dest.converted}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#dde3df] bg-white p-4">
          <h4 className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-[#18221e]">
            <Users className="h-4 w-4 text-[#21483d]" />
            Top Referrers (Opaque Aliases)
          </h4>
          {data.topReferrers.length === 0 ? (
            <p className="text-xs text-[#6a7971]">No referrer activity recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#e5eae7] text-[10px] uppercase tracking-wider text-[#54635c]">
                  <tr>
                    <th className="py-2 pr-3">Alias</th>
                    <th className="py-2 pr-3">Links</th>
                    <th className="py-2 pr-3">Attributed</th>
                    <th className="py-2">Joined</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef2ef]">
                  {data.topReferrers.map(ref => (
                    <tr key={ref.referrerAlias}>
                      <td className="py-2 pr-3 font-mono text-[11px] text-[#18221e]">{ref.referrerAlias}</td>
                      <td className="py-2 pr-3 text-[#3a4a43]">{ref.links}</td>
                      <td className="py-2 pr-3 text-[#3a4a43]">{ref.attributed}</td>
                      <td className="py-2 font-semibold text-[#21483d]">{ref.registered + ref.converted}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-[#dde3df] bg-white p-4">
        <h4 className="mb-2 inline-flex items-center gap-1.5 text-sm font-semibold text-[#18221e]">
          <ShieldAlert className="h-4 w-4 text-amber-600" />
          Recent Link Validation Issues ({data.recentIssues.length})
        </h4>
        {data.recentIssues.length === 0 ? (
          <p className="text-xs text-[#6a7971]">No expired, revoked, or tampered link attempts recorded.</p>
        ) : (
          <div className="space-y-2 max-h-56 overflow-y-auto">
            {data.recentIssues.map(issue => (
              <div key={issue.id} className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs">
                <div className="font-semibold text-amber-950">
                  {issue.reason.replace(/_/g, ' ')}
                  {issue.shareId ? ` · ${issue.shareId}` : ''}
                </div>
                <div className="mt-0.5 text-[10px] text-amber-800">
                  {issue.destinationType ? `${issue.destinationType} · ` : ''}
                  {new Date(issue.occurredAt).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
