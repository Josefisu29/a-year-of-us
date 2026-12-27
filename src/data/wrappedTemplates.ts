export type WrappedTemplate = {
  id: string;
  name: string;
  collection: 'The Wrapped Collection' | 'The Creator Collection' | 'The People Collection' | 'Gratitude & Appreciation' | 'New Year Collection';
  description: string;
  storyStyle: 'stats' | 'chapters' | 'video' | 'editorial' | 'vertical' | 'creator' | 'mixed' | 'milestone' | 'family' | 'friendship' | 'relationship' | 'people' | 'gratitude' | 'letter' | 'dedication' | 'wall' | 'celebration' | 'future';
  accent: string;
  background: string;
  foreground: string;
  format: 'vertical' | 'cinematic' | 'square' | 'print';
  mediaFocus: 'mixed' | 'photo' | 'video' | 'text';
  badge: string;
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

export const WRAPPED_TEMPLATES: WrappedTemplate[] = [
  { id: 'numbers-of-my-year', name: 'The Numbers of My Year', collection: 'The Wrapped Collection', description: 'A bold data story built only from your real memories, selections and milestones.', storyStyle: 'stats', accent: '#e6bd69', background: '#111a2e', foreground: '#fffaf0', format: 'vertical', mediaFocus: 'mixed', badge: 'Data story' },
  { id: 'my-year-in-chapters', name: 'My Year in Chapters', collection: 'The Wrapped Collection', description: 'A cinematic journey through the scenes and chapters that shaped your year.', storyStyle: 'chapters', accent: '#78d5d4', background: '#0c1a28', foreground: '#f6f4ec', format: 'vertical', mediaFocus: 'mixed', badge: 'Cinematic' },
  { id: 'my-year-in-motion', name: 'My Year in Motion', collection: 'The Wrapped Collection', description: 'A video-led recap with space for short clips, captions and turning points.', storyStyle: 'video', accent: '#b9a5f3', background: '#17152c', foreground: '#fbf9ff', format: 'vertical', mediaFocus: 'video', badge: 'Video first' },
  { id: 'the-year-in-frames', name: 'The Year in Frames', collection: 'The Wrapped Collection', description: 'A refined photo journal with generous space for photographs and captions.', storyStyle: 'editorial', accent: '#c9a66b', background: '#f3eee4', foreground: '#27352e', format: 'print', mediaFocus: 'photo', badge: 'Photo journal' },
  { id: 'moments-on-repeat', name: 'Moments on Repeat', collection: 'The Creator Collection', description: 'Fast, vertical memory scenes designed for swipe-through storytelling.', storyStyle: 'vertical', accent: '#8ed9e6', background: '#10172a', foreground: '#fff', format: 'vertical', mediaFocus: 'video', badge: 'Short form' },
  { id: 'the-creators-year', name: "The Creator's Year", collection: 'The Creator Collection', description: 'Showcase projects, published work, creative experiments and personal wins.', storyStyle: 'creator', accent: '#f5a96c', background: '#1a1b2e', foreground: '#fff7f0', format: 'cinematic', mediaFocus: 'mixed', badge: 'Creator recap' },
  { id: 'my-life-my-highlights', name: 'My Life, My Highlights', collection: 'The Creator Collection', description: 'A balanced mix of photographs, clips and your own commentary.', storyStyle: 'mixed', accent: '#84d1bc', background: '#10231f', foreground: '#f5fbf7', format: 'cinematic', mediaFocus: 'mixed', badge: 'Mixed media' },
  { id: 'the-milestone-edition', name: 'The Milestone Edition', collection: 'The Creator Collection', description: 'A focused celebration of growth, progress and meaningful achievements.', storyStyle: 'milestone', accent: '#e1bd75', background: '#20202a', foreground: '#fffaf1', format: 'square', mediaFocus: 'mixed', badge: 'Achievements' },
  { id: 'our-family-album', name: 'Our Family Album', collection: 'The People Collection', description: 'A warm shared-year album for family stories, gatherings and traditions.', storyStyle: 'family', accent: '#bd9b72', background: '#f2e9dc', foreground: '#3b3028', format: 'print', mediaFocus: 'photo', badge: 'Family' },
  { id: 'the-day-ones-edition', name: 'The Day Ones Edition', collection: 'The People Collection', description: 'A friendship-first recap for the people who kept showing up.', storyStyle: 'friendship', accent: '#d99bb0', background: '#211a2b', foreground: '#fff7fa', format: 'vertical', mediaFocus: 'mixed', badge: 'Friendship' },
  { id: 'our-story', name: 'Our Story', collection: 'The People Collection', description: 'A shared relationship story told through moments, notes and memories.', storyStyle: 'relationship', accent: '#e2b4a0', background: '#261a22', foreground: '#fff8f4', format: 'vertical', mediaFocus: 'mixed', badge: 'Together' },
  { id: 'the-people-around-me', name: 'The People Around Me', collection: 'The People Collection', description: 'Celebrate the people, communities and connections that shaped your year.', storyStyle: 'people', accent: '#93c4bb', background: '#152521', foreground: '#f5fbf8', format: 'cinematic', mediaFocus: 'photo', badge: 'People' },
  { id: 'a-thousand-thank-yous', name: 'A Thousand Thank Yous', collection: 'Gratitude & Appreciation', description: 'A graceful, visual appreciation story for everyone who mattered.', storyStyle: 'gratitude', accent: '#c9a66c', background: '#f4eee4', foreground: '#352e26', format: 'print', mediaFocus: 'photo', badge: 'Gratitude' },
  { id: 'a-letter-to-my-people', name: 'A Letter to My People', collection: 'Gratitude & Appreciation', description: 'A personal letter experience with editorial typography and keepsake scenes.', storyStyle: 'letter', accent: '#a58b69', background: '#f6f0e6', foreground: '#39332b', format: 'print', mediaFocus: 'text', badge: 'Letter' },
  { id: 'you-made-a-difference', name: 'You Made a Difference', collection: 'Gratitude & Appreciation', description: 'A dedicated message for one person whose presence changed your year.', storyStyle: 'dedication', accent: '#e4be73', background: '#171c2b', foreground: '#fffaf0', format: 'vertical', mediaFocus: 'mixed', badge: 'One person' },
  { id: 'the-gratitude-wall', name: 'The Gratitude Wall', collection: 'Gratitude & Appreciation', description: 'Bring several thank-you notes together in one thoughtful collection.', storyStyle: 'wall', accent: '#8fc7bf', background: '#15231f', foreground: '#f7fbf8', format: 'square', mediaFocus: 'text', badge: 'Many thanks' },
  { id: 'hello-2027', name: 'Hello, 2027', collection: 'New Year Collection', description: 'Close the year with gratitude and welcome the next chapter with hope.', storyStyle: 'celebration', accent: '#efc76f', background: '#101a32', foreground: '#fffaf1', format: 'vertical', mediaFocus: 'mixed', badge: 'New Year' },
  { id: 'the-next-chapter', name: 'The Next Chapter', collection: 'New Year Collection', description: 'A future-facing story for intentions, hopes and the things you want to carry forward.', storyStyle: 'future', accent: '#9ccac6', background: '#17232a', foreground: '#f4faf8', format: 'cinematic', mediaFocus: 'text', badge: 'Looking ahead' },
];

export const getWrappedTemplate = (id: string) => WRAPPED_TEMPLATES.find(template => template.id === id) || WRAPPED_TEMPLATES[1];
