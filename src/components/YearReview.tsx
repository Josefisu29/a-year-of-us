import { useMemo, useState } from 'react';
import { BookHeart, ChevronDown, ChevronUp, Download, Heart, Printer, Sparkles, Users } from 'lucide-react';
import type { Celebration, Experience, JournalEntry, Letter, MediaAsset, Memory, Occasion, Person } from '../data/seed';
import { expandRecurringEvent, type CalendarEvent } from '../lib/calendar';
import { getMediaBlob, readFileAsDataUrl } from '../lib/mediaStore';
import { printHtmlDocument } from '../lib/printHtml';
import { isLetterSealed } from '../lib/workspaceAnalytics';
import { MediaPreview } from './MediaPreview';

type Props = {
  memories: Memory[];
  experiences: Experience[];
  occasions: Occasion[];
  celebrations: Celebration[];
  journalEntries: JournalEntry[];
  letters?: Letter[];
  people: Person[];
  mediaAssets: MediaAsset[];
  notify: (message: string) => void;
};

type ChapterItem = { date: string; title: string; description: string; kind: string; memory?: Memory };
const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MAX_YEARBOOK_IMAGE_EDGE = 1200;
const YEARBOOK_JPEG_QUALITY = 0.82;
const MAX_RAW_VIDEO_EMBED_BYTES = 4 * 1024 * 1024;
const MAX_TOTAL_EMBED_BYTES = 18 * 1024 * 1024;
const safe = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
const estimateDataUrlBytes = (dataUrl: string) => {
  const comma = dataUrl.indexOf(',');
  const base64Length = comma >= 0 ? dataUrl.length - comma - 1 : dataUrl.length;
  return Math.floor((base64Length * 3) / 4);
};

async function downscaleImageForYearbook(blob: Blob, maxEdge = MAX_YEARBOOK_IMAGE_EDGE, quality = YEARBOOK_JPEG_QUALITY): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return readFileAsDataUrl(blob);
  }
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image for yearbook.'));
      el.src = objectUrl;
    });
    const sourceW = img.naturalWidth || img.width;
    const sourceH = img.naturalHeight || img.height;
    if (!sourceW || !sourceH) {
      return readFileAsDataUrl(blob);
    }
    const longest = Math.max(sourceW, sourceH);
    const scale = longest > maxEdge ? maxEdge / longest : 1;
    const targetW = Math.max(1, Math.round(sourceW * scale));
    const targetH = Math.max(1, Math.round(sourceH * scale));
    // Skip re-encoding already-small images that don't need resizing
    if (scale === 1 && blob.size <= 350 * 1024) {
      return readFileAsDataUrl(blob);
    }
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) return readFileAsDataUrl(blob);
      ctx.fillStyle = '#fffefa';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      return canvas.toDataURL('image/jpeg', quality);
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const download = (name: string, blob: Blob) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
};

export default function YearReview({ memories, experiences, occasions, celebrations, journalEntries, letters = [], people, mediaAssets, notify }: Props) {
  const [year, setYear] = useState(new Date().getFullYear());
  const [includeJournal, setIncludeJournal] = useState(false);
  const [includeLetters, setIncludeLetters] = useState(true);
  const [expandedMonths, setExpandedMonths] = useState<Record<string, boolean>>({});
  const [building, setBuilding] = useState(false);

  const unlockedLetters = useMemo(() => letters.filter(item => !isLetterSealed(item)), [letters]);

  const allYears = useMemo(() => {
    const values = [
      ...memories.map(item => item.date),
      ...experiences.map(item => item.date),
      ...occasions.map(item => item.date),
      ...celebrations.map(item => item.date),
      ...journalEntries.map(item => item.date),
      ...unlockedLetters.map(item => item.scheduled),
      ...people.map(item => item.birthday).filter(Boolean),
    ]
      .map(value => Number(value.slice(0, 4)))
      .filter(value => Number.isFinite(value) && value > 1900);
    return Array.from(new Set([new Date().getFullYear(), ...values])).sort((a, b) => b - a);
  }, [memories, experiences, occasions, celebrations, journalEntries, unlockedLetters, people]);

  const review = useMemo(() => {
    const yearPrefix = String(year) + '-';
    const yearMemories = memories.filter(item => item.date.startsWith(yearPrefix)).sort((a, b) => a.date.localeCompare(b.date));
    const yearExperiences = experiences.filter(item => item.date.startsWith(yearPrefix)).sort((a, b) => a.date.localeCompare(b.date));
    const rangeStart = new Date(year, 0, 1, 12);
    const rangeEnd = new Date(year, 11, 31, 12);
    const occasionEvents: CalendarEvent[] = occasions.map(item => ({
      id: item.id, title: item.title, date: item.date, type: item.type, person: item.person, description: item.description, recurrence: item.recurrence || 'none', source: 'occasion',
    }));
    const birthdayEvents: CalendarEvent[] = people
      .filter(item => item.birthday)
      .map(item => ({ id: `birthday-${item.id}`, title: `${item.name}'s birthday`, date: item.birthday, type: 'Birthday', person: item.name, recurrence: 'yearly', source: 'birthday' }));
    const yearOccasions = [...occasionEvents, ...birthdayEvents]
      .flatMap(event => expandRecurringEvent(event, rangeStart, rangeEnd))
      .sort((a, b) => a.date.localeCompare(b.date));
    const yearCelebrations = celebrations.filter(item => item.date.startsWith(yearPrefix)).sort((a, b) => a.date.localeCompare(b.date));
    const yearJournal = journalEntries.filter(item => item.date.startsWith(yearPrefix)).sort((a, b) => a.date.localeCompare(b.date));
    const yearLetters = unlockedLetters.filter(item => item.scheduled.startsWith(yearPrefix)).sort((a, b) => a.scheduled.localeCompare(b.scheduled));
    const personCounts = new Map<string, number>();
    yearMemories.forEach(memory => memory.people.forEach(name => personCounts.set(name, (personCounts.get(name) || 0) + 1)));
    const favourites = Array.from(personCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name, count]) => ({ name, count }));

    const chapters = months.map((month, index) => {
      const key = `${year}-${String(index + 1).padStart(2, '0')}-`;
      const entries: ChapterItem[] = [];
      yearMemories.filter(item => item.date.startsWith(key)).forEach(item => entries.push({ date: item.date, title: item.title, description: item.caption, kind: 'Memory', memory: item }));
      yearExperiences.filter(item => item.date.startsWith(key)).forEach(item => entries.push({ date: item.date, title: item.title, description: `For ${item.recipient} · ${item.message}`, kind: 'Appreciation' }));
      yearOccasions.filter(item => item.date.startsWith(key)).forEach(item => entries.push({ date: item.date, title: item.title, description: `${item.type}${item.person ? ` · ${item.person}` : ''}${item.description ? ` · ${item.description}` : ''}`, kind: item.source === 'birthday' ? 'Birthday' : 'Occasion' }));
      yearCelebrations.filter(item => item.date.startsWith(key)).forEach(item => entries.push({ date: item.date, title: item.title, description: item.description, kind: 'Celebration' }));
      if (includeLetters) {
        yearLetters.filter(item => item.scheduled.startsWith(key)).forEach(item => entries.push({
          date: item.scheduled,
          title: item.title,
          description: `For ${item.recipient} · ${item.content || item.excerpt}`,
          kind: 'Letter',
        }));
      }
      if (includeJournal) {
        yearJournal.filter(item => item.date.startsWith(key)).forEach(item => entries.push({ date: item.date, title: item.title, description: item.content, kind: 'Journal' }));
      }
      return { month, entries: entries.sort((a, b) => a.date.localeCompare(b.date)) };
    });

    return {
      yearMemories,
      yearExperiences,
      yearOccasions,
      yearCelebrations,
      yearJournal,
      yearLetters,
      chapters,
      favourites,
      total:
        yearMemories.length +
        yearExperiences.length +
        yearOccasions.length +
        yearCelebrations.length +
        (includeLetters ? yearLetters.length : 0) +
        (includeJournal ? yearJournal.length : 0),
    };
  }, [year, memories, experiences, occasions, celebrations, journalEntries, unlockedLetters, people, includeJournal, includeLetters]);

  const buildYearbookHtml = async () => {
    const attachedIds = new Set(review.yearMemories.flatMap(memory => memory.mediaIds || []));
    const media = mediaAssets.filter(asset => attachedIds.has(asset.id));
    const embedded = new Map<string, string>();
    let embeddedBytes = 0;
    let skipped = 0;
    for (const asset of media) {
      const blob = await getMediaBlob(asset.id);
      if (!blob) { skipped++; continue; }
      if (asset.kind === 'video' && blob.size > MAX_RAW_VIDEO_EMBED_BYTES) {
        skipped++;
        continue;
      }
      try {
        const dataUrl = asset.kind === 'image'
          ? await downscaleImageForYearbook(blob)
          : await readFileAsDataUrl(blob);
        const bytes = estimateDataUrlBytes(dataUrl);
        if (embeddedBytes + bytes > MAX_TOTAL_EMBED_BYTES) {
          skipped++;
          continue;
        }
        embedded.set(asset.id, dataUrl);
        embeddedBytes += bytes;
      } catch {
        skipped++;
      }
    }
    const activeChapters = review.chapters.filter(chapter => chapter.entries.length > 0);
    const tocHtml = activeChapters.length > 1
      ? `<nav class="toc" aria-label="Table of contents"><span class="kicker">CHAPTERS</span><div class="toc-links">${activeChapters
          .map(chapter => `<a href="#month-${safe(chapter.month.toLowerCase())}">${safe(chapter.month)} <span>${chapter.entries.length}</span></a>`)
          .join('')}</div></nav>`
      : '';
    const chapterHtml = activeChapters
      .map(chapter => `<section id="month-${safe(chapter.month.toLowerCase())}" class="chapter"><p class="kicker">${safe(chapter.month.toUpperCase())} ${year}</p><h2>${safe(chapter.month)}</h2>${chapter.entries
        .map(entry => {
          const mediaHtml = entry.memory
            ? (entry.memory.photo ? `<img loading="lazy" src="${safe(entry.memory.photo)}" alt="Saved memory photograph">` : '') +
              (entry.memory.mediaIds || [])
                .map(id => {
                  const src = embedded.get(id);
                  const asset = media.find(item => item.id === id);
                  return src && asset
                    ? asset.kind === 'video'
                      ? `<video controls preload="metadata" src="${src}"></video>`
                      : `<img loading="lazy" src="${src}" alt="${safe(asset.caption || asset.name)}">`
                    : '';
                })
                .join('')
            : '';
          return `<article class="entry"><div class="entry-meta">${safe(entry.date)} · ${safe(entry.kind)}</div><h3>${safe(entry.title)}</h3><p>${safe(entry.description)}</p>${mediaHtml}</article>`;
        })
        .join('')}</section>`)
      .join('');
    const favouriteHtml = review.favourites.length
      ? review.favourites.map(item => `<li>${safe(item.name)} <span>· ${item.count} shared memories</span></li>`).join('')
      : '<li>No people tags were saved for this year.</li>';
    const letterStatHtml = includeLetters
      ? `<div class="stat"><strong>${review.yearLetters.length}</strong><span>Unlocked letters</span></div>`
      : '';
    const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${year} · A Year of Us</title><style>*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:#f1efe8;color:#2d3d32;font:16px/1.7 system-ui;-webkit-print-color-adjust:exact;print-color-adjust:exact}.book{max-width:980px;margin:auto;padding:clamp(18px,5vw,60px)}.cover{min-height:70vh;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;background:linear-gradient(145deg,#1d4338,#45664e);color:#fffaf0;padding:55px;border-radius:18px}.cover h1{font:500 clamp(54px,10vw,100px)/1 Georgia,serif;margin:20px}.cover .subtitle{letter-spacing:.2em;color:#dcc79b;font-size:12px}.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin:24px 0}.stat{padding:18px;background:#fffefa;border-radius:10px;text-align:center}.stat strong{display:block;font:36px Georgia;color:#375540}.stat span{font-size:11px;color:#5f6b61}.toc{background:#fffefa;border:1px solid #e7e2d6;border-radius:12px;padding:18px 22px;margin:22px 0}.toc-links{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.toc-links a{text-decoration:none;color:#2d3d32;background:#f1efe8;border:1px solid #dfd9cb;border-radius:999px;padding:5px 12px;font-size:13px}.toc-links a span{color:#876e42;font-weight:700;margin-left:4px}.chapter{margin:46px 0}.chapter h2{font:500 42px Georgia;margin:0 0 20px}.kicker,.entry-meta{font-size:11px;letter-spacing:.16em;color:#876e42}.entry{background:#fffefa;border:1px solid #e7e2d6;border-radius:12px;padding:25px;margin:14px 0;break-inside:avoid}.entry h3{font:500 27px Georgia;margin:7px 0}.entry p{white-space:pre-wrap}.entry img,.entry video{width:100%;max-height:540px;object-fit:contain;border-radius:8px;margin-top:14px;background:#f0eee8}.people{background:#e6ecdf;padding:25px;border-radius:12px}.people h2{font:32px Georgia}.people li{margin:8px 0}.people span{color:#556358}.footer{text-align:center;margin:55px 0 15px;color:#687169;font-size:12px}@media print{body{background:white}.book{padding:0}.cover{min-height:92vh;break-after:page}.toc{display:none}.chapter{break-before:page}.entry{break-inside:avoid}}</style><main class="book"><header class="cover"><p class="subtitle">EVERY MOMENT · EVERY PERSON</p><h1>A Year<br>of Us</h1><p>${year}</p><p>Every reason to be grateful.</p></header><div class="stats"><div class="stat"><strong>${review.yearMemories.length}</strong><span>Memories</span></div><div class="stat"><strong>${review.yearExperiences.length}</strong><span>Appreciations & greetings</span></div><div class="stat"><strong>${review.yearCelebrations.length}</strong><span>Celebrations</span></div><div class="stat"><strong>${review.yearOccasions.length}</strong><span>Occasions</span></div>${letterStatHtml}</div>${tocHtml}<section class="people"><h2>People in your story</h2><ul>${favouriteHtml}</ul></section>${chapterHtml || '<p>No monthly chapters were available.</p>'}<footer class="footer">A Year of Us · An experience by The TechSpace<br>Generated locally on ${new Date().toLocaleDateString()}</footer></main></html>`;
    return { html, skipped };
  };

  const exportYearbook = async () => {
    if (!review.total) return notify(`No saved activity was found for ${year}.`);
    setBuilding(true);
    try {
      const { html, skipped } = await buildYearbookHtml();
      download(`${year}-a-year-of-us-yearbook.html`, new Blob([html], { type: 'text/html;charset=utf-8' }));
      notify(
        `Your ${year} yearbook HTML is ready.${skipped ? ` ${skipped} oversized media file(s) omitted to keep the file fast.` : ''}`
      );
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not build this yearbook.');
    } finally {
      setBuilding(false);
    }
  };

  const printYearbookPdf = async () => {
    if (!review.total) return notify(`No saved activity was found for ${year}.`);
    setBuilding(true);
    try {
      const { html } = await buildYearbookHtml();
      const ok = printHtmlDocument(html);
      notify(ok ? `Print dialog opened for your ${year} yearbook. Choose Save as PDF.` : 'Could not open the print dialog in this browser.');
    } catch {
      notify('Could not prepare yearbook for printing.');
    } finally {
      setBuilding(false);
    }
  };

  const allExpanded = review.chapters.some(c => c.entries.length > 4) && review.chapters.filter(c => c.entries.length > 0).every(c => expandedMonths[c.month]);
  const toggleAllMonths = () => {
    const next: Record<string, boolean> = {};
    if (!allExpanded) {
      review.chapters.forEach(c => { if (c.entries.length) next[c.month] = true; });
    }
    setExpandedMonths(next);
  };

  return (
    <section className="feature-module year-review-module">
      <div className="module-heading">
        <div>
          <span className="eyebrow-small">A YEAR, PRESERVED</span>
          <h2>Year in Review</h2>
          <p>Explore your annual story chapter by chapter with inline photos, then print directly to PDF or download a keepsake book.</p>
        </div>
        <label className="year-selector">
          Year
          <select value={year} onChange={event => setYear(Number(event.target.value))}>
            {allYears.map(value => (
              <option key={value} value={value}>{value}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="yearbook-cover-preview">
        <span className="eyebrow-small">A YEAR OF US · {year}</span>
        <h3>Every moment<br /><em>has a place.</em></h3>
        <p>Your personal archive, chapter by chapter.</p>
        <div className="yearbook-orbit"><Sparkles size={34} /></div>
      </div>

      <div className="year-review-stats">
        <div><BookHeart size={18} /><strong>{review.yearMemories.length}</strong><span>Memories</span></div>
        <div><Heart size={18} /><strong>{review.yearExperiences.length}</strong><span>Appreciations</span></div>
        <div><GiftIcon /><strong>{review.yearCelebrations.length}</strong><span>Celebrations</span></div>
        <div><Users size={18} /><strong>{review.favourites.length}</strong><span>People remembered</span></div>
      </div>

      <div className="year-review-checks">
        <label className="check-row">
          <input type="checkbox" checked={includeLetters} onChange={event => setIncludeLetters(event.target.checked)} />
          Include unlocked letters in chapters and export ({review.yearLetters.length} this year)
        </label>
        <label className="check-row">
          <input type="checkbox" checked={includeJournal} onChange={event => setIncludeJournal(event.target.checked)} />
          Include private journal entries in chapters and export ({review.yearJournal.length} this year)
        </label>
      </div>

      <div className="section-heading">
        <div>
          <span className="eyebrow-small">MONTH BY MONTH</span>
          <h3>Your chapters</h3>
        </div>
        <div className="button-row">
          {review.total > 0 && (
            <button className="btn btn-outline" onClick={toggleAllMonths}>
              {allExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />} {allExpanded ? 'Collapse chapters' : 'Expand all'}
            </button>
          )}
          <span className="pill-soft">{review.total} saved items</span>
        </div>
      </div>

      <div className="year-chapters">
        {review.chapters.map(chapter => {
          const isOpen = Boolean(expandedMonths[chapter.month]);
          const shown = isOpen ? chapter.entries : chapter.entries.slice(0, 4);
          return (
            <article key={chapter.month} className={`year-chapter ${chapter.entries.length ? 'has-items' : ''} ${isOpen ? 'expanded' : ''}`}>
              <button
                type="button"
                className="year-chapter-month year-chapter-toggle"
                disabled={!chapter.entries.length}
                onClick={() => setExpandedMonths(prev => ({ ...prev, [chapter.month]: !prev[chapter.month] }))}
              >
                <div>
                  <strong>{chapter.month}</strong>
                  <span>{chapter.entries.length} {chapter.entries.length === 1 ? 'moment' : 'moments'}</span>
                </div>
                {chapter.entries.length > 0 && (isOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />)}
              </button>
              {shown.map(entry => {
                const thumbId = entry.memory?.coverAssetId || entry.memory?.mediaIds?.[0];
                const thumbAsset = thumbId ? mediaAssets.find(a => a.id === thumbId) : undefined;
                return (
                  <div key={`${entry.kind}-${entry.date}-${entry.title}`} className="year-chapter-entry">
                    <span>{entry.date.slice(8, 10)}</span>
                    <div className="year-chapter-entry-body">
                      <strong>{entry.title}</strong>
                      <small>{entry.kind}</small>
                      {isOpen && entry.description && <p className="year-entry-excerpt">{entry.description}</p>}
                    </div>
                    {thumbAsset ? (
                      <div className="year-entry-thumb">
                        <MediaPreview asset={thumbAsset} className="year-entry-thumb-img" />
                      </div>
                    ) : entry.memory?.photo ? (
                      <img className="year-entry-thumb-img" src={entry.memory.photo} alt={entry.title} />
                    ) : null}
                  </div>
                );
              })}
              {chapter.entries.length > 4 && (
                <button
                  type="button"
                  className="text-button more-items-btn"
                  onClick={() => setExpandedMonths(prev => ({ ...prev, [chapter.month]: !prev[chapter.month] }))}
                >
                  {isOpen ? 'Show fewer' : `Show all ${chapter.entries.length} moments`}
                </button>
              )}
            </article>
          );
        })}
      </div>

      <div className="year-review-bottom">
        <div>
          <h3>People who appear in your memories</h3>
          {review.favourites.length ? (
            <div className="favourite-people">
              {review.favourites.map(item => (
                <span key={item.name}>
                  {item.name}
                  <small>{item.count} memories</small>
                </span>
              ))}
            </div>
          ) : (
            <p className="field-hint">Tag people in your memories to see them here.</p>
          )}
        </div>
        <div className="button-row">
          <button className="btn btn-outline" disabled={!review.total || building} onClick={() => void printYearbookPdf()}>
            <Printer size={15} /> Print / Save as PDF
          </button>
          <button className="btn btn-dark" disabled={!review.total || building} onClick={() => void exportYearbook()}>
            <Download size={15} /> {building ? 'Building…' : 'Download HTML yearbook'}
          </button>
        </div>
      </div>
    </section>
  );
}
function GiftIcon() {
  return <span className="year-stat-gift">✦</span>;
}
