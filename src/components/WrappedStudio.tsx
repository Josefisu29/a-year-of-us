import { useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowLeft, ArrowRight, BarChart3, BookOpen, Check, CheckCircle2, ChevronLeft, ChevronRight,
  Clapperboard, Download, Eye, FileImage, Film, Heart, Image as ImageIcon, Layers, Link2,
  LockKeyhole, Plus, Save, Share2, Sparkles, Trash2, Upload, Users, Video, X
} from 'lucide-react';
import type { MediaAsset, Person, WrappedProject } from '../data/seed';
import { WRAPPED_TEMPLATES, getWrappedPalette, getWrappedTemplate, type WrappedTemplate } from '../data/wrappedTemplates';
import { saveMediaBlob, getMediaBlob, readFileAsDataUrl, stripJpegMetadata, hasExpectedMediaSignature } from '../lib/mediaStore';
import { buildFragmentLink, type PublicWrappedPayload } from '../lib/sharing';
import { printHtmlDocument } from '../lib/printHtml';
import { MediaPreview } from './MediaPreview';

type Props = {
  projects: WrappedProject[];
  mediaAssets: MediaAsset[];
  people: Person[];
  ownerName: string;
  isRegistered: boolean;
  cloudSyncEnabled: boolean;
  onProjectsChange: (projects: WrappedProject[]) => void;
  onMediaChange: (assets: MediaAsset[]) => void;
  notify: (message: string) => void;
};

type EditorTab = 'story' | 'media' | 'people' | 'design';
type View = 'library' | 'templates' | 'editor' | 'preview';
type Slide = { kind: string; title: string; body: string; mediaId?: string };

const EXPERIENCE_TYPES: { id: WrappedProject['experienceType']; label: string; description: string }[] = [
  { id: 'personal', label: 'My year', description: 'Your moments, milestones and reflections.' },
  { id: 'creator', label: 'Creator year', description: 'Projects, creative work and highlights.' },
  { id: 'family', label: 'Family', description: 'A year of shared family memories.' },
  { id: 'friends', label: 'Friends', description: 'The people who made the year brighter.' },
  { id: 'relationship', label: 'Our story', description: 'A shared story for two.' },
  { id: 'appreciation', label: 'Appreciation', description: 'A thank-you experience for someone special.' },
  { id: 'community', label: 'Community', description: 'A year shaped by a group of people.' },
];

const uid = () => `wrapped-${crypto.randomUUID()}`;
const nowIso = () => new Date().toISOString();
const clean = (value: string, max = 4000) => value.trim().slice(0, max);
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] || char));
const downloadBlob = (name: string, blob: Blob) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
};

function makeProject(template: WrappedTemplate, ownerName: string, type: WrappedProject['experienceType'] = 'personal'): WrappedProject {
  const date = nowIso();
  return {
    id: uid(), year: 2026, title: type === 'appreciation' ? 'A little thank you for you' : 'My 2026, in stories',
    ownerName: ownerName.slice(0, 100), recipient: '', experienceType: type, templateId: template.id,
    outputFormat: template.format, theme: template.id === 'the-year-in-frames' || template.id === 'our-family-album' || template.id === 'a-thousand-thank-yous' || template.id === 'a-letter-to-my-people' ? 'warm' : 'midnight',
    intro: 'Before the year ends, let’s remember the moments and people that made it matter.',
    highlights: '', achievements: '', lessons: '', gratitude: '', wishes: 'Here’s to a new year filled with good people, meaningful moments and fresh possibilities.',
    people: [], mediaIds: [], status: 'draft', createdAt: date, updatedAt: date,
  };
}

function buildSlides(project: WrappedProject, assets: MediaAsset[] = [], includeStats = true): Slide[] {
  const template = getWrappedTemplate(project.templateId);
  const slides: Slide[] = [{ kind: 'Opening', title: project.title || `${project.year}, in stories`, body: project.intro || 'The people. The moments. The memories.' }];
  const orderedAssets = project.mediaIds.map(id => assets.find(asset => asset.id === id)).filter((asset): asset is MediaAsset => Boolean(asset));
  const mediaSlides = orderedAssets.map((asset, index) => ({
    kind: asset.kind === 'video' ? 'A year in motion' : 'A moment to keep',
    title: asset.caption || `${asset.kind === 'video' ? 'Moving memory' : 'Memory'} · ${index + 1}`,
    body: asset.name,
    mediaId: asset.id,
  }));
  const statsSlide: Slide | null = includeStats ? {
    kind: 'Your year, in numbers', title: 'A collection of moments',
    body: `${orderedAssets.filter(asset => asset.kind === 'image').length} photographs selected · ${orderedAssets.filter(asset => asset.kind === 'video').length} videos selected · ${project.people.length} people named · ${orderedAssets.length} memories included.`,
  } : null;
  const highlightsSlide = project.highlights.trim() ? { kind: 'Highlights', title: 'The moments that stayed', body: project.highlights } : null;
  const milestoneSlide = project.achievements.trim() ? { kind: 'Milestones', title: 'Things worth celebrating', body: project.achievements } : null;
  const lessonSlide = project.lessons.trim() ? { kind: 'Reflection', title: 'What this year taught me', body: project.lessons } : null;
  const peopleSlide = project.people.length ? { kind: 'People', title: 'The people who made it ours', body: project.people.join(' · ') } : null;
  const gratitudeSlide = project.gratitude.trim() ? { kind: 'Appreciation', title: 'A thank you from the heart', body: project.gratitude } : null;
  const wishesSlide = project.wishes.trim() ? { kind: 'Next chapter', title: 'Here’s to what comes next', body: project.wishes } : null;
  const content = [highlightsSlide, milestoneSlide, lessonSlide, peopleSlide, gratitudeSlide, wishesSlide].filter((slide): slide is Slide => Boolean(slide));

  const append = (...items: (Slide | null)[]) => slides.push(...items.filter((slide): slide is Slide => Boolean(slide)));
  switch (template.storyStyle) {
    case 'stats': append(statsSlide, ...mediaSlides, ...content); break;
    case 'video': case 'vertical': append(
      ...mediaSlides.filter(slide => orderedAssets.find(asset => asset.id === slide.mediaId)?.kind === 'video'),
      ...content,
      ...mediaSlides.filter(slide => orderedAssets.find(asset => asset.id === slide.mediaId)?.kind !== 'video'),
    ); break;
    case 'chapters': append(highlightsSlide, ...mediaSlides, milestoneSlide, lessonSlide, peopleSlide, gratitudeSlide, wishesSlide); break;
    case 'creator': append(statsSlide, ...mediaSlides.filter(slide => orderedAssets.find(asset => asset.id === slide.mediaId)?.kind === 'video'), milestoneSlide, highlightsSlide, lessonSlide, ...mediaSlides.filter(slide => orderedAssets.find(asset => asset.id === slide.mediaId)?.kind !== 'video'), wishesSlide); break;
    case 'mixed': append(...mediaSlides, highlightsSlide, milestoneSlide, peopleSlide, lessonSlide, gratitudeSlide, wishesSlide); break;
    case 'milestone': append(milestoneSlide, ...mediaSlides, highlightsSlide, lessonSlide, gratitudeSlide, wishesSlide); break;
    case 'friendship': append(peopleSlide, ...mediaSlides, highlightsSlide, gratitudeSlide, lessonSlide, wishesSlide); break;
    case 'relationship': append(...mediaSlides, highlightsSlide, peopleSlide, gratitudeSlide, wishesSlide); break;
    case 'people': append(peopleSlide, ...mediaSlides, highlightsSlide, gratitudeSlide, wishesSlide); break;
    case 'editorial': case 'family': append(...mediaSlides, highlightsSlide, peopleSlide, gratitudeSlide, milestoneSlide, wishesSlide); break;
    case 'letter': append(peopleSlide, gratitudeSlide, ...mediaSlides, lessonSlide, wishesSlide); break;
    case 'wall': case 'gratitude': case 'dedication': append(peopleSlide, gratitudeSlide, ...mediaSlides, wishesSlide); break;
    case 'future': append(lessonSlide, milestoneSlide, wishesSlide, ...mediaSlides, gratitudeSlide); break;
    case 'celebration': append(statsSlide, ...mediaSlides, highlightsSlide, peopleSlide, gratitudeSlide, wishesSlide); break;
    default: append(...mediaSlides, ...content); break;
  }
  slides.push({ kind: 'Closing', title: 'Thank you for being part of my year.', body: `${project.ownerName || 'With gratitude'} · A Year of Us · ${project.year} → ${project.year + 1}` });
  return slides;
}

function templateIcon(style: WrappedTemplate['storyStyle']) {
  switch (style) {
    case 'stats': case 'milestone': return <BarChart3 size={19} />;
    case 'video': case 'vertical': return <Film size={19} />;
    case 'creator': return <Clapperboard size={19} />;
    case 'family': case 'friendship': case 'relationship': case 'people': return <Users size={19} />;
    case 'gratitude': case 'letter': case 'dedication': case 'wall': return <Heart size={19} />;
    case 'celebration': return <Sparkles size={19} />;
    case 'future': return <ArrowRight size={19} />;
    default: return <BookOpen size={19} />;
  }
}

export default function WrappedStudio({ projects, mediaAssets, people, ownerName, isRegistered, cloudSyncEnabled, onProjectsChange, onMediaChange, notify }: Props) {
  const [view, setView] = useState<View>('library');
  const [tab, setTab] = useState<EditorTab>('story');
  const [activeProject, setActiveProject] = useState<WrappedProject | null>(null);
  const [collection, setCollection] = useState('All templates');
  const [previewIndex, setPreviewIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [personInput, setPersonInput] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const activeTemplate = activeProject ? getWrappedTemplate(activeProject.templateId) : null;
  const visualMediaAssets = useMemo(() => mediaAssets.filter(asset => asset.kind === 'image' || asset.kind === 'video'), [mediaAssets]);
  const selectedAssets = useMemo(() => activeProject ? activeProject.mediaIds.map(id => visualMediaAssets.find(asset => asset.id === id)).filter((asset): asset is MediaAsset => Boolean(asset)) : [], [activeProject, visualMediaAssets]);
  const slides = useMemo(() => activeProject ? buildSlides(activeProject, selectedAssets) : [], [activeProject, selectedAssets]);
  const collections = ['All templates', ...Array.from(new Set(WRAPPED_TEMPLATES.map(item => item.collection)))];
  const visibleTemplates = collection === 'All templates' ? WRAPPED_TEMPLATES : WRAPPED_TEMPLATES.filter(item => item.collection === collection);

  const persistProject = (next: WrappedProject) => {
    const updated = { ...next, updatedAt: nowIso() };
    setActiveProject(updated);
    onProjectsChange([updated, ...projects.filter(project => project.id !== updated.id)]);
  };

  const update = (patch: Partial<WrappedProject>) => {
    if (!activeProject) return;
    persistProject({ ...activeProject, ...patch });
  };

  const startProject = (template: WrappedTemplate, type?: WrappedProject['experienceType']) => {
    const matchingType = type || (template.storyStyle === 'friendship' ? 'friends' : template.storyStyle === 'family' ? 'family' : template.storyStyle === 'relationship' ? 'relationship' : template.storyStyle === 'gratitude' || template.storyStyle === 'letter' || template.storyStyle === 'dedication' ? 'appreciation' : 'personal');
    const project = makeProject(template, ownerName || '', matchingType);
    setActiveProject(project);
    setTab('story');
    setView('editor');
    onProjectsChange([project, ...projects]);
  };

  const openProject = (project: WrappedProject) => {
    setActiveProject(project);
    setTab('story');
    setView('editor');
  };

  const deleteProject = (project: WrappedProject) => {
    if (!window.confirm(`Delete “${project.title}” from this workspace? Its media files will remain in your Media Library.`)) return;
    onProjectsChange(projects.filter(item => item.id !== project.id));
    if (activeProject?.id === project.id) setActiveProject(null);
    notify('Wrapped project removed. Media remains in your library.');
  };

  const addFiles = async (files: FileList | File[]) => {
    if (!activeProject) return;
    const incoming = Array.from(files);
    if (!incoming.length) return;
    setBusy(true);
    const created: MediaAsset[] = [];
    const errors: string[] = [];
    const checksumSkipped: string[] = [];
    for (const file of incoming) {
      const isImage = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(file.type);
      const isVideo = ['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg'].includes(file.type);
      if (!isImage && !isVideo) { errors.push(`${file.name}: unsupported format`); continue; }
      const maxBytes = isVideo ? 100 * 1024 * 1024 : 25 * 1024 * 1024;
      if (file.size > maxBytes) { errors.push(`${file.name}: exceeds ${isVideo ? '100 MB' : '25 MB'}`); continue; }
      if (file.size === 0) { errors.push(`${file.name}: empty file`); continue; }
      try {
        if (!await hasExpectedMediaSignature(file, file.type)) {
          errors.push(`${file.name}: file content does not match its declared format`);
          continue;
        }
        const id = `wrapped-media-${crypto.randomUUID()}`;
        const safeFile = isImage && file.type === 'image/jpeg' ? await stripJpegMetadata(file) : file;
        // Avoid reading very large video files into an additional in-memory buffer just to hash them.
        const checksum = safeFile.size <= 25 * 1024 * 1024
          ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await safeFile.arrayBuffer())), byte => byte.toString(16).padStart(2, '0')).join('')
          : undefined;
        if (checksum && mediaAssets.concat(created).some(asset => asset.checksum === checksum)) {
          errors.push(`${file.name}: duplicate content already exists in your Media Library`);
          continue;
        }
        await saveMediaBlob(id, safeFile);
        created.push({
          id, name: file.name.slice(0, 180), mimeType: safeFile.type, size: safeFile.size,
          createdAt: new Date(file.lastModified || Date.now()).toISOString(), kind: isVideo ? 'video' : 'image',
          caption: '', tags: [`wrapped-${activeProject.year}`], people: [], ...(checksum ? { checksum } : {}),
        });
        if (!checksum) checksumSkipped.push(file.name);
      } catch (error) {
        errors.push(`${file.name}: ${error instanceof Error ? error.message : 'could not save'}`);
      }
    }
    if (created.length) {
      onMediaChange([...created, ...mediaAssets.filter(asset => !created.some(item => item.id === asset.id))]);
      update({ mediaIds: [...activeProject.mediaIds, ...created.map(asset => asset.id)] });
    }
    if (fileInput.current) fileInput.current.value = '';
    setBusy(false);
    if (created.length) notify(`${created.length} media file${created.length === 1 ? '' : 's'} added to this Wrapped.`);
    if (errors.length) notify(`Some files were skipped: ${errors.slice(0, 2).join('; ')}${errors.length > 2 ? ` and ${errors.length - 2} more` : ''}.`);
    if (checksumSkipped.length) notify(`${checksumSkipped.length} large video file(s) were added without full-file duplicate hashing to reduce memory use.`);
  };

  const toggleMedia = (asset: MediaAsset) => {
    if (!activeProject) return;
    const has = activeProject.mediaIds.includes(asset.id);
    update({ mediaIds: has ? activeProject.mediaIds.filter(id => id !== asset.id) : [...activeProject.mediaIds, asset.id] });
  };

  const moveMedia = (id: string, direction: -1 | 1) => {
    if (!activeProject) return;
    const index = activeProject.mediaIds.indexOf(id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= activeProject.mediaIds.length) return;
    const next = [...activeProject.mediaIds];
    [next[index], next[target]] = [next[target], next[index]];
    update({ mediaIds: next });
  };

  const addPerson = () => {
    const value = clean(personInput, 80);
    if (!value || !activeProject || activeProject.people.some(person => person.toLowerCase() === value.toLowerCase())) return;
    update({ people: [...activeProject.people, value] });
    setPersonInput('');
  };

  const exportStoryHtml = async (): Promise<string> => {
    if (!activeProject) throw new Error('Open a Wrapped project first.');
    const embedded = new Map<string, { asset: MediaAsset; dataUrl: string }>();
    let totalBytes = 0;
    for (const asset of selectedAssets) {
      const blob = await getMediaBlob(asset.id);
      if (!blob) throw new Error(`The selected media file “${asset.name}” is missing from this browser. Restore it to the Media Library or remove it from this Wrapped before exporting.`);
      totalBytes += blob.size;
      if (totalBytes > 24 * 1024 * 1024) throw new Error('This keepsake is larger than the 24 MB local export limit. Remove some media or export the full encrypted workspace backup.');
      embedded.set(asset.id, { asset, dataUrl: await readFileAsDataUrl(blob) });
    }

    const sceneHtml = slides.map((slide, index) => {
      const media = slide.mediaId ? embedded.get(slide.mediaId) : undefined;
      const mediaHtml = media
        ? media.asset.kind === 'video'
          ? `<figure class="scene-media"><video controls playsinline preload="metadata" src="${media.dataUrl}"></video><figcaption>${escapeHtml(media.asset.caption || media.asset.name)}</figcaption></figure>`
          : `<figure class="scene-media"><img loading="lazy" src="${media.dataUrl}" alt="${escapeHtml(media.asset.caption || media.asset.name)}"><figcaption>${escapeHtml(media.asset.caption || media.asset.name)}</figcaption></figure>`
        : '';
      const sceneClass = index === 0 ? 'scene scene-opening' : index === slides.length - 1 ? 'scene scene-closing' : 'scene';
      return `<article class="${sceneClass}"><p class="eyebrow">${escapeHtml(slide.kind)}</p>${mediaHtml}<h2>${escapeHtml(slide.title)}</h2><p class="scene-body">${escapeHtml(slide.body)}</p></article>`;
    }).join('');

    const palette = getWrappedPalette(activeProject.theme);
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${escapeHtml(activeProject.title)} · A Year of Us</title><style>*{box-sizing:border-box}body{margin:0;background:${palette.background};color:${palette.foreground};font:16px/1.7 Inter,Arial,sans-serif}.wrap{max-width:920px;margin:auto;padding:24px}.scene{min-height:45vh;display:flex;flex-direction:column;justify-content:center;margin:0 0 18px;padding:clamp(24px,6vw,58px);border:1px solid ${palette.accent}55;border-radius:22px;background:radial-gradient(circle at 85% 10%,${palette.accent}20,transparent 42%);break-inside:avoid}.scene-opening,.scene-closing{min-height:75vh}.eyebrow{font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:${palette.accent};font-weight:700}.scene h2{font:500 clamp(30px,7vw,62px)/1.08 Georgia,serif;margin:12px 0}.scene-body{max-width:700px;white-space:pre-wrap;font-size:clamp(15px,2vw,19px)}.scene-media{margin:15px 0 22px}.scene-media img,.scene-media video{display:block;width:100%;max-height:65vh;object-fit:contain;border-radius:14px;background:#080d18}.scene-media figcaption{font-size:12px;opacity:.7;margin-top:8px}.brand-footer{text-align:center;padding:30px 10px;color:${palette.accent};letter-spacing:.12em;font-size:10px}@page{size:A4;margin:16mm}@media print{.wrap{padding:0}.scene{margin:0;border:0;border-radius:0;min-height:90vh;page-break-after:always}.scene-media video{display:none}}@media(max-width:600px){.wrap{padding:10px}.scene{min-height:40vh;padding:22px 18px;border-radius:14px}.scene-opening,.scene-closing{min-height:68vh}}</style></head><body><main class="wrap">${sceneHtml}<footer class="brand-footer">A YEAR OF US · ${activeProject.year} → ${activeProject.year + 1}<br>ONE YEAR. COUNTLESS STORIES. ENDLESS REASONS TO BE GRATEFUL.</footer></main></body></html>`;
  };

  const exportHtml = async (print = false) => {
    setBusy(true);
    try {
      const html = await exportStoryHtml();
      if (print) {
        if (!printHtmlDocument(html)) throw new Error('The print view could not be opened in this browser.');
        notify('Print view opened. Choose Save as PDF in your browser.');
      } else {
        downloadBlob(`a-year-of-us-${activeProject?.year || 2026}-wrapped.html`, new Blob([html], { type: 'text/html;charset=utf-8' }));
        notify('Self-contained HTML keepsake downloaded with selected media. You can send the file to recipients.');
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not export this Wrapped.');
    } finally { setBusy(false); }
  };

  const shareTextLink = async () => {
    if (!activeProject) return;
    const payload: PublicWrappedPayload = {
      kind: 'public-wrapped', version: 1, year: activeProject.year,
      title: clean(activeProject.title, 180), ownerName: clean(activeProject.ownerName, 100),
      recipient: clean(activeProject.recipient, 120), experienceType: activeProject.experienceType,
      templateId: activeProject.templateId, theme: activeProject.theme,
      intro: clean(activeProject.intro, 1500), highlights: clean(activeProject.highlights, 1800),
      achievements: clean(activeProject.achievements, 1200), lessons: clean(activeProject.lessons, 1200),
      gratitude: clean(activeProject.gratitude, 1200), wishes: clean(activeProject.wishes, 1000),
      people: activeProject.people.slice(0, 20), publishedAt: nowIso(),
    };
    if (!window.confirm('This share link contains the written story only, not your selected photos or videos. Anyone who receives or is forwarded the link can read the included text. Continue?')) return;
    try {
      const link = buildFragmentLink('share', payload as unknown as Record<string, unknown>);
      if (navigator.share) await navigator.share({ title: payload.title, text: 'A little piece of my year, made with A Year of Us.', url: link });
      else if (navigator.clipboard) {
        await navigator.clipboard.writeText(link);
        notify('Text-only Wrapped link copied. Photos and videos are not included in this link; download the HTML keepsake to share your selected media.');
      } else downloadBlob('a-year-of-us-wrapped-link.txt', new Blob([link], { type: 'text/plain' }));
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not create a share link. Shorten the text and try again.');
    }
  };

  const saveAndPreview = () => {
    if (!activeProject) return;
    if (!activeProject.title.trim() || !activeProject.ownerName.trim()) return notify('Add a title and your name before previewing.');
    setPreviewIndex(0);
    setView('preview');
  };

  const themeClass = activeProject?.theme || 'midnight';
  const activePalette = activeProject ? getWrappedPalette(activeProject.theme) : getWrappedPalette('midnight');

  if (view === 'library') return (
    <section className="wrapped-page">
      <div className="wrapped-hero">
        <div className="wrapped-hero-copy">
          <span className="wrapped-kicker"><Sparkles size={14} /> THE TECHSPACE PRESENTS · 2026 EDITION</span>
          <h1>A Year of <em>Us.</em></h1>
          <h2>Your year. Your people. Your story.</h2>
          <p>Bring your photographs, videos and favourite memories together. Create a personal 2026 Wrapped, thank the people who mattered and share a story worth keeping.</p>
          <div className="wrapped-hero-actions">
            <button className="wrapped-primary" onClick={() => setView('templates')}><Sparkles size={16} /> Create your 2026 Wrapped <ArrowRight size={15} /></button>
            <button className="wrapped-secondary" onClick={() => setView('templates')}>Explore templates <ArrowRight size={14} /></button>
          </div>
          <div className="wrapped-trust-row"><span><LockKeyhole size={13} /> Local-first creation</span><span><Users size={13} /> Guest friendly</span><span><Film size={13} /> Photos & video</span></div>
        </div>
        <div className="wrapped-hero-art" aria-hidden="true">
          <div className="wrapped-art-orbit" />
          <div className="wrapped-art-photo photo-one">THE MOMENTS</div>
          <div className="wrapped-art-photo photo-two">THE PEOPLE</div>
          <div className="wrapped-art-cover"><small>2026</small><strong>Wrapped</strong><em>Thank you.</em><span>A YEAR OF US</span></div>
          <div className="wrapped-art-spark">✦</div>
        </div>
      </div>

      <div className="wrapped-access-note">
        <div><span className="wrapped-status-dot" /> {isRegistered ? 'SIGNED-IN EXPERIENCE' : 'GUEST EXPERIENCE'} </div>
        <p>{isRegistered ? 'Your workspace is connected to an account. Local media stays on this device unless you explicitly export or upload it through a configured media service.' : 'Create without an account. Projects and selected media are saved in this browser. Export a keepsake before changing devices or clearing browser data.'}</p>
        {isRegistered && cloudSyncEnabled && <small>Optional cloud sync is enabled for workspace records. Local media blobs are not included in the existing cloud-sync service.</small>}
      </div>

      <div className="wrapped-section-head">
        <div><span className="eyebrow-small">YOUR STORIES</span><h2>Pick up where you left off</h2><p>Your drafts stay in this browser workspace. Registered workspace records may sync when cloud sync is enabled.</p></div>
        <button className="wrapped-outline" onClick={() => setView('templates')}><Plus size={15} /> New Wrapped</button>
      </div>
      {projects.length ? <div className="wrapped-project-grid">{projects.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(project => {
        const template = getWrappedTemplate(project.templateId);
        return <article className="wrapped-project-card" key={project.id}>
          <div className="wrapped-project-preview" style={{ background: template.background, color: template.foreground, borderColor: `${template.accent}66` }}>
            <span>{project.year} · A YEAR OF US</span><strong>{project.title}</strong><i>{template.name}</i><b>{project.mediaIds.length} selected memories</b>
          </div>
          <div className="wrapped-project-meta"><div><strong>{project.title}</strong><small>{project.status === 'published' ? 'Published' : 'Draft'} · Updated {new Date(project.updatedAt).toLocaleDateString()}</small></div><button className="wrapped-icon-btn" onClick={() => deleteProject(project)} aria-label={`Delete ${project.title}`}><Trash2 size={15}/></button></div>
          <button className="wrapped-card-open" onClick={() => openProject(project)}>Continue editing <ArrowRight size={14}/></button>
        </article>;
      })}</div> : <div className="wrapped-empty"><div className="wrapped-empty-icon"><BookOpen size={26}/></div><h3>Your next favourite story starts here.</h3><p>You have no Wrapped projects yet. Choose a template and begin with your real memories.</p><button className="wrapped-primary" onClick={() => setView('templates')}><Sparkles size={15}/> Choose your first template</button></div>}

      <div className="wrapped-collections-row"><div><span className="eyebrow-small">THE TEMPLATE UNIVERSE</span><h2>18 ways to tell your year.</h2><p>Different stories deserve different visual treatments. Pick the one that feels right.</p></div><button className="wrapped-outline" onClick={() => setView('templates')}>Browse all templates <ArrowRight size={14}/></button></div>
      <div className="wrapped-mini-templates">{WRAPPED_TEMPLATES.slice(0, 4).map(template => <button key={template.id} onClick={() => startProject(template)} style={{ background: template.background, color: template.foreground, borderColor: `${template.accent}77` }}><span>{template.badge}</span><strong>{template.name}</strong><small>{template.description}</small></button>)}</div>
    </section>
  );

  if (view === 'templates') return (
    <section className="wrapped-page">
      <div className="wrapped-subnav"><button className="wrapped-back" onClick={() => setView('library')}><ArrowLeft size={15}/> Back to Wrapped Studio</button><span>2026 WRAPPED · TEMPLATE LIBRARY</span></div>
      <div className="wrapped-section-head"><div><span className="eyebrow-small">START WITH A STORY SHAPE</span><h1>Choose your way to remember.</h1><p>Each template has its own scene structure, visual direction and preferred media.</p></div><span className="wrapped-template-count">18 ORIGINAL TEMPLATES</span></div>
      <div className="wrapped-filter-row">{collections.map(item => <button key={item} className={collection === item ? 'selected' : ''} onClick={() => setCollection(item)}>{item}</button>)}</div>
      <div className="wrapped-template-grid">{visibleTemplates.map(template => <button className="wrapped-template-card" key={template.id} onClick={() => startProject(template)} style={{ '--template-bg': template.background, '--template-fg': template.foreground, '--template-accent': template.accent } as CSSProperties}>
        <div className="wrapped-template-art"><span className="wrapped-template-icon">{templateIcon(template.storyStyle)}</span><span className="wrapped-template-pill">{template.badge}</span><strong>{template.name}</strong><i>{template.storyStyle === 'stats' ? 'Your year, in real numbers.' : template.storyStyle === 'letter' ? 'A note worth keeping.' : template.storyStyle === 'video' ? 'The year, in motion.' : 'The people. The moments. The memories.'}</i><div className="wrapped-template-lines"><span/><span/><span/></div></div>
        <div className="wrapped-template-info"><strong>{template.name}</strong><small>{template.collection}</small><p>{template.description}</p><span>Use this template <ArrowRight size={13}/></span></div>
      </button>)}</div>
    </section>
  );

  if (view === 'preview' && activeProject && activeTemplate) {
    const slide = slides[previewIndex] || slides[0];
    const asset = slide.mediaId ? mediaAssets.find(item => item.id === slide.mediaId) : undefined;
    return <section className="wrapped-page">
      <div className="wrapped-subnav"><button className="wrapped-back" onClick={() => setView('editor')}><ArrowLeft size={15}/> Back to editor</button><span>RECIPIENT PREVIEW · {previewIndex + 1} / {slides.length}</span></div>
      <div className="wrapped-preview-layout">
        <div className={`wrapped-preview-stage theme-${themeClass} format-${activeProject.outputFormat}`} style={{ '--preview-bg': activePalette.background, '--preview-fg': activePalette.foreground, '--preview-accent': activePalette.accent } as CSSProperties}>
          <span className="wrapped-preview-kicker">A YEAR OF US · {activeProject.year} WRAPPED</span>
          <span className="wrapped-preview-progress">{slides.map((item, index) => <i key={`${item.kind}-${index}`} className={index <= previewIndex ? 'done' : ''}/>)}</span>
          {asset ? <div className="wrapped-preview-media"><MediaPreview asset={asset} className="wrapped-preview-asset" objectFit="contain"/></div> : <div className="wrapped-preview-orbit"><span>✦</span></div>}
          <span className="wrapped-preview-type">{slide.kind.toUpperCase()}</span>
          <h1>{slide.title}</h1>
          {slide.body && <p>{slide.body}</p>}
          {previewIndex === slides.length - 1 && <small className="wrapped-preview-signature">{activeProject.ownerName} · THE TECHSPACE PRESENTS</small>}
          <div className="wrapped-preview-controls"><button onClick={() => setPreviewIndex(index => Math.max(0, index - 1))} disabled={previewIndex === 0} aria-label="Previous scene"><ChevronLeft size={18}/></button><span>{previewIndex + 1} / {slides.length}</span><button onClick={() => setPreviewIndex(index => Math.min(slides.length - 1, index + 1))} disabled={previewIndex === slides.length - 1} aria-label="Next scene"><ChevronRight size={18}/></button></div>
        </div>
        <aside className="wrapped-preview-side"><span className="eyebrow-small">YOUR STORY IS TAKING SHAPE</span><h2>{activeProject.title}</h2><p>Preview each scene in the order your recipient will experience it. This preview uses your selected memories and the words you supplied.</p><div className="wrapped-preview-counts"><span><ImageIcon size={15}/>{selectedAssets.filter(item => item.kind === 'image').length} photos</span><span><Video size={15}/>{selectedAssets.filter(item => item.kind === 'video').length} videos</span><span><Layers size={15}/>{slides.length} scenes</span></div><button className="wrapped-primary" onClick={() => setView('editor')}><Save size={15}/> Return to edit</button><button className="wrapped-outline" disabled={busy} onClick={() => void exportHtml(false)}><Download size={15}/> {busy ? 'Preparing…' : 'Download keepsake with media'}</button><button className="wrapped-outline" disabled={busy} onClick={() => void exportHtml(true)}><FileImage size={15}/> Print / Save as PDF</button><button className="wrapped-share-btn" onClick={() => void shareTextLink()}><Share2 size={15}/> Share text-only link</button><small className="wrapped-privacy-note">Text links do not carry photos or videos. The downloadable HTML keepsake embeds selected media within a local export size limit.</small></aside>
      </div>
    </section>;
  }

  if (view === 'editor' && activeProject && activeTemplate) return (
    <section className="wrapped-page">
      <div className="wrapped-subnav"><button className="wrapped-back" onClick={() => setView('library')}><ArrowLeft size={15}/> All projects</button><span>WRAPPED STUDIO · {activeProject.year}</span><div className="wrapped-subnav-actions"><span className="wrapped-saved-indicator"><CheckCircle2 size={13}/> Saved locally</span><button className="wrapped-outline compact" onClick={saveAndPreview}><Eye size={14}/> Preview</button></div></div>
      <div className="wrapped-editor-heading"><div><span className="eyebrow-small">YOUR STORY, YOUR WAY</span><h1>Build your <em>2026 Wrapped.</em></h1><p>Start with your words, bring in the memories you choose, then preview the experience as a recipient.</p></div><div className="wrapped-editor-template"><span style={{ background: activeTemplate.background, color: activeTemplate.foreground, borderColor: activeTemplate.accent }}>{templateIcon(activeTemplate.storyStyle)}</span><div><strong>{activeTemplate.name}</strong><small>{activeTemplate.collection}</small></div><button className="wrapped-text-btn" onClick={() => setView('templates')}>Change</button></div></div>
      <div className="wrapped-editor-progress"><button type="button" className={tab === 'story' ? 'active' : ''} onClick={() => setTab('story')}>01 · Your story</button><button type="button" className={tab === 'media' ? 'active' : ''} onClick={() => setTab('media')}>02 · Your media</button><button type="button" className={tab === 'people' ? 'active' : ''} onClick={() => setTab('people')}>03 · Your people</button><button type="button" className={tab === 'design' ? 'active' : ''} onClick={() => setTab('design')}>04 · Make it yours</button></div>
      <div className="wrapped-editor-grid">
        <div className="wrapped-editor-main">
          {tab === 'story' && <div className="wrapped-form-card">
            <div className="wrapped-form-heading"><span>01</span><div><h2>Start with the story.</h2><p>These details shape the opening and closing scenes. You can leave any optional section empty.</p></div></div>
            <div className="wrapped-form-grid">
              <label>Experience type<select value={activeProject.experienceType} onChange={event => update({ experienceType: event.target.value as WrappedProject['experienceType'] })}>{EXPERIENCE_TYPES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
              <label>Year<select value={activeProject.year} onChange={event => update({ year: Number(event.target.value) })}>{[2026, 2025, 2024, 2023].map(year => <option key={year} value={year}>{year}</option>)}</select></label>
              <label className="full">Wrapped title<input maxLength={180} value={activeProject.title} onChange={event => update({ title: event.target.value })} placeholder="My 2026, in stories"/></label>
              <label>Your name<input maxLength={100} value={activeProject.ownerName} onChange={event => update({ ownerName: event.target.value })} placeholder="Who is sharing this story?"/></label>
              <label>For someone (optional)<input maxLength={120} value={activeProject.recipient} onChange={event => update({ recipient: event.target.value })} placeholder="A friend, family member or group"/></label>
              <label className="full">Opening message<textarea rows={3} maxLength={2000} value={activeProject.intro} onChange={event => update({ intro: event.target.value })} placeholder="Before the year ends…"/></label>
              <label className="full">Favourite moments<textarea rows={4} maxLength={6000} value={activeProject.highlights} onChange={event => update({ highlights: event.target.value })} placeholder="What moments do you want to remember?"/></label>
              <label className="full">Achievements and milestones<textarea rows={3} maxLength={4000} value={activeProject.achievements} onChange={event => update({ achievements: event.target.value })} placeholder="What are you proud of this year?"/></label>
              <label className="full">Lessons and reflections<textarea rows={3} maxLength={4000} value={activeProject.lessons} onChange={event => update({ lessons: event.target.value })} placeholder="What did this year teach you?"/></label>
              <label className="full">A thank you<textarea rows={3} maxLength={4000} value={activeProject.gratitude} onChange={event => update({ gratitude: event.target.value })} placeholder="To everyone who made this year matter…"/></label>
              <label className="full">Hopes for the next chapter<textarea rows={3} maxLength={3000} value={activeProject.wishes} onChange={event => update({ wishes: event.target.value })} placeholder="Here's to 2027…"/></label>
            </div>
          </div>}

          {tab === 'media' && <div className="wrapped-form-card">
            <div className="wrapped-form-heading"><span>02</span><div><h2>Bring your memories.</h2><p>Choose the photographs and videos you want to include. Files stay in this browser's media library until you export or configure a media-hosting service.</p></div></div>
            <div className="wrapped-upload-panel"><div className="wrapped-upload-icon"><Upload size={22}/></div><h3>Add photos and videos</h3><p>JPG, PNG, WebP, GIF, AVIF, MP4, WebM or MOV. Images up to 25 MB and videos up to 100 MB each. File signatures are checked before saving. Duplicate checks use SHA-256 up to 25 MB; larger videos skip full-file hashing to reduce memory use. Common JPEG EXIF/IPTC metadata is removed locally; other formats are not metadata-stripped yet.</p><button className="wrapped-primary" onClick={() => fileInput.current?.click()} disabled={busy}><Plus size={15}/>{busy ? 'Adding media…' : 'Choose files'}</button><input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm,video/quicktime,video/ogg" multiple hidden onChange={event => { if (event.target.files) void addFiles(event.target.files); }}/></div>
            <div className="wrapped-media-summary"><span><ImageIcon size={15}/> {selectedAssets.filter(asset => asset.kind === 'image').length} photos selected</span><span><Video size={15}/> {selectedAssets.filter(asset => asset.kind === 'video').length} videos selected</span><strong>{selectedAssets.length} memories</strong></div>
            {selectedAssets.length > 0 && <div className="wrapped-selected-media">{selectedAssets.map((asset, index) => <article key={asset.id}><div className="wrapped-selected-thumb"><MediaPreview asset={asset} className="wrapped-media-thumb" objectFit="cover"/></div><div className="wrapped-selected-meta"><strong>{asset.name}</strong><small>{asset.kind} · {(asset.size / 1024 / 1024).toFixed(1)} MB</small></div><div className="wrapped-order-controls"><button onClick={() => moveMedia(asset.id, -1)} disabled={index === 0} aria-label="Move media earlier"><ChevronLeft size={14}/></button><button onClick={() => moveMedia(asset.id, 1)} disabled={index === selectedAssets.length - 1} aria-label="Move media later"><ChevronRight size={14}/></button><button onClick={() => toggleMedia(asset)} aria-label="Remove from this Wrapped"><X size={14}/></button></div></article>)}</div>}
            <div className="wrapped-library-picker"><h3>Or choose from your existing Media Library</h3><p>Only items you select will appear in this Wrapped.</p>{visualMediaAssets.length ? <div className="wrapped-library-list">{visualMediaAssets.map(asset => <label key={asset.id} className={activeProject.mediaIds.includes(asset.id) ? 'chosen' : ''}><input type="checkbox" checked={activeProject.mediaIds.includes(asset.id)} onChange={() => toggleMedia(asset)}/><span className="wrapped-file-icon">{asset.kind === 'video' ? <Video size={15}/> : <ImageIcon size={15}/>}</span><span><strong>{asset.name}</strong><small>{asset.kind} · {(asset.size / 1024 / 1024).toFixed(1)} MB</small></span><Check size={15}/></label>)}</div> : <p className="wrapped-muted-empty">Your media library is empty. Choose files above to begin.</p>}</div>
            <p className="wrapped-privacy-note"><LockKeyhole size={13}/> Media is stored locally in this browser. Do not assume it is included in cloud sync or a text-only share link.</p>
          </div>}

          {tab === 'people' && <div className="wrapped-form-card">
            <div className="wrapped-form-heading"><span>03</span><div><h2>Celebrate your people.</h2><p>Add the people you want to recognise. Names are supplied by you; the app does not guess relationships from photographs.</p></div></div>
            <div className="wrapped-add-person"><input value={personInput} onChange={event => setPersonInput(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addPerson(); }}} maxLength={80} placeholder="Add a name to this story"/><button className="wrapped-primary" onClick={addPerson} disabled={!personInput.trim()}><Plus size={14}/> Add person</button></div>
            {people.length > 0 && <div className="wrapped-known-people"><h3>From your people directory</h3><div>{people.map(person => <button key={person.id} className={activeProject.people.includes(person.name) ? 'selected' : ''} onClick={() => update({ people: activeProject.people.includes(person.name) ? activeProject.people.filter(name => name !== person.name) : [...activeProject.people, person.name] })}><span>{person.initials || person.name.slice(0, 1)}</span>{person.name}{activeProject.people.includes(person.name) && <Check size={13}/>}</button>)}</div></div>}
            <div className="wrapped-added-people"><h3>People in this Wrapped</h3>{activeProject.people.length ? activeProject.people.map(name => <span key={name}>{name}<button onClick={() => update({ people: activeProject.people.filter(item => item !== name) })} aria-label={`Remove ${name}`}><X size={12}/></button></span>) : <p>No names added yet. This section is optional.</p>}</div>
            <label className="wrapped-full-label">Personal appreciation for your people<textarea rows={5} maxLength={4000} value={activeProject.gratitude} onChange={event => update({ gratitude: event.target.value })} placeholder="Thank you for showing up, for the laughter, the support and the memories…"/></label>
          </div>}

          {tab === 'design' && <div className="wrapped-form-card">
            <div className="wrapped-form-heading"><span>04</span><div><h2>Make it feel like yours.</h2><p>Choose how your finished story should be presented.</p></div></div>
            <div className="wrapped-choice-block"><h3>Visual theme</h3><div className="wrapped-theme-options"><button className={activeProject.theme === 'midnight' ? 'selected' : ''} onClick={() => update({ theme: 'midnight' })}><span className="theme-swatch midnight-swatch"/>Midnight Memories</button><button className={activeProject.theme === 'warm' ? 'selected' : ''} onClick={() => update({ theme: 'warm' })}><span className="theme-swatch warm-swatch"/>Our Little Moments</button><button className={activeProject.theme === 'celebration' ? 'selected' : ''} onClick={() => update({ theme: 'celebration' })}><span className="theme-swatch celebration-swatch"/>The Celebration</button></div></div>
            <div className="wrapped-choice-block"><h3>Output format</h3><div className="wrapped-format-options"><button className={activeProject.outputFormat === 'vertical' ? 'selected' : ''} onClick={() => update({ outputFormat: 'vertical' })}><span className="format-shape vertical-shape"/>Vertical story <small>9:16</small></button><button className={activeProject.outputFormat === 'cinematic' ? 'selected' : ''} onClick={() => update({ outputFormat: 'cinematic' })}><span className="format-shape cinema-shape"/>Cinematic <small>16:9</small></button><button className={activeProject.outputFormat === 'square' ? 'selected' : ''} onClick={() => update({ outputFormat: 'square' })}><span className="format-shape square-shape"/>Square <small>1:1</small></button><button className={activeProject.outputFormat === 'print' ? 'selected' : ''} onClick={() => update({ outputFormat: 'print' })}><span className="format-shape print-shape"/>Print <small>A4</small></button></div></div>
            <div className="wrapped-choice-block"><h3>Story template</h3><div className="wrapped-selected-template" style={{ background: activeTemplate.background, color: activeTemplate.foreground, borderColor: activeTemplate.accent }}><span>{activeTemplate.badge}</span><strong>{activeTemplate.name}</strong><p>{activeTemplate.description}</p></div><button className="wrapped-outline" onClick={() => setView('templates')}>Choose a different template <ArrowRight size={14}/></button></div>
            <div className="wrapped-choice-block"><h3>Optional audio</h3><p className="wrapped-audio-note">Audio is not added automatically. The holiday edition preserves original video audio in the keepsake export. Background music and narration can be introduced as a separate licensed-media feature.</p></div>
          </div>}
          <div className="wrapped-editor-actions"><button className="wrapped-outline" onClick={() => setView('library')}><ArrowLeft size={14}/> Exit editor</button><button className="wrapped-primary" onClick={saveAndPreview}><Eye size={15}/> Preview my Wrapped <ArrowRight size={14}/></button></div>
        </div>
        <aside className="wrapped-editor-aside"><div className="wrapped-aside-card"><span className="eyebrow-small">PROJECT CHECKLIST</span><h3>Your story, at a glance</h3><div><CheckCircle2 size={15}/> Title {activeProject.title.trim() ? 'added' : 'needed'}</div><div><CheckCircle2 size={15}/> Creator name {activeProject.ownerName.trim() ? 'added' : 'needed'}</div><div><CheckCircle2 size={15}/> {activeProject.mediaIds.length} media selected</div><div><CheckCircle2 size={15}/> {activeProject.people.length} people added</div><div><CheckCircle2 size={15}/> {slides.length} story scenes generated</div><p>All content is saved to your local workspace as you edit. Export a keepsake before clearing this browser's data.</p></div><div className="wrapped-aside-card wrapped-aside-tip"><Sparkles size={19}/><strong>A little creative tip</strong><p>Choose a few meaningful moments rather than every photograph you own. A thoughtful story feels more personal than a crowded timeline.</p></div></aside>
      </div>
    </section>
  );

  return null;
}

export function SharedWrappedPage({ wrapped }: { wrapped: PublicWrappedPayload }) {
  const [copied, setCopied] = useState(false);
  const [sceneIndex, setSceneIndex] = useState(0);
  const palette = getWrappedPalette(wrapped.theme);
  const sharedProject: WrappedProject = {
    id: 'shared-wrapped', year: wrapped.year, title: wrapped.title, ownerName: wrapped.ownerName,
    recipient: wrapped.recipient, experienceType: wrapped.experienceType as WrappedProject['experienceType'],
    templateId: wrapped.templateId, outputFormat: 'vertical', theme: wrapped.theme,
    intro: wrapped.intro, highlights: wrapped.highlights, achievements: wrapped.achievements,
    lessons: wrapped.lessons, gratitude: wrapped.gratitude, wishes: wrapped.wishes,
    people: wrapped.people, mediaIds: [], status: 'published',
    createdAt: wrapped.publishedAt, updatedAt: wrapped.publishedAt,
  };
  // Media is deliberately excluded from public URL payloads, so do not show zero-media statistics.
  const scenes = buildSlides(sharedProject, [], false);
  const currentScene = scenes[sceneIndex] || scenes[0];
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };
  return <main className="shared-wrapped-shell" style={{ background: palette.background, color: palette.foreground, '--shared-accent': palette.accent } as CSSProperties}>
    <header><span>A YEAR OF US</span><small>THE TECHSPACE PRESENTS</small></header>
    <div className="shared-wrapped-progress" aria-label={`Scene ${sceneIndex + 1} of ${scenes.length}`}>
      {scenes.map((scene, index) => <span key={`${scene.kind}-${index}`} className={index <= sceneIndex ? 'active' : ''}/>) }
    </div>
    <article className={`shared-wrapped-scene ${sceneIndex === 0 ? 'opening' : sceneIndex === scenes.length - 1 ? 'closing' : ''}`}>
      <span className="shared-wrapped-kicker">{currentScene.kind.toUpperCase()} · {wrapped.year} WRAPPED</span>
      <h1>{currentScene.title}</h1>
      {sceneIndex === 0 && wrapped.recipient && <p className="shared-wrapped-recipient">A LITTLE SOMETHING FOR {wrapped.recipient.toUpperCase()}</p>}
      <p>{currentScene.body}</p>
      {sceneIndex === 0 && <small>SHARED BY {wrapped.ownerName || 'SOMEONE WHO CARES'}</small>}
      {sceneIndex === scenes.length - 1 && <small>A YEAR OF US · {wrapped.year} → {wrapped.year + 1}</small>}
    </article>
    <nav className="shared-wrapped-controls" aria-label="Wrapped story navigation">
      <button onClick={() => setSceneIndex(index => Math.max(0, index - 1))} disabled={sceneIndex === 0}><ArrowLeft size={15}/> Previous</button>
      <span>{sceneIndex + 1} / {scenes.length}</span>
      <button onClick={() => setSceneIndex(index => Math.min(scenes.length - 1, index + 1))} disabled={sceneIndex === scenes.length - 1}>Next <ArrowRight size={15}/></button>
    </nav>
    <footer><strong>Thank you for being part of the story.</strong><button onClick={() => void copyLink()}>{copied ? <Check size={14}/> : <Link2 size={14}/>} {copied ? 'Link copied' : 'Copy this keepsake link'}</button><a href={window.location.pathname}>Create your own Wrapped <ArrowRight size={13}/></a></footer>
    <p className="shared-wrapped-disclaimer">This shared link contains the written story only. Photos and videos are not embedded in the link. The sender can share a separate self-contained keepsake file containing selected media.</p>
  </main>;
}

