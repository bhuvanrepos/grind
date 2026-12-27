import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Headphones,
  Image as ImageIcon,
  Layers,
  ListMusic,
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
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useViewport } from '../hooks/useViewport';
import { useResolvedMediaUrl } from '../hooks/useResolvedMediaUrl';
import { useToast } from '../contexts/ToastContext';
import { uploadUserFile } from '../services/storageService';
import { AudioVisualizer3D } from '../components/three/AudioVisualizer3D';
import { TiltCard } from '../components/ui/TiltCard';
import { MagneticButton } from '../components/ui/MagneticButton';
import { ModalDrawer } from '../components/ui/ModalDrawer';
import type {
  MotivationMediaItem,
  StudioAudioTrack,
  StudioCarouselImage,
} from '../types/models';
import { createId } from '../utils/uid';
import { formatDurationHMS } from '../utils/time';

type StudioFilter = 'all' | 'landscape' | 'vertical' | 'audio';

const MAX_CAROUSEL_PHOTOS = 10;
const SLIDESHOW_DURATION_MS = 15_000;

function getCarouselImages(item: MotivationMediaItem | null): StudioCarouselImage[] {
  if (!item) return [];
  if (item.images && item.images.length > 0) {
    return item.images;
  }
  if (item.imageUrl) {
    return [
      {
        url: item.imageUrl,
        storagePath: item.imageStoragePath || '',
        orientation: item.imageOrientation || 'landscape',
      },
    ];
  }
  return [];
}

function getCarouselAudioTracks(item: MotivationMediaItem | null): StudioAudioTrack[] {
  if (!item) return [];
  if (item.audioTracks && item.audioTracks.length > 0) {
    return item.audioTracks;
  }
  if (item.audioUrl) {
    return [
      {
        id: `${item.id}-primary`,
        title: item.title,
        url: item.audioUrl,
        storagePath: item.audioStoragePath || '',
      },
    ];
  }
  return [];
}

interface QueueEntry {
  key: string;
  carouselIndex: number;
  audioIndex: number;
  carouselId: string;
  carouselTitle: string;
  trackTitle: string;
  url: string;
  photoCount: number;
  orientation: 'landscape' | 'vertical' | 'none';
}

export function MotivationPage() {
  const { user, motivationMedia, saveMotivationItem, deleteMotivationItem } = useApp();
  const { isMobile } = useViewport();
  const { pushToast } = useToast();

  const [trackIndex, setTrackIndex] = useState(0);
  const [audioTrackIndex, setAudioTrackIndex] = useState(0);
  const [slideIndex, setSlideIndex] = useState(0);
  const [slideProgressPct, setSlideProgressPct] = useState(0);
  const [slideCountdownSec, setSlideCountdownSec] = useState(15);

  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(0.75);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [studioFilter, setStudioFilter] = useState<StudioFilter>('all');

  const [enlargedState, setEnlargedState] = useState<{
    item: MotivationMediaItem;
    index: number;
  } | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceConnectedRef = useRef<boolean>(false);
  const autoPlayPendingRef = useRef<boolean>(false);
  const slideStartedAtRef = useRef<number>(Date.now());

  const [uploadOpen, setUploadOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [quote, setQuote] = useState('');
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [imagePreviewUrls, setImagePreviewUrls] = useState<string[]>([]);
  const [imageOrientation, setImageOrientation] = useState<'landscape' | 'vertical'>(
    'landscape'
  );
  const [audioFiles, setAudioFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);

  const currentTrack = motivationMedia[trackIndex] || motivationMedia[0] || null;
  const currentImages = useMemo(() => getCarouselImages(currentTrack), [currentTrack]);
  const currentAudioTracks = useMemo(
    () => getCarouselAudioTracks(currentTrack),
    [currentTrack]
  );
  const activeSlide = currentImages[slideIndex] || currentImages[0] || null;
  const activeAudio =
    currentAudioTracks[audioTrackIndex] || currentAudioTracks[0] || null;
  const resolvedAudioUrl = useResolvedMediaUrl(activeAudio?.url);

  // Ordered playlist of all MP3s across all Carousels in sequence
  const flatMp3Queue = useMemo<QueueEntry[]>(() => {
    const queue: QueueEntry[] = [];
    motivationMedia.forEach((carousel, cIdx) => {
      const photos = getCarouselImages(carousel);
      const tracks = getCarouselAudioTracks(carousel);
      tracks.forEach((trk, aIdx) => {
        queue.push({
          key: `${carousel.id}-${trk.id}-${aIdx}`,
          carouselIndex: cIdx,
          audioIndex: aIdx,
          carouselId: carousel.id,
          carouselTitle: carousel.title,
          trackTitle: trk.title,
          url: trk.url,
          photoCount: photos.length,
          orientation:
            photos.length > 0 ? photos[0].orientation || carousel.imageOrientation || 'landscape' : 'none',
        });
      });
    });
    return queue;
  }, [motivationMedia]);

  useEffect(() => {
    if (motivationMedia.length === 0) {
      setIsPlaying(false);
      setTrackIndex(0);
      setAudioTrackIndex(0);
      setSlideIndex(0);
      return;
    }
    if (trackIndex >= motivationMedia.length) {
      setTrackIndex(0);
      setAudioTrackIndex(0);
      setSlideIndex(0);
    }
  }, [motivationMedia.length, trackIndex]);

  useEffect(() => {
    if (slideIndex >= currentImages.length && currentImages.length > 0) {
      setSlideIndex(0);
    }
  }, [currentImages.length, slideIndex]);

  useEffect(() => {
    if (audioTrackIndex >= currentAudioTracks.length && currentAudioTracks.length > 0) {
      setAudioTrackIndex(0);
    }
  }, [audioTrackIndex, currentAudioTracks.length]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

  // Previews for up to 10 selected Carousel photos in upload modal
  useEffect(() => {
    if (imageFiles.length === 0) {
      setImagePreviewUrls([]);
      return;
    }
    const urls = imageFiles.map((f) => URL.createObjectURL(f));
    setImagePreviewUrls(urls);

    const probe = new Image();
    probe.onload = () => {
      setImageOrientation(
        probe.naturalHeight > probe.naturalWidth ? 'vertical' : 'landscape'
      );
    };
    probe.src = urls[0];

    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [imageFiles]);

  // 15-second Carousel photo slideshow synced while its respective MP3 is playing
  useEffect(() => {
    if (!isPlaying || !activeAudio || currentImages.length <= 1) {
      setSlideProgressPct(0);
      setSlideCountdownSec(15);
      return;
    }

    slideStartedAtRef.current = Date.now();
    setSlideProgressPct(0);
    setSlideCountdownSec(15);

    const ticker = window.setInterval(() => {
      const elapsed = Date.now() - slideStartedAtRef.current;
      if (elapsed >= SLIDESHOW_DURATION_MS) {
        slideStartedAtRef.current = Date.now();
        setSlideIndex((prev) => (prev + 1) % currentImages.length);
        setSlideProgressPct(0);
        setSlideCountdownSec(15);
      } else {
        setSlideProgressPct(Math.min(100, (elapsed / SLIDESHOW_DURATION_MS) * 100));
        setSlideCountdownSec(
          Math.max(1, Math.ceil((SLIDESHOW_DURATION_MS - elapsed) / 1000))
        );
      }
    }, 250);

    return () => window.clearInterval(ticker);
  }, [isPlaying, activeAudio?.url, currentImages.length, trackIndex, slideIndex]);

  const segregated = useMemo(() => {
    const landscape: Array<{ item: MotivationMediaItem; index: number }> = [];
    const vertical: Array<{ item: MotivationMediaItem; index: number }> = [];
    const audioOnly: Array<{ item: MotivationMediaItem; index: number }> = [];

    motivationMedia.forEach((item, index) => {
      const photos = getCarouselImages(item);
      if (photos.length === 0) {
        audioOnly.push({ item, index });
      } else if (
        (photos[0]?.orientation || item.imageOrientation) === 'vertical'
      ) {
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

  const playCurrentAudioElement = async () => {
    if (!audioRef.current) return;
    const { ctx, analyser } = ensureAudioCtx();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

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

    try {
      await audioRef.current.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
      pushToast({
        type: 'error',
        title: 'Audio Playback Error',
        description: 'Check MP3 file format or Firebase Storage CORS configuration.',
      });
    }
  };

  // Auto-start playback when switching to a queued MP3 / next Carousel
  useEffect(() => {
    if (!autoPlayPendingRef.current || !resolvedAudioUrl || !audioRef.current) return;
    autoPlayPendingRef.current = false;
    audioRef.current.load();
    void playCurrentAudioElement();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackIndex, audioTrackIndex, resolvedAudioUrl]);

  const togglePlay = async () => {
    if (!activeAudio?.url) {
      pushToast({
        type: 'info',
        title: 'Visual-Only Carousel',
        description:
          'This carousel has no MP3 track attached. Click any MP3 in the queue below or attach an MP3.',
      });
      return;
    }

    if (isPlaying) {
      audioRef.current?.pause();
      setIsPlaying(false);
    } else if (!resolvedAudioUrl) {
      autoPlayPendingRef.current = true;
    } else {
      await playCurrentAudioElement();
    }
  };

  const switchTrack = (nextIdx: number, nextAudioIdx = 0, autoPlay = false) => {
    if (motivationMedia.length === 0) return;
    audioRef.current?.pause();
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setSlideIndex(0);
    slideStartedAtRef.current = Date.now();
    autoPlayPendingRef.current = autoPlay;
    setTrackIndex((nextIdx + motivationMedia.length) % motivationMedia.length);
    setAudioTrackIndex(nextAudioIdx);
  };

  const selectMp3FromQueue = (entry: QueueEntry) => {
    if (
      entry.carouselIndex === trackIndex &&
      entry.audioIndex === audioTrackIndex &&
      activeAudio?.url === entry.url
    ) {
      void togglePlay();
      return;
    }
    audioRef.current?.pause();
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    if (entry.carouselIndex !== trackIndex) {
      setSlideIndex(0);
    }
    slideStartedAtRef.current = Date.now();
    autoPlayPendingRef.current = true;
    setTrackIndex(entry.carouselIndex);
    setAudioTrackIndex(entry.audioIndex);
  };

  // Sequential playback on MP3 completion: advances through MP3s -> next Carousel -> stops at final MP3
  const handleAudioEnded = () => {
    const currentPos = flatMp3Queue.findIndex(
      (q) => q.carouselIndex === trackIndex && q.audioIndex === audioTrackIndex
    );

    if (currentPos !== -1 && currentPos + 1 < flatMp3Queue.length) {
      const nextEntry = flatMp3Queue[currentPos + 1];
      setCurrentTime(0);
      setDuration(0);
      if (nextEntry.carouselIndex !== trackIndex) {
        setSlideIndex(0);
      }
      slideStartedAtRef.current = Date.now();
      autoPlayPendingRef.current = true;
      setTrackIndex(nextEntry.carouselIndex);
      setAudioTrackIndex(nextEntry.audioIndex);
      return;
    }

    // Reached the final MP3 of the last Carousel -> stop completely
    autoPlayPendingRef.current = false;
    setIsPlaying(false);
    setCurrentTime(0);
    pushToast({
      type: 'info',
      title: 'Carousel & MP3 Series Complete',
      description: 'Finished the final track in your Studio queue.',
    });
  };

  const stepSlide = (delta: number) => {
    if (currentImages.length <= 1) return;
    slideStartedAtRef.current = Date.now();
    setSlideProgressPct(0);
    setSlideCountdownSec(15);
    setSlideIndex(
      (prev) => (prev + delta + currentImages.length) % currentImages.length
    );
  };

  const handleSelectImageFiles = (filesList: FileList | null) => {
    if (!filesList || filesList.length === 0) return;
    const incoming = Array.from(filesList);
    setImageFiles((prev) => {
      const combined = [...prev, ...incoming];
      if (combined.length > MAX_CAROUSEL_PHOTOS) {
        pushToast({
          type: 'info',
          title: `Maximum ${MAX_CAROUSEL_PHOTOS} Photos Per Carousel`,
          description: `Kept the first ${MAX_CAROUSEL_PHOTOS} selected photos for your carousel series.`,
        });
      }
      return combined.slice(0, MAX_CAROUSEL_PHOTOS);
    });
  };

  const handleSelectAudioFiles = (filesList: FileList | null) => {
    if (!filesList || filesList.length === 0) return;
    const incoming = Array.from(filesList);
    setAudioFiles((prev) => [...prev, ...incoming]);
  };

  const handleUploadScene = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !title.trim()) return;
    if (imageFiles.length === 0 && audioFiles.length === 0) {
      pushToast({
        type: 'error',
        title: 'Add Photos or MP3 Tracks',
        description:
          'Upload up to 10 carousel photos, one or more MP3 audio tracks, or both together.',
      });
      return;
    }

    setUploading(true);
    try {
      // Dynamic compression cap so even a 10-photo Carousel fits safely inside a single Firestore doc if Storage fallback triggers
      const perImageInlineCap = Math.min(
        240_000,
        Math.floor(680_000 / Math.max(1, imageFiles.length))
      );

      const [uploadedImages, uploadedTracks] = await Promise.all([
        Promise.all(
          imageFiles.map((file, idx) =>
            uploadUserFile({
              uid: user.uid,
              folder: 'motivation',
              file,
              fileNamePrefix: `carousel_${idx + 1}`,
              maxInlineChars: perImageInlineCap,
            }).then(
              (res): StudioCarouselImage => ({
                url: res.url,
                storagePath: res.storagePath,
                orientation: imageOrientation,
              })
            )
          )
        ),
        Promise.all(
          audioFiles.map((file, idx) =>
            uploadUserFile({
              uid: user.uid,
              folder: 'motivation',
              file,
              fileNamePrefix: `track_${idx + 1}`,
            }).then(
              (res): StudioAudioTrack => ({
                id: createId('aud'),
                title: file.name.replace(/\.[^/.]+$/, ''),
                url: res.url,
                storagePath: res.storagePath,
              })
            )
          )
        ),
      ]);

      const firstImg = uploadedImages[0];
      const firstAudio = uploadedTracks[0];
      const photoWord =
        uploadedImages.length > 1
          ? `${uploadedImages.length}-Photo Carousel`
          : uploadedImages.length === 1
            ? imageOrientation === 'vertical'
              ? 'Vertical Portrait'
              : 'Landscape Visual'
            : '';
      const audioWord =
        uploadedTracks.length > 1
          ? `${uploadedTracks.length} MP3 Tracks`
          : uploadedTracks.length === 1
            ? 'MP3 Track'
            : '';

      const defaultSubtitle = [photoWord, audioWord].filter(Boolean).join(' • ');

      await saveMotivationItem({
        id: createId('motiv'),
        title: title.trim(),
        subtitle: subtitle.trim() || defaultSubtitle,
        quote: quote.trim(),
        imageUrl: firstImg?.url,
        imageStoragePath: firstImg?.storagePath,
        imageOrientation: firstImg ? imageOrientation : undefined,
        images: uploadedImages.length > 0 ? uploadedImages : undefined,
        audioUrl: firstAudio?.url,
        audioStoragePath: firstAudio?.storagePath,
        audioTracks: uploadedTracks.length > 0 ? uploadedTracks : undefined,
        createdAtMs: Date.now(),
        isBuiltIn: false,
      });

      setUploadOpen(false);
      setTitle('');
      setSubtitle('');
      setQuote('');
      setImageFiles([]);
      setImageOrientation('landscape');
      setAudioFiles([]);
      setTrackIndex(0);
      setAudioTrackIndex(0);
      setSlideIndex(0);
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
    Boolean(activeSlide?.url) &&
    (activeSlide?.orientation || currentTrack?.imageOrientation) === 'vertical';

  const enlargedPhotos = enlargedState ? getCarouselImages(enlargedState.item) : [];
  const enlargedActivePhoto = enlargedState
    ? enlargedPhotos[enlargedState.index] || enlargedPhotos[0] || null
    : null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">
            Motivation Studio
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Photo series carousels (up to 10 photos • 15s slideshow while MP3 plays), sequential MP3 queue, and enlargeable view.
          </p>
        </div>
        <MagneticButton
          variant="amber"
          className="rounded-full"
          onClick={() => setUploadOpen(true)}
        >
          <Plus className="w-4 h-4" />
          Add Carousel / MP3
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
              Create a Carousel with up to 10 photos in series, attach MP3 tracks, and play through every Carousel one by one with automatic 15-second photo transitions.
            </p>
            <div className="pt-2">
              <MagneticButton
                variant="amber"
                className="rounded-full px-6 py-3"
                onClick={() => setUploadOpen(true)}
              >
                <Upload className="w-4 h-4" />
                Create First Carousel or MP3
              </MagneticButton>
            </div>
          </div>
        </TiltCard>
      ) : (
        <>
          {/* Main Carousel Stage (15-second photo slideshow synced with active MP3) */}
          <div className="relative rounded-3xl overflow-hidden obsidian-glass-elevated specular-border min-h-[540px] flex flex-col justify-between spotlight-warm-horizon">
            {activeSlide?.url ? (
              <AnimatePresence mode="wait">
                <motion.img
                  key={`${currentTrack.id}-${slideIndex}-${activeSlide.url}`}
                  src={activeSlide.url}
                  alt={currentTrack.title}
                  initial={{ opacity: 0.35, scale: 1.03 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0.25 }}
                  transition={{ duration: 0.7, ease: 'easeOut' }}
                  className={`absolute inset-0 w-full h-full object-cover ${
                    isCurrentVertical ? 'blur-2xl opacity-35 scale-110' : ''
                  }`}
                />
              </AnimatePresence>
            ) : (
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-[radial-gradient(circle_at_70%_40%,rgba(0,240,255,0.18),transparent_48%),radial-gradient(circle_at_25%_75%,rgba(245,158,11,0.2),transparent_55%)]"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#07090F] via-[#07090F]/55 to-[#07090F]/45" />

            {/* 15s Slideshow Progress Hairline when Carousel has 2+ photos & MP3 is playing */}
            {currentImages.length > 1 && isPlaying && activeAudio && (
              <div className="relative z-20 h-1 w-full bg-white/10">
                <div
                  className="h-full bg-gradient-to-r from-accent-amber to-accent-cyan transition-[width] duration-200"
                  style={{ width: `${slideProgressPct}%` }}
                />
              </div>
            )}

            <div className="relative z-10 flex-1 grid grid-cols-12 items-center p-8 gap-6">
              <div className={`${isCurrentVertical ? 'col-span-5' : 'col-span-6'} space-y-4`}>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full obsidian-glass text-xs font-mono text-accent-amber">
                    {currentImages.length > 1 ? (
                      <Layers className="w-3.5 h-3.5" />
                    ) : activeAudio ? (
                      <Headphones className="w-3.5 h-3.5" />
                    ) : (
                      <ImageIcon className="w-3.5 h-3.5" />
                    )}
                    {currentImages.length > 1
                      ? `CAROUSEL ${slideIndex + 1}/${currentImages.length}${
                          isPlaying && activeAudio ? ` • 15s (${slideCountdownSec}s)` : ' • 15s SLIDESHOW'
                        }`
                      : activeSlide && activeAudio
                        ? 'PAIRED IMAGE + MP3'
                        : activeAudio
                          ? 'MP3 AUDIO TRACK'
                          : isCurrentVertical
                            ? 'VERTICAL PORTRAIT (9:16)'
                            : 'LANDSCAPE BACKDROP (16:9)'}
                  </div>
                  {activeSlide && (
                    <button
                      type="button"
                      onClick={() =>
                        setEnlargedState({ item: currentTrack, index: slideIndex })
                      }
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
                {activeAudio && (
                  <p className="text-xs font-mono text-amber-200/90 flex items-center gap-1.5">
                    <Music className="w-3.5 h-3.5 text-accent-amber" />
                    Now Loaded: {activeAudio.title}
                    {currentAudioTracks.length > 1
                      ? ` (${audioTrackIndex + 1} of ${currentAudioTracks.length} tracks)`
                      : ''}
                  </p>
                )}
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

                {/* Carousel Slide Dots & Manual Controls (when series has 2+ photos) */}
                {currentImages.length > 1 && (
                  <div className="pt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => stepSlide(-1)}
                      aria-label="Previous slide"
                      className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/10"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <div className="flex items-center gap-1.5">
                      {currentImages.map((img, sIdx) => (
                        <button
                          key={`${img.storagePath}-${sIdx}`}
                          type="button"
                          onClick={() => {
                            slideStartedAtRef.current = Date.now();
                            setSlideProgressPct(0);
                            setSlideCountdownSec(15);
                            setSlideIndex(sIdx);
                          }}
                          title={`Photo ${sIdx + 1}`}
                          className={`h-2 rounded-full transition-all ${
                            sIdx === slideIndex
                              ? 'w-7 bg-accent-amber shadow-[0_0_10px_rgba(245,158,11,0.7)]'
                              : 'w-2 bg-white/30 hover:bg-white/60'
                          }`}
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => stepSlide(1)}
                      aria-label="Next slide"
                      className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/10"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {isCurrentVertical && activeSlide ? (
                <div className="col-span-7 flex items-center justify-center gap-6">
                  <div
                    onClick={() =>
                      setEnlargedState({ item: currentTrack, index: slideIndex })
                    }
                    title="Click to enlarge vertical view"
                    className="cursor-pointer group relative aspect-[9/16] h-[360px] rounded-3xl overflow-hidden border-2 border-white/20 shadow-[0_24px_60px_rgba(0,0,0,0.85)] bg-black/50 shrink-0"
                  >
                    <img
                      src={activeSlide.url}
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
                src={resolvedAudioUrl || undefined}
                crossOrigin={
                  resolvedAudioUrl?.startsWith('http') ? 'anonymous' : undefined
                }
                onTimeUpdate={() =>
                  setCurrentTime(audioRef.current?.currentTime || 0)
                }
                onLoadedMetadata={() =>
                  setDuration(audioRef.current?.duration || 0)
                }
                onEnded={handleAudioEnded}
              />

              <div className="flex items-center gap-4">
                <button
                  type="button"
                  disabled={motivationMedia.length <= 1}
                  onClick={() => switchTrack(trackIndex - 1, 0, isPlaying)}
                  aria-label="Previous carousel"
                  className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 disabled:opacity-35"
                >
                  <SkipBack className="w-4 h-4" />
                </button>

                {activeAudio?.url ? (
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
                  onClick={() => switchTrack(trackIndex + 1, 0, isPlaying)}
                  aria-label="Next carousel"
                  className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 disabled:opacity-35"
                >
                  <SkipForward className="w-4 h-4" />
                </button>

                <div className="flex-1 flex items-center gap-3">
                  <span className="font-mono text-xs text-slate-400 w-16 text-right">
                    {activeAudio?.url
                      ? formatDurationHMS(currentTime).slice(3)
                      : '—'}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={duration || 100}
                    disabled={!activeAudio?.url}
                    value={currentTime}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (audioRef.current) audioRef.current.currentTime = val;
                      setCurrentTime(val);
                    }}
                    className="flex-1 accent-[#F59E0B] cursor-pointer disabled:opacity-35"
                  />
                  <span className="font-mono text-xs text-slate-400 w-16">
                    {activeAudio?.url
                      ? formatDurationHMS(duration).slice(3)
                      : 'VISUAL'}
                  </span>
                </div>

                {activeAudio?.url && (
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

          {/* Bunch of MP3s Directly Under Carousel — Click Any to Play One by One Across Carousels, Stops at Final Track */}
          {flatMp3Queue.length > 0 && (
            <TiltCard className="p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ListMusic className="w-4 h-4 text-accent-amber" />
                  <h3 className="text-sm font-bold text-white">
                    MP3 Playlist Queue ({flatMp3Queue.length} track
                    {flatMp3Queue.length === 1 ? '' : 's'})
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  Click any MP3 to play • Advances to next Carousel automatically • Stops after final MP3
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {flatMp3Queue.map((entry, idx) => {
                  const isActiveEntry =
                    entry.carouselIndex === trackIndex &&
                    entry.audioIndex === audioTrackIndex;
                  return (
                    <button
                      key={entry.key}
                      type="button"
                      onClick={() => selectMp3FromQueue(entry)}
                      className={`text-left rounded-2xl px-3.5 py-2.5 border transition-all flex items-center gap-3 ${
                        isActiveEntry
                          ? 'bg-amber-500/15 border-amber-400/70 shadow-[0_0_18px_rgba(245,158,11,0.2)]'
                          : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/10'
                      }`}
                    >
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 font-mono text-xs font-bold ${
                          isActiveEntry
                            ? 'bg-accent-amber text-black'
                            : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        {isActiveEntry && isPlaying ? (
                          <Pause className="w-3.5 h-3.5" />
                        ) : isActiveEntry ? (
                          <Play className="w-3.5 h-3.5 ml-0.5" />
                        ) : (
                          idx + 1
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-white truncate">
                          {entry.trackTitle}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 truncate">
                          {entry.carouselTitle}
                          {entry.photoCount > 0
                            ? ` • ${entry.photoCount} photo${
                                entry.photoCount > 1 ? 's (15s)' : ''
                              }`
                            : ''}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </TiltCard>
          )}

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
              Click any card to focus • Click Enlarge to inspect full series
            </span>
          </div>

          {/* Section 1: Landscape Gallery (16:9 Widescreen Cards) */}
          {(studioFilter === 'all' || studioFilter === 'landscape') &&
            segregated.landscape.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-slate-300">
                  <Monitor className="w-4 h-4 text-accent-cyan" />
                  <span>Landscape Carousels &amp; Backdrops (16:9)</span>
                </div>
                <div className="grid grid-cols-3 gap-4">
                  {segregated.landscape.map(({ item, index }) => {
                    const photos = getCarouselImages(item);
                    const tracks = getCarouselAudioTracks(item);
                    return (
                      <TiltCard
                        key={item.id}
                        className={`p-3.5 cursor-pointer transition-colors ${
                          index === trackIndex ? 'border-accent-amber/70' : ''
                        }`}
                      >
                        <div onClick={() => switchTrack(index)} className="space-y-3">
                          <div className="relative aspect-video w-full rounded-xl overflow-hidden border border-white/10 bg-black/50 group">
                            <img
                              src={photos[0]?.url || item.imageUrl}
                              alt={item.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            {photos.length > 1 && (
                              <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/75 border border-amber-400/50 text-[10px] font-mono text-amber-200 flex items-center gap-1">
                                <Layers className="w-3 h-3" />
                                {photos.length} photos
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEnlargedState({ item, index: 0 });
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
                                {photos.length > 1
                                  ? `${photos.length}-Photo Carousel`
                                  : 'Landscape Visual'}
                                {tracks.length > 0 ? ` • ${tracks.length} MP3` : ''}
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
                    );
                  })}
                </div>
              </div>
            )}

          {/* Section 2: Vertical Gallery (9:16 Portrait Cards) */}
          {(studioFilter === 'all' || studioFilter === 'vertical') &&
            segregated.vertical.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-slate-300">
                  <Smartphone className="w-4 h-4 text-accent-amber" />
                  <span>Vertical Carousels &amp; Portraits (9:16)</span>
                </div>
                <div className="grid grid-cols-4 lg:grid-cols-5 gap-4">
                  {segregated.vertical.map(({ item, index }) => {
                    const photos = getCarouselImages(item);
                    const tracks = getCarouselAudioTracks(item);
                    return (
                      <TiltCard
                        key={item.id}
                        className={`p-3 cursor-pointer transition-colors ${
                          index === trackIndex ? 'border-accent-amber/70' : ''
                        }`}
                      >
                        <div onClick={() => switchTrack(index)} className="space-y-2.5">
                          <div className="relative aspect-[9/16] w-full rounded-2xl overflow-hidden border border-white/10 bg-black/60 group">
                            <img
                              src={photos[0]?.url || item.imageUrl}
                              alt={item.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            {photos.length > 1 && (
                              <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/75 border border-amber-400/50 text-[10px] font-mono text-amber-200 flex items-center gap-1">
                                <Layers className="w-3 h-3" />
                                {photos.length}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEnlargedState({ item, index: 0 });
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
                                {photos.length > 1
                                  ? `${photos.length} Photos`
                                  : 'Vertical Visual'}
                                {tracks.length > 0 ? ` • ${tracks.length} MP3` : ''}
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
                    );
                  })}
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
                  {segregated.audioOnly.map(({ item, index }) => {
                    const tracks = getCarouselAudioTracks(item);
                    return (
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
                              {tracks.length > 1
                                ? `${tracks.length} MP3 Tracks`
                                : 'MP3 Audio Only'}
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
                    );
                  })}
                </div>
              </div>
            )}
        </>
      )}

      {/* Upload Modal: Up to 10 Carousel Photos + 1 or More MP3s + Landscape/Vertical View */}
      <ModalDrawer
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Add Studio Carousel (Up to 10 Photos) & MP3s"
        subtitle="Upload up to 10 photos in series (auto-slides every 15s during MP3 playback) and attach one or more MP3 tracks."
      >
        <form onSubmit={(e) => void handleUploadScene(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Carousel / Scene Title *
            </label>
            <input
              required
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., GATE CS Morning Momentum Series"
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
              placeholder="e.g., 15s Photo Series + Focus BGM"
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
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-300">
                  Carousel Photos (Up to 10)
                </label>
                <span className="text-[10px] font-mono text-amber-300">
                  {imageFiles.length}/{MAX_CAROUSEL_PHOTOS}
                </span>
              </div>
              <label className="flex items-center gap-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-dashed border-white/20 hover:border-accent-amber/55 px-3.5 py-3 cursor-pointer transition-all">
                <Upload className="w-4 h-4 text-accent-amber shrink-0" />
                <span className="text-xs text-slate-200 truncate">
                  {imageFiles.length > 0
                    ? `${imageFiles.length} photo${imageFiles.length > 1 ? 's' : ''} selected (Add more)`
                    : 'Choose 1–10 Photos'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={imageFiles.length >= MAX_CAROUSEL_PHOTOS}
                  onChange={(e) => {
                    handleSelectImageFiles(e.target.files);
                    e.currentTarget.value = '';
                  }}
                  className="sr-only"
                />
              </label>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-300">
                  MP3 Audio Tracks (Optional)
                </label>
                <span className="text-[10px] font-mono text-accent-cyan">
                  {audioFiles.length} selected
                </span>
              </div>
              <label className="flex items-center gap-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-dashed border-white/20 hover:border-accent-cyan/55 px-3.5 py-3 cursor-pointer transition-all">
                <Music className="w-4 h-4 text-accent-cyan shrink-0" />
                <span className="text-xs text-slate-200 truncate">
                  {audioFiles.length > 0
                    ? `${audioFiles.length} MP3${audioFiles.length > 1 ? 's' : ''} queued (Add more)`
                    : 'Choose 1 or More MP3s'}
                </span>
                <input
                  type="file"
                  accept="audio/mpeg,audio/*"
                  multiple
                  onChange={(e) => {
                    handleSelectAudioFiles(e.target.files);
                    e.currentTarget.value = '';
                  }}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {/* Series Thumbnail Strip (Reorder order matches selection 1..10) */}
          {imagePreviewUrls.length > 0 && (
            <div className="rounded-2xl bg-black/30 border border-white/10 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono text-slate-300">
                  Carousel Series Order ({imagePreviewUrls.length}/{MAX_CAROUSEL_PHOTOS})
                </span>
                <button
                  type="button"
                  onClick={() => setImageFiles([])}
                  className="text-[10px] font-mono text-accent-crimson hover:underline"
                >
                  Clear Photos
                </button>
              </div>
              <div className="grid grid-cols-5 gap-2">
                {imagePreviewUrls.map((url, idx) => (
                  <div
                    key={`${url}-${idx}`}
                    className={`relative rounded-lg overflow-hidden border border-white/20 bg-black/60 ${
                      imageOrientation === 'vertical' ? 'aspect-[9/16]' : 'aspect-video'
                    }`}
                  >
                    <img
                      src={url}
                      alt={`Slide ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/80 text-[9px] font-mono text-white">
                      {idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setImageFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={`Remove photo ${idx + 1}`}
                      className="absolute top-1 right-1 w-4 h-4 rounded-full bg-black/80 text-white flex items-center justify-center hover:bg-accent-crimson"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Selected MP3 Chips */}
          {audioFiles.length > 0 && (
            <div className="rounded-2xl bg-black/30 border border-white/10 p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono text-accent-cyan">
                  Attached MP3 Queue ({audioFiles.length})
                </span>
                <button
                  type="button"
                  onClick={() => setAudioFiles([])}
                  className="text-[10px] font-mono text-accent-crimson hover:underline"
                >
                  Clear MP3s
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {audioFiles.map((f, idx) => (
                  <span
                    key={`${f.name}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/10 text-[11px] text-slate-200 max-w-full"
                  >
                    <span className="font-mono text-accent-cyan">{idx + 1}.</span>
                    <span className="truncate max-w-[180px]">{f.name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setAudioFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={`Remove ${f.name}`}
                      className="text-slate-400 hover:text-accent-crimson"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Explicit Landscape vs Vertical View Selector */}
          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">
                Image View &amp; Size Segregation
              </span>
              <span className="text-[10px] font-mono text-slate-400">
                Choose how carousel photos display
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
          </div>

          <p className="text-[11px] text-slate-400">
            At least one photo or MP3 is needed. Carousel photos automatically slideshow every 15 seconds until the carousel&apos;s MP3 completes.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <MagneticButton variant="ghost" onClick={() => setUploadOpen(false)}>
              Cancel
            </MagneticButton>
            <MagneticButton type="submit" variant="amber" disabled={uploading}>
              <Upload className="w-4 h-4" />
              {uploading ? 'Uploading Series...' : 'Save to Studio'}
            </MagneticButton>
          </div>
        </form>
      </ModalDrawer>

      {/* Enlarge Full-Resolution Lightbox View (Supports Stepping Across Carousel Photos) */}
      <ModalDrawer
        open={Boolean(enlargedState && enlargedActivePhoto)}
        onClose={() => setEnlargedState(null)}
        title={enlargedState?.item.title || ''}
        subtitle={
          enlargedState
            ? `${
                (enlargedActivePhoto?.orientation ||
                  enlargedState.item.imageOrientation) === 'vertical'
                  ? 'Vertical Portrait (9:16)'
                  : 'Landscape Backdrop (16:9)'
              }${
                enlargedPhotos.length > 1
                  ? ` • Photo ${enlargedState.index + 1} of ${enlargedPhotos.length}`
                  : ''
              }`
            : undefined
        }
        maxWidthClass="max-w-5xl"
      >
        {enlargedState && enlargedActivePhoto && (
          <div className="space-y-4">
            <div className="relative flex justify-center items-center rounded-2xl bg-black/60 border border-white/10 p-3">
              {enlargedPhotos.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setEnlargedState((prev) =>
                      prev
                        ? {
                            ...prev,
                            index:
                              (prev.index - 1 + enlargedPhotos.length) %
                              enlargedPhotos.length,
                          }
                        : null
                    )
                  }
                  aria-label="Previous enlarged photo"
                  className="absolute left-4 p-2 rounded-full bg-black/75 border border-white/20 text-white hover:border-accent-cyan"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}
              <img
                src={enlargedActivePhoto.url}
                alt={`${enlargedState.item.title} (${enlargedState.index + 1})`}
                className="max-h-[72vh] w-auto max-w-full object-contain rounded-xl"
              />
              {enlargedPhotos.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setEnlargedState((prev) =>
                      prev
                        ? {
                            ...prev,
                            index: (prev.index + 1) % enlargedPhotos.length,
                          }
                        : null
                    )
                  }
                  aria-label="Next enlarged photo"
                  className="absolute right-4 p-2 rounded-full bg-black/75 border border-white/20 text-white hover:border-accent-cyan"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>
            {enlargedState.item.quote && (
              <blockquote className="text-sm text-slate-200 italic border-l-2 border-accent-amber pl-3">
                “{enlargedState.item.quote}”
              </blockquote>
            )}
            <div className="flex items-center justify-end">
              <a
                href={enlargedActivePhoto.url}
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
