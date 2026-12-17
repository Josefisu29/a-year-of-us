import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter, AlignLeft, AlignRight, Download, Heart, ImagePlus, Link2, Plus, Printer, Save, Sparkles, Trash2
} from 'lucide-react';
import { STARTER_TEMPLATES, type CreativeDesign, type MediaAsset, type Template } from '../data/seed';
import { getMediaBlob, saveMediaBlob, readFileAsDataUrl } from '../lib/mediaStore';
import { printHtmlDocument } from '../lib/printHtml';
import { MediaPreview } from './MediaPreview';

type Props = {
  designs: CreativeDesign[];
  templates: Template[];
  mediaAssets: MediaAsset[];
  onChange: (designs: CreativeDesign[]) => void;
  onMediaChange: (assets: MediaAsset[]) => void;
  onSendToExperiences: (payload: { title: string; recipient: string; message: string; theme: string; photo?: string }) => void;
  onCopyPublicLink: (payload: { title: string; recipient: string; message: string; theme: string }) => void;
  notify: (message: string) => void;
  focusDesignId?: string;
};

const id = () => `design-${crypto.randomUUID()}`;
const themes = [
  { id: 'evergreen', label: 'Evergreen', bg: '#e3ece2', ink: '#21483d', accent: '#8da18c' },
  { id: 'champagne', label: 'Champagne', bg: '#f1e6ce', ink: '#6c542e', accent: '#bd9e65' },
  { id: 'cranberry', label: 'Cranberry', bg: '#f0e1de', ink: '#793f43', accent: '#b27e7b' },
  { id: 'midnight', label: 'Midnight', bg: '#dfe6eb', ink: '#32485a', accent: '#698396' },
  { id: 'linen', label: 'Linen', bg: '#ece8df', ink: '#555147', accent: '#a69b86' },
  { id: 'terracotta', label: 'Terracotta', bg: '#f0e1d5', ink: '#7e4e35', accent: '#b48463' },
];
const saveBlob = (name: string, blob: Blob) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
};
const safe = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));

export default function CreativeStudio({
  designs, templates, mediaAssets, onChange, onMediaChange, onSendToExperiences, onCopyPublicLink, notify, focusDesignId
}: Props) {
  const [currentId, setCurrentId] = useState('');
  const [title, setTitle] = useState('');
  const [recipient, setRecipient] = useState('');
  const [message, setMessage] = useState('');
  const [theme, setTheme] = useState('evergreen');
  const [font, setFont] = useState('serif');
  const [align, setAlign] = useState<'left' | 'center' | 'right'>('center');
  const [layout, setLayout] = useState<'portrait' | 'square' | 'landscape'>('portrait');
  const [decoration, setDecoration] = useState('double-frame');
  const [accent, setAccent] = useState('#a58b5c');
  const [photoAssetId, setPhotoAssetId] = useState('');
  const [photoFit, setPhotoFit] = useState<'cover' | 'contain'>('cover');
  const [busy, setBusy] = useState(false);
  const imageInput = useRef<HTMLInputElement>(null);

  const activeTheme = themes.find(item => item.id === theme) || themes[4];
  const activePhoto = mediaAssets.find(item => item.id === photoAssetId);
  const sortedDesigns = useMemo(() => [...designs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [designs]);
  const allTemplates = useMemo(() => [...STARTER_TEMPLATES, ...templates], [templates]);

  const loadDesign = (item: CreativeDesign) => {
    setCurrentId(item.id);
    setTitle(item.title);
    setRecipient(item.recipient);
    setMessage(item.message);
    setTheme(item.theme);
    setFont(item.font);
    setAlign(item.align);
    setLayout(item.layout);
    setDecoration(item.decoration);
    setAccent(item.accent);
    setPhotoAssetId(item.photoAssetId || '');
    setPhotoFit(item.photoFit === 'contain' ? 'contain' : 'cover');
  };

  useEffect(() => {
    if (!focusDesignId) return;
    const found = designs.find(d => d.id === focusDesignId);
    if (found) loadDesign(found);
  }, [focusDesignId, designs]);

  const newDesign = () => {
    setCurrentId('');
    setTitle('');
    setRecipient('');
    setMessage('');
    setTheme('linen');
    setFont('serif');
    setAlign('center');
    setLayout('portrait');
    setDecoration('double-frame');
    setAccent('#a58b5c');
    setPhotoAssetId('');
    setPhotoFit('cover');
  };

  const applyTemplate = (tpl: Template) => {
    setTheme(tpl.theme || 'evergreen');
    setLayout(tpl.layout || 'portrait');
    setFont(tpl.font === 'DM Sans' ? 'sans' : 'serif');
    setAlign(tpl.align || 'center');
    setDecoration(tpl.decoration === 'double-border' ? 'double-frame' : tpl.decoration === 'none' ? 'none' : 'single-frame');
    if (tpl.accent) setAccent(tpl.accent);
    if (!title.trim() && tpl.defaultTitle) setTitle(tpl.defaultTitle);
    if (!message.trim() && tpl.defaultMessage) setMessage(tpl.defaultMessage);
    notify(`Applied “${tpl.name}” starter template.`);
  };

  const saveDesign = () => {
    if (!title.trim() || !message.trim()) return notify('Add a title and message before saving the design.');
    const now = new Date().toISOString();
    const item: CreativeDesign = {
      id: currentId || id(),
      title: title.trim().slice(0, 140),
      recipient: recipient.trim().slice(0, 100),
      message: message.trim().slice(0, 5000),
      theme,
      font,
      align,
      layout,
      decoration,
      accent,
      photoAssetId: photoAssetId || undefined,
      photoFit,
      createdAt: designs.find(design => design.id === currentId)?.createdAt || now,
      updatedAt: now,
      status: 'draft',
    };
    onChange([item, ...designs.filter(design => design.id !== item.id)]);
    setCurrentId(item.id);
    notify('Design saved locally.');
  };

  const sendToExperiences = async () => {
    if (!title.trim() || !message.trim()) return notify('Add a title and message first.');
    let photoData: string | undefined;
    if (photoAssetId) {
      try {
        const blob = await getMediaBlob(photoAssetId);
        if (blob && blob.size <= 3 * 1024 * 1024) photoData = await readFileAsDataUrl(blob);
      } catch {
        // Proceed without inline photo
      }
    }
    onSendToExperiences({
      title: title.trim(),
      recipient: recipient.trim() || 'Someone special',
      message: message.trim(),
      theme,
      photo: photoData,
    });
  };

  const copyAsPublicLink = () => {
    if (!title.trim() || !message.trim()) return notify('Add a title and message first.');
    onCopyPublicLink({
      title: title.trim(),
      recipient: recipient.trim() || 'Someone special',
      message: message.trim(),
      theme,
    });
  };

  const uploadPhoto = async (file?: File) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(file.type)) {
      return notify('Use a JPG, PNG, WebP, GIF or AVIF image.');
    }
    if (file.size > 20 * 1024 * 1024) return notify('Choose an image under 20 MB.');
    try {
      const assetId = `design-media-${crypto.randomUUID()}`;
      await saveMediaBlob(assetId, file);
      onMediaChange([
        {
          id: assetId,
          name: file.name.slice(0, 180),
          mimeType: file.type,
          size: file.size,
          createdAt: new Date().toISOString(),
          kind: 'image',
          caption: title,
          tags: ['creative-studio'],
          people: [],
        },
        ...mediaAssets,
      ]);
      setPhotoAssetId(assetId);
      notify('Image added to this design.');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not add this image.');
    } finally {
      if (imageInput.current) imageInput.current.value = '';
    }
  };

  const exportCanvas = async (format: 'png' | 'jpeg') => {
    if (!title.trim() || !message.trim()) return notify('Add a title and message before exporting.');
    setBusy(true);
    try {
      const [width, height] = layout === 'square' ? [1200, 1200] : layout === 'landscape' ? [1600, 1000] : [1200, 1500];
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas export is unavailable in this browser.');
      ctx.fillStyle = activeTheme.bg;
      ctx.fillRect(0, 0, width, height);
      const gradient = ctx.createRadialGradient(width * 0.8, height * 0.12, 15, width * 0.8, height * 0.12, width * 0.65);
      gradient.addColorStop(0, '#ffffff66');
      gradient.addColorStop(1, '#ffffff00');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = 3;
      if (decoration !== 'none') {
        ctx.strokeRect(52, 52, width - 104, height - 104);
        if (decoration === 'double-frame') ctx.strokeRect(72, 72, width - 144, height - 144);
      }
      ctx.globalAlpha = 1;
      const pad = width * 0.12;
      ctx.textAlign = align;
      ctx.fillStyle = accent;
      ctx.font = '700 22px Arial';
      const x = align === 'left' ? pad : align === 'right' ? width - pad : width / 2;
      ctx.fillText('A YEAR OF US', x, height * 0.14);
      ctx.fillStyle = activeTheme.ink;
      ctx.font = font === 'serif' ? 'italic 32px Georgia' : '500 26px Arial';
      ctx.fillText(recipient ? `For ${recipient}` : 'With appreciation', x, height * 0.22);

      let y = height * 0.30;
      if (photoAssetId) {
        const blob = await getMediaBlob(photoAssetId);
        if (blob) {
          const image = await loadCanvasImage(blob);
          const maxBoxW = width * 0.64;
          const maxBoxH = height * 0.28;
          const imgRatio = image.width / Math.max(image.height, 1);
          if (photoFit === 'contain') {
            let drawW = maxBoxW;
            let drawH = drawW / imgRatio;
            if (drawH > maxBoxH) {
              drawH = maxBoxH;
              drawW = drawH * imgRatio;
            }
            ctx.drawImage(image.source, (width - drawW) / 2, y, drawW, drawH);
            y += drawH + 54;
          } else {
            // Cover crop centered inside maxBoxW x maxBoxH
            const boxRatio = maxBoxW / maxBoxH;
            let sx = 0, sy = 0, sw = image.width, sh = image.height;
            if (imgRatio > boxRatio) {
              sw = image.height * boxRatio;
              sx = (image.width - sw) / 2;
            } else {
              sh = image.width / boxRatio;
              sy = (image.height - sh) / 2;
            }
            ctx.drawImage(image.source, sx, sy, sw, sh, (width - maxBoxW) / 2, y, maxBoxW, maxBoxH);
            y += maxBoxH + 54;
          }
          image.release();
        }
      } else {
        y = height * 0.36;
      }

      ctx.fillStyle = activeTheme.ink;
      ctx.font = font === 'serif' ? '600 60px Georgia' : '600 56px Arial';
      const maxWidth = width * 0.72;
      const words = title.trim().split(/\s+/);
      const titleLines: string[] = [];
      let line = '';
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word;
        if (ctx.measureText(candidate).width > maxWidth && line) {
          titleLines.push(line);
          line = word;
        } else line = candidate;
      }
      if (line) titleLines.push(line);
      titleLines.slice(0, 3).forEach(text => {
        ctx.fillText(text, x, y);
        y += 70;
      });
      y += 28;
      ctx.font = font === 'serif' ? '29px Georgia' : '26px Arial';
      const messageLines: string[] = [];
      let messageLine = '';
      for (const word of message.trim().split(/\s+/)) {
        const candidate = messageLine ? `${messageLine} ${word}` : word;
        if (ctx.measureText(candidate).width > maxWidth && messageLine) {
          messageLines.push(messageLine);
          messageLine = word;
        } else messageLine = candidate;
      }
      if (messageLine) messageLines.push(messageLine);
      messageLines.slice(0, Math.max(5, Math.floor((height * 0.88 - y) / 42))).forEach(text => {
        ctx.fillText(text, x, y);
        y += 42;
      });
      ctx.textAlign = 'center';
      ctx.fillStyle = accent;
      ctx.font = '700 16px Arial';
      ctx.fillText('EVERY MOMENT · EVERY PERSON · EVERY REASON TO BE GRATEFUL', width / 2, height - 88);
      const mime = format === 'png' ? 'image/png' : 'image/jpeg';
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(value => (value ? resolve(value) : reject(new Error('Image export failed.'))), mime, 0.92)
      );
      saveBlob(`${slug(title)}.${format === 'png' ? 'png' : 'jpg'}`, blob);
      notify(`${format.toUpperCase()} design exported.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not export the design.');
    } finally {
      setBusy(false);
    }
  };

  const exportHtml = async () => {
    try {
      let imageMarkup = '';
      if (photoAssetId) {
        const blob = await getMediaBlob(photoAssetId);
        if (blob) imageMarkup = `<img src="${await readFileAsDataUrl(blob)}" alt="Design photograph">`;
      }
      const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(title)}</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:${activeTheme.bg};color:${activeTheme.ink};font-family:${font === 'serif' ? 'Georgia,serif' : 'Arial,sans-serif'}}main{box-sizing:border-box;width:min(100%,850px);min-height:${layout === 'landscape' ? '560px' : layout === 'square' ? '700px' : '900px'};padding:clamp(32px,8vw,85px);border:${decoration === 'none' ? '0' : `1px solid ${accent}`};text-align:${align};display:flex;flex-direction:column;justify-content:center}img{max-width:100%;max-height:360px;object-fit:${photoFit};margin:28px auto;border-radius:10px}h1{font-size:clamp(36px,7vw,68px);line-height:1.08}p{font-size:clamp(17px,2.4vw,24px);line-height:1.8;white-space:pre-wrap}.kicker{letter-spacing:.2em;color:${accent};font-size:11px}</style><main><span class="kicker">A YEAR OF US</span><p>For ${safe(recipient)}</p><h1>${safe(title)}</h1>${imageMarkup}<p>${safe(message)}</p></main></html>`;
      saveBlob(`${slug(title)}.html`, new Blob([html], { type: 'text/html;charset=utf-8' }));
      notify('Standalone HTML keepsake exported.');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not export the HTML design.');
    }
  };

  const printPdf = async () => {
    if (!title.trim() || !message.trim()) return notify('Add a title and message before printing.');
    let imageMarkup = '';
    if (photoAssetId) {
      const blob = await getMediaBlob(photoAssetId);
      if (blob) imageMarkup = `<img src="${await readFileAsDataUrl(blob)}" alt="Design photograph">`;
    }
    const pageSize = layout === 'square' ? '210mm 210mm' : layout === 'landscape' ? 'A4 landscape' : 'A4 portrait';
    const html = `<!doctype html><html><meta charset="utf-8"><title>${safe(title)}</title><style>@page{size:${pageSize};margin:0}body{margin:0;background:${activeTheme.bg};color:${activeTheme.ink};font-family:${font === 'serif' ? 'Georgia,serif' : 'Arial,sans-serif'};-webkit-print-color-adjust:exact;print-color-adjust:exact}main{min-height:100vh;box-sizing:border-box;padding:12%;display:flex;flex-direction:column;justify-content:center;text-align:${align};border:18px solid ${activeTheme.bg};outline:${decoration === 'none' ? '0' : `2px solid ${accent}`}}h1{font-size:44pt;margin:14pt 0}p{font-size:16pt;line-height:1.7;white-space:pre-wrap}img{display:block;max-width:68%;max-height:36vh;object-fit:${photoFit};margin:20px auto;border-radius:10px}</style><main><small>A YEAR OF US</small><p>For ${safe(recipient || 'Someone special')}</p><h1>${safe(title)}</h1>${imageMarkup}<p>${safe(message)}</p></main></html>`;
    const ok = printHtmlDocument(html);
    notify(ok ? 'Print dialog opened. Choose Save as PDF.' : 'Could not open the print dialog in this browser.');
  };

  return (
    <section className="feature-module creative-studio-module">
      <div className="module-heading">
        <div>
          <span className="eyebrow-small">DESIGN SOMETHING THEY WILL KEEP</span>
          <h2>Creative Studio</h2>
          <p>Start from a curated template or compose from scratch, then export or send straight to Experiences.</p>
        </div>
        <button className="btn btn-dark" onClick={newDesign}>
          <Plus size={15} /> New design
        </button>
      </div>

      <div className="starter-templates-strip">
        <div className="row-between">
          <span className="eyebrow-small"><Sparkles size={12} /> STARTER TEMPLATES</span>
          <small className="field-hint">Click any template to apply its layout, palette, and typography</small>
        </div>
        <div className="template-card-row">
          {allTemplates.map(tpl => (
            <button key={tpl.id} type="button" className={`template-mini-card cover-${tpl.theme}`} onClick={() => applyTemplate(tpl)}>
              <span className="template-mini-cat">{tpl.category}</span>
              <strong>{tpl.name}</strong>
              <small>{tpl.style} · {tpl.layout || 'portrait'}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="creative-layout">
        <div className="creative-controls">
          <div className="feature-editor">
            <label>
              Design title
              <input value={title} onChange={event => setTitle(event.target.value)} maxLength={140} placeholder="Thank you for being in my corner" />
            </label>
            <label>
              Recipient
              <input value={recipient} onChange={event => setRecipient(event.target.value)} maxLength={100} placeholder="Someone special" />
            </label>
            <label>
              Message
              <textarea rows={5} value={message} onChange={event => setMessage(event.target.value)} maxLength={5000} placeholder="Write the words you want them to keep..." />
            </label>
            <div className="form-grid">
              <label>
                Layout
                <select value={layout} onChange={event => setLayout(event.target.value as typeof layout)}>
                  <option value="portrait">Portrait (4:5)</option>
                  <option value="square">Square (1:1)</option>
                  <option value="landscape">Landscape (16:10)</option>
                </select>
              </label>
              <label>
                Typography
                <select value={font} onChange={event => setFont(event.target.value)}>
                  <option value="serif">Editorial serif</option>
                  <option value="sans">Modern sans-serif</option>
                </select>
              </label>
            </div>
            <div className="align-controls">
              <span>Text alignment</span>
              <button type="button" className={align === 'left' ? 'selected' : ''} onClick={() => setAlign('left')} aria-label="Align left">
                <AlignLeft size={16} />
              </button>
              <button type="button" className={align === 'center' ? 'selected' : ''} onClick={() => setAlign('center')} aria-label="Align center">
                <AlignCenter size={16} />
              </button>
              <button type="button" className={align === 'right' ? 'selected' : ''} onClick={() => setAlign('right')} aria-label="Align right">
                <AlignRight size={16} />
              </button>
            </div>
            <div className="form-grid">
              <label>
                Decorative frame
                <select value={decoration} onChange={event => setDecoration(event.target.value)}>
                  <option value="double-frame">Double frame</option>
                  <option value="single-frame">Single frame</option>
                  <option value="none">No frame</option>
                </select>
              </label>
              <label>
                Accent colour
                <input type="color" value={accent} onChange={event => setAccent(event.target.value)} />
              </label>
            </div>
            <div className="theme-picker" role="group" aria-label="Card theme">
              {themes.map(item => (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  className={`studio-theme-swatch ${theme === item.id ? 'selected' : ''}`}
                  style={{ background: item.bg, borderColor: theme === item.id ? item.ink : '#d8d2c5' }}
                  onClick={() => setTheme(item.id)}
                  aria-label={`Use ${item.label} theme`}
                >
                  <span style={{ color: item.ink }}>{item.label}</span>
                </button>
              ))}
            </div>
            <div className="upload-choice">
              <input ref={imageInput} type="file" accept="image/*" hidden onChange={event => void uploadPhoto(event.target.files?.[0])} />
              <button type="button" className="btn btn-outline" onClick={() => imageInput.current?.click()}>
                <ImagePlus size={14} /> {activePhoto ? 'Change image' : 'Add image'}
              </button>
              {activePhoto && (
                <>
                  <select
                    aria-label="Photo fit"
                    className="compact-fit-select"
                    value={photoFit}
                    onChange={e => setPhotoFit(e.target.value as 'cover' | 'contain')}
                  >
                    <option value="cover">Crop to fill</option>
                    <option value="contain">Fit full photo</option>
                  </select>
                  <button type="button" className="text-button" onClick={() => setPhotoAssetId('')}>
                    <Trash2 size={12} /> Remove
                  </button>
                </>
              )}
            </div>
            <div className="button-row">
              <button className="btn btn-dark" onClick={saveDesign}><Save size={14} /> Save design</button>
              <button className="btn btn-outline" disabled={busy} onClick={() => void exportCanvas('png')}>{busy ? 'Exporting…' : 'PNG'}</button>
              <button className="btn btn-outline" disabled={busy} onClick={() => void exportCanvas('jpeg')}>JPG</button>
              <button className="btn btn-outline" onClick={() => void printPdf()}><Printer size={14} /> PDF</button>
              <button className="btn btn-outline" onClick={() => void exportHtml()}><Download size={14} /> HTML</button>
            </div>
            <div className="studio-bridge-row">
              <button type="button" className="btn btn-gold" onClick={() => void sendToExperiences()}>
                <Heart size={14} /> Save to Experiences
              </button>
              <button type="button" className="btn btn-outline" onClick={copyAsPublicLink}>
                <Link2 size={14} /> Copy public keepsake link
              </button>
            </div>
          </div>

          <div className="saved-designs">
            <h3>Saved designs ({sortedDesigns.length})</h3>
            {sortedDesigns.map(item => (
              <div key={item.id} className="saved-design-row">
                <button onClick={() => loadDesign(item)}>
                  <strong>{item.title}</strong>
                  <small>{item.layout} · {item.theme} · {new Date(item.updatedAt).toLocaleDateString()}</small>
                </button>
                <button
                  className="icon-button"
                  aria-label={`Delete ${item.title}`}
                  onClick={() => {
                    onChange(designs.filter(design => design.id !== item.id));
                    if (currentId === item.id) newDesign();
                    notify(`Deleted design “${item.title}”.`);
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            {!sortedDesigns.length && <p className="field-hint">Your saved designs will appear here.</p>}
          </div>
        </div>

        <div className="creative-preview" data-layout={layout}>
          <div
            className={`creative-canvas cover-${theme} ${decoration === 'double-frame' ? 'has-double-frame' : ''}`}
            style={{
              textAlign: align,
              border: decoration === 'none' ? '0' : `2px solid ${accent}`,
              outline: decoration === 'double-frame' ? `1px solid ${accent}` : 'none',
              outlineOffset: decoration === 'double-frame' ? '-10px' : '0',
            }}
          >
            <span className="creative-kicker">A YEAR OF US</span>
            <span className="creative-recipient">FOR {recipient || 'SOMEONE SPECIAL'}</span>
            <h2 style={{ fontFamily: font === 'serif' ? 'var(--serif)' : 'var(--sans)' }}>
              {title || 'Your title goes here'}
            </h2>
            {activePhoto && <MediaPreview asset={activePhoto} className="creative-preview-image" objectFit={photoFit} />}
            <p>{message || 'Your message will appear here.'}</p>
            <span className="creative-footer">EVERY MOMENT · EVERY PERSON</span>
          </div>
        </div>
      </div>
    </section>
  );
}

async function loadCanvasImage(blob: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; release: () => void }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('The selected image could not be decoded.'));
      image.src = url;
    });
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, release: () => URL.revokeObjectURL(url) };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}
function slug(value: string): string {
  return value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) || 'design';
}
