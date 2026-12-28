import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive, Eye, FolderPlus, ImagePlus, Pencil, Plus, Printer, Search, Star, Tag, Trash2, Upload, X
} from 'lucide-react';
import type { Album, AlbumFolder, AppreciationCampaign, Celebration, CreativeDesign, JournalEntry, Letter, MediaAsset, Memory, Person, WrappedProject } from '../data/seed';
import { formatSyncStateLabel } from '../lib/storageProvider';
import { saveMediaBlob, deleteMediaBlob } from '../lib/mediaStore';
import { embedMediaAssetsForHtml } from '../lib/mediaExport';
import { printHtmlDocument } from '../lib/printHtml';
import { parseLocalDate } from '../lib/calendar';
import { MediaPreview } from './MediaPreview';
import MemoryLightbox from './MemoryLightbox';

type Props = {
  memories: Memory[];
  albums: Album[];
  folders: AlbumFolder[];
  mediaAssets: MediaAsset[];
  people: Person[];
  designs: CreativeDesign[];
  letters: Letter[];
  journalEntries: JournalEntry[];
  celebrations: Celebration[];
  wrappedProjects: WrappedProject[];
  appreciationCampaigns?: AppreciationCampaign[];
  onChange: (patch: { memories?: Memory[]; albums?: Album[]; folders?: AlbumFolder[]; mediaAssets?: MediaAsset[] }) => void;
  notify: (message: string) => void;
  focusMemoryId?: string;
  prefillPersonName?: string;
  onClearPrefill?: () => void;
};

const makeId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
const localDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function MemoryLibrary({
  memories, albums, folders, mediaAssets, people, designs, letters, journalEntries, celebrations, wrappedProjects, appreciationCampaigns = [],
  onChange, notify, focusMemoryId, prefillPersonName, onClearPrefill
}: Props) {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'title'>('newest');
  const [activeAlbum, setActiveAlbum] = useState('all');
  const [showComposer, setShowComposer] = useState(false);
  const [memoryTitle, setMemoryTitle] = useState('');
  const [editingMemoryId, setEditingMemoryId] = useState('');
  const [story, setStory] = useState('');
  const [memoryDate, setMemoryDate] = useState(localDate());
  const [category, setCategory] = useState('Everyday');
  const [tags, setTags] = useState('');
  const [selectedPeople, setSelectedPeople] = useState<string[]>([]);
  const [targetAlbum, setTargetAlbum] = useState('');
  const [location, setLocation] = useState('');
  const [coverAssetId, setCoverAssetId] = useState('');
  const [activeFolder, setActiveFolder] = useState('all');
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [newAlbum, setNewAlbum] = useState('');
  const [newFolder, setNewFolder] = useState('');
  const [newAlbumFolder, setNewAlbumFolder] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [removedMediaIds, setRemovedMediaIds] = useState<string[]>([]);
  const [showMediaShelf, setShowMediaShelf] = useState(false);
  const [lightboxMemoryId, setLightboxMemoryId] = useState('');
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const mediaInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusMemoryId && memories.some(m => m.id === focusMemoryId)) {
      setLightboxMemoryId(focusMemoryId);
      setLightboxIndex(0);
    }
  }, [focusMemoryId, memories]);

  useEffect(() => {
    if (!prefillPersonName) return;
    const match = people.find(p => p.name.toLowerCase() === prefillPersonName.toLowerCase());
    setEditingMemoryId('');
    setSelectedPeople(match ? [match.id] : []);
    setShowComposer(true);
    onClearPrefill?.();
  }, [prefillPersonName, people, onClearPrefill]);

  const filteredMemories = useMemo(() => {
    const filtered = memories.filter(memory => {
      const selectedAlbum = albums.find(album => album.id === activeAlbum);
      const folderMatch =
        activeFolder === 'all' ||
        selectedAlbum?.folderId === activeFolder ||
        albums.some(album => album.folderId === activeFolder && (album.id === memory.albumId || album.memoryIds.includes(memory.id)));
      const albumMatch =
        activeAlbum === 'all' ||
        memory.albumId === activeAlbum ||
        (albums.find(album => album.id === activeAlbum)?.memoryIds || []).includes(memory.id) ||
        (memory.mediaIds || []).some(id => mediaAssets.some(asset => asset.id === id && asset.albumId === activeAlbum));
      const haystack = [memory.title, memory.caption, memory.category, memory.location || '', ...(memory.people || []), ...(memory.tags || [])].join(' ').toLowerCase();
      return albumMatch && folderMatch && haystack.includes(query.toLowerCase());
    });
    if (sortBy === 'oldest') return filtered.sort((a, b) => a.date.localeCompare(b.date));
    if (sortBy === 'title') return filtered.sort((a, b) => a.title.localeCompare(b.title));
    return filtered.sort((a, b) => b.date.localeCompare(a.date));
  }, [memories, activeAlbum, activeFolder, albums, query, mediaAssets, sortBy]);

  const createAlbum = () => {
    const name = newAlbum.trim();
    if (!name) return notify('Enter an album name.');
    if (albums.some(album => album.name.toLowerCase() === name.toLowerCase())) return notify('An album with that name already exists.');
    onChange({
      albums: [
        { id: makeId('album'), name: name.slice(0, 80), description: '', createdAt: new Date().toISOString(), memoryIds: [], folderId: newAlbumFolder || undefined },
        ...albums,
      ],
    });
    setNewAlbum('');
    setNewAlbumFolder('');
    notify('Album created.');
  };

  const createFolder = () => {
    const name = newFolder.trim();
    if (!name) return notify('Enter a folder name.');
    if (folders.some(folder => folder.name.toLowerCase() === name.toLowerCase())) return notify('A folder with that name already exists.');
    onChange({ folders: [{ id: makeId('folder'), name: name.slice(0, 80), createdAt: new Date().toISOString() }, ...folders] });
    setNewFolder('');
    notify('Folder created.');
  };

  const deleteFolder = (folder: AlbumFolder) => {
    onChange({
      folders: folders.filter(item => item.id !== folder.id),
      albums: albums.map(album => (album.folderId === folder.id ? { ...album, folderId: undefined } : album)),
    });
    if (activeFolder === folder.id) setActiveFolder('all');
    notify(`Deleted folder “${folder.name}”. Its albums and memories were kept.`);
  };

  const deleteAlbum = (album: Album) => {
    onChange({
      albums: albums.filter(item => item.id !== album.id),
      memories: memories.map(memory => (memory.albumId === album.id ? { ...memory, albumId: undefined } : memory)),
      mediaAssets: mediaAssets.map(asset => (asset.albumId === album.id ? { ...asset, albumId: undefined } : asset)),
    });
    if (activeAlbum === album.id) setActiveAlbum('all');
    notify(`Deleted album “${album.name}”. Its memories and media were preserved.`);
  };

  const editMemory = (memory: Memory) => {
    setEditingMemoryId(memory.id);
    setMemoryTitle(memory.title);
    setStory(memory.caption);
    setMemoryDate(memory.date);
    setCategory(memory.category);
    setTags((memory.tags || []).join(', '));
    setSelectedPeople(people.filter(person => memory.people.includes(person.name)).map(person => person.id));
    setTargetAlbum(memory.albumId || albums.find(album => album.memoryIds.includes(memory.id))?.id || '');
    setLocation(memory.location || '');
    setCoverAssetId(memory.coverAssetId || '');
    setSelectedFiles([]);
    setRemovedMediaIds([]);
    setShowComposer(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const resetEditor = () => {
    setEditingMemoryId('');
    setMemoryTitle('');
    setStory('');
    setMemoryDate(localDate());
    setCategory('Everyday');
    setTags('');
    setSelectedPeople([]);
    setTargetAlbum('');
    setLocation('');
    setCoverAssetId('');
    setSelectedFiles([]);
    setRemovedMediaIds([]);
    setShowComposer(false);
    if (mediaInput.current) mediaInput.current.value = '';
  };

  const appendFiles = (incoming: File[]) => {
    if (!incoming.length) return;
    setSelectedFiles(prev => [...prev, ...incoming].slice(0, 12));
  };

  const togglePersonChip = (personId: string) => {
    setSelectedPeople(prev => (prev.includes(personId) ? prev.filter(id => id !== personId) : [...prev, personId]));
  };

  const setMemoryCover = (memoryId: string, assetId: string) => {
    const target = memories.find(m => m.id === memoryId);
    if (!target) return;
    const nextMemories = memories.map(m => (m.id === memoryId ? { ...m, coverAssetId: assetId } : m));
    const nextAlbums = target.albumId
      ? albums.map(a => (a.id === target.albumId ? { ...a, coverAssetId: assetId } : a))
      : albums;
    onChange({ memories: nextMemories, albums: nextAlbums });
    notify('Cover photo updated.');
  };

  const commitMemory = async () => {
    if (!memoryTitle.trim()) return notify('Give this memory a title.');
    if (!parseLocalDate(memoryDate)) return notify('Choose a valid memory date.');
    if (targetAlbum && !albums.some(album => album.id === targetAlbum)) return notify('Choose an existing album or select Unsorted.');
    if (selectedFiles.length > 12) return notify('Choose no more than 12 files for one memory.');
    if (selectedFiles.reduce((total, file) => total + file.size, 0) > 250 * 1024 * 1024) {
      return notify('The selected media exceeds the 250 MB combined limit for one memory.');
    }
    setUploading(true);
    const added: MediaAsset[] = [];
    try {
      for (const file of selectedFiles) {
        const allowedImages = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
        const allowedVideos = ['video/mp4', 'video/webm', 'video/quicktime'];
        if (![...allowedImages, ...allowedVideos].includes(file.type)) {
          throw new Error(`${file.name} is not a supported photo or video. Use JPG, PNG, WebP, GIF, AVIF, MP4, WebM or MOV.`);
        }
        const limit = file.type.startsWith('video/') ? 100 * 1024 * 1024 : 25 * 1024 * 1024;
        if (file.size > limit) throw new Error(`${file.name} exceeds the ${file.type.startsWith('video/') ? '100 MB' : '25 MB'} file limit.`);
        const id = makeId('asset');
        await saveMediaBlob(id, file);
        added.push({
          id,
          name: file.name.slice(0, 180),
          mimeType: file.type,
          size: file.size,
          createdAt: new Date().toISOString(),
          kind: file.type.startsWith('video/') ? 'video' : 'image',
          caption: '',
          tags: tags.split(',').map(tag => tag.trim()).filter(Boolean).slice(0, 20),
          people: selectedPeople,
          albumId: targetAlbum || undefined,
        });
      }
      const previous = memories.find(memory => memory.id === editingMemoryId);
      const nextMediaIds = [...(previous?.mediaIds || []).filter(id => !removedMediaIds.includes(id)), ...added.map(asset => asset.id)];
      const chosenCover = coverAssetId && nextMediaIds.includes(coverAssetId)
        ? coverAssetId
        : previous?.coverAssetId && nextMediaIds.includes(previous.coverAssetId)
          ? previous.coverAssetId
          : added.find(a => a.kind === 'image')?.id || nextMediaIds[0];

      const memory: Memory = {
        id: previous?.id || makeId('memory'),
        title: memoryTitle.trim().slice(0, 160),
        date: memoryDate,
        category,
        caption: story.trim().slice(0, 5000) || 'A moment worth remembering.',
        theme: previous?.theme || 'linen',
        people: selectedPeople.map(id => people.find(person => person.id === id)?.name || '').filter(Boolean),
        mediaIds: nextMediaIds,
        coverAssetId: chosenCover || undefined,
        tags: tags.split(',').map(tag => tag.trim()).filter(Boolean).slice(0, 20),
        albumId: targetAlbum || undefined,
        location: location.trim().slice(0, 180) || undefined,
        demo: false,
      };
      const nextMemories = previous ? memories.map(item => (item.id === memory.id ? memory : item)) : [memory, ...memories];
      const nextAlbums = albums.map(album => {
        const ids = new Set(album.memoryIds.filter(id => id !== memory.id));
        if (album.id === targetAlbum) ids.add(memory.id);
        return {
          ...album,
          memoryIds: [...ids],
          coverAssetId: album.id === targetAlbum && !album.coverAssetId && chosenCover ? chosenCover : album.coverAssetId,
        };
      });
      onChange({ memories: nextMemories, mediaAssets: [...added, ...mediaAssets], albums: nextAlbums });
      resetEditor();
      notify(previous ? 'Memory updated.' : 'Memory and its media are saved on this device.');
    } catch (error) {
      await Promise.allSettled(added.map(asset => deleteMediaBlob(asset.id)));
      notify(error instanceof Error ? error.message : 'Could not save this memory.');
    } finally {
      setUploading(false);
    }
  };

  const mediaUsage = (assetId: string): string[] => {
    const usage: string[] = [];
    memories.filter(memory => (memory.mediaIds || []).includes(assetId)).forEach(memory => usage.push(`Memory: ${memory.title}`));
    designs.filter(design => design.photoAssetId === assetId).forEach(design => usage.push(`Design: ${design.title}`));
    letters.filter(letter => (letter.attachmentIds || []).includes(assetId)).forEach(letter => usage.push(`Letter: ${letter.title}`));
    journalEntries.filter(entry => (entry.attachmentIds || []).includes(assetId)).forEach(entry => usage.push(`Journal: ${entry.title}`));
    celebrations.filter(item => item.coverAssetId === assetId).forEach(item => usage.push(`Celebration: ${item.title}`));
    albums.filter(album => album.coverAssetId === assetId).forEach(album => usage.push(`Album cover: ${album.name}`));
    wrappedProjects.filter(project => project.mediaIds.includes(assetId)).forEach(project => usage.push(`${project.year} Wrapped: ${project.title}`));
    appreciationCampaigns.forEach(campaign =>
      campaign.recipients
        .filter(r => r.mediaIds.includes(assetId))
        .forEach(r => usage.push(`Campaign “${campaign.name}” (${r.name})`))
    );
    return usage;
  };

  const deleteUnusedMedia = async (asset: MediaAsset) => {
    const usage = mediaUsage(asset.id);
    if (usage.length) return notify('This media file is still attached to saved content. Remove it from that content before deleting it.');
    try {
      await deleteMediaBlob(asset.id);
      onChange({ mediaAssets: mediaAssets.filter(item => item.id !== asset.id) });
      notify(`Deleted unused file “${asset.name}” from this device.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not delete this media file.');
    }
  };

  const buildAlbumHtml = async (album?: Album) => {
    const items = album ? memories.filter(memory => album.memoryIds.includes(memory.id) || memory.albumId === album.id) : filteredMemories;
    if (!items.length) return null;
    const ids = new Set(items.flatMap(memory => memory.mediaIds || []));
    const media = mediaAssets.filter(asset => ids.has(asset.id));
    const { embedded, skipped } = await embedMediaAssetsForHtml(media);
    const content = items
      .map(memory => {
        const attached =
          (memory.photo ? `<img loading="lazy" src="${escapeText(memory.photo)}" alt="Saved photograph">` : '') +
          (memory.mediaIds || [])
            .map(id => {
              const src = embedded.get(id);
              const asset = media.find(item => item.id === id);
              if (!src || !asset) return '';
              return asset.kind === 'video'
                ? `<video controls preload="metadata" src="${src}"></video>`
                : `<img loading="lazy" src="${src}" alt="${escapeText(asset.caption || asset.name)}">`;
            })
            .join('');
        return `<article><p class="date">${escapeText(memory.date)} · ${escapeText(memory.category)}</p><h2>${escapeText(memory.title)}</h2><p>${escapeText(memory.caption)}</p><p class="people">${escapeText(memory.people.join(' · '))}</p>${attached ? `<div class="media">${attached}</div>` : ''}</article>`;
      })
      .join('');
    const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeText(album?.name || 'Memory collection')} · A Year of Us</title><style>*{box-sizing:border-box}body{margin:0;background:#f5f3ec;color:#2f4235;font:16px/1.7 system-ui;padding:28px;-webkit-print-color-adjust:exact;print-color-adjust:exact}main{max-width:900px;margin:auto}h1,h2{font-family:Georgia,serif;font-weight:500}article{background:#fffefa;border:1px solid #e6e2d7;padding:28px;margin:20px 0;border-radius:12px}.date,.people{color:#8b907f;font-size:12px}.media{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-top:18px}.media img,.media video{width:100%;max-height:420px;object-fit:cover;border-radius:8px}footer{margin-top:36px;text-align:center;color:#6c756d;font-size:12px}@media print{body{background:white;padding:0}article{break-inside:avoid}}</style><main><p class="date">A YEAR OF US · MEMORY COLLECTION</p><h1>${escapeText(album?.name || 'A collection of memories')}</h1><p class="date">Exported ${new Date().toLocaleDateString()} · ${items.length} ${items.length === 1 ? 'memory' : 'memories'}</p>${content}<footer>Every Moment. Every Person. Every Reason to Be Grateful.</footer></main></html>`;
    return { html, skipped };
  };

  const exportAlbum = async (album?: Album) => {
    try {
      const result = await buildAlbumHtml(album);
      if (!result) return notify('There are no memories in this collection yet.');
      downloadBlob(`${slug(album?.name || 'memory-collection')}.html`, new Blob([result.html], { type: 'text/html;charset=utf-8' }));
      notify(
        `Collection exported.${result.skipped ? ` ${result.skipped} oversized media file(s) omitted to keep the file fast.` : ''}`
      );
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not export this collection.');
    }
  };

  const printAlbum = async (album?: Album) => {
    try {
      const result = await buildAlbumHtml(album);
      if (!result) return notify('There are no memories in this collection yet.');
      const ok = printHtmlDocument(result.html);
      notify(ok ? 'Print dialog opened for your memory collection. Choose Save as PDF.' : 'Could not open the print dialog in this browser.');
    } catch {
      notify('Could not prepare this collection for printing.');
    }
  };

  const removeMemory = (memory: Memory) => {
    onChange({
      memories: memories.filter(item => item.id !== memory.id),
      albums: albums.map(album => ({ ...album, memoryIds: album.memoryIds.filter(id => id !== memory.id) })),
    });
    notify(`Removed “${memory.title}”. Its media remains available in your media shelf.`);
  };

  const lightboxMemory = memories.find(m => m.id === lightboxMemoryId) || null;
  const lightboxAssets = useMemo(() => {
    if (!lightboxMemory) return [];
    const list = mediaAssets.filter(a => (lightboxMemory.mediaIds || []).includes(a.id));
    if (lightboxMemory.coverAssetId) {
      list.sort((a, b) => (a.id === lightboxMemory.coverAssetId ? -1 : b.id === lightboxMemory.coverAssetId ? 1 : 0));
    }
    return list;
  }, [lightboxMemory, mediaAssets]);

  return (
    <section className="feature-module memory-library-module">
      <div className="module-heading">
        <div>
          <span className="eyebrow-small">YOUR PRIVATE ARCHIVE</span>
          <h2>Memory Library</h2>
          <p>Preserve the story, the people and the original photos or videos. Click any memory to open the full gallery.</p>
        </div>
        <button
          className="btn btn-dark"
          onClick={() => {
            if (showComposer) resetEditor();
            else {
              setEditingMemoryId('');
              setShowComposer(true);
            }
          }}
        >
          <Plus size={15} /> {showComposer ? 'Close editor' : 'Add memory'}
        </button>
      </div>

      <div className="library-toolbar">
        <label className="module-search">
          <Search size={15} />
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search stories, people or tags" />
        </label>
        <select
          className="sort-select"
          aria-label="Sort memories"
          value={sortBy}
          onChange={e => setSortBy(e.target.value as 'newest' | 'oldest' | 'title')}
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="title">Title A–Z</option>
        </select>
        <button className="btn btn-outline" onClick={() => void printAlbum(albums.find(album => album.id === activeAlbum))}>
          <Printer size={15} /> Print / PDF
        </button>
        <button className="btn btn-outline" onClick={() => void exportAlbum(albums.find(album => album.id === activeAlbum))}>
          <Archive size={15} /> Export collection
        </button>
      </div>

      <div className="album-strip">
        <button
          className={`album-chip ${activeAlbum === 'all' ? 'selected' : ''}`}
          onClick={() => {
            setActiveAlbum('all');
            setActiveFolder('all');
          }}
        >
          All memories <span>{memories.length}</span>
        </button>
        {albums.map(album => (
          <div key={album.id} className={`album-chip-wrap ${activeAlbum === album.id ? 'selected' : ''}`}>
            <button
              className="album-chip"
              onClick={() => {
                setActiveAlbum(album.id);
                setActiveFolder('all');
              }}
            >
              {album.name}
              <span>{memories.filter(memory => album.memoryIds.includes(memory.id) || memory.albumId === album.id).length}</span>
            </button>
            <button type="button" className="album-delete" aria-label={`Delete album ${album.name}`} onClick={() => deleteAlbum(album)}>
              <X size={12} />
            </button>
          </div>
        ))}
      </div>

      {folders.length > 0 && (
        <div className="folder-filter">
          <span>Folders</span>
          <button className={activeFolder === 'all' ? 'selected' : ''} onClick={() => setActiveFolder('all')}>
            All folders
          </button>
          {folders.map(folder => (
            <button
              key={folder.id}
              className={activeFolder === folder.id ? 'selected' : ''}
              onClick={() => {
                setActiveFolder(folder.id);
                setActiveAlbum('all');
              }}
            >
              {folder.name}
            </button>
          ))}
        </div>
      )}

      <div className="collection-tools">
        <form onSubmit={event => { event.preventDefault(); createAlbum(); }}>
          <input aria-label="New album name" value={newAlbum} onChange={event => setNewAlbum(event.target.value)} placeholder="New album name" />
          <select aria-label="Album folder" value={newAlbumFolder} onChange={event => setNewAlbumFolder(event.target.value)}>
            <option value="">Main library</option>
            {folders.map(folder => (
              <option key={folder.id} value={folder.id}>{folder.name}</option>
            ))}
          </select>
          <button className="btn btn-outline" type="submit"><FolderPlus size={14} /> Create album</button>
        </form>
        <form onSubmit={event => { event.preventDefault(); createFolder(); }}>
          <input aria-label="New folder name" value={newFolder} onChange={event => setNewFolder(event.target.value)} placeholder="New folder name" />
          <button className="btn btn-outline" type="submit"><FolderPlus size={14} /> Create folder</button>
        </form>
      </div>

      {folders.length > 0 && (
        <div className="folder-list">
          {folders.map(folder => (
            <span key={folder.id}>
              <Archive size={13} />
              {folder.name}
              <button className="icon-button" aria-label={`Delete folder ${folder.name}`} onClick={() => deleteFolder(folder)}>
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}

      {showComposer && (
        <div className="feature-editor">
          <div className="form-grid">
            <label>
              Memory title
              <input value={memoryTitle} onChange={event => setMemoryTitle(event.target.value)} maxLength={160} placeholder="The day we finally made it" />
            </label>
            <label>
              Date
              <input type="date" value={memoryDate} onChange={event => setMemoryDate(event.target.value)} />
            </label>
            <label>
              Collection
              <select value={targetAlbum} onChange={event => setTargetAlbum(event.target.value)}>
                <option value="">Unsorted</option>
                {albums.map(album => (
                  <option key={album.id} value={album.id}>{album.name}</option>
                ))}
              </select>
            </label>
            <label>
              Category
              <select value={category} onChange={event => setCategory(event.target.value)}>
                {['Everyday', 'Family', 'Friendship', 'Milestone', 'Work', 'Travel', 'Celebration', 'Reflection'].map(value => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Story
            <textarea
              value={story}
              onChange={event => setStory(event.target.value)}
              rows={4}
              maxLength={5000}
              placeholder="What happened? Who was there? What do you want your future self to remember?"
            />
          </label>
          <div className="form-grid">
            <label>
              Tags, separated by commas
              <input value={tags} onChange={event => setTags(event.target.value)} placeholder="graduation, family, first home" />
            </label>
            <label>
              Location (optional)
              <input value={location} onChange={event => setLocation(event.target.value)} maxLength={180} placeholder="Where did this happen?" />
            </label>
          </div>

          <div className="people-chip-picker">
            <span className="field-label">People in this memory</span>
            {people.length ? (
              <div className="chip-select-row">
                {people.map(person => {
                  const chosen = selectedPeople.includes(person.id);
                  return (
                    <button
                      type="button"
                      key={person.id}
                      className={`person-toggle-chip ${chosen ? 'selected' : ''}`}
                      onClick={() => togglePersonChip(person.id)}
                    >
                      <span className="chip-dot" style={{ background: person.color || '#21483d' }} />
                      {person.name}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="field-hint">Add people in My People to tag them here with one click.</p>
            )}
          </div>

          {editingMemoryId &&
            (memories.find(item => item.id === editingMemoryId)?.mediaIds || []).filter(id => !removedMediaIds.includes(id)).length > 0 && (
              <div className="existing-memory-media">
                <strong>Attached media (click star to set cover)</strong>
                <div className="existing-memory-media-list">
                  {(memories.find(item => item.id === editingMemoryId)?.mediaIds || [])
                    .filter(id => !removedMediaIds.includes(id))
                    .map(id => {
                      const asset = mediaAssets.find(item => item.id === id);
                      if (!asset) return null;
                      const isCover = coverAssetId === asset.id;
                      return (
                        <div key={asset.id} className="existing-memory-media-item">
                          <MediaPreview asset={asset} />
                          <span>{asset.name}</span>
                          {asset.kind === 'image' && (
                            <button
                              type="button"
                              className={`text-button ${isCover ? 'cover-active' : ''}`}
                              onClick={() => setCoverAssetId(asset.id)}
                            >
                              <Star size={12} /> {isCover ? 'Cover' : 'Make cover'}
                            </button>
                          )}
                          <button type="button" className="text-button" onClick={() => setRemovedMediaIds(current => [...current, asset.id])}>
                            <X size={12} /> Remove
                          </button>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

          <div
            className={`dropzone-box ${dragging ? 'dragging' : ''}`}
            onDragOver={e => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={e => {
              e.preventDefault();
              setDragging(false);
              appendFiles(Array.from(e.dataTransfer.files || []));
            }}
          >
            <input
              ref={mediaInput}
              type="file"
              accept="image/*,video/*"
              multiple
              hidden
              onChange={event => appendFiles(Array.from(event.target.files || []))}
            />
            <Upload size={18} />
            <div>
              <strong>Drag & drop photos or videos here</strong>
              <small>Up to 12 files · 25 MB per image · 100 MB per video</small>
            </div>
            <button type="button" className="btn btn-outline" onClick={() => mediaInput.current?.click()}>
              <ImagePlus size={15} /> Browse files
            </button>
          </div>
          {selectedFiles.length > 0 && (
            <div className="queued-file-chips">
              {selectedFiles.map((file, idx) => (
                <span key={`${file.name}-${idx}`} className="queued-file-chip">
                  {file.name}
                  <button type="button" aria-label={`Remove ${file.name}`} onClick={() => setSelectedFiles(prev => prev.filter((_, i) => i !== idx))}>
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="button-row">
            <button className="btn btn-dark" type="button" disabled={uploading} onClick={() => void commitMemory()}>
              {uploading ? 'Saving media…' : editingMemoryId ? 'Save changes' : 'Save memory'}
            </button>
            <button className="btn btn-outline" type="button" onClick={resetEditor}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {filteredMemories.length ? (
        <div className="memory-library-grid">
          {filteredMemories.map(memory => {
            const attached = mediaAssets.filter(asset => (memory.mediaIds || []).includes(asset.id));
            if (memory.coverAssetId) {
              attached.sort((a, b) => (a.id === memory.coverAssetId ? -1 : b.id === memory.coverAssetId ? 1 : 0));
            }
            return (
              <article className="library-memory-card" key={memory.id}>
                <button
                  type="button"
                  className="library-memory-media library-memory-media-btn"
                  onClick={() => {
                    setLightboxMemoryId(memory.id);
                    setLightboxIndex(0);
                  }}
                  aria-label={`Open gallery for ${memory.title}`}
                >
                  {attached.length ? (
                    <>
                      {attached.slice(0, 2).map(asset => (
                        <MediaPreview key={asset.id} asset={asset} className="library-memory-preview" />
                      ))}
                      {attached.length > 2 && <span className="media-count">+{attached.length - 2} more</span>}
                    </>
                  ) : memory.photo ? (
                    <img src={memory.photo} alt={memory.title} />
                  ) : (
                    <div className="memory-placeholder-art">
                      ✳<small>STORY KEPT</small>
                    </div>
                  )}
                </button>
                <div className="library-memory-copy">
                  <span className="eyebrow-small">
                    {memory.category} · {memory.date}
                    {memory.location ? ` · ${memory.location}` : ''}
                  </span>
                  <h3>{memory.title}</h3>
                  <p>{memory.caption}</p>
                  <div className="tag-list">
                    {(memory.tags || []).map(tag => (
                      <span key={tag}>
                        <Tag size={10} />
                        {tag}
                      </span>
                    ))}
                  </div>
                  <small>{memory.people.join(' · ') || 'Personal memory'}</small>
                  <div className="memory-card-actions">
                    <button
                      className="text-button"
                      onClick={() => {
                        setLightboxMemoryId(memory.id);
                        setLightboxIndex(0);
                      }}
                    >
                      <Eye size={13} /> {attached.length ? `Gallery (${attached.length})` : 'Read'}
                    </button>
                    <button className="text-button" onClick={() => editMemory(memory)}>
                      <Pencil size={13} /> Edit
                    </button>
                    <button
                      className="text-button"
                      onClick={() => {
                        setActiveAlbum(memory.albumId || 'all');
                        setActiveFolder('all');
                        void exportAlbum(albums.find(album => album.id === memory.albumId));
                      }}
                    >
                      Export
                    </button>
                    <button className="icon-button" aria-label={`Delete ${memory.title}`} onClick={() => removeMemory(memory)}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="module-empty">
          <BookHeartIcon />
          <h3>{memories.length ? 'No memories match this search' : 'Your story starts here'}</h3>
          <p>Add a story, drag and drop original photos or videos, and organise them into albums.</p>
          <button className="btn btn-outline" onClick={() => setShowComposer(true)}>
            <Plus size={14} /> Save your first memory
          </button>
        </div>
      )}

      <div className="media-shelf">
        <div className="row-between">
          <div>
            <span className="eyebrow-small">LOCAL MEDIA STORAGE</span>
            <h3>Media on this device</h3>
            <p className="field-hint">
              Review photo, video and attachment files used across memories, designs, letters and journal entries. Delete only files that are no longer attached.
            </p>
          </div>
          <button className="btn btn-outline" onClick={() => setShowMediaShelf(value => !value)}>
            {showMediaShelf ? 'Hide media' : `Manage ${mediaAssets.length} files`}
          </button>
        </div>
        {showMediaShelf && (
          <div className="media-shelf-grid">
            {mediaAssets.map(asset => {
              const usage = mediaUsage(asset.id);
              return (
                <article className="media-shelf-item" key={asset.id}>
                  <MediaPreview asset={asset} />
                  <div>
                    <strong>{asset.name}</strong>
                    <small>
                      {asset.kind.toUpperCase()} · {(asset.size / 1024 / 1024).toFixed(1)} MB · {formatSyncStateLabel(asset.syncState || 'local-only')}
                    </small>
                    <small>{usage.length ? `Used by ${usage.length} item(s)` : 'Not currently attached'}</small>
                  </div>
                  <button className="btn btn-outline" disabled={usage.length > 0} onClick={() => void deleteUnusedMedia(asset)}>
                    <Trash2 size={13} /> Delete
                  </button>
                </article>
              );
            })}
            {!mediaAssets.length && <p className="field-hint">No media files have been saved yet.</p>}
          </div>
        )}
      </div>

      <MemoryLightbox
        memory={lightboxMemory}
        assets={lightboxAssets}
        initialIndex={lightboxIndex}
        onClose={() => setLightboxMemoryId('')}
        onSetCover={setMemoryCover}
      />
    </section>
  );
}

function escapeText(value: string): string {
  return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] || character));
}
function slug(value: string): string {
  return value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'collection';
}
function downloadBlob(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
function BookHeartIcon() {
  return <span className="module-empty-icon">✳</span>;
}
