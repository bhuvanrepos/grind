import React, { useEffect, useState } from 'react';
import {
  AtSign,
  CheckCircle2,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Monitor,
  Palette,
  Play,
  Quote,
  Save,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import { deleteUserStorageFile, uploadUserFile } from '../services/storageService';
import { FONT_PRESETS, THEME_PRESETS } from '../utils/themes';
import { copyMarkdownToClipboard } from '../services/geminiExport';
import { TiltCard } from '../components/ui/TiltCard';
import { MagneticButton } from '../components/ui/MagneticButton';
import { ResolvedImg } from '../components/ui/ResolvedImg';

export function SettingsPage() {
  const {
    user,
    sandboxMode,
    whitelistStatus,
    settings,
    updateSettings,
    replayOnboarding,
    lockGateNow,
  } = useApp();
  const { pushToast } = useToast();

  const [usernameInput, setUsernameInput] = useState(settings.username ?? '');
  const [savingUsername, setSavingUsername] = useState(false);
  const [geminiUrl, setGeminiUrl] = useState(settings.geminiChatUrl);
  const [webhookUrl, setWebhookUrl] = useState(settings.geminiWebhookUrl);
  const [desktopQuote, setDesktopQuote] = useState(settings.lockScreenDesktopQuote ?? '');
  const [desktopAuthor, setDesktopAuthor] = useState(settings.lockScreenDesktopAuthor ?? '');
  const [mobileQuote, setMobileQuote] = useState(settings.lockScreenMobileQuote ?? '');
  const [mobileAuthor, setMobileAuthor] = useState(settings.lockScreenMobileAuthor ?? '');
  const [savingQuoteTarget, setSavingQuoteTarget] = useState<'desktop' | 'mobile' | null>(
    null
  );
  const [uploadingTarget, setUploadingTarget] = useState<'desktop' | 'mobile' | null>(
    null
  );

  useEffect(() => {
    setUsernameInput(settings.username ?? '');
    setGeminiUrl(settings.geminiChatUrl);
    setWebhookUrl(settings.geminiWebhookUrl);
    setDesktopQuote(settings.lockScreenDesktopQuote ?? '');
    setDesktopAuthor(settings.lockScreenDesktopAuthor ?? '');
    setMobileQuote(settings.lockScreenMobileQuote ?? '');
    setMobileAuthor(settings.lockScreenMobileAuthor ?? '');
  }, [
    settings.username,
    settings.geminiChatUrl,
    settings.geminiWebhookUrl,
    settings.lockScreenDesktopQuote,
    settings.lockScreenDesktopAuthor,
    settings.lockScreenMobileQuote,
    settings.lockScreenMobileAuthor,
  ]);

  const handleSaveUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = usernameInput.trim().replace(/^@+/, '').replace(/[^a-zA-Z0-9_.-]/g, '_');
    if (cleaned.length < 2) {
      pushToast({
        type: 'error',
        title: 'Username Too Short',
        description: 'Enter at least 2 characters for your Universal Vault handle.',
      });
      return;
    }
    setSavingUsername(true);
    try {
      await updateSettings({ username: cleaned });
      setUsernameInput(cleaned);
      pushToast({
        type: 'success',
        title: `Operator Handle Saved: @${cleaned}`,
        description: 'Universal Vault viewing and submissions are now unlocked.',
      });
    } finally {
      setSavingUsername(false);
    }
  };

  const handleSaveLockScreenQuote = async (target: 'desktop' | 'mobile') => {
    setSavingQuoteTarget(target);
    try {
      if (target === 'desktop') {
        await updateSettings({
          lockScreenDesktopQuote: desktopQuote.trim(),
          lockScreenDesktopAuthor: desktopAuthor.trim(),
        });
      } else {
        await updateSettings({
          lockScreenMobileQuote: mobileQuote.trim(),
          lockScreenMobileAuthor: mobileAuthor.trim(),
        });
      }
      pushToast({
        type: 'success',
        title: `${target === 'desktop' ? 'Desktop' : 'Mobile'} Welcome Quote Saved`,
        description:
          (target === 'desktop' ? desktopQuote : mobileQuote).trim()
            ? 'Your custom quote will display in Luxena Serif + Signature style for 5 seconds.'
            : 'Quote cleared — only your custom welcome image will appear.',
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Save Quote Failed',
        description: err instanceof Error ? err.message : 'Unable to update lock screen quote.',
      });
    } finally {
      setSavingQuoteTarget(null);
    }
  };

  const handleUploadLockScreen = async (
    target: 'desktop' | 'mobile',
    file: File | undefined
  ) => {
    if (!file || !user) return;
    setUploadingTarget(target);
    try {
      const prevPath =
        target === 'desktop'
          ? settings.lockScreenDesktopPath
          : settings.lockScreenMobilePath;
      if (prevPath) {
        await deleteUserStorageFile(prevPath);
      }

      const { url, storagePath } = await uploadUserFile({
        uid: user.uid,
        folder: 'lockscreens',
        file,
        fileNamePrefix: target,
      });

      if (target === 'desktop') {
        await updateSettings({
          lockScreenDesktopUrl: url,
          lockScreenDesktopPath: storagePath,
        });
      } else {
        await updateSettings({
          lockScreenMobileUrl: url,
          lockScreenMobilePath: storagePath,
        });
      }

      pushToast({
        type: 'success',
        title: `${target === 'desktop' ? 'Desktop' : 'Mobile'} Lock Screen Updated`,
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Lock Screen Upload Failed',
        description: err instanceof Error ? err.message : 'Unable to upload image.',
      });
    } finally {
      setUploadingTarget(null);
    }
  };

  const handleRemoveLockScreen = async (target: 'desktop' | 'mobile') => {
    const path =
      target === 'desktop'
        ? settings.lockScreenDesktopPath
        : settings.lockScreenMobilePath;
    await deleteUserStorageFile(path);
    if (target === 'desktop') {
      await updateSettings({
        lockScreenDesktopUrl: null,
        lockScreenDesktopPath: null,
      });
    } else {
      await updateSettings({
        lockScreenMobileUrl: null,
        lockScreenMobilePath: null,
      });
    }
    pushToast({
      type: 'info',
      title: `${target === 'desktop' ? 'Desktop' : 'Mobile'} Lock Screen Removed`,
    });
  };

  const handleSaveGemini = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSettings({
      geminiChatUrl: geminiUrl.trim() || 'https://gemini.google.com/app',
      geminiWebhookUrl: webhookUrl.trim(),
    });
    pushToast({
      type: 'success',
      title: 'Gemini Export Hooks Saved',
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
          Control Room
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Private per-account data isolation inside your Firebase backend, custom Entry Gate lock screens, and automated Gemini report hooks.
        </p>
      </div>

      {/* Profile & Unified Admin Workspace Indicator */}
      <TiltCard className="p-6 spotlight-amber">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName}
                className="w-14 h-14 rounded-2xl border border-white/20"
              />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-accent-amber to-accent-indigo flex items-center justify-center text-xl font-bold text-black">
                {user?.displayName?.[0]?.toUpperCase() || 'O'}
              </div>
            )}
            <div>
              <h2 className="text-lg font-bold text-white">{user?.displayName}</h2>
              <p className="text-xs font-mono text-slate-300">{user?.email}</p>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-accent-emerald/15 border border-accent-emerald/35 text-[11px] font-mono text-accent-emerald">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {sandboxMode
                    ? 'Local Sandbox Mode'
                    : `Whitelisted (${whitelistStatus.slotIndex}/${Math.max(
                        whitelistStatus.whitelistCount,
                        1
                      )} of 7 max) • ${
                        whitelistStatus.isAdmin ? 'Admin' : 'Operator'
                      }`}
                </span>
                <span className="text-[11px] font-mono text-amber-200/80">
                  Private Account UID: {user?.uid}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <MagneticButton variant="ghost" onClick={replayOnboarding}>
              <Play className="w-4 h-4 text-accent-cyan" />
              Replay Onboarding Tour
            </MagneticButton>
            {(settings.lockScreenDesktopUrl || settings.lockScreenMobileUrl) && (
              <MagneticButton variant="cyan" onClick={lockGateNow}>
                Preview Personal Gate
              </MagneticButton>
            )}
          </div>
        </div>
      </TiltCard>

      {/* Mandatory Username for Universal Vault + Control Studio Theme & Font Customizer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Operator Username Card */}
        <TiltCard className="lg:col-span-5 p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <AtSign className="w-5 h-5 text-accent-cyan" />
              <div>
                <h3 className="text-base font-bold text-white">
                  Universal Vault Username *
                </h3>
                <p className="text-[11px] text-slate-400">
                  Required to view or submit entries to the shared Universal Vault
                </p>
              </div>
            </div>
            {settings.username ? (
              <span className="px-2.5 py-0.5 rounded-full bg-accent-emerald/20 border border-accent-emerald/40 text-[10px] font-mono text-accent-emerald">
                @{settings.username}
              </span>
            ) : (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-[10px] font-mono text-amber-200">
                REQUIRED
              </span>
            )}
          </div>

          <form onSubmit={(e) => void handleSaveUsername(e)} className="space-y-3">
            <div className="flex items-center rounded-xl bg-black/45 border border-white/15 focus-within:border-accent-cyan px-3">
              <span className="font-mono text-sm text-accent-cyan pr-1">@</span>
              <input
                type="text"
                required
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="your_operator_handle"
                className="flex-1 bg-transparent py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none"
              />
            </div>
            <MagneticButton
              type="submit"
              variant="cyan"
              className="w-full rounded-xl py-2.5 text-xs"
              disabled={savingUsername}
            >
              <Save className="w-4 h-4" />
              {savingUsername ? 'Saving Username...' : 'Save Operator Username'}
            </MagneticButton>
          </form>
        </TiltCard>

        {/* Aesthetic Color Palette & Typography Blend */}
        <TiltCard className="lg:col-span-7 p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Palette className="w-5 h-5 text-accent-amber" />
              <div>
                <h3 className="text-base font-bold text-white">
                  Control Studio — Colors &amp; Typography
                </h3>
                <p className="text-[11px] text-slate-400">
                  Aesthetically blended ambient palettes and heading/body font pairings across all pages
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Color Atmosphere
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {THEME_PRESETS.map((theme) => {
                const active = (settings.themeId || 'obsidian-cyan') === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => {
                      void updateSettings({ themeId: theme.id });
                      pushToast({
                        type: 'success',
                        title: `Theme Applied: ${theme.name}`,
                      });
                    }}
                    className={`text-left rounded-2xl p-3 border transition-all flex items-center gap-3 ${
                      active
                        ? 'bg-white/[0.1] border-accent-cyan shadow-[0_0_20px_rgba(0,240,255,0.22)]'
                        : 'bg-black/35 border-white/10 hover:border-white/25'
                    }`}
                  >
                    <span
                      style={{ background: theme.previewGradient }}
                      className="w-8 h-8 rounded-xl shrink-0 border border-white/25 shadow-inner"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {theme.name}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {theme.tagline}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Type className="w-3.5 h-3.5 text-accent-cyan" />
              Blended Aesthetic Fonts
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {FONT_PRESETS.map((font) => {
                const active = (settings.fontPreset || 'spatial-sans') === font.id;
                return (
                  <button
                    key={font.id}
                    type="button"
                    onClick={() => {
                      void updateSettings({ fontPreset: font.id });
                      pushToast({
                        type: 'success',
                        title: `Font Applied: ${font.name}`,
                      });
                    }}
                    className={`text-left rounded-2xl p-3 border transition-all ${
                      active
                        ? 'bg-amber-500/15 border-amber-400 text-amber-100 shadow-[0_0_18px_rgba(245,158,11,0.2)]'
                        : 'bg-black/35 border-white/10 hover:border-white/25 text-slate-200'
                    }`}
                  >
                    <div className={`text-sm font-bold text-white ${font.sampleClass}`}>
                      {font.name}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                      {font.tagline}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </TiltCard>
      </div>

      {/* Personal Post-Sign-In Welcome Screen Manager (Desktop 16:9 & Mobile 9:16) */}
      <div className="rounded-2xl bg-white/[0.03] border border-white/10 px-4 py-3 text-xs text-slate-300">
        The default <strong className="text-amber-200">G.R.I.N.D</strong> opening screen is fixed for everyone when the website opens. Optionally upload your own post-sign-in welcome images below (with optional separate Desktop &amp; Mobile quotes in the same Luxena &amp; Signature fonts); it auto-disappears in <strong className="text-accent-cyan">5 seconds</strong> and reappears cleanly when you close the tab and return while your 24h &amp; task timers continue running.
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {(
          [
            {
              key: 'desktop' as const,
              title: 'Personal Desktop Welcome (≥ 768px)',
              ratioLabel: 'Landscape • 16:9',
              colSpan: 'lg:col-span-7',
              url: settings.lockScreenDesktopUrl,
              quote: desktopQuote,
              setQuote: setDesktopQuote,
              author: desktopAuthor,
              setAuthor: setDesktopAuthor,
              icon: Monitor,
              isPortrait: false,
            },
            {
              key: 'mobile' as const,
              title: 'Personal Mobile Welcome (< 768px)',
              ratioLabel: 'Vertical • 9:16',
              colSpan: 'lg:col-span-5',
              url: settings.lockScreenMobileUrl,
              quote: mobileQuote,
              setQuote: setMobileQuote,
              author: mobileAuthor,
              setAuthor: setMobileAuthor,
              icon: Smartphone,
              isPortrait: true,
            },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <TiltCard
              key={item.key}
              className={`${item.colSpan} p-6 flex flex-col justify-between gap-4`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-5 h-5 text-accent-amber shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-white truncate">
                      {item.title}
                    </h3>
                    <span className="text-[11px] font-mono text-slate-400">
                      {item.ratioLabel} • {item.url ? 'Active After Sign-In (5s)' : 'Optional (Not Set)'}
                    </span>
                  </div>
                </div>
                {item.url && (
                  <button
                    type="button"
                    onClick={() => void handleRemoveLockScreen(item.key)}
                    className="inline-flex items-center gap-1 text-xs text-accent-crimson hover:underline shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                )}
              </div>

              <div className="flex-1 flex items-center justify-center py-1">
                {item.isPortrait ? (
                  /* Vertical 9:16 Smartphone Preview Frame */
                  <div className="relative aspect-[9/16] w-44 sm:w-48 rounded-[28px] bg-black/70 border-2 border-white/15 overflow-hidden flex items-center justify-center shadow-[0_16px_40px_rgba(0,0,0,0.7)]">
                    <div
                      aria-hidden="true"
                      className="absolute top-2.5 left-1/2 -translate-x-1/2 w-14 h-2 rounded-full bg-white/15 z-10"
                    />
                    {item.url ? (
                      <>
                        <ResolvedImg
                          src={item.url}
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                        {item.quote.trim() && (
                          <div className="absolute inset-0 bg-black/45 flex flex-col items-center justify-center p-3 text-center">
                            <p className="font-luxena text-[11px] leading-snug text-white line-clamp-4">
                              &ldquo;{item.quote.trim()}&rdquo;
                            </p>
                            {item.author.trim() && (
                              <span className="font-signature text-sm text-amber-200 mt-1">
                                {item.author.trim()}
                              </span>
                            )}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="text-center text-xs text-slate-500 px-4">
                        <ImageIcon className="w-7 h-7 mx-auto mb-2 opacity-60" />
                        No personal mobile image — routes directly to workspace after sign-in.
                      </div>
                    )}
                  </div>
                ) : (
                  /* Landscape 16:9 Desktop Monitor Preview Frame */
                  <div className="relative aspect-video w-full rounded-2xl bg-black/60 border-2 border-white/15 overflow-hidden flex items-center justify-center shadow-[0_16px_40px_rgba(0,0,0,0.65)]">
                    <div
                      aria-hidden="true"
                      className="absolute top-2 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-white/20 z-10"
                    />
                    {item.url ? (
                      <>
                        <ResolvedImg
                          src={item.url}
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                        {item.quote.trim() && (
                          <div className="absolute inset-0 bg-black/45 flex flex-col items-center justify-center px-6 text-center">
                            <p className="font-luxena text-sm sm:text-base leading-snug text-white line-clamp-3">
                              &ldquo;{item.quote.trim()}&rdquo;
                            </p>
                            {item.author.trim() && (
                              <span className="font-signature text-lg sm:text-xl text-amber-200 mt-1.5">
                                {item.author.trim()}
                              </span>
                            )}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="text-center text-xs text-slate-500 px-6">
                        <ImageIcon className="w-8 h-8 mx-auto mb-2 opacity-60" />
                        No personal desktop image — routes directly to workspace after sign-in.
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Optional Personal Quote & Author (Same Fonts as Default Sachin Screen) */}
              <div className="rounded-xl bg-white/[0.025] border border-white/10 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
                    <Quote className="w-3.5 h-3.5 text-amber-300" />
                    Optional {item.key === 'desktop' ? 'Desktop' : 'Mobile'} Quote
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">
                    Leave blank for image only
                  </span>
                </div>
                <textarea
                  rows={2}
                  value={item.quote}
                  onChange={(e) => item.setQuote(e.target.value)}
                  placeholder="Enter your quote (renders in Luxena Serif)..."
                  className="w-full rounded-lg bg-[#07090F]/80 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-accent-cyan resize-none"
                />
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={item.author}
                    onChange={(e) => item.setAuthor(e.target.value)}
                    placeholder="Said by (renders in Signature font)..."
                    className="flex-1 min-w-0 rounded-lg bg-[#07090F]/80 border border-white/15 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-accent-cyan"
                  />
                  <button
                    type="button"
                    disabled={savingQuoteTarget === item.key}
                    onClick={() => void handleSaveLockScreenQuote(item.key)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 px-3 py-1.5 text-xs font-semibold text-amber-100 transition-colors disabled:opacity-50 shrink-0"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingQuoteTarget === item.key ? 'Saving...' : 'Save Quote'}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 cursor-pointer rounded-full bg-accent-indigo/20 hover:bg-accent-indigo/35 border border-accent-indigo/45 hover:border-accent-cyan/50 px-4 py-2 text-xs font-semibold text-white transition-all">
                  <Upload className="w-4 h-4 text-accent-cyan" />
                  {uploadingTarget === item.key
                    ? 'Uploading...'
                    : item.url
                      ? 'Replace Image'
                      : `Upload ${item.isPortrait ? 'Vertical' : 'Landscape'} Image`}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) =>
                      void handleUploadLockScreen(item.key, e.target.files?.[0])
                    }
                  />
                </label>
                <span className="text-[10px] font-mono text-slate-500">
                  {item.isPortrait ? 'Portrait' : 'Widescreen'}
                </span>
              </div>
            </TiltCard>
          );
        })}
      </div>

      {/* Gemini Integration Hooks */}
      <TiltCard className="p-6" disableTilt>
        <div className="flex items-center gap-2.5 mb-2">
          <Sparkles className="w-5 h-5 text-accent-emerald" />
          <h3 className="text-lg font-bold text-white">
            Gemini Integration Hooks (23rd-Hour Auto-Export)
          </h3>
        </div>
        <p className="text-xs text-slate-400 mb-5 leading-relaxed">
          When a 24-hour cycle completes, Obsidian OS locks the Markdown report, copies it to your clipboard, and opens your personal Gemini Chat URL (plus optional webhook POST).
        </p>

        <form onSubmit={(e) => void handleSaveGemini(e)} className="space-y-4 max-w-2xl">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Personal Gemini Chat URL
            </label>
            <input
              type="url"
              required
              value={geminiUrl}
              onChange={(e) => setGeminiUrl(e.target.value)}
              placeholder="https://gemini.google.com/app"
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-accent-cyan/50"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Optional Webhook / Automation URL (POST JSON payload)
            </label>
            <input
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://hook.your-endpoint.com/..."
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-accent-cyan/50"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <MagneticButton type="submit" variant="emerald">
              <CheckCircle2 className="w-4 h-4" />
              Save Integration Hooks
            </MagneticButton>
            <a
              href={geminiUrl || 'https://gemini.google.com/app'}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200"
            >
              Test Gemini URL
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={() => {
                const bookmarkletCode = `javascript:(async()=>{try{const t=await navigator.clipboard.readText();const el=document.querySelector('rich-textarea div[contenteditable="true"],textarea,[contenteditable="true"]');if(el){el.focus();if(el.tagName==='TEXTAREA'){el.value=t;el.dispatchEvent(new Event('input',{bubbles:true}));}else{document.execCommand('insertText',false,t);}}else{alert('Click inside the Gemini chat box first, then click this bookmark.');}}catch(e){alert('Press Ctrl+V in Gemini to paste your copied .md report.');}})();`;
                void copyMarkdownToClipboard(bookmarkletCode);
                pushToast({
                  type: 'success',
                  title: 'Gemini Auto-Paste Bookmarklet Copied!',
                  description:
                    'Save it as a browser bookmark URL to auto-fill Gemini chat from clipboard in 1 click.',
                });
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-accent-cyan/15 hover:bg-accent-cyan/25 border border-accent-cyan/35 text-xs font-semibold text-accent-cyan"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy 1-Click Gemini Auto-Paste Bookmarklet
            </button>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Because <code className="text-slate-200">gemini.google.com</code> restricts external websites from typing directly into its page across browser origins, G.R.I.N.D automatically copies your full ready-to-send <code className="text-slate-200">.md</code> prompt to the clipboard and passes <code className="text-slate-200">?prompt=</code> when opening Gemini — just press <strong className="text-white">Ctrl+V / Paste</strong> (or tap the bookmarklet) inside the Gemini chat box.
          </p>
        </form>
      </TiltCard>
    </div>
  );
}
