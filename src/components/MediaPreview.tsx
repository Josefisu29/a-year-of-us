import { useEffect, useState } from 'react';
import { Download, FileText, FileVideo, Image as ImageIcon } from 'lucide-react';
import type { MediaAsset } from '../data/seed';
import { getMediaObjectUrl, releaseMediaObjectUrl } from '../lib/mediaStore';

export function MediaPreview({
  asset,
  className = '',
  objectFit,
}: {
  asset: MediaAsset;
  className?: string;
  objectFit?: 'cover' | 'contain';
}) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let active = true;
    let acquired = false;
    getMediaObjectUrl(asset.id)
      .then(value => {
        if (!value) {
          if (active) setUrl('');
          return;
        }
        if (active) {
          acquired = true;
          setUrl(value);
        } else {
          releaseMediaObjectUrl(asset.id);
        }
      })
      .catch(() => {
        if (active) setUrl('');
      });
    return () => {
      active = false;
      if (acquired) releaseMediaObjectUrl(asset.id);
    };
  }, [asset.id]);

  const fitStyle = objectFit ? { objectFit } : undefined;

  if (asset.kind === 'file') {
    return (
      <a className={`media-file-preview ${className}`} href={url || undefined} download={asset.name} aria-label={`Download ${asset.name}`}>
        <FileText size={23} />
        <span>{asset.name}</span>
        <Download size={14} />
      </a>
    );
  }
  if (!url) {
    return (
      <div className={`media-placeholder ${className}`}>
        <span>{asset.kind === 'video' ? <FileVideo size={21} /> : <ImageIcon size={21} />}</span>
        <small>{asset.name}</small>
      </div>
    );
  }
  return asset.kind === 'video' ? (
    <video className={className} src={url} controls preload="metadata" aria-label={asset.name} />
  ) : (
    <img className={className} style={fitStyle} src={url} alt={asset.caption || asset.name} loading="lazy" />
  );
}
