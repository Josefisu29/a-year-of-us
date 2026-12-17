import { useEffect, useState } from 'react';
import { Download, FileText, FileVideo, Image as ImageIcon } from 'lucide-react';
import type { MediaAsset } from '../data/seed';
import { getMediaObjectUrl, releaseMediaObjectUrl } from '../lib/mediaStore';

export function MediaPreview({ asset, className = '' }: { asset: MediaAsset; className?: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let active = true;
    getMediaObjectUrl(asset.id)
      .then(value => { if (active && value) setUrl(value); else if (value) releaseMediaObjectUrl(asset.id); })
      .catch(() => { if (active) setUrl(''); });
    return () => { active = false; releaseMediaObjectUrl(asset.id); };
  }, [asset.id]);

  if (asset.kind === 'file') {
    return <a className={`media-file-preview ${className}`} href={url || undefined} download={asset.name} aria-label={`Download ${asset.name}`}>
      <FileText size={23}/><span>{asset.name}</span><Download size={14}/>
    </a>;
  }
  if (!url) return <div className={`media-placeholder ${className}`}><span>{asset.kind === 'video' ? <FileVideo size={21}/> : <ImageIcon size={21}/>}</span><small>{asset.name}</small></div>;
  return asset.kind === 'video'
    ? <video className={className} src={url} controls preload="metadata" aria-label={asset.name}/>
    : <img className={className} src={url} alt={asset.caption || asset.name} loading="lazy"/>;
}
