export type AiStoryTaskMeta = {
  id: string;
  label: string;
  description: string;
};

export type AiStatus = {
  configured: boolean;
  provider: string;
  model: string;
  tasks: AiStoryTaskMeta[];
  tones: string[];
};

export type AiSuggestionItem = {
  label: string;
  text: string;
  rationale: string;
};

export type AiStoryResult = {
  provider: string;
  model: string;
  task: string;
  tone: string;
  suggestions: AiSuggestionItem[];
  disclaimer: string;
};

export const FALLBACK_AI_TASKS: AiStoryTaskMeta[] = [
  { id: 'opening-line', label: 'Suggest opening lines', description: 'Craft warm opening lines for your Wrapped or appreciation cover.' },
  { id: 'closing-message', label: 'Suggest closing messages', description: 'Write a memorable closing sign-off for your story.' },
  { id: 'caption-rewrite', label: 'Rewrite or refine captions', description: 'Turn rough photo or video notes into clear, heartfelt captions.' },
  { id: 'chapter-titles', label: 'Suggest chapter titles', description: 'Create concise editorial titles for your story scenes.' },
  { id: 'gratitude-message', label: 'Draft heartfelt appreciation', description: 'Shape your real notes into a sincere thank-you message.' },
  { id: 'polish-grammar', label: 'Polish grammar & clarity', description: 'Fix spelling, flow and rhythm while keeping your authentic voice.' },
  { id: 'emotional-tone', label: 'Adjust emotional tone', description: 'Reframe your draft in a warmer, lighter, or more reflective tone.' },
  { id: 'scene-order', label: 'Suggest scene ordering', description: 'Recommend an emotional arc for your existing scenes.' },
  { id: 'highlight-summary', label: 'Summarise your highlights', description: 'Distil your written highlights into a tight story recap.' },
  { id: 'birthday-note', label: 'Draft a birthday tribute', description: 'Compose a personal birthday message based only on your notes.' },
  { id: 'new-year-wishes', label: 'Craft New Year wishes', description: 'Write hopeful wishes for the chapter ahead.' },
  { id: 'recipient-personalise', label: 'Personalise for one recipient', description: 'Adapt a shared appreciation message for one specific person.' },
  { id: 'reflection-prompts', label: 'Suggest reflection prompts', description: 'Generate thoughtful questions to help you remember more details.' },
  { id: 'shorten-scene', label: 'Tighten text for a slide', description: 'Condense a longer note so it reads effortlessly on a story card.' },
  { id: 'video-voiceover', label: 'Draft a narration script', description: 'Turn your existing scene notes into a calm spoken voiceover script.' },
];

export const FALLBACK_AI_TONES = [
  'warm', 'poetic', 'playful', 'grateful', 'minimal',
  'cinematic', 'formal', 'reflective', 'celebratory', 'intimate',
];

export async function fetchAiStoryStatus(): Promise<AiStatus> {
  try {
    const res = await fetch('/api/ai/status');
    if (!res.ok) throw new Error('Status unavailable');
    return (await res.json()) as AiStatus;
  } catch {
    return {
      configured: false,
      provider: 'gemini',
      model: 'gemini-helium',
      tasks: FALLBACK_AI_TASKS,
      tones: FALLBACK_AI_TONES,
    };
  }
}

export async function requestAiStorySuggestions(params: {
  task: string;
  tone: string;
  sourceText: string;
  context?: {
    title?: string;
    ownerName?: string;
    recipient?: string;
    year?: number;
    people?: string[];
    sceneTitles?: string[];
  };
  consentGranted: boolean;
}): Promise<AiStoryResult> {
  const res = await fetch('/api/ai/story', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const body = (await res.json().catch(() => ({}))) as AiStoryResult & { error?: string };
  if (!res.ok) {
    throw new Error(body.error || 'AI storytelling request failed.');
  }
  return body;
}
