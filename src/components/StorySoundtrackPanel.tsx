import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2, Mic, Music2, Pause, Play, ShieldCheck, Sliders, Sparkles, Trash2, Volume2
} from 'lucide-react';
import type { WrappedProject, WrappedScene } from '../data/seed';
import type { AudioAsset, SoundtrackSelection, StoryMood } from '../types/soundStudio';
import { formatDurationTime } from '../lib/sound/audioMetadataService';
import {
  audioPlaybackService,
  sfxToPlayable,
  trackToPlayable,
  userAudioToPlayable,
  type AudioPlayerSnapshot,
} from '../lib/sound/audioPlaybackService';
import {
  LICENSED_MUSIC_CATALOGUE,
  STORY_MOODS,
  getLicensedTrackById,
  recommendSoundtracksForStory,
} from '../lib/sound/licensedAudioService';
import { ORIGINAL_SOUND_EFFECTS, getSoundEffectById } from '../lib/sound/originalSoundService';
import {
  AMBIENT_SOUNDSCAPE_TEMPLATES,
  PROCEDURAL_SFX_TEMPLATES,
} from '../lib/sound/proceduralSfxGenerator';
import {
  clampSoundtrackPatch,
  createSoundtrackFromLicensedTrack,
  createSoundtrackFromUserAudio,
  upsertSceneSoundCue,
} from '../lib/sound/soundtrackEditorService';

type Props = {
  project: WrappedProject;
  scenes: WrappedScene[];
  userAudioAssets: AudioAsset[];
  onProjectPatch: (patch: Partial<WrappedProject>) => void;
  onOpenSoundStudio?: () => void;
  notify: (message: string) => void;
};

export default function StorySoundtrackPanel({
  project,
  scenes,
  userAudioAssets,
  onProjectPatch,
  onOpenSoundStudio,
  notify,
}: Props) {
  const [selectedMood, setSelectedMood] = useState<StoryMood>(
    project.soundtrack?.mood ||
    (project.experienceType === 'family'
      ? 'family'
      : project.experienceType === 'friends'
        ? 'friendship'
        : project.experienceType === 'relationship'
          ? 'romantic'
          : project.experienceType === 'appreciation'
            ? 'gratitude'
            : 'nostalgic')
  );
  const [playerSnap, setPlayerSnap] = useState<AudioPlayerSnapshot>(() => audioPlaybackService.getSnapshot());

  useEffect(() => audioPlaybackService.subscribe(setPlayerSnap), []);

  const recommendations = useMemo(
    () =>
      recommendSoundtracksForStory({
        mood: selectedMood,
        experienceType: project.experienceType,
        theme: project.theme,
        limit: 4,
      }),
    [selectedMood, project.experienceType, project.theme]
  );

  const confirmedUserAudio = useMemo(
    () => userAudioAssets.filter(a => a.userRightsConfirmed || a.source === 'original-sound'),
    [userAudioAssets]
  );

  const savedProceduralSfx = useMemo(
    () => userAudioAssets.filter(a => a.source === 'original-sound'),
    [userAudioAssets]
  );

  const st = project.soundtrack;

  const updateSoundtrack = (patch: Partial<SoundtrackSelection>) => {
    if (!st) return;
    onProjectPatch({ soundtrack: clampSoundtrackPatch(st, patch) });
  };

  const selectLicensed = (trackId: string) => {
    const track = getLicensedTrackById(trackId);
    if (!track) return;
    try {
      const next = createSoundtrackFromLicensedTrack(track, st, selectedMood);
      onProjectPatch({ soundtrack: next });
      notify(`Soundtrack "${track.title}" attached to this Wrapped story.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not attach soundtrack.');
    }
  };

  const selectUserAudio = (assetId: string) => {
    const asset = confirmedUserAudio.find(a => a.id === assetId);
    if (!asset) return;
    try {
      const next = createSoundtrackFromUserAudio(asset, st, selectedMood);
      onProjectPatch({ soundtrack: next });
      notify(`Personal soundtrack "${asset.title}" attached to this Wrapped story.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not attach personal audio.');
    }
  };

  const previewActiveSoundtrack = () => {
    if (!st) return;
    if (playerSnap.currentItem?.id === st.trackId) {
      void audioPlaybackService.togglePlayPause();
      return;
    }
    if (st.source === 'licensed-catalogue') {
      const track = getLicensedTrackById(st.trackId);
      if (track) void audioPlaybackService.playItem(trackToPlayable(track));
    } else {
      const asset = userAudioAssets.find(a => a.id === st.trackId);
      if (asset) void audioPlaybackService.playItem(userAudioToPlayable(asset));
    }
  };

  const updateSceneSfx = (sceneId: string, soundEffectId: string) => {
    const nextScenes = scenes.map(scene =>
      scene.id === sceneId
        ? { ...scene, soundEffectId: soundEffectId || undefined, soundEffectVolume: scene.soundEffectVolume ?? 0.72 }
        : scene
    );
    const nextPatch: Partial<WrappedProject> = { scenes: nextScenes };
    if (st) {
      nextPatch.soundtrack = {
        ...st,
        sceneCues: upsertSceneSoundCue(st.sceneCues || [], sceneId, soundEffectId || null, 0.72),
      };
    }
    onProjectPatch(nextPatch);
  };

  return (
    <section className="story-soundtrack-panel">
      <div className="story-soundtrack-head">
        <div>
          <span className="eyebrow-small">STORY SOUNDTRACK &amp; SCENE AUDIO</span>
          <h3><Music2 size={17} /> Soundtrack, Mood &amp; Sound Effects</h3>
          <p>
            Pair your Wrapped with a verified licensed composition or rights-confirmed personal audio, trim the start and end,
            balance optional narration, and assign subtle original sound effects to individual scenes.
          </p>
        </div>
        {onOpenSoundStudio && (
          <button type="button" className="wrapped-outline compact" onClick={onOpenSoundStudio}>
            <Sparkles size={14} /> Open Sound Studio
          </button>
        )}
      </div>

      {/* Mood & Transparent Recommendations */}
      <div className="story-soundtrack-block">
        <div className="story-soundtrack-subhead">
          <strong>1. Choose story mood &amp; recommended soundtracks</strong>
          <span className="sound-meta-line">Recommendations are matched transparently to your selected mood and story theme.</span>
        </div>
        <div className="sound-mood-strip">
          {STORY_MOODS.map(m => (
            <button
              key={m.id}
              type="button"
              className={`sound-filter-btn ${selectedMood === m.id ? 'active' : ''}`}
              onClick={() => {
                setSelectedMood(m.id);
                if (st) updateSoundtrack({ mood: m.id });
              }}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="story-rec-grid">
          {recommendations.map(({ track, reason }) => {
            const isSelected = st?.trackId === track.id;
            const isPlaying = playerSnap.currentItem?.id === track.id && playerSnap.status === 'playing';
            return (
              <article key={track.id} className={`story-rec-card ${isSelected ? 'selected' : ''}`}>
                <div className="story-rec-top">
                  <button
                    type="button"
                    className="sound-play-circle"
                    onClick={() => {
                      if (playerSnap.currentItem?.id === track.id) {
                        void audioPlaybackService.togglePlayPause();
                      } else {
                        void audioPlaybackService.playItem(trackToPlayable(track));
                      }
                    }}
                    aria-label={isPlaying ? `Pause ${track.title}` : `Preview ${track.title}`}
                  >
                    {isPlaying ? <Pause size={14} /> : <Play size={14} />}
                  </button>
                  <div className="story-rec-copy">
                    <strong>{track.title}</strong>
                    <span className="sound-meta-line">{track.genre} · <span className="sound-time-num">{formatDurationTime(track.durationSec)}</span></span>
                  </div>
                </div>
                <p className="story-rec-reason">{reason}</p>
                <button
                  type="button"
                  className={isSelected ? 'wrapped-outline compact' : 'wrapped-primary compact'}
                  onClick={() => selectLicensed(track.id)}
                >
                  {isSelected ? <><CheckCircle2 size={13} /> Selected</> : 'Use soundtrack'}
                </button>
              </article>
            );
          })}
        </div>

        <div className="story-picker-row">
          <label>
            Or select from all {LICENSED_MUSIC_CATALOGUE.length} Licensed Music tracks
            <select
              value={st?.source === 'licensed-catalogue' ? st.trackId : ''}
              onChange={e => { if (e.target.value) selectLicensed(e.target.value); }}
            >
              <option value="">Choose a licensed track…</option>
              {LICENSED_MUSIC_CATALOGUE.map(t => (
                <option key={t.id} value={t.id}>
                  {t.title} — {t.genre} ({formatDurationTime(t.durationSec)})
                </option>
              ))}
            </select>
          </label>

          <label>
            Or select from rights-confirmed My Audio / AI / Extracted ({confirmedUserAudio.length})
            <select
              value={st && st.source !== 'licensed-catalogue' ? st.trackId : ''}
              onChange={e => { if (e.target.value) selectUserAudio(e.target.value); }}
              disabled={confirmedUserAudio.length === 0}
            >
              <option value="">
                {confirmedUserAudio.length ? 'Choose your local, AI, or extracted audio…' : 'Import & confirm audio in Sound Studio first'}
              </option>
              {confirmedUserAudio.map(a => (
                <option key={a.id} value={a.id}>
                  {a.title} · {a.originLabel || 'Personal Audio'} ({formatDurationTime(a.durationSec)})
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Active Soundtrack Mixing Controls */}
      {st && (
        <div className="story-soundtrack-block story-active-mix">
          <div className="story-active-head">
            <div>
              <span className="eyebrow-small">ACTIVE STORY SOUNDTRACK</span>
              <h4>{st.title}</h4>
              <p className="sound-meta-line">
                {st.artist} ·{' '}
                {st.source === 'licensed-catalogue'
                  ? 'Licensed Studio Original'
                  : st.source === 'ai-imported'
                    ? 'ACE-Step AI Import'
                    : st.source === 'extracted-local'
                      ? 'Extracted Local Video Audio'
                      : st.source === 'original-sound'
                        ? 'Procedural Audio'
                        : 'Personal Local Audio'}{' '}
                ·{' '}
                <span className="sound-time-num">
                  {st.trimStartSec.toFixed(1)}s – {st.trimEndSec.toFixed(1)}s
                  {st.startOffsetSec ? ` · offset +${st.startOffsetSec.toFixed(1)}s` : ''}
                </span>
              </p>
              <p className="sound-rights-line">
                <ShieldCheck size={13} /> {st.rightsVerified ? 'Verified for Wrapped preview & video export' : 'Requires rights confirmation before export'}
              </p>
            </div>
            <div className="story-active-actions">
              <button type="button" className="wrapped-primary compact" onClick={previewActiveSoundtrack}>
                {playerSnap.currentItem?.id === st.trackId && playerSnap.status === 'playing'
                  ? <><Pause size={14} /> Pause</>
                  : <><Play size={14} /> Preview</>}
              </button>
              <button
                type="button"
                className="wrapped-outline compact"
                onClick={() => {
                  onProjectPatch({ soundtrack: undefined });
                  notify('Soundtrack removed from this Wrapped project.');
                }}
              >
                <Trash2 size={13} /> Remove
              </button>
            </div>
          </div>

          <div className="story-mix-sliders">
            <label>
              <span><Sliders size={13} /> Start trim</span>
              <input
                type="range"
                min={0}
                max={Math.max(0.5, st.durationSec - 1)}
                step={0.5}
                value={st.trimStartSec}
                onChange={e => updateSoundtrack({ trimStartSec: Number(e.target.value) })}
              />
              <small className="sound-time-num">{st.trimStartSec.toFixed(1)}s</small>
            </label>

            <label>
              <span><Sliders size={13} /> End trim</span>
              <input
                type="range"
                min={Math.min(st.durationSec, st.trimStartSec + 0.5)}
                max={st.durationSec}
                step={0.5}
                value={st.trimEndSec}
                onChange={e => updateSoundtrack({ trimEndSec: Number(e.target.value) })}
              />
              <small className="sound-time-num">{st.trimEndSec.toFixed(1)}s</small>
            </label>

            <label>
              <span>Story start offset</span>
              <input
                type="range"
                min={0}
                max={20}
                step={0.5}
                value={st.startOffsetSec || 0}
                onChange={e => updateSoundtrack({ startOffsetSec: Number(e.target.value) })}
              />
              <small className="sound-time-num">+{(st.startOffsetSec || 0).toFixed(1)}s</small>
            </label>

            <label>
              <span><Volume2 size={13} /> Music volume</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={st.volume}
                onChange={e => updateSoundtrack({ volume: Number(e.target.value) })}
              />
              <small className="sound-time-num">{Math.round(st.volume * 100)}%</small>
            </label>

            <label>
              <span>Fade in</span>
              <input
                type="range"
                min={0}
                max={4}
                step={0.2}
                value={st.fadeInSec}
                onChange={e => updateSoundtrack({ fadeInSec: Number(e.target.value) })}
              />
              <small className="sound-time-num">{st.fadeInSec.toFixed(1)}s</small>
            </label>

            <label>
              <span>Fade out</span>
              <input
                type="range"
                min={0}
                max={4}
                step={0.2}
                value={st.fadeOutSec}
                onChange={e => updateSoundtrack({ fadeOutSec: Number(e.target.value) })}
              />
              <small className="sound-time-num">{st.fadeOutSec.toFixed(1)}s</small>
            </label>

            <label className="story-loop-check">
              <input
                type="checkbox"
                checked={st.loop}
                onChange={e => updateSoundtrack({ loop: e.target.checked })}
              />
              <span>Loop soundtrack across full story length</span>
            </label>
          </div>

          {/* Optional Narration & Balance */}
          <div className="story-narration-row">
            <label>
              <span><Mic size={13} /> Optional voice narration (from rights-confirmed My Audio)</span>
              <select
                value={st.narrationAssetId || ''}
                onChange={e => {
                  const id = e.target.value;
                  const found = confirmedUserAudio.find(a => a.id === id);
                  updateSoundtrack({
                    narrationAssetId: found?.id || undefined,
                    narrationTitle: found?.title || undefined,
                  });
                }}
              >
                <option value="">No narration track</option>
                {confirmedUserAudio.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.title} ({formatDurationTime(a.durationSec)})
                  </option>
                ))}
              </select>
            </label>

            {st.narrationAssetId && (
              <>
                <label>
                  <span>Narration level</span>
                  <input
                    type="range"
                    min={0.2}
                    max={1}
                    step={0.05}
                    value={st.narrationVolume}
                    onChange={e => updateSoundtrack({ narrationVolume: Number(e.target.value) })}
                  />
                  <small className="sound-time-num">{Math.round(st.narrationVolume * 100)}%</small>
                </label>
                <label>
                  <span>Music ducking under voice</span>
                  <input
                    type="range"
                    min={0.05}
                    max={0.7}
                    step={0.05}
                    value={st.musicDuckingVolume}
                    onChange={e => updateSoundtrack({ musicDuckingVolume: Number(e.target.value) })}
                  />
                  <small className="sound-time-num">{Math.round(st.musicDuckingVolume * 100)}%</small>
                </label>
              </>
            )}
          </div>
        </div>
      )}

      {/* Scene-specific Sound Effects */}
      <div className="story-soundtrack-block">
        <div className="story-soundtrack-subhead">
          <strong>2. Scene sound effects ({scenes.filter(s => !s.hidden).length} visible scenes)</strong>
          <span className="sound-meta-line">Assign original sound effects to trigger when a scene appears during export.</span>
        </div>
        <div className="story-scene-sfx-list">
          {scenes.filter(s => !s.hidden).map((scene, idx) => {
            const currentSfxId = scene.soundEffectId || st?.sceneCues?.find(c => c.sceneId === scene.id)?.soundEffectId || '';
            const currentSfx = currentSfxId ? getSoundEffectById(currentSfxId) : undefined;
            const currentCustomSfx = !currentSfx && currentSfxId
              ? savedProceduralSfx.find(a => a.id === currentSfxId)
              : undefined;
            return (
              <div key={scene.id} className="story-scene-sfx-row">
                <div className="story-scene-sfx-label">
                  <span className="sound-rank-num">{String(idx + 1).padStart(2, '0')}</span>
                  <div>
                    <strong>{scene.title || scene.label}</strong>
                    <span className="sound-meta-line">{scene.label} · {scene.durationSec}s</span>
                  </div>
                </div>
                <div className="story-scene-sfx-controls">
                  <select
                    value={currentSfxId}
                    onChange={e => updateSceneSfx(scene.id, e.target.value)}
                    aria-label={`Sound effect for scene ${scene.title}`}
                  >
                    <option value="">No sound effect</option>
                    <optgroup label="Built-in Original Sound Effects">
                      {ORIGINAL_SOUND_EFFECTS.map(sfx => (
                        <option key={sfx.id} value={sfx.id}>
                          {sfx.title} ({sfx.categoryLabel} · {sfx.durationSec.toFixed(1)}s)
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Procedural Studio Transitions & Accents">
                      {PROCEDURAL_SFX_TEMPLATES.map(sfx => (
                        <option key={sfx.id} value={sfx.id}>
                          {sfx.label} ({sfx.category} · {sfx.defaultDurationSec.toFixed(1)}s)
                        </option>
                      ))}
                    </optgroup>
                    {savedProceduralSfx.length > 0 && (
                      <optgroup label="My Procedural Sound Effects">
                        {savedProceduralSfx.map(sfx => (
                          <option key={sfx.id} value={sfx.id}>
                            {sfx.title} (Procedural · {sfx.durationSec.toFixed(1)}s)
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  {(currentSfx || currentCustomSfx) && (
                    <button
                      type="button"
                      className="sound-icon-btn"
                      onClick={() => {
                        if (currentSfx) void audioPlaybackService.playItem(sfxToPlayable(currentSfx));
                        else if (currentCustomSfx) void audioPlaybackService.playItem(userAudioToPlayable(currentCustomSfx));
                      }}
                      aria-label={`Preview ${(currentSfx || currentCustomSfx)!.title}`}
                      title="Preview sound effect"
                    >
                      <Play size={14} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Multitrack Ambient Soundbed Layer */}
      <div className="story-soundtrack-block">
        <div className="story-soundtrack-subhead">
          <strong>3. Ambient soundbed layer (multitrack)</strong>
          <span className="sound-meta-line">Layer a gentle looping rain, hearth, café, or meadow atmosphere beneath your music and voice.</span>
        </div>
        {(() => {
          const existingLayers = project.audioLayers || [];
          const activeAmbient = existingLayers.find(l => l.kind === 'ambient');
          const setAmbient = (templateId: string) => {
            const others = existingLayers.filter(l => l.kind !== 'ambient');
            if (!templateId) {
              onProjectPatch({ audioLayers: others });
              notify('Ambient soundbed removed.');
              return;
            }
            const tpl = AMBIENT_SOUNDSCAPE_TEMPLATES.find(a => a.id === templateId);
            if (!tpl) return;
            onProjectPatch({
              audioLayers: [
                ...others,
                {
                  id: `layer-ambient-${tpl.id}`,
                  kind: 'ambient',
                  title: tpl.label,
                  assetId: tpl.id,
                  startAtSec: 0,
                  durationSec: tpl.defaultDurationSec,
                  volume: activeAmbient?.volume ?? 0.28,
                  fadeInSec: 1.2,
                  fadeOutSec: 1.5,
                },
              ],
            });
            notify(`Ambient soundbed "${tpl.label}" layered into the project mix.`);
          };
          const updateAmbientVolume = (vol: number) => {
            if (!activeAmbient) return;
            onProjectPatch({
              audioLayers: existingLayers.map(l => (l.id === activeAmbient.id ? { ...l, volume: vol } : l)),
            });
          };
          return (
            <div className="story-narration-row">
              <label>
                <span>Ambient atmosphere</span>
                <select value={activeAmbient?.assetId || ''} onChange={e => setAmbient(e.target.value)}>
                  <option value="">No ambient soundbed</option>
                  {AMBIENT_SOUNDSCAPE_TEMPLATES.map(a => (
                    <option key={a.id} value={a.id}>
                      {a.label} — {a.description}
                    </option>
                  ))}
                </select>
              </label>
              {activeAmbient && (
                <label>
                  <span>Ambient volume</span>
                  <input
                    type="range"
                    min={0.05}
                    max={0.8}
                    step={0.05}
                    value={activeAmbient.volume}
                    onChange={e => updateAmbientVolume(Number(e.target.value))}
                  />
                  <small className="sound-time-num">{Math.round(activeAmbient.volume * 100)}%</small>
                </label>
              )}
            </div>
          );
        })()}
      </div>
    </section>
  );
}
