import { useEffect, useState } from 'react';
import { AlertCircle, Check, RefreshCw, RotateCcw, Sparkles, X } from 'lucide-react';
import {
  FALLBACK_AI_TASKS, FALLBACK_AI_TONES, fetchAiStoryStatus, requestAiStorySuggestions,
  type AiStatus, type AiSuggestionItem
} from '../lib/aiStoryClient';

type FieldOption = {
  id: string;
  label: string;
  value: string;
};

type Props = {
  fields: FieldOption[];
  context?: {
    title?: string;
    ownerName?: string;
    recipient?: string;
    year?: number;
    people?: string[];
    sceneTitles?: string[];
  };
  onApply: (fieldId: string, newText: string) => void;
  notify: (message: string) => void;
};

export default function AiStoryAssistant({ fields, context, onApply, notify }: Props) {
  const [status, setStatus] = useState<AiStatus>({
    configured: false,
    provider: 'gemini',
    model: 'gemini-helium',
    tasks: FALLBACK_AI_TASKS,
    tones: FALLBACK_AI_TONES,
  });
  const [task, setTask] = useState(FALLBACK_AI_TASKS[0].id);
  const [tone, setTone] = useState('warm');
  const [targetFieldId, setTargetFieldId] = useState(fields[0]?.id || 'intro');
  const [draftInput, setDraftInput] = useState(fields[0]?.value || '');
  const [consentGranted, setConsentGranted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [suggestions, setSuggestions] = useState<AiSuggestionItem[]>([]);
  const [editableTexts, setEditableTexts] = useState<Record<number, string>>({});
  const [disclaimer, setDisclaimer] = useState('');
  const [previousValues, setPreviousValues] = useState<Record<string, string>>({});

  useEffect(() => {
    fetchAiStoryStatus().then(setStatus).catch(() => {});
  }, []);

  const currentField = fields.find(f => f.id === targetFieldId) || fields[0];

  const handleFieldChange = (id: string) => {
    setTargetFieldId(id);
    const next = fields.find(f => f.id === id);
    if (next) setDraftInput(next.value);
  };

  const generate = async () => {
    if (!consentGranted) {
      setError('Please check the consent box first to send your selected notes to the AI storytelling assistant.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await requestAiStorySuggestions({
        task,
        tone,
        sourceText: draftInput.trim() || currentField?.value || '',
        context,
        consentGranted: true,
      });
      setSuggestions(res.suggestions);
      const edits: Record<number, string> = {};
      res.suggestions.forEach((s, idx) => { edits[idx] = s.text; });
      setEditableTexts(edits);
      setDisclaimer(res.disclaimer);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not generate suggestions.';
      setError(msg);
      notify(msg);
    } finally {
      setBusy(false);
    }
  };

  const acceptSuggestion = (idx: number) => {
    if (!currentField) return;
    const text = (editableTexts[idx] ?? suggestions[idx]?.text ?? '').trim();
    if (!text) return;
    setPreviousValues(prev => ({ ...prev, [currentField.id]: currentField.value }));
    onApply(currentField.id, text);
    setDraftInput(text);
    notify(`Applied AI-assisted suggestion to “${currentField.label}”. You can restore your original wording anytime.`);
  };

  const restoreOriginal = () => {
    if (!currentField || !(currentField.id in previousValues)) return;
    const original = previousValues[currentField.id];
    onApply(currentField.id, original);
    setDraftInput(original);
    notify(`Restored your original wording for “${currentField.label}”.`);
  };

  return (
    <div className="ai-story-assistant">
      <div className="ai-assistant-head">
        <div>
          <span className="eyebrow-small"><Sparkles size={12} /> OPTIONAL WRITING PARTNER</span>
          <h3>AI-Assisted Storytelling</h3>
          <p>Refine your own words across 15 storytelling tasks and 10 tones. The assistant only works with text you explicitly submit and is instructed never to invent memories, dates, or statistics.</p>
        </div>
        <span className={`ai-config-pill ${status.configured ? 'ready' : 'unconfigured'}`}>
          {status.configured ? `Connected (${status.provider})` : 'Manual mode · Server AI key not set'}
        </span>
      </div>

      {!status.configured && (
        <div className="ai-unconfigured-note">
          <AlertCircle size={15} />
          <span>AI generation requires <code>GEMINI_API_KEY</code> configured on the server. All manual writing, editing, and publishing tools remain 100% available.</span>
        </div>
      )}

      <div className="ai-controls-grid">
        <label>
          Target section
          <select value={targetFieldId} onChange={e => handleFieldChange(e.target.value)}>
            {fields.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
        </label>
        <label>
          Storytelling task (15 options)
          <select value={task} onChange={e => setTask(e.target.value)}>
            {status.tasks.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>
        <label>
          Writing tone (10 options)
          <select value={tone} onChange={e => setTone(e.target.value)}>
            {status.tones.map(t => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
          </select>
        </label>
      </div>

      <label className="ai-source-label">
        Your real notes or draft (never auto-sent without clicking Generate)
        <textarea
          rows={3}
          value={draftInput}
          maxLength={6000}
          placeholder="Paste or type your own notes, moments, or draft text here…"
          onChange={e => setDraftInput(e.target.value)}
        />
      </label>

      <label className="ai-consent-box">
        <input type="checkbox" checked={consentGranted} onChange={e => setConsentGranted(e.target.checked)} />
        <span>I consent to sending only the text in this box (plus the story title, tone, and listed names) to the server’s AI storytelling service. Photos, videos, and other private workspace entries are never sent.</span>
      </label>

      <div className="ai-action-row">
        <button type="button" className="wrapped-primary compact" disabled={busy || !consentGranted} onClick={() => void generate()}>
          <Sparkles size={14} /> {busy ? 'Drafting options…' : suggestions.length ? 'Regenerate options' : 'Generate 3 suggestions'}
        </button>
        {currentField && currentField.id in previousValues && (
          <button type="button" className="wrapped-outline compact" onClick={restoreOriginal}>
            <RotateCcw size={14} /> Restore my original text
          </button>
        )}
        {suggestions.length > 0 && (
          <button type="button" className="wrapped-outline compact" onClick={() => setSuggestions([])}>
            <X size={14} /> Clear suggestions
          </button>
        )}
      </div>

      {error && <p className="ai-error-msg"><AlertCircle size={14} /> {error}</p>}

      {suggestions.length > 0 && (
        <div className="ai-results-section">
          <div className="ai-comparison-banner">
            <strong>AI-assisted suggestions</strong>
            <small>{disclaimer}</small>
          </div>
          {currentField?.value && (
            <div className="ai-original-preview">
              <span>Your current “{currentField.label}”:</span>
              <p>{currentField.value}</p>
            </div>
          )}
          <div className="ai-suggestions-grid">
            {suggestions.map((item, idx) => (
              <article key={`${item.label}-${idx}`} className="ai-suggestion-card">
                <div className="ai-suggestion-head">
                  <strong>{item.label}</strong>
                  <span>AI Suggestion</span>
                </div>
                <textarea
                  rows={4}
                  value={editableTexts[idx] ?? item.text}
                  onChange={e => setEditableTexts(prev => ({ ...prev, [idx]: e.target.value }))}
                  aria-label={`Edit AI suggestion ${idx + 1}`}
                />
                {item.rationale && <small>{item.rationale}</small>}
                <div className="ai-suggestion-actions">
                  <button type="button" className="wrapped-primary compact" onClick={() => acceptSuggestion(idx)}>
                    <Check size={13} /> Accept & apply
                  </button>
                  <button
                    type="button"
                    className="wrapped-outline compact"
                    onClick={() => setSuggestions(prev => prev.filter((_, i) => i !== idx))}
                  >
                    <X size={13} /> Dismiss
                  </button>
                </div>
              </article>
            ))}
          </div>
          <button type="button" className="wrapped-outline compact" disabled={busy} onClick={() => void generate()}>
            <RefreshCw size={13} /> Try another set
          </button>
        </div>
      )}
    </div>
  );
}
