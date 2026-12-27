import { useRef, useState } from 'react';
import {
  AlertCircle, Check, CheckCircle2, Copy, Download, ExternalLink, Info, Pause, Play,
  ShieldCheck, Sliders, Sparkles, Trash2, Upload, Wand2
} from 'lucide-react';
import type { AudioAsset } from '../types/soundStudio';
import {
  ACE_STEP_FREE_PROVIDER,
  ACE_STEP_PROMPT_TEMPLATES,
  SELF_HOSTED_OPENSOURCE_PROVIDER,
} from '../lib/sound/aiMusicProvider';
import { formatDurationTime } from '../lib/sound/audioMetadataService';
import { importAiGeneratedAudioFile } from '../lib/sound/audioLibraryService';
import { getMediaBlob } from '../lib/mediaStore';
import { trackUsageEvent } from '../lib/usageTracker';

type Props = {
  aiAssets: AudioAsset[];
  playingId: string | null;
  isPlaying: boolean;
  onAssetImported: (asset: AudioAsset) => void;
  onPlayAsset: (asset: AudioAsset) => void;
  onDeleteAsset: (asset: AudioAsset) => void;
  onApplyToWrapped: (asset: AudioAsset) => void;
  onEditInAudioStudio: (assetId: string) => void;
  notify: (message: string) => void;
};

export default function AiMusicImportPanel({
  aiAssets,
  playingId,
  isPlaying,
  onAssetImported,
  onPlayAsset,
  onDeleteAsset,
  onApplyToWrapped,
  onEditInAudioStudio,
  notify,
}: Props) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [generationModel, setGenerationModel] = useState(ACE_STEP_FREE_PROVIDER.modelName);
  const [generationDate, setGenerationDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [commercialAuthorised, setCommercialAuthorised] = useState(false);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleCopyPrompt = async (templateId: string, prompt: string, label: string) => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopiedId(templateId);
      notify(`Copied "${label}" prompt for ACE-Step 1.5.`);
      window.setTimeout(() => setCopiedId(prev => (prev === templateId ? null : prev)), 2000);
    } catch {
      notify('Could not copy automatically — select and copy the prompt text directly.');
    }
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const asset = await importAiGeneratedAudioFile({
        file,
        title: title.trim() || undefined,
        generationModel: generationModel.trim() || 'ACE-Step 1.5',
        generationDate: generationDate || new Date().toISOString().slice(0, 10),
        generationProvider: 'ACE Music Free Web Generator',
        generationTermsUrl: ACE_STEP_FREE_PROVIDER.termsUrl,
        commercialAuthorised,
        userRightsConfirmed: rightsConfirmed,
        notes: notes.trim() || undefined,
      });
      onAssetImported(asset);
      trackUsageEvent('aiTracksImported');
      setTitle('');
      setNotes('');
      setCommercialAuthorised(false);
      setRightsConfirmed(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      notify(`Imported AI track "${asset.title}" privately to IndexedDB (${formatDurationTime(asset.durationSec)}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import AI audio file.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadAsset = async (asset: AudioAsset) => {
    if (!asset.mediaBlobId) return;
    const blob = await getMediaBlob(asset.mediaBlobId);
    if (!blob) {
      notify('Local audio blob is no longer cached on this device.');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = asset.fileName;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  return (
    <div className="sound-section">
      {/* Honest Free External Generation Workflow */}
      <div className="sound-card-block sound-ai-hero">
        <div className="sound-block-head">
          <div>
            <span className="eyebrow-small">FREE EXTERNAL AI MUSIC WORKFLOW · ZERO PAID API REQUIRED</span>
            <h2><Wand2 size={18} /> Generate Free Soundtracks with ACE-Step 1.5 &amp; Import Locally</h2>
            <p className="sound-meta-line">
              A Year of Us uses a 100% free-first workflow. Compose original music externally on the free ACE Music web generator
              using ACE-Step 1.5, download your MP3 or WAV track, and import it into your private browser library below.
            </p>
          </div>
          <div className="sound-ai-hero-actions">
            <a
              className="btn btn-dark"
              href={ACE_STEP_FREE_PROVIDER.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open ACE Music Free Generator <ExternalLink size={14} />
            </a>
            {ACE_STEP_FREE_PROVIDER.termsUrl && (
              <a
                className="btn btn-outline"
                href={ACE_STEP_FREE_PROVIDER.termsUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Review ACE Terms <ExternalLink size={13} />
              </a>
            )}
          </div>
        </div>

        <ol className="sound-ai-steps">
          <li><strong>1. Copy a prompt:</strong> Pick one of the 10 storytelling prompts below tailored to your Wrapped mood.</li>
          <li><strong>2. Generate externally for free:</strong> Paste the prompt into ACE Music&apos;s free web generator (ACE-Step 1.5).</li>
          <li><strong>3. Download MP3 or WAV:</strong> Save your generated instrumental locally to your device.</li>
          <li><strong>4. Import &amp; record provenance:</strong> Import the file below to preview, trim in Audio Studio, and attach to Wrapped stories.</li>
        </ol>

        <p className="sound-rights-banner">
          <Info size={14} />
          <span>
            <strong>Transparency notice:</strong> ACE-Step 1.5 runs externally on ACE Music&apos;s free web site —
            A Year of Us does not scrape ACE Music, does not use the paid ACE developer API, and does not claim direct in-app AI generation.
            AI-generated audio does not guarantee copyright ownership, exclusivity, or universal rights clearance.
          </span>
        </p>
      </div>

      {/* 10 Ready-Made Story Prompt Templates */}
      <div className="sound-card-block">
        <div className="sound-block-head">
          <div>
            <span className="eyebrow-small">READY-MADE ACE-STEP 1.5 STORYTELLING PROMPTS ({ACE_STEP_PROMPT_TEMPLATES.length})</span>
            <h2>Prompt Templates for Annual Recaps &amp; Personal Stories</h2>
          </div>
        </div>

        <div className="sound-prompt-grid">
          {ACE_STEP_PROMPT_TEMPLATES.map(tpl => {
            const isCopied = copiedId === tpl.id;
            return (
              <article key={tpl.id} className="sound-prompt-card">
                <div className="sound-prompt-head">
                  <div>
                    <strong>{tpl.label}</strong>
                    <span className="sound-meta-line">{tpl.genre} · {tpl.bpmHint}</span>
                  </div>
                  <button
                    type="button"
                    className={`btn ${isCopied ? 'btn-dark' : 'btn-outline'} sound-copy-btn`}
                    onClick={() => void handleCopyPrompt(tpl.id, tpl.prompt, tpl.label)}
                  >
                    {isCopied ? <><Check size={13} /> Copied</> : <><Copy size={13} /> Copy</>}
                  </button>
                </div>
                <p className="sound-prompt-body">{tpl.prompt}</p>
              </article>
            );
          })}
        </div>
      </div>

      {/* Local Import Form with Provenance & Licensing Metadata */}
      <div className="sound-import-card">
        <div>
          <span className="eyebrow-small">PRIVATE LOCAL IMPORT · INDEXEDDB</span>
          <h2>Import Downloaded AI Soundtrack (MP3 / WAV)</h2>
          <p>
            Record the model name, generation date, and terms status so your audio library keeps clean provenance metadata for story exports.
          </p>
        </div>

        <div className="sound-import-grid sound-ai-import-grid">
          <label>
            Track title (optional)
            <input
              type="text"
              maxLength={120}
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="e.g. Our Lagos Year Theme"
            />
          </label>
          <label>
            Generation model
            <input
              type="text"
              maxLength={80}
              value={generationModel}
              onChange={e => setGenerationModel(e.target.value)}
              placeholder="ACE-Step 1.5"
            />
          </label>
          <label>
            Generation date
            <input
              type="date"
              value={generationDate}
              onChange={e => setGenerationDate(e.target.value)}
            />
          </label>
          <label>
            Prompt / notes (optional)
            <input
              type="text"
              maxLength={240}
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Optional prompt summary or chapter note"
            />
          </label>
        </div>

        <div className="sound-ai-checks">
          <label className="sound-rights-checkbox">
            <input
              type="checkbox"
              checked={commercialAuthorised}
              onChange={e => setCommercialAuthorised(e.target.checked)}
            />
            <span>
              This output was generated under ACE-Step 1.5&apos;s free commercial-use terms.
              <small>
                Only check this if your downloaded output is covered by the provider&apos;s published commercial-use terms.
              </small>
            </span>
          </label>

          <label className="sound-rights-checkbox">
            <input
              type="checkbox"
              checked={rightsConfirmed}
              onChange={e => setRightsConfirmed(e.target.checked)}
            />
            <span>
              I confirm I downloaded this AI soundtrack myself and hold permission to use it in my A Year of Us stories.
              <small>
                Required before attaching to Wrapped stories or video exports. AI-generated outputs do not guarantee copyright exclusivity.
              </small>
            </span>
          </label>
        </div>

        {error && (
          <p className="sound-notice sound-notice-warn"><AlertCircle size={15} /> {error}</p>
        )}

        <div className="sound-import-actions">
          <button
            type="button"
            className="btn btn-dark"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={15} /> {busy ? 'Verifying audio signature…' : 'Import AI MP3 / WAV File'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/x-m4a,audio/flac,.mp3,.wav,.m4a,.ogg,.flac"
            hidden
            onChange={e => void handleImportFile(e.target.files?.[0])}
          />
          <span className="sound-meta-line">Stored privately in browser IndexedDB · Zero paid cloud storage required</span>
        </div>
      </div>

      {/* Imported AI Soundtracks List */}
      <div className="sound-card-block">
        <div className="sound-block-head">
          <div>
            <span className="eyebrow-small">IMPORTED AI SOUNDTRACKS ({aiAssets.length})</span>
            <h2>Your Local AI Music Collection</h2>
          </div>
        </div>

        {aiAssets.length === 0 ? (
          <div className="sound-unavailable-box">
            <Wand2 size={18} />
            <div>
              <strong>No AI-generated soundtracks imported yet</strong>
              <p>Copy a prompt above, generate a free track on ACE Music with ACE-Step 1.5, then import the MP3 or WAV here.</p>
            </div>
          </div>
        ) : (
          <div className="sound-track-list">
            {aiAssets.map(asset => {
              const playing = playingId === asset.id && isPlaying;
              return (
                <article key={asset.id} className={`sound-track-row ${playing ? 'is-playing' : ''}`}>
                  <button
                    type="button"
                    className="sound-play-circle"
                    onClick={() => onPlayAsset(asset)}
                    aria-label={playing ? `Pause ${asset.title}` : `Play ${asset.title}`}
                  >
                    {playing ? <Pause size={16} /> : <Play size={16} />}
                  </button>

                  <div className="sound-track-info">
                    <strong>{asset.title}</strong>
                    <p className="sound-meta-line">
                      {asset.generationModel || 'ACE-Step 1.5'} · Generated {asset.generationDate || asset.createdAt.slice(0, 10)} ·{' '}
                      <span className="sound-time-num">{formatDurationTime(asset.durationSec)}</span> · {(asset.sizeBytes / 1024 / 1024).toFixed(2)} MB
                    </p>
                    <p className="sound-rights-line">
                      <ShieldCheck size={13} />{' '}
                      {asset.commercialAuthorised
                        ? 'ACE-Step free commercial terms recorded'
                        : 'Personal use recorded'}{' '}
                      · {asset.userRightsConfirmed ? 'Approved for Wrapped & export' : 'Confirm rights in My Audio before export'}
                    </p>
                  </div>

                  <div className="sound-track-actions">
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => onEditInAudioStudio(asset.id)}
                    >
                      <Sliders size={14} /> Trim
                    </button>
                    <button
                      type="button"
                      className="sound-icon-btn"
                      onClick={() => void handleDownloadAsset(asset)}
                      aria-label={`Download ${asset.title}`}
                      title="Download local copy"
                    >
                      <Download size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-dark"
                      disabled={!asset.userRightsConfirmed}
                      onClick={() => onApplyToWrapped(asset)}
                    >
                      <Sparkles size={14} /> Use in Wrapped
                    </button>
                    <button
                      type="button"
                      className="sound-icon-btn"
                      onClick={() => onDeleteAsset(asset)}
                      aria-label={`Delete ${asset.title}`}
                      title="Delete AI audio"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Optional Self-Hosted Open-Source Provider Slot (Disabled by Default) */}
      <div className="sound-card-block sound-provider-slot">
        <div className="sound-block-head">
          <div>
            <span className="eyebrow-small">OPTIONAL FUTURE PROVIDER · DISABLED BY DEFAULT</span>
            <h3>{SELF_HOSTED_OPENSOURCE_PROVIDER.name}</h3>
            <p className="sound-meta-line">{SELF_HOSTED_OPENSOURCE_PROVIDER.summary}</p>
          </div>
          <span className="sound-status-tag">Disabled by default</span>
        </div>
        {SELF_HOSTED_OPENSOURCE_PROVIDER.prerequisites && (
          <ul className="sound-prereq-list">
            {SELF_HOSTED_OPENSOURCE_PROVIDER.prerequisites.map(item => (
              <li key={item}><CheckCircle2 size={13} /> {item}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
