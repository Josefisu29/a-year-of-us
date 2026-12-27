import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Star, X } from 'lucide-react';
import type { MediaAsset, Memory } from '../data/seed';
import { getMediaBlob } from '../lib/mediaStore';
import { MediaPreview } from './MediaPreview';

type Props = {
  memory: Memory | null;
  assets: MediaAsset[];
  initialIndex?: number;
  onClose: () => void;
  onSetCover?: (memoryId: string, assetId: string) => void;
};

export default function MemoryLightbox({ memory, assets, initialIndex = 0, onClose, onSetCover }: Props) {
  const [index, setIndex] = useState(initialIndex);

  useEffect(() => {
    setIndex(Math.max(0, Math.min(initialIndex, Math.max(assets.length - 1, 0))));
  }, [memory?.id, initialIndex, assets.length]);

  useEffect(() => {
    if (!memory) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      else if (event.key === 'ArrowRight' && assets.length > 1) setIndex(i => (i + 1) % assets.length);
      else if (event.key === 'ArrowLeft' && assets.length > 1) setIndex(i => (i - 1 + assets.length) % assets.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [memory, assets.length, onClose]);

  if (!memory) return null;

  const currentAsset = assets[index] || null;
  const isCover = currentAsset ? (memory.coverAssetId ? memory.coverAssetId === currentAsset.id : index === 0) : false;

  const downloadCurrent = async () => {
    if (currentAsset) {
      const blob = await getMediaBlob(currentAsset.id);
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = currentAsset.name;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } else if (memory.photo) {
      const a = document.createElement('a');
      a.href = memory.photo;
      a.download = `${memory.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'memory'}.jpg`;
      a.click();
    }
  };

  return (
    <div className="modal-overlay lightbox-overlay" role="dialog" aria-modal="true" aria-label={memory.title} onClick={onClose}>
      <div className="lightbox-shell" onClick={e => e.stopPropagation()}>
        <header className="lightbox-header">
          <div>
            <span className="eyebrow-small">{memory.category.toUpperCase()} · {memory.date}</span>
            <h3>{memory.title}</h3>
          </div>
          <div className="lightbox-actions">
            {currentAsset && onSetCover && currentAsset.kind === 'image' && (
              <button
                className={`btn ${isCover ? 'btn-gold' : 'btn-outline'}`}
                onClick={() => onSetCover(memory.id, currentAsset.id)}
              >
                <Star size={14} /> {isCover ? 'Cover photo' : 'Set as cover'}
              </button>
            )}
            {(currentAsset || memory.photo) && (
              <button className="btn btn-outline" onClick={() => void downloadCurrent()}>
                <Download size={14} /> Download
              </button>
            )}
            <button className="icon-button" onClick={onClose} aria-label="Close gallery">
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="lightbox-stage">
          {assets.length > 1 && (
            <button
              className="lightbox-nav lightbox-prev"
              aria-label="Previous item"
              onClick={() => setIndex(i => (i - 1 + assets.length) % assets.length)}
            >
              <ChevronLeft size={22} />
            </button>
          )}

          <div className="lightbox-media-frame">
            {currentAsset ? (
              <MediaPreview asset={currentAsset} className="lightbox-media" objectFit="contain" />
            ) : memory.photo ? (
              <img className="lightbox-media" src={memory.photo} alt={memory.title} />
            ) : (
              <div className="lightbox-text-only">
                <p>{memory.caption || 'No photos or videos attached to this memory yet.'}</p>
              </div>
            )}
          </div>

          {assets.length > 1 && (
            <button
              className="lightbox-nav lightbox-next"
              aria-label="Next item"
              onClick={() => setIndex(i => (i + 1) % assets.length)}
            >
              <ChevronRight size={22} />
            </button>
          )}
        </div>

        <footer className="lightbox-footer">
          <div className="lightbox-story">
            {memory.caption && <p>{memory.caption}</p>}
            <div className="memory-meta-row">
              {memory.location && <span>{memory.location}</span>}
              {memory.people.map(p => <span key={p}>{p}</span>)}
              {(memory.tags || []).map(t => <span key={t}>#{t}</span>)}
            </div>
          </div>
          {assets.length > 1 && (
            <div className="lightbox-thumbs" aria-label="Memory media thumbnails">
              {assets.map((asset, idx) => (
                <button
                  key={asset.id}
                  className={`lightbox-thumb ${idx === index ? 'active' : ''}`}
                  onClick={() => setIndex(idx)}
                  aria-label={`View item ${idx + 1}: ${asset.name}`}
                >
                  <MediaPreview asset={asset} className="lightbox-thumb-media" />
                </button>
              ))}
            </div>
          )}
        </footer>
      </div>
    </div>
  );
}
