import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera, Film, Image as ImageIcon, Mic, Music, Pause, Play, Redo2, RotateCw, Scissors, Square, Undo2, Upload, Volume2, VolumeX
} from 'lucide-react';
import type {
  AudioTrackConfig,
  FrameStyleId,
  MediaAsset,
  PhotoEditConfig,
  PhotoFilterId,
  VideoEditConfig,
  WrappedProject,
} from '../data/seed';
import type { AudioAsset } from '../types/soundStudio';
import { FRAME_STYLE_PRESETS, PHOTO_FILTER_PRESETS, getPhotoFilterCss } from '../data/wrappedTemplates';
import { getMediaBlob, saveMediaBlob } from '../lib/mediaStore';
import { buildUserAudioLicence } from '../lib/sound/audioMetadataService';
import { canRedo, canUndo, createHistory, pushHistory, redoHistory, undoHistory, type HistoryStack } from '../lib/sceneHistory';
import { composeColourFilterCss, DEFAULT_COLOUR_ADJUSTMENTS } from '../lib/wrapped/timelineEngine';

type Props = {
  project: WrappedProject;
  mediaAssets: MediaAsset[];
  onProjectPatch: (patch: Partial<WrappedProject>) => void;
  onVoiceOverSaved?: (asset: AudioAsset) => void;
  notify: (message: string) => void;
};

type EditorSnapshot = {
  videoEdits: Record<string, VideoEditConfig>;
  photoEdits: Record<string, PhotoEditConfig>;
  audioTrack: AudioTrackConfig;
};

const DEFAULT_AUDIO: AudioTrackConfig = {
  mode: 'original',
  soundtrackVolume: 0.65,
  originalVolume: 1,
  fadeInSec: 1,
  fadeOutSec: 1.5,
};

function defaultEdit(mediaId: string, duration = 10): VideoEditConfig {
  return {
    mediaId,
    trimStart: 0,
    trimEnd: Math.max(1, Math.round(duration * 10) / 10),
    muted: false,
    volume: 1,
    rotation: 0,
    aspectRatio: 'auto',
    durationSec: duration,
    playbackSpeed: 1,
    cropX: 50,
    cropY: 50,
    zoom: 1,
    fit: 'cover',
    filter: 'none',
    frameStyle: 'rounded-card',
  };
}

function defaultPhotoEdit(mediaId: string): PhotoEditConfig {
  return {
    mediaId,
    cropX: 50,
    cropY: 50,
    zoom: 1,
    fit: 'cover',
    rotation: 0,
    filter: 'none',
    frameStyle: 'rounded-card',
    borderRadius: 12,
    caption: '',
  };
}

export default function VideoEditorStudio({ project, mediaAssets, onProjectPatch, onVoiceOverSaved, notify }: Props) {
  const videoAssets = useMemo(
    () =>
      project.mediaIds
        .map(id => mediaAssets.find(a => a.id === id && a.kind === 'video'))
        .filter((a): a is MediaAsset => Boolean(a)),
    [project.mediaIds, mediaAssets]
  );

  const photoAssets = useMemo(
    () =>
      project.mediaIds
        .map(id => mediaAssets.find(a => a.id === id && a.kind === 'image'))
        .filter((a): a is MediaAsset => Boolean(a)),
    [project.mediaIds, mediaAssets]
  );

  const [selectedVideoId, setSelectedVideoId] = useState<string>(videoAssets[0]?.id || '');
  const [selectedPhotoId, setSelectedPhotoId] = useState<string>(photoAssets[0]?.id || '');
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [codecSupport, setCodecSupport] = useState<string>('');
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);

  const videoRef = useRef<HTMLVideoElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  const [history, setHistory] = useState<HistoryStack<EditorSnapshot>>(() =>
    createHistory({
      videoEdits: project.videoEdits || {},
      photoEdits: project.photoEdits || {},
      audioTrack: project.audioTrack || DEFAULT_AUDIO,
    })
  );

  const selectedAssetMime = useMemo(
    () => videoAssets.find(v => v.id === selectedVideoId)?.mimeType || '',
    [videoAssets, selectedVideoId]
  );

  useEffect(() => {
    if (!selectedVideoId && videoAssets[0]) setSelectedVideoId(videoAssets[0].id);
  }, [selectedVideoId, videoAssets]);

  useEffect(() => {
    if (!selectedPhotoId && photoAssets[0]) setSelectedPhotoId(photoAssets[0].id);
  }, [selectedPhotoId, photoAssets]);

  useEffect(() => {
    let active = true;
    let urlToRevoke: string | null = null;
    if (!selectedVideoId) {
      setVideoUrl(null);
      setCodecSupport('');
      return;
    }
    if (selectedAssetMime && typeof document !== 'undefined') {
      const probe = document.createElement('video');
      const verdict = probe.canPlayType(selectedAssetMime);
      setCodecSupport(verdict === 'probably' ? 'Full native playback supported' : verdict === 'maybe' ? 'Playback supported by browser' : 'Limited codec support');
    }
    getMediaBlob(selectedVideoId).then(blob => {
      if (!active || !blob) return;
      urlToRevoke = URL.createObjectURL(blob);
      setVideoUrl(urlToRevoke);
    }).catch(() => { if (active) setVideoUrl(null); });
    return () => {
      active = false;
      if (urlToRevoke) URL.revokeObjectURL(urlToRevoke);
    };
  }, [selectedVideoId, selectedAssetMime]);

  useEffect(() => {
    let active = true;
    let urlToRevoke: string | null = null;
    if (!selectedPhotoId) {
      setPhotoUrl(null);
      return;
    }
    getMediaBlob(selectedPhotoId).then(blob => {
      if (!active || !blob) return;
      urlToRevoke = URL.createObjectURL(blob);
      setPhotoUrl(urlToRevoke);
    }).catch(() => { if (active) setPhotoUrl(null); });
    return () => {
      active = false;
      if (urlToRevoke) URL.revokeObjectURL(urlToRevoke);
    };
  }, [selectedPhotoId]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try { recorderRef.current.stop(); } catch { /* ignore */ }
      }
      recordStreamRef.current?.getTracks().forEach(t => t.stop());
    };
  }, []);

  const currentSnapshot = history.present;
  const activeEdit: VideoEditConfig | null = selectedVideoId
    ? currentSnapshot.videoEdits[selectedVideoId] || defaultEdit(selectedVideoId, duration || 10)
    : null;
  const activePhotoEdit: PhotoEditConfig | null = selectedPhotoId
    ? currentSnapshot.photoEdits[selectedPhotoId] || defaultPhotoEdit(selectedPhotoId)
    : null;
  const audioTrack = currentSnapshot.audioTrack;

  const commitSnapshot = (next: EditorSnapshot) => {
    setHistory(prev => pushHistory(prev, next));
    onProjectPatch({
      videoEdits: next.videoEdits,
      photoEdits: next.photoEdits,
      audioTrack: next.audioTrack,
    });
  };

  const patchClip = (patch: Partial<VideoEditConfig>) => {
    if (!selectedVideoId || !activeEdit) return;
    const merged: VideoEditConfig = { ...activeEdit, ...patch };
    if (merged.trimEnd <= merged.trimStart + 0.5) {
      merged.trimEnd = Math.min(Math.max(1, duration || merged.durationSec || 10), merged.trimStart + 0.5);
    }
    commitSnapshot({
      ...currentSnapshot,
      videoEdits: { ...currentSnapshot.videoEdits, [selectedVideoId]: merged },
    });
  };

  const patchPhoto = (patch: Partial<PhotoEditConfig>) => {
    if (!selectedPhotoId || !activePhotoEdit) return;
    const merged: PhotoEditConfig = { ...activePhotoEdit, ...patch };
    commitSnapshot({
      ...currentSnapshot,
      photoEdits: { ...currentSnapshot.photoEdits, [selectedPhotoId]: merged },
    });
  };

  const patchAudio = (patch: Partial<AudioTrackConfig>) => {
    commitSnapshot({
      ...currentSnapshot,
      audioTrack: { ...audioTrack, ...patch },
    });
  };

  const handleUndo = () => {
    if (!canUndo(history)) return;
    const next = undoHistory(history);
    setHistory(next);
    onProjectPatch({ videoEdits: next.present.videoEdits, photoEdits: next.present.photoEdits, audioTrack: next.present.audioTrack });
  };

  const handleRedo = () => {
    if (!canRedo(history)) return;
    const next = redoHistory(history);
    setHistory(next);
    onProjectPatch({ videoEdits: next.present.videoEdits, photoEdits: next.present.photoEdits, audioTrack: next.present.audioTrack });
  };

  const togglePlayback = () => {
    const el = videoRef.current;
    if (!el || !activeEdit) return;
    if (el.paused) {
      if (el.currentTime < activeEdit.trimStart || el.currentTime >= activeEdit.trimEnd) {
        el.currentTime = activeEdit.trimStart;
      }
      el.muted = activeEdit.muted || audioTrack.mode === 'muted';
      el.volume = activeEdit.volume;
      el.playbackRate = Math.max(0.5, Math.min(2.0, activeEdit.playbackSpeed || 1));
      el.play()
        .then(() => setPlaying(true))
        .catch(() => {
          setPlaying(false);
          notify('Playback could not start automatically. Click Play again.');
        });
    } else {
      el.pause();
      setPlaying(false);
    }
  };

  const captureCoverFrame = () => {
    const el = videoRef.current;
    if (!el || !activeEdit || !el.videoWidth || !el.videoHeight) {
      notify('Wait for the video preview to load before capturing a cover frame.');
      return;
    }
    const canvas = document.createElement('canvas');
    const maxEdge = 640;
    const scale = Math.min(1, maxEdge / Math.max(el.videoWidth, el.videoHeight));
    canvas.width = Math.max(1, Math.round(el.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(el.videoHeight * scale));
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      patchClip({ coverFrameTime: Math.round(el.currentTime * 10) / 10, coverFrameDataUrl: dataUrl });
      notify(`Captured cover frame at ${el.currentTime.toFixed(1)}s.`);
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  };

  const handleSoundtrackUpload = async (file: File) => {
    const allowed = ['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/webm', 'audio/mp4'];
    if (!allowed.includes(file.type)) {
      return notify('Use an MP3, WAV, OGG, M4A, or WebM audio file for the soundtrack.');
    }
    if (file.size > 25 * 1024 * 1024) return notify('Audio tracks must be 25 MB or smaller.');
    if (file.size === 0) return notify('The selected audio file is empty.');
    const soundId = `soundtrack-${crypto.randomUUID().slice(0, 10)}`;
    await saveMediaBlob(soundId, file);
    patchAudio({
      mode: audioTrack.mode === 'muted' ? 'soundtrack' : 'mixed',
      soundtrackMediaId: soundId,
      soundtrackName: file.name.slice(0, 120),
    });
    notify(`Background soundtrack “${file.name}” attached locally.`);
  };

  const canRecordVoice = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined';

  const startVoiceRecording = async () => {
    if (!canRecordVoice) {
      notify('Voice recording is unavailable in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;
      recordChunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorderRef.current = rec;
      const startedAt = Date.now();
      rec.ondataavailable = e => {
        if (e.data && e.data.size > 0) recordChunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        const durSec = Math.max(1, Math.round(((Date.now() - startedAt) / 1000) * 10) / 10);
        const blob = new Blob(recordChunksRef.current, { type: rec.mimeType || 'audio/webm' });
        stream.getTracks().forEach(t => t.stop());
        recordStreamRef.current = null;
        if (blob.size < 200) {
          notify('Recording was empty. Please try again.');
          return;
        }
        const id = `voice-${crypto.randomUUID().slice(0, 10)}`;
        const blobId = `soundblob-${id}`;
        await saveMediaBlob(blobId, blob);
        const title = `Voice-Over (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`;
        const now = new Date().toISOString();
        const asset: AudioAsset = {
          id,
          mediaBlobId: blobId,
          title,
          artist: project.ownerName || 'Personal Recording',
          fileName: `${id}.${blob.type.includes('mp4') ? 'm4a' : 'webm'}`,
          mimeType: blob.type || 'audio/webm',
          sizeBytes: blob.size,
          durationSec: durSec,
          createdAt: now,
          source: 'user-local',
          originLabel: 'Voice-Over Recording',
          privateLocalOnly: true,
          userRightsConfirmed: true,
          userRightsConfirmedAt: now,
          licence: buildUserAudioLicence(id, title, true),
        };
        onVoiceOverSaved?.(asset);
        if (project.soundtrack) {
          onProjectPatch({
            soundtrack: {
              ...project.soundtrack,
              narrationAssetId: asset.id,
              narrationTitle: asset.title,
            },
          });
        }
        notify(`Saved voice-over "${title}" (${durSec.toFixed(1)}s) to My Audio.`);
      };
      rec.start();
      setRecording(true);
      setRecordSec(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSec(s => {
          if (s >= 120) {
            stopVoiceRecording();
            return s;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      notify('Microphone permission was denied or unavailable.');
    }
  };

  const stopVoiceRecording = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
  };

  return (
    <div className="video-studio-root">
      <div className="scene-studio-toolbar">
        <div className="scene-studio-toolbar-left">
          <strong><Scissors size={15} /> Video, Photo &amp; Voice-Over Studio</strong>
          {codecSupport && <span className="codec-pill">{codecSupport}</span>}
        </div>
        <div className="scene-studio-toolbar-actions">
          <button type="button" className="wrapped-outline compact" onClick={handleUndo} disabled={!canUndo(history)}>
            <Undo2 size={14} /> Undo
          </button>
          <button type="button" className="wrapped-outline compact" onClick={handleRedo} disabled={!canRedo(history)}>
            <Redo2 size={14} /> Redo
          </button>
        </div>
      </div>

      {/* VIDEO EDITOR */}
      {videoAssets.length > 0 ? (
        <div className="video-studio-grid">
          <div className="video-studio-stage">
            <div className="video-clip-strip">
              {videoAssets.map((clip, i) => (
                <button
                  type="button"
                  key={clip.id}
                  className={clip.id === selectedVideoId ? 'active' : ''}
                  onClick={() => { setSelectedVideoId(clip.id); setPlaying(false); }}
                >
                  <Film size={13} /> Clip {i + 1}: {clip.name.slice(0, 22)}
                </button>
              ))}
            </div>

            <div className={`video-preview-frame aspect-${(activeEdit?.aspectRatio || 'auto').replace(':', '-')}`}>
              {videoUrl ? (
                <video
                  ref={videoRef}
                  src={videoUrl}
                  playsInline
                  style={{
                    objectFit: activeEdit?.fit || 'cover',
                    objectPosition: `${activeEdit?.cropX ?? 50}% ${activeEdit?.cropY ?? 50}%`,
                    transform: `scale(${activeEdit?.zoom ?? 1}) rotate(${activeEdit?.rotation || 0}deg)`,
                    filter: composeColourFilterCss(getPhotoFilterCss(activeEdit?.filter), activeEdit?.colourAdjustments),
                  }}
                  onLoadedMetadata={e => {
                    const dur = e.currentTarget.duration || 10;
                    setDuration(dur);
                    if (selectedVideoId && !currentSnapshot.videoEdits[selectedVideoId]) {
                      patchClip({ trimStart: 0, trimEnd: Math.round(dur * 10) / 10, durationSec: dur });
                    }
                  }}
                  onTimeUpdate={e => {
                    const t = e.currentTarget.currentTime;
                    setCurrentTime(t);
                    if (activeEdit && t >= activeEdit.trimEnd) {
                      e.currentTarget.pause();
                      e.currentTarget.currentTime = activeEdit.trimStart;
                      setPlaying(false);
                    }
                  }}
                  onEnded={() => setPlaying(false)}
                />
              ) : (
                <div className="video-loading-placeholder">Loading local video…</div>
              )}
            </div>

            <div className="video-transport">
              <button type="button" className="wrapped-primary compact" onClick={togglePlayback}>
                {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? 'Pause' : 'Play trimmed range'}
              </button>
              <span className="video-time-readout">
                {currentTime.toFixed(1)}s / {(duration || activeEdit?.durationSec || 0).toFixed(1)}s
                {activeEdit ? ` · Trimmed: ${Math.max(0, activeEdit.trimEnd - activeEdit.trimStart).toFixed(1)}s @ ${(activeEdit.playbackSpeed || 1).toFixed(2)}×` : ''}
              </span>
              <button type="button" className="wrapped-outline compact" onClick={captureCoverFrame} disabled={!videoUrl}>
                <Camera size={14} /> Cover frame
              </button>
            </div>

            {activeEdit && (
              <div className="video-trim-panel">
                <div className="video-trim-row">
                  <label>
                    Trim start ({activeEdit.trimStart.toFixed(1)}s)
                    <input type="range" min={0} max={Math.max(1, (duration || 10) - 0.5)} step={0.1} value={activeEdit.trimStart} onChange={e => { const val = Number(e.target.value); patchClip({ trimStart: val }); if (videoRef.current) videoRef.current.currentTime = val; }} />
                  </label>
                  <label>
                    Trim end ({activeEdit.trimEnd.toFixed(1)}s)
                    <input type="range" min={Math.min(duration || 10, activeEdit.trimStart + 0.5)} max={Math.max(1, duration || 10)} step={0.1} value={activeEdit.trimEnd} onChange={e => patchClip({ trimEnd: Number(e.target.value) })} />
                  </label>
                </div>
                <div className="video-nudge-row">
                  <button type="button" className="wrapped-outline compact" onClick={() => patchClip({ trimStart: Math.max(0, Math.round((activeEdit.trimStart - 0.5) * 10) / 10) })}>Start −0.5s</button>
                  <button type="button" className="wrapped-outline compact" onClick={() => patchClip({ trimStart: Math.min(activeEdit.trimEnd - 0.5, Math.round((activeEdit.trimStart + 0.5) * 10) / 10) })}>Start +0.5s</button>
                  <button type="button" className="wrapped-outline compact" onClick={() => patchClip({ trimEnd: Math.max(activeEdit.trimStart + 0.5, Math.round((activeEdit.trimEnd - 0.5) * 10) / 10) })}>End −0.5s</button>
                  <button type="button" className="wrapped-outline compact" onClick={() => patchClip({ trimEnd: Math.min(duration || 10, Math.round((activeEdit.trimEnd + 0.5) * 10) / 10) })}>End +0.5s</button>
                </div>
              </div>
            )}
          </div>

          <aside className="video-studio-controls">
            {activeEdit && (
              <div className="video-control-card">
                <h3>Clip Settings</h3>
                <label>
                  Clip caption
                  <input value={activeEdit.caption || ''} maxLength={140} placeholder="Add a caption" onChange={e => patchClip({ caption: e.target.value })} />
                </label>
                <div className="video-control-row">
                  <label>
                    Speed ({(activeEdit.playbackSpeed || 1).toFixed(2)}×)
                    <select value={activeEdit.playbackSpeed || 1} onChange={e => patchClip({ playbackSpeed: Number(e.target.value) })}>
                      <option value={0.5}>0.5× (Slow Motion)</option>
                      <option value={0.75}>0.75× (Gentle)</option>
                      <option value={1}>1.0× (Normal)</option>
                      <option value={1.25}>1.25× (Brisk)</option>
                      <option value={1.5}>1.5× (Fast)</option>
                      <option value={2}>2.0× (Timelapse)</option>
                    </select>
                  </label>
                  <label>
                    Filter
                    <select value={activeEdit.filter || 'none'} onChange={e => patchClip({ filter: e.target.value as PhotoFilterId })}>
                      {PHOTO_FILTER_PRESETS.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
                    </select>
                  </label>
                </div>
                <div className="video-control-row">
                  <label>
                    Fit
                    <select value={activeEdit.fit || 'cover'} onChange={e => patchClip({ fit: e.target.value as 'cover' | 'contain' })}>
                      <option value="cover">Fill frame</option>
                      <option value="contain">Show full clip</option>
                    </select>
                  </label>
                  <button type="button" className="wrapped-outline compact" onClick={() => patchClip({ rotation: (((activeEdit.rotation || 0) + 90) % 360) as VideoEditConfig['rotation'] })}>
                    <RotateCw size={14} /> Rotate ({activeEdit.rotation}°)
                  </button>
                </div>
                <div className="video-control-row">
                  <button type="button" className="wrapped-outline compact" onClick={() => patchClip({ muted: !activeEdit.muted })}>
                    {activeEdit.muted ? <VolumeX size={14} /> : <Volume2 size={14} />} {activeEdit.muted ? 'Muted' : 'Audio on'}
                  </button>
                  <label>
                    Clip volume ({Math.round(activeEdit.volume * 100)}%)
                    <input type="range" min={0} max={1} step={0.05} disabled={activeEdit.muted} value={activeEdit.volume} onChange={e => patchClip({ volume: Number(e.target.value) })} />
                  </label>
                </div>
                <div className="video-control-row">
                  <label>
                    Brightness ({Math.round((activeEdit.colourAdjustments?.brightness ?? 1) * 100)}%)
                    <input
                      type="range"
                      min={0.5}
                      max={1.6}
                      step={0.05}
                      value={activeEdit.colourAdjustments?.brightness ?? 1}
                      onChange={e => patchClip({ colourAdjustments: { ...DEFAULT_COLOUR_ADJUSTMENTS, ...activeEdit.colourAdjustments, brightness: Number(e.target.value) } })}
                    />
                  </label>
                  <label>
                    Contrast ({Math.round((activeEdit.colourAdjustments?.contrast ?? 1) * 100)}%)
                    <input
                      type="range"
                      min={0.5}
                      max={1.6}
                      step={0.05}
                      value={activeEdit.colourAdjustments?.contrast ?? 1}
                      onChange={e => patchClip({ colourAdjustments: { ...DEFAULT_COLOUR_ADJUSTMENTS, ...activeEdit.colourAdjustments, contrast: Number(e.target.value) } })}
                    />
                  </label>
                </div>
                <div className="video-control-row">
                  <label>
                    Saturation ({Math.round((activeEdit.colourAdjustments?.saturation ?? 1) * 100)}%)
                    <input
                      type="range"
                      min={0}
                      max={1.8}
                      step={0.05}
                      value={activeEdit.colourAdjustments?.saturation ?? 1}
                      onChange={e => patchClip({ colourAdjustments: { ...DEFAULT_COLOUR_ADJUSTMENTS, ...activeEdit.colourAdjustments, saturation: Number(e.target.value) } })}
                    />
                  </label>
                  <label>
                    Warmth ({Math.round((activeEdit.colourAdjustments?.warmth ?? 0) * 100)}%)
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={activeEdit.colourAdjustments?.warmth ?? 0}
                      onChange={e => patchClip({ colourAdjustments: { ...DEFAULT_COLOUR_ADJUSTMENTS, ...activeEdit.colourAdjustments, warmth: Number(e.target.value) } })}
                    />
                  </label>
                </div>
                {activeEdit.coverFrameDataUrl && (
                  <div className="cover-frame-preview">
                    <small>Saved cover frame ({activeEdit.coverFrameTime?.toFixed(1)}s)</small>
                    <img src={activeEdit.coverFrameDataUrl} alt="Captured video cover frame" />
                  </div>
                )}
              </div>
            )}

            <div className="video-control-card">
              <h3><Music size={15} /> Project Audio &amp; Voice-Over</h3>
              <label>
                Audio mode
                <select value={audioTrack.mode} onChange={e => patchAudio({ mode: e.target.value as AudioTrackConfig['mode'] })}>
                  <option value="original">Preserve original video audio</option>
                  <option value="muted">Mute all audio</option>
                  <option value="soundtrack">Background soundtrack only</option>
                  <option value="mixed">Mix original audio + soundtrack</option>
                </select>
              </label>
              <div className="soundtrack-upload-row">
                <input ref={audioInputRef} type="file" accept="audio/mpeg,audio/wav,audio/ogg,audio/webm,audio/mp4" hidden onChange={e => { if (e.target.files?.[0]) void handleSoundtrackUpload(e.target.files[0]); }} />
                <button type="button" className="wrapped-outline compact" onClick={() => audioInputRef.current?.click()}>
                  <Upload size={14} /> {audioTrack.soundtrackName ? 'Replace audio track' : 'Upload background audio'}
                </button>
                {canRecordVoice && !recording && (
                  <button type="button" className="wrapped-outline compact" onClick={() => void startVoiceRecording()}>
                    <Mic size={14} /> Record voice-over
                  </button>
                )}
                {recording && (
                  <button type="button" className="wrapped-primary compact" onClick={stopVoiceRecording}>
                    <Square size={12} /> Stop recording ({recordSec}s)
                  </button>
                )}
                {audioTrack.soundtrackName && <small>Attached: {audioTrack.soundtrackName}</small>}
              </div>
            </div>
          </aside>
        </div>
      ) : (
        <div className="video-empty-state">
          <Film size={28} />
          <h3>No video clips in this Wrapped yet</h3>
          <p>Add MP4, WebM, or MOV clips in Step 02 to trim, change speed, filter, rotate, and mix audio. You can also record a personal voice-over below.</p>
          <div className="soundtrack-upload-row" style={{ flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap' }}>
            {canRecordVoice && !recording && (
              <button type="button" className="wrapped-outline compact" onClick={() => void startVoiceRecording()}>
                <Mic size={14} /> Record voice-over
              </button>
            )}
            {recording && (
              <button type="button" className="wrapped-primary compact" onClick={stopVoiceRecording}>
                <Square size={12} /> Stop recording ({recordSec}s)
              </button>
            )}
          </div>
        </div>
      )}

      {/* NON-DESTRUCTIVE PHOTO EDITOR */}
      {photoAssets.length > 0 && activePhotoEdit && (
        <div className="photo-editor-panel">
          <div className="scene-panel-head">
            <strong><ImageIcon size={15} /> Non-Destructive Photo Editor</strong>
            <small>Originals are never overwritten</small>
          </div>
          <div className="video-clip-strip">
            {photoAssets.map((p, i) => (
              <button
                type="button"
                key={p.id}
                className={p.id === selectedPhotoId ? 'active' : ''}
                onClick={() => setSelectedPhotoId(p.id)}
              >
                <ImageIcon size={12} /> Photo {i + 1}: {p.name.slice(0, 18)}
              </button>
            ))}
          </div>
          <div className="photo-editor-grid">
            <div className="photo-editor-preview">
              {photoUrl ? (
                <img
                  src={photoUrl}
                  alt={activePhotoEdit.caption || 'Photo preview'}
                  style={{
                    objectFit: activePhotoEdit.fit,
                    objectPosition: `${activePhotoEdit.cropX}% ${activePhotoEdit.cropY}%`,
                    transform: `scale(${activePhotoEdit.zoom}) rotate(${activePhotoEdit.rotation}deg)`,
                    filter: composeColourFilterCss(getPhotoFilterCss(activePhotoEdit.filter), activePhotoEdit.colourAdjustments),
                    borderRadius: `${activePhotoEdit.borderRadius ?? 12}px`,
                  }}
                />
              ) : (
                <span>Loading photo…</span>
              )}
            </div>
            <div className="photo-editor-controls">
              <div className="video-control-row">
                <label>
                  Filter
                  <select value={activePhotoEdit.filter} onChange={e => patchPhoto({ filter: e.target.value as PhotoFilterId })}>
                    {PHOTO_FILTER_PRESETS.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
                  </select>
                </label>
                <label>
                  Frame style
                  <select value={activePhotoEdit.frameStyle} onChange={e => patchPhoto({ frameStyle: e.target.value as FrameStyleId })}>
                    {FRAME_STYLE_PRESETS.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
                  </select>
                </label>
              </div>
              <div className="video-control-row">
                <label>
                  Fit mode
                  <select value={activePhotoEdit.fit} onChange={e => patchPhoto({ fit: e.target.value as 'cover' | 'contain' })}>
                    <option value="cover">Fill frame (Crop)</option>
                    <option value="contain">Show full photo</option>
                  </select>
                </label>
                <button type="button" className="wrapped-outline compact" onClick={() => patchPhoto({ rotation: (((activePhotoEdit.rotation || 0) + 90) % 360) as PhotoEditConfig['rotation'] })}>
                  <RotateCw size={14} /> Rotate ({activePhotoEdit.rotation}°)
                </button>
              </div>
              <div className="video-control-row">
                <label>
                  Zoom ({activePhotoEdit.zoom.toFixed(2)}×)
                  <input type="range" min={1} max={2.2} step={0.05} value={activePhotoEdit.zoom} onChange={e => patchPhoto({ zoom: Number(e.target.value) })} />
                </label>
                <label>
                  Focal X ({activePhotoEdit.cropX}%)
                  <input type="range" min={0} max={100} step={2} value={activePhotoEdit.cropX} onChange={e => patchPhoto({ cropX: Number(e.target.value) })} />
                </label>
              </div>
              <div className="video-control-row">
                <label>
                  Focal Y ({activePhotoEdit.cropY}%)
                  <input type="range" min={0} max={100} step={2} value={activePhotoEdit.cropY} onChange={e => patchPhoto({ cropY: Number(e.target.value) })} />
                </label>
                <label>
                  Caption
                  <input type="text" maxLength={120} value={activePhotoEdit.caption || ''} placeholder="Optional photo caption" onChange={e => patchPhoto({ caption: e.target.value })} />
                </label>
              </div>
              <div className="video-control-row">
                <label>
                  Brightness ({Math.round((activePhotoEdit.colourAdjustments?.brightness ?? 1) * 100)}%)
                  <input
                    type="range"
                    min={0.5}
                    max={1.6}
                    step={0.05}
                    value={activePhotoEdit.colourAdjustments?.brightness ?? 1}
                    onChange={e => patchPhoto({ colourAdjustments: { ...DEFAULT_COLOUR_ADJUSTMENTS, ...activePhotoEdit.colourAdjustments, brightness: Number(e.target.value) } })}
                  />
                </label>
                <label>
                  Contrast ({Math.round((activePhotoEdit.colourAdjustments?.contrast ?? 1) * 100)}%)
                  <input
                    type="range"
                    min={0.5}
                    max={1.6}
                    step={0.05}
                    value={activePhotoEdit.colourAdjustments?.contrast ?? 1}
                    onChange={e => patchPhoto({ colourAdjustments: { ...DEFAULT_COLOUR_ADJUSTMENTS, ...activePhotoEdit.colourAdjustments, contrast: Number(e.target.value) } })}
                  />
                </label>
              </div>
              <div className="video-control-row">
                <label>
                  Saturation ({Math.round((activePhotoEdit.colourAdjustments?.saturation ?? 1) * 100)}%)
                  <input
                    type="range"
                    min={0}
                    max={1.8}
                    step={0.05}
                    value={activePhotoEdit.colourAdjustments?.saturation ?? 1}
                    onChange={e => patchPhoto({ colourAdjustments: { ...DEFAULT_COLOUR_ADJUSTMENTS, ...activePhotoEdit.colourAdjustments, saturation: Number(e.target.value) } })}
                  />
                </label>
                <label>
                  Warmth ({Math.round((activePhotoEdit.colourAdjustments?.warmth ?? 0) * 100)}%)
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.05}
                    value={activePhotoEdit.colourAdjustments?.warmth ?? 0}
                    onChange={e => patchPhoto({ colourAdjustments: { ...DEFAULT_COLOUR_ADJUSTMENTS, ...activePhotoEdit.colourAdjustments, warmth: Number(e.target.value) } })}
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
