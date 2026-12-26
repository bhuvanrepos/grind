import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ExternalLink,
  Headphones,
  Image as ImageIcon,
  Maximize2,
  Monitor,
  Music,
  Pause,
  Play,
  Plus,
  SkipBack,
  SkipForward,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useViewport } from '../hooks/useViewport';
import { useToast } from '../contexts/ToastContext';
import { uploadUserFile } from '../services/storageService';
import { AudioVisualizer3D } from '../components/three/AudioVisualizer3D';
import { TiltCard } from '../components/ui/TiltCard';
import { MagneticButton } from '../components/ui/MagneticButton';
import { ModalDrawer } from '../components/ui/ModalDrawer';
import type { MotivationMediaItem } from '../types/models';
import { createId } from '../utils/uid';
import { formatDurationHMS } from '../utils/time';

type StudioFilter = 'all' | 'landscape' | 'vertical' | 'audio';

export function MotivationPage() {
  const { user, motivationMedia, saveMotivationItem, deleteMotivationItem } = useApp();
  const { isMobile } = useViewport();
  const { pushToast } = useToast();

  const [trackIndex, setTrackIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(0.75);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [studioFilter, setStudioFilter] = useState<StudioFilter>('all');
  const [enlargedItem, setEnlargedItem] = useState<MotivationMediaItem | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceConnectedRef = useRef<boolean>(false);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [quote, setQuote] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string>('');
  const [imageOrientation, setImageOrientation] = useState<'landscape' | 'vertical'>(
    'landscape'
  );
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const currentTrack = motivationMedia[trackIndex] || motivationMedia[0] || null;

  useEffect(() => {
    if (motivationMedia.length === 0) {
      setIsPlaying(false);
      setTrackIndex(0);
      return;
    }
    if (trackIndex >= motivationMedia.length) {
      setTrackIndex(0);
    }
  }, [motivationMedia.length, trackIndex]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

  useEffect(() => {
    if (!imageFile) {
      setImagePreviewUrl('');
      return;
    }
    const objUrl = URL.createObjectURL(imageFile);
    setImagePreviewUrl(objUrl);

    const probe = new Image();
    probe.onload = () => {
      setImageOrientation(
        probe.naturalHeight > probe.naturalWidth ? 'vertical' : 'landscape'
      );
    };
    probe.src = objUrl;

    return () => {
      URL.revokeObjectURL(objUrl);
    };
  }, [imageFile]);

  const segregated = useMemo(() => {
    const landscape: Array<{ item: MotivationMediaItem; index: number }> = [];
    const vertical: Array<{ item: MotivationMediaItem; index: number }> = [];
    const audioOnly: Array<{ item: MotivationMediaItem; index: number }> = [];

    motivationMedia.forEach((item, index) => {
      if (!item.imageUrl) {
        audioOnly.push({ item, index });
      } else if (item.imageOrientation === 'vertical') {
        vertical.push({ item, index });
      } else {
        landscape.push({ item, index });
      }
    });

    return { landscape, vertical, audioOnly };
  }, [motivationMedia]);

  const ensureAudioCtx = () => {
    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
    }
    return { ctx: audioCtxRef.current, analyser: analyserRef.current! };
  };

  const togglePlay = async () => {
    if (!currentTrack?.audioUrl) {
      pushToast({
        type: 'info',
        title: 'Visual-Only Item',
        description:
          'This item has no MP3 audio track attached. Add an MP3 track to play audio.',
      });
      return;
    }

    const { ctx, analyser } = ensureAudioCtx();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    if (!audioRef.current) return;
    if (!sourceConnectedRef.current) {
      try {
        const src = ctx.createMediaElementSource(audioRef.current);
        src.connect(analyser);
        analyser.connect(ctx.destination);
        sourceConnectedRef.current = true;
      } catch {
        // Fallback to procedural pulse if CORS prevents MediaElementSource binding
      }
    }

    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      try {
        await audioRef.current.play();
        setIsPlaying(true);
      } catch {
        pushToast({
          type: 'error',
          title: 'Audio Playback Error',
          description: 'Check MP3 file format or Firebase Storage CORS configuration.',
        });
      }
    }
  };

  const switchTrack = (nextIdx: number) => {
    if (motivationMedia.length === 0) return;
    audioRef.current?.pause();
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setTrackIndex((nextIdx + motivationMedia.length) % motivationMedia.length);
  };

  const handleUploadScene = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !title.trim()) return;
    if (!imageFile && !audioFile) {
      pushToast({
        type: 'error',
        title: 'Add an Image or MP3 Track',
        description:
          'Upload at least a backdrop image, an MP3 audio track, or both together.',
      });
      return;
    }

    setUploading(true);
    try {
      const [imgRes, audRes] = await Promise.all([
        imageFile
          ? uploadUserFile({
              uid: user.uid,
              folder: 'motivation',
              file: imageFile,
              fileNamePrefix: 'wallpaper',
            })
          : Promise.resolve(null),
        audioFile
          ? uploadUserFile({
              uid: user.uid,
              folder: 'motivation',
              file: audioFile,
              fileNamePrefix: 'track',
            })
          : Promise.resolve(null),
      ]);

      const defaultSubtitle =
        imgRes && audRes
          ? 'Paired Visual + MP3 Focus Track'
          : audRes
            ? 'MP3 Audio Focus Track'
            : imageOrientation === 'vertical'
              ? 'Vertical Portrait Focus'
              : 'Landscape Focus Backdrop';

      await saveMotivationItem({
        id: createId('motiv'),
        title: title.trim(),
        subtitle: subtitle.trim() || defaultSubtitle,
        quote: quote.trim(),
        imageUrl: imgRes?.url,
        imageStoragePath: imgRes?.storagePath,
        imageOrientation: imgRes ? imageOrientation : undefined,
        audioUrl: audRes?.url,
        audioStoragePath: audRes?.storagePath,
        createdAtMs: Date.now(),
        isBuiltIn: false,
      });

      setUploadOpen(false);
      setTitle('');
      setSubtitle('');
      setQuote('');
      setImageFile(null);
      setImageOrientation('landscape');
      setAudioFile(null);
      setTrackIndex(0);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Studio Upload Failed',
        description: err instanceof Error ? err.message : 'Unable to upload files.',
      });
    } finally {
      setUploading(false);
    }
  };

  if (isMobile) {
    return (
      <div className="min-h-[65vh] flex items-center justify-center p-4">
        <TiltCard className="max-w-md w-full p-8 text-center spotlight-amber">
          <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-accent-amber/20 border border-accent-amber/40 flex items-center justify-center">
            <Monitor className="w-7 h-7 text-accent-amber" />
          </div>
          <h1 className="text-xl font-bold text-white">Desktop-Only Immersive Studio</h1>
          <p className="text-sm text-slate-300 mt-2 leading-relaxed">
            The Motivation Studio pairs your focus images and MP3 tracks with Web Audio API 3D WebGL visualizers and is crafted exclusively for desktop viewports (≥ 768px).
          </p>
        </TiltCard>
      </div>
    );
  }

  const isCurrentVertical =
    Boolean(currentTrack?.imageUrl) && currentTrack?.imageOrientation === 'vertical';

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">
            Motivation Studio
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Segregated Landscape &amp; Vertical focus gallery, optional MP3 audio, and enlargeable lightbox view.
          </p>
        </div>
        <MagneticButton
          variant="amber"
          className="rounded-full"
          onClick={() => setUploadOpen(true)}
        >
          <Plus className="w-4 h-4" />
          Add Studio Media
        </MagneticButton>
      </div>

      {/* Empty State when user hasn't added any Studio items yet */}
      {!currentTrack ? (
        <TiltCard className="p-12 text-center spotlight-amber">
          <div className="max-w-md mx-auto space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center shadow-[0_0_28px_rgba(245,158,11,0.25)]">
              <Headphones className="w-8 h-8 text-accent-amber" />
            </div>
            <h2 className="text-2xl font-bold text-white">
              Your Motivation Studio Is Ready
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Upload a Landscape (16:9) or Vertical (9:16) image, an MP3 track, or pair both together. Items are automatically segregated by size and click-enlargeable.
            </p>
            <div className="pt-2">
              <MagneticButton
                variant="amber"
                className="rounded-full px-6 py-3"
                onClick={() => setUploadOpen(true)}
              >
                <Upload className="w-4 h-4" />
                Add Your First Image or MP3
              </MagneticButton>
            </div>
          </div>
        </TiltCard>
      ) : (
        <>
          {/* Main Stage (adapts cleanly for Landscape vs Vertical vs Audio-Only) */}
          <div className="relative rounded-3xl overflow-hidden obsidian-glass-elevated specular-border min-h-[520px] flex flex-col justify-between spotlight-warm-horizon">
            {currentTrack.imageUrl ? (
              <motion.img
                key={currentTrack.imageUrl}
                src={currentTrack.imageUrl}
                alt={currentTrack.title}
                initial={{ opacity: 0.4, scale: 1.04 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.7 }}
                className={`absolute inset-0 w-full h-full object-cover ${
                  isCurrentVertical ? 'blur-2xl opacity-35 scale-110' : ''
                }`}
              />
            ) : (
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-[radial-gradient(circle_at_70%_40%,rgba(0,240,255,0.18),transparent_48%),radial-gradient(circle_at_25%_75%,rgba(245,158,11,0.2),transparent_55%)]"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#07090F] via-[#07090F]/55 to-[#07090F]/45" />

            <div className="relative z-10 flex-1 grid grid-cols-12 items-center p-8 gap-6">
              <div className={`${isCurrentVertical ? 'col-span-5' : 'col-span-6'} space-y-4`}>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full obsidian-glass text-xs font-mono text-accent-amber">
                    {currentTrack.audioUrl ? (
                      <Headphones className="w-3.5 h-3.5" />
                    ) : (
                      <ImageIcon className="w-3.5 h-3.5" />
                    )}
                    {currentTrack.imageUrl && currentTrack.audioUrl
                      ? 'PAIRED IMAGE + MP3'
                      : currentTrack.audioUrl
                        ? 'MP3 AUDIO TRACK'
                        : isCurrentVertical
                          ? 'VERTICAL PORTRAIT (9:16)'
                          : 'LANDSCAPE BACKDROP (16:9)'}
                  </div>
                  {currentTrack.imageUrl && (
                    <button
                      type="button"
                      onClick={() => setEnlargedItem(currentTrack)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full obsidian-glass hover:border-accent-cyan/60 text-xs font-semibold text-white transition-all"
                    >
                      <Maximize2 className="w-3.5 h-3.5 text-accent-cyan" />
                      Enlarge View
                    </button>
                  )}
                </div>

                <h2 className="text-4xl font-extrabold text-white tracking-tight">
                  {currentTrack.title}
                </h2>
                {currentTrack.subtitle && (
                  <p className="text-sm font-medium text-accent-cyan/90">
                    {currentTrack.subtitle}
                  </p>
                )}
                {currentTrack.quote && (
                  <blockquote className="text-lg text-slate-200 italic border-l-2 border-accent-amber/70 pl-4 max-w-lg leading-relaxed">
                    “{currentTrack.quote}”
                  </blockquote>
                )}
              </div>

              {isCurrentVertical && currentTrack.imageUrl ? (
                <div className="col-span-7 flex items-center justify-center gap-6">
                  <div
                    onClick={() => setEnlargedItem(currentTrack)}
                    title="Click to enlarge vertical view"
                    className="cursor-pointer group relative aspect-[9/16] h-[360px] rounded-3xl overflow-hidden border-2 border-white/20 shadow-[0_24px_60px_rgba(0,0,0,0.85)] bg-black/50 shrink-0"
                  >
                    <img
                      src={currentTrack.imageUrl}
                      alt={currentTrack.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-full bg-black/70 backdrop-blur-md border border-white/20 text-[10px] font-semibold text-white flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Maximize2 className="w-3 h-3 text-accent-cyan" />
                      Enlarge
                    </div>
                  </div>
                  <div className="flex-1 h-72">
                    <AudioVisualizer3D
                      analyser={analyserRef.current}
                      isPlaying={isPlaying}
                    />
                  </div>
                </div>
              ) : (
                <div className="col-span-6 h-80">
                  <AudioVisualizer3D
                    analyser={analyserRef.current}
                    isPlaying={isPlaying}
                  />
                </div>
              )}
            </div>

            <div className="relative z-10 p-6 border-t border-white/10 obsidian-glass-elevated">
              <audio
                ref={audioRef}
                src={currentTrack.audioUrl || undefined}
                crossOrigin="anonymous"
                onTimeUpdate={() =>
                  setCurrentTime(audioRef.current?.currentTime || 0)
                }
                onLoadedMetadata={() =>
                  setDuration(audioRef.current?.duration || 0)
                }
                onEnded={() => switchTrack(trackIndex + 1)}
              />

              <div className="flex items-center gap-4">
                <button
                  type="button"
                  disabled={motivationMedia.length <= 1}
                  onClick={() => switchTrack(trackIndex - 1)}
                  aria-label="Previous item"
                  className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 disabled:opacity-35"
                >
                  <SkipBack className="w-4 h-4" />
                </button>

                {currentTrack.audioUrl ? (
                  <MagneticButton
                    variant="amber"
                    className="w-12 h-12 rounded-full p-0"
                    onClick={() => void togglePlay()}
                  >
                    {isPlaying ? (
                      <Pause className="w-5 h-5" />
                    ) : (
                      <Play className="w-5 h-5 ml-0.5" />
                    )}
                  </MagneticButton>
                ) : (
                  <div className="px-3.5 py-2 rounded-full bg-white/[0.06] border border-white/10 text-xs font-mono text-slate-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-accent-amber" />
                    Visual Only
                  </div>
                )}

                <button
                  type="button"
                  disabled={motivationMedia.length <= 1}
                  onClick={() => switchTrack(trackIndex + 1)}
                  aria-label="Next item"
                  className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 disabled:opacity-35"
                >
                  <SkipForward className="w-4 h-4" />
                </button>

                <div className="flex-1 flex items-center gap-3">
                  <span className="font-mono text-xs text-slate-400 w-16 text-right">
                    {currentTrack.audioUrl
                      ? formatDurationHMS(currentTime).slice(3)
                      : '—'}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={duration || 100}
                    disabled={!currentTrack.audioUrl}
                    value={currentTime}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (audioRef.current) audioRef.current.currentTime = val;
                      setCurrentTime(val);
                    }}
                    className="flex-1 accent-[#F59E0B] cursor-pointer disabled:opacity-35"
                  />
                  <span className="font-mono text-xs text-slate-400 w-16">
                    {currentTrack.audioUrl
                      ? formatDurationHMS(duration).slice(3)
                      : 'VISUAL'}
                  </span>
                </div>

                {currentTrack.audioUrl && (
                  <div className="flex items-center gap-2 w-32">
                    <Volume2 className="w-4 h-4 text-slate-400" />
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={volume}
                      onChange={(e) => setVolume(Number(e.target.value))}
                      className="w-full accent-[#00F0FF] cursor-pointer"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Segregated Gallery Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'all', label: `All (${motivationMedia.length})` },
                  {
                    id: 'landscape',
                    label: `Landscape 16:9 (${segregated.landscape.length})`,
                  },
                  {
                    id: 'vertical',
                    label: `Vertical 9:16 (${segregated.vertical.length})`,
                  },
                  {
                    id: 'audio',
                    label: `Audio Only (${segregated.audioOnly.length})`,
                  },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setStudioFilter(pill.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                    studioFilter === pill.id
                      ? 'bg-amber-500/20 border-amber-400/70 text-amber-100 shadow-[0_0_16px_rgba(245,158,11,0.25)]'
                      : 'obsidian-glass border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
            <span className="text-[11px] font-mono text-slate-500">
              Click any card to focus • Click Enlarge to inspect full resolution
            </span>
          </div>

          {/* Section 1: Landscape Gallery (16:9 Widescreen Cards) */}
          {(studioFilter === 'all' || studioFilter === 'landscape') &&
            segregated.landscape.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-slate-300">
                  <Monitor className="w-4 h-4 text-accent-cyan" />
                  <span>Landscape Backdrops (16:9)</span>
                </div>
                <div className="grid grid-cols-3 gap-4">
                  {segregated.landscape.map(({ item, index }) => (
                    <TiltCard
                      key={item.id}
                      className={`p-3.5 cursor-pointer transition-colors ${
                        index === trackIndex ? 'border-accent-amber/70' : ''
                      }`}
                    >
                      <div onClick={() => switchTrack(index)} className="space-y-3">
                        <div className="relative aspect-video w-full rounded-xl overflow-hidden border border-white/10 bg-black/50 group">
                          <img
                            src={item.imageUrl}
                            alt={item.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEnlargedItem(item);
                            }}
                            aria-label="Enlarge landscape image"
                            className="absolute top-2 right-2 px-2.5 py-1 rounded-full bg-black/75 border border-white/20 text-[10px] font-semibold text-white flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity hover:border-accent-cyan"
                          >
                            <Maximize2 className="w-3 h-3 text-accent-cyan" />
                            Enlarge
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-white truncate">
                              {item.title}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {item.audioUrl ? 'Landscape + MP3' : 'Landscape Visual'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void deleteMotivationItem(item);
                            }}
                            aria-label="Delete scene"
                            className="p-1.5 text-slate-500 hover:text-accent-crimson shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </TiltCard>
                  ))}
                </div>
              </div>
            )}

          {/* Section 2: Vertical Gallery (9:16 Portrait Cards) */}
          {(studioFilter === 'all' || studioFilter === 'vertical') &&
            segregated.vertical.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-slate-300">
                  <Smartphone className="w-4 h-4 text-accent-amber" />
                  <span>Vertical Portraits (9:16)</span>
                </div>
                <div className="grid grid-cols-4 lg:grid-cols-5 gap-4">
                  {segregated.vertical.map(({ item, index }) => (
                    <TiltCard
                      key={item.id}
                      className={`p-3 cursor-pointer transition-colors ${
                        index === trackIndex ? 'border-accent-amber/70' : ''
                      }`}
                    >
                      <div onClick={() => switchTrack(index)} className="space-y-2.5">
                        <div className="relative aspect-[9/16] w-full rounded-2xl overflow-hidden border border-white/10 bg-black/60 group">
                          <img
                            src={item.imageUrl}
                            alt={item.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEnlargedItem(item);
                            }}
                            aria-label="Enlarge vertical image"
                            className="absolute top-2 right-2 px-2.5 py-1 rounded-full bg-black/75 border border-white/20 text-[10px] font-semibold text-white flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity hover:border-accent-cyan"
                          >
                            <Maximize2 className="w-3 h-3 text-accent-cyan" />
                            Enlarge
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">
                              {item.title}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate">
                              {item.audioUrl ? 'Vertical + MP3' : 'Vertical Visual'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void deleteMotivationItem(item);
                            }}
                            aria-label="Delete scene"
                            className="p-1 text-slate-500 hover:text-accent-crimson shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </TiltCard>
                  ))}
                </div>
              </div>
            )}

          {/* Section 3: Audio-Only Tracks */}
          {(studioFilter === 'all' || studioFilter === 'audio') &&
            segregated.audioOnly.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-slate-300">
                  <Music className="w-4 h-4 text-accent-cyan" />
                  <span>Audio-Only Tracks (MP3)</span>
                </div>
                <div className="grid grid-cols-3 gap-4">
                  {segregated.audioOnly.map(({ item, index }) => (
                    <TiltCard
                      key={item.id}
                      className={`p-4 cursor-pointer transition-colors ${
                        index === trackIndex ? 'border-accent-cyan/70' : ''
                      }`}
                    >
                      <div
                        onClick={() => switchTrack(index)}
                        className="flex items-center gap-3"
                      >
                        <div className="w-12 h-12 rounded-xl bg-accent-cyan/10 border border-accent-cyan/35 flex items-center justify-center shrink-0">
                          <Music className="w-5 h-5 text-accent-cyan" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-white truncate">
                            {item.title}
                          </div>
                          <div className="text-xs text-slate-400 truncate">
                            MP3 Audio Only
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void deleteMotivationItem(item);
                          }}
                          aria-label="Delete track"
                          className="p-1.5 text-slate-500 hover:text-accent-crimson"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </TiltCard>
                  ))}
                </div>
              </div>
            )}
        </>
      )}

      {/* Upload Modal with Landscape vs Vertical Orientation Buttons + Live Size Preview */}
      <ModalDrawer
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Add Studio Media (Image and/or MP3)"
        subtitle="Select Landscape or Vertical layout so your image is segregated by size on the page."
      >
        <form onSubmit={(e) => void handleUploadScene(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Title *
            </label>
            <input
              required
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Midnight Synthwave GATE Sprint"
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Subtitle (Optional)
            </label>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="e.g., 110 BPM Focus Track"
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Motivational Quote (Optional)
            </label>
            <input
              type="text"
              value={quote}
              onChange={(e) => setQuote(e.target.value)}
              placeholder="Optional personal reminder..."
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-sm text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Backdrop Image (Optional)
              </label>
              <label className="flex items-center gap-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-dashed border-white/20 hover:border-accent-amber/55 px-3.5 py-3 cursor-pointer transition-all">
                <Upload className="w-4 h-4 text-accent-amber shrink-0" />
                <span className="text-xs text-slate-200 truncate">
                  {imageFile ? imageFile.name : 'Choose Image (Optional)'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                  className="sr-only"
                />
              </label>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                MP3 Audio Track (Optional)
              </label>
              <label className="flex items-center gap-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-dashed border-white/20 hover:border-accent-cyan/55 px-3.5 py-3 cursor-pointer transition-all">
                <Music className="w-4 h-4 text-accent-cyan shrink-0" />
                <span className="text-xs text-slate-200 truncate">
                  {audioFile ? audioFile.name : 'Choose MP3 (Optional)'}
                </span>
                <input
                  type="file"
                  accept="audio/mpeg,audio/*"
                  onChange={(e) => setAudioFile(e.target.files?.[0] || null)}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {/* Explicit Landscape vs Vertical View Selector */}
          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">
                Image View &amp; Size Segregation
              </span>
              <span className="text-[10px] font-mono text-slate-400">
                Choose how this image displays
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setImageOrientation('landscape')}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold border flex items-center justify-center gap-2 transition-all ${
                  imageOrientation === 'landscape'
                    ? 'bg-accent-cyan/20 border-accent-cyan/70 text-white shadow-[0_0_18px_rgba(0,240,255,0.22)]'
                    : 'bg-black/40 border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                <Monitor className="w-4 h-4 text-accent-cyan" />
                Landscape View (16:9)
              </button>
              <button
                type="button"
                onClick={() => setImageOrientation('vertical')}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold border flex items-center justify-center gap-2 transition-all ${
                  imageOrientation === 'vertical'
                    ? 'bg-accent-amber/20 border-accent-amber/70 text-amber-100 shadow-[0_0_18px_rgba(245,158,11,0.24)]'
                    : 'bg-black/40 border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                <Smartphone className="w-4 h-4 text-accent-amber" />
                Vertical View (9:16)
              </button>
            </div>

            {imagePreviewUrl && (
              <div className="pt-1 flex justify-center">
                <div
                  className={`rounded-xl overflow-hidden border border-white/20 bg-black/60 ${
                    imageOrientation === 'vertical'
                      ? 'aspect-[9/16] w-28'
                      : 'aspect-video w-full max-w-xs'
                  }`}
                >
                  <img
                    src={imagePreviewUrl}
                    alt="Selected orientation preview"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            )}
          </div>

          <p className="text-[11px] text-slate-400">
            At least one file (Image or MP3) is needed. Both can be used independently or paired.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <MagneticButton variant="ghost" onClick={() => setUploadOpen(false)}>
              Cancel
            </MagneticButton>
            <MagneticButton type="submit" variant="amber" disabled={uploading}>
              <Upload className="w-4 h-4" />
              {uploading ? 'Uploading...' : 'Save to Studio'}
            </MagneticButton>
          </div>
        </form>
      </ModalDrawer>

      {/* Enlarge Full-Resolution Lightbox View */}
      <ModalDrawer
        open={Boolean(enlargedItem)}
        onClose={() => setEnlargedItem(null)}
        title={enlargedItem?.title || ''}
        subtitle={
          enlargedItem
            ? `${
                enlargedItem.imageOrientation === 'vertical'
                  ? 'Vertical Portrait (9:16)'
                  : 'Landscape Backdrop (16:9)'
              }${enlargedItem.subtitle ? ` • ${enlargedItem.subtitle}` : ''}`
            : undefined
        }
        maxWidthClass="max-w-5xl"
      >
        {enlargedItem?.imageUrl && (
          <div className="space-y-4">
            <div className="flex justify-center rounded-2xl bg-black/60 border border-white/10 p-3">
              <img
                src={enlargedItem.imageUrl}
                alt={enlargedItem.title}
                className="max-h-[72vh] w-auto max-w-full object-contain rounded-xl"
              />
            </div>
            {enlargedItem.quote && (
              <blockquote className="text-sm text-slate-200 italic border-l-2 border-accent-amber pl-3">
                “{enlargedItem.quote}”
              </blockquote>
            )}
            <div className="flex items-center justify-end">
              <a
                href={enlargedItem.imageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent-cyan hover:underline"
              >
                Open Full Image in New Tab
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        )}
      </ModalDrawer>
    </div>
  );
}
