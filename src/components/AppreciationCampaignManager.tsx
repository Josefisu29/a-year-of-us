import { useMemo, useState, type CSSProperties } from 'react';
import {
  Archive, Check, Copy, Download, Eye, Globe, Heart, Link2, LockKeyhole, Plus, QrCode, Search, Trash2, UserPlus, Users
} from 'lucide-react';
import type {
  AppreciationCampaign, CampaignRecipient, CampaignRecipientStatus, HostedLinkEntry, MediaAsset, Person
} from '../data/seed';
import { WRAPPED_TEMPLATES, getWrappedPalette, getWrappedTemplate } from '../data/wrappedTemplates';
import { buildFragmentLink, type PublicWrappedPayload } from '../lib/sharing';
import { buildHostedLinkUrl, publishHostedExperience } from '../lib/hostedLinksClient';
import { getMediaBlob, readFileAsDataUrl } from '../lib/mediaStore';
import { MediaPreview } from './MediaPreview';
import QrCodeModal from './QrCodeModal';
import AiStoryAssistant from './AiStoryAssistant';
import { trackUsageEvent } from '../lib/usageTracker';
import { copyTextSafely } from '../lib/shareEngine';

type Props = {
  campaigns: AppreciationCampaign[];
  people: Person[];
  mediaAssets: MediaAsset[];
  ownerName: string;
  isRegistered: boolean;
  ownerId?: string;
  hostedLinks: HostedLinkEntry[];
  onCampaignsChange: (campaigns: AppreciationCampaign[]) => void;
  onHostedLinkCreated: (link: HostedLinkEntry) => void;
  notify: (message: string) => void;
};

const nowIso = () => new Date().toISOString();
const escapeHtml = (v: string) => v.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));

export default function AppreciationCampaignManager({
  campaigns, people, mediaAssets, ownerName, isRegistered, ownerId,
  hostedLinks, onCampaignsChange, onHostedLinkCreated, notify
}: Props) {
  const [activeCampaignId, setActiveCampaignId] = useState<string>(campaigns[0]?.id || '');
  const [selectedRecipientId, setSelectedRecipientId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [showCreateCampaign, setShowCreateCampaign] = useState(false);
  const [newCampName, setNewCampName] = useState('');
  const [newCampOccasion, setNewCampOccasion] = useState('End of Year Appreciation');
  const [newCampDesc, setNewCampDesc] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualCategory, setManualCategory] = useState('Friends');
  const [manualRelation, setManualRelation] = useState('Friend');
  const [publishPassword, setPublishPassword] = useState('');
  const [retentionDays, setRetentionDays] = useState(14);
  const [publishConsent, setPublishConsent] = useState(false);
  const [busyPublish, setBusyPublish] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [showAi, setShowAi] = useState(false);
  const [qrState, setQrState] = useState<{ title: string; recipient: string; url: string } | null>(null);

  const activeCampaign = campaigns.find(c => c.id === activeCampaignId) || campaigns[0] || null;
  const visualAssets = useMemo(() => mediaAssets.filter(a => a.kind === 'image' || a.kind === 'video'), [mediaAssets]);

  const filteredRecipients = useMemo(() => {
    if (!activeCampaign) return [];
    return activeCampaign.recipients.filter(r => {
      const catOk = categoryFilter === 'All' || r.category === categoryFilter;
      const q = search.trim().toLowerCase();
      const qOk = !q || r.name.toLowerCase().includes(q) || r.relationship.toLowerCase().includes(q) || r.message.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [activeCampaign, categoryFilter, search]);

  const selectedRecipient = activeCampaign?.recipients.find(r => r.id === selectedRecipientId) || filteredRecipients[0] || null;
  const categories = activeCampaign ? ['All', ...Array.from(new Set(activeCampaign.recipients.map(r => r.category).filter(Boolean)))] : ['All'];

  const updateCampaign = (next: AppreciationCampaign) => {
    const stamped = { ...next, updatedAt: nowIso() };
    onCampaignsChange(campaigns.map(c => (c.id === stamped.id ? stamped : c)));
  };

  const updateRecipient = (recipientId: string, patch: Partial<CampaignRecipient>) => {
    if (!activeCampaign) return;
    updateCampaign({
      ...activeCampaign,
      recipients: activeCampaign.recipients.map(r => (r.id === recipientId ? { ...r, ...patch, updatedAt: nowIso() } : r)),
    });
  };

  const createCampaign = () => {
    const name = newCampName.trim();
    if (!name) return notify('Give your appreciation campaign a name.');
    const created: AppreciationCampaign = {
      id: `acamp-${crypto.randomUUID().slice(0, 10)}`,
      name: name.slice(0, 140),
      occasion: newCampOccasion.trim().slice(0, 80) || 'Appreciation',
      year: 2026,
      ownerName: ownerName || 'With gratitude',
      description: newCampDesc.trim().slice(0, 600),
      defaultTemplateId: 'you-made-a-difference',
      defaultTheme: 'warm',
      status: 'active',
      recipients: [],
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    onCampaignsChange([created, ...campaigns]);
    trackUsageEvent('campaignsPublished');
    setActiveCampaignId(created.id);
    setSelectedRecipientId('');
    setNewCampName('');
    setNewCampDesc('');
    setShowCreateCampaign(false);
    notify(`Created campaign “${created.name}”.`);
  };

  const addRecipient = (params: { name: string; relationship: string; category: string; email?: string; personId?: string }) => {
    if (!activeCampaign) return;
    const cleanName = params.name.trim().slice(0, 120);
    if (!cleanName) return notify('Enter a recipient name.');
    const rec: CampaignRecipient = {
      id: `recip-${crypto.randomUUID().slice(0, 10)}`,
      personId: params.personId,
      name: cleanName,
      relationship: params.relationship.trim().slice(0, 80) || 'Friend',
      category: params.category.trim().slice(0, 60) || 'Friends',
      email: params.email,
      openingLine: `Dear ${cleanName}, thank you for making this year brighter.`,
      message: '',
      wishes: 'Wishing you warmth, good health, and joyful moments ahead.',
      signature: activeCampaign.ownerName || ownerName || 'With gratitude',
      templateId: activeCampaign.defaultTemplateId,
      theme: activeCampaign.defaultTheme,
      mediaIds: [],
      status: 'draft',
      updatedAt: nowIso(),
    };
    updateCampaign({ ...activeCampaign, recipients: [rec, ...activeCampaign.recipients] });
    setSelectedRecipientId(rec.id);
    notify(`Added ${cleanName} to ${activeCampaign.name}.`);
  };

  const duplicateRecipient = (rec: CampaignRecipient) => {
    if (!activeCampaign) return;
    const copy: CampaignRecipient = {
      ...rec,
      id: `recip-${crypto.randomUUID().slice(0, 10)}`,
      name: `${rec.name} (Copy)`,
      status: 'draft',
      hostedShareId: undefined,
      fragmentShareUrl: undefined,
      updatedAt: nowIso(),
    };
    updateCampaign({ ...activeCampaign, recipients: [copy, ...activeCampaign.recipients] });
    setSelectedRecipientId(copy.id);
    notify(`Duplicated draft from ${rec.name}.`);
  };

  const deleteRecipient = (rec: CampaignRecipient) => {
    if (!activeCampaign) return;
    updateCampaign({ ...activeCampaign, recipients: activeCampaign.recipients.filter(r => r.id !== rec.id) });
    if (selectedRecipientId === rec.id) setSelectedRecipientId('');
    notify(`Removed ${rec.name} from campaign.`);
  };

  const publishIsolatedHostedLink = async (rec: CampaignRecipient) => {
    if (!activeCampaign) return;
    if (!publishConsent) return notify('Confirm cloud hosting consent before publishing an individual hosted link.');
    if (!rec.message.trim() && !rec.openingLine.trim()) return notify('Write a message before publishing.');
    if (publishPassword && publishPassword.length < 6) return notify('Password must be at least 6 characters.');

    setBusyPublish(true);
    try {
      const selectedMedia = rec.mediaIds
        .map(id => visualAssets.find(a => a.id === id))
        .filter((a): a is MediaAsset => Boolean(a));

      // Strictly isolated payload: contains ONLY this single recipient's message and media
      const entry = await publishHostedExperience({
        storageMode: isRegistered ? 'registered-cloud' : 'guest-cloud',
        ownerId: isRegistered ? ownerId : undefined,
        sourceKind: 'campaign-recipient',
        sourceId: rec.id,
        campaignId: activeCampaign.id,
        campaignRecipientId: rec.id,
        retentionDays,
        password: publishPassword || undefined,
        consentAccepted: true,
        mediaAssets: selectedMedia,
        payload: {
          kind: 'hosted-campaign-recipient',
          version: 1,
          title: `${activeCampaign.occasion} · For ${rec.name}`,
          ownerName: rec.signature || activeCampaign.ownerName || ownerName || 'Someone who appreciates you',
          recipient: rec.name,
          year: activeCampaign.year,
          theme: rec.theme,
          templateId: rec.templateId,
          story: {
            openingLine: rec.openingLine,
            message: rec.message,
            wishes: rec.wishes,
            signature: rec.signature,
          },
          mediaIds: selectedMedia.map(m => m.id),
        },
      });
      onHostedLinkCreated(entry);
      trackUsageEvent('hostedLinksPublished');
      trackUsageEvent('wrapsShared');
      updateRecipient(rec.id, {
        status: 'published',
        hostedShareId: entry.shareId,
        passwordProtected: entry.passwordProtected,
      });
      setPublishPassword('');
      notify(`Published isolated hosted link for ${rec.name}. No other campaign recipients are exposed.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not publish hosted link.');
    } finally {
      setBusyPublish(false);
    }
  };

  const createLocalFragmentLink = async (rec: CampaignRecipient) => {
    if (!activeCampaign) return;
    const payload: PublicWrappedPayload = {
      kind: 'public-wrapped',
      version: 1,
      year: activeCampaign.year,
      title: `For ${rec.name}`,
      ownerName: rec.signature || activeCampaign.ownerName || ownerName || 'With gratitude',
      recipient: rec.name,
      experienceType: 'appreciation',
      templateId: rec.templateId,
      theme: rec.theme,
      intro: rec.openingLine,
      highlights: '',
      achievements: '',
      lessons: '',
      gratitude: rec.message,
      wishes: rec.wishes,
      people: [rec.name],
      publishedAt: nowIso(),
    };
    const url = buildFragmentLink('share', payload as unknown as Record<string, unknown>);
    updateRecipient(rec.id, { fragmentShareUrl: url, status: rec.status === 'draft' ? 'ready' : rec.status });
    const copied = await copyTextSafely(url);
    if (copied.ok) {
      notify(`Text-only link copied for ${rec.name}.`);
    } else {
      notify(`Text-only link generated for ${rec.name}.`);
    }
  };

  const downloadRecipientKeepsake = async (rec: CampaignRecipient) => {
    if (!activeCampaign) return;
    const palette = getWrappedPalette(rec.theme);
    const mediaBlocks: string[] = [];
    for (const id of rec.mediaIds) {
      const asset = visualAssets.find(a => a.id === id);
      if (!asset) continue;
      const blob = await getMediaBlob(asset.id);
      if (!blob || blob.size > 15 * 1024 * 1024) continue;
      const dataUrl = await readFileAsDataUrl(blob);
      mediaBlocks.push(
        asset.kind === 'video'
          ? `<video controls playsinline src="${dataUrl}" style="width:100%;max-height:420px;border-radius:14px;margin:14px 0"></video>`
          : `<img src="${dataUrl}" alt="${escapeHtml(asset.caption || asset.name)}" style="width:100%;max-height:420px;object-fit:contain;border-radius:14px;margin:14px 0"/>`
      );
    }
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>For ${escapeHtml(rec.name)} · A Year of Us</title><style>body{margin:0;background:${palette.background};color:${palette.foreground};font:16px/1.75 Inter,system-ui,sans-serif;padding:28px}.card{max-width:740px;margin:auto;padding:40px;border-radius:22px;border:1px solid ${palette.accent}55}h1{font:600 40px/1.15 Georgia,serif;margin:14px 0}.eyebrow{font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:${palette.accent};font-weight:700}p{white-space:pre-wrap}footer{margin-top:28px;color:${palette.accent};font-size:12px;letter-spacing:.12em}</style></head><body><main class="card"><div class="eyebrow">A YEAR OF US · ${escapeHtml(activeCampaign.occasion)}</div><h1>For ${escapeHtml(rec.name)}</h1><p><strong>${escapeHtml(rec.openingLine)}</strong></p>${mediaBlocks.join('')}<p>${escapeHtml(rec.message)}</p><p>${escapeHtml(rec.wishes)}</p><footer>${escapeHtml(rec.signature)} · A YEAR OF US</footer></main></body></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `appreciation-for-${rec.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.html`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    notify(`Downloaded standalone HTML keepsake for ${rec.name}.`);
  };

  const exportRecipientsCsv = () => {
    if (!activeCampaign) return;
    const rows = [
      ['Name', 'Relationship', 'Category', 'Status', 'Template', 'Hosted Link'],
      ...activeCampaign.recipients.map(r => [
        r.name,
        r.relationship,
        r.category,
        r.status,
        r.templateId,
        r.hostedShareId ? buildHostedLinkUrl(r.hostedShareId) : '',
      ]),
    ];
    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeCampaign.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-recipients.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    notify('Recipient summary CSV exported.');
  };

  return (
    <section className="feature-module campaign-manager-module">
      <div className="module-heading">
        <div>
          <span className="eyebrow-small">INDIVIDUAL RECIPIENT EXPERIENCES</span>
          <h2>My Appreciation Campaigns</h2>
          <p>Create personal appreciation stories for multiple people inside one organised campaign. Every recipient receives their own isolated link, custom message, and selected memories.</p>
        </div>
        <div className="button-row">
          {activeCampaign && (
            <button type="button" className="btn btn-outline" onClick={exportRecipientsCsv}>
              <Download size={14} /> Export CSV
            </button>
          )}
          <button type="button" className="btn btn-dark" onClick={() => setShowCreateCampaign(v => !v)}>
            <Plus size={15} /> {showCreateCampaign ? 'Close' : 'New campaign'}
          </button>
        </div>
      </div>

      {showCreateCampaign && (
        <div className="feature-editor">
          <div className="form-grid">
            <label>
              Campaign name
              <input value={newCampName} maxLength={140} onChange={e => setNewCampName(e.target.value)} placeholder="e.g. 2026 Thank You Notes" />
            </label>
            <label>
              Occasion
              <input value={newCampOccasion} maxLength={80} onChange={e => setNewCampOccasion(e.target.value)} placeholder="End of Year, Birthday, Wedding, Client Appreciation" />
            </label>
          </div>
          <label>
            Campaign notes (private — not shown to recipients)
            <textarea rows={2} value={newCampDesc} maxLength={600} onChange={e => setNewCampDesc(e.target.value)} placeholder="Who is this campaign for?" />
          </label>
          <div className="button-row">
            <button type="button" className="btn btn-dark" onClick={createCampaign}>Create campaign</button>
            <button type="button" className="btn btn-outline" onClick={() => setShowCreateCampaign(false)}>Cancel</button>
          </div>
        </div>
      )}

      {campaigns.length > 0 && activeCampaign ? (
        <>
          <div className="campaign-tabs-bar">
            {campaigns.map(c => (
              <button
                type="button"
                key={c.id}
                className={`campaign-tab-btn ${c.id === activeCampaign.id ? 'active' : ''}`}
                onClick={() => { setActiveCampaignId(c.id); setSelectedRecipientId(''); }}
              >
                <strong>{c.name}</strong>
                <span>{c.recipients.length} people · {c.status}</span>
              </button>
            ))}
          </div>

          <div className="campaign-overview-strip">
            <div>
              <strong>{activeCampaign.name}</strong>
              <small>{activeCampaign.occasion} · {activeCampaign.recipients.filter(r => r.status === 'published' || r.status === 'shared').length} published · {activeCampaign.recipients.filter(r => r.status === 'draft').length} draft</small>
            </div>
            <div className="button-row">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => updateCampaign({ ...activeCampaign, status: activeCampaign.status === 'archived' ? 'active' : 'archived' })}
              >
                <Archive size={14} /> {activeCampaign.status === 'archived' ? 'Unarchive' : 'Archive'}
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  const rest = campaigns.filter(c => c.id !== activeCampaign.id);
                  onCampaignsChange(rest);
                  setActiveCampaignId(rest[0]?.id || '');
                  notify(`Deleted campaign “${activeCampaign.name}”.`);
                }}
              >
                <Trash2 size={14} /> Delete
              </button>
            </div>
          </div>

          <div className="campaign-workspace-grid">
            {/* LEFT: Recipient list + quick add from My People */}
            <aside className="campaign-recipients-sidebar">
              <div className="campaign-add-box">
                <strong><UserPlus size={14} /> Add recipient</strong>
                <div className="campaign-add-form">
                  <input value={manualName} onChange={e => setManualName(e.target.value)} placeholder="Person's name" />
                  <div className="campaign-add-row">
                    <input value={manualRelation} onChange={e => setManualRelation(e.target.value)} placeholder="Relationship" />
                    <select value={manualCategory} onChange={e => setManualCategory(e.target.value)} aria-label="Recipient category">
                      {['Friends', 'Family', 'Partner', 'Colleagues', 'Clients', 'Mentors'].map(cat => <option key={cat}>{cat}</option>)}
                    </select>
                  </div>
                  <button
                    type="button"
                    className="btn btn-dark"
                    onClick={() => {
                      addRecipient({ name: manualName, relationship: manualRelation, category: manualCategory });
                      setManualName('');
                    }}
                  >
                    <Plus size={14} /> Add person
                  </button>
                </div>

                {people.length > 0 && (
                  <div className="campaign-people-import">
                    <small>Or pick from My People:</small>
                    <div className="campaign-people-chips">
                      {people.slice(0, 12).map(p => {
                        const already = activeCampaign.recipients.some(r => r.personId === p.id || r.name.toLowerCase() === p.name.toLowerCase());
                        return (
                          <button
                            type="button"
                            key={p.id}
                            disabled={already}
                            onClick={() => addRecipient({ name: p.name, relationship: p.role || 'Friend', category: p.group || 'Friends', email: p.email, personId: p.id })}
                          >
                            {already ? <Check size={11} /> : <Plus size={11} />} {p.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="campaign-search-bar">
                <label className="module-search">
                  <Search size={14} />
                  <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Filter recipients…" />
                </label>
                <div className="campaign-cat-chips">
                  {categories.map(cat => (
                    <button type="button" key={cat} className={categoryFilter === cat ? 'selected' : ''} onClick={() => setCategoryFilter(cat)}>
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="campaign-recipient-list">
                {filteredRecipients.map(r => (
                  <button
                    type="button"
                    key={r.id}
                    className={`campaign-recipient-item ${selectedRecipient?.id === r.id ? 'active' : ''}`}
                    onClick={() => setSelectedRecipientId(r.id)}
                  >
                    <div>
                      <strong>{r.name}</strong>
                      <small>{r.relationship} · {r.category}</small>
                    </div>
                    <span className={`recip-status-pill status-${r.status}`}>{r.status}</span>
                  </button>
                ))}
                {!filteredRecipients.length && <p className="field-hint">No recipients added yet.</p>}
              </div>
            </aside>

            {/* RIGHT: Selected recipient editor & isolated sharing */}
            <div className="campaign-recipient-editor">
              {selectedRecipient ? (
                <>
                  <div className="campaign-editor-head">
                    <div>
                      <span className="eyebrow-small">PERSONAL EXPERIENCE FOR {selectedRecipient.name.toUpperCase()}</span>
                      <h3>{selectedRecipient.name}</h3>
                      <small>Status tracked honestly as Draft / Ready / Published / Shared / Archived (no fabricated open tracking).</small>
                    </div>
                    <div className="button-row">
                      <select
                        aria-label="Recipient status"
                        value={selectedRecipient.status}
                        onChange={e => updateRecipient(selectedRecipient.id, { status: e.target.value as CampaignRecipientStatus })}
                      >
                        <option value="draft">Draft</option>
                        <option value="ready">Ready</option>
                        <option value="published">Published</option>
                        <option value="shared">Shared</option>
                        <option value="archived">Archived</option>
                      </select>
                      <button type="button" className="btn btn-outline" onClick={() => setShowPreview(v => !v)}>
                        <Eye size={14} /> {showPreview ? 'Edit' : 'Preview'}
                      </button>
                      <button type="button" className="btn btn-outline" onClick={() => duplicateRecipient(selectedRecipient)}>
                        <Copy size={14} /> Duplicate
                      </button>
                      <button type="button" className="icon-button" aria-label={`Delete ${selectedRecipient.name}`} onClick={() => deleteRecipient(selectedRecipient)}>
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  {showPreview ? (
                    <div
                      className="campaign-recipient-preview-card"
                      style={{
                        '--preview-bg': getWrappedPalette(selectedRecipient.theme).background,
                        '--preview-fg': getWrappedPalette(selectedRecipient.theme).foreground,
                        '--preview-accent': getWrappedPalette(selectedRecipient.theme).accent,
                      } as CSSProperties}
                    >
                      <span>A YEAR OF US · {activeCampaign.occasion.toUpperCase()}</span>
                      <h4>For {selectedRecipient.name}</h4>
                      <p className="preview-opening">{selectedRecipient.openingLine}</p>
                      <p>{selectedRecipient.message || 'Write a personal message to preview it here.'}</p>
                      <p className="preview-wishes">{selectedRecipient.wishes}</p>
                      <small>{selectedRecipient.signature} · Template: {getWrappedTemplate(selectedRecipient.templateId).name}</small>
                    </div>
                  ) : (
                    <div className="campaign-form-body">
                      <div className="form-grid">
                        <label>
                          Recipient name
                          <input value={selectedRecipient.name} onChange={e => updateRecipient(selectedRecipient.id, { name: e.target.value })} />
                        </label>
                        <label>
                          Relationship
                          <input value={selectedRecipient.relationship} onChange={e => updateRecipient(selectedRecipient.id, { relationship: e.target.value })} />
                        </label>
                        <label>
                          Template
                          <select value={selectedRecipient.templateId} onChange={e => updateRecipient(selectedRecipient.id, { templateId: e.target.value })}>
                            {WRAPPED_TEMPLATES.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                          </select>
                        </label>
                        <label>
                          Visual theme
                          <select value={selectedRecipient.theme} onChange={e => updateRecipient(selectedRecipient.id, { theme: e.target.value as CampaignRecipient['theme'] })}>
                            <option value="warm">Our Little Moments (Warm)</option>
                            <option value="midnight">Midnight Memories</option>
                            <option value="celebration">The Celebration</option>
                          </select>
                        </label>
                      </div>

                      <label>
                        Personal opening line
                        <input value={selectedRecipient.openingLine} maxLength={500} onChange={e => updateRecipient(selectedRecipient.id, { openingLine: e.target.value })} />
                      </label>
                      <label>
                        Personal appreciation message
                        <textarea rows={4} value={selectedRecipient.message} maxLength={5000} placeholder={`Write what ${selectedRecipient.name} meant to your year…`} onChange={e => updateRecipient(selectedRecipient.id, { message: e.target.value })} />
                      </label>
                      <div className="form-grid">
                        <label>
                          Wishes ahead
                          <input value={selectedRecipient.wishes} maxLength={1500} onChange={e => updateRecipient(selectedRecipient.id, { wishes: e.target.value })} />
                        </label>
                        <label>
                          Closing signature
                          <input value={selectedRecipient.signature} maxLength={160} onChange={e => updateRecipient(selectedRecipient.id, { signature: e.target.value })} />
                        </label>
                      </div>

                      <div className="campaign-ai-toggle-row">
                        <button type="button" className="btn btn-outline" onClick={() => setShowAi(v => !v)}>
                          {showAi ? 'Hide AI Writing Assistant' : 'Open AI Writing Assistant for this recipient'}
                        </button>
                      </div>

                      {showAi && (
                        <AiStoryAssistant
                          fields={[
                            { id: 'openingLine', label: 'Opening line', value: selectedRecipient.openingLine },
                            { id: 'message', label: 'Personal message', value: selectedRecipient.message },
                            { id: 'wishes', label: 'Wishes ahead', value: selectedRecipient.wishes },
                          ]}
                          context={{
                            title: activeCampaign.name,
                            ownerName: selectedRecipient.signature,
                            recipient: selectedRecipient.name,
                            year: activeCampaign.year,
                          }}
                          onApply={(fieldId, text) => updateRecipient(selectedRecipient.id, { [fieldId]: text })}
                          notify={notify}
                        />
                      )}

                      <div className="campaign-media-picker">
                        <strong>Selected memories for {selectedRecipient.name} ({selectedRecipient.mediaIds.length})</strong>
                        {visualAssets.length ? (
                          <div className="campaign-media-grid">
                            {visualAssets.slice(0, 16).map(asset => {
                              const picked = selectedRecipient.mediaIds.includes(asset.id);
                              return (
                                <button
                                  type="button"
                                  key={asset.id}
                                  className={`campaign-media-tile ${picked ? 'selected' : ''}`}
                                  onClick={() =>
                                    updateRecipient(selectedRecipient.id, {
                                      mediaIds: picked
                                        ? selectedRecipient.mediaIds.filter(id => id !== asset.id)
                                        : [...selectedRecipient.mediaIds, asset.id],
                                    })
                                  }
                                >
                                  <MediaPreview asset={asset} className="campaign-media-thumb" objectFit="cover" />
                                  <span>{asset.name}</span>
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="field-hint">Upload photos or videos in Memory Library or Wrapped Studio to include them here.</p>
                        )}
                      </div>

                      <div className="campaign-publish-card">
                        <h4><Globe size={15} /> Isolated Recipient Sharing & QR Code</h4>
                        <p>Publish a private hosted link that includes ONLY {selectedRecipient.name}’s story and selected photos/videos, with optional server-side password protection and revocation.</p>

                        <div className="form-grid">
                          <label>
                            Optional password (min 6 chars)
                            <input type="password" value={publishPassword} onChange={e => setPublishPassword(e.target.value)} placeholder="Leave blank for open link" />
                          </label>
                          <label>
                            Retention period (days)
                            <select value={retentionDays} onChange={e => setRetentionDays(Number(e.target.value))}>
                              <option value={7}>7 days</option>
                              <option value={14}>14 days</option>
                              <option value={30}>30 days</option>
                            </select>
                          </label>
                        </div>
                        <label className="ai-consent-box">
                          <input type="checkbox" checked={publishConsent} onChange={e => setPublishConsent(e.target.checked)} />
                          <span>I consent to uploading {selectedRecipient.name}’s message and {selectedRecipient.mediaIds.length} selected media file(s) to the hosted link service.</span>
                        </label>

                        <div className="button-row">
                          <button type="button" className="btn btn-dark" disabled={busyPublish} onClick={() => void publishIsolatedHostedLink(selectedRecipient)}>
                            <LockKeyhole size={14} /> {busyPublish ? 'Publishing…' : 'Publish isolated hosted link'}
                          </button>
                          <button type="button" className="btn btn-outline" onClick={() => void createLocalFragmentLink(selectedRecipient)}>
                            <Link2 size={14} /> Text-only link
                          </button>
                          <button type="button" className="btn btn-outline" onClick={() => void downloadRecipientKeepsake(selectedRecipient)}>
                            <Download size={14} /> HTML keepsake
                          </button>
                        </div>

                        {selectedRecipient.hostedShareId && (() => {
                          const hostedUrl = buildHostedLinkUrl(selectedRecipient.hostedShareId);
                          const linkRec = hostedLinks.find(l => l.shareId === selectedRecipient.hostedShareId);
                          return (
                            <div className="campaign-published-box">
                              <div>
                                <strong>Active Hosted Link ({linkRec?.status || 'published'})</strong>
                                <code>{hostedUrl}</code>
                              </div>
                              <div className="button-row">
                                <button
                                  type="button"
                                  className="btn btn-outline"
                                  onClick={() => {
                                    void navigator.clipboard?.writeText(hostedUrl);
                                    updateRecipient(selectedRecipient.id, { status: 'shared' });
                                    notify(`Copied link and marked ${selectedRecipient.name} as Shared.`);
                                  }}
                                >
                                  <Copy size={13} /> Copy & mark shared
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-outline"
                                  onClick={() => setQrState({ title: `For ${selectedRecipient.name}`, recipient: selectedRecipient.name, url: hostedUrl })}
                                >
                                  <QrCode size={13} /> QR Code
                                </button>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="module-empty">
                  <Users size={26} />
                  <h3>Select or add a recipient</h3>
                  <p>Pick someone from My People or add a new name on the left to craft their personalised appreciation experience.</p>
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="module-empty">
          <Heart size={28} />
          <h3>No appreciation campaigns yet</h3>
          <p>Start a campaign to prepare individual thank-you stories, holiday notes, or milestone messages for each important person in your life.</p>
          <button type="button" className="btn btn-dark" onClick={() => setShowCreateCampaign(true)}>
            <Plus size={15} /> Create your first campaign
          </button>
        </div>
      )}

      <QrCodeModal
        open={Boolean(qrState)}
        title={qrState?.title || 'Appreciation Keepsake'}
        recipient={qrState?.recipient}
        url={qrState?.url || ''}
        onClose={() => setQrState(null)}
        notify={notify}
      />
    </section>
  );
}
