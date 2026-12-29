import { useMemo, useState } from 'react';
import {
  BookmarkPlus, Copy, Palette, RotateCcw, Sliders, Sparkles, Trash2, Type, Wand2,
} from 'lucide-react';
import type {
  AnimationPresetId,
  ColourGradeId,
  CustomWrappedTemplate,
  FrameStyleId,
  MotionPresetId,
  PhotoFilterId,
  SceneDesignOverride,
  TextPlacementId,
  TypographyPairingId,
  WrappedDesignSettings,
  WrappedProject,
  WrappedScene,
} from '../data/seed';
import {
  ANIMATION_PRESETS,
  COLOUR_GRADE_PRESETS,
  COLOUR_PALETTE_PRESETS,
  FRAME_STYLE_PRESETS,
  MOTION_PRESETS,
  PHOTO_FILTER_PRESETS,
  SOUNDTRACK_MOOD_CATEGORIES,
  TYPOGRAPHY_PAIRINGS,
  WRAPPED_COLLECTIONS,
  getWrappedTemplate,
} from '../data/wrappedTemplates';
import {
  createCustomTemplateFromProject,
  deleteCustomTemplate,
  duplicateTemplateAsCustom,
  renameCustomTemplate,
  resolveEffectiveDesign,
  resolveEffectiveSceneDesign,
  restoreOriginalBuiltInDesign,
} from '../lib/wrapped/customTemplates';

type Props = {
  project: WrappedProject;
  scenes: WrappedScene[];
  customTemplates: CustomWrappedTemplate[];
  onProjectPatch: (patch: Partial<WrappedProject>) => void;
  onCustomTemplatesChange: (next: CustomWrappedTemplate[]) => void;
  onOpenTemplates: () => void;
  notify: (msg: string) => void;
};

type DesignMode = 'quick' | 'advanced' | 'templates';

export default function DesignStudioPanel({
  project,
  scenes,
  customTemplates,
  onProjectPatch,
  onCustomTemplatesChange,
  onOpenTemplates,
  notify,
}: Props) {
  const [mode, setMode] = useState<DesignMode>('quick');
  const [scope, setScope] = useState<'global' | string>('global');
  const [saveName, setSaveName] = useState('');
  const [saveCollection, setSaveCollection] = useState<string>(WRAPPED_COLLECTIONS[0]);
  const [editingTplId, setEditingTplId] = useState('');
  const [editingTplName, setEditingTplName] = useState('');

  const activeTemplate = useMemo(
    () => getWrappedTemplate(project.templateId, customTemplates),
    [project.templateId, customTemplates]
  );
  const globalDesign = useMemo(
    () => resolveEffectiveDesign(project, customTemplates),
    [project, customTemplates]
  );
  const selectedScene = scope === 'global' ? undefined : scenes.find(s => s.id === scope);
  const effectiveDesign = useMemo(
    () => (selectedScene ? resolveEffectiveSceneDesign(project, selectedScene, customTemplates) : globalDesign),
    [project, selectedScene, globalDesign, customTemplates]
  );

  const patchGlobalDesign = (patch: Partial<WrappedDesignSettings>) => {
    onProjectPatch({
      design: {
        ...globalDesign,
        ...patch,
      },
    });
  };

  const patchScopedDesign = (patch: Partial<WrappedDesignSettings & SceneDesignOverride>) => {
    if (scope === 'global' || !selectedScene) {
      patchGlobalDesign(patch);
      return;
    }
    const nextScenes = scenes.map(s =>
      s.id === selectedScene.id
        ? { ...s, design: { ...(s.design || {}), ...patch } }
        : s
    );
    onProjectPatch({ scenes: nextScenes });
  };

  const clearSceneOverride = () => {
    if (!selectedScene) return;
    const nextScenes = scenes.map(s => (s.id === selectedScene.id ? { ...s, design: undefined } : s));
    onProjectPatch({ scenes: nextScenes });
    notify(`Cleared custom overrides on "${selectedScene.title}".`);
  };

  const handleSaveCustomTemplate = () => {
    const tpl = createCustomTemplateFromProject({
      project,
      scenes,
      name: saveName.trim() || `${project.title || activeTemplate.name} Style`,
      collection: saveCollection,
      existingCustomTemplates: customTemplates,
    });
    onCustomTemplatesChange([tpl, ...customTemplates]);
    onProjectPatch({ customTemplateId: tpl.id });
    setSaveName('');
    notify(`Saved "${tpl.name}" to My Templates.`);
  };

  const handleDuplicateBuiltIn = () => {
    const copy = duplicateTemplateAsCustom(activeTemplate);
    onCustomTemplatesChange([copy, ...customTemplates]);
    notify(`Duplicated "${activeTemplate.name}" as "${copy.name}".`);
  };

  const handleRestoreOriginal = () => {
    const restored = restoreOriginalBuiltInDesign(project, customTemplates);
    onProjectPatch({
      templateId: restored.templateId,
      customTemplateId: undefined,
      outputFormat: restored.outputFormat,
      design: restored.design,
      scenes: restored.scenes,
    });
    notify(`Restored original built-in styling for "${getWrappedTemplate(restored.templateId).name}".`);
  };

  const handleRenameCustom = (id: string) => {
    if (!editingTplName.trim()) return;
    onCustomTemplatesChange(renameCustomTemplate(customTemplates, id, editingTplName));
    setEditingTplId('');
    setEditingTplName('');
    notify('Custom template renamed.');
  };

  const handleDeleteCustom = (id: string, name: string) => {
    onCustomTemplatesChange(deleteCustomTemplate(customTemplates, id));
    if (project.templateId === id || project.customTemplateId === id) {
      onProjectPatch({ templateId: 'my-year-in-chapters', customTemplateId: undefined });
    }
    notify(`Deleted custom template "${name}".`);
  };

  return (
    <div className="wrapped-form-card design-studio-card">
      <div className="wrapped-form-heading">
        <span>06</span>
        <div>
          <h2>Design &amp; Creative Customisation</h2>
          <p>Start fast with Quick Customise, fine-tune every detail globally or per scene in Advanced Design, or save reusable My Templates.</p>
        </div>
      </div>

      <div className="design-mode-tabs" role="tablist" aria-label="Design editing mode">
        <button type="button" role="tab" aria-selected={mode === 'quick'} className={mode === 'quick' ? 'active' : ''} onClick={() => setMode('quick')}>
          <Sparkles size={14} /> Quick Customise
        </button>
        <button type="button" role="tab" aria-selected={mode === 'advanced'} className={mode === 'advanced' ? 'active' : ''} onClick={() => setMode('advanced')}>
          <Sliders size={14} /> Advanced Design
        </button>
        <button type="button" role="tab" aria-selected={mode === 'templates'} className={mode === 'templates' ? 'active' : ''} onClick={() => setMode('templates')}>
          <BookmarkPlus size={14} /> My Templates ({customTemplates.length})
        </button>
      </div>

      {/* Live Style Preview Swatch */}
      <div
        className="design-live-preview"
        style={{
          background: effectiveDesign.backgroundGradient || effectiveDesign.backgroundColor,
          color: effectiveDesign.foregroundColor,
          borderColor: effectiveDesign.accentColor,
          textAlign: effectiveDesign.textAlign,
        }}
      >
        <span style={{ color: effectiveDesign.accentColor, letterSpacing: `${Math.max(0.08, effectiveDesign.letterSpacing + 0.1)}em` }}>
          {scope === 'global' ? 'GLOBAL STYLE PREVIEW' : `SCENE OVERRIDE · ${selectedScene?.label || 'SCENE'}`}
        </span>
        <strong
          style={{
            fontFamily: TYPOGRAPHY_PAIRINGS.find(t => t.id === effectiveDesign.fontPairing)?.headingFont,
            fontWeight: effectiveDesign.headingWeight,
            fontSize: `${1.35 * effectiveDesign.headingScale}rem`,
            letterSpacing: `${effectiveDesign.letterSpacing}em`,
            lineHeight: effectiveDesign.lineHeight,
          }}
        >
          {selectedScene?.title || project.title || `${project.year}, in stories`}
        </strong>
        <small style={{ fontSize: `${0.82 * effectiveDesign.bodyScale}rem`, opacity: 0.85 }}>
          Frame: {FRAME_STYLE_PRESETS.find(f => f.id === effectiveDesign.frameStyle)?.label} · Filter: {PHOTO_FILTER_PRESETS.find(f => f.id === effectiveDesign.photoFilter)?.label} · Motion: {MOTION_PRESETS.find(m => m.id === effectiveDesign.motionPreset)?.label}
        </small>
      </div>

      {/* ─── MODE 1: QUICK CUSTOMISE ─── */}
      {mode === 'quick' && (
        <div className="design-mode-body">
          <div className="wrapped-choice-block">
            <h3><Palette size={15} /> Colour Palette</h3>
            <div className="palette-preset-grid">
              {COLOUR_PALETTE_PRESETS.map(pal => (
                <button
                  key={pal.id}
                  type="button"
                  className={`palette-swatch-btn ${globalDesign.backgroundColor.toLowerCase() === pal.background.toLowerCase() ? 'selected' : ''}`}
                  onClick={() => patchGlobalDesign({
                    backgroundColor: pal.background,
                    backgroundGradient: pal.backgroundGradient,
                    foregroundColor: pal.foreground,
                    accentColor: pal.accent,
                  })}
                >
                  <span className="palette-dots" style={{ background: pal.backgroundGradient || pal.background }}>
                    <i style={{ background: pal.accent }} />
                  </span>
                  <strong>{pal.label}</strong>
                </button>
              ))}
            </div>
          </div>

          <div className="wrapped-choice-block">
            <h3><Type size={15} /> Typography Pairing</h3>
            <div className="typo-preset-grid">
              {TYPOGRAPHY_PAIRINGS.map(pair => (
                <button
                  key={pair.id}
                  type="button"
                  className={`typo-swatch-btn ${globalDesign.fontPairing === pair.id ? 'selected' : ''}`}
                  onClick={() => patchGlobalDesign({ fontPairing: pair.id })}
                >
                  <strong style={{ fontFamily: pair.headingFont }}>{pair.label}</strong>
                  <small>{pair.sample}</small>
                </button>
              ))}
            </div>
          </div>

          <div className="wrapped-choice-block">
            <h3>Output Aspect Ratio</h3>
            <div className="wrapped-format-options">
              {(['vertical', 'cinematic', 'square', 'print'] as const).map(fmt => (
                <button
                  key={fmt}
                  type="button"
                  className={project.outputFormat === fmt ? 'selected' : ''}
                  onClick={() => onProjectPatch({ outputFormat: fmt })}
                >
                  <span className={`format-shape ${fmt === 'cinematic' ? 'cinema' : fmt}-shape`} />
                  {fmt === 'vertical' ? 'Vertical' : fmt === 'cinematic' ? 'Cinematic' : fmt === 'square' ? 'Square' : 'Print'}
                  <small>{fmt === 'vertical' ? '9:16' : fmt === 'cinematic' ? '16:9' : fmt === 'square' ? '1:1' : 'A4'}</small>
                </button>
              ))}
            </div>
          </div>

          <div className="design-control-grid">
            <label>
              Image treatment
              <select value={globalDesign.photoFilter} onChange={e => patchGlobalDesign({ photoFilter: e.target.value as PhotoFilterId })}>
                {PHOTO_FILTER_PRESETS.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
              </select>
            </label>
            <label>
              Frame style
              <select value={globalDesign.frameStyle} onChange={e => patchGlobalDesign({ frameStyle: e.target.value as FrameStyleId })}>
                {FRAME_STYLE_PRESETS.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
              </select>
            </label>
            <label>
              Motion style
              <select value={globalDesign.motionPreset} onChange={e => patchGlobalDesign({ motionPreset: e.target.value as MotionPresetId })}>
                {MOTION_PRESETS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </label>
            <label>
              Soundtrack mood
              <select value={globalDesign.soundtrackMood || 'warm-family'} onChange={e => patchGlobalDesign({ soundtrackMood: e.target.value })}>
                {SOUNDTRACK_MOOD_CATEGORIES.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </label>
          </div>
        </div>
      )}

      {/* ─── MODE 2: ADVANCED DESIGN (Global or Per-Scene) ─── */}
      {mode === 'advanced' && (
        <div className="design-mode-body">
          <div className="design-scope-bar">
            <label>
              Apply edits to
              <select value={scope} onChange={e => setScope(e.target.value)}>
                <option value="global">Whole Wrapped (Global defaults)</option>
                {scenes.map((sc, i) => (
                  <option key={sc.id} value={sc.id}>
                    Scene {i + 1}: {sc.title}{sc.design ? ' • (customized)' : ''}
                  </option>
                ))}
              </select>
            </label>
            {scope !== 'global' && selectedScene?.design && (
              <button type="button" className="wrapped-outline compact" onClick={clearSceneOverride}>
                <RotateCcw size={13} /> Clear scene override
              </button>
            )}
          </div>

          <div className="design-section-group">
            <h3><Palette size={14} /> Colours, Gradient &amp; Overlay</h3>
            <div className="design-control-grid">
              <label>
                Background HEX
                <div className="hex-input-row">
                  <input type="color" value={effectiveDesign.backgroundColor} onChange={e => patchScopedDesign({ backgroundColor: e.target.value, backgroundGradient: '' })} />
                  <input type="text" maxLength={7} value={effectiveDesign.backgroundColor} onChange={e => { if (/^#[\da-f]{6}$/i.test(e.target.value)) patchScopedDesign({ backgroundColor: e.target.value, backgroundGradient: '' }); }} />
                </div>
              </label>
              <label>
                Text HEX
                <div className="hex-input-row">
                  <input type="color" value={effectiveDesign.foregroundColor} onChange={e => patchScopedDesign({ foregroundColor: e.target.value })} />
                  <input type="text" maxLength={7} value={effectiveDesign.foregroundColor} onChange={e => { if (/^#[\da-f]{6}$/i.test(e.target.value)) patchScopedDesign({ foregroundColor: e.target.value }); }} />
                </div>
              </label>
              <label>
                Accent HEX
                <div className="hex-input-row">
                  <input type="color" value={effectiveDesign.accentColor} onChange={e => patchScopedDesign({ accentColor: e.target.value })} />
                  <input type="text" maxLength={7} value={effectiveDesign.accentColor} onChange={e => { if (/^#[\da-f]{6}$/i.test(e.target.value)) patchScopedDesign({ accentColor: e.target.value }); }} />
                </div>
              </label>
              <label>
                Overlay strength ({Math.round(effectiveDesign.overlayOpacity * 100)}%)
                <input type="range" min={0} max={0.85} step={0.02} value={effectiveDesign.overlayOpacity} onChange={e => patchScopedDesign({ overlayOpacity: Number(e.target.value) })} />
              </label>
            </div>
          </div>

          <div className="design-section-group">
            <h3><Type size={14} /> Typography &amp; Text Placement</h3>
            <div className="design-control-grid">
              <label>
                Font pairing
                <select value={effectiveDesign.fontPairing} onChange={e => patchScopedDesign({ fontPairing: e.target.value as TypographyPairingId })}>
                  {TYPOGRAPHY_PAIRINGS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </label>
              <label>
                Heading weight
                <select value={effectiveDesign.headingWeight} onChange={e => patchScopedDesign({ headingWeight: Number(e.target.value) as 400 | 500 | 600 | 700 })}>
                  <option value={400}>Regular (400)</option>
                  <option value={500}>Medium (500)</option>
                  <option value={600}>Semibold (600)</option>
                  <option value={700}>Bold (700)</option>
                </select>
              </label>
              <label>
                Alignment
                <select value={effectiveDesign.textAlign} onChange={e => patchScopedDesign({ textAlign: e.target.value as 'left' | 'center' | 'right' })}>
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                </select>
              </label>
              <label>
                Text placement
                <select value={effectiveDesign.textPlacement} onChange={e => patchScopedDesign({ textPlacement: e.target.value as TextPlacementId })}>
                  <option value="top">Top</option>
                  <option value="center">Center</option>
                  <option value="bottom">Bottom</option>
                  <option value="overlay-bottom">Overlay Bottom</option>
                  <option value="split">Split Beside Media</option>
                </select>
              </label>
              <label>
                Heading size ({Math.round(effectiveDesign.headingScale * 100)}%)
                <input type="range" min={0.75} max={1.35} step={0.05} value={effectiveDesign.headingScale} onChange={e => patchScopedDesign({ headingScale: Number(e.target.value) })} />
              </label>
              <label>
                Body size ({Math.round(effectiveDesign.bodyScale * 100)}%)
                <input type="range" min={0.85} max={1.25} step={0.05} value={effectiveDesign.bodyScale} onChange={e => patchScopedDesign({ bodyScale: Number(e.target.value) })} />
              </label>
              <label>
                Letter spacing ({effectiveDesign.letterSpacing.toFixed(2)}em)
                <input type="range" min={-0.03} max={0.12} step={0.01} value={effectiveDesign.letterSpacing} onChange={e => patchScopedDesign({ letterSpacing: Number(e.target.value) })} />
              </label>
              <label>
                Line height ({effectiveDesign.lineHeight.toFixed(2)})
                <input type="range" min={1.15} max={1.85} step={0.05} value={effectiveDesign.lineHeight} onChange={e => patchScopedDesign({ lineHeight: Number(e.target.value) })} />
              </label>
            </div>
          </div>

          <div className="design-section-group">
            <h3><Wand2 size={14} /> Framing, Motion &amp; Visual Polish</h3>
            <div className="design-control-grid">
              <label>
                Frame style
                <select value={effectiveDesign.frameStyle} onChange={e => patchScopedDesign({ frameStyle: e.target.value as FrameStyleId })}>
                  {FRAME_STYLE_PRESETS.map(f => <option key={f.id} value={f.id}>{f.label} — {f.description}</option>)}
                </select>
              </label>
              <label>
                Corner radius ({effectiveDesign.borderRadius}px)
                <input type="range" min={0} max={28} step={2} value={effectiveDesign.borderRadius} onChange={e => patchScopedDesign({ borderRadius: Number(e.target.value) })} />
              </label>
              <label>
                Entrance animation
                <select value={effectiveDesign.entranceAnim} onChange={e => patchScopedDesign({ entranceAnim: e.target.value as AnimationPresetId })}>
                  {ANIMATION_PRESETS.map(a => <option key={a.id} value={a.id}>{a.label}</option>)}
                </select>
              </label>
              <label>
                Camera motion
                <select value={effectiveDesign.motionPreset} onChange={e => patchScopedDesign({ motionPreset: e.target.value as MotionPresetId })}>
                  {MOTION_PRESETS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
              </label>
              <label>
                Colour grading
                <select value={effectiveDesign.colourGrade} onChange={e => patchScopedDesign({ colourGrade: e.target.value as ColourGradeId })}>
                  {COLOUR_GRADE_PRESETS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </label>
              <label>
                Motion intensity ({Math.round(effectiveDesign.motionIntensity * 100)}%)
                <input type="range" min={0} max={1} step={0.05} value={effectiveDesign.motionIntensity} onChange={e => patchScopedDesign({ motionIntensity: Number(e.target.value) })} />
              </label>
              <label>
                Vignette ({Math.round(effectiveDesign.vignette * 100)}%)
                <input type="range" min={0} max={0.85} step={0.05} value={effectiveDesign.vignette} onChange={e => patchScopedDesign({ vignette: Number(e.target.value) })} />
              </label>
              <label>
                Film grain ({Math.round(effectiveDesign.grain * 100)}%)
                <input type="range" min={0} max={0.75} step={0.05} value={effectiveDesign.grain} onChange={e => patchScopedDesign({ grain: Number(e.target.value) })} />
              </label>
              <label>
                Light leak ({Math.round(effectiveDesign.lightLeak * 100)}%)
                <input type="range" min={0} max={0.7} step={0.05} value={effectiveDesign.lightLeak} onChange={e => patchScopedDesign({ lightLeak: Number(e.target.value) })} />
              </label>
              <label>
                Soft blur ({effectiveDesign.blur}px)
                <input type="range" min={0} max={10} step={1} value={effectiveDesign.blur} onChange={e => patchScopedDesign({ blur: Number(e.target.value) })} />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODE 3: MY TEMPLATES ─── */}
      {mode === 'templates' && (
        <div className="design-mode-body">
          <div className="custom-tpl-save-box">
            <h3>Save current design &amp; scene flow as My Template</h3>
            <p>Your custom templates stay stored separately from built-in templates and are included in workspace backups.</p>
            <div className="custom-tpl-form-row">
              <input
                type="text"
                maxLength={80}
                value={saveName}
                onChange={e => setSaveName(e.target.value)}
                placeholder={`e.g. ${project.title || 'Golden Family Edition'}`}
              />
              <select value={saveCollection} onChange={e => setSaveCollection(e.target.value)}>
                {WRAPPED_COLLECTIONS.map(col => <option key={col} value={col}>{col}</option>)}
              </select>
              <button type="button" className="wrapped-primary compact" onClick={handleSaveCustomTemplate}>
                <BookmarkPlus size={14} /> Save as My Template
              </button>
            </div>
            <div className="button-row" style={{ marginTop: 10 }}>
              <button type="button" className="wrapped-outline compact" onClick={handleDuplicateBuiltIn}>
                <Copy size={13} /> Duplicate current template
              </button>
              <button type="button" className="wrapped-outline compact" onClick={handleRestoreOriginal}>
                <RotateCcw size={13} /> Restore original built-in
              </button>
              <button type="button" className="wrapped-outline compact" onClick={onOpenTemplates}>
                Browse all 36 built-in templates
              </button>
            </div>
          </div>

          {customTemplates.length > 0 ? (
            <div className="custom-tpl-list">
              {customTemplates.map(tpl => (
                <article key={tpl.id} className="custom-tpl-row">
                  <span className="custom-tpl-swatch" style={{ background: tpl.background, borderColor: tpl.accent }} />
                  <div className="custom-tpl-info">
                    {editingTplId === tpl.id ? (
                      <div className="hex-input-row">
                        <input
                          type="text"
                          value={editingTplName}
                          onChange={e => setEditingTplName(e.target.value)}
                          maxLength={80}
                        />
                        <button type="button" className="wrapped-primary compact" onClick={() => handleRenameCustom(tpl.id)}>Save</button>
                        <button type="button" className="wrapped-outline compact" onClick={() => setEditingTplId('')}>Cancel</button>
                      </div>
                    ) : (
                      <>
                        <strong>{tpl.name}</strong>
                        <small>{tpl.collection} · {tpl.sceneRecipe.length} scene steps · {tpl.format}</small>
                      </>
                    )}
                  </div>
                  <div className="custom-tpl-actions">
                    <button
                      type="button"
                      className="wrapped-outline compact"
                      onClick={() => {
                        onProjectPatch({ templateId: tpl.id, customTemplateId: tpl.id, design: { ...tpl.design }, outputFormat: tpl.format });
                        notify(`Applied custom template "${tpl.name}".`);
                      }}
                    >
                      Apply
                    </button>
                    <button type="button" className="wrapped-outline compact" onClick={() => { setEditingTplId(tpl.id); setEditingTplName(tpl.name); }}>
                      Rename
                    </button>
                    <button type="button" className="wrapped-outline compact danger" aria-label={`Delete ${tpl.name}`} onClick={() => handleDeleteCustom(tpl.id, tpl.name)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="wrapped-muted-empty">No custom templates saved yet. Save your current colours, fonts, and scene layout above.</p>
          )}
        </div>
      )}
    </div>
  );
}
