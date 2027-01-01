import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion, Reorder } from 'framer-motion';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  Globe,
  GripVertical,
  HelpCircle,
  Image as ImageIcon,
  Lock,
  Plus,
  Search,
  Settings,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import { useResolvedMediaUrl } from '../hooks/useResolvedMediaUrl';
import { uploadUserFile } from '../services/storageService';
import type {
  SupplementalLink,
  UniversalVaultLink,
  VaultAttachment,
  VaultCategory,
  VaultLink,
} from '../types/models';
import { ResolvedImg } from '../components/ui/ResolvedImg';
import { TiltCard } from '../components/ui/TiltCard';
import { MagneticButton } from '../components/ui/MagneticButton';
import { ModalDrawer } from '../components/ui/ModalDrawer';
import { createId } from '../utils/uid';
import { formatDateTimeReadable } from '../utils/time';
import { openExternalInBrowser, openPdfInNewTab } from '../utils/browserOpen';

const CATEGORIES: Array<'All' | VaultCategory> = [
  'All',
  'Tech & Engineering',
  'Jobs',
  'GATE',
];

const SUPPLEMENTAL_PLATFORMS = [
  { value: 'YouTube', label: 'YouTube (YT)' },
  { value: 'LinkedIn', label: 'LinkedIn' },
  { value: 'Instagram', label: 'Insta (Instagram)' },
  { value: 'Website', label: 'Website' },
  { value: 'Newsletter', label: 'Newsletter' },
];

interface DraftVaultAttachment {
  id: string;
  fileType: 'pdf' | 'image';
  fileName: string;
  file?: File;
  localPreviewUrl?: string;
  existing?: VaultAttachment;
}

interface LightboxState {
  photos: Array<{ url: string; fileName: string }>;
  index: number;
}

const DEMO_UNIVERSAL_ENTRY: UniversalVaultLink = {
  id: 'demo-universal-gate-kit',
  submittedByUid: 'demo-operator',
  submittedByUsername: 'grind_mentor',
  title: 'DEMO: GATE CS 2027 Interactive Algorithms & OS PDF + Revision Hub',
  primaryUrl: 'https://visualgo.net/en',
  pdfFileName: 'Sample_OS_Deadlocks_Guide.pdf (Upload any PDF like this)',
  category: 'GATE',
  notes:
    'Sample Universal Vault entry showing how shared resources appear. Click this card to expand full URLs, notes, extra metadata, supplemental links, or mark it ★ Important so you never need to search again.',
  additionalData: 'Source: Standard CS Reference • Difficulty: High-Yield • Includes Visualizers',
  tags: ['demo', 'gate-cs', 'algorithms', 'os'],
  supplementalLinks: [
    {
      id: 'demo-sup-1',
      label: 'GateOverflow PYQ Archive',
      url: 'https://gateoverflow.in',
    },
  ],
  importantByUids: [],
  isDemo: true,
  dateAddedMs: Date.now() - 86400000,
  updatedAtMs: Date.now() - 86400000,
};

function inferAttachmentKind(
  explicit?: 'pdf' | 'image',
  fileName?: string,
  url?: string
): 'pdf' | 'image' {
  if (explicit === 'image' || explicit === 'pdf') return explicit;
  const probe = `${fileName || ''} ${url || ''}`.toLowerCase();
  if (
    probe.startsWith('data:image/') ||
    /\.(png|jpe?g|webp|gif|bmp|svg)(\b|$|\?)/.test(probe)
  ) {
    return 'image';
  }
  return 'pdf';
}

async function copyImageToSystemClipboard(resolvedUrl: string): Promise<boolean> {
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
      img.onerror = () => reject(new Error('Image decode failed'));
      img.src = resolvedUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width || 1;
    canvas.height = img.naturalHeight || img.height || 1;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    ctx.drawImage(img, 0, 0);

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (!pngBlob) return false;

    await navigator.clipboard.write([
      new ClipboardItem({ 'image/png': pngBlob }),
    ]);
    return true;
  } catch {
    return false;
  }
}

async function triggerFileDownload(resolvedUrl: string, fileName: string) {
  try {
    const res = await fetch(resolvedUrl);
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  } catch {
    const link = document.createElement('a');
    link.href = resolvedUrl;
    link.download = fileName;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
}

function getNormalizedAttachments(
  item: Pick<
    VaultLink,
    'attachments' | 'attachmentUrl' | 'attachmentStoragePath' | 'attachmentFileName' | 'attachmentType'
  > &
    Partial<Pick<UniversalVaultLink, 'pdfUrl' | 'pdfStoragePath' | 'pdfFileName'>>
): VaultAttachment[] {
  if (item.attachments && item.attachments.length > 0) {
    return item.attachments;
  }
  const legacyUrl = item.attachmentUrl || item.pdfUrl;
  const legacyName = item.attachmentFileName || item.pdfFileName;
  const legacyPath = item.attachmentStoragePath || item.pdfStoragePath || '';
  if (legacyUrl || legacyName) {
    return [
      {
        id: 'legacy-attachment-0',
        url: legacyUrl || '',
        storagePath: legacyPath,
        fileName:
          legacyName ||
          (item.attachmentType === 'image' ? 'Attached Photo' : 'Attached PDF'),
        fileType: inferAttachmentKind(item.attachmentType, legacyName, legacyUrl),
      },
    ];
  }
  return [];
}

function filesToDraftAttachments(fileList: FileList | null): DraftVaultAttachment[] {
  if (!fileList) return [];
  return Array.from(fileList).map((file) => {
    const isImg =
      file.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(file.name);
    return {
      id: createId('att'),
      fileType: isImg ? 'image' : 'pdf',
      fileName: file.name,
      file,
      localPreviewUrl: isImg ? URL.createObjectURL(file) : undefined,
    };
  });
}

function DraftAttachmentSequenceEditor({
  items,
  setItems,
  accent = 'cyan',
}: {
  items: DraftVaultAttachment[];
  setItems: React.Dispatch<React.SetStateAction<DraftVaultAttachment[]>>;
  accent?: 'cyan' | 'amber';
}) {
  const moveItem = (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-medium text-slate-300">
          Photos &amp; PDFs Sequence ({items.length} attached)
        </label>
        <label
          className={`inline-flex items-center gap-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-dashed px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
            accent === 'amber'
              ? 'border-amber-400/50 text-amber-200'
              : 'border-accent-cyan/45 text-accent-cyan'
          }`}
        >
          <Upload className="w-3.5 h-3.5 shrink-0" />
          <span>+ Add Photos / PDF</span>
          <input
            type="file"
            multiple
            accept="application/pdf,image/*"
            className="sr-only"
            onChange={(e) => {
              const added = filesToDraftAttachments(e.target.files);
              if (added.length > 0) {
                setItems((prev) => [...prev, ...added]);
              }
              e.target.value = '';
            }}
          />
        </label>
      </div>

      {items.length > 0 && (
        <Reorder.Group
          axis="y"
          values={items}
          onReorder={setItems}
          className="space-y-1.5 max-h-56 overflow-y-auto pr-1"
        >
          {items.map((draft, idx) => (
            <Reorder.Item
              key={draft.id}
              value={draft}
              className="flex items-center gap-2.5 rounded-xl bg-white/[0.04] border border-white/10 px-2.5 py-2 cursor-grab active:cursor-grabbing"
            >
              <GripVertical className="w-4 h-4 text-slate-500 shrink-0" />
              <span className="w-6 h-6 rounded-lg bg-accent-cyan/15 border border-accent-cyan/35 text-[11px] font-mono font-bold text-accent-cyan flex items-center justify-center shrink-0">
                #{idx + 1}
              </span>

              {draft.fileType === 'image' ? (
                draft.localPreviewUrl ? (
                  <img
                    src={draft.localPreviewUrl}
                    alt={draft.fileName}
                    className="w-10 h-10 rounded-lg object-cover border border-white/15 shrink-0"
                  />
                ) : draft.existing?.url ? (
                  <ResolvedImg
                    src={draft.existing.url}
                    alt={draft.fileName}
                    className="w-10 h-10 rounded-lg object-cover border border-white/15 shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center shrink-0">
                    <ImageIcon className="w-4 h-4 text-accent-cyan" />
                  </div>
                )
              ) : (
                <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4 text-accent-amber" />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-white truncate">
                  {draft.fileName}
                </div>
                <div className="text-[10px] font-mono text-slate-400 uppercase">
                  {draft.fileType === 'image' ? 'Photo' : 'PDF Document'}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => moveItem(idx, -1)}
                  disabled={idx === 0}
                  title="Move Earlier in Sequence"
                  className="p-1 rounded-lg bg-white/[0.05] hover:bg-white/15 disabled:opacity-30 text-slate-300"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => moveItem(idx, 1)}
                  disabled={idx === items.length - 1}
                  title="Move Later in Sequence"
                  className="p-1 rounded-lg bg-white/[0.05] hover:bg-white/15 disabled:opacity-30 text-slate-300"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setItems((prev) => prev.filter((x) => x.id !== draft.id))
                  }
                  title="Remove Attachment"
                  className="p-1 rounded-lg text-slate-400 hover:text-accent-crimson hover:bg-white/10"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </Reorder.Item>
          ))}
        </Reorder.Group>
      )}
    </div>
  );
}

function VaultAttachmentActions({
  rawUrl,
  fileName,
  attachmentType,
  title,
  sequenceLabel,
  onOpenImagePreview,
}: {
  rawUrl?: string;
  fileName?: string;
  attachmentType?: 'pdf' | 'image';
  title: string;
  sequenceLabel?: string;
  onOpenImagePreview?: (resolvedUrl: string, fileName: string) => void;
}) {
  const resolved = useResolvedMediaUrl(rawUrl);
  const { pushToast } = useToast();
  const [copied, setCopied] = useState(false);

  const kind = inferAttachmentKind(attachmentType, fileName, rawUrl);
  const targetUrl = resolved || rawUrl || '';
  const safeFileName =
    fileName || (kind === 'image' ? 'vault-photo.png' : 'vault-document.pdf');

  if (!rawUrl) {
    return (
      <div className="rounded-xl bg-white/[0.04] border border-dashed border-white/15 px-3 py-2 flex items-center gap-2 text-xs text-slate-300">
        {kind === 'image' ? (
          <ImageIcon className="w-4 h-4 text-accent-cyan shrink-0" />
        ) : (
          <FileText className="w-4 h-4 text-accent-amber shrink-0" />
        )}
        <span className="truncate">{fileName || 'Demo Attachment Preview'}</span>
      </div>
    );
  }

  const handleCopy = async () => {
    if (!targetUrl) return;
    let success = false;
    if (kind === 'image') {
      success = await copyImageToSystemClipboard(targetUrl);
    }

    if (success) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      pushToast({
        type: 'success',
        title: 'Photo Copied to Clipboard',
        description: `Ready to paste (${safeFileName}) directly into Gemini, Notion, or Docs.`,
      });
      return;
    }

    // Fallback for PDFs or browsers without ClipboardItem image support: copy shareable file metadata / link
    try {
      const clipText = targetUrl.startsWith('http')
        ? `${title} (${safeFileName}): ${targetUrl}`
        : `${title} — ${safeFileName} (${kind.toUpperCase()} attached in G.R.I.N.D Vault)`;
      await navigator.clipboard.writeText(clipText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      pushToast({
        type: 'success',
        title:
          kind === 'pdf'
            ? 'PDF Reference Copied to Clipboard'
            : 'Attachment Details Copied',
        description:
          kind === 'pdf'
            ? 'Browsers restrict copying raw binary PDFs to clipboard — link/reference copied instead. Use Download for the file.'
            : 'Copied image reference to clipboard.',
      });
    } catch {
      pushToast({
        type: 'error',
        title: 'Clipboard Copy Blocked',
        description: 'Use Download to save this file directly.',
      });
    }
  };

  return (
    <div className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 space-y-2.5">
      {kind === 'image' && resolved && (
        <button
          type="button"
          onClick={() => onOpenImagePreview?.(resolved, safeFileName)}
          className="block w-full rounded-lg overflow-hidden border border-white/10 bg-black/50 group relative"
        >
          <img
            src={resolved}
            alt={safeFileName}
            className="w-full max-h-44 object-cover group-hover:scale-[1.02] transition-transform duration-300"
          />
          <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-black/75 border border-white/20 text-[10px] font-mono text-white">
            Click to Zoom
          </span>
        </button>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {sequenceLabel && (
            <span className="px-1.5 py-0.5 rounded bg-accent-cyan/15 border border-accent-cyan/35 text-[10px] font-mono font-bold text-accent-cyan shrink-0">
              {sequenceLabel}
            </span>
          )}
          {kind === 'image' ? (
            <ImageIcon className="w-4 h-4 text-accent-cyan shrink-0" />
          ) : (
            <FileText className="w-4 h-4 text-accent-amber shrink-0" />
          )}
          <span className="text-xs font-medium text-slate-200 truncate max-w-[180px]">
            {safeFileName}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {kind === 'image' && resolved && onOpenImagePreview ? (
            <button
              type="button"
              onClick={() => onOpenImagePreview(resolved, safeFileName)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-accent-cyan/15 hover:bg-accent-cyan/25 border border-accent-cyan/40 text-[11px] font-semibold text-accent-cyan"
            >
              <ExternalLink className="w-3 h-3" />
              View
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openPdfInNewTab(targetUrl)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-[11px] font-semibold text-amber-100"
            >
              <ExternalLink className="w-3 h-3" />
              Open PDF (New Tab)
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (!targetUrl) return;
              void triggerFileDownload(targetUrl, safeFileName);
              pushToast({
                type: 'success',
                title: 'Downloading File',
                description: safeFileName,
              });
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-accent-emerald/15 hover:bg-accent-emerald/25 border border-accent-emerald/40 text-[11px] font-semibold text-accent-emerald"
          >
            <Download className="w-3 h-3" />
            Download
          </button>

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-semibold text-white"
          >
            {copied ? (
              <Check className="w-3 h-3 text-accent-emerald" />
            ) : (
              <Copy className="w-3 h-3 text-slate-200" />
            )}
            {copied
              ? 'Copied'
              : kind === 'image'
                ? 'Copy Photo'
                : 'Copy'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function VaultPage() {
  const {
    user,
    settings,
    setActivePage,
    vaultLinks,
    saveVaultLink,
    deleteVaultLink,
    togglePersonalVaultImportant,
    universalVaultLinks,
    saveUniversalVaultLink,
    deleteUniversalVaultLink,
    toggleUniversalVaultImportant,
  } = useApp();
  const { pushToast } = useToast();

  const [vaultMode, setVaultMode] = useState<'personal' | 'universal'>('personal');
  const [categoryFilter, setCategoryFilter] = useState<'All' | VaultCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('');
  const [onlyImportant, setOnlyImportant] = useState(false);

  // Universal filters & expand state
  const [userFilter, setUserFilter] = useState<string>('ALL');
  const [dateWindowFilter, setDateWindowFilter] = useState<
    'all' | 'today' | '7d' | '30d'
  >('all');
  const [expandedUniversalId, setExpandedUniversalId] = useState<string | null>(
    'demo-universal-gate-kit'
  );
  const [showDemoGuide, setShowDemoGuide] = useState(true);

  // Personal modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<VaultLink | null>(null);
  const [title, setTitle] = useState('');
  const [primaryUrl, setPrimaryUrl] = useState('');
  const [category, setCategory] = useState<VaultCategory>('Tech & Engineering');
  const [notes, setNotes] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [isImportantDraft, setIsImportantDraft] = useState(false);
  const [supplemental, setSupplemental] = useState<SupplementalLink[]>([]);
  const [personalDrafts, setPersonalDrafts] = useState<DraftVaultAttachment[]>([]);
  const [personalUploading, setPersonalUploading] = useState(false);
  const [lightboxState, setLightboxState] = useState<LightboxState | null>(null);

  // Universal modal state
  const [uniModalOpen, setUniModalOpen] = useState(false);
  const [editingUni, setEditingUni] = useState<UniversalVaultLink | null>(null);
  const [uniTitle, setUniTitle] = useState('');
  const [uniUrl, setUniUrl] = useState('');
  const [uniDrafts, setUniDrafts] = useState<DraftVaultAttachment[]>([]);
  const [uniCat, setUniCat] = useState<VaultCategory>('Tech & Engineering');
  const [uniNotes, setUniNotes] = useState('');
  const [uniExtraData, setUniExtraData] = useState('');
  const [uniTagsRaw, setUniTagsRaw] = useState('');
  const [uniSup, setUniSup] = useState<SupplementalLink[]>([]);
  const [uniUploading, setUniUploading] = useState(false);

  const username = (settings.username || '').trim();
  const hasUsername = Boolean(username);
  const importantIdsSet = useMemo(
    () => new Set(settings.importantVaultIds || []),
    [settings.importantVaultIds]
  );

  // Personal filtering
  const allPersonalTags = useMemo(() => {
    const set = new Set<string>();
    vaultLinks.forEach((v) => v.tags.forEach((t) => set.add(t)));
    return Array.from(set).sort();
  }, [vaultLinks]);

  const filteredPersonalLinks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vaultLinks.filter((v) => {
      if (categoryFilter !== 'All' && v.category !== categoryFilter) return false;
      if (selectedTag && !v.tags.includes(selectedTag)) return false;
      if (onlyImportant && !v.isImportant && !importantIdsSet.has(v.id)) return false;
      if (!q) return true;
      return (
        v.title.toLowerCase().includes(q) ||
        v.primaryUrl.toLowerCase().includes(q) ||
        v.notes.toLowerCase().includes(q) ||
        v.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [
    vaultLinks,
    categoryFilter,
    selectedTag,
    onlyImportant,
    importantIdsSet,
    searchQuery,
  ]);

  // Universal items (include Demo entry unless hidden, then real shared items)
  const allUniversalItems = useMemo(() => {
    return showDemoGuide
      ? [DEMO_UNIVERSAL_ENTRY, ...universalVaultLinks]
      : universalVaultLinks;
  }, [showDemoGuide, universalVaultLinks]);

  const universalSubmitters = useMemo(() => {
    const names = new Set<string>();
    allUniversalItems.forEach((item) => {
      if (item.submittedByUsername) names.add(item.submittedByUsername);
    });
    return Array.from(names).sort();
  }, [allUniversalItems]);

  const filteredUniversalLinks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = Date.now();
    return allUniversalItems
      .filter((v) => {
        if (categoryFilter !== 'All' && v.category !== categoryFilter) return false;
        if (userFilter !== 'ALL' && v.submittedByUsername !== userFilter) return false;
        if (selectedTag && !v.tags.includes(selectedTag)) return false;
        const isImp =
          importantIdsSet.has(v.id) ||
          (user?.uid ? Boolean(v.importantByUids?.includes(user.uid)) : false);
        if (onlyImportant && !isImp) return false;

        if (dateWindowFilter === 'today') {
          if (now - v.dateAddedMs > 24 * 3600 * 1000) return false;
        } else if (dateWindowFilter === '7d') {
          if (now - v.dateAddedMs > 7 * 24 * 3600 * 1000) return false;
        } else if (dateWindowFilter === '30d') {
          if (now - v.dateAddedMs > 30 * 24 * 3600 * 1000) return false;
        }

        if (!q) return true;
        return (
          v.title.toLowerCase().includes(q) ||
          v.submittedByUsername.toLowerCase().includes(q) ||
          (v.primaryUrl || '').toLowerCase().includes(q) ||
          (v.pdfFileName || '').toLowerCase().includes(q) ||
          (v.additionalData || '').toLowerCase().includes(q) ||
          v.notes.toLowerCase().includes(q) ||
          v.tags.some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const aImp = importantIdsSet.has(a.id) ? 1 : 0;
        const bImp = importantIdsSet.has(b.id) ? 1 : 0;
        if (aImp !== bImp) return bImp - aImp;
        return b.dateAddedMs - a.dateAddedMs;
      });
  }, [
    allUniversalItems,
    categoryFilter,
    userFilter,
    selectedTag,
    importantIdsSet,
    user?.uid,
    onlyImportant,
    dateWindowFilter,
    searchQuery,
  ]);

  const openNewPersonal = () => {
    setEditing(null);
    setTitle('');
    setPrimaryUrl('');
    setPersonalDrafts([]);
    setCategory('Tech & Engineering');
    setNotes('');
    setTagsRaw('');
    setIsImportantDraft(false);
    setSupplemental([]);
    setModalOpen(true);
  };

  const openEditPersonal = (item: VaultLink) => {
    setEditing(item);
    setTitle(item.title);
    setPrimaryUrl(item.primaryUrl || '');
    const existingAtts = getNormalizedAttachments(item).map((att) => ({
      id: att.id,
      fileType: att.fileType,
      fileName: att.fileName,
      existing: att,
    }));
    setPersonalDrafts(existingAtts);
    setCategory(item.category);
    setNotes(item.notes);
    setTagsRaw(item.tags.join(', '));
    setIsImportantDraft(Boolean(item.isImportant));
    setSupplemental(item.supplementalLinks);
    setModalOpen(true);
  };

  const handleSavePersonal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !title.trim()) return;
    if (!primaryUrl.trim() && personalDrafts.length === 0) {
      pushToast({
        type: 'error',
        title: 'Link, Photo, or PDF Required',
        description: 'Enter a URL, attach photos/PDFs, or both.',
      });
      return;
    }

    setPersonalUploading(true);
    try {
      const uploadedAttachments: VaultAttachment[] = [];
      for (const draft of personalDrafts) {
        if (draft.existing && !draft.file) {
          uploadedAttachments.push(draft.existing);
        } else if (draft.file) {
          const uploaded = await uploadUserFile({
            uid: user.uid,
            folder: 'vault',
            file: draft.file,
            fileNamePrefix: draft.fileType === 'image' ? 'pv_img' : 'pv_pdf',
          });
          uploadedAttachments.push({
            id: draft.id,
            url: uploaded.url,
            storagePath: uploaded.storagePath,
            fileName: draft.fileName,
            fileType: draft.fileType,
          });
        }
      }

      const firstAtt = uploadedAttachments[0];
      const tags = tagsRaw
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      await saveVaultLink({
        id: editing?.id || createId('vault'),
        title: title.trim(),
        primaryUrl: primaryUrl.trim(),
        attachments: uploadedAttachments,
        attachmentUrl: firstAtt?.url,
        attachmentStoragePath: firstAtt?.storagePath,
        attachmentFileName: firstAtt?.fileName,
        attachmentType: firstAtt?.fileType,
        category,
        notes: notes.trim(),
        tags,
        isImportant: isImportantDraft,
        supplementalLinks: supplemental.filter((s) => s.label.trim() && s.url.trim()),
        dateAddedMs: editing?.dateAddedMs || Date.now(),
        updatedAtMs: Date.now(),
      });
      setModalOpen(false);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Save Failed',
        description: err instanceof Error ? err.message : 'Unable to save vault entry.',
      });
    } finally {
      setPersonalUploading(false);
    }
  };

  const openNewUniversal = () => {
    if (!hasUsername) {
      pushToast({
        type: 'warning',
        title: 'Username Required',
        description: 'Set your Username in Control Room first to post to Universal Vault.',
      });
      setActivePage('settings');
      return;
    }
    setEditingUni(null);
    setUniTitle('');
    setUniUrl('');
    setUniDrafts([]);
    setUniCat('Tech & Engineering');
    setUniNotes('');
    setUniExtraData('');
    setUniTagsRaw('');
    setUniSup([]);
    setUniModalOpen(true);
  };

  const openEditUniversal = (item: UniversalVaultLink) => {
    setEditingUni(item);
    setUniTitle(item.title);
    setUniUrl(item.primaryUrl || '');
    const existingAtts = getNormalizedAttachments(item).map((att) => ({
      id: att.id,
      fileType: att.fileType,
      fileName: att.fileName,
      existing: att,
    }));
    setUniDrafts(existingAtts);
    setUniCat(item.category);
    setUniNotes(item.notes);
    setUniExtraData(item.additionalData || '');
    setUniTagsRaw(item.tags.join(', '));
    setUniSup(item.supplementalLinks);
    setUniModalOpen(true);
  };

  const handleSaveUniversal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !uniTitle.trim()) return;
    if (!uniUrl.trim() && uniDrafts.length === 0) {
      pushToast({
        type: 'error',
        title: 'Link, Photo, or PDF Required',
        description: 'Provide a primary URL, upload photos/PDFs, or both.',
      });
      return;
    }

    setUniUploading(true);
    try {
      const uploadedAttachments: VaultAttachment[] = [];
      for (const draft of uniDrafts) {
        if (draft.existing && !draft.file) {
          uploadedAttachments.push(draft.existing);
        } else if (draft.file) {
          const uploaded = await uploadUserFile({
            uid: user.uid,
            folder: 'universalVault',
            file: draft.file,
            fileNamePrefix: draft.fileType === 'image' ? 'uv_img' : 'uv_pdf',
          });
          uploadedAttachments.push({
            id: draft.id,
            url: uploaded.url,
            storagePath: uploaded.storagePath,
            fileName: draft.fileName,
            fileType: draft.fileType,
          });
        }
      }

      const firstAtt = uploadedAttachments[0];
      const tags = uniTagsRaw
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      await saveUniversalVaultLink({
        id: editingUni?.id || createId('uv'),
        title: uniTitle.trim(),
        primaryUrl: uniUrl.trim() || undefined,
        attachments: uploadedAttachments,
        pdfUrl: firstAtt?.url,
        pdfStoragePath: firstAtt?.storagePath,
        pdfFileName: firstAtt?.fileName,
        attachmentType: firstAtt?.fileType,
        category: uniCat,
        notes: uniNotes.trim(),
        additionalData: uniExtraData.trim() || undefined,
        tags,
        supplementalLinks: uniSup.filter((s) => s.label.trim() && s.url.trim()),
        importantByUids: editingUni?.importantByUids || [],
        dateAddedMs: editingUni?.dateAddedMs || Date.now(),
        updatedAtMs: Date.now(),
      });
      setUniModalOpen(false);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Universal Upload Failed',
        description: err instanceof Error ? err.message : 'Unable to publish entry.',
      });
    } finally {
      setUniUploading(false);
    }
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
      {/* Header + Personal vs Universal Mode Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            The Vault
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Private Personal Vault + shared Universal Vault with links, PDFs, and Important ★ pinning.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Dual Mode Pill Switcher */}
          <div className="obsidian-glass rounded-full p-1 flex items-center gap-1 border border-white/15">
            <button
              type="button"
              onClick={() => setVaultMode('personal')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold transition-all ${
                vaultMode === 'personal'
                  ? 'bg-accent-cyan/20 text-white border border-accent-cyan/50 shadow-[0_0_16px_rgba(0,240,255,0.2)]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Lock className="w-3.5 h-3.5 text-accent-cyan" />
              Personal Vault ({vaultLinks.length})
            </button>
            <button
              type="button"
              onClick={() => setVaultMode('universal')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold transition-all ${
                vaultMode === 'universal'
                  ? 'bg-amber-500/20 text-amber-100 border border-amber-400/55 shadow-[0_0_16px_rgba(245,158,11,0.22)]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5 text-accent-amber" />
              Universal Vault ({universalVaultLinks.length})
            </button>
          </div>

          {vaultMode === 'personal' ? (
            <MagneticButton variant="cyan" onClick={openNewPersonal}>
              <Plus className="w-4 h-4" />
              Save Link
            </MagneticButton>
          ) : (
            hasUsername && (
              <MagneticButton variant="amber" onClick={openNewUniversal}>
                <Plus className="w-4 h-4" />
                Submit to Universal
              </MagneticButton>
            )
          )}
        </div>
      </div>

      {/* Mandatory Username Check when viewing Universal Vault */}
      {vaultMode === 'universal' && !hasUsername ? (
        <TiltCard className="p-8 sm:p-10 text-center spotlight-amber border border-amber-400/40">
          <div className="max-w-lg mx-auto space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-500/20 border border-amber-400/45 flex items-center justify-center shadow-[0_0_24px_rgba(245,158,11,0.3)]">
              <User className="w-8 h-8 text-accent-amber" />
            </div>
            <h2 className="text-2xl font-bold text-white">
              Set Your Operator Username First
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Every link or PDF submitted to the <strong className="text-amber-200">Universal Vault</strong> is attributed publicly with your chosen username so all 7 accounts know who contributed it. Set your permanent Username in <strong className="text-white">Control Room (Settings)</strong> to unlock viewing and submitting.
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <MagneticButton
                variant="amber"
                className="rounded-full px-6"
                onClick={() => setActivePage('settings')}
              >
                <Settings className="w-4 h-4" />
                Go to Control Room &amp; Set Username
              </MagneticButton>
              <MagneticButton
                variant="ghost"
                className="rounded-full"
                onClick={() => setVaultMode('personal')}
              >
                Return to Personal Vault
              </MagneticButton>
            </div>
          </div>
        </TiltCard>
      ) : (
        <>
          {/* Filters & Search */}
          <div className="space-y-3">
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
                <button
                  type="button"
                  onClick={() => setOnlyImportant((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all ${
                    onlyImportant
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200 shadow-[0_0_16px_rgba(245,158,11,0.28)]'
                      : 'obsidian-glass border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  <Star
                    className={`w-3.5 h-3.5 ${onlyImportant ? 'fill-amber-300 text-amber-300' : ''}`}
                  />
                  Important Only
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
                {vaultMode === 'universal' && (
                  <>
                    <select
                      value={userFilter}
                      onChange={(e) => setUserFilter(e.target.value)}
                      aria-label="Filter by username"
                      className="obsidian-glass rounded-xl px-3 py-2 text-xs text-white bg-[#0D111C] border border-white/10"
                    >
                      <option value="ALL">All Users</option>
                      {universalSubmitters.map((u) => (
                        <option key={u} value={u}>
                          @{u}
                        </option>
                      ))}
                    </select>
                    <select
                      value={dateWindowFilter}
                      onChange={(e) =>
                        setDateWindowFilter(
                          e.target.value as 'all' | 'today' | '7d' | '30d'
                        )
                      }
                      aria-label="Filter by date added"
                      className="obsidian-glass rounded-xl px-3 py-2 text-xs text-white bg-[#0D111C] border border-white/10"
                    >
                      <option value="all">All Dates</option>
                      <option value="today">Last 24 Hours</option>
                      <option value="7d">Last 7 Days</option>
                      <option value="30d">Last 30 Days</option>
                    </select>
                  </>
                )}

                <div className="relative flex-1 lg:w-72">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      vaultMode === 'universal'
                        ? 'Search title, @user, URL, notes...'
                        : 'Search titles, notes, URLs, tags...'
                    }
                    className="w-full obsidian-glass rounded-xl pl-9 pr-3.5 py-2 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-accent-cyan/40"
                  />
                </div>
              </div>
            </div>

            {vaultMode === 'personal' && allPersonalTags.length > 0 && (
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
                {allPersonalTags.map((tag) => (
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
          </div>

          {/* PERSONAL VAULT VIEW */}
          {vaultMode === 'personal' &&
            (filteredPersonalLinks.length === 0 ? (
              <TiltCard className="p-10 text-center">
                <Bookmark className="w-10 h-10 text-slate-500 mx-auto mb-3" />
                <p className="text-sm text-slate-300">
                  Your Personal Vault has no matching entries yet. Save high-signal docs, job boards, or GATE playlists.
                </p>
              </TiltCard>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredPersonalLinks.map((item) => {
                  const isImp = Boolean(item.isImportant);
                  const attachments = getNormalizedAttachments(item);
                  return (
                    <TiltCard
                      key={item.id}
                      className={`p-5 flex flex-col justify-between ${
                        isImp ? 'border-amber-400/55 shadow-[0_0_24px_rgba(245,158,11,0.14)]' : ''
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-accent-indigo/20 border border-indigo-400/30 text-indigo-300">
                            {item.category}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-mono text-slate-500">
                              {formatDateTimeReadable(item.dateAddedMs)}
                            </span>
                            <button
                              type="button"
                              onClick={() => void togglePersonalVaultImportant(item)}
                              aria-label="Mark Important"
                              title={isImp ? 'Unmark Important' : 'Mark as Important'}
                              className="p-1 rounded-lg hover:bg-white/10"
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${
                                  isImp
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-slate-500 hover:text-amber-300'
                                }`}
                              />
                            </button>
                          </div>
                        </div>

                        <h3 className="text-base font-bold text-white leading-snug">
                          {item.title}
                        </h3>
                        {item.primaryUrl && (
                          <button
                            type="button"
                            onClick={() => openExternalInBrowser(item.primaryUrl)}
                            className="text-xs text-accent-cyan hover:underline inline-flex items-center gap-1 mt-1 max-w-full truncate text-left"
                          >
                            <span className="truncate">{item.primaryUrl}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </button>
                        )}

                        {attachments.length > 0 && (
                          <div className="mt-3 space-y-2">
                            {attachments.map((att, idx) => (
                              <VaultAttachmentActions
                                key={att.id || idx}
                                rawUrl={att.url}
                                fileName={att.fileName}
                                attachmentType={att.fileType}
                                title={item.title}
                                sequenceLabel={
                                  attachments.length > 1
                                    ? `#${idx + 1}/${attachments.length}`
                                    : undefined
                                }
                                onOpenImagePreview={(url, fileName) =>
                                  setLightboxState({
                                    photos: [{ url, fileName }],
                                    index: 0,
                                  })
                                }
                              />
                            ))}
                          </div>
                        )}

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
                              <button
                                key={sup.id}
                                type="button"
                                onClick={() => openExternalInBrowser(sup.url)}
                                className="w-full flex items-center justify-between text-xs text-slate-300 hover:text-accent-cyan py-0.5 text-left"
                              >
                                <span className="truncate">{sup.label}</span>
                                <ExternalLink className="w-3 h-3 shrink-0 ml-2" />
                              </button>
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
                        {item.primaryUrl ? (
                          <button
                            type="button"
                            onClick={() => void copyUrl(item.primaryUrl)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-accent-cyan"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            Copy URL
                          </button>
                        ) : (
                          <span className="text-[11px] font-mono text-slate-500">
                            {item.attachmentType === 'image' ? 'Photo Asset' : 'PDF Document'}
                          </span>
                        )}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditPersonal(item)}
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
                  );
                })}
              </div>
            ))}

          {/* UNIVERSAL VAULT VIEW */}
          {vaultMode === 'universal' && (
            <div className="space-y-4">
              {/* Universal Operator Identity & Demo Guide Banner */}
              <div className="rounded-2xl bg-gradient-to-r from-amber-500/10 via-white/[0.03] to-cyan-500/10 border border-amber-400/25 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5 text-slate-200">
                  <Sparkles className="w-4 h-4 text-accent-amber shrink-0" />
                  <span>
                    Signed in as{' '}
                    <strong className="font-mono text-accent-cyan">@{username}</strong> •
                    Click any card to expand full PDF, URL, and contributor notes. Star any link as{' '}
                    <strong className="text-amber-200">★ Important</strong> for instant access.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDemoGuide((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-amber hover:underline"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  {showDemoGuide ? 'Hide Demo Card' : 'Show Universal Demo'}
                </button>
              </div>

              {filteredUniversalLinks.length === 0 ? (
                <TiltCard className="p-10 text-center">
                  <Globe className="w-10 h-10 text-slate-500 mx-auto mb-3" />
                  <p className="text-sm text-slate-300">
                    No Universal Vault items match your filters yet.
                  </p>
                </TiltCard>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredUniversalLinks.map((item) => {
                    const isExpanded = expandedUniversalId === item.id;
                    const attachments = getNormalizedAttachments(item);
                    const photoCount = attachments.filter((a) => a.fileType === 'image').length;
                    const pdfCount = attachments.filter((a) => a.fileType === 'pdf').length;
                    const isImp =
                      importantIdsSet.has(item.id) ||
                      (user?.uid ? Boolean(item.importantByUids?.includes(user.uid)) : false);
                    const isOwner = !item.isDemo && item.submittedByUid === user?.uid;

                    return (
                      <TiltCard
                        key={item.id}
                        disableTilt={isExpanded}
                        className={`p-4 sm:p-5 transition-all ${
                          item.isDemo
                            ? 'border-dashed border-accent-cyan/45 spotlight-cyan'
                            : isImp
                              ? 'border-amber-400/60 shadow-[0_0_24px_rgba(245,158,11,0.16)]'
                              : 'border-white/10'
                        }`}
                      >
                        {/* Compact Summary Row (Category, Title, Username, Important Star, Expand Chevron) */}
                        <div
                          onClick={() =>
                            setExpandedUniversalId(isExpanded ? null : item.id)
                          }
                          className="cursor-pointer space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-accent-indigo/25 border border-indigo-400/35 text-indigo-200">
                                {item.category}
                              </span>
                              <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-accent-cyan/15 border border-accent-cyan/35 text-accent-cyan">
                                <User className="w-3 h-3" />@{item.submittedByUsername}
                              </span>
                              {item.isDemo && (
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/45 text-amber-200">
                                  DEMO GUIDE
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void toggleUniversalVaultImportant(item);
                                }}
                                title={
                                  isImp
                                    ? 'Remove Important Pin'
                                    : 'Mark as Important (Quick Access)'
                                }
                                className="p-1.5 rounded-lg hover:bg-white/10"
                              >
                                <Star
                                  className={`w-4 h-4 ${
                                    isImp
                                      ? 'fill-amber-400 text-amber-400'
                                      : 'text-slate-500 hover:text-amber-300'
                                  }`}
                                />
                              </button>
                              <ChevronDown
                                className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                                  isExpanded ? 'rotate-180 text-accent-cyan' : ''
                                }`}
                              />
                            </div>
                          </div>

                          <div className="flex items-baseline justify-between gap-2">
                            <h3 className="text-base font-bold text-white leading-snug">
                              {item.title}
                            </h3>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="w-3 h-3" />
                              {formatDateTimeReadable(item.dateAddedMs)}
                            </span>
                            {photoCount > 0 && (
                              <span className="inline-flex items-center gap-1 text-accent-cyan">
                                <ImageIcon className="w-3 h-3" />
                                {photoCount === 1 ? 'Photo Included' : `${photoCount} Photos`}
                              </span>
                            )}
                            {pdfCount > 0 && (
                              <span className="inline-flex items-center gap-1 text-amber-200">
                                <FileText className="w-3 h-3" />
                                {pdfCount === 1 ? 'PDF Included' : `${pdfCount} PDFs`}
                              </span>
                            )}
                            {!isExpanded && (
                              <span className="text-accent-cyan/90 ml-auto">
                                Click to expand details →
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Expanded Full Details */}
                        <AnimatePresence initial={false}>
                          {isExpanded && (
                            <motion.div
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              exit={{ opacity: 0, height: 0 }}
                              transition={{ duration: 0.2 }}
                              className="overflow-hidden"
                            >
                              <div className="pt-3.5 mt-3.5 border-t border-white/10 space-y-3">
                                {item.primaryUrl && (
                                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/40 border border-white/10 px-3 py-2">
                                    <button
                                      type="button"
                                      onClick={() => openExternalInBrowser(item.primaryUrl!)}
                                      className="text-xs text-accent-cyan hover:underline inline-flex items-center gap-1.5 min-w-0 flex-1 text-left"
                                    >
                                      <span className="truncate">{item.primaryUrl}</span>
                                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void copyUrl(item.primaryUrl!)}
                                      className="text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1 shrink-0"
                                    >
                                      <Copy className="w-3 h-3" />
                                      Copy
                                    </button>
                                  </div>
                                )}

                                {attachments.length > 0 && (
                                  <div className="space-y-2">
                                    {attachments.map((att, idx) => (
                                      <VaultAttachmentActions
                                        key={att.id || idx}
                                        rawUrl={att.url}
                                        fileName={att.fileName}
                                        attachmentType={att.fileType}
                                        title={item.title}
                                        sequenceLabel={
                                          attachments.length > 1
                                            ? `#${idx + 1}/${attachments.length}`
                                            : undefined
                                        }
                                        onOpenImagePreview={(url, fileName) =>
                                          setLightboxState({
                                            photos: [{ url, fileName }],
                                            index: 0,
                                          })
                                        }
                                      />
                                    ))}
                                  </div>
                                )}

                                {item.additionalData && (
                                  <div className="rounded-xl bg-white/[0.03] border border-white/10 px-3 py-2 text-[11px] font-mono text-amber-200/90">
                                    {item.additionalData}
                                  </div>
                                )}

                                {item.notes && (
                                  <p className="text-xs text-slate-300 leading-relaxed">
                                    {item.notes}
                                  </p>
                                )}

                                {item.supplementalLinks.length > 0 && (
                                  <div className="space-y-1 pt-1">
                                    <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                                      Supplemental Links
                                    </div>
                                    {item.supplementalLinks.map((sup) => (
                                      <button
                                        key={sup.id}
                                        type="button"
                                        onClick={() => openExternalInBrowser(sup.url)}
                                        className="w-full flex items-center justify-between text-xs text-slate-300 hover:text-accent-cyan py-0.5 text-left"
                                      >
                                        <span className="truncate">{sup.label}</span>
                                        <ExternalLink className="w-3 h-3 shrink-0 ml-2" />
                                      </button>
                                    ))}
                                  </div>
                                )}

                                {item.tags.length > 0 && (
                                  <div className="flex flex-wrap gap-1.5">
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

                                {isOwner && (
                                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
                                    <button
                                      type="button"
                                      onClick={() => openEditUniversal(item)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-200"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void deleteUniversalVaultLink(item)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-accent-crimson/20 text-xs text-slate-300 hover:text-accent-crimson"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      Delete
                                    </button>
                                  </div>
                                )}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </TiltCard>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Personal Vault Add / Edit Modal */}
      <ModalDrawer
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Personal Vault Entry' : 'Save New Link to Personal Vault'}
      >
        <form onSubmit={(e) => void handleSavePersonal(e)} className="space-y-4">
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
                <option value="Tech & Engineering">Tech &amp; Engineering</option>
                <option value="Jobs">Jobs</option>
                <option value="GATE">GATE</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Primary URL (Optional if Photos/PDFs attached)
            </label>
            <input
              type="url"
              value={primaryUrl}
              onChange={(e) => setPrimaryUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-sm text-white"
            />
          </div>

          <DraftAttachmentSequenceEditor
            items={personalDrafts}
            setItems={setPersonalDrafts}
            accent="cyan"
          />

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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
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
            <label className="inline-flex items-center gap-2 text-xs text-amber-200 cursor-pointer pt-4">
              <input
                type="checkbox"
                checked={isImportantDraft}
                onChange={(e) => setIsImportantDraft(e.target.checked)}
                className="rounded accent-[#F59E0B]"
              />
              <Star className="w-3.5 h-3.5 text-amber-400" />
              Mark as Important ★
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-300">
                Supplemental Links (YT, LinkedIn, Insta, Website, Newsletter)
              </label>
              <button
                type="button"
                onClick={() =>
                  setSupplemental((s) => [
                    ...s,
                    { id: createId('sup'), label: 'YouTube', url: '' },
                  ])
                }
                className="text-xs text-accent-cyan hover:underline"
              >
                + Add Link
              </button>
            </div>
            {supplemental.map((sup, idx) => {
              const hasCustomLabel =
                sup.label &&
                !SUPPLEMENTAL_PLATFORMS.some((p) => p.value === sup.label);
              return (
                <div key={sup.id} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={sup.label || 'YouTube'}
                    onChange={(e) =>
                      setSupplemental((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, label: e.target.value } : x
                        )
                      )
                    }
                    className="rounded-xl bg-[#0D111C] border border-white/10 px-3 py-2 text-xs text-white"
                  >
                    {SUPPLEMENTAL_PLATFORMS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                    {hasCustomLabel && (
                      <option value={sup.label}>{sup.label}</option>
                    )}
                  </select>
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
              );
            })}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <MagneticButton variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </MagneticButton>
            <MagneticButton type="submit" variant="cyan" disabled={personalUploading}>
              {personalUploading ? 'Uploading...' : 'Save Entry'}
            </MagneticButton>
          </div>
        </form>
      </ModalDrawer>

      {/* Universal Vault Submit / Edit Modal (Link + PDF + Additional Data + Username Tag) */}
      <ModalDrawer
        open={uniModalOpen}
        onClose={() => setUniModalOpen(false)}
        title={
          editingUni ? 'Edit Universal Vault Entry' : 'Publish to Universal Vault'
        }
        subtitle={`Submitting publicly as @${username} — accessible to all 7 whitelisted accounts.`}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={(e) => void handleSaveUniversal(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Title *
              </label>
              <input
                required
                type="text"
                value={uniTitle}
                onChange={(e) => setUniTitle(e.target.value)}
                placeholder="e.g., GATE CS 2027 Formula Handbook"
                className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Category *
              </label>
              <select
                value={uniCat}
                onChange={(e) => setUniCat(e.target.value as VaultCategory)}
                className="w-full rounded-xl bg-[#0D111C] border border-white/10 px-3 py-2 text-sm text-white"
              >
                <option value="Tech & Engineering">Tech &amp; Engineering</option>
                <option value="Jobs">Jobs</option>
                <option value="GATE">GATE</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Link URL (Optional if Photos/PDFs attached)
            </label>
            <input
              type="url"
              value={uniUrl}
              onChange={(e) => setUniUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-sm text-white"
            />
          </div>

          <DraftAttachmentSequenceEditor
            items={uniDrafts}
            setItems={setUniDrafts}
            accent="amber"
          />

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Additional Metadata (Source, Topic, Level, Author)
            </label>
            <input
              type="text"
              value={uniExtraData}
              onChange={(e) => setUniExtraData(e.target.value)}
              placeholder="e.g., Source: MIT OCW • Level: Advanced • Recommended for Revision"
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Notes &amp; Why This Helps
            </label>
            <textarea
              rows={2}
              value={uniNotes}
              onChange={(e) => setUniNotes(e.target.value)}
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Tags (comma-separated)
            </label>
            <input
              type="text"
              value={uniTagsRaw}
              onChange={(e) => setUniTagsRaw(e.target.value)}
              placeholder="notes, pdf, roadmap, pyq"
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-sm text-white"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-300">
                Supplemental Links (YT, LinkedIn, Insta, Website, Newsletter)
              </label>
              <button
                type="button"
                onClick={() =>
                  setUniSup((s) => [
                    ...s,
                    { id: createId('sup'), label: 'YouTube', url: '' },
                  ])
                }
                className="text-xs text-accent-cyan hover:underline"
              >
                + Add Link
              </button>
            </div>
            {uniSup.map((sup, idx) => {
              const hasCustomLabel =
                sup.label &&
                !SUPPLEMENTAL_PLATFORMS.some((p) => p.value === sup.label);
              return (
                <div key={sup.id} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={sup.label || 'YouTube'}
                    onChange={(e) =>
                      setUniSup((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, label: e.target.value } : x
                        )
                      )
                    }
                    className="rounded-xl bg-[#0D111C] border border-white/10 px-3 py-2 text-xs text-white"
                  >
                    {SUPPLEMENTAL_PLATFORMS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                    {hasCustomLabel && (
                      <option value={sup.label}>{sup.label}</option>
                    )}
                  </select>
                  <div className="flex gap-1.5">
                    <input
                      type="url"
                      value={sup.url}
                      onChange={(e) =>
                        setUniSup((prev) =>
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
                        setUniSup((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="px-2 text-slate-400 hover:text-accent-crimson"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <MagneticButton variant="ghost" onClick={() => setUniModalOpen(false)}>
              Cancel
            </MagneticButton>
            <MagneticButton type="submit" variant="amber" disabled={uniUploading}>
              <Globe className="w-4 h-4" />
              {uniUploading ? 'Publishing...' : 'Publish to Universal Vault'}
            </MagneticButton>
          </div>
        </form>
      </ModalDrawer>

      {/* Fullscreen Vault Photo Lightbox with Sequence Navigation, Download & Copy Photo */}
      {lightboxState && lightboxState.photos[lightboxState.index] && (
        <div
          onClick={() => setLightboxState(null)}
          className="fixed inset-0 z-[80] bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="obsidian-glass-elevated specular-border rounded-3xl max-w-4xl w-full p-4 space-y-3 shadow-2xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ImageIcon className="w-4 h-4 text-accent-cyan shrink-0" />
                <span className="text-xs sm:text-sm font-semibold text-white truncate">
                  {lightboxState.photos[lightboxState.index].fileName}
                </span>
                {lightboxState.photos.length > 1 && (
                  <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-mono text-accent-cyan">
                    {lightboxState.index + 1} / {lightboxState.photos.length}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {lightboxState.photos.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxState((prev) =>
                          prev
                            ? {
                                ...prev,
                                index:
                                  (prev.index - 1 + prev.photos.length) %
                                  prev.photos.length,
                              }
                            : null
                        )
                      }
                      aria-label="Previous photo"
                      className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxState((prev) =>
                          prev
                            ? {
                                ...prev,
                                index: (prev.index + 1) % prev.photos.length,
                              }
                            : null
                        )
                      }
                      aria-label="Next photo"
                      className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const current = lightboxState.photos[lightboxState.index];
                    void triggerFileDownload(current.url, current.fileName);
                    pushToast({
                      type: 'success',
                      title: 'Downloading Photo',
                      description: current.fileName,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-accent-emerald/20 hover:bg-accent-emerald/30 border border-accent-emerald/40 text-xs font-semibold text-accent-emerald"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const current = lightboxState.photos[lightboxState.index];
                    const ok = await copyImageToSystemClipboard(current.url);
                    pushToast({
                      type: ok ? 'success' : 'warning',
                      title: ok ? 'Photo Copied to Clipboard' : 'Direct Copy Unavailable',
                      description: ok
                        ? 'Paste with Ctrl+V into any chat, doc, or note app.'
                        : 'Use Download to save this photo directly.',
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-accent-cyan/20 hover:bg-accent-cyan/30 border border-accent-cyan/40 text-xs font-semibold text-accent-cyan"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy Photo
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxState(null)}
                  aria-label="Close photo preview"
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="rounded-2xl overflow-hidden bg-black/60 border border-white/10 flex items-center justify-center max-h-[75vh]">
              <img
                src={lightboxState.photos[lightboxState.index].url}
                alt={lightboxState.photos[lightboxState.index].fileName}
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
