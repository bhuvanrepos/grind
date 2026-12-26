import type { TaskTemplate } from '../types/models';

export const DEFAULT_TEMPLATE_ID = 'global-gate-cs-core-sprint';

export const DEFAULT_STUDY_TEMPLATE: TaskTemplate = {
  id: DEFAULT_TEMPLATE_ID,
  name: 'GATE CS + High-Paying Job Core Sprint — 10 hrs',
  description:
    'High-intensity 10-hour execution sequence balancing GATE CS mastery, visual CS fundamentals, active recall PYQs, and production engineering.',
  isGlobalDefault: true,
  createdAtMs: 1735257600000,
  updatedAtMs: 1735257600000,
  tasks: [
    {
      id: 'default-task-1',
      priority: 1,
      name: 'General Aptitude & Selective Engineering Math',
      description: 'Daily Aptitude PYQs + Discrete Math, Linear Algebra, Probability.',
      plannedMinutes: 120,
      category: 'GATE',
    },
    {
      id: 'default-task-2',
      priority: 2,
      name: 'Core CS Deep Focus (Visual & Live Tracing)',
      description:
        'C & DSA, Algorithms, DBMS/SQL, OS, Computer Networks using live visualizers.',
      plannedMinutes: 240,
      category: 'GATE + Jobs',
    },
    {
      id: 'default-task-3',
      priority: 3,
      name: 'GATE PYQs & Timed Active Recall',
      description: 'Topic-wise previous year questions under timed conditions.',
      plannedMinutes: 120,
      category: 'GATE',
    },
    {
      id: 'default-task-4',
      priority: 4,
      name: 'High-Paying Job Skills & Hands-On Coding',
      description:
        'Git & GitHub workflow, Backend/Full-Stack coding, System Design basics, and resume project mastery.',
      plannedMinutes: 90,
      category: 'Jobs',
    },
    {
      id: 'default-task-5',
      priority: 5,
      name: 'Daily Markdown Report & Evidence Upload',
      description:
        'Log completed tasks, blockers, missed manual sessions, and upload visual notes/screenshots.',
      plannedMinutes: 30,
      category: 'Review',
    },
  ],
};
