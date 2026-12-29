import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle, CheckCircle2, Download, Pause, Play, Save, Scissors, ShieldCheck,
  Sliders, Sparkles, Square, Trash2, Volume2, Waves
} from 'lucide-react';
import type { AudioAsset } from '../types/soundStudio';
import { LICENSED_MUSIC_CATALOGUE, getLicensedTrackById } from '../lib/sound/licensedAudioService';
import { getSynthesizedAudioUrl, hasSynthPreset } from '../lib/sound/audioSynthEngine';
import { getMediaBlob } from '../lib/mediaStore';
import { formatDurationTime } from '../lib/sound/audioMetadataService';
import { exportTrimmedAudioBlob } from '../lib/sound/localVideoAudioExtractor';
import {
  AMBIENT_SOUNDSCAPE_TEMPLATES,
  PROCEDURAL_SFX_TEMPLATES,
  buildAmbientSoundscapeBlob,
  buildProceduralSfxBlob,
  type AmbientLoopKind,
  type ProceduralSfxKind,
} from '../lib/sound/proceduralSfxGenerator';
import { saveAmbientSoundscapeAsset, saveProceduralSfxAsset, saveTrimmedAudioAsset } from '../lib/sound/audioLibraryService';
import { trackUsageEvent } from '../lib/usageTracker';

type Props = {
  userAudioAssets: AudioAsset[];
  initialSelectedId?: string;
  onAssetCreated: (asset: AudioAsset) => void;
  onDeleteAsset: (asset: AudioAsset) => void;
  onApplyEditedToWrapped: (params: {
    source: 'licensed-catalogue' | 'user-local' | 'ai-imported' | 'extracted-local' | 'original-sound' | 'acquired-open-licence';
    id: string;
    trimStartSec: number;
    trimEndSec: number;
    startOffsetSec: number;
    volume: number;
    fadeInSec: number;
    fadeOutSec: number;
  }) => void;
  notify: (message: string) => void;
};

interface EditableSourceOption {
  id: string;
  label: string;
  group: 'Licensed Studio Music' | 'My Local / AI / Extracted Audio';
  source: 'licensed-catalogue' | 'user-local' | 'ai-imported' | 'extracted-local' | 'original-sound' | 'acquired-open-licence';
  durationSec: number;
  synthPresetId?: string;
  mediaBlobId?: string;
  rightsConfirmed: boolean;
}

export default function AudioStudioPanel({
  userAudioAssets,
  initialSelectedId,
  onAssetCreated,
  onDeleteAsset,
  onApplyEditedToWrapped,
  notify,
}: Props) {
  const editableOptions = useMemo<EditableSourceOption[]>(() => {
    const licensed: EditableSourceOption[] = LICENSED_MUSIC_CATALOGUE.map(t => ({
      id: t.id,
      label: `${t.title} — ${t.genre} (${formatDurationTime(t.durationSec)})`,
      group: 'Licensed Studio Music',
      source: 'licensed-catalogue',
      durationSec: t.durationSec,
      synthPresetId: t.synthPresetId,
      rightsConfirmed: true,
    }));
    const local: EditableSourceOption[] = userAudioAssets
      .filter(a => a.licence?.rights?.modificationPermitted !== false && a.licenceCode !== 'CC-BY-ND')
      .map(a => ({
        id: a.id,
        label: `${a.title} · ${a.originLabel || 'Local Audio'} (${formatDurationTime(a.durationSec)})`,
        group: 'My Local / AI / Extracted Audio',
        source: a.source,
        durationSec: Math.max(0.5, a.durationSec || 5),
        mediaBlobId: a.mediaBlobId,
        rightsConfirmed: a.userRightsConfirmed || a.source === 'original-sound',
      }));
    return [...local, ...licensed];
  }, [userAudioAssets]);

  const [selectedId, setSelectedId] = useState<string>(
    initialSelectedId || editableOptions[0]?.id || LICENSED_MUSIC_CATALOGUE[0]?.id || ''
  );

  useEffect(() => {
    if (initialSelectedId && editableOptions.some(o => o.id === initialSelectedId)) {
      setSelectedId(initialSelectedId);
    }
  }, [initialSelectedId, editableOptions]);

  const activeSource = useMemo(
    () => editableOptions.find(o => o.id === selectedId) || editableOptions[0],
    [editableOptions, selectedId]
  );

  // Track editor state
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(activeSource?.durationSec || 20);
  const [startOffset, setStartOffset] = useState(0);
  const [volume, setVolume] = useState(0.82);
  const [fadeIn, setFadeIn] = useState(0.8);
  const [fadeOut, setFadeOut] = useState(1.2);
  const [playhead, setPlayhead] = useState(0);
  const [editorPlaying, setEditorPlaying] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [editorError, setEditorError] = useState('');

  const editorAudioRef = useRef<HTMLAudioElement | null>(null);
  const editorUrlRef = useRef<string | null>(null);

  // Procedural SFX generator state (24 profiles)
  const [sfxCategory, setSfxCategory] = useState<string>('All');
  const [sfxKind, setSfxKind] = useState<ProceduralSfxKind>('soft-opening-chime');
  const activeSfxTemplate = useMemo(
    () => PROCEDURAL_SFX_TEMPLATES.find(t => t.id === sfxKind) || PROCEDURAL_SFX_TEMPLATES[0],
    [sfxKind]
  );
  const sfxCategories = useMemo(
    () => ['All', ...Array.from(new Set(PROCEDURAL_SFX_TEMPLATES.map(t => t.category)))],
    []
  );
  const filteredSfxTemplates = useMemo(
    () => sfxCategory === 'All' ? PROCEDURAL_SFX_TEMPLATES : PROCEDURAL_SFX_TEMPLATES.filter(t => t.category === sfxCategory),
    [sfxCategory]
  );
  const [sfxTitle, setSfxTitle] = useState('');
  const [sfxDuration, setSfxDuration] = useState(activeSfxTemplate.defaultDurationSec);
  const [sfxIntensity, setSfxIntensity] = useState(activeSfxTemplate.defaultIntensity);
  const [sfxVolume, setSfxVolume] = useState(activeSfxTemplate.defaultVolume);
  const [sfxVariation, setSfxVariation] = useState(0);
  const [sfxFadeIn, setSfxFadeIn] = useState(activeSfxTemplate.defaultFadeInSec);
  const [sfxFadeOut, setSfxFadeOut] = useState(activeSfxTemplate.defaultFadeOutSec);
  const [sfxPitch, setSfxPitch] = useState(0);
  const [sfxSaving, setSfxSaving] = useState(false);

  // Seamless looping ambient soundscape generator (30–120s)
  const [ambKind, setAmbKind] = useState<AmbientLoopKind>('warm-evening-pad');
  const [ambDuration, setAmbDuration] = useState(45);
  const [ambIntensity, setAmbIntensity] = useState(0.5);
  const [ambVolume, setAmbVolume] = useState(0.7);
  const [ambTitle, setAmbTitle] = useState('');
  const [ambSaving, setAmbSaving] = useState(false);
  const sfxPreviewAudioRef = useRef<HTMLAudioElement | null>(null);
  const sfxPreviewUrlRef = useRef<string | null>(null);

  const savedProceduralSfx = useMemo(
    () => userAudioAssets.filter(a => a.source === 'original-sound'),
    [userAudioAssets]
  );

  // Sync trim defaults when active source changes
  useEffect(() => {
    if (!activeSource) return;
    stopEditorPlayback();
    const dur = Math.max(0.5, activeSource.durationSec);
    setTrimStart(0);
    setTrimEnd(dur);
    setPlayhead(0);
    setFadeIn(Math.min(0.8, dur / 4));
    setFadeOut(Math.min(1.2, dur / 4));
    setEditorError('');
  }, [activeSource?.id]);

  useEffect(() => {
    return () => {
      stopEditorPlayback();
      if (sfxPreviewAudioRef.current) {
        sfxPreviewAudioRef.current.pause();
      }
      if (sfxPreviewUrlRef.current) {
        URL.revokeObjectURL(sfxPreviewUrlRef.current);
      }
    };
  }, []);

  const stopEditorPlayback = () => {
    if (editorAudioRef.current) {
      editorAudioRef.current.pause();
      editorAudioRef.current.currentTime = trimStart;
    }
    setEditorPlaying(false);
    setPlayhead(trimStart);
  };

  const resolveSourceBlob = async (option: EditableSourceOption): Promise<Blob> => {
    if (option.mediaBlobId) {
      const blob = await getMediaBlob(option.mediaBlobId);
      if (!blob) throw new Error('This local audio file is no longer stored in IndexedDB.');
      return blob;
    }
    if (option.synthPresetId && hasSynthPreset(option.synthPresetId)) {
      const url = getSynthesizedAudioUrl(option.synthPresetId);
      const res = await fetch(url);
      return await res.blob();
    }
    throw new Error('No playable audio source available for editing.');
  };

  const handleToggleEditorPlay = async () => {
    if (!activeSource) return;
    setEditorError('');

    if (editorPlaying && editorAudioRef.current) {
      editorAudioRef.current.pause();
      setEditorPlaying(false);
      return;
    }

    try {
      const blob = await resolveSourceBlob(activeSource);
      if (editorUrlRef.current) {
        URL.revokeObjectURL(editorUrlRef.current);
      }
      const url = URL.createObjectURL(blob);
      editorUrlRef.current = url;

      if (!editorAudioRef.current) {
        editorAudioRef.current = new Audio();
      }
      const el = editorAudioRef.current;
      el.src = url;
      el.currentTime = Math.max(trimStart, Math.min(trimEnd - 0.1, playhead >= trimStart && playhead < trimEnd ? playhead : trimStart));
      el.volume = volume;

      el.ontimeupdate = () => {
        const cur = el.currentTime;
        setPlayhead(cur);
        // Apply live fade-in / fade-out envelope during preview
        let gain = volume;
        if (fadeIn > 0 && cur - trimStart < fadeIn) {
          gain *= Math.max(0.05, (cur - trimStart) / fadeIn);
        }
        if (fadeOut > 0 && trimEnd - cur < fadeOut) {
          gain *= Math.max(0.05, (trimEnd - cur) / fadeOut);
        }
        el.volume = Math.max(0, Math.min(1, gain));

        if (cur >= trimEnd) {
          el.pause();
          el.currentTime = trimStart;
          setEditorPlaying(false);
          setPlayhead(trimStart);
        }
      };

      el.onended = () => {
        setEditorPlaying(false);
        setPlayhead(trimStart);
      };

      await el.play();
      setEditorPlaying(true);
    } catch (err) {
      setEditorError(err instanceof Error ? err.message : 'Unable to preview audio track.');
      setEditorPlaying(false);
    }
  };

  const handleTimelineSeek = (newTime: number) => {
    const clamped = Math.max(0, Math.min(activeSource?.durationSec || 1, newTime));
    setPlayhead(clamped);
    if (editorAudioRef.current) {
      editorAudioRef.current.currentTime = clamped;
    }
  };

  const handleExportTrimmedWav = async (saveToLibrary: boolean) => {
    if (!activeSource) return;
    setExportBusy(true);
    setEditorError('');
    try {
      const sourceBlob = await resolveSourceBlob(activeSource);
      const encoded = await exportTrimmedAudioBlob({
        sourceBlob,
        trimStartSec: trimStart,
        trimEndSec: trimEnd,
        volume,
        fadeInSec: fadeIn,
        fadeOutSec: fadeOut,
      });

      const baseTitle = activeSource.source === 'licensed-catalogue'
        ? (getLicensedTrackById(activeSource.id)?.title || 'Licensed Track')
        : (userAudioAssets.find(a => a.id === activeSource.id)?.title || 'Audio Edit');
      const editedTitle = `${baseTitle} (Trimmed ${trimStart.toFixed(1)}s-${trimEnd.toFixed(1)}s)`;

      if (saveToLibrary) {
        const saved = await saveTrimmedAudioAsset({
          blob: encoded.blob,
          title: editedTitle,
          sourceLabel: activeSource.group,
          durationSec: encoded.durationSec,
          sampleRate: encoded.sampleRate,
          channels: encoded.channels,
          userRightsConfirmed: activeSource.rightsConfirmed,
        });
        onAssetCreated(saved);
        notify(`Saved trimmed WAV "${saved.title}" to My Audio (${formatDurationTime(saved.durationSec)}).`);
      } else {
        const url = URL.createObjectURL(encoded.blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${editedTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 56)}.wav`;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 2500);
        notify(`Exported trimmed stereo WAV (${formatDurationTime(encoded.durationSec)}) via Web Worker.`);
      }
    } catch (err) {
      setEditorError(err instanceof Error ? err.message : 'WAV export failed.');
    } finally {
      setExportBusy(false);
    }
  };

  const handleSelectSfxTemplate = (kind: ProceduralSfxKind) => {
    setSfxKind(kind);
    const tpl = PROCEDURAL_SFX_TEMPLATES.find(t => t.id === kind);
    if (tpl) {
      setSfxDuration(tpl.defaultDurationSec);
      setSfxIntensity(tpl.defaultIntensity);
      setSfxVolume(tpl.defaultVolume);
      setSfxFadeIn(tpl.defaultFadeInSec);
      setSfxFadeOut(tpl.defaultFadeOutSec);
      setSfxPitch(0);
    }
  };

  const currentSfxConfig = () => ({
    kind: sfxKind,
    title: sfxTitle.trim() || undefined,
    durationSec: sfxDuration,
    intensity: sfxIntensity,
    volume: sfxVolume,
    variation: sfxVariation,
    fadeInSec: sfxFadeIn,
    fadeOutSec: sfxFadeOut,
    pitchSemitones: sfxPitch,
  });

  const handlePreviewProceduralSfx = async () => {
    try {
      const { blob } = buildProceduralSfxBlob(currentSfxConfig());
      if (sfxPreviewUrlRef.current) URL.revokeObjectURL(sfxPreviewUrlRef.current);
      const url = URL.createObjectURL(blob);
      sfxPreviewUrlRef.current = url;
      if (!sfxPreviewAudioRef.current) sfxPreviewAudioRef.current = new Audio();
      sfxPreviewAudioRef.current.src = url;
      await sfxPreviewAudioRef.current.play();
    } catch {
      notify('Click Preview again to allow browser audio playback.');
    }
  };

  const handleDownloadProceduralSfx = () => {
    const { blob } = buildProceduralSfxBlob(currentSfxConfig());
    const slug = (sfxTitle.trim() || activeSfxTemplate.label).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}.wav`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    notify(`Downloaded original procedural WAV "${slug}.wav".`);
  };

  const handleSaveProceduralSfx = async () => {
    setSfxSaving(true);
    try {
      const asset = await saveProceduralSfxAsset({
        ...currentSfxConfig(),
        title: sfxTitle.trim() || `${activeSfxTemplate.label} (${sfxDuration.toFixed(1)}s)`,
      });
      onAssetCreated(asset);
      trackUsageEvent('proceduralSfxCreated');
      setSfxTitle('');
      notify(`Saved procedural effect "${asset.title}" to your local library.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save procedural sound effect.');
    } finally {
      setSfxSaving(false);
    }
  };

  const activeAmbTpl = AMBIENT_SOUNDSCAPE_TEMPLATES.find(a => a.id === ambKind) || AMBIENT_SOUNDSCAPE_TEMPLATES[0];

  const handlePreviewAmbient = async () => {
    try {
      const { blob } = buildAmbientSoundscapeBlob({
        kind: ambKind,
        durationSec: 30,
        intensity: ambIntensity,
        volume: ambVolume,
      });
      if (sfxPreviewUrlRef.current) URL.revokeObjectURL(sfxPreviewUrlRef.current);
      const url = URL.createObjectURL(blob);
      sfxPreviewUrlRef.current = url;
      if (!sfxPreviewAudioRef.current) sfxPreviewAudioRef.current = new Audio();
      sfxPreviewAudioRef.current.src = url;
      sfxPreviewAudioRef.current.loop = true;
      await sfxPreviewAudioRef.current.play();
      notify(`Previewing seamless loop "${activeAmbTpl.label}" (30s preview).`);
    } catch {
      notify('Click Preview again to allow browser audio playback.');
    }
  };

  const handleSaveAmbient = async () => {
    setAmbSaving(true);
    try {
      const asset = await saveAmbientSoundscapeAsset({
        kind: ambKind,
        title: ambTitle.trim() || `${activeAmbTpl.label} (${ambDuration}s Loop)`,
        durationSec: ambDuration,
        intensity: ambIntensity,
        volume: ambVolume,
      });
      onAssetCreated(asset);
      trackUsageEvent('proceduralSfxCreated');
      setAmbTitle('');
      notify(`Saved seamless ${ambDuration}s ambient soundscape "${asset.title}".`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not generate ambient soundscape.');
    } finally {
      setAmbSaving(false);
    }
  };

  const totalDur = Math.max(0.5, activeSource?.durationSec || 20);
  const trimLeftPct = (trimStart / totalDur) * 100;
  const trimWidthPct = Math.max(2, ((trimEnd - trimStart) / totalDur) * 100);
  const playheadPct = Math.max(0, Math.min(100, (playhead / totalDur) * 100));

  return (
    <div className="sound-section">
      {/* PART A: BROWSER AUDIO TRACK EDITOR */}
      <div className="sound-card-block">
        <div className="sound-block-head">
          <div>
            <span className="eyebrow-small">BROWSER AUDIO STUDIO · WEB AUDIO API + WEB WORKER</span>
            <h2><Scissors size={18} /> Trim, Fade &amp; Shape Story Soundtracks</h2>
            <p className="sound-meta-line">
              Edit any licensed studio composition, AI-imported track, extracted video audio, or personal recording right in your browser.
              Heavy WAV encoding runs in a dedicated Web Worker so playback and scrolling stay responsive.
            </p>
          </div>
        </div>

        <div className="audio-studio-picker">
          <label>
            Select track to edit
            <select
              value={activeSource?.id || ''}
              onChange={e => setSelectedId(e.target.value)}
            >
              {userAudioAssets.length > 0 && (
                <optgroup label="My Local / AI / Extracted Audio">
                  {editableOptions
                    .filter(o => o.group === 'My Local / AI / Extracted Audio')
                    .map(opt => (
                      <option key={opt.id} value={opt.id}>{opt.label}</option>
                    ))}
                </optgroup>
              )}
              <optgroup label="Licensed Studio Music">
                {editableOptions
                  .filter(o => o.group === 'Licensed Studio Music')
                  .map(opt => (
                    <option key={opt.id} value={opt.id}>{opt.label}</option>
                  ))}
              </optgroup>
            </select>
          </label>
        </div>

        {/* Visual Timeline & Transport */}
        <div className="audio-studio-timeline-card">
          <div className="audio-studio-transport">
            <div className="audio-studio-transport-btns">
              <button type="button" className="btn btn-dark" onClick={() => void handleToggleEditorPlay()}>
                {editorPlaying ? <><Pause size={15} /> Pause Preview</> : <><Play size={15} /> Preview Trimmed Range</>}
              </button>
              <button type="button" className="btn btn-outline" onClick={stopEditorPlayback}>
                <Square size={14} /> Stop
              </button>
            </div>
            <div className="audio-studio-readout sound-time-num">
              <span>Playhead: {playhead.toFixed(1)}s</span>
              <span>Selected clip: {(trimEnd - trimStart).toFixed(1)}s / {totalDur.toFixed(1)}s</span>
            </div>
          </div>

          <div
            className="audio-studio-timeline"
            role="slider"
            aria-label="Audio timeline playhead"
            aria-valuemin={0}
            aria-valuemax={totalDur}
            aria-valuenow={Number(playhead.toFixed(1))}
            tabIndex={0}
            onClick={e => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              handleTimelineSeek(ratio * totalDur);
            }}
          >
            <div className="audio-studio-bars" aria-hidden="true">
              {Array.from({ length: 48 }).map((_, i) => {
                const h = 24 + Math.round(Math.abs(Math.sin(i * 0.65 + (activeSource?.id.length || 1)) * 62));
                return <span key={i} style={{ height: `${h}%` }} />;
              })}
            </div>
            <div
              className="audio-studio-trim-window"
              style={{ left: `${trimLeftPct}%`, width: `${trimWidthPct}%` }}
            />
            <div className="audio-studio-playhead" style={{ left: `${playheadPct}%` }} />
          </div>
        </div>

        {/* Precision Sliders */}
        <div className="story-mix-sliders audio-studio-sliders">
          <label>
            <span><Sliders size={13} /> Trim start</span>
            <input
              type="range"
              min={0}
              max={Math.max(0, totalDur - 0.5)}
              step={0.1}
              value={trimStart}
              onChange={e => {
                const val = Number(e.target.value);
                setTrimStart(val);
                if (trimEnd < val + 0.5) setTrimEnd(Math.min(totalDur, val + 0.5));
                if (playhead < val) setPlayhead(val);
              }}
            />
            <small className="sound-time-num">{trimStart.toFixed(1)}s</small>
          </label>

          <label>
            <span><Sliders size={13} /> Trim end</span>
            <input
              type="range"
              min={Math.min(totalDur, trimStart + 0.5)}
              max={totalDur}
              step={0.1}
              value={trimEnd}
              onChange={e => setTrimEnd(Number(e.target.value))}
            />
            <small className="sound-time-num">{trimEnd.toFixed(1)}s</small>
          </label>

          <label>
            <span>Story start offset</span>
            <input
              type="range"
              min={0}
              max={15}
              step={0.5}
              value={startOffset}
              onChange={e => setStartOffset(Number(e.target.value))}
            />
            <small className="sound-time-num">+{startOffset.toFixed(1)}s</small>
          </label>

          <label>
            <span><Volume2 size={13} /> Volume</span>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.02}
              value={volume}
              onChange={e => setVolume(Number(e.target.value))}
            />
            <small className="sound-time-num">{Math.round(volume * 100)}%</small>
          </label>

          <label>
            <span>Fade-in</span>
            <input
              type="range"
              min={0}
              max={Math.min(5, Math.max(0.5, (trimEnd - trimStart) / 2))}
              step={0.1}
              value={fadeIn}
              onChange={e => setFadeIn(Number(e.target.value))}
            />
            <small className="sound-time-num">{fadeIn.toFixed(1)}s</small>
          </label>

          <label>
            <span>Fade-out</span>
            <input
              type="range"
              min={0}
              max={Math.min(5, Math.max(0.5, (trimEnd - trimStart) / 2))}
              step={0.1}
              value={fadeOut}
              onChange={e => setFadeOut(Number(e.target.value))}
            />
            <small className="sound-time-num">{fadeOut.toFixed(1)}s</small>
          </label>
        </div>

        {editorError && (
          <p className="sound-notice sound-notice-warn"><AlertCircle size={15} /> {editorError}</p>
        )}

        <div className="audio-studio-actions">
          <button
            type="button"
            className="btn btn-dark"
            disabled={!activeSource || !activeSource.rightsConfirmed}
            onClick={() => {
              if (!activeSource) return;
              onApplyEditedToWrapped({
                source: activeSource.source,
                id: activeSource.id,
                trimStartSec: trimStart,
                trimEndSec: trimEnd,
                startOffsetSec: startOffset,
                volume,
                fadeInSec: fadeIn,
                fadeOutSec: fadeOut,
              });
            }}
          >
            <Sparkles size={14} /> Apply Edited Track to Wrapped
          </button>

          <button
            type="button"
            className="btn btn-outline"
            disabled={exportBusy || !activeSource}
            onClick={() => void handleExportTrimmedWav(true)}
          >
            <Save size={14} /> {exportBusy ? 'Encoding in Worker…' : 'Save Trimmed Copy to My Audio'}
          </button>

          <button
            type="button"
            className="btn btn-outline"
            disabled={exportBusy || !activeSource}
            onClick={() => void handleExportTrimmedWav(false)}
          >
            <Download size={14} /> Download Trimmed WAV
          </button>
        </div>
      </div>

      {/* PART B: ORIGINAL PROCEDURAL SOUND EFFECTS GENERATOR */}
      <div className="sound-card-block">
        <div className="sound-block-head">
          <div>
            <span className="eyebrow-small">FIRST-PARTY WEB AUDIO DSP · 100% FREE &amp; OFFLINE</span>
            <h2><Waves size={18} /> Original Procedural Sound Effects Generator</h2>
            <p className="sound-meta-line">
              Synthesize custom chimes, transitions, whooshes, pads, and reveal impacts directly in your browser.
              Every generated sound is original first-party audio cleared for your Wrapped stories and video exports.
            </p>
          </div>
        </div>

        <div className="sfx-category-tabs" role="tablist" aria-label="Sound effect categories">
          {sfxCategories.map(cat => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={sfxCategory === cat}
              className={`sound-cat-tab ${sfxCategory === cat ? 'active' : ''}`}
              onClick={() => setSfxCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="sound-sfx-template-grid">
          {filteredSfxTemplates.map(tpl => (
            <button
              key={tpl.id}
              type="button"
              className={`sound-sfx-template-btn ${sfxKind === tpl.id ? 'active' : ''}`}
              onClick={() => handleSelectSfxTemplate(tpl.id)}
            >
              <strong>{tpl.label}</strong>
              <span>{tpl.description}</span>
            </button>
          ))}
        </div>

        <div className="audio-studio-sfx-controls">
          <label className="sfx-name-field">
            Custom effect title (optional)
            <input
              type="text"
              maxLength={90}
              value={sfxTitle}
              onChange={e => setSfxTitle(e.target.value)}
              placeholder={`${activeSfxTemplate.label} (${sfxDuration.toFixed(1)}s)`}
            />
          </label>

          <div className="story-mix-sliders">
            <label>
              <span>Duration</span>
              <input type="range" min={0.3} max={12.0} step={0.1} value={sfxDuration} onChange={e => setSfxDuration(Number(e.target.value))} />
              <small className="sound-time-num">{sfxDuration.toFixed(1)}s</small>
            </label>
            <label>
              <span>Harmonic intensity</span>
              <input type="range" min={0.1} max={1.0} step={0.05} value={sfxIntensity} onChange={e => setSfxIntensity(Number(e.target.value))} />
              <small className="sound-time-num">{Math.round(sfxIntensity * 100)}%</small>
            </label>
            <label>
              <span>Output volume</span>
              <input type="range" min={0.1} max={1.0} step={0.05} value={sfxVolume} onChange={e => setSfxVolume(Number(e.target.value))} />
              <small className="sound-time-num">{Math.round(sfxVolume * 100)}%</small>
            </label>
            <label>
              <span>Variation</span>
              <input type="range" min={0} max={1} step={0.05} value={sfxVariation} onChange={e => setSfxVariation(Number(e.target.value))} />
              <small className="sound-time-num">{Math.round(sfxVariation * 100)}%</small>
            </label>
            <label>
              <span>Pitch shift</span>
              <input type="range" min={-12} max={12} step={1} value={sfxPitch} onChange={e => setSfxPitch(Number(e.target.value))} />
              <small className="sound-time-num">{sfxPitch >= 0 ? `+${sfxPitch}` : sfxPitch} st</small>
            </label>
            <label>
              <span>Fade-in / out</span>
              <div className="sfx-fade-pair">
                <input type="range" aria-label="Effect fade in" min={0} max={1.5} step={0.05} value={sfxFadeIn} onChange={e => setSfxFadeIn(Number(e.target.value))} />
                <input type="range" aria-label="Effect fade out" min={0} max={2.5} step={0.05} value={sfxFadeOut} onChange={e => setSfxFadeOut(Number(e.target.value))} />
              </div>
              <small className="sound-time-num">{sfxFadeIn.toFixed(2)}s / {sfxFadeOut.toFixed(2)}s</small>
            </label>
          </div>

          <div className="audio-studio-actions">
            <button type="button" className="btn btn-dark" onClick={() => void handlePreviewProceduralSfx()}>
              <Play size={14} /> Preview Effect
            </button>
            <button type="button" className="btn btn-outline" disabled={sfxSaving} onClick={() => void handleSaveProceduralSfx()}>
              <CheckCircle2 size={14} /> {sfxSaving ? 'Saving…' : 'Save to Local Library'}
            </button>
            <button type="button" className="btn btn-outline" onClick={handleDownloadProceduralSfx}>
              <Download size={14} /> Download WAV
            </button>
          </div>
        </div>

        {/* Seamless Looping Ambient Soundscape Generator */}
        <div className="ambient-loop-panel">
          <div className="ambient-loop-head">
            <span className="eyebrow-small">SEAMLESS LOOPING AMBIENT SOUNDSCAPES (30–120s)</span>
            <h3>Generate Continuous Story Background Beds</h3>
            <p className="sound-meta-line">Built with an equal-power circular crossfade so the loop wraps without clicks behind long stories.</p>
          </div>
          <div className="sound-sfx-template-grid">
            {AMBIENT_SOUNDSCAPE_TEMPLATES.map(amb => (
              <button
                key={amb.id}
                type="button"
                className={`sound-sfx-template-btn ${ambKind === amb.id ? 'active' : ''}`}
                onClick={() => {
                  setAmbKind(amb.id);
                  setAmbDuration(amb.defaultDurationSec);
                  setAmbIntensity(amb.defaultIntensity);
                }}
              >
                <strong>{amb.label}</strong>
                <span>{amb.description}</span>
              </button>
            ))}
          </div>
          <div className="audio-studio-sfx-controls">
            <label className="sfx-name-field">
              Ambient soundscape title (optional)
              <input
                type="text"
                maxLength={90}
                value={ambTitle}
                onChange={e => setAmbTitle(e.target.value)}
                placeholder={`${activeAmbTpl.label} (${ambDuration}s Loop)`}
              />
            </label>
            <div className="story-mix-sliders">
              <label>
                <span>Loop length</span>
                <input type="range" min={30} max={120} step={5} value={ambDuration} onChange={e => setAmbDuration(Number(e.target.value))} />
                <small className="sound-time-num">{ambDuration}s</small>
              </label>
              <label>
                <span>Texture richness</span>
                <input type="range" min={0.1} max={1.0} step={0.05} value={ambIntensity} onChange={e => setAmbIntensity(Number(e.target.value))} />
                <small className="sound-time-num">{Math.round(ambIntensity * 100)}%</small>
              </label>
              <label>
                <span>Output volume</span>
                <input type="range" min={0.1} max={1.0} step={0.05} value={ambVolume} onChange={e => setAmbVolume(Number(e.target.value))} />
                <small className="sound-time-num">{Math.round(ambVolume * 100)}%</small>
              </label>
            </div>
            <div className="audio-studio-actions">
              <button type="button" className="btn btn-dark" onClick={() => void handlePreviewAmbient()}>
                <Play size={14} /> Preview Loop
              </button>
              <button type="button" className="btn btn-outline" onClick={() => { if (sfxPreviewAudioRef.current) { sfxPreviewAudioRef.current.pause(); sfxPreviewAudioRef.current.loop = false; } }}>
                <Square size={14} /> Stop Preview
              </button>
              <button type="button" className="btn btn-outline" disabled={ambSaving} onClick={() => void handleSaveAmbient()}>
                <Save size={14} /> {ambSaving ? 'Rendering Loop…' : 'Save Ambient Loop to My Audio'}
              </button>
            </div>
          </div>
        </div>

        {savedProceduralSfx.length > 0 && (
          <div className="sound-saved-proc-list">
            <span className="eyebrow-small">YOUR SAVED PROCEDURAL EFFECTS ({savedProceduralSfx.length})</span>
            <div className="sound-track-list">
              {savedProceduralSfx.map(asset => (
                <article key={asset.id} className="sound-track-row">
                  <div className="sound-track-info">
                    <strong>{asset.title}</strong>
                    <p className="sound-meta-line">
                      {asset.notes || 'Procedural Web Audio Effect'} · <span className="sound-time-num">{asset.durationSec.toFixed(1)}s</span>
                    </p>
                    <p className="sound-rights-line">
                      <ShieldCheck size={13} /> First-party original · Approved for Wrapped scenes &amp; export
                    </p>
                  </div>
                  <div className="sound-track-actions">
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => setSelectedId(asset.id)}
                    >
                      <Sliders size={14} /> Load in Editor
                    </button>
                    <button
                      type="button"
                      className="sound-icon-btn"
                      onClick={() => onDeleteAsset(asset)}
                      aria-label={`Delete ${asset.title}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
