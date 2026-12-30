import newYearMidnightImg from '../../assets/images/countdown_new_year_midnight_1798624726241.jpg';
import christmasHearthImg from '../../assets/images/countdown_christmas_hearth_1798624727137.jpg';
import valentinesPetalsImg from '../../assets/images/countdown_valentines_petals_1798624725211.jpg';
import independenceHeritageImg from '../../assets/images/countdown_independence_heritage_1798624724109.jpg';
import type { CountdownArtworkPreset, CountdownEvent } from '../../types/countdown';

const ARTWORK_PRESET_MAP: Partial<Record<CountdownArtworkPreset, string>> = {
  'new-year-midnight': newYearMidnightImg,
  'christmas-hearth': christmasHearthImg,
  'valentines-petals': valentinesPetalsImg,
  'independence-heritage': independenceHeritageImg,
};

export function isSafeMediaUrl(url: string | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 2000) return false;
  if (trimmed.startsWith('data:image/')) return true;
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function resolveEventArtworkUrl(event: Pick<CountdownEvent, 'visual'>): string | null {
  if (event.visual.coverImageUrl && isSafeMediaUrl(event.visual.coverImageUrl)) {
    return event.visual.coverImageUrl;
  }
  if (event.visual.artworkPreset && ARTWORK_PRESET_MAP[event.visual.artworkPreset]) {
    return ARTWORK_PRESET_MAP[event.visual.artworkPreset] || null;
  }
  return null;
}

export const ARTWORK_PRESET_OPTIONS: {
  id: CountdownArtworkPreset;
  label: string;
  previewUrl?: string;
}[] = [
  { id: 'new-year-midnight', label: 'Midnight City & Fireworks', previewUrl: newYearMidnightImg },
  { id: 'christmas-hearth', label: 'Candlelit Evergreen Courtyard', previewUrl: christmasHearthImg },
  { id: 'valentines-petals', label: 'Botanical Rose Conservatory', previewUrl: valentinesPetalsImg },
  { id: 'independence-heritage', label: 'Golden Hour Heritage Pavilion', previewUrl: independenceHeritageImg },
  { id: 'cultural-lanterns', label: 'Emerald Lantern Glow (CSS)' },
  { id: 'seasonal-solstice', label: 'Golden Solstice Horizon (CSS)' },
  { id: 'personal-botanical', label: 'Forest Sanctuary (CSS)' },
  { id: 'personal-champagne', label: 'Warm Champagne Linen (CSS)' },
];
