import { useMemo, useState } from 'react';
import {
  Archive, ArchiveRestore, ArrowRight, Copy, Film, FolderKanban, Palette, Plus, Send, Sliders, Sparkles, Trash2,
} from 'lucide-react';
import type { AppreciationCampaign, CreativeDesign, WrappedEditorMode, WrappedProject } from '../data/seed';
import { getWrappedTemplate } from '../data/wrappedTemplates';

type FilterTab = 'all' | 'drafts' | 'published' | 'archived';

type Props = {
  wrappedProjects: WrappedProject[];
  designs: CreativeDesign[];
  appreciationCampaigns: AppreciationCampaign[];
  onOpenWrappedProject: (projectId: string, mode?: WrappedEditorMode) => void;
  onCreateNewWrapped: () => void;
  onUpdateWrappedProjects: (next: WrappedProject[]) => void;
  onOpenDesign: (designId: string) => void;
  onOpenCampaign: (campaignId: string) => void;
  onOpenCreateHub: () => void;
  notify: (message: string) => void;
};

export default function MyProjectsHub({
  wrappedProjects,
  designs,
  appreciationCampaigns,
  onOpenWrappedProject,
  onCreateNewWrapped,
  onUpdateWrappedProjects,
  onOpenDesign,
  onOpenCampaign,
  onOpenCreateHub,
  notify,
}: Props) {
  const [tab, setTab] = useState<FilterTab>('all');
  const [query, setQuery] = useState('');

  const filteredWrapped = useMemo(() => {
    const q = query.trim().toLowerCase();
    return wrappedProjects
      .filter(p => {
        if (tab === 'archived') return Boolean(p.archived);
        if (p.archived) return false;
        if (tab === 'drafts') return p.status !== 'published';
        if (tab === 'published') return p.status === 'published';
        return true;
      })
      .filter(p => !q || p.title.toLowerCase().includes(q) || p.recipient.toLowerCase().includes(q) || p.templateId.toLowerCase().includes(q))
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  }, [wrappedProjects, tab, query]);

  const counts = useMemo(() => {
    const active = wrappedProjects.filter(p => !p.archived);
    return {
      all: active.length,
      drafts: active.filter(p => p.status !== 'published').length,
      published: active.filter(p => p.status === 'published').length,
      archived: wrappedProjects.filter(p => Boolean(p.archived)).length,
    };
  }, [wrappedProjects]);

  const handleDuplicate = (project: WrappedProject) => {
    const now = new Date().toISOString();
    const copy: WrappedProject = {
      ...project,
      id: `wrapped-${crypto.randomUUID().slice(0, 10)}`,
      title: `${project.title} (Copy)`.slice(0, 140),
      status: 'draft',
      archived: false,
      createdAt: now,
      updatedAt: now,
    };
    onUpdateWrappedProjects([copy, ...wrappedProjects]);
    notify(`Duplicated "${project.title}".`);
  };

  const handleToggleArchive = (project: WrappedProject) => {
    const nextArchived = !project.archived;
    onUpdateWrappedProjects(
      wrappedProjects.map(p => (p.id === project.id ? { ...p, archived: nextArchived, updatedAt: new Date().toISOString() } : p))
    );
    notify(nextArchived ? `Archived "${project.title}".` : `Restored "${project.title}" from archive.`);
  };

  const handleDelete = (project: WrappedProject) => {
    onUpdateWrappedProjects(wrappedProjects.filter(p => p.id !== project.id));
    notify(`Deleted "${project.title}".`);
  };

  return (
    <section className="projects-hub-root">
      <div className="projects-hub-hero">
        <div>
          <span className="eyebrow-small">MY PROJECTS</span>
          <h1>Every story, design, and campaign in one place.</h1>
          <p>
            Resume a Wrapped draft in Guided Edit or Pro Timeline, revisit Creative Studio designs, or continue an appreciation campaign without losing your work.
          </p>
        </div>
        <div className="projects-hub-hero-actions">
          <button type="button" className="btn btn-dark" onClick={onCreateNewWrapped}>
            <Sparkles size={15} /> New Wrapped story
          </button>
          <button type="button" className="btn btn-outline" onClick={onOpenCreateHub}>
            <Plus size={15} /> Create studio hub
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="projects-hub-controls">
        <div className="projects-tab-bar" role="tablist" aria-label="Filter projects by status">
          {(
            [
              { id: 'all', label: `Active (${counts.all})` },
              { id: 'drafts', label: `Drafts (${counts.drafts})` },
              { id: 'published', label: `Published (${counts.published})` },
              { id: 'archived', label: `Archived (${counts.archived})` },
            ] as const
          ).map(item => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={tab === item.id ? 'active' : ''}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <input
          type="search"
          className="projects-search-input"
          placeholder="Search projects by title or recipient…"
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
      </div>

      {/* Wrapped Studio Projects */}
      <div className="projects-section">
        <div className="projects-section-head">
          <h2><Film size={17} /> Wrapped &amp; Video Stories</h2>
          <span>{filteredWrapped.length} project{filteredWrapped.length === 1 ? '' : 's'}</span>
        </div>

        {filteredWrapped.length === 0 ? (
          <div className="projects-empty-card">
            <FolderKanban size={26} />
            <h3>{tab === 'archived' ? 'No archived projects' : 'No matching Wrapped projects yet'}</h3>
            <p>
              {tab === 'archived'
                ? 'Projects you archive will wait quietly here until you restore them.'
                : 'Start from one of 36 storytelling templates with mixed photos, videos, keyframes, and multitrack audio.'}
            </p>
            {tab !== 'archived' && (
              <button type="button" className="btn btn-dark" onClick={onCreateNewWrapped}>
                <Sparkles size={15} /> Start a Wrapped story
              </button>
            )}
          </div>
        ) : (
          <div className="projects-card-grid">
            {filteredWrapped.map(project => {
              const tpl = getWrappedTemplate(project.templateId);
              const sceneCount = project.scenes?.length || 0;
              const mediaCount = project.mediaIds?.length || 0;
              const updated = project.updatedAt ? new Date(project.updatedAt).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
              return (
                <article key={project.id} className="project-card">
                  <div className="project-card-top">
                    <span className="project-card-kind">{tpl?.name || project.experienceType}</span>
                    <span className={`project-card-status status-${project.archived ? 'archived' : project.status}`}>
                      {project.archived ? 'Archived' : project.status === 'published' ? 'Published' : 'Draft'}
                    </span>
                  </div>
                  <h3>{project.title || 'Untitled Wrapped'}</h3>
                  <p className="project-card-meta">
                    {project.recipient ? `For ${project.recipient} · ` : ''}
                    {sceneCount > 0 ? `${sceneCount} scenes` : 'Template scenes'} · {mediaCount} media · {project.outputFormat}
                    {updated ? ` · Updated ${updated}` : ''}
                  </p>
                  <div className="project-card-actions">
                    <button type="button" className="btn btn-dark btn-xs" onClick={() => onOpenWrappedProject(project.id, project.editorMode || 'guided')}>
                      Resume <ArrowRight size={13} />
                    </button>
                    <button type="button" className="btn btn-outline btn-xs" onClick={() => onOpenWrappedProject(project.id, 'pro-timeline')}>
                      <Sliders size={13} /> Pro Timeline
                    </button>
                    <button type="button" className="icon-button" onClick={() => handleDuplicate(project)} title="Duplicate project" aria-label={`Duplicate ${project.title}`}>
                      <Copy size={14} />
                    </button>
                    <button type="button" className="icon-button" onClick={() => handleToggleArchive(project)} title={project.archived ? 'Restore project' : 'Archive project'} aria-label={project.archived ? `Restore ${project.title}` : `Archive ${project.title}`}>
                      {project.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
                    </button>
                    <button type="button" className="icon-button" onClick={() => handleDelete(project)} title="Delete project" aria-label={`Delete ${project.title}`}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Creative Studio Designs & Appreciation Campaigns */}
      {(designs.length > 0 || appreciationCampaigns.length > 0) && (
        <div className="projects-secondary-grid">
          {designs.length > 0 && (
            <div className="projects-section">
              <div className="projects-section-head">
                <h2><Palette size={17} /> Creative Studio Designs</h2>
                <span>{designs.length}</span>
              </div>
              <div className="projects-mini-list">
                {designs.slice(0, 6).map(design => (
                  <button type="button" key={design.id} className="projects-mini-row" onClick={() => onOpenDesign(design.id)}>
                    <div>
                      <strong>{design.title}</strong>
                      <small>{design.layout} · {design.theme}</small>
                    </div>
                    <ArrowRight size={14} />
                  </button>
                ))}
              </div>
            </div>
          )}

          {appreciationCampaigns.length > 0 && (
            <div className="projects-section">
              <div className="projects-section-head">
                <h2><Send size={17} /> Appreciation Campaigns</h2>
                <span>{appreciationCampaigns.length}</span>
              </div>
              <div className="projects-mini-list">
                {appreciationCampaigns.slice(0, 6).map(campaign => (
                  <button type="button" key={campaign.id} className="projects-mini-row" onClick={() => onOpenCampaign(campaign.id)}>
                    <div>
                      <strong>{campaign.name}</strong>
                      <small>{campaign.occasion} · {campaign.recipients.length} recipient{campaign.recipients.length === 1 ? '' : 's'}</small>
                    </div>
                    <ArrowRight size={14} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
