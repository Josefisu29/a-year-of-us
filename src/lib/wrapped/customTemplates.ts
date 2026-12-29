import type {
  CustomTemplateSceneStep,
  CustomWrappedTemplate,
  SceneDesignOverride,
  WrappedDesignSettings,
  WrappedProject,
  WrappedScene,
} from '../../data/seed';
import {
  WRAPPED_TEMPLATES,
  getWrappedTemplate,
  makeDefaultDesign,
  type WrappedTemplate,
} from '../../data/wrappedTemplates';

const HEX_RE = /^#[\da-f]{6}$/i;

export function sanitizeHex(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX_RE.test(value.trim()) ? value.trim() : fallback;
}

export function resolveEffectiveDesign(
  project: WrappedProject,
  customTemplates: CustomWrappedTemplate[] = []
): WrappedDesignSettings {
  const tpl = getWrappedTemplate(project.templateId, customTemplates);
  const base = tpl.design || makeDefaultDesign({
    backgroundColor: tpl.background,
    foregroundColor: tpl.foreground,
    accentColor: tpl.accent,
  });
  if (!project.design) return base;
  return {
    ...base,
    ...project.design,
    backgroundColor: sanitizeHex(project.design.backgroundColor, base.backgroundColor),
    foregroundColor: sanitizeHex(project.design.foregroundColor, base.foregroundColor),
    accentColor: sanitizeHex(project.design.accentColor, base.accentColor),
  };
}

export function resolveEffectiveSceneDesign(
  project: WrappedProject,
  scene: WrappedScene | undefined,
  customTemplates: CustomWrappedTemplate[] = []
): WrappedDesignSettings & { override?: SceneDesignOverride } {
  const global = resolveEffectiveDesign(project, customTemplates);
  const ov = scene?.design;
  if (!ov) return global;
  return {
    ...global,
    backgroundColor: ov.backgroundColor ? sanitizeHex(ov.backgroundColor, global.backgroundColor) : global.backgroundColor,
    backgroundGradient: ov.backgroundGradient !== undefined ? ov.backgroundGradient : global.backgroundGradient,
    foregroundColor: ov.foregroundColor ? sanitizeHex(ov.foregroundColor, global.foregroundColor) : global.foregroundColor,
    accentColor: ov.accentColor ? sanitizeHex(ov.accentColor, global.accentColor) : global.accentColor,
    backgroundImageId: ov.backgroundImageId !== undefined ? ov.backgroundImageId : global.backgroundImageId,
    overlayOpacity: ov.overlayOpacity !== undefined ? ov.overlayOpacity : global.overlayOpacity,
    fontPairing: ov.fontPairing || global.fontPairing,
    headingScale: ov.headingScale ?? global.headingScale,
    bodyScale: ov.bodyScale ?? global.bodyScale,
    headingWeight: ov.headingWeight ?? global.headingWeight,
    textAlign: ov.textAlign || global.textAlign,
    letterSpacing: ov.letterSpacing ?? global.letterSpacing,
    lineHeight: ov.lineHeight ?? global.lineHeight,
    textPlacement: ov.textPlacement || global.textPlacement,
    frameStyle: ov.frameStyle || global.frameStyle,
    borderRadius: ov.borderRadius ?? global.borderRadius,
    shadowStyle: ov.shadowStyle || global.shadowStyle,
    vignette: ov.vignette ?? global.vignette,
    grain: ov.grain ?? global.grain,
    lightLeak: ov.lightLeak ?? global.lightLeak,
    blur: ov.blur ?? global.blur,
    colourGrade: ov.colourGrade || global.colourGrade,
    entranceAnim: ov.entranceAnim || scene?.entranceAnim || global.entranceAnim,
    exitAnim: ov.exitAnim || scene?.exitAnim || global.exitAnim,
    motionPreset: ov.motionPreset || global.motionPreset,
    motionIntensity: ov.motionIntensity ?? scene?.motionIntensity ?? global.motionIntensity,
    override: ov,
  };
}

export function createCustomTemplateFromProject(params: {
  project: WrappedProject;
  scenes: WrappedScene[];
  name: string;
  description?: string;
  collection?: string;
  existingCustomTemplates?: CustomWrappedTemplate[];
}): CustomWrappedTemplate {
  const now = new Date().toISOString();
  const baseTpl = getWrappedTemplate(params.project.templateId, params.existingCustomTemplates || []);
  const design = resolveEffectiveDesign(params.project, params.existingCustomTemplates || []);
  const cleanName = params.name.trim().slice(0, 90) || `${baseTpl.name} (Custom)`;

  const sceneRecipe: CustomTemplateSceneStep[] = (params.scenes.length > 0 ? params.scenes : []).slice(0, 24).map(scene => ({
    archetype: scene.archetype || (scene.kind === 'opening' ? 'opening' : scene.kind === 'closing' ? 'closing' : scene.kind === 'stats' ? 'stats' : scene.kind === 'people' ? 'people' : scene.kind === 'gratitude' ? 'appreciation' : scene.kind === 'milestones' ? 'milestone' : scene.kind === 'reflection' ? 'reflection' : scene.kind === 'wishes' ? 'future-intentions' : 'photo-hero'),
    kind: scene.kind,
    label: scene.label.slice(0, 60),
    titleHint: scene.title.slice(0, 100),
    bodyHint: scene.body.slice(0, 180),
    composition: scene.composition || 'full-photo',
    durationSec: Math.max(1, Math.min(30, Number(scene.durationSec) || 4.5)),
    transition: scene.transition || design.defaultTransition || 'fade',
    mediaPreference: scene.composition === 'full-video' ? 'video' : scene.composition === 'photo-collage' ? 'photo' : 'any',
  }));

  return {
    id: `custom-tpl-${crypto.randomUUID().slice(0, 10)}`,
    name: cleanName,
    collection: params.collection || baseTpl.collection || 'Wrapped & Personal',
    description: (params.description || `Custom template based on ${baseTpl.name}.`).trim().slice(0, 260),
    baseTemplateId: baseTpl.isCustom ? params.project.customTemplateId : baseTpl.id,
    accent: design.accentColor,
    background: design.backgroundColor,
    foreground: design.foregroundColor,
    format: params.project.outputFormat,
    mediaFocus: baseTpl.mediaFocus,
    badge: 'My Template',
    design,
    sceneRecipe: sceneRecipe.length > 0 ? sceneRecipe : baseTpl.sceneRecipe,
    soundtrackMood: params.project.soundtrack?.mood || design.soundtrackMood,
    createdAt: now,
    updatedAt: now,
    isCustom: true,
  };
}

export function duplicateTemplateAsCustom(
  template: WrappedTemplate,
  customName?: string
): CustomWrappedTemplate {
  const now = new Date().toISOString();
  return {
    id: `custom-tpl-${crypto.randomUUID().slice(0, 10)}`,
    name: (customName || `${template.name} Copy`).trim().slice(0, 90),
    collection: template.collection,
    description: template.description,
    baseTemplateId: template.isCustom ? undefined : template.id,
    accent: template.accent,
    background: template.background,
    foreground: template.foreground,
    format: template.format,
    mediaFocus: template.mediaFocus,
    badge: 'My Template',
    design: { ...template.design },
    sceneRecipe: template.sceneRecipe.map(step => ({ ...step })),
    soundtrackMood: template.soundtrackMood,
    createdAt: now,
    updatedAt: now,
    isCustom: true,
  };
}

export function renameCustomTemplate(
  templates: CustomWrappedTemplate[],
  id: string,
  newName: string,
  newDescription?: string
): CustomWrappedTemplate[] {
  const cleanName = newName.trim().slice(0, 90);
  if (!cleanName) return templates;
  const now = new Date().toISOString();
  return templates.map(t =>
    t.id === id
      ? {
          ...t,
          name: cleanName,
          description: newDescription !== undefined ? newDescription.trim().slice(0, 260) : t.description,
          updatedAt: now,
        }
      : t
  );
}

export function deleteCustomTemplate(
  templates: CustomWrappedTemplate[],
  id: string
): CustomWrappedTemplate[] {
  return templates.filter(t => t.id !== id);
}

export function restoreOriginalBuiltInDesign(
  project: WrappedProject,
  customTemplates: CustomWrappedTemplate[] = []
): WrappedProject {
  const currentTpl = getWrappedTemplate(project.templateId, customTemplates);
  const builtInId = currentTpl.isCustom
    ? (customTemplates.find(t => t.id === project.templateId)?.baseTemplateId || 'my-year-in-chapters')
    : currentTpl.id;
  const original = WRAPPED_TEMPLATES.find(t => t.id === builtInId) || WRAPPED_TEMPLATES[1];
  return {
    ...project,
    templateId: original.id,
    customTemplateId: undefined,
    outputFormat: original.format,
    design: { ...original.design },
    scenes: project.scenes?.map(s => ({ ...s, design: undefined })),
    updatedAt: new Date().toISOString(),
  };
}

export function sanitizeCustomTemplates(raw: unknown): CustomWrappedTemplate[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomWrappedTemplate[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim().slice(0, 80) : '';
    const name = typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim().slice(0, 90) : '';
    if (!id || !name) continue;
    const rawDesign = (rec.design && typeof rec.design === 'object' && !Array.isArray(rec.design))
      ? (rec.design as Partial<WrappedDesignSettings>)
      : {};
    const bg = sanitizeHex(rec.background, '#132721');
    const fg = sanitizeHex(rec.foreground, '#f6f2e8');
    const acc = sanitizeHex(rec.accent, '#d8b774');
    const design = makeDefaultDesign({
      ...rawDesign,
      backgroundColor: sanitizeHex(rawDesign.backgroundColor, bg),
      foregroundColor: sanitizeHex(rawDesign.foregroundColor, fg),
      accentColor: sanitizeHex(rawDesign.accentColor, acc),
    });
    const recipe = Array.isArray(rec.sceneRecipe)
      ? rec.sceneRecipe.filter((step): step is CustomTemplateSceneStep =>
          Boolean(step) && typeof step === 'object' && typeof (step as CustomTemplateSceneStep).label === 'string'
        ).slice(0, 30)
      : WRAPPED_TEMPLATES[1].sceneRecipe;

    out.push({
      id,
      name,
      collection: typeof rec.collection === 'string' ? rec.collection.slice(0, 60) : 'Wrapped & Personal',
      description: typeof rec.description === 'string' ? rec.description.slice(0, 260) : 'Custom Wrapped template.',
      baseTemplateId: typeof rec.baseTemplateId === 'string' ? rec.baseTemplateId.slice(0, 80) : undefined,
      accent: design.accentColor,
      background: design.backgroundColor,
      foreground: design.foregroundColor,
      format: ['vertical', 'cinematic', 'square', 'print'].includes(String(rec.format))
        ? (rec.format as CustomWrappedTemplate['format'])
        : 'vertical',
      mediaFocus: ['mixed', 'photo', 'video', 'text'].includes(String(rec.mediaFocus))
        ? (rec.mediaFocus as CustomWrappedTemplate['mediaFocus'])
        : 'mixed',
      badge: typeof rec.badge === 'string' ? rec.badge.slice(0, 30) : 'My Template',
      design,
      sceneRecipe: recipe.length > 0 ? recipe : WRAPPED_TEMPLATES[1].sceneRecipe,
      soundtrackMood: typeof rec.soundtrackMood === 'string' ? rec.soundtrackMood.slice(0, 50) : undefined,
      createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString(),
      updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : new Date().toISOString(),
      isCustom: true,
    });
  }
  return out;
}
