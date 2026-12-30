import { useEffect, useState } from 'react';
import { Check, Copy, Download, Printer, QrCode, RefreshCw, X } from 'lucide-react';
import {
  buildPrintableQrSheetHtml, generateQrPngDataUrl, generateQrSvg,
  type QrTheme
} from '../lib/qrService';
import { printHtmlDocument } from '../lib/printHtml';
import { trackUsageEvent } from '../lib/usageTracker';
import { copyTextSafely } from '../lib/shareEngine';

type Props = {
  open: boolean;
  title: string;
  subtitle?: string;
  recipient?: string;
  url: string;
  onClose: () => void;
  notify?: (message: string) => void;
};

export default function QrCodeModal({ open, title, subtitle, recipient, url, onClose, notify }: Props) {
  const [theme, setTheme] = useState<QrTheme>('editorial');
  const [includeBrandMark, setIncludeBrandMark] = useState(true);
  const [pngUrl, setPngUrl] = useState('');
  const [svgMarkup, setSvgMarkup] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [renderKey, setRenderKey] = useState(0);

  useEffect(() => {
    if (!open || !url) return;
    let cancelled = false;
    setError('');
    Promise.all([
      generateQrPngDataUrl({ url, theme, includeBrandMark, width: 640, margin: 4 }),
      generateQrSvg({ url, theme, includeBrandMark, margin: 4 }),
    ])
      .then(([png, svg]) => {
        if (cancelled) return;
        setPngUrl(png);
        setSvgMarkup(svg);
        if (renderKey === 0) trackUsageEvent('qrCodesGenerated');
      })
      .catch(err => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Could not generate QR code.');
        setPngUrl('');
        setSvgMarkup('');
      });
    return () => { cancelled = true; };
  }, [open, url, theme, includeBrandMark, renderKey]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const slug = (title || 'a-year-of-us').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50) || 'keepsake';

  const downloadPng = () => {
    if (!pngUrl) return;
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = `${slug}-qr.png`;
    a.click();
    notify?.('QR code PNG downloaded.');
  };

  const downloadSvg = () => {
    if (!svgMarkup) return;
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = `${slug}-qr.svg`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
    notify?.('QR code SVG downloaded.');
  };

  const printSheet = () => {
    if (!svgMarkup) return;
    const html = buildPrintableQrSheetHtml({ title, subtitle, recipient, url, qrSvg: svgMarkup });
    if (printHtmlDocument(html)) notify?.('Printable QR keepsake card opened.');
    else notify?.('Could not open print preview in this browser.');
  };

  const copyLink = async () => {
    const res = await copyTextSafely(url);
    if (res.ok) {
      setCopied(true);
      notify?.('Share link copied to clipboard.');
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      notify?.(res.error || 'Could not copy link automatically. Copy it from the field below.');
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={`QR Code for ${title}`} onClick={onClose}>
      <div className="modal-card qr-modal-card" onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <span className="eyebrow-small"><QrCode size={12} /> SCANNABLE QR CODE</span>
            <h3>{title}</h3>
            {recipient && <small>Prepared for {recipient}</small>}
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close QR code modal">
            <X size={18} />
          </button>
        </div>

        <div className="qr-modal-controls">
          <div className="qr-theme-picker" role="group" aria-label="QR colour theme">
            <button type="button" className={theme === 'editorial' ? 'selected' : ''} onClick={() => setTheme('editorial')}>Evergreen</button>
            <button type="button" className={theme === 'light' ? 'selected' : ''} onClick={() => setTheme('light')}>Classic Light</button>
            <button type="button" className={theme === 'dark' ? 'selected' : ''} onClick={() => setTheme('dark')}>Midnight Dark</button>
          </div>
          <label className="qr-brand-toggle">
            <input type="checkbox" checked={includeBrandMark} onChange={e => setIncludeBrandMark(e.target.checked)} />
            Center emblem (Error Correction H)
          </label>
        </div>

        <div className="qr-preview-stage">
          {error ? (
            <p className="qr-error">{error}</p>
          ) : pngUrl ? (
            <img src={pngUrl} alt={`Scannable QR code for ${title}`} className="qr-preview-img" />
          ) : (
            <div className="qr-loading">Generating high-contrast QR…</div>
          )}
        </div>

        <div className="qr-link-box">
          <input type="text" readOnly value={url} aria-label="Share URL encoded in QR code" />
          <button type="button" className="btn btn-outline" onClick={() => void copyLink()}>
            {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        <div className="qr-action-row">
          <button type="button" className="btn btn-dark" onClick={downloadPng} disabled={!pngUrl}>
            <Download size={14} /> PNG
          </button>
          <button type="button" className="btn btn-outline" onClick={downloadSvg} disabled={!svgMarkup}>
            <Download size={14} /> SVG
          </button>
          <button type="button" className="btn btn-outline" onClick={printSheet} disabled={!svgMarkup}>
            <Printer size={14} /> Print card
          </button>
          <button type="button" className="btn btn-outline" onClick={() => setRenderKey(k => k + 1)} aria-label="Regenerate QR code">
            <RefreshCw size={14} />
          </button>
        </div>
        <p className="field-hint">Generated locally with high contrast and standard quiet zones for reliable phone scanning.</p>
      </div>
    </div>
  );
}
