import { GoogleGenAI } from '@google/genai';
import type { CountdownEvent, PreparedPersonalGoodwill } from '../src/types/countdown.ts';
import { sanitizeGoodwillText } from '../src/lib/countdowns/goodwillEngine.ts';

export interface GoodwillAiDraftResult {
  heading: string;
  greetingLine: string;
  bodyParagraphs: string[];
  model: string;
}

export class GoodwillAiService {
  public readonly model = 'gemini-helium';

  isConfigured(): boolean {
    return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
  }

  async generateDraft(params: {
    event: CountdownEvent;
    participantName?: string;
    participantTimeZone?: string;
    brandName?: string;
    tone?: string;
    contextNote?: string;
    occurrenceKey?: string;
  }): Promise<PreparedPersonalGoodwill> {
    if (!this.isConfigured()) {
      throw new Error(
        'AI goodwill drafting is not configured on this server (GEMINI_API_KEY is unset). Official approved messages and prepared templates remain ready for delivery.'
      );
    }

    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const { event, participantName, participantTimeZone, brandName, tone, contextNote, occurrenceKey } = params;
    const targetYear = occurrenceKey ? occurrenceKey.slice(0, 4) : '2027';
    const recipient = sanitizeGoodwillText(participantName || '{{participantName}}', 60);
    const brand = sanitizeGoodwillText(brandName || event.goodwillConfig?.branding?.brandName || 'A Year of Us', 80);

    const systemInstruction = [
      'You write warm, dignified, editorial celebration goodwill messages for "A Year of Us".',
      'Rules:',
      '1. Never invent specific personal facts, events, dates, or statistics not supplied in the prompt.',
      '2. Return clean plain text only — zero HTML, zero markdown headings, zero emojis.',
      '3. Keep bodyParagraphs to 2 or 3 heartfelt, concise paragraphs (each 1-3 sentences).',
      '4. Do not use generic corporate buzzwords or clichés.',
    ].join('\n');

    const input = [
      `Event: ${event.title}`,
      `Category: ${event.category}`,
      `Year / Occurrence: ${targetYear}`,
      `Recipient Name: ${recipient}`,
      `Recipient Timezone: ${sanitizeGoodwillText(participantTimeZone || event.timeZone || 'UTC', 64)}`,
      `Sender / Brand: ${brand}`,
      `Requested Tone: ${sanitizeGoodwillText(tone || 'warm, hopeful, editorial', 40)}`,
      contextNote ? `Additional Context: ${sanitizeGoodwillText(contextNote, 600)}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await ai.interactions.create({
      model: this.model,
      input,
      system_instruction: systemInstruction,
      store: false,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            heading: { type: 'string' },
            greetingLine: { type: 'string' },
            bodyParagraphs: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['heading', 'greetingLine', 'bodyParagraphs'],
        },
      },
    });

    const rawText = interaction.output_text?.trim();

    if (!rawText) {
      throw new Error('The AI service returned an empty goodwill draft.');
    }

    let parsed: { heading?: unknown; greetingLine?: unknown; bodyParagraphs?: unknown };
    try {
      parsed = JSON.parse(rawText) as { heading?: unknown; greetingLine?: unknown; bodyParagraphs?: unknown };
    } catch {
      throw new Error('The AI service returned an invalid goodwill format.');
    }

    const heading = sanitizeGoodwillText(parsed.heading, 120) || `Welcome to ${targetYear}`;
    const greetingLine = sanitizeGoodwillText(parsed.greetingLine, 140) || `Happy ${event.title}, ${recipient}!`;
    const bodyParagraphs = Array.isArray(parsed.bodyParagraphs)
      ? parsed.bodyParagraphs
          .map(p => sanitizeGoodwillText(p, 800))
          .filter(Boolean)
          .slice(0, 4)
      : [];

    if (bodyParagraphs.length === 0) {
      throw new Error('The AI draft did not contain usable message paragraphs.');
    }

    return {
      heading,
      greetingLine,
      bodyParagraphs,
      source: 'ai-prepared',
      model: this.model,
      generatedAt: new Date().toISOString(),
      occurrenceKey: occurrenceKey || `${targetYear}-01-01`,
      versionNumber: event.goodwillConfig?.versionNumber || 1,
    };
  }
}
