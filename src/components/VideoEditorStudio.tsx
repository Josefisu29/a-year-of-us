import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera, Film, Music, Pause, Play, Redo2, RotateCw, Scissors, Undo2, Upload, Volume2, VolumeX
} from 'lucide-react';
import type { AudioTrackConfig, MediaAsset, VideoEditConfig, WrappedProject } from '../data/seed';
import { getMediaBlob, hasExpectedMediaSignature, saveMediaBlob } from '../lib/mediaStore';
import { canRedo, canUndo, createHistory, pushHistory, redoHistory, undoHistory, type HistoryStack } from '../lib/sceneHistory';

type Props = {
  project: WrappedProject;
  mediaAssets: MediaAsset[];
  onProjectPatch: (patch: Partial<WrappedProject>) => void;
  notify: (message: string) => void;
};

type EditorSnapshot = {
  videoEdits: Record<string, VideoEditConfig>;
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
  };
}

export default function VideoEditorStudio({ project, mediaAssets, onProjectPatch, notify }: Props) {
  const videoAssets = useMemo(
    () =>
      project.mediaIds
        .map(id => mediaAssets.find(a => a.id === id && a.kind === 'video'))
        .filter((a): a is MediaAsset => Boolean(a)),
    [project.mediaIds, mediaAssets]
  );

  const [selectedId, setSelectedId] = useState<string>(videoAssets[0]?.id || '');
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [codecSupport, setCodecSupport] = useState<string>('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);

  const [history, setHistory] = useState<HistoryStack<EditorSnapshot>>(() =>
    createHistory({
      videoEdits: project.videoEdits || {},
      audioTrack: project.audioTrack || DEFAULT_AUDIO,
    })
  );

  const selectedAssetMime = useMemo(
    () => videoAssets.find(v => v.id === selectedId)?.mimeType || '',
    [videoAssets, selectedId]
  );

  useEffect(() => {
    if (!selectedId && videoAssets[0]) setSelectedId(videoAssets[0].id);
  }, [selectedId, videoAssets]);

  useEffect(() => {
    let active = true;
    let urlToRevoke: string | null = null;
    if (!selectedId) {
      setVideoUrl(null);
      setCodecSupport('');
      return;
    }
    if (selectedAssetMime && typeof document !== 'undefined') {
      const probe = document.createElement('video');
      const verdict = probe.canPlayType(selectedAssetMime);
      setCodecSupport(verdict === 'probably' ? 'Full native playback supported' : verdict === 'maybe' ? 'Playback supported by browser' : 'Limited codec support in this browser');
    }
    getMediaBlob(selectedId).then(blob => {
      if (!active || !blob) return;
      urlToRevoke = URL.createObjectURL(blob);
      setVideoUrl(urlToRevoke);
    }).catch(() => {
      if (active) setVideoUrl(null);
    });

    return () => {
      active = false;
      if (urlToRevoke) URL.revokeObjectURL(urlToRevoke);
    };
  }, [selectedId, selectedAssetMime]);

  const currentSnapshot = history.present;
  const activeEdit: VideoEditConfig | null = selectedId
    ? currentSnapshot.videoEdits[selectedId] || defaultEdit(selectedId, duration || 10)
    : null;
  const audioTrack = currentSnapshot.audioTrack;

  const commitSnapshot = (next: EditorSnapshot) => {
    setHistory(prev => pushHistory(prev, next));
    onProjectPatch({ videoEdits: next.videoEdits, audioTrack: next.audioTrack });
  };

  const patchClip = (patch: Partial<VideoEditConfig>) => {
    if (!selectedId || !activeEdit) return;
    const merged: VideoEditConfig = { ...activeEdit, ...patch };
    if (merged.trimEnd <= merged.trimStart + 0.5) {
      merged.trimEnd = Math.min(Math.max(1, duration || merged.durationSec || 10), merged.trimStart + 0.5);
    }
    commitSnapshot({
      ...currentSnapshot,
      videoEdits: { ...currentSnapshot.videoEdits, [selectedId]: merged },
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
    onProjectPatch({ videoEdits: next.present.videoEdits, audioTrack: next.present.audioTrack });
  };

  const handleRedo = () => {
    if (!canRedo(history)) return;
    const next = redoHistory(history);
    setHistory(next);
    onProjectPatch({ videoEdits: next.present.videoEdits, audioTrack: next.present.audioTrack });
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
    // Allow valid audio blobs (signature helper handles video/image; check non-empty for audio)
    if (file.size === 0) return notify('The selected audio file is empty.');
    const soundId = `soundtrack-${crypto.randomUUID().slice(0, 10)}`;
    await saveMediaBlob(soundId, file);
    patchAudio({
      mode: audioTrack.mode === 'muted' ? 'soundtrack' : 'mixed',
      soundtrackMediaId: soundId,
      soundtrackName: file.name.slice(0, 120),
    });
    notify(`Background soundtrack “${file.name}” attached locally.`);
    void hasExpectedMediaSignature; // keep lint clean if unused
  };

  return (
    <div className="video-studio-root">
      <div className="scene-studio-toolbar">
        <div className="scene-studio-toolbar-left">
          <strong><Scissors size={15} /> Video & Audio Editor Studio</strong>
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

      {videoAssets.length > 0 ? (
        <div className="video-studio-grid">
          <div className="video-studio-stage">
            <div className="video-clip-strip">
              {videoAssets.map((clip, i) => (
                <button
                  type="button"
                  key={clip.id}
                  className={clip.id === selectedId ? 'active' : ''}
                  onClick={() => { setSelectedId(clip.id); setPlaying(false); }}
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
                  style={{ transform: `rotate(${activeEdit?.rotation || 0}deg)` }}
                  onLoadedMetadata={e => {
                    const dur = e.currentTarget.duration || 10;
                    setDuration(dur);
                    if (selectedId && !currentSnapshot.videoEdits[selectedId]) {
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
                {activeEdit ? ` · Trimmed: ${Math.max(0, activeEdit.trimEnd - activeEdit.trimStart).toFixed(1)}s` : ''}
              </span>
              <button type="button" className="wrapped-outline compact" onClick={captureCoverFrame} disabled={!videoUrl}>
                <Camera size={14} /> Capture cover frame
              </button>
            </div>

            {activeEdit && (
              <div className="video-trim-panel">
                <div className="video-trim-row">
                  <label>
                    Trim start ({activeEdit.trimStart.toFixed(1)}s)
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, (duration || 10) - 0.5)}
                      step={0.1}
                      value={activeEdit.trimStart}
                      onChange={e => {
                        const val = Number(e.target.value);
                        patchClip({ trimStart: val });
                        if (videoRef.current) videoRef.current.currentTime = val;
                      }}
                    />
                  </label>
                  <label>
                    Trim end ({activeEdit.trimEnd.toFixed(1)}s)
                    <input
                      type="range"
                      min={Math.min(duration || 10, activeEdit.trimStart + 0.5)}
                      max={Math.max(1, duration || 10)}
                      step={0.1}
                      value={activeEdit.trimEnd}
                      onChange={e => patchClip({ trimEnd: Number(e.target.value) })}
                    />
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
                  <input
                    value={activeEdit.caption || ''}
                    maxLength={140}
                    placeholder="Add a caption for this clip"
                    onChange={e => patchClip({ caption: e.target.value })}
                  />
                </label>
                <div className="video-control-row">
                  <label>
                    Aspect frame
                    <select value={activeEdit.aspectRatio} onChange={e => patchClip({ aspectRatio: e.target.value as VideoEditConfig['aspectRatio'] })}>
                      <option value="auto">Original</option>
                      <option value="9:16">Vertical 9:16</option>
                      <option value="16:9">Cinematic 16:9</option>
                      <option value="1:1">Square 1:1</option>
                    </select>
                  </label>
                  <button
                    type="button"
                    className="wrapped-outline compact"
                    onClick={() => patchClip({ rotation: (((activeEdit.rotation || 0) + 90) % 360) as VideoEditConfig['rotation'] })}
                  >
                    <RotateCw size={14} /> Rotate ({activeEdit.rotation}°)
                  </button>
                </div>
                <div className="video-control-row">
                  <button
                    type="button"
                    className="wrapped-outline compact"
                    onClick={() => patchClip({ muted: !activeEdit.muted })}
                  >
                    {activeEdit.muted ? <VolumeX size={14} /> : <Volume2 size={14} />} {activeEdit.muted ? 'Clip muted' : 'Clip audio on'}
                  </button>
                  <label>
                    Clip volume ({Math.round(activeEdit.volume * 100)}%)
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      disabled={activeEdit.muted}
                      value={activeEdit.volume}
                      onChange={e => patchClip({ volume: Number(e.target.value) })}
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
              <h3><Music size={15} /> Project Audio & Soundtrack</h3>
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
                <input
                  ref={audioInputRef}
                  type="file"
                  accept="audio/mpeg,audio/wav,audio/ogg,audio/webm,audio/mp4"
                  hidden
                  onChange={e => { if (e.target.files?.[0]) void handleSoundtrackUpload(e.target.files[0]); }}
                />
                <button type="button" className="wrapped-outline compact" onClick={() => audioInputRef.current?.click()}>
                  <Upload size={14} /> {audioTrack.soundtrackName ? 'Replace audio track' : 'Upload background audio'}
                </button>
                {audioTrack.soundtrackName && <small>Attached: {audioTrack.soundtrackName}</small>}
              </div>
              <div className="video-control-row">
                <label>
                  Soundtrack volume ({Math.round(audioTrack.soundtrackVolume * 100)}%)
                  <input type="range" min={0} max={1} step={0.05} value={audioTrack.soundtrackVolume} onChange={e => patchAudio({ soundtrackVolume: Number(e.target.value) })} />
                </label>
                <label>
                  Fade in / out ({audioTrack.fadeInSec}s / {audioTrack.fadeOutSec}s)
                  <div className="fade-inputs">
                    <input type="number" min={0} max={5} step={0.5} value={audioTrack.fadeInSec} aria-label="Fade in seconds" onChange={e => patchAudio({ fadeInSec: Math.max(0, Math.min(5, Number(e.target.value))) })} />
                    <input type="number" min={0} max={5} step={0.5} value={audioTrack.fadeOutSec} aria-label="Fade out seconds" onChange={e => patchAudio({ fadeOutSec: Math.max(0, Math.min(5, Number(e.target.value))) })} />
                  </div>
                </label>
              </div>
            </div>
          </aside>
        </div>
      ) : (
        <div className="video-empty-state">
          <Film size={28} />
          <h3>No video clips in this Wrapped yet</h3>
          <p>Add MP4, WebM, or MOV clips in Step 02 (Your Media) to trim start/end points, capture cover frames, rotate clips, and control audio here. You can still attach a background soundtrack below for photo-based MP4 exports.</p>
          <div className="soundtrack-upload-row">
            <input
              ref={audioInputRef}
              type="file"
              accept="audio/mpeg,audio/wav,audio/ogg,audio/webm,audio/mp4"
              hidden
              onChange={e => { if (e.target.files?.[0]) void handleSoundtrackUpload(e.target.files[0]); }}
            />
            <button type="button" className="wrapped-outline compact" onClick={() => audioInputRef.current?.click()}>
              <Upload size={14} /> {audioTrack.soundtrackName ? `Soundtrack: ${audioTrack.soundtrackName}` : 'Attach optional soundtrack'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
