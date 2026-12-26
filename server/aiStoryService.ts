import { GoogleGenAI } from '@google/genai';

export const AI_STORY_TASKS = [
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
] as const;

export const AI_WRITING_TONES = [
  'warm',
  'poetic',
  'playful',
  'grateful',
  'minimal',
  'cinematic',
  'formal',
  'reflective',
  'celebratory',
  'intimate',
] as const;

export type AiStoryTaskId = (typeof AI_STORY_TASKS)[number]['id'];
export type AiWritingTone = (typeof AI_WRITING_TONES)[number];

export type AiStoryRequest = {
  task: AiStoryTaskId;
  tone: AiWritingTone;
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
};

export type AiStoryResponse = {
  provider: string;
  model: string;
  task: AiStoryTaskId;
  tone: AiWritingTone;
  suggestions: Array<{ label: string; text: string; rationale: string }>;
  disclaimer: string;
};

export interface AiStoryProvider {
  readonly name: string;
  readonly model: string;
  isConfigured(): boolean;
  generate(request: AiStoryRequest): Promise<AiStoryResponse>;
}

const VALID_TASKS = new Set<string>(AI_STORY_TASKS.map(t => t.id));
const VALID_TONES = new Set<string>(AI_WRITING_TONES);

export function validateAiStoryRequest(body: unknown): { ok: true; value: AiStoryRequest } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Invalid request payload.' };
  const raw = body as Record<string, unknown>;
  if (raw.consentGranted !== true) {
    return { ok: false, error: 'Explicit user consent is required before sending text to the AI storytelling assistant.' };
  }
  const task = String(raw.task || '');
  const tone = String(raw.tone || '');
  if (!VALID_TASKS.has(task)) return { ok: false, error: 'Unsupported storytelling task.' };
  if (!VALID_TONES.has(tone)) return { ok: false, error: 'Unsupported writing tone.' };
  const sourceText = String(raw.sourceText || '').trim().slice(0, 6000);
  if (!sourceText && task !== 'reflection-prompts') {
    return { ok: false, error: 'Provide at least a few words or notes so the assistant can build from your real story.' };
  }

  const rawCtx = raw.context && typeof raw.context === 'object' ? (raw.context as Record<string, unknown>) : {};
  const context = {
    title: typeof rawCtx.title === 'string' ? rawCtx.title.slice(0, 180) : undefined,
    ownerName: typeof rawCtx.ownerName === 'string' ? rawCtx.ownerName.slice(0, 100) : undefined,
    recipient: typeof rawCtx.recipient === 'string' ? rawCtx.recipient.slice(0, 120) : undefined,
    year: typeof rawCtx.year === 'number' && Number.isInteger(rawCtx.year) ? rawCtx.year : undefined,
    people: Array.isArray(rawCtx.people) ? rawCtx.people.filter((p): p is string => typeof p === 'string').slice(0, 20) : undefined,
    sceneTitles: Array.isArray(rawCtx.sceneTitles) ? rawCtx.sceneTitles.filter((s): s is string => typeof s === 'string').slice(0, 30) : undefined,
  };

  return {
    ok: true,
    value: {
      task: task as AiStoryTaskId,
      tone: tone as AiWritingTone,
      sourceText,
      context,
      consentGranted: true,
    },
  };
}

export class GeminiAiStoryProvider implements AiStoryProvider {
  public readonly name = 'gemini';
  public readonly model = 'gemini-helium';

  isConfigured(): boolean {
    return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
  }

  async generate(request: AiStoryRequest): Promise<AiStoryResponse> {
    if (!this.isConfigured()) {
      throw new Error('AI storytelling is not configured on this server yet (GEMINI_API_KEY is unset). You can continue writing manually without interruption.');
    }

    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const taskInfo = AI_STORY_TASKS.find(t => t.id === request.task);
    const systemInstruction = [
      'You are a thoughtful editorial storytelling assistant for "A Year of Us".',
      'STRICT ACCURACY RULES:',
      '1. NEVER invent memories, dates, places, names, statistics, milestones, or events not explicitly supplied by the user.',
      '2. Preserve the user’s authentic meaning and facts. If details are sparse, keep phrasing honest, warm, and general rather than fabricating specifics.',
      '3. Avoid clichés and generic corporate buzzwords. Write in natural, human, editorial prose.',
      '4. Provide exactly 3 distinct, concise, ready-to-edit options tailored to the requested task and tone.',
    ].join('\n');

    const promptParts = [
      `Task: ${taskInfo?.label || request.task} — ${taskInfo?.description || ''}`,
      `Requested Tone: ${request.tone}`,
      request.context?.title ? `Story Title: ${request.context.title}` : '',
      request.context?.ownerName ? `Author: ${request.context.ownerName}` : '',
      request.context?.recipient ? `Recipient: ${request.context.recipient}` : '',
      request.context?.year ? `Year: ${request.context.year}` : '',
      request.context?.people?.length ? `People Mentioned: ${request.context.people.join(', ')}` : '',
      request.context?.sceneTitles?.length ? `Current Scene Titles: ${request.context.sceneTitles.join(' | ')}` : '',
      `User Notes / Draft:\n"""\n${request.sourceText || '(User asked for gentle reflection prompts to start writing)'}\n"""`,
    ].filter(Boolean);

    const interaction = await ai.interactions.create({
      model: this.model,
      input: promptParts.join('\n\n'),
      system_instruction: systemInstruction,
      store: false,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            suggestions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string', description: 'Short 2-4 word style label for this variation' },
                  text: { type: 'string', description: 'The suggested text, grounded strictly in user-supplied facts' },
                  rationale: { type: 'string', description: 'Brief 1-sentence note on why this phrasing works' },
                },
                required: ['label', 'text', 'rationale'],
              },
            },
          },
          required: ['suggestions'],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new Error('The AI provider returned an empty response. Please try again.');
    }

    const parsed = JSON.parse(rawText) as { suggestions?: Array<{ label: string; text: string; rationale: string }> };
    const suggestions = Array.isArray(parsed.suggestions)
      ? parsed.suggestions
          .filter(item => item && typeof item.text === 'string' && item.text.trim().length > 0)
          .slice(0, 3)
          .map((item, idx) => ({
            label: String(item.label || `Option ${idx + 1}`).slice(0, 60),
            text: String(item.text).trim().slice(0, 4000),
            rationale: String(item.rationale || '').trim().slice(0, 240),
          }))
      : [];

    if (!suggestions.length) {
      throw new Error('No usable storytelling suggestions were returned. Please try again.');
    }

    return {
      provider: this.name,
      model: this.model,
      task: request.task,
      tone: request.tone,
      suggestions,
      disclaimer: 'AI-assisted suggestion based strictly on your input. Review and edit before saving or sharing.',
    };
  }
}

export const defaultAiStoryProvider: AiStoryProvider = new GeminiAiStoryProvider();
