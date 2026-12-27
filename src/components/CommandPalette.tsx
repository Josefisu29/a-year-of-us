import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, ArrowRight, BookHeart, BriefcaseBusiness, CalendarDays, CalendarHeart,
  Compass, Gift, Heart, Mail, Music2, Palette, Search, Settings, Sparkles, Users, UsersRound, X
} from 'lucide-react';
import type { Workspace } from '../data/seed';
import { searchWorkspace, type SearchCategory, type SearchResult } from '../lib/workspaceAnalytics';

type QuickActionItem = {
  id: string;
  label: string;
  description: string;
  keywords: string;
  kind: 'page' | 'onboarding' | 'intro';
  target: string;
};

const QUICK_ACTIONS: QuickActionItem[] = [
  { id: 'qa-wrapped', label: '2026 Wrapped Studio', description: 'Build and export shareable story reels & MP4 videos', keywords: 'wrapped video mp4 studio export reel', kind: 'page', target: 'wrapped' },
  { id: 'qa-sound', label: 'Sound Studio', description: 'Discover music, import ACE-Step tracks, synthesize SFX', keywords: 'sound music audio sfx youtube ace-step soundtrack', kind: 'page', target: 'sound-studio' },
  { id: 'qa-yearbook', label: 'Year in Review', description: 'Preview chapters, print to PDF, or export HTML yearbook', keywords: 'year review yearbook pdf print book html', kind: 'page', target: 'yearbook' },
  { id: 'qa-calendar', label: 'Moments & Calendar', description: 'View birthdays, occasions, and import/export .ics', keywords: 'calendar moments birthday ics reminder schedule', kind: 'page', target: 'calendar' },
  { id: 'qa-usage', label: 'Public Usage Tracker', description: 'View anonymous live platform adoption metrics', keywords: 'usage tracker analytics stats public metrics', kind: 'page', target: 'usage' },
  { id: 'qa-settings', label: 'Settings & Backups', description: 'Manage backups, CSV export, integrity audit, cloud sync', keywords: 'settings backup export csv json cloud sync privacy', kind: 'page', target: 'space' },
  { id: 'qa-intro', label: 'Replay Intro Animation', description: 'Watch the Heirloom Opening launch sequence again', keywords: 'intro animation splash opening welcome replay', kind: 'intro', target: 'intro' },
  { id: 'qa-onboarding', label: 'Replay Setup Guide', description: 'Walk through the 6-step system onboarding tour', keywords: 'onboarding tour guide tutorial setup help', kind: 'onboarding', target: 'onboarding' },
];

const quickActionIcon = (id: string) => {
  switch (id) {
    case 'qa-wrapped':
    case 'qa-intro': return <Sparkles size={15} />;
    case 'qa-sound': return <Music2 size={15} />;
    case 'qa-yearbook': return <BookHeart size={15} />;
    case 'qa-calendar': return <CalendarDays size={15} />;
    case 'qa-usage': return <Activity size={15} />;
    case 'qa-settings': return <Settings size={15} />;
    default: return <Compass size={15} />;
  }
};

type Props = {
  open: boolean;
  workspace: Workspace;
  onClose: () => void;
  onSelect: (result: SearchResult) => void;
  onNavigatePage?: (page: string) => void;
  onOpenOnboarding?: () => void;
  onReplayIntro?: () => void;
};

const categoryIcon = (category: SearchCategory) => {
  switch (category) {
    case 'person': return <Users size={15} />;
    case 'memory': return <BookHeart size={15} />;
    case 'experience': return <Heart size={15} />;
    case 'celebration': return <CalendarHeart size={15} />;
    case 'letter':
    case 'journal': return <Mail size={15} />;
    case 'occasion': return <CalendarDays size={15} />;
    case 'design': return <Palette size={15} />;
    case 'circle': return <UsersRound size={15} />;
    case 'campaign': return <BriefcaseBusiness size={15} />;
    default: return <Gift size={15} />;
  }
};

export default function CommandPalette({ open, workspace, onClose, onSelect, onNavigatePage, onOpenOnboarding, onReplayIntro }: Props) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [categoryFilter, setCategoryFilter] = useState<'all' | SearchCategory>('all');
  const inputRef = useRef<HTMLInputElement>(null);

  const visibleActions = useMemo(() => {
    if (categoryFilter !== 'all' || (!onNavigatePage && !onOpenOnboarding && !onReplayIntro)) return [];
    const q = query.trim().toLowerCase();
    const available = QUICK_ACTIONS.filter(item => {
      if (item.kind === 'onboarding') return Boolean(onOpenOnboarding);
      if (item.kind === 'intro') return Boolean(onReplayIntro);
      return Boolean(onNavigatePage);
    });
    if (!q) return available;
    return available.filter(item =>
      `${item.label} ${item.description} ${item.keywords}`.toLowerCase().includes(q)
    );
  }, [categoryFilter, query, onNavigatePage, onOpenOnboarding, onReplayIntro]);

  const results = useMemo(() => {
    const all = searchWorkspace(workspace, query, 40);
    return categoryFilter === 'all' ? all : all.filter(r => r.category === categoryFilter);
  }, [workspace, query, categoryFilter]);

  const totalItems = visibleActions.length + results.length;

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setCategoryFilter('all');
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (activeIndex >= totalItems) setActiveIndex(0);
  }, [totalItems, activeIndex]);

  const triggerAction = (action: QuickActionItem) => {
    if (action.kind === 'onboarding') onOpenOnboarding?.();
    else if (action.kind === 'intro') onReplayIntro?.();
    else onNavigatePage?.(action.target);
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex(i => (totalItems ? (i + 1) % totalItems : 0));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex(i => (totalItems ? (i - 1 + totalItems) % totalItems : 0));
      } else if (event.key === 'Enter' && totalItems > 0) {
        event.preventDefault();
        if (activeIndex < visibleActions.length) {
          triggerAction(visibleActions[activeIndex]);
        } else {
          const item = results[activeIndex - visibleActions.length];
          if (item) {
            onSelect(item);
            onClose();
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, totalItems, activeIndex, visibleActions, results, onClose, onSelect]);

  if (!open) return null;

  const filters: Array<{ id: 'all' | SearchCategory; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'person', label: 'People' },
    { id: 'memory', label: 'Memories' },
    { id: 'experience', label: 'Appreciations' },
    { id: 'celebration', label: 'Celebrations' },
    { id: 'letter', label: 'Letters' },
    { id: 'journal', label: 'Journal' },
    { id: 'occasion', label: 'Occasions' },
    { id: 'design', label: 'Designs' },
    { id: 'circle', label: 'Circles' },
    { id: 'campaign', label: 'Campaigns' },
  ];

  return (
    <div className="modal-overlay command-palette-overlay" role="dialog" aria-modal="true" aria-label="Search workspace" onClick={onClose}>
      <div className="command-palette-card" onClick={e => e.stopPropagation()}>
        <div className="command-palette-input-row">
          <Search size={18} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => { setQuery(e.target.value); setActiveIndex(0); }}
            placeholder="Search people, memories, letters, or jump to a studio..."
            aria-label="Search everything in your workspace"
          />
          {query && (
            <button className="icon-button" onClick={() => setQuery('')} aria-label="Clear search">
              <X size={15} />
            </button>
          )}
          <kbd className="kbd-hint">ESC</kbd>
        </div>
        <div className="command-palette-filters">
          {filters.map(f => (
            <button
              key={f.id}
              className={categoryFilter === f.id ? 'selected' : ''}
              onClick={() => { setCategoryFilter(f.id); setActiveIndex(0); }}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="command-palette-results" role="listbox">
          {visibleActions.length > 0 && (
            <>
              <div className="command-palette-section-label">Quick jump</div>
              {visibleActions.map((action, idx) => (
                <button
                  key={action.id}
                  role="option"
                  aria-selected={idx === activeIndex}
                  className={`command-palette-row command-palette-action-row ${idx === activeIndex ? 'active' : ''}`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => triggerAction(action)}
                >
                  <span className="command-palette-icon">{quickActionIcon(action.id)}</span>
                  <span className="command-palette-copy">
                    <strong>{action.label}</strong>
                    <small>{action.description}</small>
                  </span>
                  <span className="command-palette-meta">
                    <span className="command-palette-badge">Action</span>
                    <ArrowRight size={14} />
                  </span>
                </button>
              ))}
            </>
          )}
          {results.length > 0 && (
            <>
              {visibleActions.length > 0 && <div className="command-palette-section-label">Saved records</div>}
              {results.map((item, rIdx) => {
                const idx = visibleActions.length + rIdx;
                return (
                  <button
                    key={`${item.category}-${item.id}`}
                    role="option"
                    aria-selected={idx === activeIndex}
                    className={`command-palette-row ${idx === activeIndex ? 'active' : ''}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      onSelect(item);
                      onClose();
                    }}
                  >
                    <span className="command-palette-icon">{categoryIcon(item.category)}</span>
                    <span className="command-palette-copy">
                      <strong>{item.title}</strong>
                      <small>{item.subtitle}</small>
                    </span>
                    <span className="command-palette-meta">
                      <span className="command-palette-badge">{item.categoryLabel}</span>
                      {item.date && <small>{item.date}</small>}
                      <ArrowRight size={14} />
                    </span>
                  </button>
                );
              })}
            </>
          )}
          {totalItems === 0 && (
            <div className="command-palette-empty">
              <p>{query.trim() ? `No matches found for “${query.trim()}”.` : 'Your workspace records will appear here as you add people, memories, letters and celebrations.'}</p>
            </div>
          )}
        </div>
        <div className="command-palette-footer">
          <span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span>
          <span><kbd>↵</kbd> Open</span>
          <span><kbd>⌘K</kbd> / <kbd>Ctrl+K</kbd> Anytime</span>
        </div>
      </div>
    </div>
  );
}
