import type {
  AnimationPresetId,
  ColourGradeId,
  CustomTemplateSceneStep,
  CustomWrappedTemplate,
  FrameStyleId,
  MediaCompositionKind,
  MotionPresetId,
  PhotoFilterId,
  SceneArchetype,
  TypographyPairingId,
  WrappedDesignSettings,
} from './seed';

export const WRAPPED_COLLECTIONS = [
  'Wrapped & Personal',
  'Creator & Career',
  'Family & Relationships',
  'Friends & Community',
  'Gratitude & Appreciation',
  'Travel & Adventures',
  'Celebrations & Milestones',
  'New Chapters',
] as const;

export type WrappedCollectionName = (typeof WRAPPED_COLLECTIONS)[number];

export type WrappedTemplate = {
  id: string;
  name: string;
  collection: WrappedCollectionName;
  description: string;
  storyStyle:
    | 'stats'
    | 'chapters'
    | 'video'
    | 'editorial'
    | 'vertical'
    | 'creator'
    | 'mixed'
    | 'milestone'
    | 'family'
    | 'friendship'
    | 'relationship'
    | 'people'
    | 'gratitude'
    | 'letter'
    | 'dedication'
    | 'wall'
    | 'celebration'
    | 'future';
  accent: string;
  background: string;
  foreground: string;
  format: 'vertical' | 'cinematic' | 'square' | 'print';
  mediaFocus: 'mixed' | 'photo' | 'video' | 'text';
  badge: string;
  soundtrackMood: string;
  design: WrappedDesignSettings;
  sceneRecipe: CustomTemplateSceneStep[];
  isCustom?: boolean;
};

export type WrappedTheme = 'midnight' | 'warm' | 'celebration';

export const WRAPPED_THEME_PALETTES: Record<WrappedTheme, { background: string; foreground: string; accent: string }> = {
  midnight: { background: '#0b1220', foreground: '#f7f4ec', accent: '#e5c477' },
  warm: { background: '#f5f0e8', foreground: '#302f2a', accent: '#a77c50' },
  celebration: { background: '#11172b', foreground: '#fffaf4', accent: '#75d9df' },
};

export function getWrappedPalette(theme: WrappedTheme) {
  return WRAPPED_THEME_PALETTES[theme] || WRAPPED_THEME_PALETTES.midnight;
}

export const TYPOGRAPHY_PAIRINGS: Array<{
  id: TypographyPairingId;
  label: string;
  headingFont: string;
  bodyFont: string;
  sample: string;
}> = [
  { id: 'editorial-serif', label: 'Editorial Serif', headingFont: '"Cormorant Garamond", "Playfair Display", Georgia, serif', bodyFont: '"DM Sans", system-ui, sans-serif', sample: 'Timeless & warm' },
  { id: 'classic-magazine', label: 'Classic Magazine', headingFont: '"Playfair Display", Georgia, serif', bodyFont: '"DM Sans", system-ui, sans-serif', sample: 'Poised print feel' },
  { id: 'modern-clean', label: 'Modern Clean', headingFont: '"DM Sans", system-ui, sans-serif', bodyFont: '"DM Sans", system-ui, sans-serif', sample: 'Crisp & direct' },
  { id: 'cinema-display', label: 'Cinema Display', headingFont: '"Cormorant Garamond", Georgia, serif', bodyFont: 'Georgia, serif', sample: 'Film title card' },
  { id: 'bold-recap', label: 'Bold Recap', headingFont: '"DM Sans", system-ui, sans-serif', bodyFont: '"DM Sans", system-ui, sans-serif', sample: 'High-impact annual' },
  { id: 'journal-hand', label: 'Personal Journal', headingFont: 'Georgia, "Times New Roman", serif', bodyFont: '"DM Sans", system-ui, sans-serif', sample: 'Quiet letterpress' },
];

export const COLOUR_PALETTE_PRESETS: Array<{
  id: string;
  label: string;
  background: string;
  backgroundGradient?: string;
  foreground: string;
  accent: string;
}> = [
  { id: 'forest-gold', label: 'Forest & Gold', background: '#132721', backgroundGradient: 'linear-gradient(155deg, #132721 0%, #0d1d18 100%)', foreground: '#f6f2e8', accent: '#d8b774' },
  { id: 'ivory-bronze', label: 'Ivory & Bronze', background: '#f5f0e6', backgroundGradient: 'linear-gradient(160deg, #faf6ee 0%, #ede4d4 100%)', foreground: '#26231d', accent: '#a87d4b' },
  { id: 'midnight-champagne', label: 'Midnight Champagne', background: '#0c1526', backgroundGradient: 'linear-gradient(160deg, #111f38 0%, #09101f 100%)', foreground: '#f8f5ec', accent: '#e7c578' },
  { id: 'espresso-linen', label: 'Espresso Linen', background: '#261b18', backgroundGradient: 'linear-gradient(155deg, #31211d 0%, #1c1311 100%)', foreground: '#f9f1e8', accent: '#d9a482' },
  { id: 'slate-sea', label: 'Slate & Sea', background: '#12222b', backgroundGradient: 'linear-gradient(155deg, #17303c 0%, #0c1820 100%)', foreground: '#f2f7f8', accent: '#82cfd3' },
  { id: 'parchment-ink', label: 'Parchment & Ink', background: '#f2ece1', backgroundGradient: 'linear-gradient(165deg, #f8f4ec 0%, #e9dfd0 100%)', foreground: '#22211e', accent: '#234a3f' },
  { id: 'plum-rose', label: 'Plum & Rose', background: '#231726', backgroundGradient: 'linear-gradient(155deg, #2f1f33 0%, #19101c 100%)', foreground: '#fbf4f7', accent: '#dfa1b4' },
  { id: 'sand-terracotta', label: 'Sand & Terracotta', background: '#f3e7da', backgroundGradient: 'linear-gradient(160deg, #f8efe5 0%, #ead7c4 100%)', foreground: '#36261d', accent: '#b86c4d' },
];

export const PHOTO_FILTER_PRESETS: Array<{ id: PhotoFilterId; label: string; cssFilter: string }> = [
  { id: 'none', label: 'Natural', cssFilter: 'none' },
  { id: 'warm', label: 'Warm', cssFilter: 'sepia(0.16) saturate(1.14) brightness(1.03)' },
  { id: 'film', label: 'Film', cssFilter: 'contrast(1.08) saturate(0.88) sepia(0.12) brightness(1.02)' },
  { id: 'matte', label: 'Matte', cssFilter: 'contrast(0.92) saturate(0.85) brightness(1.05)' },
  { id: 'bw', label: 'Black & White', cssFilter: 'grayscale(1) contrast(1.08)' },
  { id: 'sepia', label: 'Sepia', cssFilter: 'sepia(0.65) contrast(1.02)' },
  { id: 'vivid', label: 'Vivid', cssFilter: 'saturate(1.28) contrast(1.06)' },
  { id: 'cool', label: 'Cool', cssFilter: 'hue-rotate(-8deg) saturate(0.95) brightness(1.02)' },
  { id: 'soft', label: 'Soft', cssFilter: 'contrast(0.95) brightness(1.06) saturate(0.96)' },
];

export const FRAME_STYLE_PRESETS: Array<{ id: FrameStyleId; label: string; description: string }> = [
  { id: 'none', label: 'Borderless', description: 'Clean edge-to-edge media' },
  { id: 'thin-border', label: 'Hairline', description: 'Fine accent outline' },
  { id: 'rounded-card', label: 'Rounded Card', description: 'Soft editorial corners' },
  { id: 'polaroid', label: 'Polaroid', description: 'Classic white instant frame' },
  { id: 'film-frame', label: 'Film Frame', description: 'Cinema sprocket border' },
  { id: 'editorial-mat', label: 'Gallery Mat', description: 'Wide museum mount' },
  { id: 'gold-frame', label: 'Gold Rule', description: 'Double gilded border' },
];

export const COLOUR_GRADE_PRESETS: Array<{ id: ColourGradeId; label: string; tint: string }> = [
  { id: 'none', label: 'Neutral', tint: 'transparent' },
  { id: 'golden', label: 'Golden Hour', tint: 'rgba(218, 165, 85, 0.14)' },
  { id: 'vintage', label: 'Vintage Print', tint: 'rgba(176, 134, 92, 0.16)' },
  { id: 'cinema-teal', label: 'Cinema Teal', tint: 'rgba(42, 128, 140, 0.14)' },
  { id: 'rose-warm', label: 'Rose Warmth', tint: 'rgba(196, 118, 134, 0.13)' },
  { id: 'midnight-blue', label: 'Midnight Blue', tint: 'rgba(30, 58, 108, 0.18)' },
  { id: 'crisp-mono', label: 'Silver Mono', tint: 'rgba(120, 128, 134, 0.16)' },
];

export const ANIMATION_PRESETS: Array<{ id: AnimationPresetId; label: string }> = [
  { id: 'fade-soft', label: 'Soft Fade' },
  { id: 'fade-up', label: 'Gentle Lift' },
  { id: 'zoom-in', label: 'Zoom Reveal' },
  { id: 'zoom-out', label: 'Pull Back' },
  { id: 'slide-left', label: 'Slide Left' },
  { id: 'slide-right', label: 'Slide Right' },
  { id: 'blur-reveal', label: 'Lens Focus' },
  { id: 'none', label: 'Instant' },
];

export const MOTION_PRESETS: Array<{ id: MotionPresetId; label: string }> = [
  { id: 'ken-burns-in', label: 'Slow Zoom In' },
  { id: 'ken-burns-out', label: 'Slow Zoom Out' },
  { id: 'pan-left', label: 'Gentle Pan Left' },
  { id: 'pan-right', label: 'Gentle Pan Right' },
  { id: 'drift-warm', label: 'Warm Drift' },
  { id: 'subtle-pulse', label: 'Soft Breath' },
  { id: 'static', label: 'Still Frame' },
];

export const SOUNDTRACK_MOOD_CATEGORIES = [
  { id: 'emotional-nostalgic', label: 'Emotional & Nostalgic' },
  { id: 'warm-family', label: 'Warm & Family' },
  { id: 'celebratory-joyful', label: 'Celebratory & Joyful' },
  { id: 'romantic-soft', label: 'Romantic & Soft' },
  { id: 'cinematic-inspiring', label: 'Cinematic & Inspiring' },
  { id: 'calm-reflective', label: 'Calm & Reflective' },
  { id: 'upbeat-energetic', label: 'Upbeat & Energetic' },
  { id: 'minimal-ambient', label: 'Minimal Ambient' },
  { id: 'acoustic-organic', label: 'Acoustic & Organic' },
  { id: 'lofi-casual', label: 'Lo-Fi & Casual' },
  { id: 'grateful-heartfelt', label: 'Grateful & Heartfelt' },
  { id: 'new-year-hopeful', label: 'New Year & Hopeful' },
] as const;

export const SCENE_ARCHETYPES: Array<{
  id: SceneArchetype;
  label: string;
  description: string;
  defaultComposition: MediaCompositionKind;
  defaultDurationSec: number;
  defaultTransition: 'fade' | 'slide' | 'zoom' | 'cut';
  sceneKind: 'opening' | 'media' | 'highlights' | 'milestones' | 'reflection' | 'people' | 'gratitude' | 'wishes' | 'stats' | 'closing' | 'custom';
}> = [
  { id: 'opening', label: 'Opening Cover', description: 'Title card introducing the year and recipient.', defaultComposition: 'full-photo', defaultDurationSec: 4, defaultTransition: 'fade', sceneKind: 'opening' },
  { id: 'cinematic-intro', label: 'Cinematic Intro', description: 'Widescreen title reveal with dramatic framing.', defaultComposition: 'full-video', defaultDurationSec: 5, defaultTransition: 'zoom', sceneKind: 'opening' },
  { id: 'photo-hero', label: 'Photo Hero', description: 'Single photograph with generous caption space.', defaultComposition: 'full-photo', defaultDurationSec: 4.5, defaultTransition: 'fade', sceneKind: 'media' },
  { id: 'video-hero', label: 'Video Hero', description: 'Full-bleed moving clip with trim and speed.', defaultComposition: 'full-video', defaultDurationSec: 6, defaultTransition: 'cut', sceneKind: 'media' },
  { id: 'photo-collage', label: 'Photo Collage', description: 'Multi-photo editorial spread in one scene.', defaultComposition: 'photo-collage', defaultDurationSec: 5.5, defaultTransition: 'fade', sceneKind: 'media' },
  { id: 'memory-filmstrip', label: 'Memory Filmstrip', description: 'Horizontal strip evoking analog contact sheets.', defaultComposition: 'filmstrip', defaultDurationSec: 5.5, defaultTransition: 'slide', sceneKind: 'media' },
  { id: 'split-screen', label: 'Split Screen', description: 'Photo alongside video or paired moments.', defaultComposition: 'split-screen', defaultDurationSec: 5, defaultTransition: 'slide', sceneKind: 'media' },
  { id: 'picture-in-picture', label: 'Picture in Picture', description: 'Full photo backdrop with inset video clip.', defaultComposition: 'photo-with-video-pip', defaultDurationSec: 5.5, defaultTransition: 'fade', sceneKind: 'media' },
  { id: 'timeline', label: 'Timeline Sequence', description: 'Chronological progression of memories.', defaultComposition: 'chronological-timeline', defaultDurationSec: 5.5, defaultTransition: 'slide', sceneKind: 'highlights' },
  { id: 'monthly-recap', label: 'Monthly Recap', description: 'Grid highlighting the cadence of the year.', defaultComposition: 'memory-grid', defaultDurationSec: 5, defaultTransition: 'slide', sceneKind: 'highlights' },
  { id: 'stats', label: 'Your Real Numbers', description: 'Honest totals from your selected media and people.', defaultComposition: 'full-photo', defaultDurationSec: 4.5, defaultTransition: 'zoom', sceneKind: 'stats' },
  { id: 'milestone', label: 'Milestone Moment', description: 'Achievements, launches and turning points.', defaultComposition: 'full-photo', defaultDurationSec: 5, defaultTransition: 'slide', sceneKind: 'milestones' },
  { id: 'people', label: 'People Spotlight', description: 'Celebrate the names who shaped your year.', defaultComposition: 'memory-grid', defaultDurationSec: 4.5, defaultTransition: 'fade', sceneKind: 'people' },
  { id: 'appreciation', label: 'Appreciation Card', description: 'Dedicated thank-you note over soft framing.', defaultComposition: 'stacked-scrapbook', defaultDurationSec: 5, defaultTransition: 'fade', sceneKind: 'gratitude' },
  { id: 'reflection', label: 'Reflection Spread', description: 'Lessons and quiet takeaways from the year.', defaultComposition: 'full-photo', defaultDurationSec: 5, defaultTransition: 'fade', sceneKind: 'reflection' },
  { id: 'chapter-divider', label: 'Chapter Divider', description: 'Minimal interlude marking a shift in tone.', defaultComposition: 'full-photo', defaultDurationSec: 3, defaultTransition: 'cut', sceneKind: 'custom' },
  { id: 'celebration', label: 'Celebration Moment', description: 'Vibrant showcase for parties, wins and joy.', defaultComposition: 'full-montage', defaultDurationSec: 5, defaultTransition: 'zoom', sceneKind: 'milestones' },
  { id: 'letter', label: 'Personal Letter', description: 'Long-form letterpress layout for deep notes.', defaultComposition: 'full-photo', defaultDurationSec: 6.5, defaultTransition: 'fade', sceneKind: 'gratitude' },
  { id: 'future-intentions', label: 'Future Intentions', description: 'Hopes and plans for the chapter ahead.', defaultComposition: 'before-after', defaultDurationSec: 5, defaultTransition: 'fade', sceneKind: 'wishes' },
  { id: 'closing', label: 'Closing Signature', description: 'Warm final frame with your name and year.', defaultComposition: 'full-photo', defaultDurationSec: 4.5, defaultTransition: 'fade', sceneKind: 'closing' },
];

export const MEDIA_COMPOSITIONS: Array<{
  id: MediaCompositionKind;
  label: string;
  description: string;
  minMedia: number;
  maxMedia: number;
  recommendedFor: 'photo' | 'video' | 'mixed' | 'text';
}> = [
  { id: 'full-photo', label: 'Full Photo', description: 'Single edge-to-edge or framed photograph.', minMedia: 0, maxMedia: 1, recommendedFor: 'photo' },
  { id: 'full-video', label: 'Full Video', description: 'Single primary video clip with audio controls.', minMedia: 0, maxMedia: 1, recommendedFor: 'video' },
  { id: 'split-screen', label: 'Photo + Video Split', description: 'Two frames side-by-side in equal balance.', minMedia: 2, maxMedia: 2, recommendedFor: 'mixed' },
  { id: 'photo-collage', label: 'Multi-Photo Collage', description: 'Featured hero photo paired with smaller tiles.', minMedia: 2, maxMedia: 4, recommendedFor: 'photo' },
  { id: 'photo-with-video-pip', label: 'Photo + Video PiP', description: 'Full photograph backdrop with inset video card.', minMedia: 2, maxMedia: 2, recommendedFor: 'mixed' },
  { id: 'video-with-photo-strip', label: 'Video + Photo Strip', description: 'Main video clip paired with a strip of stills.', minMedia: 2, maxMedia: 4, recommendedFor: 'mixed' },
  { id: 'filmstrip', label: 'Filmstrip', description: 'Analog contact-sheet band across the canvas.', minMedia: 2, maxMedia: 4, recommendedFor: 'photo' },
  { id: 'memory-grid', label: 'Memory Grid', description: 'Balanced 2×2 square tile gallery.', minMedia: 2, maxMedia: 4, recommendedFor: 'mixed' },
  { id: 'stacked-scrapbook', label: 'Stacked Scrapbook', description: 'Layered angled prints like a keepsake album.', minMedia: 2, maxMedia: 3, recommendedFor: 'photo' },
  { id: 'before-after', label: 'Before & After', description: 'Then vs now visual comparison frame.', minMedia: 2, maxMedia: 2, recommendedFor: 'photo' },
  { id: 'chronological-timeline', label: 'Timeline Cards', description: 'Numbered chronological cards linked by a rule.', minMedia: 2, maxMedia: 4, recommendedFor: 'mixed' },
  { id: 'full-montage', label: 'Full Montage', description: 'High-energy mosaic combining stills and clips.', minMedia: 3, maxMedia: 6, recommendedFor: 'mixed' },
];

export function makeDefaultDesign(overrides: Partial<WrappedDesignSettings> = {}): WrappedDesignSettings {
  return {
    backgroundColor: '#132721',
    backgroundGradient: 'linear-gradient(155deg, #132721 0%, #0d1d18 100%)',
    foregroundColor: '#f6f2e8',
    accentColor: '#d8b774',
    overlayOpacity: 0.42,
    fontPairing: 'editorial-serif',
    headingScale: 1.0,
    bodyScale: 1.0,
    headingWeight: 600,
    textAlign: 'left',
    letterSpacing: 0,
    lineHeight: 1.48,
    textPlacement: 'bottom',
    frameStyle: 'rounded-card',
    borderRadius: 12,
    shadowStyle: 'soft',
    photoFilter: 'none',
    vignette: 0.22,
    grain: 0.08,
    lightLeak: 0,
    blur: 0,
    colourGrade: 'none',
    defaultTransition: 'fade',
    entranceAnim: 'fade-up',
    exitAnim: 'fade-soft',
    motionPreset: 'ken-burns-in',
    motionIntensity: 0.35,
    soundtrackMood: 'warm-family',
    includeVideoAudio: true,
    videoAudioVolume: 0.85,
    ...overrides,
  };
}

export function getTypographyPairing(id?: TypographyPairingId) {
  return TYPOGRAPHY_PAIRINGS.find(t => t.id === id) || TYPOGRAPHY_PAIRINGS[0];
}

export function getPhotoFilterCss(id?: PhotoFilterId): string {
  return PHOTO_FILTER_PRESETS.find(f => f.id === id)?.cssFilter || 'none';
}

export function getColourGradeTint(id?: ColourGradeId): string {
  return COLOUR_GRADE_PRESETS.find(g => g.id === id)?.tint || 'transparent';
}

const S = (
  archetype: SceneArchetype,
  label: string,
  titleHint: string,
  composition: MediaCompositionKind,
  durationSec = 4.5,
  transition: 'fade' | 'slide' | 'zoom' | 'cut' = 'fade',
  mediaPreference: CustomTemplateSceneStep['mediaPreference'] = 'any',
  bodyHint?: string
): CustomTemplateSceneStep => {
  const arch = SCENE_ARCHETYPES.find(a => a.id === archetype);
  return {
    archetype,
    kind: arch?.sceneKind || 'custom',
    label,
    titleHint,
    bodyHint,
    composition,
    durationSec,
    transition,
    mediaPreference,
  };
};

// ───────────────────────────────────────────────────────────────────────────
// 36 DISTINCT BUILT-IN WRAPPED TEMPLATES (18 upgraded originals + 18 new)
// ───────────────────────────────────────────────────────────────────────────

export const WRAPPED_TEMPLATES: WrappedTemplate[] = [
  // ═══ 1. WRAPPED & PERSONAL (6) ═══
  {
    id: 'numbers-of-my-year',
    name: 'The Numbers of My Year',
    collection: 'Wrapped & Personal',
    description: 'A bold data story built exclusively from your real memories, people and milestones.',
    storyStyle: 'stats',
    accent: '#e6bd69',
    background: '#111a2e',
    foreground: '#fffaf0',
    format: 'vertical',
    mediaFocus: 'mixed',
    badge: 'Data story',
    soundtrackMood: 'upbeat-energetic',
    design: makeDefaultDesign({
      backgroundColor: '#111a2e',
      backgroundGradient: 'linear-gradient(160deg, #16233e 0%, #0b1120 100%)',
      foregroundColor: '#fffaf0',
      accentColor: '#e6bd69',
      fontPairing: 'bold-recap',
      headingWeight: 700,
      textAlign: 'center',
      frameStyle: 'thin-border',
      defaultTransition: 'zoom',
      motionPreset: 'ken-burns-in',
      colourGrade: 'midnight-blue',
      soundtrackMood: 'upbeat-energetic',
    }),
    sceneRecipe: [
      S('opening', 'Opening', 'My Year, by the Numbers', 'full-photo', 4, 'zoom', 'any'),
      S('stats', 'Your Real Totals', 'What you gathered this year', 'full-photo', 4.5, 'zoom', 'none'),
      S('photo-collage', 'Top Frames', 'Highlights in focus', 'photo-collage', 5, 'slide', 'photo'),
      S('video-hero', 'In Motion', 'A defining clip', 'full-video', 5.5, 'cut', 'video'),
      S('milestone', 'Milestones', 'Things worth counting', 'full-photo', 4.5, 'slide', 'any'),
      S('people', 'Your People', 'Everyone who showed up', 'memory-grid', 4.5, 'fade', 'any'),
      S('closing', 'Closing', 'Thank you for being part of it.', 'full-photo', 4, 'fade', 'none'),
    ],
  },
  {
    id: 'my-year-in-chapters',
    name: 'My Year in Chapters',
    collection: 'Wrapped & Personal',
    description: 'A cinematic journey arranged in intentional chapters with widescreen pacing.',
    storyStyle: 'chapters',
    accent: '#78d5d4',
    background: '#0c1a28',
    foreground: '#f6f4ec',
    format: 'vertical',
    mediaFocus: 'mixed',
    badge: 'Cinematic',
    soundtrackMood: 'cinematic-inspiring',
    design: makeDefaultDesign({
      backgroundColor: '#0c1a28',
      backgroundGradient: 'linear-gradient(155deg, #102438 0%, #071019 100%)',
      foregroundColor: '#f6f4ec',
      accentColor: '#78d5d4',
      fontPairing: 'cinema-display',
      vignette: 0.34,
      grain: 0.14,
      colourGrade: 'cinema-teal',
      frameStyle: 'film-frame',
      motionPreset: 'pan-right',
      soundtrackMood: 'cinematic-inspiring',
    }),
    sceneRecipe: [
      S('cinematic-intro', 'Prologue', 'A Year in Chapters', 'full-video', 5, 'fade', 'video'),
      S('chapter-divider', 'Chapter I', 'Where It Began', 'full-photo', 3, 'cut', 'none'),
      S('photo-hero', 'Memory I', 'The quiet mornings', 'full-photo', 4.5, 'fade', 'photo'),
      S('split-screen', 'Chapter II', 'Moments side by side', 'split-screen', 5, 'slide', 'mixed'),
      S('milestone', 'Turning Point', 'What changed everything', 'full-photo', 5, 'zoom', 'any'),
      S('reflection', 'Chapter III', 'Lessons worth keeping', 'full-photo', 5, 'fade', 'none'),
      S('people', 'The Cast', 'People who carried the story', 'memory-grid', 4.5, 'fade', 'any'),
      S('closing', 'Epilogue', 'Until the next chapter.', 'full-photo', 4.5, 'fade', 'none'),
    ],
  },
  {
    id: 'my-year-in-motion',
    name: 'My Year in Motion',
    collection: 'Wrapped & Personal',
    description: 'A video-led recap built around short moving clips, captions and crisp transitions.',
    storyStyle: 'video',
    accent: '#b9a5f3',
    background: '#17152c',
    foreground: '#fbf9ff',
    format: 'vertical',
    mediaFocus: 'video',
    badge: 'Video first',
    soundtrackMood: 'upbeat-energetic',
    design: makeDefaultDesign({
      backgroundColor: '#17152c',
      backgroundGradient: 'linear-gradient(155deg, #211e3e 0%, #0f0d1e 100%)',
      foregroundColor: '#fbf9ff',
      accentColor: '#b9a5f3',
      fontPairing: 'modern-clean',
      frameStyle: 'rounded-card',
      defaultTransition: 'slide',
      motionPreset: 'ken-burns-in',
      motionIntensity: 0.5,
      soundtrackMood: 'upbeat-energetic',
    }),
    sceneRecipe: [
      S('cinematic-intro', 'Intro Clip', 'Press play on my year', 'full-video', 4.5, 'cut', 'video'),
      S('video-hero', 'Highlight Clip', 'The energy of the moment', 'full-video', 6, 'slide', 'video'),
      S('picture-in-picture', 'Layered Memory', 'Still & motion together', 'photo-with-video-pip', 5.5, 'fade', 'mixed'),
      S('memory-filmstrip', 'Between Frames', 'Stills from along the way', 'video-with-photo-strip', 5, 'slide', 'mixed'),
      S('reflection', 'Voice & Thought', 'What moved me most', 'full-photo', 4.5, 'fade', 'none'),
      S('closing', 'End Reel', 'More motion ahead.', 'full-video', 4, 'fade', 'video'),
    ],
  },
  {
    id: 'the-year-in-frames',
    name: 'The Year in Frames',
    collection: 'Wrapped & Personal',
    description: 'A refined gallery-style photo journal with generous whitespace and print warmth.',
    storyStyle: 'editorial',
    accent: '#c9a66b',
    background: '#f3eee4',
    foreground: '#27352e',
    format: 'print',
    mediaFocus: 'photo',
    badge: 'Photo journal',
    soundtrackMood: 'acoustic-organic',
    design: makeDefaultDesign({
      backgroundColor: '#f3eee4',
      backgroundGradient: 'linear-gradient(160deg, #f8f4ec 0%, #eae2d3 100%)',
      foregroundColor: '#27352e',
      accentColor: '#c9a66b',
      fontPairing: 'classic-magazine',
      frameStyle: 'editorial-mat',
      photoFilter: 'warm',
      vignette: 0.08,
      grain: 0.06,
      overlayOpacity: 0.28,
      textPlacement: 'bottom',
      motionPreset: 'static',
      soundtrackMood: 'acoustic-organic',
    }),
    sceneRecipe: [
      S('opening', 'Cover Plate', 'The Year in Frames', 'full-photo', 4.5, 'fade', 'photo'),
      S('photo-hero', 'Plate I', 'First light', 'full-photo', 5, 'fade', 'photo'),
      S('memory-filmstrip', 'Contact Sheet', 'A sequence of days', 'filmstrip', 5.5, 'slide', 'photo'),
      S('photo-collage', 'Gallery Wall', 'Favourite photographs', 'photo-collage', 5.5, 'fade', 'photo'),
      S('appreciation', 'Annotation', 'People in the margins', 'stacked-scrapbook', 5, 'fade', 'photo'),
      S('closing', 'Colophon', 'Kept with care.', 'full-photo', 4.5, 'fade', 'none'),
    ],
  },
  {
    id: 'the-year-unfiltered',
    name: 'The Year, Unfiltered.',
    collection: 'Wrapped & Personal',
    description: 'Raw, candid moments paired with honest captions and understated analog grain.',
    storyStyle: 'mixed',
    accent: '#d89b6a',
    background: '#1c1917',
    foreground: '#f6f1eb',
    format: 'vertical',
    mediaFocus: 'mixed',
    badge: 'Candid',
    soundtrackMood: 'lofi-casual',
    design: makeDefaultDesign({
      backgroundColor: '#1c1917',
      backgroundGradient: 'linear-gradient(165deg, #26221f 0%, #141210 100%)',
      foregroundColor: '#f6f1eb',
      accentColor: '#d89b6a',
      fontPairing: 'journal-hand',
      frameStyle: 'polaroid',
      photoFilter: 'film',
      grain: 0.22,
      vignette: 0.28,
      colourGrade: 'vintage',
      soundtrackMood: 'lofi-casual',
    }),
    sceneRecipe: [
      S('opening', 'Unfiltered', 'No polish, just truth.', 'full-photo', 4, 'cut', 'photo'),
      S('photo-collage', 'Outtakes', 'Real laughs & messy days', 'stacked-scrapbook', 5, 'slide', 'photo'),
      S('video-hero', 'Raw Tape', 'Captured in the moment', 'full-video', 5.5, 'cut', 'video'),
      S('reflection', 'Honest Note', 'What actually stayed with me', 'full-photo', 5, 'fade', 'none'),
      S('memory-filmstrip', 'Proof Sheet', 'Small proofs of living', 'filmstrip', 5, 'slide', 'mixed'),
      S('closing', 'Still Here', 'Here’s to showing up real.', 'full-photo', 4, 'fade', 'none'),
    ],
  },
  {
    id: 'the-little-things',
    name: 'The Little Things',
    collection: 'Wrapped & Personal',
    description: 'Soft, intimate pacing celebrating coffee mornings, quiet walks and ordinary magic.',
    storyStyle: 'editorial',
    accent: '#9bb5a3',
    background: '#f4f0e8',
    foreground: '#2c352f',
    format: 'square',
    mediaFocus: 'photo',
    badge: 'Quiet joy',
    soundtrackMood: 'calm-reflective',
    design: makeDefaultDesign({
      backgroundColor: '#f4f0e8',
      backgroundGradient: 'linear-gradient(160deg, #faf7f2 0%, #eae4d8 100%)',
      foregroundColor: '#2c352f',
      accentColor: '#6f917a',
      fontPairing: 'editorial-serif',
      frameStyle: 'editorial-mat',
      photoFilter: 'soft',
      grain: 0.05,
      vignette: 0.06,
      motionPreset: 'drift-warm',
      soundtrackMood: 'calm-reflective',
    }),
    sceneRecipe: [
      S('opening', 'Little Things', 'Soft corners of the year', 'full-photo', 4.5, 'fade', 'photo'),
      S('photo-hero', 'Detail I', 'Ordinary warmth', 'full-photo', 4.5, 'fade', 'photo'),
      S('photo-collage', 'Collected Calm', 'Small rituals', 'memory-grid', 5, 'fade', 'photo'),
      S('reflection', 'Field Note', 'What brought me peace', 'full-photo', 5, 'fade', 'none'),
      S('appreciation', 'Quiet Thanks', 'For gentle company', 'full-photo', 4.5, 'fade', 'none'),
      S('closing', 'Closing', 'May the next year stay soft.', 'full-photo', 4, 'fade', 'none'),
    ],
  },

  // ═══ 2. CREATOR & CAREER (6) ═══
  {
    id: 'moments-on-repeat',
    name: 'Moments on Repeat',
    collection: 'Creator & Career',
    description: 'Fast, vertical memory scenes built for crisp swipe-through storytelling.',
    storyStyle: 'vertical',
    accent: '#8ed9e6',
    background: '#10172a',
    foreground: '#ffffff',
    format: 'vertical',
    mediaFocus: 'video',
    badge: 'Short form',
    soundtrackMood: 'upbeat-energetic',
    design: makeDefaultDesign({
      backgroundColor: '#10172a',
      backgroundGradient: 'linear-gradient(155deg, #16223e 0%, #0a0f1c 100%)',
      foregroundColor: '#ffffff',
      accentColor: '#8ed9e6',
      fontPairing: 'bold-recap',
      headingWeight: 700,
      defaultTransition: 'slide',
      motionIntensity: 0.6,
      soundtrackMood: 'upbeat-energetic',
    }),
    sceneRecipe: [
      S('cinematic-intro', 'Drop In', 'Moments on Repeat', 'full-video', 3.5, 'cut', 'video'),
      S('video-hero', 'Clip 01', 'Replayed all year', 'full-video', 4.5, 'slide', 'video'),
      S('split-screen', 'Dual Frame', 'Two angles, one vibe', 'split-screen', 4.5, 'slide', 'mixed'),
      S('celebration', 'Peak Moment', 'The highlight reel', 'full-montage', 5, 'zoom', 'mixed'),
      S('stats', 'By the Numbers', 'Output & milestones', 'full-photo', 4, 'zoom', 'none'),
      S('closing', 'Loop It', 'See you next season.', 'full-video', 3.5, 'fade', 'video'),
    ],
  },
  {
    id: 'the-creators-year',
    name: "The Creator's Year",
    collection: 'Creator & Career',
    description: 'Showcase published projects, behind-the-scenes craft, experiments and real wins.',
    storyStyle: 'creator',
    accent: '#f5a96c',
    background: '#1a1b2e',
    foreground: '#fff7f0',
    format: 'cinematic',
    mediaFocus: 'mixed',
    badge: 'Creator recap',
    soundtrackMood: 'cinematic-inspiring',
    design: makeDefaultDesign({
      backgroundColor: '#1a1b2e',
      backgroundGradient: 'linear-gradient(150deg, #252640 0%, #11121f 100%)',
      foregroundColor: '#fff7f0',
      accentColor: '#f5a96c',
      fontPairing: 'modern-clean',
      headingWeight: 600,
      frameStyle: 'thin-border',
      colourGrade: 'golden',
      soundtrackMood: 'cinematic-inspiring',
    }),
    sceneRecipe: [
      S('cinematic-intro', 'Showcase', "The Creator's Year", 'full-video', 4.5, 'fade', 'video'),
      S('stats', 'Portfolio Snapshot', 'What was shipped', 'full-photo', 4.5, 'zoom', 'none'),
      S('timeline', 'Creative Arc', 'From draft to release', 'chronological-timeline', 5.5, 'slide', 'mixed'),
      S('video-hero', 'Feature Reel', 'Signature piece', 'full-video', 6, 'cut', 'video'),
      S('milestone', 'Breakthroughs', 'Key wins of the year', 'photo-collage', 5, 'slide', 'mixed'),
      S('reflection', 'Craft Notes', 'What I learned making things', 'full-photo', 4.5, 'fade', 'none'),
      S('future-intentions', 'Up Next', 'Building in the next year', 'before-after', 4.5, 'fade', 'any'),
      S('closing', 'Credits', 'Made with curiosity.', 'full-photo', 4, 'fade', 'none'),
    ],
  },
  {
    id: 'my-life-my-highlights',
    name: 'My Life, My Highlights',
    collection: 'Creator & Career',
    description: 'A balanced mix of photographs, clips and personal commentary across every win.',
    storyStyle: 'mixed',
    accent: '#84d1bc',
    background: '#10231f',
    foreground: '#f5fbf7',
    format: 'cinematic',
    mediaFocus: 'mixed',
    badge: 'Mixed media',
    soundtrackMood: 'upbeat-energetic',
    design: makeDefaultDesign({
      backgroundColor: '#10231f',
      backgroundGradient: 'linear-gradient(155deg, #16332c 0%, #0a1714 100%)',
      foregroundColor: '#f5fbf7',
      accentColor: '#84d1bc',
      fontPairing: 'editorial-serif',
      frameStyle: 'rounded-card',
      soundtrackMood: 'upbeat-energetic',
    }),
    sceneRecipe: [
      S('opening', 'Highlights', 'My Life, My Highlights', 'full-photo', 4, 'fade', 'any'),
      S('picture-in-picture', 'Feature Story', 'Life in motion & still', 'photo-with-video-pip', 5.5, 'zoom', 'mixed'),
      S('photo-collage', 'Top Picks', 'Moments I revisit', 'photo-collage', 5, 'slide', 'photo'),
      S('milestone', 'Wins', 'Progress worth marking', 'full-photo', 4.5, 'slide', 'any'),
      S('people', 'Crew', 'People who backed the journey', 'memory-grid', 4.5, 'fade', 'any'),
      S('closing', 'Closing', 'Ready for what’s next.', 'full-photo', 4, 'fade', 'none'),
    ],
  },
  {
    id: 'the-milestone-edition',
    name: 'The Milestone Edition',
    collection: 'Creator & Career',
    description: 'A focused celebration of growth, credentials, breakthroughs and proud achievements.',
    storyStyle: 'milestone',
    accent: '#e1bd75',
    background: '#20202a',
    foreground: '#fffaf1',
    format: 'square',
    mediaFocus: 'mixed',
    badge: 'Achievements',
    soundtrackMood: 'celebratory-joyful',
    design: makeDefaultDesign({
      backgroundColor: '#20202a',
      backgroundGradient: 'linear-gradient(155deg, #2b2b38 0%, #15151c 100%)',
      foregroundColor: '#fffaf1',
      accentColor: '#e1bd75',
      fontPairing: 'classic-magazine',
      frameStyle: 'gold-frame',
      textAlign: 'center',
      soundtrackMood: 'celebratory-joyful',
    }),
    sceneRecipe: [
      S('opening', 'Milestone Edition', 'Standing Tall', 'full-photo', 4, 'zoom', 'any'),
      S('milestone', 'Headline Win', 'The moment it clicked', 'full-photo', 5, 'slide', 'any'),
      S('stats', 'Scoreboard', 'Your recorded counts', 'full-photo', 4, 'zoom', 'none'),
      S('memory-filmstrip', 'Behind the Scenes', 'Effort behind the win', 'filmstrip', 5, 'slide', 'photo'),
      S('appreciation', 'Gratitude', 'Who helped make it possible', 'full-photo', 4.5, 'fade', 'none'),
      S('closing', 'Onward', 'Only getting started.', 'full-photo', 4, 'fade', 'none'),
    ],
  },
  {
    id: 'made-this-year',
    name: 'Made This Year',
    collection: 'Creator & Career',
    description: 'A tactile studio portfolio layout showcasing crafts, prototypes, code and launches.',
    storyStyle: 'creator',
    accent: '#c88c52',
    background: '#f2ede4',
    foreground: '#23201c',
    format: 'cinematic',
    mediaFocus: 'mixed',
    badge: 'Portfolio',
    soundtrackMood: 'lofi-casual',
    design: makeDefaultDesign({
      backgroundColor: '#f2ede4',
      backgroundGradient: 'linear-gradient(160deg, #f8f5ef 0%, #e7dfd2 100%)',
      foregroundColor: '#23201c',
      accentColor: '#a66d36',
      fontPairing: 'modern-clean',
      frameStyle: 'editorial-mat',
      photoFilter: 'matte',
      vignette: 0.05,
      soundtrackMood: 'lofi-casual',
    }),
    sceneRecipe: [
      S('opening', 'Studio Archive', 'Made This Year', 'full-photo', 4, 'fade', 'photo'),
      S('memory-filmstrip', 'Work in Progress', 'Sketches & drafts', 'filmstrip', 5, 'slide', 'photo'),
      S('split-screen', 'Before & Shipped', 'Process beside product', 'before-after', 5, 'slide', 'mixed'),
      S('video-hero', 'Live Demo', 'In action', 'full-video', 5.5, 'cut', 'video'),
      S('reflection', 'Notes from the Desk', 'Lessons in the craft', 'full-photo', 4.5, 'fade', 'none'),
      S('closing', 'Archive Closed', 'On to the next build.', 'full-photo', 4, 'fade', 'none'),
    ],
  },
  {
    id: 'the-hustle-and-the-wins',
    name: 'The Hustle & The Wins',
    collection: 'Creator & Career',
    description: 'High-contrast career edition pairing late nights, pivotal decisions and victories.',
    storyStyle: 'milestone',
    accent: '#e4b85e',
    background: '#121318',
    foreground: '#f9f6f0',
    format: 'cinematic',
    mediaFocus: 'mixed',
    badge: 'Career',
    soundtrackMood: 'cinematic-inspiring',
    design: makeDefaultDesign({
      backgroundColor: '#121318',
      backgroundGradient: 'linear-gradient(155deg, #1d1f29 0%, #0b0c10 100%)',
      foregroundColor: '#f9f6f0',
      accentColor: '#e4b85e',
      fontPairing: 'bold-recap',
      headingWeight: 700,
      frameStyle: 'thin-border',
      colourGrade: 'crisp-mono',
      grain: 0.14,
      soundtrackMood: 'cinematic-inspiring',
    }),
    sceneRecipe: [
      S('cinematic-intro', 'Opening', 'The Hustle & The Wins', 'full-video', 4.5, 'zoom', 'video'),
      S('chapter-divider', 'The Grind', 'Showing up every day', 'full-photo', 3, 'cut', 'none'),
      S('timeline', 'Key Moves', 'How the year unfolded', 'chronological-timeline', 5.5, 'slide', 'mixed'),
      S('celebration', 'Victory Lap', 'The wins that counted', 'full-montage', 5, 'zoom', 'mixed'),
      S('appreciation', 'Team & Mentors', 'Nobody builds alone', 'full-photo', 4.5, 'fade', 'none'),
      S('closing', 'Next Level', 'Ready for bigger rooms.', 'full-photo', 4, 'fade', 'none'),
    ],
  },

  // ═══ 3. FAMILY & RELATIONSHIPS (5) ═══
  {
    id: 'our-family-album',
    name: 'Our Family Album',
    collection: 'Family & Relationships',
    description: 'A warm keepsake album for family gatherings, traditions and Sunday portraits.',
    storyStyle: 'family',
    accent: '#bd9b72',
    background: '#f2e9dc',
    foreground: '#3b3028',
    format: 'print',
    mediaFocus: 'photo',
    badge: 'Family',
    soundtrackMood: 'warm-family',
    design: makeDefaultDesign({
      backgroundColor: '#f2e9dc',
      backgroundGradient: 'linear-gradient(160deg, #f8f1e6 0%, #e7dac7 100%)',
      foregroundColor: '#3b3028',
      accentColor: '#9c784e',
      fontPairing: 'classic-magazine',
      frameStyle: 'polaroid',
      photoFilter: 'warm',
      vignette: 0.1,
      grain: 0.08,
      soundtrackMood: 'warm-family',
    }),
    sceneRecipe: [
      S('opening', 'Family Album', 'Our Home, Our Year', 'full-photo', 4.5, 'fade', 'photo'),
      S('photo-collage', 'Together', 'Faces around the table', 'photo-collage', 5.5, 'fade', 'photo'),
      S('memory-filmstrip', 'Gatherings', 'Seasons at home', 'filmstrip', 5, 'slide', 'photo'),
      S('people', 'Loved Ones', 'The names that mean home', 'memory-grid', 4.5, 'fade', 'any'),
      S('appreciation', 'With Love', 'Thank you for every meal and call', 'stacked-scrapbook', 5, 'fade', 'photo'),
      S('closing', 'Always', 'Love from all of us.', 'full-photo', 4.5, 'fade', 'none'),
    ],
  },
  {
    id: 'our-story',
    name: 'Our Story',
    collection: 'Family & Relationships',
    description: 'A shared relationship story told with tender pacing, shared trips and quiet notes.',
    storyStyle: 'relationship',
    accent: '#e2b4a0',
    background: '#261a22',
    foreground: '#fff8f4',
    format: 'vertical',
    mediaFocus: 'mixed',
    badge: 'Together',
    soundtrackMood: 'romantic-soft',
    design: makeDefaultDesign({
      backgroundColor: '#261a22',
      backgroundGradient: 'linear-gradient(160deg, #35232e 0%, #191016 100%)',
      foregroundColor: '#fff8f4',
      accentColor: '#e2b4a0',
      fontPairing: 'editorial-serif',
      frameStyle: 'rounded-card',
      colourGrade: 'rose-warm',
      vignette: 0.25,
      soundtrackMood: 'romantic-soft',
    }),
    sceneRecipe: [
      S('opening', 'For Us', 'Our Story', 'full-photo', 4.5, 'fade', 'photo'),
      S('split-screen', 'Two Worlds', 'Moments shared', 'split-screen', 5, 'fade', 'mixed'),
      S('photo-hero', 'Favourite Memory', 'One frame I keep coming back to', 'full-photo', 5, 'fade', 'photo'),
      S('picture-in-picture', 'Motion & Still', 'Your laugh on replay', 'photo-with-video-pip', 5.5, 'fade', 'mixed'),
      S('letter', 'A Note to You', 'What loving you taught me', 'full-photo', 6, 'fade', 'none'),
      S('closing', 'Forever Ahead', 'Here’s to us.', 'full-photo', 4.5, 'fade', 'none'),
    ],
  },
  {
    id: 'the-family-tapes',
    name: 'The Family Tapes',
    collection: 'Family & Relationships',
    description: 'Home-video nostalgia with warm tape grain, timestamps and heirloom warmth.',
    storyStyle: 'family',
    accent: '#d9a46c',
    background: '#211c17',
    foreground: '#f9f2e7',
    format: 'cinematic',
    mediaFocus: 'video',
    badge: 'Home video',
    soundtrackMood: 'emotional-nostalgic',
    design: makeDefaultDesign({
      backgroundColor: '#211c17',
      backgroundGradient: 'linear-gradient(155deg, #2d261f 0%, #16120f 100%)',
      foregroundColor: '#f9f2e7',
      accentColor: '#d9a46c',
      fontPairing: 'journal-hand',
      frameStyle: 'film-frame',
      photoFilter: 'film',
      grain: 0.28,
      lightLeak: 0.22,
      colourGrade: 'vintage',
      soundtrackMood: 'emotional-nostalgic',
    }),
    sceneRecipe: [
      S('cinematic-intro', 'Tape 01', 'The Family Tapes', 'full-video', 5, 'fade', 'video'),
      S('video-hero', 'Reel A', 'Sound of home', 'full-video', 6, 'cut', 'video'),
      S('memory-filmstrip', 'Snapshots', 'Between the reels', 'video-with-photo-strip', 5.5, 'slide', 'mixed'),
      S('people', 'Family Roll', 'Generations in frame', 'memory-grid', 4.5, 'fade', 'photo'),
      S('appreciation', 'Heirloom Note', 'Kept for years to come', 'full-photo', 5, 'fade', 'none'),
      S('closing', 'End of Tape', 'To be continued next year.', 'full-photo', 4.5, 'fade', 'none'),
    ],
  },
  {
    id: 'love-in-little-moments',
    name: 'Love in Little Moments',
    collection: 'Family & Relationships',
    description: 'Delicate scrapbook layout celebrating quiet gestures, anniversaries and togetherness.',
    storyStyle: 'relationship',
    accent: '#c9888b',
    background: '#f7efe9',
    foreground: '#3a2a2d',
    format: 'square',
    mediaFocus: 'photo',
    badge: 'Romance',
    soundtrackMood: 'romantic-soft',
    design: makeDefaultDesign({
      backgroundColor: '#f7efe9',
      backgroundGradient: 'linear-gradient(160deg, #fcf6f2 0%, #efe1da 100%)',
      foregroundColor: '#3a2a2d',
      accentColor: '#b56e72',
      fontPairing: 'editorial-serif',
      frameStyle: 'polaroid',
      photoFilter: 'soft',
      lightLeak: 0.14,
      soundtrackMood: 'romantic-soft',
    }),
    sceneRecipe: [
      S('opening', 'Little Moments', 'Love in Little Moments', 'full-photo', 4.5, 'fade', 'photo'),
      S('appreciation', 'Scrapbook', 'Collected afternoons', 'stacked-scrapbook', 5.5, 'fade', 'photo'),
      S('split-screen', 'Then & Now', 'How closely we grew', 'before-after', 5, 'fade', 'photo'),
      S('letter', 'Love Letter', 'Thank you for every small thing', 'full-photo', 6, 'fade', 'none'),
      S('closing', 'Always Yours', 'More little moments ahead.', 'full-photo', 4.5, 'fade', 'none'),
    ],
  },
  {
    id: 'the-memories-we-keep',
    name: 'The Memories We Keep',
    collection: 'Family & Relationships',
    description: 'Heirloom archival edition crafted for preserving milestones across a whole year.',
    storyStyle: 'family',
    accent: '#b79d6c',
    background: '#16211d',
    foreground: '#f6f2e8',
    format: 'print',
    mediaFocus: 'photo',
    badge: 'Heirloom',
    soundtrackMood: 'emotional-nostalgic',
    design: makeDefaultDesign({
      backgroundColor: '#16211d',
      backgroundGradient: 'linear-gradient(155deg, #1d2d27 0%, #0f1714 100%)',
      foregroundColor: '#f6f2e8',
      accentColor: '#c9ad76',
      fontPairing: 'classic-magazine',
      frameStyle: 'gold-frame',
      photoFilter: 'warm',
      vignette: 0.2,
      soundtrackMood: 'emotional-nostalgic',
    }),
    sceneRecipe: [
      S('opening', 'Archive', 'The Memories We Keep', 'full-photo', 4.5, 'fade', 'photo'),
      S('photo-hero', 'Signature Print', 'A frame for the mantle', 'full-photo', 5, 'fade', 'photo'),
      S('timeline', 'Season by Season', 'Collected over the months', 'chronological-timeline', 5.5, 'slide', 'photo'),
      S('photo-collage', 'Memory Spread', 'Kept together', 'photo-collage', 5.5, 'fade', 'photo'),
      S('reflection', 'Looking Back', 'Why these stay precious', 'full-photo', 5, 'fade', 'none'),
      S('closing', 'Preserved', 'Always worth revisiting.', 'full-photo', 4.5, 'fade', 'none'),
    ],
  },

  // ═══ 4. FRIENDS & COMMUNITY (5) ═══
  {
    id: 'the-day-ones-edition',
    name: 'The Day Ones Edition',
    collection: 'Friends & Community',
    description: 'A friendship-first recap celebrating the people who kept showing up through everything.',
    storyStyle: 'friendship',
    accent: '#d99bb0',
    background: '#211a2b',
    foreground: '#fff7fa',
    format: 'vertical',
    mediaFocus: 'mixed',
    badge: 'Friendship',
    soundtrackMood: 'celebratory-joyful',
    design: makeDefaultDesign({
      backgroundColor: '#211a2b',
      backgroundGradient: 'linear-gradient(155deg, #2d233b 0%, #16111e 100%)',
      foregroundColor: '#fff7fa',
      accentColor: '#d99bb0',
      fontPairing: 'modern-clean',
      frameStyle: 'polaroid',
      soundtrackMood: 'celebratory-joyful',
    }),
    sceneRecipe: [
      S('opening', 'Day Ones', 'To the Friends Who Stayed', 'full-photo', 4, 'zoom', 'photo'),
      S('people', 'The Circle', 'Our favourite people', 'memory-grid', 4.5, 'slide', 'photo'),
      S('photo-collage', 'Unforgettable Hangouts', 'Late nights & loud laughs', 'photo-collage', 5, 'slide', 'mixed'),
      S('video-hero', 'Inside Joke', 'You had to be there', 'full-video', 5.5, 'cut', 'video'),
      S('appreciation', 'Real Talk', 'Grateful for every check-in', 'full-photo', 5, 'fade', 'none'),
      S('closing', 'Always Locked In', 'Same crew next year.', 'full-photo', 4, 'fade', 'none'),
    ],
  },
  {
    id: 'the-people-around-me',
    name: 'The People Around Me',
    collection: 'Friends & Community',
    description: 'Celebrate the friendships, mentors, neighbours and communities that shaped your year.',
    storyStyle: 'people',
    accent: '#93c4bb',
    background: '#152521',
    foreground: '#f5fbf8',
    format: 'cinematic',
    mediaFocus: 'photo',
    badge: 'People',
    soundtrackMood: 'warm-family',
    design: makeDefaultDesign({
      backgroundColor: '#152521',
      backgroundGradient: 'linear-gradient(155deg, #1d342e 0%, #0e1916 100%)',
      foregroundColor: '#f5fbf8',
      accentColor: '#93c4bb',
      fontPairing: 'editorial-serif',
      frameStyle: 'rounded-card',
      soundtrackMood: 'warm-family',
    }),
    sceneRecipe: [
      S('opening', 'Portraits', 'The People Around Me', 'full-photo', 4.5, 'fade', 'photo'),
      S('people', 'Directory of Thanks', 'Every name matters', 'memory-grid', 5, 'fade', 'photo'),
      S('memory-filmstrip', 'Shared Moments', 'Frames with good company', 'filmstrip', 5, 'slide', 'photo'),
      S('reflection', 'What You Taught Me', 'How community carries us', 'full-photo', 5, 'fade', 'none'),
      S('closing', 'With Gratitude', 'Thank you for being near.', 'full-photo', 4, 'fade', 'none'),
    ],
  },
  {
    id: 'our-best-days',
    name: 'Our Best Days',
    collection: 'Friends & Community',
    description: 'Bright, sunlit montage celebrating weekends, road trips and effortless laughter.',
    storyStyle: 'friendship',
    accent: '#e8a85c',
    background: '#f6efe2',
    foreground: '#2b251f',
    format: 'vertical',
    mediaFocus: 'mixed',
    badge: 'Good times',
    soundtrackMood: 'upbeat-energetic',
    design: makeDefaultDesign({
      backgroundColor: '#f6efe2',
      backgroundGradient: 'linear-gradient(160deg, #fcf7ee 0%, #ecdfcb 100%)',
      foregroundColor: '#2b251f',
      accentColor: '#c97b32',
      fontPairing: 'bold-recap',
      frameStyle: 'polaroid',
      photoFilter: 'vivid',
      lightLeak: 0.16,
      soundtrackMood: 'upbeat-energetic',
    }),
    sceneRecipe: [
      S('opening', 'Sunlit', 'Our Best Days', 'full-photo', 4, 'zoom', 'photo'),
      S('celebration', 'Peak Days', 'Moments on high volume', 'full-montage', 5, 'slide', 'mixed'),
      S('split-screen', 'Back-to-Back', 'Twice the memories', 'split-screen', 4.5, 'slide', 'mixed'),
      S('people', 'Good Company', 'Who made every trip', 'memory-grid', 4.5, 'fade', 'photo'),
      S('closing', 'More Soon', 'To even brighter days.', 'full-photo', 4, 'fade', 'none'),
    ],
  },
  {
    id: 'campus-chronicles',
    name: 'Campus Chronicles',
    collection: 'Friends & Community',
    description: 'Energetic chronicle of semesters, dorm stories, study nights and graduation joy.',
    storyStyle: 'friendship',
    accent: '#6dc4b0',
    background: '#13242b',
    foreground: '#f2f9f7',
    format: 'vertical',
    mediaFocus: 'mixed',
    badge: 'Campus',
    soundtrackMood: 'lofi-casual',
    design: makeDefaultDesign({
      backgroundColor: '#13242b',
      backgroundGradient: 'linear-gradient(155deg, #1b333d 0%, #0c171c 100%)',
      foregroundColor: '#f2f9f7',
      accentColor: '#6dc4b0',
      fontPairing: 'modern-clean',
      frameStyle: 'polaroid',
      photoFilter: 'film',
      soundtrackMood: 'lofi-casual',
    }),
    sceneRecipe: [
      S('opening', 'Yearbook', 'Campus Chronicles', 'full-photo', 4, 'slide', 'photo'),
      S('monthly-recap', 'Semesters', 'From lecture hall to late night', 'memory-grid', 5, 'slide', 'mixed'),
      S('video-hero', 'Campus Reel', 'Between classes', 'full-video', 5.5, 'cut', 'video'),
      S('milestone', 'Exams & Wins', 'We actually made it', 'full-photo', 4.5, 'zoom', 'any'),
      S('people', 'Hallmates & Crew', 'Class of unforgettable', 'photo-collage', 5, 'fade', 'photo'),
      S('closing', 'Signed', 'See you after break.', 'full-photo', 4, 'fade', 'none'),
    ],
  },
  {
    id: 'our-community-our-story',
    name: 'Our Community, Our Story',
    collection: 'Friends & Community',
    description: 'Group recap tailored for clubs, churches, teams, collectives and neighbourhood circles.',
    storyStyle: 'people',
    accent: '#8dc29a',
    background: '#15231b',
    foreground: '#f4faf5',
    format: 'cinematic',
    mediaFocus: 'mixed',
    badge: 'Collective',
    soundtrackMood: 'grateful-heartfelt',
    design: makeDefaultDesign({
      backgroundColor: '#15231b',
      backgroundGradient: 'linear-gradient(155deg, #1e3327 0%, #0e1812 100%)',
      foregroundColor: '#f4faf5',
      accentColor: '#8dc29a',
      fontPairing: 'classic-magazine',
      frameStyle: 'thin-border',
      soundtrackMood: 'grateful-heartfelt',
    }),
    sceneRecipe: [
      S('opening', 'Community', 'Our Community, Our Story', 'full-photo', 4.5, 'fade', 'photo'),
      S('stats', 'Together', 'What we gathered', 'full-photo', 4, 'zoom', 'none'),
      S('celebration', 'Gatherings', 'Events that united us', 'full-montage', 5.5, 'slide', 'mixed'),
      S('people', 'Our Members', 'The voices in the room', 'memory-grid', 4.5, 'fade', 'photo'),
      S('appreciation', 'Thank You', 'Built by many hands', 'full-photo', 5, 'fade', 'none'),
      S('closing', 'Forward Together', 'Stronger next year.', 'full-photo', 4, 'fade', 'none'),
    ],
  },

  // ═══ 5. GRATITUDE & APPRECIATION (4) ═══
  {
    id: 'a-thousand-thank-yous',
    name: 'A Thousand Thank Yous',
    collection: 'Gratitude & Appreciation',
    description: 'A graceful visual appreciation story honouring everyone who made the year lighter.',
    storyStyle: 'gratitude',
    accent: '#c9a66c',
    background: '#f4eee4',
    foreground: '#352e26',
    format: 'print',
    mediaFocus: 'photo',
    badge: 'Gratitude',
    soundtrackMood: 'grateful-heartfelt',
    design: makeDefaultDesign({
      backgroundColor: '#f4eee4',
      backgroundGradient: 'linear-gradient(160deg, #faf6ef 0%, #ebe1d0 100%)',
      foregroundColor: '#352e26',
      accentColor: '#b38b4f',
      fontPairing: 'editorial-serif',
      frameStyle: 'editorial-mat',
      photoFilter: 'warm',
      soundtrackMood: 'grateful-heartfelt',
    }),
    sceneRecipe: [
      S('opening', 'Gratitude', 'A Thousand Thank Yous', 'full-photo', 4.5, 'fade', 'photo'),
      S('people', 'Honoured', 'Names held close', 'memory-grid', 4.5, 'fade', 'photo'),
      S('appreciation', 'Thank You', 'For every quiet kindness', 'stacked-scrapbook', 5.5, 'fade', 'photo'),
      S('photo-hero', 'Shared Joy', 'A favourite memory with you', 'full-photo', 5, 'fade', 'photo'),
      S('closing', 'With Gratitude', 'Forever thankful.', 'full-photo', 4.5, 'fade', 'none'),
    ],
  },
  {
    id: 'a-letter-to-my-people',
    name: 'A Letter to My People',
    collection: 'Gratitude & Appreciation',
    description: 'Personal letterpress storytelling with generous margins for heartfelt writing.',
    storyStyle: 'letter',
    accent: '#a58b69',
    background: '#f6f0e6',
    foreground: '#39332b',
    format: 'print',
    mediaFocus: 'text',
    badge: 'Letter',
    soundtrackMood: 'calm-reflective',
    design: makeDefaultDesign({
      backgroundColor: '#f6f0e6',
      backgroundGradient: 'linear-gradient(165deg, #fbf7f0 0%, #ece3d5 100%)',
      foregroundColor: '#39332b',
      accentColor: '#8d724f',
      fontPairing: 'journal-hand',
      textAlign: 'left',
      textPlacement: 'center',
      frameStyle: 'thin-border',
      vignette: 0.04,
      soundtrackMood: 'calm-reflective',
    }),
    sceneRecipe: [
      S('opening', 'Dear Friends', 'A Letter to My People', 'full-photo', 4.5, 'fade', 'none'),
      S('letter', 'Paragraph I', 'Looking back with honesty', 'full-photo', 6.5, 'fade', 'none'),
      S('photo-hero', 'Attached Print', 'A moment to remember', 'full-photo', 5, 'fade', 'photo'),
      S('letter', 'Paragraph II', 'What you meant to me', 'full-photo', 6, 'fade', 'none'),
      S('future-intentions', 'Postscript', 'Wishing you peace ahead', 'full-photo', 5, 'fade', 'none'),
      S('closing', 'Signed', 'With all my warmth.', 'full-photo', 4.5, 'fade', 'none'),
    ],
  },
  {
    id: 'you-made-a-difference',
    name: 'You Made a Difference',
    collection: 'Gratitude & Appreciation',
    description: 'An intimate one-to-one dedication created for someone whose presence changed your year.',
    storyStyle: 'dedication',
    accent: '#e4be73',
    background: '#171c2b',
    foreground: '#fffaf0',
    format: 'vertical',
    mediaFocus: 'mixed',
    badge: 'One person',
    soundtrackMood: 'grateful-heartfelt',
    design: makeDefaultDesign({
      backgroundColor: '#171c2b',
      backgroundGradient: 'linear-gradient(155deg, #21283e 0%, #10131e 100%)',
      foregroundColor: '#fffaf0',
      accentColor: '#e4be73',
      fontPairing: 'editorial-serif',
      frameStyle: 'gold-frame',
      textAlign: 'center',
      soundtrackMood: 'grateful-heartfelt',
    }),
    sceneRecipe: [
      S('opening', 'Dedication', 'You Made a Difference', 'full-photo', 4.5, 'fade', 'photo'),
      S('letter', 'Why You', 'What I noticed this year', 'full-photo', 6, 'fade', 'none'),
      S('split-screen', 'With You', 'Moments I’ll keep', 'split-screen', 5, 'fade', 'mixed'),
      S('future-intentions', 'My Wish', 'For your year ahead', 'full-photo', 5, 'fade', 'none'),
      S('closing', 'Thank You', 'Always cheering for you.', 'full-photo', 4.5, 'fade', 'none'),
    ],
  },
  {
    id: 'the-gratitude-wall',
    name: 'The Gratitude Wall',
    collection: 'Gratitude & Appreciation',
    description: 'Gather multiple thank-you notes, names and memories together in a clean square mosaic.',
    storyStyle: 'wall',
    accent: '#8fc7bf',
    background: '#15231f',
    foreground: '#f7fbf8',
    format: 'square',
    mediaFocus: 'text',
    badge: 'Many thanks',
    soundtrackMood: 'minimal-ambient',
    design: makeDefaultDesign({
      backgroundColor: '#15231f',
      backgroundGradient: 'linear-gradient(160deg, #1d312b 0%, #0e1714 100%)',
      foregroundColor: '#f7fbf8',
      accentColor: '#8fc7bf',
      fontPairing: 'modern-clean',
      frameStyle: 'rounded-card',
      soundtrackMood: 'minimal-ambient',
    }),
    sceneRecipe: [
      S('opening', 'Wall of Thanks', 'The Gratitude Wall', 'full-photo', 4, 'fade', 'none'),
      S('people', 'Thanked', 'Every name in lights', 'memory-grid', 5, 'fade', 'any'),
      S('appreciation', 'Notes', 'Collected words of gratitude', 'photo-collage', 5.5, 'fade', 'photo'),
      S('reflection', 'Takeaway', 'Wealth measured in kindness', 'full-photo', 5, 'fade', 'none'),
      S('closing', 'Always Grateful', 'Thank you, truly.', 'full-photo', 4, 'fade', 'none'),
    ],
  },

  // ═══ 6. TRAVEL & ADVENTURES (2) ═══
  {
    id: 'postcards-from-my-year',
    name: 'Postcards From My Year',
    collection: 'Travel & Adventures',
    description: 'Vintage postcard framing for road trips, flights, coastlines and unforgettable stops.',
    storyStyle: 'editorial',
    accent: '#d89f68',
    background: '#f3ece0',
    foreground: '#2b2822',
    format: 'cinematic',
    mediaFocus: 'photo',
    badge: 'Postcards',
    soundtrackMood: 'acoustic-organic',
    design: makeDefaultDesign({
      backgroundColor: '#f3ece0',
      backgroundGradient: 'linear-gradient(160deg, #f9f3ea 0%, #e8ddcb 100%)',
      foregroundColor: '#2b2822',
      accentColor: '#b8763e',
      fontPairing: 'classic-magazine',
      frameStyle: 'polaroid',
      photoFilter: 'warm',
      colourGrade: 'golden',
      lightLeak: 0.12,
      soundtrackMood: 'acoustic-organic',
    }),
    sceneRecipe: [
      S('opening', 'Postcard', 'Postcards From My Year', 'full-photo', 4.5, 'fade', 'photo'),
      S('memory-filmstrip', 'Route Strip', 'Stops along the way', 'filmstrip', 5.5, 'slide', 'photo'),
      S('photo-hero', 'Favourite View', 'Wish you were here', 'full-photo', 5, 'fade', 'photo'),
      S('split-screen', 'Day & Night', 'Two skies, one journey', 'split-screen', 5, 'slide', 'mixed'),
      S('timeline', 'Itinerary', 'From departure to home', 'chronological-timeline', 5.5, 'slide', 'photo'),
      S('closing', 'Stamped', 'Already dreaming of the next trip.', 'full-photo', 4.5, 'fade', 'none'),
    ],
  },
  {
    id: 'the-places-that-made-us',
    name: 'The Places That Made Us',
    collection: 'Travel & Adventures',
    description: 'Widescreen travel documentary honouring the cities, landscapes and tables you shared.',
    storyStyle: 'chapters',
    accent: '#78b9c9',
    background: '#0f1e26',
    foreground: '#f2f7f9',
    format: 'cinematic',
    mediaFocus: 'mixed',
    badge: 'Travel film',
    soundtrackMood: 'cinematic-inspiring',
    design: makeDefaultDesign({
      backgroundColor: '#0f1e26',
      backgroundGradient: 'linear-gradient(155deg, #162e3a 0%, #091318 100%)',
      foregroundColor: '#f2f7f9',
      accentColor: '#78b9c9',
      fontPairing: 'cinema-display',
      frameStyle: 'film-frame',
      colourGrade: 'cinema-teal',
      vignette: 0.3,
      motionPreset: 'pan-left',
      soundtrackMood: 'cinematic-inspiring',
    }),
    sceneRecipe: [
      S('cinematic-intro', 'Departure', 'The Places That Made Us', 'full-video', 5, 'fade', 'video'),
      S('photo-hero', 'Destination I', 'Where the map opened up', 'full-photo', 5, 'fade', 'photo'),
      S('picture-in-picture', 'On Location', 'Postcard with live clip', 'photo-with-video-pip', 5.5, 'zoom', 'mixed'),
      S('celebration', 'Every Stop', 'Cities, roads & coastlines', 'full-montage', 5.5, 'slide', 'mixed'),
      S('reflection', 'What Travel Taught', 'Smaller suitcase, bigger heart', 'full-photo', 4.5, 'fade', 'none'),
      S('closing', 'Home Again', 'Ready for new horizons.', 'full-photo', 4.5, 'fade', 'none'),
    ],
  },

  // ═══ 7. CELEBRATIONS & MILESTONES (4) ═══
  {
    id: 'a-year-of-celebrations',
    name: 'A Year of Celebrations',
    collection: 'Celebrations & Milestones',
    description: 'Joyful anthology of birthdays, weddings, dinners, toasts and loud applause.',
    storyStyle: 'celebration',
    accent: '#f0c36d',
    background: '#1a1526',
    foreground: '#fffaf2',
    format: 'vertical',
    mediaFocus: 'mixed',
    badge: 'Party reel',
    soundtrackMood: 'celebratory-joyful',
    design: makeDefaultDesign({
      backgroundColor: '#1a1526',
      backgroundGradient: 'linear-gradient(155deg, #281f3b 0%, #110d1a 100%)',
      foregroundColor: '#fffaf2',
      accentColor: '#f0c36d',
      fontPairing: 'bold-recap',
      frameStyle: 'gold-frame',
      lightLeak: 0.18,
      soundtrackMood: 'celebratory-joyful',
    }),
    sceneRecipe: [
      S('opening', 'Cheers', 'A Year of Celebrations', 'full-photo', 4, 'zoom', 'any'),
      S('celebration', 'Biggest Toasts', 'Confetti, candles & music', 'full-montage', 5.5, 'zoom', 'mixed'),
      S('video-hero', 'Dance Floor', 'Sound up for this one', 'full-video', 5.5, 'cut', 'video'),
      S('photo-collage', 'Snapshots', 'Joy caught on camera', 'photo-collage', 5, 'slide', 'photo'),
      S('people', 'Guest List', 'Everyone who celebrated with us', 'memory-grid', 4.5, 'fade', 'any'),
      S('closing', 'Raise a Glass', 'Here’s to celebrating more.', 'full-photo', 4, 'fade', 'none'),
    ],
  },
  {
    id: 'twelve-months-one-story',
    name: 'Twelve Months, One Story',
    collection: 'Celebrations & Milestones',
    description: 'Chronological twelve-beat calendar recap uniting every season in one flowing arc.',
    storyStyle: 'chapters',
    accent: '#82cfd3',
    background: '#112028',
    foreground: '#f5fbfc',
    format: 'cinematic',
    mediaFocus: 'mixed',
    badge: 'Full year',
    soundtrackMood: 'cinematic-inspiring',
    design: makeDefaultDesign({
      backgroundColor: '#112028',
      backgroundGradient: 'linear-gradient(155deg, #18303c 0%, #0b151a 100%)',
      foregroundColor: '#f5fbfc',
      accentColor: '#82cfd3',
      fontPairing: 'editorial-serif',
      frameStyle: 'thin-border',
      soundtrackMood: 'cinematic-inspiring',
    }),
    sceneRecipe: [
      S('opening', 'Calendar', 'Twelve Months, One Story', 'full-photo', 4, 'fade', 'any'),
      S('timeline', 'Early Year', 'January → April', 'chronological-timeline', 5, 'slide', 'mixed'),
      S('monthly-recap', 'Mid Year', 'May → August', 'memory-grid', 5, 'slide', 'mixed'),
      S('memory-filmstrip', 'Late Year', 'September → December', 'filmstrip', 5, 'slide', 'mixed'),
      S('stats', 'Year Tally', 'What the year held', 'full-photo', 4, 'zoom', 'none'),
      S('closing', 'Full Circle', 'And the story continues.', 'full-photo', 4, 'fade', 'none'),
    ],
  },
  {
    id: 'the-plot-twists',
    name: 'The Plot Twists',
    collection: 'Celebrations & Milestones',
    description: 'Bold dramatic pacing for surprising turns, bold leaps and unexpected blessings.',
    storyStyle: 'stats',
    accent: '#e88b76',
    background: '#1d141a',
    foreground: '#fcf6f4',
    format: 'vertical',
    mediaFocus: 'mixed',
    badge: 'Plot twist',
    soundtrackMood: 'upbeat-energetic',
    design: makeDefaultDesign({
      backgroundColor: '#1d141a',
      backgroundGradient: 'linear-gradient(155deg, #2d1d27 0%, #120c10 100%)',
      foregroundColor: '#fcf6f4',
      accentColor: '#e88b76',
      fontPairing: 'bold-recap',
      headingWeight: 700,
      defaultTransition: 'zoom',
      frameStyle: 'thin-border',
      soundtrackMood: 'upbeat-energetic',
    }),
    sceneRecipe: [
      S('opening', 'Plot Twist', 'Did Not See That Coming', 'full-photo', 4, 'zoom', 'any'),
      S('chapter-divider', 'The Shift', 'Everything pivoted here', 'full-photo', 3, 'cut', 'none'),
      S('split-screen', 'Before & After', 'How fast life turns', 'before-after', 5, 'slide', 'photo'),
      S('video-hero', 'Live Reaction', 'In real time', 'full-video', 5, 'cut', 'video'),
      S('reflection', 'Silver Lining', 'Why it ended up better', 'full-photo', 5, 'fade', 'none'),
      S('closing', 'Season Finale', 'Bring on the next twist.', 'full-photo', 4, 'fade', 'none'),
    ],
  },
  {
    id: 'a-year-of-firsts',
    name: 'A Year of Firsts',
    collection: 'Celebrations & Milestones',
    description: 'Bright optimistic edition spotlighting first trips, new homes, bold starts and discoveries.',
    storyStyle: 'milestone',
    accent: '#f0b86e',
    background: '#f5efe6',
    foreground: '#27231e',
    format: 'square',
    mediaFocus: 'mixed',
    badge: 'Firsts',
    soundtrackMood: 'new-year-hopeful',
    design: makeDefaultDesign({
      backgroundColor: '#f5efe6',
      backgroundGradient: 'linear-gradient(160deg, #faf6ef 0%, #ece2d3 100%)',
      foregroundColor: '#27231e',
      accentColor: '#c48335',
      fontPairing: 'classic-magazine',
      frameStyle: 'rounded-card',
      photoFilter: 'vivid',
      soundtrackMood: 'new-year-hopeful',
    }),
    sceneRecipe: [
      S('opening', 'Firsts', 'A Year of Firsts', 'full-photo', 4, 'fade', 'photo'),
      S('timeline', 'Timeline of Firsts', 'Every leap I took', 'chronological-timeline', 5.5, 'slide', 'mixed'),
      S('milestone', 'Biggest First', 'Worth remembering forever', 'full-photo', 5, 'zoom', 'any'),
      S('photo-collage', 'New Memories', 'Fresh chapters captured', 'photo-collage', 5, 'fade', 'photo'),
      S('closing', 'Still Brave', 'Here’s to more firsts.', 'full-photo', 4, 'fade', 'none'),
    ],
  },

  // ═══ 8. NEW CHAPTERS (4) ═══
  {
    id: 'hello-2027',
    name: 'Hello, 2027',
    collection: 'New Chapters',
    description: 'Close the year with gratitude and step into the new year with optimism and sparkle.',
    storyStyle: 'celebration',
    accent: '#efc76f',
    background: '#101a32',
    foreground: '#fffaf1',
    format: 'vertical',
    mediaFocus: 'mixed',
    badge: 'New Year',
    soundtrackMood: 'new-year-hopeful',
    design: makeDefaultDesign({
      backgroundColor: '#101a32',
      backgroundGradient: 'linear-gradient(155deg, #172647 0%, #090f1f 100%)',
      foregroundColor: '#fffaf1',
      accentColor: '#efc76f',
      fontPairing: 'editorial-serif',
      frameStyle: 'gold-frame',
      textAlign: 'center',
      lightLeak: 0.2,
      soundtrackMood: 'new-year-hopeful',
    }),
    sceneRecipe: [
      S('opening', 'Countdown', 'Hello, 2027', 'full-photo', 4.5, 'zoom', 'any'),
      S('stats', 'Year Wrapped', 'What we’re bringing with us', 'full-photo', 4, 'zoom', 'none'),
      S('celebration', 'Highlight Reel', 'Thank you, 2026', 'full-montage', 5.5, 'slide', 'mixed'),
      S('appreciation', 'Gratitude', 'For everyone who made it bright', 'full-photo', 5, 'fade', 'none'),
      S('future-intentions', 'Wishes', 'What I hope for next', 'before-after', 5, 'fade', 'any'),
      S('closing', 'Midnight', 'Happy New Year.', 'full-photo', 4.5, 'fade', 'none'),
    ],
  },
  {
    id: 'the-next-chapter',
    name: 'The Next Chapter',
    collection: 'New Chapters',
    description: 'A calm future-facing edition for intentions, hopes and promises to carry forward.',
    storyStyle: 'future',
    accent: '#9ccac6',
    background: '#17232a',
    foreground: '#f4faf8',
    format: 'cinematic',
    mediaFocus: 'text',
    badge: 'Looking ahead',
    soundtrackMood: 'new-year-hopeful',
    design: makeDefaultDesign({
      backgroundColor: '#17232a',
      backgroundGradient: 'linear-gradient(160deg, #20323c 0%, #0f171c 100%)',
      foregroundColor: '#f4faf8',
      accentColor: '#9ccac6',
      fontPairing: 'cinema-display',
      frameStyle: 'thin-border',
      soundtrackMood: 'new-year-hopeful',
    }),
    sceneRecipe: [
      S('opening', 'Next Chapter', 'The Next Chapter', 'full-photo', 4.5, 'fade', 'none'),
      S('reflection', 'Closing the Book', 'What I learned', 'full-photo', 5, 'fade', 'none'),
      S('milestone', 'Carrying Forward', 'Proud foundations', 'full-photo', 4.5, 'fade', 'photo'),
      S('future-intentions', 'Intentions', 'What I’m making space for', 'before-after', 5.5, 'fade', 'any'),
      S('closing', 'Turn the Page', 'Here’s to what comes next.', 'full-photo', 4.5, 'fade', 'none'),
    ],
  },
  {
    id: 'my-growth-era',
    name: 'My Growth Era',
    collection: 'New Chapters',
    description: 'Reflective personal-evolution story contrasting who you were with who you became.',
    storyStyle: 'future',
    accent: '#7dbf9b',
    background: '#13241d',
    foreground: '#f4faf6',
    format: 'vertical',
    mediaFocus: 'mixed',
    badge: 'Growth',
    soundtrackMood: 'calm-reflective',
    design: makeDefaultDesign({
      backgroundColor: '#13241d',
      backgroundGradient: 'linear-gradient(160deg, #1b3329 0%, #0d1813 100%)',
      foregroundColor: '#f4faf6',
      accentColor: '#7dbf9b',
      fontPairing: 'editorial-serif',
      frameStyle: 'rounded-card',
      motionPreset: 'ken-burns-out',
      soundtrackMood: 'calm-reflective',
    }),
    sceneRecipe: [
      S('opening', 'Evolution', 'My Growth Era', 'full-photo', 4, 'fade', 'photo'),
      S('split-screen', 'Then vs Now', 'Notice how far you’ve come', 'before-after', 5.5, 'fade', 'photo'),
      S('reflection', 'Lessons Earned', 'The quiet breakthroughs', 'full-photo', 5, 'fade', 'none'),
      S('milestone', 'Habits & Wins', 'New roots taking hold', 'photo-collage', 5, 'slide', 'mixed'),
      S('future-intentions', 'Becoming', 'Where I’m heading next', 'full-photo', 5, 'fade', 'none'),
      S('closing', 'Keep Growing', 'Proud of the pace.', 'full-photo', 4, 'fade', 'none'),
    ],
  },
  {
    id: 'the-next-big-thing',
    name: 'The Next Big Thing',
    collection: 'New Chapters',
    description: 'Visionary announcement style crafted for launches, big dreams and bold next steps.',
    storyStyle: 'future',
    accent: '#e6c27a',
    background: '#0e1420',
    foreground: '#fbf9f4',
    format: 'cinematic',
    mediaFocus: 'mixed',
    badge: 'Manifesto',
    soundtrackMood: 'cinematic-inspiring',
    design: makeDefaultDesign({
      backgroundColor: '#0e1420',
      backgroundGradient: 'linear-gradient(155deg, #182236 0%, #090d15 100%)',
      foregroundColor: '#fbf9f4',
      accentColor: '#e6c27a',
      fontPairing: 'bold-recap',
      headingWeight: 700,
      textAlign: 'center',
      frameStyle: 'thin-border',
      defaultTransition: 'zoom',
      soundtrackMood: 'cinematic-inspiring',
    }),
    sceneRecipe: [
      S('cinematic-intro', 'Teaser', 'The Next Big Thing', 'full-video', 4.5, 'zoom', 'video'),
      S('chapter-divider', 'Momentum', 'Everything built up to this', 'full-photo', 3, 'cut', 'none'),
      S('milestone', 'Proof of Work', 'What already happened', 'photo-collage', 5, 'slide', 'mixed'),
      S('future-intentions', 'The Vision', 'What comes next', 'full-photo', 5.5, 'fade', 'none'),
      S('closing', 'Stay Tuned', 'Just getting started.', 'full-photo', 4, 'fade', 'none'),
    ],
  },
];

export function customToWrappedTemplate(custom: CustomWrappedTemplate): WrappedTemplate {
  return {
    id: custom.id,
    name: custom.name,
    collection: (WRAPPED_COLLECTIONS.includes(custom.collection as WrappedCollectionName)
      ? custom.collection
      : 'Wrapped & Personal') as WrappedCollectionName,
    description: custom.description,
    storyStyle: 'mixed',
    accent: custom.accent,
    background: custom.background,
    foreground: custom.foreground,
    format: custom.format,
    mediaFocus: custom.mediaFocus,
    badge: custom.badge || 'My Template',
    soundtrackMood: custom.soundtrackMood || custom.design.soundtrackMood || 'warm-family',
    design: custom.design,
    sceneRecipe: custom.sceneRecipe,
    isCustom: true,
  };
}

export type TemplateCreativeProfile = {
  artDirection: string;
  recommendedDurationSec: number;
  supportedRatios: Array<'9:16' | '16:9' | '1:1'>;
  animationProfile: {
    entrance: AnimationPresetId;
    exit: AnimationPresetId;
    motion: MotionPresetId;
    intensity: number;
  };
  transitionProfile: {
    defaultTransition: 'fade' | 'slide' | 'zoom' | 'cut';
    recipeTransitions: Array<'fade' | 'slide' | 'zoom' | 'cut'>;
  };
  mediaStates: {
    empty: string;
    partial: string;
    populated: string;
  };
};

export function getTemplateCreativeProfile(template: WrappedTemplate): TemplateCreativeProfile {
  const recipeDuration = template.sceneRecipe.reduce((sum, step) => sum + (step.durationSec || 4), 0);
  const supportedRatios: Array<'9:16' | '16:9' | '1:1'> =
    template.format === 'cinematic'
      ? ['16:9', '9:16', '1:1']
      : template.format === 'square'
        ? ['1:1', '9:16', '16:9']
        : ['9:16', '1:1', '16:9'];

  const artDirection = `${template.badge} · ${template.collection} · ${getTypographyPairing(template.design.fontPairing).label} · ${template.design.frameStyle} framing`;

  return {
    artDirection,
    recommendedDurationSec: Math.round(recipeDuration),
    supportedRatios,
    animationProfile: {
      entrance: template.design.entranceAnim,
      exit: template.design.exitAnim,
      motion: template.design.motionPreset,
      intensity: template.design.motionIntensity,
    },
    transitionProfile: {
      defaultTransition: template.design.defaultTransition,
      recipeTransitions: Array.from(new Set(template.sceneRecipe.map(s => s.transition))),
    },
    mediaStates: {
      empty: 'Editorial typography-led keepsake with curated colour grades and chapter pacing — ready even with zero uploads.',
      partial: `Adapts gracefully for 1–3 ${template.mediaFocus === 'video' ? 'clips' : 'memories'}, expanding lead hero slots without blank frames.`,
      populated: `Full ${template.sceneRecipe.length}-scene choreography across ${Array.from(new Set(template.sceneRecipe.map(s => s.composition))).slice(0, 3).join(', ')} layouts.`,
    },
  };
}

export const getWrappedTemplate = (id: string, customTemplates: CustomWrappedTemplate[] = []): WrappedTemplate => {
  const custom = customTemplates.find(t => t.id === id);
  if (custom) return customToWrappedTemplate(custom);
  return WRAPPED_TEMPLATES.find(template => template.id === id) || WRAPPED_TEMPLATES[1];
};
