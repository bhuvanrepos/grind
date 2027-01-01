import type { Cycle, CycleReport, SessionLog, StudyAsset } from '../types/models';
import {
  formatDateTimeReadable,
  formatMinutesReadable,
  formatSecondsReadable,
  formatTimestampShort,
} from './time';

export function compileCycleMarkdownReport(params: {
  cycle: Cycle;
  sessions: SessionLog[];
  report?: Partial<CycleReport> | null;
  assets?: StudyAsset[];
}): string {
  const { cycle, sessions, report, assets = [] } = params;

  const cycleSessions = sessions
    .filter((s) => s.cycleId === cycle.id)
    .sort((a, b) => a.startTimeMs - b.startTimeMs);

  const totalPlannedMinutes = cycle.tasks.reduce((acc, t) => acc + t.plannedMinutes, 0);
  const totalActualSeconds = cycle.tasks.reduce((acc, t) => acc + t.actualSeconds, 0);
  const autoSeconds = cycleSessions
    .filter((s) => !s.manual)
    .reduce((acc, s) => acc + s.durationSeconds, 0);
  const manualSeconds = cycleSessions
    .filter((s) => s.manual)
    .reduce((acc, s) => acc + s.durationSeconds, 0);
  const completedCount = cycle.tasks.filter((t) => t.status === 'COMPLETED').length;

  const lines: string[] = [];
  lines.push(`# G.R.I.N.D — 24-Hour Cycle Report`);
  lines.push(`_Guided Routine, Intelligence & Next-Day Diagnostics_`);
  lines.push('');
  lines.push(`- **Cycle ID:** \`${cycle.id}\``);
  lines.push(`- **Cycle Label:** ${cycle.label}`);
  lines.push(`- **Status:** \`${cycle.status}\``);
  lines.push(`- **Window Start:** ${formatDateTimeReadable(cycle.startedAtMs)}`);
  lines.push(`- **Window End (24h):** ${formatDateTimeReadable(cycle.endsAtMs)}`);
  if (cycle.endedAtMs) {
    lines.push(`- **Actual Terminated At:** ${formatDateTimeReadable(cycle.endedAtMs)}`);
  }
  if (cycle.emergencyReason) {
    lines.push(`- **Emergency Stop Reason:** ${cycle.emergencyReason}`);
  }
  lines.push(`- **Template Used:** ${cycle.templateNameUsed || 'Custom / Ad-hoc Queue'}`);
  lines.push('');

  lines.push(`## Summary Metrics`);
  lines.push('');
  lines.push(`| Metric | Value |`);
  lines.push(`| --- | --- |`);
  lines.push(`| Tasks Completed | ${completedCount} / ${cycle.tasks.length} |`);
  lines.push(`| Planned Focus Time | ${formatMinutesReadable(totalPlannedMinutes)} |`);
  lines.push(`| Total Logged Time | ${formatSecondsReadable(totalActualSeconds)} |`);
  lines.push(`| Automated Timer Time | ${formatSecondsReadable(autoSeconds)} |`);
  lines.push(`| Manual Logged Time | ${formatSecondsReadable(manualSeconds)} |`);
  lines.push('');

  lines.push(`## Task Breakdown`);
  lines.push('');
  lines.push(`| # | Task | Category | Status | Planned | Actual |`);
  lines.push(`| --- | --- | --- | --- | --- | --- |`);
  for (const task of [...cycle.tasks].sort((a, b) => a.priority - b.priority)) {
    lines.push(
      `| P${task.priority} | ${task.name} | ${task.category} | ${task.status} | ${formatMinutesReadable(
        task.plannedMinutes
      )} | ${formatSecondsReadable(task.actualSeconds)} |`
    );
  }
  lines.push('');

  lines.push(`## Chronological Sessions (Automated vs. Manual)`);
  lines.push('');
  if (cycleSessions.length === 0) {
    lines.push(`_No timer or manual sessions recorded in this cycle._`);
  } else {
    lines.push(`| Start | End | Task | Duration | Mode | Reason / Notes |`);
    lines.push(`| --- | --- | --- | --- | --- | --- |`);
    for (const s of cycleSessions) {
      const mode = s.manual ? 'MANUAL (`manual: true`)' : 'AUTO';
      const endStr = s.endTimeMs ? formatTimestampShort(s.endTimeMs) : 'Running';
      const reason = s.reason ? s.reason.replace(/\|/g, '\\|') : '—';
      lines.push(
        `| ${formatTimestampShort(s.startTimeMs)} | ${endStr} | ${s.taskName} | ${formatSecondsReadable(
          s.durationSeconds
        )} | ${mode} | ${reason} |`
      );
    }
  }
  lines.push('');

  const taskEntries = report?.taskEntries || [];
  const entryMap = new Map(taskEntries.map((e) => [e.taskId, e]));
  const sortedTasks = [...cycle.tasks].sort((a, b) => a.priority - b.priority);

  lines.push(`## Task-by-Task Execution & Markdown Reflections`);
  lines.push('');
  if (sortedTasks.length === 0) {
    lines.push(`_No tasks queued in this cycle._`);
  } else {
    for (const task of sortedTasks) {
      const entry = entryMap.get(task.id);
      const summary = (entry?.summary ?? task.reportNote ?? '').trim();
      const blockers = (entry?.blockers ?? task.reportBlocker ?? '').trim();
      lines.push(`### P${task.priority}. ${task.name} (${task.category})`);
      lines.push(
        `- **Status:** \`${task.status}\` • **Logged:** ${formatSecondsReadable(
          task.actualSeconds
        )} / Planned ${formatMinutesReadable(task.plannedMinutes)}`
      );
      lines.push(`- **Task Notes / Accomplished:** ${summary || '_Not logged yet_'}`);
      lines.push(`- **Task Blockers / Weak Areas:** ${blockers || 'None'}`);
      lines.push('');
    }
  }
  lines.push('');

  lines.push(`## Consolidated Cycle Notes`);
  lines.push('');
  lines.push(`- **Key Wins:** ${report?.overallWins?.trim() || '—'}`);
  lines.push(`- **Primary Blockers:** ${report?.overallBlockers?.trim() || '—'}`);
  lines.push(`- **Next Cycle Priority Focus:** ${report?.nextCycleFocus?.trim() || '—'}`);
  lines.push('');

  const reportAttachments = report?.reportAttachments || [];
  if (reportAttachments.length > 0) {
    lines.push(`## Reference Photos & PDFs Attached (${reportAttachments.length})`);
    lines.push('');
    reportAttachments.forEach((att, idx) => {
      lines.push(
        `- **#${idx + 1}. ${att.fileName}** (${
          att.fileType === 'image' ? 'Image / Screenshot' : 'PDF Document'
        }) — _Attached in G.R.I.N.D Reports Vault (copy/paste image or attach PDF alongside this .md in Gemini Chat)_`
      );
    });
    lines.push('');
  }

  if (assets.length > 0) {
    lines.push(`## Evidence & Study Assets (${assets.length})`);
    lines.push('');
    for (const a of assets) {
      const authorPart = a.authorName ? ` — Author: ${a.authorName}` : '';
      lines.push(`- **${a.title}** (${a.topicTitle}) • Source: ${a.source}${authorPart}`);
    }
    lines.push('');
  }

  lines.push(`---`);
  lines.push(`_Generated by G.R.I.N.D • Guided Routine, Intelligence & Next-Day Diagnostics_`);
  return lines.join('\n');
}
