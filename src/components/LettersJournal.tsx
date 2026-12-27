import { useEffect, useMemo, useRef, useState } from 'react';
import { BookHeart, Download, FilePlus2, Lock, LockKeyhole, Mail, Printer, Save, Search, Sparkles, Trash2, Unlock } from 'lucide-react';
import { WRITING_PROMPTS, type JournalEntry, type Letter, type MediaAsset } from '../data/seed';
import { deleteMediaBlob, getMediaBlob, readFileAsDataUrl, saveMediaBlob } from '../lib/mediaStore';
import { parseLocalDate } from '../lib/calendar';
import { printHtmlDocument } from '../lib/printHtml';
import { daysUntilDate, isLetterSealed } from '../lib/workspaceAnalytics';

type Props = {
  letters: Letter[];
  journalEntries: JournalEntry[];
  mediaAssets: MediaAsset[];
  onLettersChange: (items: Letter[]) => void;
  onJournalChange: (items: JournalEntry[]) => void;
  onMediaChange: (items: MediaAsset[]) => void;
  notify: (message: string) => void;
  initialTab?: 'letters' | 'journal';
  prefillRecipient?: string;
  onClearPrefill?: () => void;
};

const newId = (kind: string) => `${kind}-${crypto.randomUUID()}`;
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const MOODS = ['Grateful', 'Joyful', 'Hopeful', 'Peaceful', 'Reflective', 'Tired', 'Challenged', 'Uncertain'];

export default function LettersJournal({
  letters, journalEntries, mediaAssets, onLettersChange, onJournalChange, onMediaChange, notify,
  initialTab, prefillRecipient, onClearPrefill
}: Props) {
  const [tab, setTab] = useState<'letters' | 'journal'>(initialTab || 'letters');
  const [search, setSearch] = useState('');
  const [editingLetter, setEditingLetter] = useState('');
  const [letterTitle, setLetterTitle] = useState('');
  const [recipient, setRecipient] = useState('My future self');
  const [scheduled, setScheduled] = useState(today());
  const [content, setContent] = useState('');
  const [sendReminder, setSendReminder] = useState(true);
  const [sealedUntilDate, setSealedUntilDate] = useState(false);

  const [editingJournal, setEditingJournal] = useState('');
  const [journalTitle, setJournalTitle] = useState('');
  const [journalContent, setJournalContent] = useState('');
  const [journalDate, setJournalDate] = useState(today());
  const [mood, setMood] = useState('Grateful');
  const [moodFilter, setMoodFilter] = useState('All');
  const [letterFilter, setLetterFilter] = useState<'all' | 'unlocked' | 'sealed'>('all');
  const [tags, setTags] = useState('');
  const [attachments, setAttachments] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const attachmentRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!prefillRecipient) return;
    setTab('letters');
    setRecipient(prefillRecipient);
    onClearPrefill?.();
  }, [prefillRecipient, onClearPrefill]);

  const letterCounts = useMemo(() => {
    const sealed = letters.filter(item => isLetterSealed(item)).length;
    return { all: letters.length, unlocked: letters.length - sealed, sealed };
  }, [letters]);

  const visibleLetters = useMemo(
    () =>
      letters
        .filter(item => {
          const sealed = isLetterSealed(item);
          if (letterFilter === 'sealed' && !sealed) return false;
          if (letterFilter === 'unlocked' && sealed) return false;
          const haystack = `${item.title} ${item.recipient} ${sealed ? '' : item.content || item.excerpt}`.toLowerCase();
          return haystack.includes(search.toLowerCase());
        })
        .sort((a, b) => b.scheduled.localeCompare(a.scheduled)),
    [letters, search, letterFilter]
  );

  const visibleJournal = useMemo(
    () =>
      journalEntries
        .filter(item => {
          const moodMatch = moodFilter === 'All' || item.mood === moodFilter;
          const haystack = `${item.title} ${item.content} ${item.mood} ${item.tags.join(' ')}`.toLowerCase();
          return moodMatch && haystack.includes(search.toLowerCase());
        })
        .sort((a, b) => b.date.localeCompare(a.date)),
    [journalEntries, search, moodFilter]
  );

  const moodCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of journalEntries) {
      counts.set(entry.mood, (counts.get(entry.mood) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [journalEntries]);

  const resetLetter = () => {
    setEditingLetter('');
    setLetterTitle('');
    setRecipient('My future self');
    setScheduled(today());
    setContent('');
    setSendReminder(true);
    setSealedUntilDate(false);
    setAttachments([]);
    if (attachmentRef.current) attachmentRef.current.value = '';
  };

  const saveLetter = () => {
    if (!letterTitle.trim() || !content.trim()) return notify('Give your letter a title and write its message.');
    if (!parseLocalDate(scheduled)) return notify('Choose a valid letter date.');
    const existing = letters.find(item => item.id === editingLetter);
    const isFuture = (daysUntilDate(scheduled) ?? 0) > 0;
    const willSeal = sealedUntilDate && isFuture;
    const item: Letter = {
      id: existing?.id || newId('letter'),
      title: letterTitle.trim().slice(0, 160),
      recipient: recipient.trim().slice(0, 120) || 'My future self',
      scheduled,
      status: willSeal
        ? 'Sealed time-capsule'
        : sendReminder
          ? 'Scheduled · Local reminder'
          : 'Draft · Local',
      excerpt: content.trim().slice(0, 180),
      content: content.trim().slice(0, 20000),
      attachmentIds: attachments,
      demo: false,
      reminderSentAt: existing?.reminderSentAt,
      sealedUntilDate: willSeal,
      unsealedAt: willSeal ? undefined : existing?.unsealedAt,
    };
    onLettersChange([item, ...letters.filter(letter => letter.id !== item.id)]);
    resetLetter();
    notify(
      willSeal
        ? `Time-capsule letter sealed until ${scheduled}.`
        : sendReminder
          ? 'Letter saved with a local reminder.'
          : 'Letter saved privately on this device.'
    );
  };

  const unsealEarly = (letter: Letter) => {
    onLettersChange(
      letters.map(l =>
        l.id === letter.id
          ? { ...l, unsealedAt: new Date().toISOString(), status: 'Unsealed' }
          : l
      )
    );
    notify(`Unsealed “${letter.title}”.`);
  };

  const loadLetter = (letter: Letter) => {
    if (isLetterSealed(letter)) {
      return notify(`This letter is sealed until ${letter.scheduled}. Click “Unseal early” if you want to open it now.`);
    }
    setEditingLetter(letter.id);
    setLetterTitle(letter.title);
    setRecipient(letter.recipient);
    setScheduled(letter.scheduled);
    setContent(letter.content || letter.excerpt);
    setAttachments(letter.attachmentIds || []);
    setSendReminder(letter.status.includes('Scheduled') || Boolean(letter.sealedUntilDate));
    setSealedUntilDate(Boolean(letter.sealedUntilDate && !letter.unsealedAt));
    setTab('letters');
  };

  const saveJournal = () => {
    if (!journalTitle.trim() || !journalContent.trim()) return notify('Add a journal title and entry.');
    if (!parseLocalDate(journalDate)) return notify('Choose a valid journal date.');
    const now = new Date().toISOString();
    const existing = journalEntries.find(entry => entry.id === editingJournal);
    const item: JournalEntry = {
      id: existing?.id || newId('journal'),
      title: journalTitle.trim().slice(0, 160),
      content: journalContent.trim().slice(0, 20000),
      date: journalDate,
      mood,
      tags: tags.split(',').map(tag => tag.trim()).filter(Boolean).slice(0, 20),
      attachmentIds: attachments,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    onJournalChange([item, ...journalEntries.filter(entry => entry.id !== item.id)]);
    setEditingJournal('');
    setJournalTitle('');
    setJournalContent('');
    setJournalDate(today());
    setMood('Grateful');
    setTags('');
    setAttachments([]);
    notify('Journal entry saved locally.');
  };

  const applyPrompt = (promptText: string) => {
    setTab('journal');
    if (!journalTitle.trim()) setJournalTitle(promptText.slice(0, 90));
    setJournalContent(prev => (prev.trim() ? `${prev}\n\n${promptText}\n` : `${promptText}\n\n`));
  };

  const uploadAttachments = async (files: FileList | null) => {
    if (!files?.length) return;
    if (attachments.length + files.length > 10) return notify('A letter or journal entry can have up to 10 attachments.');
    const currentBytes = attachments.reduce((total, id) => total + (mediaAssets.find(asset => asset.id === id)?.size || 0), 0);
    const selectedBytes = Array.from(files).reduce((total, file) => total + file.size, 0);
    if (currentBytes + selectedBytes > 80 * 1024 * 1024) {
      return notify('The combined attachments exceed the 80 MB limit for one letter or journal entry.');
    }
    setBusy(true);
    const added: MediaAsset[] = [];
    try {
      for (const file of Array.from(files)) {
        if (file.size > 20 * 1024 * 1024) throw new Error(`${file.name} exceeds the 20 MB attachment limit.`);
        const allowedImages = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
        const allowedVideos = ['video/mp4', 'video/webm', 'video/quicktime'];
        const allowed = [...allowedImages, ...allowedVideos, 'application/pdf', 'text/plain', 'text/markdown'];
        if (!allowed.includes(file.type)) {
          throw new Error(`${file.name} is not a supported attachment type. Use common images, MP4/WebM/MOV, PDF, TXT or Markdown.`);
        }
        const id = newId('attachment');
        await saveMediaBlob(id, file);
        added.push({
          id,
          name: file.name.slice(0, 180),
          mimeType: file.type,
          size: file.size,
          createdAt: new Date().toISOString(),
          kind: file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : 'file',
          caption: 'Private letter or journal attachment',
          tags: ['private'],
          people: [],
        });
      }
      onMediaChange([...added, ...mediaAssets]);
      setAttachments(current => [...current, ...added.map(item => item.id)]);
      notify(`${added.length} attachment(s) added to this device.`);
    } catch (error) {
      await Promise.allSettled(added.map(asset => deleteMediaBlob(asset.id)));
      notify(error instanceof Error ? error.message : 'Could not add attachments.');
    } finally {
      setBusy(false);
      if (attachmentRef.current) attachmentRef.current.value = '';
    }
  };

  const buildLetterHtml = async (letter: Letter) => {
    const attachmentMarkup: string[] = [];
    for (const id of letter.attachmentIds || []) {
      const asset = mediaAssets.find(item => item.id === id);
      const blob = await getMediaBlob(id);
      if (!asset || !blob || blob.size > 12 * 1024 * 1024) continue;
      const src = await readFileAsDataUrl(blob);
      attachmentMarkup.push(
        asset.kind === 'image'
          ? `<img src="${src}" alt="${escapeText(asset.name)}">`
          : asset.kind === 'video'
            ? `<video controls preload="metadata" src="${src}"></video>`
            : `<p>Attachment: ${escapeText(asset.name)}</p>`
      );
    }
    return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeText(letter.title)}</title><style>body{margin:0;background:#f2f0e9;color:#2b3b30;font:16px/1.8 Georgia,serif;padding:30px;-webkit-print-color-adjust:exact;print-color-adjust:exact}main{max-width:760px;margin:auto;background:#fffefa;padding:clamp(24px,6vw,64px);border:1px solid #e6e1d5}h1{font-weight:500}p{white-space:pre-wrap}img,video{max-width:100%;max-height:500px;display:block;margin:24px auto}@media print{body{background:#fff;padding:0}main{border:0;padding:12px}}</style><main><small>A YEAR OF US · PRIVATE LETTER</small><h1>${escapeText(letter.title)}</h1><p>For ${escapeText(letter.recipient)} · ${escapeText(letter.scheduled)}</p><hr><p>${escapeText(letter.content || letter.excerpt)}</p>${attachmentMarkup.join('')}</main></html>`;
  };

  const exportLetter = async (letter: Letter) => {
    if (isLetterSealed(letter)) return notify('Unseal this letter first if you want to export its full text.');
    try {
      const html = await buildLetterHtml(letter);
      downloadLocal(`${safeFileName(letter.title)}.html`, new Blob([html], { type: 'text/html;charset=utf-8' }));
      notify('Standalone letter keepsake exported.');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not export this letter.');
    }
  };

  const printLetter = async (letter: Letter) => {
    if (isLetterSealed(letter)) return notify('Unseal this letter first if you want to print it.');
    try {
      const html = await buildLetterHtml(letter);
      const ok = printHtmlDocument(html);
      notify(ok ? `Print dialog opened for “${letter.title}”. Choose Save as PDF.` : 'Could not open the print dialog in this browser.');
    } catch {
      notify('Could not prepare this letter for printing.');
    }
  };

  const buildJournalHtml = async (entry: JournalEntry) => {
    const attachmentMarkup: string[] = [];
    for (const id of entry.attachmentIds || []) {
      const asset = mediaAssets.find(item => item.id === id);
      const blob = await getMediaBlob(id);
      if (!asset || !blob || blob.size > 12 * 1024 * 1024) continue;
      const src = await readFileAsDataUrl(blob);
      attachmentMarkup.push(
        asset.kind === 'image'
          ? `<img src="${src}" alt="${escapeText(asset.name)}">`
          : asset.kind === 'video'
            ? `<video controls preload="metadata" src="${src}"></video>`
            : `<p>Attachment: ${escapeText(asset.name)}</p>`
      );
    }
    return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeText(entry.title)}</title><style>body{max-width:760px;margin:40px auto;padding:24px;color:#304235;font:17px/1.8 Georgia,serif;background:#f7f5ef;-webkit-print-color-adjust:exact;print-color-adjust:exact}main{background:#fffefa;padding:clamp(24px,6vw,56px);border:1px solid #e6e1d5}h1{font-weight:500}p{white-space:pre-wrap}img,video{max-width:100%;max-height:500px;display:block;margin:24px auto}@media print{body{background:#fff;margin:0;padding:0}main{border:0;padding:12px}}</style><main><small>A YEAR OF US · PRIVATE JOURNAL</small><h1>${escapeText(entry.title)}</h1><p>${escapeText(entry.date)} · ${escapeText(entry.mood)}</p><hr><p>${escapeText(entry.content)}</p><p>${(entry.tags || []).map(escapeText).join(' · ')}</p>${attachmentMarkup.join('')}</main></html>`;
  };

  const exportJournal = async (entry: JournalEntry) => {
    try {
      const html = await buildJournalHtml(entry);
      downloadLocal(`${safeFileName(entry.title)}.html`, new Blob([html], { type: 'text/html;charset=utf-8' }));
      notify('Journal entry exported as a standalone keepsake.');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not export this journal entry.');
    }
  };

  const printJournal = async (entry: JournalEntry) => {
    try {
      const html = await buildJournalHtml(entry);
      const ok = printHtmlDocument(html);
      notify(ok ? `Print dialog opened for “${entry.title}”. Choose Save as PDF.` : 'Could not open the print dialog in this browser.');
    } catch {
      notify('Could not prepare this journal entry for printing.');
    }
  };

  const downloadAttachment = async (id: string) => {
    const asset = mediaAssets.find(item => item.id === id);
    if (!asset) return notify('This attachment record is no longer available.');
    try {
      const blob = await getMediaBlob(id);
      if (!blob) return notify('The attachment file is missing from local media storage.');
      downloadLocal(asset.name, blob);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not open this attachment.');
    }
  };

  const removeLetter = (letter: Letter) => {
    onLettersChange(letters.filter(item => item.id !== letter.id));
    if (editingLetter === letter.id) resetLetter();
    notify(`Deleted letter “${letter.title}”.`);
  };

  const removeJournal = (entry: JournalEntry) => {
    onJournalChange(journalEntries.filter(item => item.id !== entry.id));
    notify(`Deleted journal entry “${entry.title}”.`);
  };

  const attachmentList = (ids: string[] | undefined, removable = false) =>
    (ids || [])
      .map(id => mediaAssets.find(asset => asset.id === id))
      .filter(Boolean)
      .map(asset => (
        <div key={asset!.id} className="attachment-chip-wrap">
          <button type="button" className="attachment-chip" onClick={() => void downloadAttachment(asset!.id)} title="Download attachment">
            <Download size={12} />
            {asset!.name}
          </button>
          {removable && (
            <button
              type="button"
              className="attachment-remove"
              aria-label={`Remove ${asset!.name} from this draft`}
              onClick={() => setAttachments(current => current.filter(value => value !== asset!.id))}
            >
              ×
            </button>
          )}
        </div>
      ));

  const isScheduledFuture = (daysUntilDate(scheduled) ?? 0) > 0;

  return (
    <section className="feature-module letters-journal-module">
      <div className="module-heading">
        <div>
          <span className="eyebrow-small">PRIVATE WORDS, KEPT WITH CARE</span>
          <h2>Letters & Journal</h2>
          <p>Seal time-capsule letters for future milestones, reflect with daily prompts, and export keepsakes anytime.</p>
        </div>
      </div>

      <div className="module-tabs">
        <button
          className={tab === 'letters' ? 'selected' : ''}
          onClick={() => {
            setTab('letters');
            resetLetter();
          }}
        >
          <Mail size={15} /> Letters ({letters.length})
        </button>
        <button
          className={tab === 'journal' ? 'selected' : ''}
          onClick={() => {
            setTab('journal');
            setEditingLetter('');
            setEditingJournal('');
            setAttachments([]);
            setLetterTitle('');
            setContent('');
            if (attachmentRef.current) attachmentRef.current.value = '';
          }}
        >
          <BookHeart size={15} /> Journal ({journalEntries.length})
        </button>
      </div>

      <label className="module-search">
        <Search size={15} />
        <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search your letters and journal" />
      </label>

      {tab === 'letters' ? (
        <div className="letters-journal-layout">
          <div className="feature-editor">
            <div className="editor-title-row">
              <h3>{editingLetter ? 'Edit letter' : 'Write a letter'}</h3>
              <span className="private-label"><LockKeyhole size={12} /> Private archive</span>
            </div>
            <label>
              Title
              <input value={letterTitle} onChange={event => setLetterTitle(event.target.value)} maxLength={160} placeholder="Dear future me…" />
            </label>
            <div className="form-grid">
              <label>
                For
                <input value={recipient} onChange={event => setRecipient(event.target.value)} maxLength={120} placeholder="Recipient or future self" />
              </label>
              <label>
                Open on date
                <input type="date" value={scheduled} onChange={event => setScheduled(event.target.value)} />
              </label>
            </div>
            <label>
              Letter
              <textarea rows={9} value={content} onChange={event => setContent(event.target.value)} maxLength={20000} placeholder="Write the full letter. Take your time." />
            </label>
            <label className="check-row">
              <input type="checkbox" checked={sendReminder} onChange={event => setSendReminder(event.target.checked)} />
              Remind me locally on the scheduled date
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={sealedUntilDate}
                disabled={!isScheduledFuture}
                onChange={event => setSealedUntilDate(event.target.checked)}
              />
              Seal this letter as a time-capsule until {scheduled} {!isScheduledFuture ? '(choose a future date to seal)' : ''}
            </label>
            <input type="file" ref={attachmentRef} hidden multiple onChange={event => void uploadAttachments(event.target.files)} />
            <button className="btn btn-outline" disabled={busy} onClick={() => attachmentRef.current?.click()}>
              <FilePlus2 size={14} /> Add attachments
            </button>
            {attachments.length > 0 && <div className="attachment-list">{attachmentList(attachments, true)}</div>}
            <div className="button-row">
              <button className="btn btn-dark" onClick={saveLetter}>
                {sealedUntilDate && isScheduledFuture ? <Lock size={14} /> : <Save size={14} />}
                {sealedUntilDate && isScheduledFuture ? 'Seal letter' : 'Save letter'}
              </button>
              <button className="btn btn-outline" onClick={resetLetter}>Clear</button>
            </div>
          </div>

          <div className="saved-letter-list">
            {letters.length > 0 && (
              <div className="letter-filter-chips" role="tablist" aria-label="Filter letters by status">
                <button
                  type="button"
                  role="tab"
                  aria-selected={letterFilter === 'all'}
                  className={letterFilter === 'all' ? 'selected' : ''}
                  onClick={() => setLetterFilter('all')}
                >
                  All <span>{letterCounts.all}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={letterFilter === 'unlocked'}
                  className={letterFilter === 'unlocked' ? 'selected' : ''}
                  onClick={() => setLetterFilter('unlocked')}
                >
                  Unlocked <span>{letterCounts.unlocked}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={letterFilter === 'sealed'}
                  className={letterFilter === 'sealed' ? 'selected' : ''}
                  onClick={() => setLetterFilter('sealed')}
                >
                  Sealed <span>{letterCounts.sealed}</span>
                </button>
              </div>
            )}
            {visibleLetters.map(letter => {
              const sealed = isLetterSealed(letter);
              const daysLeft = daysUntilDate(letter.scheduled);
              return (
                <article key={letter.id} className={`saved-letter-card ${sealed ? 'is-sealed' : ''}`}>
                  <div className="row-between">
                    <span className="eyebrow-small">
                      {sealed ? 'SEALED TIME-CAPSULE' : letter.status}
                    </span>
                    <span className="muted tiny-text">{letter.scheduled}</span>
                  </div>
                  <h3>{letter.title}</h3>
                  <small>For {letter.recipient}</small>
                  {sealed ? (
                    <div className="sealed-capsule-box">
                      <Lock size={20} />
                      <div>
                        <strong>Sealed until {letter.scheduled}</strong>
                        <p>
                          {daysLeft !== null && daysLeft > 0
                            ? `Opens automatically in ${daysLeft} day${daysLeft === 1 ? '' : 's'}.`
                            : 'Ready to open.'}
                        </p>
                      </div>
                      <button className="btn btn-outline" onClick={() => unsealEarly(letter)}>
                        <Unlock size={13} /> Unseal early
                      </button>
                    </div>
                  ) : (
                    <>
                      <p>{letter.content || letter.excerpt}</p>
                      {attachmentList(letter.attachmentIds)}
                    </>
                  )}
                  <div className="row-between">
                    {!sealed ? (
                      <button className="text-button" onClick={() => loadLetter(letter)}>Open / edit</button>
                    ) : (
                      <span className="field-hint">Locked</span>
                    )}
                    <div className="button-row">
                      {!sealed && (
                        <>
                          <button className="text-button" onClick={() => void printLetter(letter)}>
                            <Printer size={13} /> Print
                          </button>
                          <button className="text-button" onClick={() => void exportLetter(letter)}>
                            <Download size={13} /> Export
                          </button>
                        </>
                      )}
                      <button className="icon-button" onClick={() => removeLetter(letter)} aria-label={`Delete ${letter.title}`}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
            {!visibleLetters.length && (
              <div className="module-empty">
                <Mail size={25} />
                <h3>No letters found</h3>
                <p>Write a letter for someone you love—or seal a note for your future self.</p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="journal-tab-wrap">
          <div className="prompts-bar">
            <span className="eyebrow-small"><Sparkles size={12} /> WRITING PROMPTS</span>
            <div className="prompt-chips">
              {WRITING_PROMPTS.map(prompt => (
                <button key={prompt} type="button" className="prompt-chip" onClick={() => applyPrompt(prompt)}>
                  {prompt}
                </button>
              ))}
            </div>
          </div>

          {moodCounts.length > 0 && (
            <div className="mood-overview-bar">
              <span className="eyebrow-small">MOOD OVERVIEW</span>
              <div className="mood-filter-chips">
                <button className={moodFilter === 'All' ? 'selected' : ''} onClick={() => setMoodFilter('All')}>
                  All ({journalEntries.length})
                </button>
                {moodCounts.map(([moodName, count]) => (
                  <button key={moodName} className={moodFilter === moodName ? 'selected' : ''} onClick={() => setMoodFilter(moodName)}>
                    {moodName} ({count})
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="letters-journal-layout">
            <div className="feature-editor">
              <h3>{editingJournal ? 'Edit journal entry' : 'New journal entry'}</h3>
              <label>
                Title
                <input value={journalTitle} onChange={event => setJournalTitle(event.target.value)} maxLength={160} placeholder="What is on your mind?" />
              </label>
              <div className="form-grid">
                <label>
                  Date
                  <input type="date" value={journalDate} onChange={event => setJournalDate(event.target.value)} />
                </label>
                <label>
                  Mood
                  <select value={mood} onChange={event => setMood(event.target.value)}>
                    {MOODS.map(item => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Reflection
                <textarea rows={11} value={journalContent} onChange={event => setJournalContent(event.target.value)} maxLength={20000} placeholder="Write freely. This is your private space." />
              </label>
              <label>
                Tags
                <input value={tags} onChange={event => setTags(event.target.value)} placeholder="family, work, gratitude" />
              </label>
              <input type="file" ref={attachmentRef} hidden multiple onChange={event => void uploadAttachments(event.target.files)} />
              <button className="btn btn-outline" disabled={busy} onClick={() => attachmentRef.current?.click()}>
                <FilePlus2 size={14} /> Attach files
              </button>
              {attachments.length > 0 && <div className="attachment-list">{attachmentList(attachments, true)}</div>}
              <div className="button-row">
                <button className="btn btn-dark" onClick={saveJournal}>
                  <Save size={14} /> Save entry
                </button>
                <button
                  className="btn btn-outline"
                  onClick={() => {
                    setEditingJournal('');
                    setJournalTitle('');
                    setJournalContent('');
                    setJournalDate(today());
                    setMood('Grateful');
                    setTags('');
                    setAttachments([]);
                    if (attachmentRef.current) attachmentRef.current.value = '';
                  }}
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="journal-list">
              {visibleJournal.map(entry => (
                <article key={entry.id} className="journal-entry-card">
                  <div className="row-between">
                    <span className="eyebrow-small">{entry.mood}</span>
                    <time>{entry.date}</time>
                  </div>
                  <h3>{entry.title}</h3>
                  <p>{entry.content}</p>
                  <div className="tag-list">
                    {entry.tags.map(tag => (
                      <span key={tag}>{tag}</span>
                    ))}
                  </div>
                  {attachmentList(entry.attachmentIds)}
                  <div className="row-between">
                    <button
                      className="text-button"
                      onClick={() => {
                        setEditingJournal(entry.id);
                        setJournalTitle(entry.title);
                        setJournalContent(entry.content);
                        setJournalDate(entry.date);
                        setMood(entry.mood);
                        setTags(entry.tags.join(', '));
                        setAttachments(entry.attachmentIds);
                      }}
                    >
                      Edit entry
                    </button>
                    <div className="button-row">
                      <button className="text-button" onClick={() => void printJournal(entry)}>
                        <Printer size={13} /> Print
                      </button>
                      <button className="text-button" onClick={() => void exportJournal(entry)}>
                        <Download size={13} /> Export
                      </button>
                      <button className="icon-button" onClick={() => removeJournal(entry)} aria-label={`Delete ${entry.title}`}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
              {!visibleJournal.length && (
                <div className="module-empty">
                  <BookHeart size={25} />
                  <h3>Your journal is ready</h3>
                  <p>Pick a writing prompt above or write a quiet reflection from today.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function escapeText(value: string): string {
  return value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
}
function safeFileName(value: string): string {
  return value.normalize('NFKD').replace(/[^a-zA-Z0-9 _-]/g, '').trim().replace(/\s+/g, '-').slice(0, 80) || 'keepsake';
}
function downloadLocal(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
