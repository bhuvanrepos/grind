import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Copy,
  Edit3,
  ExternalLink,
  Plus,
  Search,
  Tag,
  Trash2,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import type { SupplementalLink, VaultCategory, VaultLink } from '../types/models';
import { TiltCard } from '../components/ui/TiltCard';
import { MagneticButton } from '../components/ui/MagneticButton';
import { ModalDrawer } from '../components/ui/ModalDrawer';
import { createId } from '../utils/uid';
import { formatDateTimeReadable } from '../utils/time';

const CATEGORIES: Array<'All' | VaultCategory> = [
  'All',
  'Tech & Engineering',
  'Jobs',
  'GATE',
];

export function VaultPage() {
  const { vaultLinks, saveVaultLink, deleteVaultLink } = useApp();
  const { pushToast } = useToast();

  const [categoryFilter, setCategoryFilter] = useState<'All' | VaultCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<VaultLink | null>(null);
  const [title, setTitle] = useState('');
  const [primaryUrl, setPrimaryUrl] = useState('');
  const [category, setCategory] = useState<VaultCategory>('Tech & Engineering');
  const [notes, setNotes] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [supplemental, setSupplemental] = useState<SupplementalLink[]>([]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    vaultLinks.forEach((v) => v.tags.forEach((t) => set.add(t)));
    return Array.from(set).sort();
  }, [vaultLinks]);

  const filteredLinks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vaultLinks.filter((v) => {
      if (categoryFilter !== 'All' && v.category !== categoryFilter) return false;
      if (selectedTag && !v.tags.includes(selectedTag)) return false;
      if (!q) return true;
      return (
        v.title.toLowerCase().includes(q) ||
        v.primaryUrl.toLowerCase().includes(q) ||
        v.notes.toLowerCase().includes(q) ||
        v.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [vaultLinks, categoryFilter, selectedTag, searchQuery]);

  const openNew = () => {
    setEditing(null);
    setTitle('');
    setPrimaryUrl('');
    setCategory('Tech & Engineering');
    setNotes('');
    setTagsRaw('');
    setSupplemental([]);
    setModalOpen(true);
  };

  const openEdit = (item: VaultLink) => {
    setEditing(item);
    setTitle(item.title);
    setPrimaryUrl(item.primaryUrl);
    setCategory(item.category);
    setNotes(item.notes);
    setTagsRaw(item.tags.join(', '));
    setSupplemental(item.supplementalLinks);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !primaryUrl.trim()) return;
    const tags = tagsRaw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    await saveVaultLink({
      id: editing?.id || createId('vault'),
      title: title.trim(),
      primaryUrl: primaryUrl.trim(),
      category,
      notes: notes.trim(),
      tags,
      supplementalLinks: supplemental.filter((s) => s.label.trim() && s.url.trim()),
      dateAddedMs: editing?.dateAddedMs || Date.now(),
      updatedAtMs: Date.now(),
    });
    setModalOpen(false);
  };

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      pushToast({ type: 'success', title: 'Link copied to clipboard' });
    } catch {
      pushToast({ type: 'error', title: 'Could not copy link' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            The Vault
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Categorized knowledge locker for Tech & Engineering, Jobs, and GATE resources.
          </p>
        </div>
        <MagneticButton variant="cyan" onClick={openNew}>
          <Plus className="w-4 h-4" />
          Save Link
        </MagneticButton>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                categoryFilter === cat
                  ? 'bg-accent-indigo/30 border-accent-cyan/45 text-white'
                  : 'obsidian-glass border-white/10 text-slate-400 hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search titles, notes, URLs, tags..."
            className="w-full obsidian-glass rounded-xl pl-9 pr-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-accent-cyan/40"
          />
        </div>
      </div>

      {allTags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <Tag className="w-3.5 h-3.5 text-slate-500 mr-1" />
          <button
            type="button"
            onClick={() => setSelectedTag('')}
            className={`text-[11px] px-2.5 py-1 rounded-full border ${
              selectedTag === ''
                ? 'bg-accent-cyan/15 border-accent-cyan/40 text-accent-cyan'
                : 'bg-white/5 border-white/10 text-slate-400'
            }`}
          >
            All Tags
          </button>
          {allTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setSelectedTag(tag === selectedTag ? '' : tag)}
              className={`text-[11px] px-2.5 py-1 rounded-full border ${
                selectedTag === tag
                  ? 'bg-accent-cyan/15 border-accent-cyan/40 text-accent-cyan'
                  : 'bg-white/5 border-white/10 text-slate-400 hover:text-slate-200'
              }`}
            >
              #{tag}
            </button>
          ))}
        </div>
      )}

      {/* Card Grid */}
      {filteredLinks.length === 0 ? (
        <TiltCard className="p-10 text-center">
          <Bookmark className="w-10 h-10 text-slate-500 mx-auto mb-3" />
          <p className="text-sm text-slate-300">
            Your Vault has no matching entries yet. Save high-signal docs, job boards, or GATE playlists.
          </p>
        </TiltCard>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredLinks.map((item) => (
            <TiltCard key={item.id} className="p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-accent-indigo/20 border border-indigo-400/30 text-indigo-300">
                    {item.category}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">
                    {formatDateTimeReadable(item.dateAddedMs)}
                  </span>
                </div>

                <h3 className="text-base font-bold text-white leading-snug">
                  {item.title}
                </h3>
                <a
                  href={item.primaryUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-accent-cyan hover:underline inline-flex items-center gap-1 mt-1 max-w-full truncate"
                >
                  <span className="truncate">{item.primaryUrl}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>

                {item.notes && (
                  <p className="text-xs text-slate-300 mt-3 leading-relaxed">
                    {item.notes}
                  </p>
                )}

                {item.supplementalLinks.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-white/10 space-y-1">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                      Supplemental Links
                    </div>
                    {item.supplementalLinks.map((sup) => (
                      <a
                        key={sup.id}
                        href={sup.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between text-xs text-slate-300 hover:text-accent-cyan py-0.5"
                      >
                        <span className="truncate">{sup.label}</span>
                        <ExternalLink className="w-3 h-3 shrink-0 ml-2" />
                      </a>
                    ))}
                  </div>
                )}

                {item.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {item.tags.map((t) => (
                      <span
                        key={t}
                        className="text-[10px] px-2 py-0.5 rounded bg-white/5 text-slate-400"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-4 mt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => void copyUrl(item.primaryUrl)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-accent-cyan"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy URL
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    aria-label="Edit link"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteVaultLink(item.id)}
                    aria-label="Delete link"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-accent-crimson hover:bg-white/10"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </TiltCard>
          ))}
        </div>
      )}

      {/* Add / Edit Vault Entry Modal */}
      <ModalDrawer
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Vault Entry' : 'Save New Link to Vault'}
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Title *
              </label>
              <input
                required
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., VisuAlgo Graph Traversal"
                className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Category *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as VaultCategory)}
                className="w-full rounded-xl bg-[#0D111C] border border-white/10 px-3 py-2 text-sm text-white"
              >
                <option value="Tech & Engineering">Tech & Engineering</option>
                <option value="Jobs">Jobs</option>
                <option value="GATE">GATE</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Primary URL *
            </label>
            <input
              required
              type="url"
              value={primaryUrl}
              onChange={(e) => setPrimaryUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Tags (comma-separated)
            </label>
            <input
              type="text"
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
              placeholder="dsa, system-design, pyq"
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-sm text-white"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-300">
                Supplemental Links (YouTube Tutorials, Docs)
              </label>
              <button
                type="button"
                onClick={() =>
                  setSupplemental((s) => [
                    ...s,
                    { id: createId('sup'), label: '', url: '' },
                  ])
                }
                className="text-xs text-accent-cyan hover:underline"
              >
                + Add Link
              </button>
            </div>
            {supplemental.map((sup, idx) => (
              <div key={sup.id} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={sup.label}
                  onChange={(e) =>
                    setSupplemental((prev) =>
                      prev.map((x, i) =>
                        i === idx ? { ...x, label: e.target.value } : x
                      )
                    )
                  }
                  placeholder="Label (e.g., YouTube Walkthrough)"
                  className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                />
                <div className="flex gap-1.5">
                  <input
                    type="url"
                    value={sup.url}
                    onChange={(e) =>
                      setSupplemental((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, url: e.target.value } : x
                        )
                      )
                    }
                    placeholder="https://..."
                    className="flex-1 rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setSupplemental((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="px-2 text-slate-400 hover:text-accent-crimson"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <MagneticButton variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </MagneticButton>
            <MagneticButton type="submit" variant="cyan">
              Save Entry
            </MagneticButton>
          </div>
        </form>
      </ModalDrawer>
    </div>
  );
}
