import { useEffect, useState, type CSSProperties } from 'react';
import type {
  FrameStyleId,
  MediaAsset,
  MediaCompositionKind,
  PhotoEditConfig,
  VideoEditConfig,
  WrappedDesignSettings,
} from '../data/seed';
import { getColourGradeTint, getPhotoFilterCss } from '../data/wrappedTemplates';
import { getMediaBlob } from '../lib/mediaStore';
import { composeColourFilterCss } from '../lib/wrapped/timelineEngine';

type Props = {
  mediaAssets: MediaAsset[];
  composition: MediaCompositionKind;
  design: WrappedDesignSettings;
  photoEdits?: Record<string, PhotoEditConfig>;
  videoEdits?: Record<string, VideoEditConfig>;
  playVideos?: boolean;
  mutedVideos?: boolean;
  masterVideoVolume?: number;
  className?: string;
  compact?: boolean;
};

function useAssetUrl(asset?: MediaAsset): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!asset?.id) {
      setUrl(null);
      return;
    }
    let active = true;
    let objUrl: string | null = null;
    getMediaBlob(asset.id)
      .then(blob => {
        if (!active || !blob) return;
        objUrl = URL.createObjectURL(blob);
        setUrl(objUrl);
      })
      .catch(() => {
        if (active) setUrl(null);
      });
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [asset?.id]);
  return url;
}

function frameClass(frame: FrameStyleId): string {
  switch (frame) {
    case 'thin-border': return 'mmc-frame-thin';
    case 'rounded-card': return 'mmc-frame-rounded';
    case 'polaroid': return 'mmc-frame-polaroid';
    case 'film-frame': return 'mmc-frame-film';
    case 'editorial-mat': return 'mmc-frame-mat';
    case 'gold-frame': return 'mmc-frame-gold';
    default: return 'mmc-frame-none';
  }
}

function MediaTile({
  asset,
  design,
  photoEdit,
  videoEdit,
  playVideos = false,
  mutedVideos = true,
  masterVideoVolume = 0.85,
  className = '',
  style,
}: {
  asset: MediaAsset;
  design: WrappedDesignSettings;
  photoEdit?: PhotoEditConfig;
  videoEdit?: VideoEditConfig;
  playVideos?: boolean;
  mutedVideos?: boolean;
  masterVideoVolume?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const url = useAssetUrl(asset);
  if (!url) {
    return (
      <div className={`mmc-tile mmc-tile-placeholder ${className}`} style={style}>
        <span>{asset.kind === 'video' ? 'Video' : 'Photo'}</span>
      </div>
    );
  }

  const isVideo = asset.kind === 'video';
  const fit = isVideo ? (videoEdit?.fit || 'cover') : (photoEdit?.fit || 'cover');
  const cropX = isVideo ? (videoEdit?.cropX ?? 50) : (photoEdit?.cropX ?? 50);
  const cropY = isVideo ? (videoEdit?.cropY ?? 50) : (photoEdit?.cropY ?? 50);
  const zoom = isVideo ? (videoEdit?.zoom ?? 1) : (photoEdit?.zoom ?? 1);
  const rotation = isVideo ? (videoEdit?.rotation ?? 0) : (photoEdit?.rotation ?? 0);
  const filterId = isVideo ? (videoEdit?.filter || design.photoFilter) : (photoEdit?.filter || design.photoFilter);
  const frameId = isVideo ? (videoEdit?.frameStyle || design.frameStyle) : (photoEdit?.frameStyle || design.frameStyle);
  const borderRadius = isVideo ? design.borderRadius : (photoEdit?.borderRadius ?? design.borderRadius);

  const colourAdjustments = isVideo ? videoEdit?.colourAdjustments : photoEdit?.colourAdjustments;

  const mediaStyle: CSSProperties = {
    objectFit: fit,
    objectPosition: `${cropX}% ${cropY}%`,
    transform: `scale(${zoom}) rotate(${rotation}deg)`,
    filter: composeColourFilterCss(getPhotoFilterCss(filterId), colourAdjustments),
  };

  const wrapperStyle: CSSProperties = {
    borderRadius: frameId === 'polaroid' || frameId === 'film-frame' ? undefined : `${borderRadius}px`,
    ...style,
  };

  return (
    <div className={`mmc-tile ${frameClass(frameId)} ${className}`} style={wrapperStyle}>
      <div className="mmc-media-crop">
        {isVideo ? (
          <video
            src={url}
            playsInline
            loop
            autoPlay={playVideos}
            muted={mutedVideos || Boolean(videoEdit?.muted)}
            ref={el => {
              if (!el) return;
              const speed = Math.max(0.5, Math.min(2.0, videoEdit?.playbackSpeed || 1));
              if (Math.abs(el.playbackRate - speed) > 0.01) el.playbackRate = speed;
              el.volume = Math.max(0, Math.min(1, (videoEdit?.volume ?? 0.8) * masterVideoVolume));
              if (playVideos) {
                if (videoEdit && el.currentTime < (videoEdit.trimStart || 0)) {
                  el.currentTime = videoEdit.trimStart || 0;
                }
                void el.play().catch(() => {});
              } else {
                el.pause();
              }
            }}
            onTimeUpdate={e => {
              if (!videoEdit || !playVideos) return;
              const el = e.currentTarget;
              const start = videoEdit.trimStart || 0;
              const end = videoEdit.trimEnd > start ? videoEdit.trimEnd : el.duration || 9999;
              if (el.currentTime >= end) el.currentTime = start;
            }}
            style={mediaStyle}
          />
        ) : (
          <img src={url} alt={photoEdit?.caption || asset.caption || asset.name} loading="lazy" style={mediaStyle} />
        )}
      </div>
      {frameId === 'polaroid' && (photoEdit?.caption || videoEdit?.caption || asset.caption) && (
        <span className="mmc-polaroid-caption">{photoEdit?.caption || videoEdit?.caption || asset.caption}</span>
      )}
    </div>
  );
}

/**
 * Reusable visual renderer for all 12 Wrapped Studio 4.0 mixed-media compositions.
 * Used across Stage Preview, Full-Story Player, and Scene thumbnails.
 */
export default function MixedMediaComposer({
  mediaAssets,
  composition,
  design,
  photoEdits = {},
  videoEdits = {},
  playVideos = false,
  mutedVideos = true,
  masterVideoVolume = 0.85,
  className = '',
  compact = false,
}: Props) {
  const gradeTint = getColourGradeTint(design.colourGrade);

  const renderTile = (asset: MediaAsset, extraClass = '', style?: CSSProperties) => (
    <MediaTile
      key={asset.id}
      asset={asset}
      design={design}
      photoEdit={photoEdits[asset.id]}
      videoEdit={videoEdits[asset.id]}
      playVideos={playVideos}
      mutedVideos={mutedVideos}
      masterVideoVolume={masterVideoVolume}
      className={extraClass}
      style={style}
    />
  );

  const hasMedia = mediaAssets.length > 0;
  const primary = mediaAssets[0];
  const secondary = mediaAssets[1];
  const rest = mediaAssets.slice(1, 5);

  // Pick a graceful layout when fewer media items than the chosen composition exist.
  let layout: MediaCompositionKind = composition;
  if (!hasMedia) layout = 'full-photo';
  else if (mediaAssets.length === 1 && composition !== 'full-video') layout = primary.kind === 'video' ? 'full-video' : 'full-photo';

  const videos = mediaAssets.filter(a => a.kind === 'video');
  const photos = mediaAssets.filter(a => a.kind === 'image');

  return (
    <div
      className={`mmc-stage mmc-comp-${layout} ${compact ? 'mmc-compact' : ''} ${className}`}
      style={{
        ['--mmc-accent' as string]: design.accentColor,
        ['--mmc-blur' as string]: design.blur > 0 ? `${design.blur}px` : '0px',
      }}
    >
      {hasMedia && layout === 'full-photo' && renderTile(primary, 'mmc-full')}
      {hasMedia && layout === 'full-video' && renderTile(videos[0] || primary, 'mmc-full')}

      {hasMedia && layout === 'split-screen' && (
        <div className="mmc-split">
          {renderTile(primary, 'mmc-split-item')}
          {renderTile(secondary || primary, 'mmc-split-item')}
        </div>
      )}

      {hasMedia && layout === 'photo-collage' && (
        <div className="mmc-collage">
          {renderTile(primary, 'mmc-collage-lead')}
          <div className="mmc-collage-side">
            {rest.slice(0, 3).map(a => renderTile(a, 'mmc-collage-tile'))}
          </div>
        </div>
      )}

      {hasMedia && layout === 'photo-with-video-pip' && (
        <div className="mmc-pip-wrap">
          {renderTile(photos[0] || primary, 'mmc-full')}
          {(videos[0] || secondary) && (
            <div className="mmc-pip-inset">
              {renderTile(videos[0] || secondary, 'mmc-pip-tile')}
            </div>
          )}
        </div>
      )}

      {hasMedia && layout === 'video-with-photo-strip' && (
        <div className="mmc-vstrip">
          {renderTile(videos[0] || primary, 'mmc-vstrip-main')}
          <div className="mmc-vstrip-row">
            {(photos.length > 0 ? photos : rest).slice(0, 3).map(a => renderTile(a, 'mmc-vstrip-thumb'))}
          </div>
        </div>
      )}

      {hasMedia && layout === 'filmstrip' && (
        <div className="mmc-filmstrip">
          {mediaAssets.slice(0, 4).map(a => renderTile(a, 'mmc-filmstrip-cell'))}
        </div>
      )}

      {hasMedia && layout === 'memory-grid' && (
        <div className={`mmc-grid mmc-grid-${Math.min(4, mediaAssets.length)}`}>
          {mediaAssets.slice(0, 4).map(a => renderTile(a, 'mmc-grid-cell'))}
        </div>
      )}

      {hasMedia && layout === 'stacked-scrapbook' && (
        <div className="mmc-scrapbook">
          {mediaAssets.slice(0, 3).map((a, idx) =>
            renderTile(a, `mmc-scrap-card mmc-scrap-${idx}`)
          )}
        </div>
      )}

      {hasMedia && layout === 'before-after' && (
        <div className="mmc-before-after">
          <div className="mmc-ba-col">
            <span className="mmc-ba-label">THEN</span>
            {renderTile(primary, 'mmc-ba-tile')}
          </div>
          <div className="mmc-ba-col">
            <span className="mmc-ba-label">NOW</span>
            {renderTile(secondary || primary, 'mmc-ba-tile')}
          </div>
        </div>
      )}

      {hasMedia && layout === 'chronological-timeline' && (
        <div className="mmc-timeline">
          {mediaAssets.slice(0, 4).map((a, idx) => (
            <div key={a.id} className="mmc-tl-card">
              <span className="mmc-tl-num">0{idx + 1}</span>
              {renderTile(a, 'mmc-tl-tile')}
            </div>
          ))}
        </div>
      )}

      {hasMedia && layout === 'full-montage' && (
        <div className="mmc-montage">
          {mediaAssets.slice(0, 6).map((a, idx) =>
            renderTile(a, idx === 0 ? 'mmc-montage-hero' : 'mmc-montage-tile')
          )}
        </div>
      )}

      {/* Visual polish overlays */}
      {gradeTint !== 'transparent' && (
        <div className="mmc-polish-grade" style={{ background: gradeTint }} aria-hidden="true" />
      )}
      {design.lightLeak > 0 && (
        <div className="mmc-polish-leak" style={{ opacity: design.lightLeak }} aria-hidden="true" />
      )}
      {design.vignette > 0 && (
        <div className="mmc-polish-vignette" style={{ opacity: design.vignette }} aria-hidden="true" />
      )}
      {design.grain > 0 && (
        <div className="mmc-polish-grain" style={{ opacity: design.grain * 0.55 }} aria-hidden="true" />
      )}
    </div>
  );
}
