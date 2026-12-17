import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight, BookHeart, BriefcaseBusiness, CalendarDays, CalendarHeart,
  Gift, Heart, Mail, Palette, Search, Users, UsersRound, X
} from 'lucide-react';
import type { Workspace } from '../data/seed';
import { searchWorkspace, type SearchCategory, type SearchResult } from '../lib/workspaceAnalytics';

type Props = {
  open: boolean;
  workspace: Workspace;
  onClose: () => void;
  onSelect: (result: SearchResult) => void;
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

export default function CommandPalette({ open, workspace, onClose, onSelect }: Props) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [categoryFilter, setCategoryFilter] = useState<'all' | SearchCategory>('all');
  const inputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => {
    const all = searchWorkspace(workspace, query, 40);
    return categoryFilter === 'all' ? all : all.filter(r => r.category === categoryFilter);
  }, [workspace, query, categoryFilter]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setCategoryFilter('all');
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (activeIndex >= results.length) setActiveIndex(0);
  }, [results.length, activeIndex]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex(i => (results.length ? (i + 1) % results.length : 0));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex(i => (results.length ? (i - 1 + results.length) % results.length : 0));
      } else if (event.key === 'Enter' && results[activeIndex]) {
        event.preventDefault();
        onSelect(results[activeIndex]);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, results, activeIndex, onClose, onSelect]);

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
            placeholder="Search people, memories, appreciations, letters, occasions, designs..."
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
          {results.length > 0 ? (
            results.map((item, idx) => (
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
            ))
          ) : (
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
