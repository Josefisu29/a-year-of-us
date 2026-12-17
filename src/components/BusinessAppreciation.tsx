import { useEffect, useMemo, useRef, useState } from 'react';
import { BriefcaseBusiness, Check, CheckCheck, Download, FileSpreadsheet, Plus, Send, Trash2, Upload } from 'lucide-react';
import type { BusinessRecipient, Campaign } from '../data/seed';

type Props = {
  campaigns: Campaign[];
  onChange: (items: Campaign[]) => void;
  notify: (message: string) => void;
  focusCampaignId?: string;
};

const uid = () => `campaign-${crypto.randomUUID()}`;
const safe = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
const slug = (value: string) => value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) || 'campaign';
const download = (name: string, blob: Blob) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
};

function parseCsv(input: string): string[][] {
  if (input.length > 3_000_000) throw new Error('CSV file is too large.');
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '"') {
      if (quoted && input[i + 1] === '"') { value += '"'; i++; } else quoted = !quoted;
    } else if (ch === ',' && !quoted) {
      row.push(value.trim());
      value = '';
    } else if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && input[i + 1] === '\n') i++;
      row.push(value.trim());
      if (row.some(cell => cell.length)) rows.push(row);
      row = [];
      value = '';
    } else value += ch;
  }
  if (quoted) throw new Error('CSV has an unclosed quoted field.');
  row.push(value.trim());
  if (row.some(cell => cell.length)) rows.push(row);
  return rows;
}

export default function BusinessAppreciation({ campaigns, onChange, notify, focusCampaignId }: Props) {
  const [activeId, setActiveId] = useState('');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAudience, setNewAudience] = useState('Customers');
  const [newBrandName, setNewBrandName] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [recipientGroup, setRecipientGroup] = useState('Customers');
  const [search, setSearch] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusCampaignId && campaigns.some(c => c.id === focusCampaignId)) {
      setActiveId(focusCampaignId);
    }
  }, [focusCampaignId, campaigns]);

  const active = campaigns.find(item => item.id === activeId) || null;
  const filtered = useMemo(
    () =>
      campaigns
        .filter(item => (item.name + ' ' + item.audience + ' ' + (item.brandName || '')).toLowerCase().includes(search.toLowerCase()))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [campaigns, search]
  );

  const createCampaign = () => {
    if (!newName.trim()) return notify('Enter a campaign name.');
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const item: Campaign = {
      id: uid(),
      name: newName.trim().slice(0, 160),
      audience: newAudience,
      recipients: 0,
      status: 'Draft',
      date: today,
      theme: 'evergreen',
      demo: false,
      recipientsList: [],
      messageTemplate: '',
      brandName: newBrandName.trim(),
      approvalNotes: '',
    };
    onChange([item, ...campaigns]);
    setActiveId(item.id);
    setCreating(false);
    setNewName('');
    setNewBrandName('');
    notify('Campaign created as a local draft.');
  };

  const update = (patch: Partial<Campaign>) => {
    if (!active) return;
    const next = { ...active, ...patch };
    next.recipients = next.recipientsList?.length || 0;
    onChange(campaigns.map(item => (item.id === active.id ? next : item)));
  };

  const addRecipient = () => {
    if (!active || !recipientName.trim()) return notify('Enter the recipient name.');
    if (recipientEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) return notify('Enter a valid email address or leave it blank.');
    if (active.recipientsList?.some(item => recipientEmail && item.email.toLowerCase() === recipientEmail.toLowerCase())) {
      return notify('This email already exists in the list.');
    }
    const item: BusinessRecipient = {
      id: `recipient-${crypto.randomUUID()}`,
      name: recipientName.trim().slice(0, 100),
      email: recipientEmail.trim().slice(0, 180),
      group: recipientGroup,
      approved: false,
    };
    update({ recipientsList: [...(active.recipientsList || []), item] });
    setRecipientName('');
    setRecipientEmail('');
  };

  const approveAllRecipients = () => {
    if (!active || !(active.recipientsList || []).length) return;
    update({ recipientsList: (active.recipientsList || []).map(r => ({ ...r, approved: true })) });
    notify('All recipients marked approved.');
  };

  const importRecipients = async (file?: File) => {
    if (!file || !active) return;
    if (file.size > 3 * 1024 * 1024) return notify('Recipient CSV must be smaller than 3 MB.');
    try {
      const rows = parseCsv(await file.text());
      if (rows.length < 2) throw new Error('CSV must contain a header row and at least one recipient.');
      const headers = rows[0].map(value => value.toLowerCase());
      const nameIndex = headers.findIndex(value => ['name', 'full name', 'recipient'].includes(value));
      const emailIndex = headers.findIndex(value => ['email', 'email address'].includes(value));
      const groupIndex = headers.findIndex(value => ['group', 'audience', 'category'].includes(value));
      if (nameIndex < 0) throw new Error('CSV needs a Name column. An Email column is recommended.');
      const known = new Set((active.recipientsList || []).map(item => item.email.toLowerCase()).filter(Boolean));
      const imported: BusinessRecipient[] = [];
      for (const row of rows.slice(1, 5001)) {
        const rName = row[nameIndex] || '';
        const email = emailIndex >= 0 ? row[emailIndex] || '' : '';
        if (!rName.trim()) continue;
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;
        if (email && known.has(email.toLowerCase())) continue;
        if (email) known.add(email.toLowerCase());
        imported.push({
          id: `recipient-${crypto.randomUUID()}`,
          name: rName.trim().slice(0, 100),
          email: email.trim().slice(0, 180),
          group: groupIndex >= 0 ? (row[groupIndex] || active.audience).slice(0, 80) : active.audience,
          approved: false,
        });
      }
      update({ recipientsList: [...(active.recipientsList || []), ...imported] });
      notify(`${imported.length} recipient(s) imported. Duplicate email addresses and malformed rows were skipped.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not import this recipient list.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const exportCsv = () => {
    if (!active) return;
    const formulaSafe = (value: string) => (/^[\s]*[=+@\-\t\r]/.test(value) ? `'${value}` : value);
    const rows = [
      ['Name', 'Email', 'Group', 'Approved'],
      ...(active.recipientsList || []).map(item => [item.name, item.email, item.group, String(item.approved)]),
    ];
    const csv = rows.map(row => row.map(cell => `"${formulaSafe(String(cell)).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    download(`${slug(active.name)}-recipients.csv`, new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    notify('Recipient list exported as CSV.');
  };

  const markApproval = () => {
    if (!active) return;
    if (!(active.recipientsList || []).length) return notify('Add recipients before requesting approval.');
    if (!active.messageTemplate?.trim()) return notify('Write the campaign message before approval.');
    const invalid = (active.recipientsList || []).some(item => !item.approved);
    update({
      status: 'Ready for review',
      approvalNotes: (active.approvalNotes || '').trim() || (invalid ? 'Recipient approval is pending for some rows.' : 'Draft ready for owner review.'),
    });
    notify('Campaign moved to the local approval queue. No message has been sent.');
  };

  const approve = () => {
    if (!active) return;
    const recipients = active.recipientsList || [];
    if (!recipients.length) return notify('Add recipients before approving this campaign.');
    if (!active.messageTemplate?.trim()) return notify('Write the campaign message before approval.');
    if (recipients.some(item => !item.approved)) return notify('Review and approve every recipient before approving the campaign.');
    update({ status: 'Approved for export' });
    notify('Campaign approved for export on this device. It has not been delivered.');
  };

  const exportCampaign = () => {
    if (!active) return;
    if (active.status !== 'Approved for export') return notify('Approve the campaign locally before exporting its communications.');
    const recipients = (active.recipientsList || []).filter(item => item.approved);
    if (!recipients.length) return notify('There are no approved recipients to export.');
    const cards = recipients
      .map(item => {
        const body = (active.messageTemplate || '')
          .replace(/\{\{\s*name\s*\}\}/gi, item.name)
          .replace(/\{\{\s*email\s*\}\}/gi, item.email)
          .replace(/\{\{\s*business\s*\}\}/gi, active.brandName || 'Our team');
        return `<article><small>${safe(active.audience)} · ${safe(item.group)}</small><h2>For ${safe(item.name)}</h2><p>${safe(body)}</p><footer>${safe(active.brandName || 'A Year of Us')}</footer></article>`;
      })
      .join('');
    const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(active.name)}</title><style>body{margin:0;padding:24px;background:#f2f0e9;color:#2d3b32;font:16px/1.7 system-ui}.wrap{max-width:900px;margin:auto}article{padding:30px;margin:16px 0;border:1px solid #e5e0d5;border-radius:12px;background:#fffefa;break-inside:avoid}h1,h2{font-family:Georgia,serif;font-weight:500}p{white-space:pre-wrap}footer{margin-top:28px;color:#9a855e;font-size:12px}@media print{article{break-inside:avoid}}</style><main class="wrap"><h1>${safe(active.name)}</h1><p>${recipients.length} approved recipient communications · Exported ${new Date().toLocaleString()}</p>${cards}</main></html>`;
    download(`${slug(active.name)}-communications.html`, new Blob([html], { type: 'text/html;charset=utf-8' }));
    notify(`${recipients.length} personalised communications exported as HTML. No emails were sent.`);
  };

  const deleteCampaign = () => {
    if (!active) return;
    onChange(campaigns.filter(item => item.id !== active.id));
    setActiveId('');
    notify(`Deleted campaign “${active.name}”.`);
  };

  return (
    <section className="feature-module business-appreciation-module">
      <div className="module-heading">
        <div>
          <span className="eyebrow-small">RECOGNITION, WITH INTENTION</span>
          <h2>Business Appreciation</h2>
          <p>Prepare thoughtful recipient lists, personalise every message and keep a clear local approval trail.</p>
        </div>
        <button className="btn btn-dark" onClick={() => setCreating(value => !value)}>
          <Plus size={15} /> New campaign
        </button>
      </div>
      {creating && (
        <div className="feature-editor">
          <div className="form-grid">
            <label>
              Campaign name
              <input value={newName} onChange={event => setNewName(event.target.value)} placeholder="Year-end customer appreciation" />
            </label>
            <label>
              Audience
              <select value={newAudience} onChange={event => setNewAudience(event.target.value)}>
                {['Customers', 'Employees', 'Partners', 'Suppliers', 'Community', 'Alumni', 'Other'].map(item => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label>
              Brand / organisation
              <input value={newBrandName} onChange={event => setNewBrandName(event.target.value)} placeholder="The TechSpace" />
            </label>
          </div>
          <div className="button-row">
            <button className="btn btn-dark" onClick={createCampaign}>Create campaign draft</button>
            <button className="btn btn-outline" onClick={() => setCreating(false)}>Cancel</button>
          </div>
        </div>
      )}
      <div className="business-campaign-layout">
        <aside className="business-campaign-list">
          <label className="module-search">
            <BriefcaseBusiness size={14} />
            <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search campaigns" />
          </label>
          {filtered.map(item => (
            <button
              key={item.id}
              className={`business-campaign-choice ${activeId === item.id ? 'selected' : ''}`}
              onClick={() => setActiveId(item.id)}
            >
              <strong>{item.name}</strong>
              <small>{item.audience} · {item.recipientsList?.length || 0} recipients</small>
              <span>{item.status}</span>
            </button>
          ))}
          {!filtered.length && <p className="field-hint">Your campaigns will appear here.</p>}
        </aside>
        {active && (
          <div className="business-campaign-detail">
            <div className="row-between">
              <div>
                <span className="eyebrow-small">LOCAL CAMPAIGN WORKSPACE</span>
                <h3>{active.name}</h3>
                <span className="campaign-state">{active.status}</span>
              </div>
              <button className="icon-button" onClick={deleteCampaign} aria-label="Delete campaign">
                <Trash2 size={15} />
              </button>
            </div>
            <div className="feature-editor">
              <div className="form-grid">
                <label>
                  Brand name
                  <input value={active.brandName || ''} onChange={event => update({ brandName: event.target.value })} />
                </label>
                <label>
                  Audience
                  <select value={active.audience} onChange={event => update({ audience: event.target.value })}>
                    {['Customers', 'Employees', 'Partners', 'Suppliers', 'Community', 'Alumni', 'Other'].map(item => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Personalised message template
                <textarea
                  rows={7}
                  value={active.messageTemplate ?? ''}
                  onChange={event => update({ messageTemplate: event.target.value })}
                  placeholder="Hello {{name}}, thank you from {{business}}..."
                />
              </label>
              <p className="field-hint">
                Personalisation tokens: <code>{'{{name}}'}</code>, <code>{'{{email}}'}</code> and <code>{'{{business}}'}</code>.
              </p>
              <label>
                Approval notes
                <textarea
                  rows={2}
                  value={active.approvalNotes ?? ''}
                  onChange={event => update({ approvalNotes: event.target.value })}
                  placeholder="Internal review notes"
                />
              </label>
            </div>
            <div className="business-recipient-tools">
              <div>
                <h4>Recipients <span>{active.recipientsList?.length || 0}</span></h4>
                <p>Recipient data stays in your workspace.</p>
              </div>
              <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={event => void importRecipients(event.target.files?.[0])} />
              <div className="button-row">
                {(active.recipientsList?.length || 0) > 0 && (
                  <button className="btn btn-outline" onClick={approveAllRecipients}>
                    <CheckCheck size={14} /> Approve all
                  </button>
                )}
                <button className="btn btn-outline" onClick={() => fileRef.current?.click()}>
                  <Upload size={14} /> Import CSV
                </button>
                <button className="btn btn-outline" onClick={exportCsv}>
                  <FileSpreadsheet size={14} /> Export CSV
                </button>
              </div>
            </div>
            <div className="form-grid">
              <label>
                Recipient name
                <input value={recipientName} onChange={event => setRecipientName(event.target.value)} placeholder="Full name" />
              </label>
              <label>
                Email
                <input value={recipientEmail} onChange={event => setRecipientEmail(event.target.value)} placeholder="name@example.com" />
              </label>
              <label>
                Group
                <input value={recipientGroup} onChange={event => setRecipientGroup(event.target.value)} placeholder="Customer / partner" />
              </label>
            </div>
            <button className="btn btn-outline" onClick={addRecipient}>
              <Plus size={14} /> Add recipient
            </button>
            <div className="recipient-table">
              {(active.recipientsList || []).map(recipient => (
                <div key={recipient.id}>
                  <span>
                    <strong>{recipient.name}</strong>
                    <small>{recipient.email || 'No email'} · {recipient.group}</small>
                  </span>
                  <label>
                    <input
                      type="checkbox"
                      checked={recipient.approved}
                      onChange={event =>
                        update({
                          recipientsList: (active.recipientsList || []).map(item =>
                            item.id === recipient.id ? { ...item, approved: event.target.checked } : item
                          ),
                        })
                      }
                    />{' '}
                    Approved
                  </label>
                  <button
                    className="icon-button"
                    aria-label={`Remove ${recipient.name}`}
                    onClick={() => update({ recipientsList: (active.recipientsList || []).filter(item => item.id !== recipient.id) })}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              {!(active.recipientsList || []).length && (
                <p className="field-hint">No recipients yet. Add them individually or import a CSV file with a Name and optional Email/Group column.</p>
              )}
            </div>
            <div className="button-row">
              <button className="btn btn-outline" onClick={markApproval}>
                <Send size={14} /> Submit for review
              </button>
              <button className="btn btn-dark" onClick={approve}>
                <Check size={14} /> Approve for export
              </button>
              <button className="btn btn-gold" disabled={active.status !== 'Approved for export'} onClick={exportCampaign}>
                <Download size={14} /> Export personalised messages
              </button>
            </div>
            <p className="field-hint">
              Approval is a local workflow marker, not a legal or managerial authorization. The app does not send emails, SMS or WhatsApp messages.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
