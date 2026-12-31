import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Check,
  Eye,
  Globe,
  ImagePlus,
  Lock,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  CountdownArtworkPreset,
  CountdownCategory,
  CountdownEvent,
  CountdownParticleStyle,
  CountdownPrivacy,
  CountdownThemeId,
  CountdownTimingMode,
  EncouragementCategory,
  MilestoneKey,
} from '../../types/countdown';
import {
  COMMON_TIMEZONES,
  COUNTDOWN_CATEGORIES,
  COUNTDOWN_THEMES,
  PERSONAL_COUNTDOWN_TEMPLATES,
  REGION_OPTIONS,
  computeCountdownSnapshot,
  getBrowserTimeZone,
  getRegionDefaultTimeZone,
  getTimeZoneOffsetSummary,
  getZonedParts,
  resolveWallClockToUtcMs,
} from '../../lib/countdowns/countdownEngine';
import { MILESTONE_LABELS } from '../../lib/countdowns/notificationEngine';
import { ARTWORK_PRESET_OPTIONS, isSafeMediaUrl, resolveEventArtworkUrl } from '../../lib/countdowns/eventArtwork';
import {
  createCountdown,
  getAuthoritativeNowMs,
  subscribeAuthoritativeTick,
  updateCountdown,
} from '../../lib/countdowns/countdownClient';
import { DEFAULT_CHOREOGRAPHY_PRESETS } from '../../celebration-animations/presets/choreographyPresets';
import { ANIMATION_REGISTRY } from '../../celebration-animations/core/AnimationRegistry';

interface CountdownCreationStudioProps {
  firebaseUid?: string | null;
  defaultDisplayName?: string;
  editingEvent?: CountdownEvent | null;
  adminGeneralMode?: boolean;
  onCancel: () => void;
  onSaved: (event: CountdownEvent) => void;
  onToast: (message: string) => void;
}

const ALL_MILESTONES: MilestoneKey[] = [
  '30d',
  '14d',
  '7d',
  '3d',
  '1d',
  '12h',
  '6h',
  '1h',
  '30m',
  '10m',
  '1m',
  'arrival',
  'post-event',
];

const ENCOURAGEMENT_OPTIONS: { id: EncouragementCategory; label: string }[] = [
  { id: 'celebration', label: 'Celebration' },
  { id: 'hope', label: 'Hope' },
  { id: 'gratitude', label: 'Gratitude' },
  { id: 'encouragement', label: 'Encouragement' },
  { id: 'excitement', label: 'Excitement' },
  { id: 'reflection', label: 'Reflection' },
  { id: 'love', label: 'Love' },
  { id: 'friendship', label: 'Friendship' },
  { id: 'new-beginnings', label: 'New Beginnings' },
];

const STEPS = [
  { id: 1, label: 'Occasion' },
  { id: 2, label: 'Date & Time' },
  { id: 3, label: 'Visuals & Audio' },
  { id: 4, label: 'Messages' },
  { id: 5, label: 'Privacy & Publish' },
];

function defaultFutureDateStr(): string {
  const d = new Date(Date.now() + 30 * 86400 * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export default function CountdownCreationStudio({
  firebaseUid,
  defaultDisplayName,
  editingEvent,
  adminGeneralMode = false,
  onCancel,
  onSaved,
  onToast,
}: CountdownCreationStudioProps) {
  const browserTz = useMemo(() => getBrowserTimeZone(), []);
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [nowMs, setNowMs] = useState(() => getAuthoritativeNowMs());

  const initialDate = useMemo(() => {
    if (editingEvent?.wallClock) {
      const y = editingEvent.wallClock.year || new Date().getFullYear();
      return `${y}-${pad2(editingEvent.wallClock.month)}-${pad2(editingEvent.wallClock.day)}`;
    }
    if (editingEvent?.targetUtc) {
      const ms = Date.parse(editingEvent.targetUtc);
      if (Number.isFinite(ms)) {
        const parts = getZonedParts(ms, editingEvent.timeZone || browserTz);
        return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
      }
      return editingEvent.targetUtc.slice(0, 10);
    }
    return defaultFutureDateStr();
  }, [editingEvent, browserTz]);

  const initialTime = useMemo(() => {
    if (editingEvent?.wallClock) {
      return `${pad2(editingEvent.wallClock.hour)}:${pad2(editingEvent.wallClock.minute)}`;
    }
    if (editingEvent?.targetUtc) {
      const ms = Date.parse(editingEvent.targetUtc);
      if (Number.isFinite(ms)) {
        const parts = getZonedParts(ms, editingEvent.timeZone || browserTz);
        return `${pad2(parts.hour)}:${pad2(parts.minute)}`;
      }
      return editingEvent.targetUtc.slice(11, 16);
    }
    return '00:00';
  }, [editingEvent, browserTz]);

  const initialEndDate = useMemo(() => {
    if (!editingEvent?.endUtc) return '';
    const ms = Date.parse(editingEvent.endUtc);
    if (Number.isFinite(ms)) {
      const parts = getZonedParts(ms, editingEvent.timeZone || browserTz);
      return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
    }
    return editingEvent.endUtc.slice(0, 10);
  }, [editingEvent, browserTz]);

  const [kind, setKind] = useState<'personal' | 'general'>(
    editingEvent?.kind || (adminGeneralMode ? 'general' : 'personal')
  );
  const [title, setTitle] = useState(editingEvent?.title || '');
  const [subtitle, setSubtitle] = useState(editingEvent?.subtitle || '');
  const [description, setDescription] = useState(editingEvent?.description || '');
  const [category, setCategory] = useState<CountdownCategory>(
    editingEvent?.category || (adminGeneralMode ? 'worldwide' : 'personal')
  );
  const [region, setRegion] = useState(editingEvent?.regions?.[0] || 'GLOBAL');
  const [locationLabel, setLocationLabel] = useState(editingEvent?.locationLabel || 'Your Timezone');
  const [ownerDisplayName, setOwnerDisplayName] = useState(
    editingEvent?.ownerDisplayName || defaultDisplayName || ''
  );

  const [dateStr, setDateStr] = useState(initialDate);
  const [timeStr, setTimeStr] = useState(initialTime);
  const [endDateStr, setEndDateStr] = useState(initialEndDate);
  const [timeZone, setTimeZone] = useState(editingEvent?.timeZone || browserTz);
  const [tzCustomized, setTzCustomized] = useState(Boolean(editingEvent?.timeZone));
  const [timingMode, setTimingMode] = useState<CountdownTimingMode>(
    editingEvent?.timingMode || 'selected-location'
  );
  const [recurrence, setRecurrence] = useState<'none' | 'annual'>(editingEvent?.recurrence || 'none');
  const [allowTimezoneSwitch, setAllowTimezoneSwitch] = useState(editingEvent?.allowTimezoneSwitch ?? true);

  const [themeId, setThemeId] = useState<CountdownThemeId>(editingEvent?.visual.themeId || 'personal-evergreen');
  const [artworkPreset, setArtworkPreset] = useState<CountdownArtworkPreset>(
    editingEvent?.visual.artworkPreset || 'personal-botanical'
  );
  const [coverImageUrl, setCoverImageUrl] = useState(editingEvent?.visual.coverImageUrl || '');
  const [backgroundVideoUrl, setBackgroundVideoUrl] = useState(editingEvent?.visual.backgroundVideoUrl || '');
  const [typography, setTypography] = useState<CountdownEvent['visual']['typography']>(
    editingEvent?.visual.typography || 'editorial-serif'
  );
  const [countdownStyle] = useState<CountdownEvent['visual']['countdownStyle']>(
    editingEvent?.visual.countdownStyle || 'classic-grid'
  );
  const [particleStyle, setParticleStyle] = useState<CountdownParticleStyle>(
    editingEvent?.visual.particleStyle || 'gold-motes'
  );
  const [ambientTrackId, setAmbientTrackId] = useState(editingEvent?.audio.ambientTrackId || 'amb-gentle-hearth');
  const [preferredPresetId, setPreferredPresetId] = useState(editingEvent?.preferredPresetId || '');
  const [preferredAnimationId, setPreferredAnimationId] = useState(editingEvent?.preferredAnimationId || '');

  const [personalMessage, setPersonalMessage] = useState(editingEvent?.personalMessage || '');
  const [storyPurpose, setStoryPurpose] = useState(editingEvent?.story?.purpose || '');
  const [completionStory, setCompletionStory] = useState(
    editingEvent?.story?.completionStory || editingEvent?.afterglow.celebrationMessage || ''
  );
  const [wishPrompt, setWishPrompt] = useState(editingEvent?.wishPrompt || '');
  const [greetingHeadline, setGreetingHeadline] = useState(
    editingEvent?.afterglow.greetingHeadline || 'The moment has arrived!'
  );
  const [celebrationMessage, setCelebrationMessage] = useState(
    editingEvent?.afterglow.celebrationMessage || 'Wishing everyone joy, gratitude, and unforgettable memories.'
  );
  const [thankYouMessage, setThankYouMessage] = useState(
    editingEvent?.afterglow.thankYouMessage || 'Thank you for counting down with us.'
  );
  const [afterglowHours, setAfterglowHours] = useState(editingEvent?.afterglow.durationHours ?? 48);
  const [encouragementCategory, setEncouragementCategory] = useState<EncouragementCategory>(
    editingEvent?.encouragementCategory || 'celebration'
  );
  const [milestones, setMilestones] = useState<MilestoneKey[]>(
    editingEvent?.milestones || ['14d', '7d', '1d', '12h', '1h', '10m', 'arrival', 'post-event']
  );

  const [privacy, setPrivacy] = useState<CountdownPrivacy>(
    editingEvent?.privacy || (adminGeneralMode ? 'public' : 'private')
  );
  const [privatePasscode, setPrivatePasscode] = useState('');
  const [clearExistingPasscode, setClearExistingPasscode] = useState(false);
  const [featured, setFeatured] = useState(editingEvent?.featured ?? false);
  const [allowJoin, setAllowJoin] = useState(editingEvent?.participation.allowJoin ?? true);
  const [allowWishes, setAllowWishes] = useState(editingEvent?.participation.allowWishes ?? true);
  const [wishModerationMode, setWishModerationMode] = useState<'auto-filter' | 'pre-moderated'>(
    editingEvent?.participation.wishModerationMode || 'auto-filter'
  );
  const [allowCountryRepresentation, setAllowCountryRepresentation] = useState(
    editingEvent?.participation.allowCountryRepresentation ?? true
  );

  useEffect(() => {
    return subscribeAuthoritativeTick(setNowMs);
  }, []);

  const applyTemplate = (templateId: string) => {
    const tpl = PERSONAL_COUNTDOWN_TEMPLATES.find(t => t.id === templateId);
    if (!tpl) return;
    setTitle(prev => (prev.trim() ? prev : tpl.label));
    setSubtitle(tpl.defaultSubtitle);
    setCategory(tpl.category);
    setTimingMode(tpl.timingMode);
    if (tpl.timingMode === 'recurring') {
      setRecurrence('annual');
    }
    setThemeId(tpl.themeId);
    setParticleStyle(COUNTDOWN_THEMES[tpl.themeId]?.defaultParticles || 'gold-motes');
    setEncouragementCategory(tpl.encouragementCategory);
    setGreetingHeadline(tpl.defaultAfterglowHeadline);
    setCelebrationMessage(tpl.defaultMessage);
    onToast(`Applied "${tpl.label}" template.`);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      onToast('Please upload a JPG, PNG, or WebP image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      onToast('Cover image must be 2 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && isSafeMediaUrl(reader.result)) {
        setCoverImageUrl(reader.result);
        onToast('Custom cover image attached.');
      }
    };
    reader.readAsDataURL(file);
  };

  const toggleMilestone = (m: MilestoneKey) => {
    setMilestones(prev => (prev.includes(m) ? prev.filter(x => x !== m) : [...prev, m]));
  };

  const computedTarget = useMemo(() => {
    const [y, mo, d] = dateStr.split('-').map(Number);
    const [h, mi] = timeStr.split(':').map(Number);
    const year = Number.isFinite(y) ? y : new Date().getFullYear() + 1;
    const month = Number.isFinite(mo) ? mo : 1;
    const day = Number.isFinite(d) ? d : 1;
    const hour = Number.isFinite(h) ? h : 0;
    const minute = Number.isFinite(mi) ? mi : 0;
    const ms = resolveWallClockToUtcMs(year, month, day, hour, minute, 0, timeZone);
    const targetUtc = Number.isFinite(ms) ? new Date(ms).toISOString() : new Date(Date.now() + 86400_000).toISOString();
    let endUtc: string | undefined;
    if (timingMode === 'multi-day' && endDateStr) {
      const [ey, emo, ed] = endDateStr.split('-').map(Number);
      const ems = resolveWallClockToUtcMs(
        ey || year,
        emo || month,
        ed || day,
        23,
        59,
        59,
        timeZone
      );
      if (Number.isFinite(ems) && ems > ms) endUtc = new Date(ems).toISOString();
    }
    return {
      targetUtc,
      endUtc,
      wallClock: {
        year: timingMode === 'recurring' || recurrence === 'annual' ? undefined : year,
        month,
        day,
        hour,
        minute,
        second: 0,
      },
    };
  }, [dateStr, timeStr, endDateStr, timeZone, timingMode, recurrence]);

  const previewEvent: CountdownEvent = useMemo(
    () => ({
      id: editingEvent?.id || 'preview',
      slug: 'preview',
      kind,
      title: title.trim() || 'Your Celebration Title',
      subtitle: subtitle.trim() || 'Counting down together with the people who matter.',
      description: description.trim() || subtitle.trim() || 'A meaningful moment on the horizon.',
      category,
      regions: [region],
      countryCode: region !== 'GLOBAL' && region !== 'ALL' ? region : undefined,
      locationLabel: locationLabel.trim() || timeZone,
      timingMode,
      targetUtc: computedTarget.targetUtc,
      endUtc: computedTarget.endUtc,
      wallClock: computedTarget.wallClock,
      timeZone,
      allowTimezoneSwitch,
      recurrence: timingMode === 'recurring' ? 'annual' : recurrence,
      privacy,
      lifecycleStatus: 'published',
      featured,
      ownerId: editingEvent?.ownerId || 'preview',
      ownerDisplayName: ownerDisplayName.trim() || defaultDisplayName || 'You',
      personalMessage: personalMessage.trim() || undefined,
      visual: {
        themeId,
        artworkPreset,
        coverImageUrl: coverImageUrl.trim() || undefined,
        backgroundVideoUrl: backgroundVideoUrl.trim() || undefined,
        typography,
        countdownStyle,
        particleStyle,
        enableParallax: true,
      },
      audio: {
        ambientTrackId,
        arrivalSfxId: 'sfx-celebration-chime',
        defaultVolume: 0.45,
        silentByDefault: true,
      },
      participation: {
        allowJoin,
        allowWishes,
        wishModerationMode,
        allowReactions: true,
        allowCountryRepresentation,
        showParticipantList: true,
      },
      afterglow: {
        durationHours: afterglowHours,
        greetingHeadline: greetingHeadline.trim() || 'The moment has arrived!',
        celebrationMessage: celebrationMessage.trim(),
        thankYouMessage: thankYouMessage.trim(),
        allowMemoryPreservation: true,
        showNextCelebrations: true,
      },
      milestones,
      milestoneMessages: [],
      encouragementCategory,
      metrics: editingEvent?.metrics || {
        verifiedParticipants: 0,
        activeMembers: 0,
        liveViewers: 0,
        wishCount: 0,
        reactionCount: 0,
        shareCount: 0,
        impressions: 0,
        visits: 0,
        stageVisits: 0,
        completions: 0,
      },
      createdAt: editingEvent?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
    [
      editingEvent,
      kind,
      title,
      subtitle,
      description,
      category,
      region,
      locationLabel,
      timingMode,
      computedTarget,
      timeZone,
      allowTimezoneSwitch,
      recurrence,
      privacy,
      featured,
      ownerDisplayName,
      defaultDisplayName,
      personalMessage,
      themeId,
      artworkPreset,
      coverImageUrl,
      backgroundVideoUrl,
      typography,
      countdownStyle,
      particleStyle,
      ambientTrackId,
      allowJoin,
      allowWishes,
      wishModerationMode,
      allowCountryRepresentation,
      afterglowHours,
      greetingHeadline,
      celebrationMessage,
      thankYouMessage,
      milestones,
      encouragementCategory,
    ]
  );

  const previewSnap = useMemo(
    () =>
      computeCountdownSnapshot(
        previewEvent,
        nowMs,
        timingMode === 'local-time' ? timeZone : browserTz,
        timingMode === 'local-time' ? timeZone : undefined
      ),
    [previewEvent, nowMs, timingMode, timeZone, browserTz]
  );
  const previewTheme = COUNTDOWN_THEMES[themeId] || COUNTDOWN_THEMES['personal-evergreen'];
  const previewArtwork = resolveEventArtworkUrl(previewEvent);

  const handleSubmit = async (lifecycleStatus: 'draft' | 'published') => {
    if (!title.trim() || title.trim().length < 2) {
      onToast('Please enter a title for your countdown (at least 2 characters).');
      setStep(1);
      return;
    }
    if (coverImageUrl.trim() && !isSafeMediaUrl(coverImageUrl.trim())) {
      onToast('Cover image URL must be a valid HTTPS URL or uploaded image.');
      setStep(3);
      return;
    }
    if (backgroundVideoUrl.trim() && !isSafeMediaUrl(backgroundVideoUrl.trim())) {
      onToast('Background video URL must be a valid HTTPS URL.');
      setStep(3);
      return;
    }
    setSaving(true);
    try {
      if (privacy === 'private' && privatePasscode.trim() && privatePasscode.trim().length < 4) {
        onToast('Private event passcode must be at least 4 characters.');
        setStep(5);
        setSaving(false);
        return;
      }
      const payload: Record<string, unknown> = {
        kind,
        title: title.trim(),
        subtitle: subtitle.trim(),
        description: description.trim() || subtitle.trim() || title.trim(),
        category,
        regions: [region],
        countryCode: region !== 'GLOBAL' && region !== 'ALL' ? region : undefined,
        locationLabel: locationLabel.trim() || timeZone,
        timingMode,
        targetUtc: computedTarget.targetUtc,
        endUtc: computedTarget.endUtc,
        wallClock: computedTarget.wallClock,
        timeZone,
        allowTimezoneSwitch,
        recurrence: timingMode === 'recurring' ? 'annual' : recurrence,
        privacy,
        lifecycleStatus,
        featured: adminGeneralMode ? featured : false,
        ownerDisplayName: ownerDisplayName.trim() || defaultDisplayName || 'Community Member',
        personalMessage: personalMessage.trim() || undefined,
        wishPrompt: wishPrompt.trim() || undefined,
        preferredPresetId: preferredPresetId || undefined,
        preferredAnimationId: preferredAnimationId || undefined,
        story: {
          purpose: storyPurpose.trim() || `${title.trim()} Celebration`,
          intro: subtitle.trim() || `Counting down to ${title.trim()}`,
          welcomeMessage: personalMessage.trim(),
          journeyMessages: [],
          encouragementMessages: [],
          finalAnticipationMessage: `Almost time for ${title.trim()} — gather close!`,
          completionStory: completionStory.trim() || celebrationMessage.trim(),
          postEventMessage: thankYouMessage.trim(),
          approvalStatus: 'approved',
        },
        visual: previewEvent.visual,
        audio: previewEvent.audio,
        participation: previewEvent.participation,
        afterglow: previewEvent.afterglow,
        milestones,
        encouragementCategory,
      };
      if (privacy === 'private' && privatePasscode.trim()) {
        payload.passcode = privatePasscode.trim();
      } else if (clearExistingPasscode) {
        payload.clearPasscode = true;
      }

      if (editingEvent) {
        const res = await updateCountdown(editingEvent.id, payload, {
          firebaseUid,
          asAdmin: adminGeneralMode || editingEvent.kind === 'general',
        });
        onToast(`Updated "${res.event.title}".`);
        onSaved(res.event);
      } else {
        const res = await createCountdown(payload, {
          firebaseUid,
          asAdmin: adminGeneralMode || kind === 'general',
        });
        onToast(
          lifecycleStatus === 'draft'
            ? `Saved "${res.event.title}" as a draft.`
            : `Published "${res.event.title}"!`
        );
        onSaved(res.event);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save countdown.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="cd-studio-page">
      <header className="cd-page-header">
        <div>
          <p className="eyebrow">
            {editingEvent
              ? 'EDIT COUNTDOWN'
              : adminGeneralMode
                ? 'GENERAL EVENT STUDIO'
                : 'PERSONAL COUNTDOWN STUDIO'}
          </p>
          <h2>{editingEvent ? `Editing ${editingEvent.title}` : 'Design a living countdown experience'}</h2>
          <p className="muted">
            Start from a curated template or build from scratch. Your live preview updates on every choice.
          </p>
        </div>
        <button type="button" className="btn btn-soft" onClick={onCancel}>
          <ArrowLeft size={15} /> Back
        </button>
      </header>

      {/* Stepper */}
      <nav className="cd-stepper" aria-label="Creation steps">
        {STEPS.map(s => (
          <button
            key={s.id}
            type="button"
            className={`cd-step-btn ${step === s.id ? 'active' : step > s.id ? 'done' : ''}`}
            onClick={() => setStep(s.id)}
          >
            <span className="cd-step-num">{step > s.id ? <Check size={13} /> : s.id}</span>
            <span>{s.label}</span>
          </button>
        ))}
      </nav>

      <div className="cd-studio-layout">
        {/* Left: Wizard Form */}
        <div className="cd-panel cd-studio-form">
          {step === 1 && (
            <div className="cd-form-section">
              {!editingEvent && !adminGeneralMode && (
                <div className="cd-subblock">
                  <label className="cd-field-label">Quick-start templates</label>
                  <div className="cd-template-grid">
                    {PERSONAL_COUNTDOWN_TEMPLATES.map(tpl => (
                      <button
                        key={tpl.id}
                        type="button"
                        className="cd-template-card"
                        onClick={() => applyTemplate(tpl.id)}
                      >
                        <Sparkles size={14} />
                        <strong>{tpl.label}</strong>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {adminGeneralMode && (
                <label className="cd-field">
                  <span>Event Collection</span>
                  <select value={kind} onChange={e => setKind(e.target.value as 'general' | 'personal')}>
                    <option value="general">General / Official Platform Event</option>
                    <option value="personal">Personal Event</option>
                  </select>
                </label>
              )}

              <label className="cd-field">
                <span>Event title *</span>
                <input
                  type="text"
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder="e.g., Amara & Tunde's Wedding, Mom's 60th Birthday, Graduation Day"
                  maxLength={120}
                />
              </label>

              <label className="cd-field">
                <span>Subtitle</span>
                <input
                  type="text"
                  value={subtitle}
                  onChange={e => setSubtitle(e.target.value)}
                  placeholder="A short poetic line shown beneath the title"
                  maxLength={180}
                />
              </label>

              <label className="cd-field">
                <span>Description</span>
                <textarea
                  rows={3}
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder="Share the story behind this moment and what guests can look forward to…"
                  maxLength={1200}
                />
              </label>

              <div className="cd-form-two-col">
                <label className="cd-field">
                  <span>Category</span>
                  <select value={category} onChange={e => setCategory(e.target.value as CountdownCategory)}>
                    {COUNTDOWN_CATEGORIES.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="cd-field">
                  <span>Region / Country</span>
                  <select
                    value={region}
                    onChange={e => {
                      const nextRegion = e.target.value;
                      setRegion(nextRegion);
                      const regionTz = getRegionDefaultTimeZone(nextRegion);
                      if (!editingEvent && !tzCustomized && regionTz) {
                        setTimeZone(regionTz);
                      }
                    }}
                  >
                    {REGION_OPTIONS.filter(r => r.code !== 'ALL').map(r => (
                      <option key={r.code} value={r.code}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="cd-form-two-col">
                <label className="cd-field">
                  <span>Location label</span>
                  <input
                    type="text"
                    value={locationLabel}
                    onChange={e => setLocationLabel(e.target.value)}
                    placeholder="e.g., Lagos, London, or Worldwide"
                    maxLength={80}
                  />
                </label>
                <label className="cd-field">
                  <span>Host display name</span>
                  <input
                    type="text"
                    value={ownerDisplayName}
                    onChange={e => setOwnerDisplayName(e.target.value)}
                    placeholder="Your name"
                    maxLength={80}
                  />
                </label>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="cd-form-section">
              <div className="cd-form-two-col">
                <label className="cd-field">
                  <span>Target date *</span>
                  <input type="date" value={dateStr} onChange={e => setDateStr(e.target.value)} />
                </label>
                <label className="cd-field">
                  <span>Target time *</span>
                  <input type="time" value={timeStr} onChange={e => setTimeStr(e.target.value)} />
                </label>
              </div>

              <label className="cd-field">
                <span>Timing mode</span>
                <select
                  value={timingMode}
                  onChange={e => setTimingMode(e.target.value as CountdownTimingMode)}
                >
                  <option value="local-time">Participant Local Time (each person celebrates at this wall-clock time — recommended for New Year)</option>
                  <option value="fixed-global">Fixed Global Moment (one shared instant worldwide)</option>
                  <option value="selected-location">Selected Location Timezone (tied to primary city below)</option>
                  <option value="multi-day">Multi-Day Celebration (has start & end date)</option>
                  <option value="recurring">Recurring Annual Celebration (auto-rolls next year)</option>
                </select>
                <small className="muted">
                  {timingMode === 'local-time'
                    ? 'Each participant receives reminders and their arrival celebration according to their own IANA timezone.'
                    : timingMode === 'fixed-global'
                      ? 'Everyone worldwide reaches zero at the exact same UTC instant.'
                      : 'Counts down to the wall-clock time in the primary location timezone selected below.'}
                </small>
              </label>

              {timingMode === 'multi-day' && (
                <label className="cd-field">
                  <span>Celebration end date</span>
                  <input type="date" value={endDateStr} onChange={e => setEndDateStr(e.target.value)} />
                </label>
              )}

              <label className="cd-field">
                <span>Primary IANA Timezone</span>
                <select
                  value={timeZone}
                  onChange={e => {
                    setTimeZone(e.target.value);
                    setTzCustomized(true);
                  }}
                >
                  {!COMMON_TIMEZONES.some(tz => tz.id === browserTz) && (
                    <option value={browserTz}>
                      Detected: {browserTz} ({getTimeZoneOffsetSummary(browserTz, nowMs)})
                    </option>
                  )}
                  {editingEvent?.timeZone &&
                    editingEvent.timeZone !== browserTz &&
                    !COMMON_TIMEZONES.some(tz => tz.id === editingEvent.timeZone) && (
                      <option value={editingEvent.timeZone}>
                        Event: {editingEvent.timeZone} ({getTimeZoneOffsetSummary(editingEvent.timeZone, nowMs)})
                      </option>
                    )}
                  {COMMON_TIMEZONES.map(tz => (
                    <option key={tz.id} value={tz.id}>
                      {tz.label} — {tz.id} ({getTimeZoneOffsetSummary(tz.id, nowMs)})
                    </option>
                  ))}
                </select>
                {(() => {
                  const regionTz = getRegionDefaultTimeZone(region);
                  if (!regionTz || regionTz === timeZone) return null;
                  return (
                    <small className="muted" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                      <span>Region default for {region}: {regionTz}</span>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={() => {
                          setTimeZone(regionTz);
                          setTzCustomized(true);
                        }}
                      >
                        Match region timezone
                      </button>
                    </small>
                  );
                })()}
              </label>

              <div className="cd-form-two-col">
                <label className="cd-field">
                  <span>Recurrence</span>
                  <select value={recurrence} onChange={e => setRecurrence(e.target.value as 'none' | 'annual')}>
                    <option value="none">One-time milestone</option>
                    <option value="annual">Repeats every year</option>
                  </select>
                </label>
                <label className="cd-check-row cd-check-align">
                  <input
                    type="checkbox"
                    checked={allowTimezoneSwitch}
                    onChange={e => setAllowTimezoneSwitch(e.target.checked)}
                  />
                  <span>Allow viewers to preview other timezones</span>
                </label>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="cd-form-section">
              <div className="cd-subblock">
                <label className="cd-field-label">Visual theme</label>
                <div className="cd-theme-grid">
                  {Object.values(COUNTDOWN_THEMES).map(t => (
                    <button
                      key={t.id}
                      type="button"
                      className={`cd-theme-chip ${themeId === t.id ? 'active' : ''}`}
                      onClick={() => {
                        setThemeId(t.id);
                        setParticleStyle(t.defaultParticles);
                      }}
                    >
                      <span className="cd-theme-swatch" style={{ background: t.surfaceBg }} />
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="cd-form-two-col">
                <label className="cd-field">
                  <span>Artwork preset</span>
                  <select
                    value={artworkPreset}
                    onChange={e => setArtworkPreset(e.target.value as CountdownArtworkPreset)}
                  >
                    {ARTWORK_PRESET_OPTIONS.map(opt => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="cd-field">
                  <span>Atmospheric particles</span>
                  <select
                    value={particleStyle}
                    onChange={e => setParticleStyle(e.target.value as CountdownParticleStyle)}
                  >
                    <option value="gold-motes">Golden motes</option>
                    <option value="fireworks">Midnight fireworks</option>
                    <option value="snowfall">Soft snowfall</option>
                    <option value="petals">Drifting petals</option>
                    <option value="lanterns">Floating lanterns</option>
                    <option value="none">None (still atmosphere)</option>
                  </select>
                </label>
              </div>

              <div className="cd-form-two-col">
                <label className="cd-field">
                  <span>Typography</span>
                  <select
                    value={typography}
                    onChange={e => setTypography(e.target.value as CountdownEvent['visual']['typography'])}
                  >
                    <option value="editorial-serif">Editorial Serif</option>
                    <option value="modern-sans">Modern Sans</option>
                    <option value="monumental">Monumental Display</option>
                  </select>
                </label>
                <label className="cd-field">
                  <span>Stage ambience soundtrack</span>
                  <select value={ambientTrackId} onChange={e => setAmbientTrackId(e.target.value)}>
                    <option value="amb-gentle-hearth">Gentle Hearth Ambience</option>
                    <option value="amb-night-sky">Night Sky Shimmer</option>
                    <option value="amb-garden-breeze">Garden Breeze</option>
                    <option value="amb-warm-vinyl">Warm Vinyl Room</option>
                  </select>
                </label>
              </div>

              <div className="cd-form-two-col">
                <label className="cd-field">
                  <span>Choreography preset</span>
                  <select value={preferredPresetId} onChange={e => setPreferredPresetId(e.target.value)}>
                    <option value="">Director Auto (theme-matched)</option>
                    {DEFAULT_CHOREOGRAPHY_PRESETS.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {p.subtitle}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="cd-field">
                  <span>Primary celebration animation (30 available)</span>
                  <select value={preferredAnimationId} onChange={e => setPreferredAnimationId(e.target.value)}>
                    <option value="">Director Auto</option>
                    {ANIMATION_REGISTRY.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.code} · {a.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="cd-upload-row">
                <label className="btn btn-soft btn-sm cd-upload-btn">
                  <Upload size={14} /> Upload custom cover photo (JPG/PNG/WebP ≤ 2MB)
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhotoUpload} hidden />
                </label>
                {coverImageUrl && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCoverImageUrl('')}>
                    Clear custom image
                  </button>
                )}
              </div>

              <div className="cd-form-two-col">
                <label className="cd-field">
                  <span>Or HTTPS cover image URL</span>
                  <input
                    type="url"
                    value={coverImageUrl.startsWith('data:') ? '' : coverImageUrl}
                    onChange={e => setCoverImageUrl(e.target.value)}
                    placeholder="https://…"
                  />
                </label>
                <label className="cd-field">
                  <span>Optional HTTPS background video URL</span>
                  <input
                    type="url"
                    value={backgroundVideoUrl}
                    onChange={e => setBackgroundVideoUrl(e.target.value)}
                    placeholder="https://…/loop.mp4"
                  />
                </label>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="cd-form-section">
              <label className="cd-field">
                <span>Personal welcome message (shown on stage)</span>
                <textarea
                  rows={2}
                  value={personalMessage}
                  onChange={e => setPersonalMessage(e.target.value)}
                  placeholder="A warm note to everyone counting down with you…"
                  maxLength={500}
                />
              </label>

              <div className="cd-form-two-col">
                <label className="cd-field">
                  <span>Event purpose (short narrative label)</span>
                  <input
                    type="text"
                    value={storyPurpose}
                    onChange={e => setStoryPurpose(e.target.value)}
                    placeholder="e.g., Family Reunion, Milestone Birthday, Wedding"
                    maxLength={140}
                  />
                </label>
                <label className="cd-field">
                  <span>Wish Wall prompt</span>
                  <input
                    type="text"
                    value={wishPrompt}
                    onChange={e => setWishPrompt(e.target.value)}
                    placeholder="Leave a blessing, toast, or memory…"
                    maxLength={140}
                  />
                </label>
              </div>

              <label className="cd-field">
                <span>Grand Reveal headline (shown at zero)</span>
                <input
                  type="text"
                  value={greetingHeadline}
                  onChange={e => setGreetingHeadline(e.target.value)}
                  maxLength={140}
                />
              </label>

              <label className="cd-field">
                <span>Full completion story (revealed at arrival)</span>
                <textarea
                  rows={3}
                  value={completionStory}
                  onChange={e => {
                    setCompletionStory(e.target.value);
                    setCelebrationMessage(e.target.value);
                  }}
                  placeholder="Write the full message or story revealed when the countdown reaches zero…"
                  maxLength={1600}
                />
              </label>

              <div className="cd-form-two-col">
                <label className="cd-field">
                  <span>Afterglow thank-you note</span>
                  <input
                    type="text"
                    value={thankYouMessage}
                    onChange={e => setThankYouMessage(e.target.value)}
                    maxLength={400}
                  />
                </label>
                <label className="cd-field">
                  <span>Afterglow duration (hours)</span>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={afterglowHours}
                    onChange={e => setAfterglowHours(Number(e.target.value) || 48)}
                  />
                </label>
              </div>

              <label className="cd-field">
                <span>Encouragement notification tone</span>
                <select
                  value={encouragementCategory}
                  onChange={e => setEncouragementCategory(e.target.value as EncouragementCategory)}
                >
                  {ENCOURAGEMENT_OPTIONS.map(o => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="cd-subblock">
                <label className="cd-field-label">Countdown Moments milestones</label>
                <div className="cd-milestone-grid">
                  {ALL_MILESTONES.map(m => (
                    <label key={m} className="cd-check-chip">
                      <input
                        type="checkbox"
                        checked={milestones.includes(m)}
                        onChange={() => toggleMilestone(m)}
                      />
                      <span>{MILESTONE_LABELS[m]}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="cd-form-section">
              <div className="cd-subblock">
                <label className="cd-field-label">Privacy & Visibility</label>
                <div className="cd-privacy-cards">
                  {(
                    [
                      {
                        id: 'private',
                        title: 'Private',
                        desc: 'Only you—and anyone you send a secure invitation link to—can view it. Never appears in public search.',
                        icon: Lock,
                      },
                      {
                        id: 'unlisted',
                        title: 'Unlisted (Link Only)',
                        desc: 'Hidden from Explore search, but anyone with the direct link can open and join.',
                        icon: Eye,
                      },
                      {
                        id: 'public',
                        title: 'Public',
                        desc: 'Discoverable in the Event Universe so community members can join and leave wishes.',
                        icon: Globe,
                      },
                    ] as const
                  ).map(opt => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        className={`cd-privacy-card ${privacy === opt.id ? 'active' : ''}`}
                        onClick={() => setPrivacy(opt.id)}
                      >
                        <Icon size={16} />
                        <strong>{opt.title}</strong>
                        <span>{opt.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {privacy === 'private' && (
                <div className="cd-subblock">
                  <label className="cd-field">
                    <span>
                      Optional private passcode (hashed on server with scrypt; never stored in plaintext)
                    </span>
                    <input
                      type="password"
                      value={privatePasscode}
                      onChange={e => {
                        setPrivatePasscode(e.target.value);
                        setClearExistingPasscode(false);
                      }}
                      placeholder={
                        editingEvent?.passcodeProtected
                          ? 'Enter a new passcode to replace existing (or leave blank to keep)'
                          : 'Optional 4–64 char passcode for guests without an invite token'
                      }
                      maxLength={64}
                      autoComplete="new-password"
                    />
                  </label>
                  {editingEvent?.passcodeProtected && (
                    <label className="cd-check-row" style={{ marginTop: 8 }}>
                      <input
                        type="checkbox"
                        checked={clearExistingPasscode}
                        onChange={e => setClearExistingPasscode(e.target.checked)}
                      />
                      <span>Remove existing passcode protection</span>
                    </label>
                  )}
                </div>
              )}

              <div className="cd-subblock">
                <label className="cd-field-label">Gathering & Wish Wall Settings</label>
                <label className="cd-check-row">
                  <input type="checkbox" checked={allowJoin} onChange={e => setAllowJoin(e.target.checked)} />
                  <span>Allow guests to join and count down together</span>
                </label>
                <label className="cd-check-row">
                  <input type="checkbox" checked={allowWishes} onChange={e => setAllowWishes(e.target.checked)} />
                  <span>Enable the Wish Wall for celebration messages</span>
                </label>
                <label className="cd-check-row">
                  <input
                    type="checkbox"
                    checked={allowCountryRepresentation}
                    onChange={e => setAllowCountryRepresentation(e.target.checked)}
                  />
                  <span>Show optional country representation breakdown</span>
                </label>
                {adminGeneralMode && (
                  <label className="cd-check-row">
                    <input type="checkbox" checked={featured} onChange={e => setFeatured(e.target.checked)} />
                    <span>Feature this celebration in the Home Hero spotlight</span>
                  </label>
                )}
              </div>

              {allowWishes && (
                <label className="cd-field">
                  <span>Wish Wall moderation</span>
                  <select
                    value={wishModerationMode}
                    onChange={e => setWishModerationMode(e.target.value as 'auto-filter' | 'pre-moderated')}
                  >
                    <option value="auto-filter">Auto-filter spam & publish immediately</option>
                    <option value="pre-moderated">Hold wishes for host/admin approval first</option>
                  </select>
                </label>
              )}
            </div>
          )}

          {/* Wizard Footer Navigation */}
          <div className="cd-studio-footer">
            <button
              type="button"
              className="btn btn-soft"
              disabled={step <= 1}
              onClick={() => setStep(s => Math.max(1, s - 1))}
            >
              <ArrowLeft size={15} /> Previous
            </button>

            <div className="row gap-sm">
              {step < 5 ? (
                <button type="button" className="btn btn-primary" onClick={() => setStep(s => Math.min(5, s + 1))}>
                  Next step <ArrowRight size={15} />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn-soft"
                    disabled={saving}
                    onClick={() => void handleSubmit('draft')}
                  >
                    Save draft
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={saving}
                    onClick={() => void handleSubmit('published')}
                  >
                    {saving ? 'Saving…' : editingEvent ? 'Save changes' : 'Publish countdown'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right: Live Instant Preview */}
        <aside className="cd-studio-preview-col" aria-label="Live countdown preview">
          <div className="cd-preview-label">
            <ImagePlus size={14} /> LIVE STAGE PREVIEW · {privacy.toUpperCase()}
          </div>
          <div
            className={`cd-live-preview typo-${typography}`}
            style={{ background: previewTheme.surfaceBg, color: previewTheme.textPrimary }}
          >
            {previewArtwork && (
              <img src={previewArtwork} alt="" aria-hidden="true" className="cd-preview-bg-img" referrerPolicy="no-referrer" />
            )}
            <div className="cd-preview-scrim" style={{ background: previewTheme.scrim }} />
            <div className="cd-preview-inner">
              <span className="cd-preview-kicker" style={{ color: previewTheme.accent }}>
                {previewEvent.locationLabel} · {previewEvent.timingMode}
              </span>
              <h3>{previewEvent.title}</h3>
              <p style={{ color: previewTheme.textMuted }}>
                {previewEvent.personalMessage || previewEvent.subtitle}
              </p>

              <div className="cd-preview-clock">
                <div>
                  <strong>{previewSnap.days}</strong>
                  <span>Days</span>
                </div>
                <div>
                  <strong>{pad2(previewSnap.hours)}</strong>
                  <span>Hrs</span>
                </div>
                <div>
                  <strong>{pad2(previewSnap.minutes)}</strong>
                  <span>Min</span>
                </div>
                <div>
                  <strong>{pad2(previewSnap.seconds)}</strong>
                  <span>Sec</span>
                </div>
              </div>

              <div className="cd-preview-date" style={{ color: previewTheme.textMuted }}>
                <CalendarClock size={14} /> {previewSnap.targetDateFormatted} · {previewSnap.targetTimeFormatted}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
