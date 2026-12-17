import { useMemo, useRef, useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, Download, ImagePlus, Plus, Printer, Save, Trash2 } from 'lucide-react';
import type { CreativeDesign, MediaAsset } from '../data/seed';
import { getMediaBlob, saveMediaBlob, readFileAsDataUrl } from '../lib/mediaStore';
import { MediaPreview } from './MediaPreview';

type Props = { designs: CreativeDesign[]; mediaAssets: MediaAsset[]; onChange: (designs: CreativeDesign[]) => void; onMediaChange: (assets: MediaAsset[]) => void; notify: (message: string) => void };
const id = () => `design-${crypto.randomUUID()}`;
const themes = [
  { id:'evergreen', label:'Evergreen', bg:'#e3ece2', ink:'#355646', accent:'#8da18c' },
  { id:'champagne', label:'Champagne', bg:'#f1e6ce', ink:'#78613a', accent:'#bd9e65' },
  { id:'cranberry', label:'Cranberry', bg:'#f0e1de', ink:'#85575a', accent:'#b27e7b' },
  { id:'midnight', label:'Midnight', bg:'#dfe6eb', ink:'#435a6c', accent:'#8098a7' },
  { id:'linen', label:'Linen', bg:'#ece8df', ink:'#6b675d', accent:'#a69b86' },
  { id:'terracotta', label:'Terracotta', bg:'#f0e1d5', ink:'#895d43', accent:'#b48463' },
];
const saveBlob = (name: string, blob: Blob) => { const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1200); };
const safe = (value: string) => value.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c] || c));

export default function CreativeStudio({ designs, mediaAssets, onChange, onMediaChange, notify }: Props) {
  const [currentId, setCurrentId] = useState('');
  const [title, setTitle] = useState('');
  const [recipient, setRecipient] = useState('');
  const [message, setMessage] = useState('');
  const [theme, setTheme] = useState('evergreen');
  const [font, setFont] = useState('serif');
  const [align, setAlign] = useState<'left'|'center'|'right'>('center');
  const [layout, setLayout] = useState<'portrait'|'square'|'landscape'>('portrait');
  const [decoration, setDecoration] = useState('double-frame');
  const [accent, setAccent] = useState('#a58b5c');
  const [photoAssetId, setPhotoAssetId] = useState('');
  const [busy, setBusy] = useState(false);
  const imageInput = useRef<HTMLInputElement>(null);
  const activeTheme = themes.find(item => item.id === theme) || themes[4];
  const activePhoto = mediaAssets.find(item => item.id === photoAssetId);
  const sortedDesigns = useMemo(() => [...designs].sort((a,b) => b.updatedAt.localeCompare(a.updatedAt)), [designs]);

  const newDesign = () => { setCurrentId(''); setTitle(''); setRecipient(''); setMessage(''); setTheme('linen'); setFont('serif'); setAlign('center'); setLayout('portrait'); setDecoration('double-frame'); setAccent('#a58b5c'); setPhotoAssetId(''); };
  const loadDesign = (item: CreativeDesign) => { setCurrentId(item.id); setTitle(item.title); setRecipient(item.recipient); setMessage(item.message); setTheme(item.theme); setFont(item.font); setAlign(item.align); setLayout(item.layout); setDecoration(item.decoration); setAccent(item.accent); setPhotoAssetId(item.photoAssetId || ''); };
  const saveDesign = () => {
    if (!title.trim() || !message.trim()) return notify('Add a title and message before saving the design.');
    const now = new Date().toISOString();
    const item: CreativeDesign = { id: currentId || id(), title: title.trim().slice(0,140), recipient: recipient.trim().slice(0,100), message: message.trim().slice(0,5000), theme, font, align, layout, decoration, accent, photoAssetId: photoAssetId || undefined, createdAt: designs.find(design => design.id === currentId)?.createdAt || now, updatedAt: now, status: 'draft' };
    onChange([item, ...designs.filter(design => design.id !== item.id)]); setCurrentId(item.id); notify('Design saved locally.');
  };
  const uploadPhoto = async (file?: File) => {
    if (!file) return;
    if (!['image/jpeg','image/png','image/webp','image/gif','image/avif'].includes(file.type)) return notify('Use a JPG, PNG, WebP, GIF or AVIF image. SVG and other active formats are not accepted.');
    if (file.size > 20 * 1024 * 1024) return notify('Choose an image under 20 MB.');
    try {
      const assetId = `design-media-${crypto.randomUUID()}`;
      await saveMediaBlob(assetId, file);
      onMediaChange([{ id: assetId, name: file.name.slice(0,180), mimeType: file.type, size: file.size, createdAt: new Date().toISOString(), kind: 'image', caption: title, tags: ['creative-studio'], people: [] }, ...mediaAssets]);
      setPhotoAssetId(assetId); notify('Image added to this design.');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not add this image.'); }
  };

  const exportCanvas = async (format: 'png'|'jpeg') => {
    if (!title.trim() || !message.trim()) return notify('Add a title and message before exporting.');
    setBusy(true);
    try {
      const dimensions = layout === 'square' ? [1200,1200] : layout === 'landscape' ? [1600,1000] : [1200,1500];
      const [width,height] = dimensions;
      const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Canvas export is unavailable in this browser.');
      ctx.fillStyle = activeTheme.bg; ctx.fillRect(0,0,width,height);
      const gradient = ctx.createRadialGradient(width*.8,height*.12,15,width*.8,height*.12,width*.65); gradient.addColorStop(0,'#ffffff66'); gradient.addColorStop(1,'#ffffff00'); ctx.fillStyle=gradient;ctx.fillRect(0,0,width,height);
      ctx.strokeStyle = accent; ctx.globalAlpha = .36; ctx.lineWidth = 3;
      if (decoration !== 'none') { ctx.strokeRect(52,52,width-104,height-104); if (decoration === 'double-frame') ctx.strokeRect(72,72,width-144,height-144); }
      ctx.globalAlpha = 1;
      const pad = width*.12; ctx.textAlign = align; ctx.fillStyle = accent; ctx.font = '700 24px Arial';
      const x = align === 'left' ? pad : align === 'right' ? width-pad : width/2;
      ctx.fillText('A YEAR OF US', x, height*.15);
      ctx.fillStyle=activeTheme.ink; ctx.font = font === 'serif' ? 'italic 34px Georgia' : '500 28px Arial'; ctx.fillText(recipient ? `For ${recipient}` : 'With appreciation',x,height*.25);
      let y = height*.38;
      if (photoAssetId) {
        const blob = await getMediaBlob(photoAssetId);
        if (blob) {
          const image = await loadCanvasImage(blob);
          const boxW = width*.62; const boxH = Math.min(height*.27,boxW*image.width/image.height);
          ctx.drawImage(image.source,(width-boxW)/2,y,boxW,boxH); image.release(); y += boxH + 48;
        }
      }
      ctx.fillStyle=activeTheme.ink; ctx.font = font === 'serif' ? '600 64px Georgia' : '600 60px Arial';
      const maxWidth = width*.72; const words = title.trim().split(/\s+/); const titleLines: string[]=[]; let line='';
      for (const word of words) { const candidate=line ? `${line} ${word}` : word; if(ctx.measureText(candidate).width>maxWidth && line){titleLines.push(line);line=word;}else line=candidate; }
      if(line)titleLines.push(line); titleLines.slice(0,3).forEach(text=>{ctx.fillText(text,x,y);y+=76;}); y+=40;
      ctx.font = font === 'serif' ? '30px Georgia' : '27px Arial';
      const messageLines: string[]=[]; let messageLine='';
      for (const word of message.trim().split(/\s+/)) { const candidate=messageLine?`${messageLine} ${word}`:word; if(ctx.measureText(candidate).width>maxWidth && messageLine){messageLines.push(messageLine);messageLine=word;}else messageLine=candidate; }
      if(messageLine)messageLines.push(messageLine);
      messageLines.slice(0,Math.max(5,Math.floor((height*.88-y)/42))).forEach(text=>{ctx.fillText(text,x,y);y+=43;});
      ctx.textAlign='center';ctx.fillStyle=accent;ctx.font='700 16px Arial';ctx.fillText('EVERY MOMENT · EVERY PERSON · EVERY REASON TO BE GRATEFUL',width/2,height-95);
      const mime = format === 'png' ? 'image/png' : 'image/jpeg';
      const blob = await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('Image export failed.')),mime,.92));
      saveBlob(`${slug(title)}.${format==='png'?'png':'jpg'}`,blob); notify(`${format.toUpperCase()} design exported.`);
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not export the design.'); }
    finally { setBusy(false); }
  };
  const exportHtml = async () => {
    try {
      let imageMarkup = '';
      if (photoAssetId) { const blob = await getMediaBlob(photoAssetId); if (blob) imageMarkup = `<img src="${await readFileAsDataUrl(blob)}" alt="Design photograph">`; }
      const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(title)}</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:${activeTheme.bg};color:${activeTheme.ink};font-family:${font==='serif'?'Georgia,serif':'Arial,sans-serif'}}main{box-sizing:border-box;width:min(100%,850px);min-height:${layout==='landscape'?'560px':layout==='square'?'700px':'900px'};padding:clamp(32px,8vw,85px);border:${decoration==='none'?'0':`1px solid ${accent}`};text-align:${align};display:flex;flex-direction:column;justify-content:center}img{max-width:100%;max-height:360px;object-fit:cover;margin:28px auto}h1{font-size:clamp(36px,7vw,68px);line-height:1.08}p{font-size:clamp(17px,2.4vw,24px);line-height:1.8;white-space:pre-wrap}.kicker{letter-spacing:.2em;color:${accent};font-size:11px}</style><main><span class="kicker">A YEAR OF US</span><p>For ${safe(recipient)}</p><h1>${safe(title)}</h1>${imageMarkup}<p>${safe(message)}</p></main></html>`;
      saveBlob(`${slug(title)}.html`,new Blob([html],{type:'text/html;charset=utf-8'})); notify('Standalone HTML keepsake exported.');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not export the HTML design.'); }
  };
  const printPdf = async () => {
    const popup = window.open('', '_blank');
    if (!popup) return notify('Allow pop-ups for this site to open the print-ready design.');
    let imageMarkup = '';
    if (photoAssetId) { const blob = await getMediaBlob(photoAssetId); if (blob) imageMarkup = `<img src="${await readFileAsDataUrl(blob)}" alt="Design photograph">`; }
    const html = `<!doctype html><html><meta charset="utf-8"><title>${safe(title)}</title><style>@page{size:${layout==='square'?'square':layout==='landscape'?'landscape':'portrait'};margin:0}body{margin:0;background:${activeTheme.bg};color:${activeTheme.ink};font-family:${font==='serif'?'Georgia,serif':'Arial,sans-serif'}}main{min-height:100vh;box-sizing:border-box;padding:12%;display:flex;flex-direction:column;justify-content:center;text-align:${align};border:18px solid ${activeTheme.bg};outline:1px solid ${accent}}h1{font-size:48pt}p{font-size:18pt;line-height:1.7;white-space:pre-wrap}img{display:block;max-width:65%;max-height:38vh;object-fit:contain;margin:24px auto}</style><main><small>A YEAR OF US</small><p>For ${safe(recipient)}</p><h1>${safe(title)}</h1>${imageMarkup}<p>${safe(message)}</p></main><script>window.onload=()=>window.print()</script></html>`;
    popup.document.open(); popup.document.write(html); popup.document.close();
    notify('Print dialog opened. Choose Save as PDF.');
  };

  return <section className="feature-module creative-studio-module">
    <div className="module-heading"><div><span className="eyebrow-small">DESIGN SOMETHING THEY WILL KEEP</span><h2>Creative Studio</h2><p>Compose the message, adjust the layout and export an actual design file.</p></div><button className="btn btn-dark" onClick={newDesign}><Plus size={15}/> New design</button></div>
    <div className="creative-layout"><div className="creative-controls">
      <div className="feature-editor"><label>Design title<input value={title} onChange={event => setTitle(event.target.value)} maxLength={140}/></label><label>Recipient<input value={recipient} onChange={event => setRecipient(event.target.value)} maxLength={100}/></label><label>Message<textarea rows={6} value={message} onChange={event => setMessage(event.target.value)} maxLength={5000}/></label>
        <div className="form-grid"><label>Layout<select value={layout} onChange={event => setLayout(event.target.value as typeof layout)}><option value="portrait">Portrait</option><option value="square">Square</option><option value="landscape">Landscape</option></select></label><label>Typography<select value={font} onChange={event => setFont(event.target.value)}><option value="serif">Editorial serif</option><option value="sans">Modern sans-serif</option></select></label></div>
        <div className="align-controls"><span>Text alignment</span><button className={align==='left'?'selected':''} onClick={()=>setAlign('left')} aria-label="Align left"><AlignLeft size={16}/></button><button className={align==='center'?'selected':''} onClick={()=>setAlign('center')} aria-label="Align center"><AlignCenter size={16}/></button><button className={align==='right'?'selected':''} onClick={()=>setAlign('right')} aria-label="Align right"><AlignRight size={16}/></button></div>
        <label>Decorative frame<select value={decoration} onChange={event => setDecoration(event.target.value)}><option value="double-frame">Double frame</option><option value="single-frame">Single frame</option><option value="none">No frame</option></select></label>
        <label>Accent colour<input type="color" value={accent} onChange={event => setAccent(event.target.value)}/></label>
        <div className="theme-picker">{themes.map(item => <button key={item.id} title={item.label} className={`theme-dot ${theme===item.id?'selected':''}`} style={{background:item.bg,borderColor:theme===item.id?item.ink:'transparent'}} onClick={()=>setTheme(item.id)} aria-label={`Use ${item.label} theme`}/>)}</div>
        <div className="upload-choice"><input ref={imageInput} type="file" accept="image/*" hidden onChange={event => void uploadPhoto(event.target.files?.[0])}/><button className="btn btn-outline" onClick={()=>imageInput.current?.click()}><ImagePlus size={14}/> Add image</button>{activePhoto && <><span className="field-hint">{activePhoto.name}</span><button type="button" className="text-button" onClick={() => setPhotoAssetId('')}><Trash2 size={12}/> Remove image from design</button></>}</div>
        <div className="button-row"><button className="btn btn-dark" onClick={saveDesign}><Save size={14}/> Save design</button><button className="btn btn-outline" disabled={busy} onClick={()=>void exportCanvas('png')}>{busy?'Exporting…':'PNG'}</button><button className="btn btn-outline" disabled={busy} onClick={()=>void exportCanvas('jpeg')}>JPG</button><button className="btn btn-outline" onClick={printPdf}><Printer size={14}/> PDF</button><button className="btn btn-outline" onClick={()=>void exportHtml()}><Download size={14}/> HTML</button></div>
      </div>
      <div className="saved-designs"><h3>Saved designs</h3>{sortedDesigns.map(item=><div key={item.id} className="saved-design-row"><button onClick={()=>loadDesign(item)}><strong>{item.title}</strong><small>{item.layout} · {new Date(item.updatedAt).toLocaleDateString()}</small></button><button className="icon-button" aria-label="Delete design" onClick={()=>{if(window.confirm(`Delete ${item.title}?`)){onChange(designs.filter(design=>design.id!==item.id));if(currentId===item.id)newDesign();}}}><Trash2 size={14}/></button></div>)}{!sortedDesigns.length&&<p className="field-hint">Your saved designs will appear here.</p>}</div>
    </div>
    <div className={`creative-preview design-${layout}`}><div className={`creative-canvas cover-${theme}`} style={{textAlign:align,border:decoration==='none'?'0':`1px solid ${accent}`}}><span className="creative-kicker">A YEAR OF US</span><span className="creative-recipient">FOR {recipient || 'SOMEONE SPECIAL'}</span><h1 style={{fontFamily:font==='serif'?'var(--serif)':'Arial,sans-serif'}}>{title || 'Your title goes here'}</h1>{activePhoto&&<MediaPreview asset={activePhoto} className="creative-preview-image"/>}<p>{message || 'Your message will appear here.'}</p><span className="creative-footer">EVERY MOMENT · EVERY PERSON</span></div></div></div>
  </section>;
}
async function loadCanvasImage(blob: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; release: () => void }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('The selected image could not be decoded.')); image.src = url; });
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, release: () => URL.revokeObjectURL(url) };
  } catch (error) { URL.revokeObjectURL(url); throw error; }
}
function slug(value:string):string{return value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,70)||'design';}
