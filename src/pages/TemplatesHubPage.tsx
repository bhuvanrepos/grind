import React, { useState } from 'react';
import { Reorder } from 'framer-motion';
import {
  Copy,
  Edit3,
  GripVertical,
  Lock,
  Plus,
  Trash2,
  Zap,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import type { TaskCategory, TaskTemplate, TemplateTaskItem } from '../types/models';
import { TiltCard } from '../components/ui/TiltCard';
import { MagneticButton } from '../components/ui/MagneticButton';
import { ModalDrawer } from '../components/ui/ModalDrawer';
import { createId } from '../utils/uid';
import { formatMinutesReadable } from '../utils/time';

export function TemplatesHubPage() {
  const {
    templates,
    saveTemplate,
    cloneTemplate,
    deleteTemplate,
    applyTemplateToActiveCycle,
    setActivePage,
  } = useApp();

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [tasks, setTasks] = useState<TemplateTaskItem[]>([]);

  const openCreate = () => {
    setEditingId(null);
    setName('');
    setDescription('');
    setTasks([
      {
        id: createId('titem'),
        priority: 1,
        name: 'Deep Work Block',
        description: '',
        plannedMinutes: 120,
        category: 'GATE',
      },
    ]);
    setEditorOpen(true);
  };

  const openEdit = (tpl: TaskTemplate) => {
    setEditingId(tpl.id);
    setName(tpl.name);
    setDescription(tpl.description);
    setTasks([...tpl.tasks].sort((a, b) => a.priority - b.priority));
    setEditorOpen(true);
  };

  const handleReorder = (newItems: TemplateTaskItem[]) => {
    setTasks(newItems.map((item, idx) => ({ ...item, priority: idx + 1 })));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || tasks.length === 0) return;
    const normalizedTasks = tasks.map((t, idx) => ({
      ...t,
      priority: idx + 1,
      name: t.name.trim() || `Task ${idx + 1}`,
      plannedMinutes: Math.max(5, t.plannedMinutes),
    }));

    await saveTemplate({
      id: editingId || createId('tpl'),
      name: name.trim(),
      description: description.trim(),
      isGlobalDefault: false,
      tasks: normalizedTasks,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    });
    setEditorOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Task Templates Hub
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Global Default Study Preset + personal drag-and-drop custom templates.
          </p>
        </div>
        <MagneticButton variant="cyan" onClick={openCreate}>
          <Plus className="w-4 h-4" />
          New Personal Template
        </MagneticButton>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {templates.map((tpl) => {
          const totalMin = tpl.tasks.reduce((a, t) => a + t.plannedMinutes, 0);
          return (
            <TiltCard key={tpl.id} className="p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      {tpl.isGlobalDefault ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-accent-indigo/25 border border-indigo-400/40 text-indigo-200">
                          <Lock className="w-3 h-3" />
                          GLOBAL DEFAULT PRESET
                        </span>
                      ) : (
                        <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-accent-cyan/15 border border-accent-cyan/30 text-accent-cyan">
                          PERSONAL TEMPLATE
                        </span>
                      )}
                      <span className="text-xs font-mono text-slate-400">
                        {formatMinutesReadable(totalMin)}
                      </span>
                    </div>
                    <h2 className="text-lg font-bold text-white">{tpl.name}</h2>
                  </div>
                </div>

                {tpl.description && (
                  <p className="text-xs text-slate-400 leading-relaxed mb-4">
                    {tpl.description}
                  </p>
                )}

                <div className="space-y-2">
                  {[...tpl.tasks]
                    .sort((a, b) => a.priority - b.priority)
                    .map((task) => (
                      <div
                        key={task.id}
                        className="rounded-xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] font-bold text-accent-cyan">
                              P{task.priority}
                            </span>
                            <span className="text-xs font-semibold text-white truncate">
                              {task.name}
                            </span>
                          </div>
                          {task.description && (
                            <p className="text-[11px] text-slate-400 truncate mt-0.5">
                              {task.description}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[10px] px-2 py-0.5 rounded bg-white/10 text-slate-300">
                            {task.category}
                          </span>
                          <span className="font-mono text-xs text-slate-300">
                            {formatMinutesReadable(task.plannedMinutes)}
                          </span>
                        </div>
                      </div>
                    ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-4 mt-5 border-t border-white/10">
                <MagneticButton
                  variant="cyan"
                  className="text-xs px-3 py-2"
                  onClick={async () => {
                    await applyTemplateToActiveCycle(tpl.id);
                    setActivePage('command-center');
                  }}
                >
                  <Zap className="w-3.5 h-3.5" />
                  Load into Command Center
                </MagneticButton>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void cloneTemplate(tpl)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Clone
                  </button>
                  {!tpl.isGlobalDefault && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEdit(tpl)}
                        aria-label="Edit template"
                        className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteTemplate(tpl.id)}
                        aria-label="Delete template"
                        className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-accent-crimson"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </TiltCard>
          );
        })}
      </div>

      {/* Template CRUD & Drag-and-Drop Reorder Modal */}
      <ModalDrawer
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingId ? 'Edit Personal Template' : 'Create Personal Template'}
        subtitle="Drag tasks by the handle to reorder priority sequence."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Template Name *
            </label>
            <input
              required
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Weekend Mock Test + System Design Sprint"
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3.5 py-2 text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Description
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3.5 py-2 text-sm text-white"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">
                Tasks (Drag to Reorder Priority)
              </span>
              <button
                type="button"
                onClick={() =>
                  setTasks((prev) => [
                    ...prev,
                    {
                      id: createId('titem'),
                      priority: prev.length + 1,
                      name: '',
                      description: '',
                      plannedMinutes: 60,
                      category: 'GATE',
                    },
                  ])
                }
                className="text-xs text-accent-cyan hover:underline"
              >
                + Add Task Row
              </button>
            </div>

            <Reorder.Group
              axis="y"
              values={tasks}
              onReorder={handleReorder}
              className="space-y-2.5"
            >
              {tasks.map((item, idx) => (
                <Reorder.Item
                  key={item.id}
                  value={item}
                  className="rounded-xl bg-white/[0.04] border border-white/10 p-3 flex items-start gap-2.5"
                >
                  <div className="mt-2 cursor-grab active:cursor-grabbing text-slate-500">
                    <GripVertical className="w-4 h-4" />
                  </div>
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <div className="sm:col-span-6">
                      <input
                        required
                        type="text"
                        value={item.name}
                        onChange={(e) =>
                          setTasks((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, name: e.target.value } : x
                            )
                          )
                        }
                        placeholder={`P${idx + 1} Task Name`}
                        className="w-full rounded-lg bg-black/40 border border-white/10 px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <select
                        value={item.category}
                        onChange={(e) =>
                          setTasks((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? { ...x, category: e.target.value as TaskCategory }
                                : x
                            )
                          )
                        }
                        className="w-full rounded-lg bg-[#0D111C] border border-white/10 px-2 py-1.5 text-xs text-white"
                      >
                        <option value="GATE">GATE</option>
                        <option value="Jobs">Jobs</option>
                        <option value="GATE + Jobs">GATE + Jobs</option>
                        <option value="Review">Review</option>
                      </select>
                    </div>
                    <div className="sm:col-span-3 flex items-center gap-1">
                      <input
                        type="number"
                        min={5}
                        max={720}
                        step={5}
                        value={item.plannedMinutes}
                        onChange={(e) =>
                          setTasks((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? { ...x, plannedMinutes: Number(e.target.value) }
                                : x
                            )
                          )
                        }
                        className="w-full rounded-lg bg-black/40 border border-white/10 px-2 py-1.5 text-xs text-white"
                      />
                      <span className="text-[10px] text-slate-400">min</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={tasks.length <= 1}
                    onClick={() =>
                      setTasks((prev) =>
                        prev
                          .filter((_, i) => i !== idx)
                          .map((x, j) => ({ ...x, priority: j + 1 }))
                      )
                    }
                    className="mt-1.5 p-1 text-slate-500 hover:text-accent-crimson disabled:opacity-30"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </Reorder.Item>
              ))}
            </Reorder.Group>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <MagneticButton variant="ghost" onClick={() => setEditorOpen(false)}>
              Cancel
            </MagneticButton>
            <MagneticButton type="submit" variant="cyan">
              Save Personal Template
            </MagneticButton>
          </div>
        </form>
      </ModalDrawer>
    </div>
  );
}
