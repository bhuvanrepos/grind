import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Sector,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronDown,
  ClipboardPaste,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Lock,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useCoarseNowMs } from '../contexts/ClockContext';
import { useResolvedMediaUrl } from '../hooks/useResolvedMediaUrl';
import { useToast } from '../contexts/ToastContext';
import { uploadUserFile } from '../services/storageService';
import {
  buildGeminiPrefillUrl,
  buildGeminiReadyPrompt,
  copyMarkdownToClipboard,
  downloadMarkdownFile,
} from '../services/geminiExport';
import { TiltCard } from '../components/ui/TiltCard';
import { MagneticButton } from '../components/ui/MagneticButton';
import { ModalDrawer } from '../components/ui/ModalDrawer';
import { ObsidianDropdown } from '../components/ui/ObsidianDropdown';
import { ResolvedImg } from '../components/ui/ResolvedImg';
import type { StudyAsset, VaultAttachment } from '../types/models';
import { createId } from '../utils/uid';
import {
  formatDateTimeReadable,
  formatMinutesReadable,
  formatSecondsReadable,
  formatTimestampShort,
  toTimeInputValue,
  TWENTY_FOUR_HOURS_MS,
} from '../utils/time';
import { openExternalInBrowser, openPdfInNewTab } from '../utils/browserOpen';

type AnalyticsTab = 'graphs' | 'reports' | 'assets';

const TASK_COLORS = [
  '#FB7185', // P1 Coral Rose
  '#00F0FF', // P2 Electric Cyan
  '#F59E0B', // P3 Warm Amber
  '#10B981', // P4 Emerald
  '#A78BFA', // P5 Violet
  '#38BDF8', // P6 Sky
];

const CATEGORY_COLORS: Record<string, string> = {
  GATE: '#818CF8',
  Jobs: '#00F0FF',
  'GATE + Jobs': '#FB7185',
  Review: '#10B981',
};

function CustomPieTooltip({
  active,
  payload,
  total,
}: {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    payload?: { color?: string };
  }>;
  total: number;
}) {
  if (!active || !payload || !payload[0]) return null;
  const item = payload[0];
  const val = Number(item.value || 0);
  const pct = total > 0 ? Math.round((val / total) * 100) : 0;
  const color = item.payload?.color || '#00F0FF';
  return (
    <div className="rounded-xl bg-[#090B12]/95 border border-white/20 px-3 py-2 shadow-2xl backdrop-blur-xl text-xs">
      <div className="flex items-center gap-2 font-semibold text-white">
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0"
          style={{ backgroundColor: color }}
        />
        <span>{item.name}</span>
      </div>
      <div className="font-mono text-slate-200 mt-1">
        {val} mins ({formatMinutesReadable(val)}) •{' '}
        <span className="text-accent-cyan">{pct}%</span>
      </div>
    </div>
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function CustomTaskBarTooltip({ active, payload, label }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0]?.payload;
  const taskColor = row?.color || '#00F0FF';
  return (
    <div className="rounded-2xl bg-[#090B12]/95 border border-white/20 px-4 py-3 shadow-[0_18px_45px_rgba(0,0,0,0.85)] backdrop-blur-xl text-xs min-w-[230px]">
      <div className="flex items-center gap-2 font-bold text-white pb-2 border-b border-white/10">
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0"
          style={{ backgroundColor: taskColor }}
        />
        <span className="truncate">
          {label}: {row?.fullName || ''}
        </span>
      </div>
      <div className="space-y-1.5 mt-2 font-mono">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-300">Planned Target (m)</span>
          <span className="text-white font-semibold">
            {row?.Planned ?? 0}m ({formatMinutesReadable(row?.Planned ?? 0)})
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-accent-cyan">Automated Logged (m)</span>
          <span className="text-accent-cyan font-semibold">
            {row?.Automated ?? 0}m ({formatMinutesReadable(row?.Automated ?? 0)})
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-accent-amber">Manual Logged (m)</span>
          <span className="text-accent-amber font-semibold">
            {row?.Manual ?? 0}m ({formatMinutesReadable(row?.Manual ?? 0)})
          </span>
        </div>
      </div>
    </div>
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function CustomWaveTooltip({ active, payload, label }: any) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="rounded-2xl bg-[#090B12]/95 border border-white/20 px-3.5 py-2.5 shadow-2xl backdrop-blur-xl text-xs">
      <div className="font-bold text-white pb-1.5 mb-1.5 border-b border-white/10">
        Hour {label} into 24h Cycle
      </div>
      <div className="space-y-1 font-mono">
        {payload.map(
          (entry: { name?: string; value?: number; color?: string }) => (
            <div
              key={entry.name}
              className="flex items-center justify-between gap-4"
            >
              <span className="flex items-center gap-1.5 text-slate-300">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: entry.color || '#00F0FF' }}
                />
                {entry.name}
              </span>
              <span className="text-white font-semibold">
                {entry.value ?? 0}m ({formatMinutesReadable(entry.value ?? 0)})
              </span>
            </div>
          )
        )}
      </div>
    </div>
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function renderActivePieSlice(props: any) {
  const {
    cx,
    cy,
    innerRadius,
    outerRadius,
    startAngle,
    endAngle,
    fill,
  } = props;
  return (
    <g>
      <Sector
        cx={cx}
        cy={cy}
        innerRadius={innerRadius - 2}
        outerRadius={outerRadius + 6}
        startAngle={startAngle}
        endAngle={endAngle}
        fill={fill}
        cornerRadius={8}
        style={{ filter: `drop-shadow(0 0 12px ${fill}88)` }}
      />
    </g>
  );
}

async function copyReportImageToClipboard(resolvedUrl: string): Promise<boolean> {
  if (
    typeof ClipboardItem === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.write !== 'function'
  ) {
    return false;
  }
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('decode failed'));
      img.src = resolvedUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width || 1;
    canvas.height = img.naturalHeight || img.height || 1;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    ctx.drawImage(img, 0, 0);
    const pngBlob = await new Promise<Blob | null>((res) =>
      canvas.toBlob((b) => res(b), 'image/png')
    );
    if (!pngBlob) return false;
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
    return true;
  } catch {
    return false;
  }
}

async function downloadReportAttachment(resolvedUrl: string, fileName: string) {
  try {
    const res = await fetch(resolvedUrl);
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(objUrl), 1500);
  } catch {
    openPdfInNewTab(resolvedUrl);
  }
}

function ReportAttachmentCard({
  att,
  onDelete,
}: {
  att: VaultAttachment;
  onDelete: () => void;
}) {
  const resolved = useResolvedMediaUrl(att.url);
  const { pushToast } = useToast();
  const [copiedImg, setCopiedImg] = useState(false);
  const targetUrl = resolved || att.url;

  return (
    <div className="rounded-xl bg-black/45 border border-white/10 p-2.5 space-y-2">
      {att.fileType === 'image' && resolved && (
        <button
          type="button"
          onClick={() => openExternalInBrowser(resolved)}
          className="block w-full rounded-lg overflow-hidden border border-white/10 bg-black/60"
        >
          <img
            src={resolved}
            alt={att.fileName}
            className="w-full max-h-36 object-cover hover:scale-[1.02] transition-transform"
          />
        </button>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {att.fileType === 'image' ? (
            <ImageIcon className="w-3.5 h-3.5 text-accent-cyan shrink-0" />
          ) : (
            <FileText className="w-3.5 h-3.5 text-accent-amber shrink-0" />
          )}
          <span className="text-[11px] font-medium text-slate-200 truncate max-w-[170px]">
            {att.fileName}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {att.fileType === 'pdf' ? (
            <button
              type="button"
              onClick={() => openPdfInNewTab(targetUrl)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-[10px] font-semibold text-amber-100"
            >
              <ExternalLink className="w-3 h-3" />
              Open PDF
            </button>
          ) : (
            <button
              type="button"
              onClick={async () => {
                const ok = await copyReportImageToClipboard(targetUrl);
                if (ok) {
                  setCopiedImg(true);
                  window.setTimeout(() => setCopiedImg(false), 1800);
                }
                pushToast({
                  type: ok ? 'success' : 'warning',
                  title: ok ? 'Photo Copied for Gemini!' : 'Use Download Below',
                  description: ok
                    ? 'Press Ctrl+V in Gemini Chat right next to your pasted .md text.'
                    : 'Direct image clipboard copy is blocked on this browser — click Download.',
                });
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-accent-cyan/15 hover:bg-accent-cyan/25 border border-accent-cyan/40 text-[10px] font-semibold text-accent-cyan"
            >
              {copiedImg ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              {copiedImg ? 'Copied!' : 'Copy Photo'}
            </button>
          )}

          <button
            type="button"
            onClick={() => void downloadReportAttachment(targetUrl, att.fileName)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-accent-emerald/15 hover:bg-accent-emerald/25 border border-accent-emerald/40 text-[10px] font-semibold text-accent-emerald"
          >
            <Download className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label="Remove attachment"
            className="p-1 rounded-lg text-slate-400 hover:text-accent-crimson hover:bg-white/10"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function AnalyticsPage() {
  const {
    user,
    settings,
    cycles,
    activeCycle,
    sessions,
    reports,
    assets,
    addManualSessionEntry,
    submitTaskReportEntry,
    saveCycleReportNotes,
    attachMediaToReport,
    removeMediaFromReport,
    exportReportToGemini,
    createStudyAsset,
    deleteStudyAsset,
  } = useApp();
  const { pushToast } = useToast();
  const nowMs = useCoarseNowMs();

  const [tab, setTab] = useState<AnalyticsTab>('graphs');
  const [cycleSearch, setCycleSearch] = useState('');
  const [selectedCycleId, setSelectedCycleId] = useState<string>('');
  const [cycleMenuOpen, setCycleMenuOpen] = useState(false);
  const cycleBtnRef = React.useRef<HTMLButtonElement>(null);
  const [activeDomainSlice, setActiveDomainSlice] = useState<number | undefined>(
    undefined
  );
  const [activeUsageSlice, setActiveUsageSlice] = useState<number | undefined>(
    undefined
  );
  const [hoveredGantt, setHoveredGantt] = useState<{
    id: string;
    taskName: string;
    color: string;
    manual: boolean;
    reason?: string | null;
    startTimeMs: number;
    endTimeMs: number;
    durationSeconds: number;
    isLive: boolean;
    leftPct: number;
  } | null>(null);

  const [manualOpen, setManualOpen] = useState(false);
  const [manualTaskId, setManualTaskId] = useState('');
  const [manualStart, setManualStart] = useState('');
  const [manualEnd, setManualEnd] = useState('');
  const [manualReason, setManualReason] = useState('');

  const [wins, setWins] = useState('');
  const [blockers, setBlockers] = useState('');
  const [nextFocus, setNextFocus] = useState('');
  const [taskDrafts, setTaskDrafts] = useState<
    Record<string, { summary: string; blockers: string }>
  >({});
  const [savingTaskId, setSavingTaskId] = useState<string | null>(null);
  const [savingAllDrafts, setSavingAllDrafts] = useState(false);
  const [reportMediaUploading, setReportMediaUploading] = useState(false);
  const [reportSearch, setReportSearch] = useState('');
  const dirtyReportDraftRef = React.useRef(false);
  const lastSyncedCycleRef = React.useRef<string>('');

  const [uploadOpen, setUploadOpen] = useState(false);
  const [assetTaskId, setAssetTaskId] = useState('');
  const [assetTitle, setAssetTitle] = useState('');
  const [assetTopic, setAssetTopic] = useState('');
  const [assetSource, setAssetSource] = useState('');
  const [assetAuthor, setAssetAuthor] = useState('');
  const [assetAuthorLink, setAssetAuthorLink] = useState('');
  const [assetFile, setAssetFile] = useState<File | null>(null);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploading, setUploading] = useState(false);

  const [assetQuery, setAssetQuery] = useState('');
  const [assetScopeAll, setAssetScopeAll] = useState(true);
  const [previewAsset, setPreviewAsset] = useState<StudyAsset | null>(null);
  const resolvedPreviewUrl = useResolvedMediaUrl(previewAsset?.fileUrl);

  useEffect(() => {
    if (selectedCycleId && cycles.some((c) => c.id === selectedCycleId)) return;
    if (activeCycle) {
      setSelectedCycleId(activeCycle.id);
    } else if (cycles[0]) {
      setSelectedCycleId(cycles[0].id);
    }
  }, [activeCycle, cycles, selectedCycleId]);

  const filteredCycles = useMemo(() => {
    const q = cycleSearch.trim().toLowerCase();
    if (!q) return cycles;
    return cycles.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.dateKey.toLowerCase().includes(q) ||
        c.status.toLowerCase().includes(q)
    );
  }, [cycles, cycleSearch]);

  const selectedCycle = useMemo(
    () =>
      cycles.find((c) => c.id === selectedCycleId) || activeCycle || cycles[0] || null,
    [cycles, selectedCycleId, activeCycle]
  );

  const selectedSessions = useMemo(() => {
    if (!selectedCycle) return [];
    return sessions
      .filter((s) => s.cycleId === selectedCycle.id)
      .sort((a, b) => a.startTimeMs - b.startTimeMs);
  }, [sessions, selectedCycle]);

  const selectedReport = useMemo(() => {
    if (!selectedCycle) return null;
    return reports.find((r) => r.cycleId === selectedCycle.id) || null;
  }, [reports, selectedCycle]);

  useEffect(() => {
    const cycleChanged = lastSyncedCycleRef.current !== (selectedCycle?.id || '');
    if (!cycleChanged && dirtyReportDraftRef.current) {
      return;
    }
    lastSyncedCycleRef.current = selectedCycle?.id || '';
    dirtyReportDraftRef.current = false;

    setWins(selectedReport?.overallWins || '');
    setBlockers(selectedReport?.overallBlockers || '');
    setNextFocus(selectedReport?.nextCycleFocus || '');

    if (!selectedCycle) {
      setTaskDrafts({});
      return;
    }
    const entryMap = new Map(
      (selectedReport?.taskEntries || []).map((e) => [e.taskId, e])
    );
    const nextDrafts: Record<string, { summary: string; blockers: string }> = {};
    selectedCycle.tasks.forEach((t) => {
      const entry = entryMap.get(t.id);
      nextDrafts[t.id] = {
        summary: entry?.summary ?? t.reportNote ?? '',
        blockers: entry?.blockers ?? t.reportBlocker ?? '',
      };
    });
    setTaskDrafts(nextDrafts);
  }, [selectedReport?.id, selectedReport?.updatedAtMs, selectedCycle?.id]);

  const handleSaveSingleTaskReport = async (taskId: string) => {
    if (!selectedCycle) return;
    const draft = taskDrafts[taskId] || { summary: '', blockers: '' };
    setSavingTaskId(taskId);
    try {
      await submitTaskReportEntry({
        cycleId: selectedCycle.id,
        taskId,
        summary: draft.summary.trim() || 'Completed / Reviewed.',
        blockers: draft.blockers.trim(),
        deferredTo23rdHour: false,
      });
      dirtyReportDraftRef.current = false;
    } finally {
      setSavingTaskId(null);
    }
  };

  const handleSaveAllTaskAndCycleNotes = async () => {
    if (!selectedCycle) return;
    setSavingAllDrafts(true);
    try {
      await saveCycleReportNotes({
        cycleId: selectedCycle.id,
        overallWins: wins,
        overallBlockers: blockers,
        nextCycleFocus: nextFocus,
        taskDraftsMap: taskDrafts,
      });
      dirtyReportDraftRef.current = false;
    } finally {
      setSavingAllDrafts(false);
    }
  };

  const handleUploadOrPasteReportFiles = async (fileList: FileList | File[]) => {
    if (!user || !selectedCycle) return;
    const files = Array.from(fileList).filter(
      (f) => f.type.startsWith('image/') || f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
    );
    if (files.length === 0) return;

    setReportMediaUploading(true);
    try {
      const uploadedList: VaultAttachment[] = [];
      for (const file of files) {
        const isImg =
          file.type.startsWith('image/') ||
          /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name);
        const safeName =
          file.name && file.name !== 'image.png'
            ? file.name
            : `pasted_${Date.now()}.${isImg ? 'png' : 'pdf'}`;
        const renamedFile =
          safeName === file.name ? file : new File([file], safeName, { type: file.type });

        const uploaded = await uploadUserFile({
          uid: user.uid,
          folder: 'reports',
          file: renamedFile,
          fileNamePrefix: isImg ? 'rep_img' : 'rep_pdf',
        });
        uploadedList.push({
          id: createId('repatt'),
          url: uploaded.url,
          storagePath: uploaded.storagePath,
          fileName: renamedFile.name,
          fileType: isImg ? 'image' : 'pdf',
        });
      }
      await attachMediaToReport(selectedCycle.id, uploadedList);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Report Attachment Failed',
        description: err instanceof Error ? err.message : 'Unable to attach file.',
      });
    } finally {
      setReportMediaUploading(false);
    }
  };

  const graphStats = useMemo(() => {
    if (!selectedCycle) {
      return {
        totalPlannedMin: 0,
        totalActualSec: 0,
        autoSec: 0,
        manualSec: 0,
        chartData: [],
        waveData: [],
        categoryShare: [],
        usageShare: [],
      };
    }
    const autoSec = selectedSessions
      .filter((s) => !s.manual)
      .reduce((a, s) => a + s.durationSeconds, 0);
    const manualSec = selectedSessions
      .filter((s) => s.manual)
      .reduce((a, s) => a + s.durationSeconds, 0);

    const totalPlannedMin = selectedCycle.tasks.reduce(
      (a, t) => a + t.plannedMinutes,
      0
    );

    const sortedTasks = [...selectedCycle.tasks].sort(
      (a, b) => a.priority - b.priority
    );

    const chartData = sortedTasks.map((t, idx) => {
      const liveDelta =
        t.status === 'ACTIVE' && t.startedAtMs
          ? Math.max(0, Math.floor((nowMs - t.startedAtMs) / 1000))
          : 0;
      const taskManualMin =
        selectedSessions
          .filter((s) => s.taskId === t.id && s.manual)
          .reduce((a, s) => a + s.durationSeconds, 0) / 60;
      const taskAutoMin = Math.max(
        0,
        (t.actualSeconds + liveDelta) / 60 - taskManualMin
      );
      const totalLoggedMin = Math.round(taskAutoMin + taskManualMin);
      return {
        name: `P${t.priority}`,
        fullName: t.name,
        category: t.category,
        color: TASK_COLORS[idx % TASK_COLORS.length],
        Planned: t.plannedMinutes,
        Automated: Math.round(taskAutoMin),
        Manual: Math.round(taskManualMin),
        totalLoggedMin,
        pct:
          t.plannedMinutes > 0
            ? Math.min(100, Math.round((totalLoggedMin / t.plannedMinutes) * 100))
            : 0,
      };
    });

    // 24-hour wave + cumulative trajectory (Inspired by Reference Image 2 center chart)
    let runningCumMin = 0;
    const waveData = Array.from({ length: 25 }, (_, hourIdx) => {
      const bucketStart = selectedCycle.startedAtMs + hourIdx * 3600 * 1000;
      const bucketEnd = bucketStart + 3600 * 1000;
      let hourAutoMin = 0;
      let hourManualMin = 0;

      if (hourIdx < 24) {
        for (const s of selectedSessions) {
          const sEnd = s.endTimeMs ?? nowMs;
          const overlapStart = Math.max(bucketStart, s.startTimeMs);
          const overlapEnd = Math.min(bucketEnd, sEnd);
          if (overlapEnd > overlapStart) {
            const mins = (overlapEnd - overlapStart) / 60000;
            if (s.manual) hourManualMin += mins;
            else hourAutoMin += mins;
          }
        }
      }
      runningCumMin += hourAutoMin + hourManualMin;
      const targetPace = Math.round((totalPlannedMin * hourIdx) / 24);
      return {
        hour: `${hourIdx}h`,
        hourNum: hourIdx,
        AutoMins: Math.round(hourAutoMin),
        ManualMins: Math.round(hourManualMin),
        Cumulative: Math.round(runningCumMin),
        TargetPace: targetPace,
      };
    });

    // Category Allocation Donut data
    const catTotals = new Map<string, number>();
    for (const t of sortedTasks) {
      catTotals.set(
        t.category,
        (catTotals.get(t.category) || 0) + t.plannedMinutes
      );
    }
    const categoryShare = Array.from(catTotals.entries()).map(([name, value]) => ({
      name,
      value,
      color: CATEGORY_COLORS[name] || '#6366F1',
    }));

    // Usage Mode Donut (Automated vs Manual vs Remaining Planned)
    const remainingMin = Math.max(
      0,
      totalPlannedMin - Math.round((autoSec + manualSec) / 60)
    );
    const usageShare = [
      { name: 'Automated Timer', value: Math.round(autoSec / 60), color: '#00F0FF' },
      { name: 'Manual Entry', value: Math.round(manualSec / 60), color: '#F59E0B' },
      { name: 'Remaining Target', value: remainingMin, color: '#334155' },
    ].filter((u) => u.value > 0);

    return {
      totalPlannedMin,
      totalActualSec: selectedCycle.tasks.reduce((a, t) => a + t.actualSeconds, 0),
      autoSec,
      manualSec,
      chartData,
      waveData,
      categoryShare,
      usageShare,
    };
  }, [selectedCycle, selectedSessions, nowMs]);

  const openManualModal = () => {
    if (!selectedCycle) return;
    setManualTaskId(selectedCycle.tasks[0]?.id || '');
    const baseEnd = Math.min(Date.now(), selectedCycle.endsAtMs);
    const baseStart = Math.max(selectedCycle.startedAtMs, baseEnd - 45 * 60 * 1000);
    setManualStart(toTimeInputValue(baseStart));
    setManualEnd(toTimeInputValue(baseEnd));
    setManualReason('');
    setManualOpen(true);
  };

  const handleSaveManualSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCycle || !manualTaskId || !manualReason.trim()) return;
    const startMs = new Date(manualStart).getTime();
    const endMs = new Date(manualEnd).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      pushToast({
        type: 'error',
        title: 'Invalid Time Range',
        description: 'End time must be after start time.',
      });
      return;
    }
    await addManualSessionEntry({
      cycleId: selectedCycle.id,
      taskId: manualTaskId,
      startTimeMs: startMs,
      endTimeMs: endMs,
      reason: manualReason,
    });
    setManualOpen(false);
  };

  const handleUploadAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedCycle || !assetFile) return;
    if (!assetTitle.trim() || !assetTopic.trim() || !assetSource.trim()) {
      pushToast({
        type: 'error',
        title: 'Missing Required Metadata',
        description: 'Title, Topic Title, and Source are required.',
      });
      return;
    }
    setUploading(true);
    try {
      const { url, storagePath } = await uploadUserFile({
        uid: user.uid,
        folder: 'assets',
        file: assetFile,
        fileNamePrefix: 'evidence',
        onProgress: setUploadPct,
      });
      const taskObj = selectedCycle.tasks.find((t) => t.id === assetTaskId);
      const isPdf =
        assetFile.type === 'application/pdf' ||
        assetFile.name.toLowerCase().endsWith('.pdf');
      await createStudyAsset({
        cycleId: selectedCycle.id,
        dateKey: selectedCycle.dateKey,
        taskId: assetTaskId || 'general',
        taskName: taskObj?.name || 'General Cycle Evidence',
        title: assetTitle.trim(),
        topicTitle: assetTopic.trim(),
        source: assetSource.trim(),
        authorName: assetAuthor.trim() || undefined,
        authorLink: assetAuthorLink.trim() || undefined,
        fileUrl: url,
        storagePath,
        fileName: assetFile.name,
        fileType: isPdf ? 'pdf' : 'image',
        mimeType: assetFile.type || (isPdf ? 'application/pdf' : 'image/png'),
        sizeBytes: assetFile.size,
      });
      setUploadOpen(false);
      setAssetTitle('');
      setAssetTopic('');
      setAssetSource('');
      setAssetAuthor('');
      setAssetAuthorLink('');
      setAssetFile(null);
      setUploadPct(0);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Upload Failed',
        description: err instanceof Error ? err.message : 'Unable to upload file.',
      });
    } finally {
      setUploading(false);
    }
  };

  const filteredAssets = useMemo(() => {
    const q = assetQuery.trim().toLowerCase();
    return assets.filter((a) => {
      if (!assetScopeAll && selectedCycle && a.cycleId !== selectedCycle.id) {
        return false;
      }
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.topicTitle.toLowerCase().includes(q) ||
        a.source.toLowerCase().includes(q) ||
        (a.authorName || '').toLowerCase().includes(q) ||
        a.dateKey.toLowerCase().includes(q)
      );
    });
  }, [assets, assetQuery, assetScopeAll, selectedCycle]);

  const filteredArchiveReports = useMemo(() => {
    const q = reportSearch.trim().toLowerCase();
    if (!q) return reports;
    return reports.filter(
      (r) =>
        r.cycleLabel.toLowerCase().includes(q) ||
        r.markdownContent.toLowerCase().includes(q)
    );
  }, [reports, reportSearch]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Analytics & Intelligence
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Daily Gantt telemetry, cumulative spline curves, Markdown report vault, and tagged study evidence.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={cycleSearch}
              onChange={(e) => setCycleSearch(e.target.value)}
              placeholder="Filter dates..."
              className="obsidian-glass rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder:text-slate-500 w-36 focus:outline-none focus:border-accent-cyan/40"
            />
          </div>

          <div className="relative">
            <button
              ref={cycleBtnRef}
              type="button"
              onClick={() => setCycleMenuOpen((o) => !o)}
              className="obsidian-glass-elevated hover:border-accent-amber/50 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-white flex items-center gap-2 transition-all max-w-[260px]"
            >
              <Calendar className="w-4 h-4 text-accent-amber shrink-0" />
              <span className="truncate">
                {selectedCycle
                  ? `${
                      selectedCycle.status === 'ACTIVE' ||
                      selectedCycle.status === 'PAUSED'
                        ? '● LIVE: '
                        : ''
                    }${selectedCycle.label}`
                  : 'Select 24h Cycle'}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                  cycleMenuOpen ? 'rotate-180 text-accent-amber' : ''
                }`}
              />
            </button>

            <ObsidianDropdown
              open={cycleMenuOpen}
              onClose={() => setCycleMenuOpen(false)}
              anchorRef={cycleBtnRef}
              title="24-Hour Cycles • Drag to Move"
              widthClass="w-80"
            >
              <div className="space-y-1">
                {filteredCycles.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">
                    No matching cycles found.
                  </p>
                ) : (
                  filteredCycles.map((c) => {
                    const isSelected = c.id === selectedCycle?.id;
                    const isLive = c.status === 'ACTIVE' || c.status === 'PAUSED';
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedCycleId(c.id);
                          setCycleMenuOpen(false);
                        }}
                        className={`w-full text-left px-3 py-2 rounded-xl border transition-all ${
                          isSelected
                            ? 'bg-accent-amber/15 border-accent-amber/45 text-white'
                            : 'border-transparent hover:bg-white/10 text-slate-300'
                        }`}
                      >
                        <div className="text-xs font-semibold flex items-center justify-between gap-2">
                          <span className="truncate">
                            {isLive ? '● LIVE: ' : ''}
                            {c.label}
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/10 shrink-0">
                            {c.status}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </ObsidianDropdown>
          </div>
        </div>
      </div>

      {/* 3-View Animated Tab Switcher */}
      <div className="inline-flex p-1 rounded-2xl obsidian-glass border border-white/10">
        {(
          [
            { id: 'graphs', label: 'A. Graphs View' },
            { id: 'reports', label: 'B. Reports View (.md)' },
            { id: 'assets', label: 'C. Images & Notes' },
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`relative px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
                active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {active && (
                <motion.div
                  layoutId="analytics-tab-pill"
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  className="absolute inset-0 rounded-xl bg-gradient-to-r from-accent-amber/25 to-accent-indigo/25 border border-accent-amber/40"
                />
              )}
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* VIEW A: GRAPHS VIEW */}
      {tab === 'graphs' && (
        <div className="space-y-6">
          {!selectedCycle ? (
            <TiltCard className="p-8 text-center text-sm text-slate-400">
              Start a 24-hour cycle in Overview to view live timeline analytics.
            </TiltCard>
          ) : (
            <>
              {/* KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <TiltCard className="p-4 spotlight-amber">
                  <div className="text-[11px] uppercase tracking-wider text-slate-300">
                    Total Logged Focus
                  </div>
                  <div className="font-mono text-2xl font-bold text-white mt-1">
                    {formatSecondsReadable(graphStats.totalActualSec)}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">
                    of {formatMinutesReadable(graphStats.totalPlannedMin)} planned
                  </div>
                </TiltCard>

                <TiltCard className="p-4 spotlight-cyan">
                  <div className="text-[11px] uppercase tracking-wider text-slate-300">
                    Automated Timer
                  </div>
                  <div className="font-mono text-2xl font-bold text-accent-cyan mt-1">
                    {formatSecondsReadable(graphStats.autoSec)}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">
                    Heartbeat verified
                  </div>
                </TiltCard>

                <TiltCard className="p-4" glowColor="rgba(245, 158, 11, 0.16)">
                  <div className="text-[11px] uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                    Manual Sessions
                    <span className="w-2 h-2 rounded-full bg-accent-amber" />
                  </div>
                  <div className="font-mono text-2xl font-bold text-accent-amber mt-1">
                    {formatSecondsReadable(graphStats.manualSec)}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">
                    Amber hatched integrity tag
                  </div>
                </TiltCard>

                <TiltCard className="p-4 flex flex-col justify-between">
                  <div className="text-[11px] uppercase tracking-wider text-slate-300">
                    Missed Timer?
                  </div>
                  <MagneticButton
                    variant="amber"
                    className="mt-2 w-full text-xs py-2 rounded-full"
                    onClick={openManualModal}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Log Manual Session
                  </MagneticButton>
                </TiltCard>
              </div>

              {/* Unit Clarity Legend Banner (h & m) */}
              <div className="obsidian-glass rounded-2xl px-4 py-3 border border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-2 text-slate-200">
                    <span className="px-2 py-0.5 rounded-md bg-accent-cyan/15 border border-accent-cyan/35 font-mono font-bold text-accent-cyan">
                      h
                    </span>
                    <span>
                      <strong>Hours elapsed</strong> into your 24-hour cycle (0h Start → 24h End)
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-2 text-slate-200">
                    <span className="px-2 py-0.5 rounded-md bg-accent-amber/15 border border-accent-amber/35 font-mono font-bold text-accent-amber">
                      m
                    </span>
                    <span>
                      <strong>Minutes</strong> of focus time (e.g. 120m = 2h 00m)
                    </span>
                  </span>
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  Each task P1–P{selectedCycle.tasks.length} has its own signature color
                </span>
              </div>

              {/* Editorial Multi-Color Breakdown Row (Reference Image 2: Donuts + Task Progress Bars) */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                <TiltCard className="xl:col-span-5 p-5 sm:p-6" disableTilt>
                  <h2 className="text-base font-bold text-white">
                    Category Allocation & Usage Mode
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5 mb-4">
                    Left: Planned split by domain • Right: Automated vs. Manual vs. Remaining
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 h-auto sm:h-60">
                    {/* Left Donut: Domain Share */}
                    <div className="relative h-56 sm:h-full flex flex-col items-center justify-center rounded-2xl bg-white/[0.02] border border-white/[0.06] p-2">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={graphStats.categoryShare}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={46}
                            outerRadius={70}
                            paddingAngle={5}
                            cornerRadius={8}
                            stroke="none"
                            activeIndex={activeDomainSlice}
                            activeShape={renderActivePieSlice}
                            onMouseEnter={(_, idx) => setActiveDomainSlice(idx)}
                            onMouseLeave={() => setActiveDomainSlice(undefined)}
                            animationDuration={750}
                          >
                            {graphStats.categoryShare.map((entry) => (
                              <Cell key={entry.name} fill={entry.color} />
                            ))}
                          </Pie>
                          <RechartsTooltip
                            content={
                              <CustomPieTooltip total={graphStats.totalPlannedMin} />
                            }
                          />
                        </PieChart>
                      </ResponsiveContainer>
                      {/* Center Telemetry Readout */}
                      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-5">
                        <span className="text-[10px] font-mono uppercase text-slate-400">
                          Planned
                        </span>
                        <span className="text-sm font-mono font-bold text-white">
                          {formatMinutesReadable(graphStats.totalPlannedMin)}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-300 mt-1">
                        Domain Share
                      </span>
                    </div>

                    {/* Right Donut: Usage Mode Breakdown */}
                    <div className="relative h-56 sm:h-full flex flex-col items-center justify-center rounded-2xl bg-white/[0.02] border border-white/[0.06] p-2">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={graphStats.usageShare}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={46}
                            outerRadius={70}
                            paddingAngle={5}
                            cornerRadius={8}
                            stroke="none"
                            activeIndex={activeUsageSlice}
                            activeShape={renderActivePieSlice}
                            onMouseEnter={(_, idx) => setActiveUsageSlice(idx)}
                            onMouseLeave={() => setActiveUsageSlice(undefined)}
                            animationDuration={750}
                          >
                            {graphStats.usageShare.map((entry) => (
                              <Cell key={entry.name} fill={entry.color} />
                            ))}
                          </Pie>
                          <RechartsTooltip
                            content={
                              <CustomPieTooltip
                                total={Math.max(
                                  graphStats.totalPlannedMin,
                                  Math.round(graphStats.totalActualSec / 60)
                                )}
                              />
                            }
                          />
                        </PieChart>
                      </ResponsiveContainer>
                      {/* Center Telemetry Readout */}
                      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-5">
                        <span className="text-[10px] font-mono uppercase text-slate-400">
                          Logged
                        </span>
                        <span className="text-sm font-mono font-bold text-accent-cyan">
                          {formatSecondsReadable(graphStats.totalActualSec)}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-300 mt-1">
                        Usage Breakdown
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap justify-center gap-3 mt-4 text-[11px]">
                    {graphStats.categoryShare.map((c) => (
                      <span
                        key={c.name}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/10 text-slate-200"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: c.color }}
                        />
                        {c.name} ({formatMinutesReadable(c.value)})
                      </span>
                    ))}
                  </div>
                </TiltCard>

                {/* Horizontal Color-Coded Task Progress Bars (Reference Image 2 Top-Left) */}
                <TiltCard className="xl:col-span-7 p-5 sm:p-6" disableTilt>
                  <h2 className="text-base font-bold text-white">
                    Per-Task Color Progress & Completion
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5 mb-4">
                    Distinct color per priority task showing logged minutes (m) vs. target hours (h)
                  </p>
                  <div className="space-y-3.5">
                    {graphStats.chartData.map((row) => (
                      <div key={row.name} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: row.color }}
                            />
                            <span className="font-mono font-bold text-white">
                              {row.name}
                            </span>
                            <span className="text-slate-200 truncate">
                              {row.fullName}
                            </span>
                          </div>
                          <span className="font-mono text-slate-300 shrink-0">
                            {formatMinutesReadable(row.totalLoggedMin)} /{' '}
                            {formatMinutesReadable(row.Planned)} ({row.pct}%)
                          </span>
                        </div>
                        <div className="h-2.5 rounded-full bg-white/[0.06] overflow-hidden flex">
                          <div
                            className="h-full transition-all duration-500"
                            style={{
                              width: `${
                                row.Planned > 0
                                  ? Math.min(100, (row.Automated / row.Planned) * 100)
                                  : 0
                              }%`,
                              backgroundColor: row.color,
                            }}
                          />
                          {row.Manual > 0 && (
                            <div
                              className="h-full bg-accent-amber"
                              style={{
                                width: `${
                                  row.Planned > 0
                                    ? Math.min(100, (row.Manual / row.Planned) * 100)
                                    : 0
                                }%`,
                              }}
                            />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </TiltCard>
              </div>

              {/* Chronological Gantt / Timeline Chart */}
              <TiltCard className="p-5 sm:p-6 overflow-visible" disableTilt>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      24-Hour Chronological Timeline (Gantt)
                    </h2>
                    <p className="text-xs text-slate-400">
                      Maps exact task blocks &amp; break gaps across{' '}
                      {formatDateTimeReadable(selectedCycle.startedAtMs)} →{' '}
                      {formatDateTimeReadable(selectedCycle.endsAtMs)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 text-slate-300">
                      <span className="w-3 h-3 rounded bg-accent-cyan/75 border border-accent-cyan" />
                      Automated (Task Color)
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-accent-amber">
                      <span className="w-3 h-3 rounded amber-hatch-bg border border-accent-amber" />
                      Manual (Reason Tooltip)
                    </span>
                  </div>
                </div>

                {/* Live Animated Hover Inspector Bar */}
                <div className="min-h-[38px] mb-3 flex items-center">
                  <AnimatePresence>
                    {hoveredGantt ? (
                      <motion.div
                        key={hoveredGantt.id}
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.16 }}
                        className="w-full rounded-xl bg-white/[0.06] border border-white/15 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{
                              backgroundColor: hoveredGantt.manual
                                ? '#F59E0B'
                                : hoveredGantt.color,
                            }}
                          />
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                              hoveredGantt.manual
                                ? 'bg-accent-amber/20 text-accent-amber border border-accent-amber/40'
                                : 'bg-accent-cyan/15 text-accent-cyan border border-accent-cyan/35'
                            }`}
                          >
                            {hoveredGantt.manual
                              ? 'MANUAL ENTRY'
                              : hoveredGantt.isLive
                                ? 'LIVE TIMER'
                                : 'AUTOMATED'}
                          </span>
                          <span className="font-semibold text-white truncate">
                            {hoveredGantt.taskName}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-200">
                          <span>
                            {formatTimestampShort(hoveredGantt.startTimeMs)} →{' '}
                            {hoveredGantt.isLive
                              ? 'Running'
                              : formatTimestampShort(hoveredGantt.endTimeMs)}
                          </span>
                          <span className="text-accent-cyan font-bold">
                            {formatSecondsReadable(hoveredGantt.durationSeconds)}
                          </span>
                          {hoveredGantt.reason && (
                            <span className="text-amber-300">
                              Reason: {hoveredGantt.reason}
                            </span>
                          )}
                        </div>
                      </motion.div>
                    ) : (
                      <motion.div
                        key="idle-hint"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="text-[11px] font-mono text-slate-500 px-1"
                      >
                        Hover any timeline block below to inspect exact start/end timestamps, duration, and manual reasons.
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Time Ruler with Wall-Clock Alignment */}
                <div className="relative h-8 mb-2 select-none">
                  {[0, 6, 12, 18, 24].map((h) => {
                    const pct = (h / 24) * 100;
                    const tickMs = selectedCycle.startedAtMs + h * 3600 * 1000;
                    const alignCls =
                      h === 0
                        ? 'left-0 translate-x-0 text-left'
                        : h === 24
                          ? 'right-0 translate-x-0 text-right'
                          : '-translate-x-1/2 text-center';
                    return (
                      <div
                        key={h}
                        style={h === 24 ? undefined : { left: `${pct}%` }}
                        className={`absolute top-0 ${alignCls}`}
                      >
                        <div className="text-[10px] font-mono font-semibold text-slate-300">
                          {h === 0 ? '0h (Start)' : h === 24 ? '24h (End)' : `+${h}h`}
                        </div>
                        <div className="text-[9px] font-mono text-slate-500">
                          {formatTimestampShort(tickMs)}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Gantt Tracks Container with Vertical Hour Guides & Live Playhead */}
                <div className="relative space-y-3.5 pt-1">
                  {/* Vertical Dashed Hour Guide Lines (6h, 12h, 18h) */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                  >
                    {[25, 50, 75].map((pct) => (
                      <div
                        key={pct}
                        style={{ left: `${pct}%` }}
                        className="absolute top-0 bottom-0 border-l border-dashed border-white/[0.08]"
                      />
                    ))}

                    {/* Live "NOW" Playhead when within the 24h window */}
                    {nowMs >= selectedCycle.startedAtMs &&
                      nowMs <= selectedCycle.endsAtMs && (
                        <div
                          style={{
                            left: `${Math.min(
                              100,
                              Math.max(
                                0,
                                ((nowMs - selectedCycle.startedAtMs) /
                                  TWENTY_FOUR_HOURS_MS) *
                                  100
                              )
                            )}%`,
                          }}
                          className="absolute -top-2 bottom-0 z-20 border-l-2 border-accent-cyan/70 shadow-[0_0_12px_rgba(0,240,255,0.6)]"
                        >
                          <span className="absolute -top-3.5 -translate-x-1/2 px-1.5 py-0.5 rounded bg-accent-cyan text-[#07090F] text-[8px] font-mono font-extrabold tracking-wider">
                            NOW
                          </span>
                        </div>
                      )}
                  </div>

                  {[...selectedCycle.tasks]
                    .sort((a, b) => a.priority - b.priority)
                    .map((task, idx) => {
                      const taskColor = TASK_COLORS[idx % TASK_COLORS.length];
                      const taskSessions = selectedSessions.filter(
                        (s) => s.taskId === task.id
                      );
                      const liveExtra =
                        task.status === 'ACTIVE' && task.startedAtMs
                          ? Math.max(
                              0,
                              Math.floor((nowMs - task.startedAtMs) / 1000)
                            )
                          : 0;
                      const taskLiveTotal = task.actualSeconds + liveExtra;

                      return (
                        <div key={task.id} className="relative z-10 space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-slate-200 truncate pr-2 flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{
                                  backgroundColor: taskColor,
                                  boxShadow: `0 0 8px ${taskColor}88`,
                                }}
                              />
                              <span className="font-mono font-bold text-white">
                                P{task.priority}
                              </span>
                              <span className="truncate">{task.name}</span>
                            </span>
                            <span className="font-mono text-slate-300 shrink-0">
                              {formatSecondsReadable(taskLiveTotal)} /{' '}
                              {formatMinutesReadable(task.plannedMinutes)}
                            </span>
                          </div>

                          <div className="relative h-8 rounded-xl bg-white/[0.035] border border-white/10">
                            {taskSessions.map((sess) => {
                              const isLive = sess.endTimeMs === null;
                              const effectiveEnd = sess.endTimeMs ?? nowMs;
                              const durSec = Math.max(
                                1,
                                Math.floor((effectiveEnd - sess.startTimeMs) / 1000)
                              );
                              const leftPct = Math.max(
                                0,
                                Math.min(
                                  98.5,
                                  ((sess.startTimeMs - selectedCycle.startedAtMs) /
                                    TWENTY_FOUR_HOURS_MS) *
                                    100
                                )
                              );
                              const widthPct = Math.max(
                                1.1,
                                Math.min(
                                  100 - leftPct,
                                  ((effectiveEnd - sess.startTimeMs) /
                                    TWENTY_FOUR_HOURS_MS) *
                                    100
                                )
                              );
                              const isHovered = hoveredGantt?.id === sess.id;

                              return (
                                <motion.div
                                  key={sess.id}
                                  initial={{ scaleX: 0, opacity: 0 }}
                                  animate={{ scaleX: 1, opacity: 1 }}
                                  transition={{
                                    type: 'spring',
                                    stiffness: 320,
                                    damping: 26,
                                  }}
                                  onMouseEnter={() =>
                                    setHoveredGantt({
                                      id: sess.id,
                                      taskName: `P${task.priority} • ${task.name}`,
                                      color: taskColor,
                                      manual: sess.manual,
                                      reason: sess.reason,
                                      startTimeMs: sess.startTimeMs,
                                      endTimeMs: effectiveEnd,
                                      durationSeconds: durSec,
                                      isLive,
                                      leftPct,
                                    })
                                  }
                                  onMouseLeave={() =>
                                    setHoveredGantt((cur) =>
                                      cur?.id === sess.id ? null : cur
                                    )
                                  }
                                  style={{
                                    left: `${leftPct}%`,
                                    width: `${widthPct}%`,
                                    minWidth: '12px',
                                    transformOrigin: 'left center',
                                    backgroundColor: sess.manual
                                      ? undefined
                                      : taskColor,
                                    borderColor: sess.manual
                                      ? '#F59E0B'
                                      : taskColor,
                                    boxShadow: isHovered
                                      ? `0 0 18px ${
                                          sess.manual ? '#F59E0B' : taskColor
                                        }`
                                      : `0 0 10px ${
                                          sess.manual ? '#F59E0B44' : `${taskColor}55`
                                        }`,
                                  }}
                                  className={`absolute top-1 bottom-1 rounded-lg cursor-pointer border transition-transform duration-150 ${
                                    isHovered ? 'scale-y-115 z-30' : 'z-10'
                                  } ${
                                    sess.manual
                                      ? 'amber-hatch-bg'
                                      : 'opacity-90'
                                  } ${isLive ? 'animate-pulse' : ''}`}
                                />
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </TiltCard>

              {/* Dual Chart Row: Layered Wave+Trend (Reference Image 2) + Multi-Color Task Bars */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <TiltCard className="p-5 sm:p-6" disableTilt>
                  <h2 className="text-base font-bold text-white mb-1">
                    24-Hour Focus Wave & Cumulative Pace
                  </h2>
                  <p className="text-xs text-slate-400 mb-4">
                    X-axis: Hours elapsed (0h → 24h) • Y-axis: Minutes (m) logged per hour & cumulative total
                  </p>
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={graphStats.waveData}>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="rgba(255,255,255,0.06)"
                        />
                        <XAxis
                          dataKey="hour"
                          stroke="#94a3b8"
                          fontSize={11}
                          interval={2}
                        />
                        <YAxis stroke="#94a3b8" fontSize={11} unit="m" />
                        <RechartsTooltip
                          cursor={{ fill: 'rgba(255, 255, 255, 0.05)' }}
                          content={<CustomWaveTooltip />}
                        />
                        <Legend
                          wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                        />
                        <Bar
                          isAnimationActive={false}
                          dataKey="AutoMins"
                          name="Hourly Auto (m)"
                          stackId="hr"
                          fill="#00F0FF"
                          radius={[3, 3, 0, 0]}
                        />
                        <Bar
                          isAnimationActive={false}
                          dataKey="ManualMins"
                          name="Hourly Manual (m)"
                          stackId="hr"
                          fill="#F59E0B"
                          radius={[3, 3, 0, 0]}
                        />
                        <Line
                          isAnimationActive={false}
                          type="monotone"
                          dataKey="Cumulative"
                          name="Total Cumulative (m)"
                          stroke="#FB7185"
                          strokeWidth={2.5}
                          dot={{ r: 3, fill: '#FB7185' }}
                        />
                        <Line
                          isAnimationActive={false}
                          type="monotone"
                          dataKey="TargetPace"
                          name="Target Pace (m)"
                          stroke="#94A3B8"
                          strokeDasharray="5 5"
                          strokeWidth={1.6}
                          dot={false}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </TiltCard>

                <TiltCard className="p-5 sm:p-6" disableTilt>
                  <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
                    <div>
                      <h2 className="text-base font-bold text-white mb-1">
                        Task Span: Planned vs. Actual (Color-Coded)
                      </h2>
                      <p className="text-xs text-slate-400">
                        Each task has its own color for Planned (soft) & Automated (bright), stacked with Manual (Amber).
                      </p>
                    </div>
                  </div>
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={graphStats.chartData}>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="rgba(255,255,255,0.08)"
                        />
                        <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
                        <YAxis stroke="#94a3b8" fontSize={12} unit="m" />
                        <RechartsTooltip
                          cursor={{ fill: 'rgba(255, 255, 255, 0.04)', radius: 8 }}
                          content={<CustomTaskBarTooltip />}
                        />
                        <Legend
                          wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                        />
                        <Bar
                          isAnimationActive={false}
                          dataKey="Planned"
                          name="Planned Target (m)"
                          fill="#818CF8"
                          radius={[6, 6, 0, 0]}
                        >
                          {graphStats.chartData.map((entry) => (
                            <Cell
                              key={`plan-${entry.name}`}
                              fill={entry.color}
                              fillOpacity={0.35}
                              stroke={entry.color}
                              strokeWidth={1.5}
                            />
                          ))}
                        </Bar>
                        <Bar
                          isAnimationActive={false}
                          dataKey="Automated"
                          name="Automated Logged (m)"
                          fill="#00F0FF"
                          stackId="actual"
                        >
                          {graphStats.chartData.map((entry) => (
                            <Cell key={`auto-${entry.name}`} fill={entry.color} />
                          ))}
                        </Bar>
                        <Bar
                          isAnimationActive={false}
                          dataKey="Manual"
                          name="Manual Logged (m)"
                          stackId="actual"
                          fill="#F59E0B"
                          radius={[6, 6, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </TiltCard>
              </div>
            </>
          )}
        </div>
      )}

      {/* VIEW B: REPORTS VIEW */}
      {tab === 'reports' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-7 space-y-4">
            <TiltCard className="p-5 sm:p-6" disableTilt>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-lg font-bold text-white flex items-center gap-2">
                    <FileText className="w-5 h-5 text-accent-cyan" />
                    Cycle Markdown Report
                    {selectedReport?.locked && (
                      <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-accent-emerald/20 text-accent-emerald border border-accent-emerald/35">
                        <Lock className="w-3 h-3" />
                        Locked
                      </span>
                    )}
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {selectedReport?.locked
                      ? 'Cycle finished — report is permanently locked and ready for Gemini archival.'
                      : 'Live editable during the active 24h cycle. Never auto-exports before completion.'}
                  </p>
                </div>

                {selectedCycle && !selectedReport?.locked && (
                  <MagneticButton
                    variant="amber"
                    className="text-xs px-3 py-2"
                    onClick={openManualModal}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    Forgot to Turn On Timer?
                  </MagneticButton>
                )}
              </div>

              {selectedCycle && (
                <div className="space-y-5">
                  {/* Task-by-Task Divided Markdown Entry Cards */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono uppercase tracking-wider text-accent-cyan">
                        Task-by-Task Markdown Sections ({selectedCycle.tasks.length} tasks)
                      </span>
                      <span className="text-[11px] text-slate-400">
                        Each task renders as its own ### section in report.md
                      </span>
                    </div>

                    {selectedCycle.tasks.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No tasks in this cycle yet.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {[...selectedCycle.tasks]
                          .sort((a, b) => a.priority - b.priority)
                          .map((task) => {
                            const draft = taskDrafts[task.id] || {
                              summary: '',
                              blockers: '',
                            };
                            return (
                              <div
                                key={task.id}
                                className="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5 space-y-2.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-white/10 text-accent-cyan">
                                      P{task.priority}
                                    </span>
                                    <span className="text-sm font-bold text-white truncate">
                                      {task.name}
                                    </span>
                                    <span className="text-[10px] px-2 py-0.5 rounded bg-white/5 text-slate-300">
                                      {task.category}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono text-slate-400">
                                    <span>
                                      {formatSecondsReadable(task.actualSeconds)} /{' '}
                                      {formatMinutesReadable(task.plannedMinutes)}
                                    </span>
                                    {!selectedReport?.locked && (
                                      <button
                                        type="button"
                                        disabled={savingTaskId === task.id}
                                        onClick={() =>
                                          void handleSaveSingleTaskReport(task.id)
                                        }
                                        className="px-2.5 py-1 rounded-lg bg-accent-cyan/15 hover:bg-accent-cyan/30 border border-accent-cyan/40 text-[11px] font-semibold text-accent-cyan disabled:opacity-50"
                                      >
                                        {savingTaskId === task.id
                                          ? 'Saving...'
                                          : 'Save Task .md'}
                                      </button>
                                    )}
                                  </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                  <textarea
                                    rows={2}
                                    disabled={Boolean(selectedReport?.locked)}
                                    value={draft.summary}
                                    onChange={(e) => {
                                      dirtyReportDraftRef.current = true;
                                      setTaskDrafts((prev) => ({
                                        ...prev,
                                        [task.id]: {
                                          ...(prev[task.id] || {
                                            summary: '',
                                            blockers: '',
                                          }),
                                          summary: e.target.value,
                                        },
                                      }));
                                    }}
                                    placeholder={`Accomplishments / notes for P${task.priority} (${task.name})...`}
                                    className="w-full rounded-xl bg-black/45 border border-white/10 px-3 py-2 text-xs text-white disabled:opacity-60 focus:outline-none focus:border-accent-cyan/50"
                                  />
                                  <input
                                    type="text"
                                    disabled={Boolean(selectedReport?.locked)}
                                    value={draft.blockers}
                                    onChange={(e) => {
                                      dirtyReportDraftRef.current = true;
                                      setTaskDrafts((prev) => ({
                                        ...prev,
                                        [task.id]: {
                                          ...(prev[task.id] || {
                                            summary: '',
                                            blockers: '',
                                          }),
                                          blockers: e.target.value,
                                        },
                                      }));
                                    }}
                                    placeholder={`Blockers or doubts in ${task.name} (optional)...`}
                                    className="w-full rounded-xl bg-black/45 border border-white/10 px-3 py-2 text-xs text-white disabled:opacity-60 focus:outline-none focus:border-accent-amber/50"
                                  />
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    )}
                  </div>

                  {/* Consolidated Overall Cycle Notes */}
                  <div className="pt-3 border-t border-white/10 space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Key Wins &amp; Breakthroughs (Overall Cycle)
                      </label>
                      <textarea
                        rows={2}
                        disabled={Boolean(selectedReport?.locked)}
                        value={wins}
                        onChange={(e) => {
                          dirtyReportDraftRef.current = true;
                          setWins(e.target.value);
                        }}
                        placeholder="What concepts clicked or PRs shipped in this 24h cycle?"
                        className="w-full rounded-xl bg-black/40 border border-white/10 px-3.5 py-2 text-sm text-white disabled:opacity-60 focus:outline-none focus:border-accent-cyan/50"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Blockers &amp; Friction Points
                      </label>
                      <textarea
                        rows={2}
                        disabled={Boolean(selectedReport?.locked)}
                        value={blockers}
                        onChange={(e) => {
                          dirtyReportDraftRef.current = true;
                          setBlockers(e.target.value);
                        }}
                        placeholder="Where did you get stuck or lose focus?"
                        className="w-full rounded-xl bg-black/40 border border-white/10 px-3.5 py-2 text-sm text-white disabled:opacity-60 focus:outline-none focus:border-accent-cyan/50"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Next Cycle Focus
                      </label>
                      <input
                        type="text"
                        disabled={Boolean(selectedReport?.locked)}
                        value={nextFocus}
                        onChange={(e) => {
                          dirtyReportDraftRef.current = true;
                          setNextFocus(e.target.value);
                        }}
                        placeholder="Top priority for the next 24-hour cycle"
                        className="w-full rounded-xl bg-black/40 border border-white/10 px-3.5 py-2 text-sm text-white disabled:opacity-60 focus:outline-none focus:border-accent-cyan/50"
                      />
                    </div>
                  </div>

                  {/* Paste / Upload Reference Photos & PDFs for Gemini (Live & Locked Archive Reports) */}
                  <div
                    onPaste={(e) => {
                      const items = e.clipboardData?.files;
                      if (items && items.length > 0) {
                        e.preventDefault();
                        void handleUploadOrPasteReportFiles(items);
                      }
                    }}
                    tabIndex={0}
                    className="rounded-2xl bg-white/[0.03] border border-dashed border-accent-cyan/35 p-4 space-y-3 focus:outline-none focus:border-accent-cyan"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <ClipboardPaste className="w-4 h-4 text-accent-cyan" />
                          Reference Photos &amp; PDFs for Gemini
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Click here &amp; press <strong className="text-slate-200">Ctrl+V</strong> to paste from WhatsApp/Snipping Tool, or upload from Phone Gallery / PDFs — works on both live and past locked reports.
                        </p>
                      </div>

                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-accent-cyan/15 hover:bg-accent-cyan/25 border border-accent-cyan/40 text-xs font-semibold text-accent-cyan cursor-pointer shrink-0">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{reportMediaUploading ? 'Attaching...' : '+ Add Photo / PDF'}</span>
                        <input
                          type="file"
                          multiple
                          accept="image/*,application/pdf"
                          className="sr-only"
                          onChange={(e) => {
                            if (e.target.files && e.target.files.length > 0) {
                              void handleUploadOrPasteReportFiles(e.target.files);
                            }
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>

                    {(selectedReport?.reportAttachments || []).length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {(selectedReport?.reportAttachments || []).map((att) => (
                          <ReportAttachmentCard
                            key={att.id}
                            att={att}
                            onDelete={() =>
                              void removeMediaFromReport(selectedCycle.id, att.id)
                            }
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    {!selectedReport?.locked && (
                      <MagneticButton
                        variant="primary"
                        disabled={savingAllDrafts}
                        onClick={() => void handleSaveAllTaskAndCycleNotes()}
                      >
                        {savingAllDrafts ? 'Saving...' : 'Save All Tasks & Draft Notes'}
                      </MagneticButton>
                    )}

                    {selectedReport && (
                      <>
                        <MagneticButton
                          variant="ghost"
                          onClick={async () => {
                            const ok = await copyMarkdownToClipboard(
                              selectedReport.markdownContent
                            );
                            pushToast({
                              type: ok ? 'success' : 'error',
                              title: ok
                                ? 'Markdown copied to clipboard'
                                : 'Clipboard copy failed',
                            });
                          }}
                        >
                          <Copy className="w-4 h-4" />
                          Copy .md
                        </MagneticButton>
                        <MagneticButton
                          variant="ghost"
                          onClick={() =>
                            downloadMarkdownFile(
                              `cycle-${selectedCycle.dateKey}.md`,
                              selectedReport.markdownContent
                            )
                          }
                        >
                          <Download className="w-4 h-4" />
                          Download .md
                        </MagneticButton>
                        <MagneticButton
                          variant="emerald"
                          onClick={async () => {
                            const promptText = buildGeminiReadyPrompt(selectedReport);
                            await copyMarkdownToClipboard(promptText);
                            window.open(
                              buildGeminiPrefillUrl(
                                settings.geminiChatUrl || 'https://gemini.google.com/app',
                                promptText
                              ),
                              '_blank',
                              'noopener,noreferrer'
                            );
                            const imgCount = (
                              selectedReport.reportAttachments || []
                            ).filter((a) => a.fileType === 'image').length;
                            pushToast({
                              type: 'success',
                              title: 'Full .md Report Copied & Gemini Opened!',
                              description:
                                imgCount > 0
                                  ? `Paste your .md text (Ctrl+V), then click Copy Photo above to paste your ${imgCount} image(s) into Gemini too!`
                                  : 'Gemini Chat opened — press Ctrl+V (or Paste) to drop the complete Markdown report.',
                            });
                          }}
                        >
                          <ExternalLink className="w-4 h-4" />
                          Copy .md &amp; Open Gemini
                        </MagneticButton>
                        {selectedCycle.status !== 'ACTIVE' &&
                          selectedCycle.status !== 'PAUSED' && (
                            <MagneticButton
                              variant="cyan"
                              onClick={() =>
                                void exportReportToGemini(selectedCycle.id)
                              }
                            >
                              <Sparkles className="w-4 h-4" />
                              Lock &amp; Auto-Export
                            </MagneticButton>
                          )}
                      </>
                    )}
                  </div>
                </div>
              )}
            </TiltCard>

            {selectedReport && (
              <TiltCard className="p-5" disableTilt>
                <div className="text-xs font-mono uppercase tracking-widest text-slate-400 mb-3">
                  Compiled Markdown Preview
                </div>
                <pre className="rounded-xl bg-black/50 border border-white/10 p-4 text-xs font-mono text-slate-300 overflow-x-auto max-h-96 whitespace-pre-wrap">
                  {selectedReport.markdownContent}
                </pre>
              </TiltCard>
            )}
          </div>

          <div className="xl:col-span-5 space-y-4">
            <TiltCard className="p-5" disableTilt>
              <h3 className="text-base font-bold text-white mb-3">
                Markdown Report Archive ({reports.length})
              </h3>
              <div className="relative mb-4">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={reportSearch}
                  onChange={(e) => setReportSearch(e.target.value)}
                  placeholder="Search reports by date, task, or keyword..."
                  className="w-full rounded-xl bg-black/40 border border-white/10 pl-9 pr-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-accent-cyan/40"
                />
              </div>

              <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
                {filteredArchiveReports.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">
                    No matching reports found.
                  </p>
                ) : (
                  filteredArchiveReports.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelectedCycleId(r.cycleId)}
                      className={`w-full text-left rounded-xl p-3.5 border transition-colors ${
                        r.cycleId === selectedCycle?.id
                          ? 'bg-accent-cyan/10 border-accent-cyan/40'
                          : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white truncate">
                          {r.cycleLabel}
                        </span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/10 text-slate-300">
                          {r.locked ? 'LOCKED' : 'LIVE DRAFT'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1 flex items-center justify-between">
                        <span>{r.cycleStatus}</span>
                        <span>
                          {r.exportedToGemini ? 'Exported to Gemini ✓' : 'Pending Export'}
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </TiltCard>
          </div>
        </div>
      )}

      {/* VIEW C: IMAGES & NOTES */}
      {tab === 'assets' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={assetQuery}
                  onChange={(e) => setAssetQuery(e.target.value)}
                  placeholder="Search by Title, Topic, Source, Author, or Date..."
                  className="w-full obsidian-glass rounded-xl pl-9 pr-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-accent-cyan/40"
                />
              </div>

              <button
                type="button"
                onClick={() => setAssetScopeAll((v) => !v)}
                className="obsidian-glass rounded-xl px-3.5 py-2.5 text-xs font-medium text-slate-300 hover:text-white"
              >
                Scope: {assetScopeAll ? 'All Past Cycles' : 'Selected Cycle Only'}
              </button>
            </div>

            <MagneticButton
              variant="cyan"
              disabled={!selectedCycle}
              onClick={() => {
                setAssetTaskId(selectedCycle?.tasks[0]?.id || '');
                setUploadOpen(true);
              }}
            >
              <Upload className="w-4 h-4" />
              Upload Screenshot / PDF
            </MagneticButton>
          </div>

          {filteredAssets.length === 0 ? (
            <TiltCard className="p-10 text-center">
              <ImageIcon className="w-10 h-10 text-slate-500 mx-auto mb-3" />
              <p className="text-sm text-slate-300">
                No visual evidence or PDFs match your filter yet.
              </p>
            </TiltCard>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredAssets.map((asset) => (
                <TiltCard key={asset.id} className="p-4 flex flex-col justify-between">
                  <div>
                    <div
                      onClick={() => setPreviewAsset(asset)}
                      className="cursor-pointer h-40 rounded-xl bg-black/50 border border-white/10 overflow-hidden mb-3 flex items-center justify-center group"
                    >
                      {asset.fileType === 'image' ? (
                        <ResolvedImg
                          src={asset.fileUrl}
                          alt={asset.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="text-center p-4">
                          <FileText className="w-10 h-10 text-accent-amber mx-auto mb-2" />
                          <span className="text-xs font-mono text-slate-300 block truncate max-w-[200px]">
                            {asset.fileName}
                          </span>
                          <span className="text-[10px] text-accent-cyan">
                            Click to preview PDF
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
                      <span>{asset.dateKey}</span>
                      <span className="px-2 py-0.5 rounded bg-white/5 text-accent-cyan truncate max-w-[140px]">
                        {asset.source}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-white mt-1.5 truncate">
                      {asset.title}
                    </h3>
                    <p className="text-xs text-slate-400 truncate">
                      Topic: {asset.topicTitle}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1 truncate">
                      Task: {asset.taskName}
                    </p>
                    {asset.authorName && (
                      <div className="text-[11px] text-slate-400 mt-1 truncate">
                        Author:{' '}
                        {asset.authorLink ? (
                          <button
                            type="button"
                            onClick={() => openExternalInBrowser(asset.authorLink!)}
                            className="text-accent-cyan hover:underline inline-flex items-center gap-0.5"
                          >
                            {asset.authorName}
                            <ExternalLink className="w-2.5 h-2.5" />
                          </button>
                        ) : (
                          asset.authorName
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-3 mt-3 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => setPreviewAsset(asset)}
                      className="text-xs font-medium text-accent-cyan hover:underline"
                    >
                      Open Viewer
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteStudyAsset(asset)}
                      aria-label="Delete asset"
                      className="p-1.5 rounded-lg text-slate-500 hover:text-accent-crimson hover:bg-white/5"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </TiltCard>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Manual Session Entry Modal */}
      <ModalDrawer
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        title="Forgot to Turn On Timer — Manual Entry"
        subtitle="Logged sessions are tagged manual: true and displayed in Amber hatching on all timeline graphs."
      >
        <form onSubmit={(e) => void handleSaveManualSession(e)} className="space-y-4">
          <div className="rounded-xl bg-accent-amber/10 border border-accent-amber/35 p-3 flex items-start gap-2.5 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 text-accent-amber shrink-0 mt-0.5" />
            <span>
              Automated timer metrics remain strictly separated from manual logs for full accountability integrity.
            </span>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Task
            </label>
            <select
              required
              value={manualTaskId}
              onChange={(e) => setManualTaskId(e.target.value)}
              className="w-full rounded-xl bg-[#0D111C] border border-white/10 px-3.5 py-2.5 text-sm text-white"
            >
              {selectedCycle?.tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  P{t.priority} — {t.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Start Time
              </label>
              <input
                required
                type="datetime-local"
                value={manualStart}
                onChange={(e) => setManualStart(e.target.value)}
                className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                End Time
              </label>
              <input
                required
                type="datetime-local"
                value={manualEnd}
                onChange={(e) => setManualEnd(e.target.value)}
                className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Required Reason
            </label>
            <input
              required
              type="text"
              value={manualReason}
              onChange={(e) => setManualReason(e.target.value)}
              placeholder="e.g., Solved PYQs offline on paper notebook and forgot to press Start"
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3.5 py-2.5 text-sm text-white"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <MagneticButton variant="ghost" onClick={() => setManualOpen(false)}>
              Cancel
            </MagneticButton>
            <MagneticButton type="submit" variant="amber">
              Save Manual Session
            </MagneticButton>
          </div>
        </form>
      </ModalDrawer>

      {/* Upload Asset Modal */}
      <ModalDrawer
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload Visual Evidence or PDF"
        subtitle={`Attached to ${selectedCycle?.label || 'Selected Cycle'}`}
      >
        <form onSubmit={(e) => void handleUploadAsset(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Linked Task
            </label>
            <select
              value={assetTaskId}
              onChange={(e) => setAssetTaskId(e.target.value)}
              className="w-full rounded-xl bg-[#0D111C] border border-white/10 px-3 py-2 text-sm text-white"
            >
              {selectedCycle?.tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  P{t.priority} — {t.name}
                </option>
              ))}
              <option value="general">General Cycle Evidence</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Image / File Title *
              </label>
              <input
                required
                type="text"
                value={assetTitle}
                onChange={(e) => setAssetTitle(e.target.value)}
                placeholder="e.g., B+ Tree Split Diagram"
                className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Topic Title *
              </label>
              <input
                required
                type="text"
                value={assetTopic}
                onChange={(e) => setAssetTopic(e.target.value)}
                placeholder="e.g., DBMS Indexing"
                className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Source (Book, Site, Lecture, PYQ) *
            </label>
            <input
              required
              type="text"
              value={assetSource}
              onChange={(e) => setAssetSource(e.target.value)}
              placeholder="e.g., GATE 2021 Set-1 PYQ / Korth Ch.14"
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-sm text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Author Name (Optional)
              </label>
              <input
                type="text"
                value={assetAuthor}
                onChange={(e) => setAssetAuthor(e.target.value)}
                className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Author Link (Optional)
              </label>
              <input
                type="url"
                value={assetAuthorLink}
                onChange={(e) => setAssetAuthorLink(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Screenshot or PDF File *
            </label>
            <label className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-dashed border-white/20 hover:border-accent-cyan/50 px-4 py-3 cursor-pointer transition-all">
              <div className="flex items-center gap-2.5 min-w-0">
                <Upload className="w-4 h-4 text-accent-cyan shrink-0" />
                <span className="text-xs text-slate-200 truncate">
                  {assetFile
                    ? assetFile.name
                    : 'Click to select screenshot (PNG/JPG) or PDF'}
                </span>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-accent-cyan/15 text-[11px] font-semibold text-accent-cyan shrink-0">
                Browse
              </span>
              <input
                required
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) => setAssetFile(e.target.files?.[0] || null)}
                className="sr-only"
              />
            </label>
          </div>

          {uploading && (
            <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-accent-cyan transition-all"
                style={{ width: `${uploadPct}%` }}
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <MagneticButton variant="ghost" onClick={() => setUploadOpen(false)}>
              Cancel
            </MagneticButton>
            <MagneticButton type="submit" variant="cyan" disabled={uploading}>
              <Upload className="w-4 h-4" />
              {uploading ? `Uploading ${uploadPct}%...` : 'Upload Asset'}
            </MagneticButton>
          </div>
        </form>
      </ModalDrawer>

      {/* Lightbox / PDF Previewer Modal */}
      <ModalDrawer
        open={Boolean(previewAsset)}
        onClose={() => setPreviewAsset(null)}
        title={previewAsset?.title || ''}
        subtitle={
          previewAsset
            ? `${previewAsset.topicTitle} • Source: ${previewAsset.source}`
            : undefined
        }
        maxWidthClass="max-w-4xl"
      >
        {previewAsset && (
          <div className="space-y-3">
            {previewAsset.fileType === 'image' ? (
              <img
                src={resolvedPreviewUrl || previewAsset.fileUrl}
                alt={previewAsset.title}
                className="w-full max-h-[70vh] object-contain rounded-xl bg-black/50"
              />
            ) : (
              <iframe
                src={resolvedPreviewUrl || previewAsset.fileUrl}
                title={previewAsset.title}
                className="w-full h-[70vh] rounded-xl border border-white/10 bg-black/50"
              />
            )}
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Linked Task: {previewAsset.taskName}</span>
              <button
                type="button"
                onClick={() => {
                  const target = resolvedPreviewUrl || previewAsset.fileUrl;
                  if (previewAsset.fileType === 'pdf') {
                    openPdfInNewTab(target);
                  } else {
                    openExternalInBrowser(target);
                  }
                }}
                className="text-accent-cyan hover:underline inline-flex items-center gap-1"
              >
                Open Original in New Tab
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </ModalDrawer>
    </div>
  );
}
