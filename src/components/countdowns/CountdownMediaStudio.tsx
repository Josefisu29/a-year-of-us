import { useEffect, useMemo, useState } from 'react';
import { Image, Music, Save } from 'lucide-react';
import type {
  CountdownArtworkPreset,
  CountdownEvent,
  CountdownParticleStyle,
  CountdownThemeId,
} from '../../types/countdown';
import { COUNTDOWN_THEMES } from '../../lib/countdowns/countdownEngine';
import { LICENSED_MUSIC_CATALOGUE } from '../../lib/sound/licensedAudioService';
import { ORIGINAL_SOUND_EFFECTS } from '../../lib/sound/originalSoundService';
import { updateCountdown } from '../../lib/countdowns/countdownClient';

interface CountdownMediaStudioProps {
  events: CountdownEvent[];
  onUpdated: () => void;
  onToast: (message: string) => void;
}

const ARTWORK_PRESETS: { id: CountdownArtworkPreset; label: string }[] = [
  { id: 'new-year-midnight', label: 'New Year Midnight Skyline' },
  { id: 'christmas-hearth', label: 'Christmas Hearth & Pine' },
  { id: 'valentines-petals', label: 'Valentine Conservatory Petals' },
  { id: 'independence-heritage', label: 'National Heritage Emerald' },
  { id: 'cultural-lanterns', label: 'Cultural Brass Lanterns' },
  { id: 'seasonal-solstice', label: 'Seasonal Solstice Horizon' },
  { id: 'personal-botanical', label: 'Botanical Forest Keepsake' },
  { id: 'personal-champagne', label: 'Warm Champagne Celebration' },
];

const PARTICLE_STYLES: { id: CountdownParticleStyle; label: string }[] = [
  { id: 'fireworks', label: 'Fireworks' },
  { id: 'snowfall', label: 'Snowfall' },
  { id: 'petals', label: 'Rose Petals' },
  { id: 'lanterns', label: 'Floating Lanterns' },
  { id: 'gold-motes', label: 'Gold Dust Motes' },
  { id: 'none', label: 'Calm / None' },
];

export default function CountdownMediaStudio({
  events,
  onUpdated,
  onToast,
}: CountdownMediaStudioProps) {
  const [selectedEventId, setSelectedEventId] = useState<string>(events[0]?.id || '');
  const selectedEvent = useMemo(
    () => events.find(e => e.id === selectedEventId) || events[0] || null,
    [events, selectedEventId]
  );

  const [themeId, setThemeId] = useState<CountdownThemeId>('new-year');
  const [artworkPreset, setArtworkPreset] = useState<CountdownArtworkPreset>('new-year-midnight');
  const [particleStyle, setParticleStyle] = useState<CountdownParticleStyle>('fireworks');
  const [coverImageUrl, setCoverImageUrl] = useState('');

  const [ambientTrackId, setAmbientTrackId] = useState('');
  const [finalCountdownTrackId, setFinalCountdownTrackId] = useState('');
  const [celebrationTrackId, setCelebrationTrackId] = useState('');
  const [arrivalSfxId, setArrivalSfxId] = useState('');
  const [defaultVolume, setDefaultVolume] = useState(0.45);
  const [silentByDefault, setSilentByDefault] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!selectedEvent) return;
    setThemeId(selectedEvent.visual.themeId);
    setArtworkPreset(selectedEvent.visual.artworkPreset || 'personal-botanical');
    setParticleStyle(selectedEvent.visual.particleStyle || 'gold-motes');
    setCoverImageUrl(selectedEvent.visual.coverImageUrl || '');
    setAmbientTrackId(selectedEvent.audio.ambientTrackId || '');
    setFinalCountdownTrackId(selectedEvent.audio.finalCountdownTrackId || '');
    setCelebrationTrackId(selectedEvent.audio.celebrationTrackId || '');
    setArrivalSfxId(selectedEvent.audio.arrivalSfxId || '');
    setDefaultVolume(selectedEvent.audio.defaultVolume ?? 0.45);
    setSilentByDefault(selectedEvent.audio.silentByDefault !== false);
  }, [selectedEvent?.id, selectedEvent?.updatedAt]);

  const handleSave = async () => {
    if (!selectedEvent) return;
    setSaving(true);
    try {
      await updateCountdown(
        selectedEvent.id,
        {
          visual: {
            themeId,
            artworkPreset,
            particleStyle,
            coverImageUrl: coverImageUrl.trim(),
          },
          audio: {
            ambientTrackId: ambientTrackId || '',
            finalCountdownTrackId: finalCountdownTrackId || '',
            celebrationTrackId: celebrationTrackId || '',
            arrivalSfxId: arrivalSfxId || '',
            defaultVolume,
            silentByDefault,
          },
        },
        { asAdmin: true }
      );
      onToast(`Updated media & soundtrack assignments for "${selectedEvent.title}".`);
      onUpdated();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update event media.');
    } finally {
      setSaving(false);
    }
  };

  if (!selectedEvent) {
    return (
      <div className="cd-panel">
        <p className="muted">No countdown events available yet.</p>
      </div>
    );
  }

  const activeTheme = COUNTDOWN_THEMES[themeId] || COUNTDOWN_THEMES['personal-evergreen'];

  return (
    <div className="cd-dual-grid">
      <div className="cd-panel">
        <p className="eyebrow">COUNTDOWN MEDIA & SOUNDTRACK STUDIO</p>
        <h3>Approved Themes, Imagery & Licensed Audio Assignment</h3>
        <div className="cd-form-section">
          <label className="cd-field">
            <span>Target Countdown Event</span>
            <select
              value={selectedEvent.id}
              onChange={e => setSelectedEventId(e.target.value)}
            >
              {events.map(ev => (
                <option key={ev.id} value={ev.id}>
                  {ev.title} ({ev.kind})
                </option>
              ))}
            </select>
          </label>

          <div className="cd-two-col">
            <label className="cd-field">
              <span>
                <Image size={13} style={{ display: 'inline', marginRight: 5 }} />
                Visual Theme Palette
              </span>
              <select
                value={themeId}
                onChange={e => setThemeId(e.target.value as CountdownThemeId)}
              >
                {Object.values(COUNTDOWN_THEMES).map(t => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="cd-field">
              <span>Artwork Backdrop Preset</span>
              <select
                value={artworkPreset}
                onChange={e => setArtworkPreset(e.target.value as CountdownArtworkPreset)}
              >
                {ARTWORK_PRESETS.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="cd-two-col">
            <label className="cd-field">
              <span>Ambient Particle Atmosphere</span>
              <select
                value={particleStyle}
                onChange={e => setParticleStyle(e.target.value as CountdownParticleStyle)}
              >
                {PARTICLE_STYLES.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="cd-field">
              <span>Curated Cover Image (HTTPS URL)</span>
              <input
                type="url"
                value={coverImageUrl}
                onChange={e => setCoverImageUrl(e.target.value)}
                placeholder="https://… (leave blank for signature theme art)"
              />
            </label>
          </div>

          <div className="cd-subblock">
            <h4>
              <Music size={14} style={{ display: 'inline', marginRight: 6 }} />
              Licensed Sound Studio Tracks
            </h4>
            <div className="cd-two-col">
              <label className="cd-field">
                <span>Ambient Soundtrack</span>
                <select value={ambientTrackId} onChange={e => setAmbientTrackId(e.target.value)}>
                  <option value="">Synthesized Atmosphere / None</option>
                  {LICENSED_MUSIC_CATALOGUE.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.title} — {t.collection}
                    </option>
                  ))}
                </select>
              </label>

              <label className="cd-field">
                <span>Grand Reveal / Celebration Track</span>
                <select
                  value={celebrationTrackId}
                  onChange={e => setCelebrationTrackId(e.target.value)}
                >
                  <option value="">Match Ambient Track</option>
                  {LICENSED_MUSIC_CATALOGUE.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.title} — {t.collection}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="cd-two-col">
              <label className="cd-field">
                <span>Final Countdown Track</span>
                <select
                  value={finalCountdownTrackId}
                  onChange={e => setFinalCountdownTrackId(e.target.value)}
                >
                  <option value="">Use Ambient Track</option>
                  {LICENSED_MUSIC_CATALOGUE.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </label>

              <label className="cd-field">
                <span>Arrival Sound Effect</span>
                <select value={arrivalSfxId} onChange={e => setArrivalSfxId(e.target.value)}>
                  <option value="">Web Audio Chime</option>
                  {ORIGINAL_SOUND_EFFECTS.slice(0, 24).map(s => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({s.category})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="cd-two-col" style={{ alignItems: 'center' }}>
              <label className="cd-field">
                <span>Default Stage Volume ({Math.round(defaultVolume * 100)}%)</span>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={defaultVolume}
                  onChange={e => setDefaultVolume(Number(e.target.value))}
                />
              </label>
              <label className="cd-checkbox">
                <input
                  type="checkbox"
                  checked={silentByDefault}
                  onChange={e => setSilentByDefault(e.target.checked)}
                />
                <span>Start muted by default (recommended for autoplay safety)</span>
              </label>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            <Save size={15} /> {saving ? 'Saving Media…' : 'Save Media & Audio Settings'}
          </button>
        </div>
      </div>

      {/* Live Visual & Audio Card Preview */}
      <div className="cd-panel">
        <p className="eyebrow">VISUAL & ATMOSPHERE PREVIEW</p>
        <h3>{selectedEvent.title}</h3>
        <div
          style={{
            position: 'relative',
            borderRadius: 20,
            overflow: 'hidden',
            minHeight: 280,
            background: activeTheme.surfaceBg,
            color: activeTheme.textPrimary,
            padding: 24,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'flex-end',
            border: `1px solid ${activeTheme.accentSoft}`,
          }}
        >
          {coverImageUrl && (
            <img
              src={coverImageUrl}
              alt=""
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                opacity: 0.42,
              }}
            />
          )}
          <div style={{ position: 'relative', zIndex: 1 }}>
            <span
              style={{
                display: 'inline-block',
                fontSize: '0.72rem',
                letterSpacing: '0.14em',
                color: activeTheme.accent,
                textTransform: 'uppercase',
                marginBottom: 8,
              }}
            >
              {activeTheme.label} · {particleStyle}
            </span>
            <h4 style={{ fontSize: '1.5rem', marginBottom: 6, color: activeTheme.textPrimary }}>
              {selectedEvent.title}
            </h4>
            <p style={{ color: activeTheme.textMuted, marginBottom: 14 }}>
              {activeTheme.description}
            </p>
            <div className="row gap-xs" style={{ flexWrap: 'wrap', fontSize: '0.8rem' }}>
              <span>
                Ambient:{' '}
                <strong>
                  {LICENSED_MUSIC_CATALOGUE.find(t => t.id === ambientTrackId)?.title ||
                    'Synthesized Pad'}
                </strong>
              </span>
              <span>·</span>
              <span>
                Volume: <strong>{Math.round(defaultVolume * 100)}%</strong>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
