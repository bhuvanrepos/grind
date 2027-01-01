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
  Repeat,
  Repeat1,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useViewport } from '../hooks/useViewport';
import { useResolvedMediaUrl } from '../hooks/useResolvedMediaUrl';
import { useToast } from '../contexts/ToastContext';
import { deleteUserStorageFile, uploadUserFile } from '../services/storageService';
import { AudioVisualizer3D } from '../components/three/AudioVisualizer3D';
import { TiltCard } from '../components/ui/TiltCard';
import { MagneticButton } from '../components/ui/MagneticButton';
import { ModalDrawer } from '../components/ui/ModalDrawer';
import { ResolvedImg } from '../components/ui/ResolvedImg';
import { WaveformScrubber } from '../components/ui/WaveformScrubber';
import type {
  MotivationMediaItem,
  StudioAudioTrack,
  StudioCarouselImage,
} from '../types/models';
import { createId } from '../utils/uid';
import { formatDurationHMS } from '../utils/time';

type StudioFilter = 'all' | 'photo_carousels' | 'has_mp3' | 'mixed';

const MAX_CAROUSEL_PHOTOS = 10;
const SLIDESHOW_DURATION_MS = 15_000;

interface DraftPhotoItem {
  id: string;
  file: File;
  previewUrl: string;
  orientation: 'landscape' | 'vertical';
}

function probeImageOrientation(file: File): Promise<'landscape' | 'vertical'> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const ori = img.naturalHeight > img.naturalWidth ? 'vertical' : 'landscape';
      URL.revokeObjectURL(url);
      resolve(ori);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve('landscape');
    };
    img.src = url;
  });
}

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
}

export function MotivationPage() {
  const {
    user,
    motivationMedia,
    saveMotivationItem,
    deleteMotivationItem,
    setActivePage,
  } = useApp();
  const { isMobile } = useViewport();
  const { pushToast } = useToast();

  const [mobileAccepted, setMobileAccepted] = useState(false);
  const [repeatSingleAudio, setRepeatSingleAudio] = useState(false);
  const [loopAllCarousels, setLoopAllCarousels] = useState(true);

  const [trackIndex, setTrackIndex] = useState(0);
  const [audioTrackIndex, setAudioTrackIndex] = useState(0);
  const [slideIndex, setSlideIndex] = useState(0);
  const [slideProgressPct, setSlideProgressPct] = useState(0);
  const [slideCountdownSec, setSlideCountdownSec] = useState(15);

  const [isPlaying, setIsPlaying] = useState(false);
  const [hasMusicStarted, setHasMusicStarted] = useState(false);
  const [volume, setVolume] = useState(0.75);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [studioFilter, setStudioFilter] = useState<StudioFilter>('all');

  const [enlargedState, setEnlargedState] = useState<{
    item: MotivationMediaItem;
    index: number;
  } | null>(null);

  const [managingId, setManagingId] = useState<string | null>(null);
  const [busyCarouselId, setBusyCarouselId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSubtitle, setEditSubtitle] = useState('');
  const [editQuote, setEditQuote] = useState('');

  const stageRef = useRef<HTMLDivElement | null>(null);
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
  const [draftPhotos, setDraftPhotos] = useState<DraftPhotoItem[]>([]);
  const [audioFiles, setAudioFiles] = useState<File[]>([]);
  const [reusedDraftTracks, setReusedDraftTracks] = useState<StudioAudioTrack[]>([]);
  const [uploading, setUploading] = useState(false);

  // Deduplicated library of ALL MP3s already uploaded across Studio (reuse without re-uploading!)
  const studioMp3Library = useMemo<StudioAudioTrack[]>(() => {
    const seen = new Map<string, StudioAudioTrack>();
    motivationMedia.forEach((carousel) => {
      getCarouselAudioTracks(carousel).forEach((trk) => {
        if (trk.url && !seen.has(trk.url)) {
          seen.set(trk.url, trk);
        }
      });
    });
    return Array.from(seen.values());
  }, [motivationMedia]);

  const currentTrack = motivationMedia[trackIndex] || motivationMedia[0] || null;
  const currentImages = useMemo(() => getCarouselImages(currentTrack), [currentTrack]);
  const currentAudioTracks = useMemo(
    () => getCarouselAudioTracks(currentTrack),
    [currentTrack]
  );
  const activeSlide = currentImages[slideIndex] || currentImages[0] || null;
  const activeAudio =
    currentAudioTracks[audioTrackIndex] || currentAudioTracks[0] || null;
  const resolvedSlideUrl = useResolvedMediaUrl(activeSlide?.url);
  const resolvedAudioUrl = useResolvedMediaUrl(activeAudio?.url);

  const managedCarousel = useMemo(
    () => motivationMedia.find((m) => m.id === managingId) || null,
    [motivationMedia, managingId]
  );

  useEffect(() => {
    if (managedCarousel) {
      setEditTitle(managedCarousel.title);
      setEditSubtitle(managedCarousel.subtitle);
      setEditQuote(managedCarousel.quote);
    }
  }, [managedCarousel]);

  // Cleanup draft blob URLs on unmount
  useEffect(() => {
    return () => {
      draftPhotos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ordered playlist of all MP3s across all Carousels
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
        });
      });
    });
    return queue;
  }, [motivationMedia]);

  useEffect(() => {
    if (motivationMedia.length === 0) {
      setIsPlaying(false);
      setHasMusicStarted(false);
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
    if (currentImages.length === 0) {
      setSlideIndex(0);
    } else if (slideIndex >= currentImages.length) {
      setSlideIndex(0);
    }
  }, [currentImages.length, slideIndex]);

  useEffect(() => {
    if (currentAudioTracks.length === 0) {
      setAudioTrackIndex(0);
    } else if (audioTrackIndex >= currentAudioTracks.length) {
      setAudioTrackIndex(0);
    }
  }, [audioTrackIndex, currentAudioTracks.length]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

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

  const filteredCarousels = useMemo(() => {
    return motivationMedia
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => {
        const photos = getCarouselImages(item);
        const tracks = getCarouselAudioTracks(item);
        if (studioFilter === 'photo_carousels') return photos.length > 0;
        if (studioFilter === 'has_mp3') return tracks.length > 0;
        if (studioFilter === 'mixed') {
          const hasL = photos.some((p) => p.orientation === 'landscape');
          const hasV = photos.some((p) => p.orientation === 'vertical');
          return hasL && hasV;
        }
        return true;
      });
  }, [motivationMedia, studioFilter]);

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
      setHasMusicStarted(true);
    } catch {
      setIsPlaying(false);
      pushToast({
        type: 'error',
        title: 'Audio Playback Error',
        description: 'Check MP3 file format or CORS configuration.',
      });
    }
  };

  const stopAllMusic = () => {
    autoPlayPendingRef.current = false;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setIsPlaying(false);
    setHasMusicStarted(false);
    setCurrentTime(0);
    pushToast({
      type: 'info',
      title: 'Studio Music Stopped',
      description: 'Playback stopped and timer reset.',
    });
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
          'Add an MP3 track to this carousel or click an MP3 in the queue below.',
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
    stageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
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
    stageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  // Sequential playback on MP3 completion:
  // 1) If Repeat Single Audio is enabled -> repeats ONLY this active MP3 inside the current carousel.
  // 2) Else if Repeat Carousel is enabled on current Carousel -> cycles through this Carousel's MP3s only.
  // 3) Else advances to next MP3 -> next Carousel -> when all Carousels complete, loops back to #1 with toast!
  const handleAudioEnded = () => {
    if (repeatSingleAudio && activeAudio?.url && audioRef.current) {
      audioRef.current.currentTime = 0;
      setCurrentTime(0);
      void playCurrentAudioElement();
      return;
    }

    if (currentTrack?.repeat && currentAudioTracks.length > 0) {
      if (currentAudioTracks.length === 1) {
        if (audioRef.current) {
          audioRef.current.currentTime = 0;
          setCurrentTime(0);
          void playCurrentAudioElement();
        }
      } else {
        const nextWithinCarousel = (audioTrackIndex + 1) % currentAudioTracks.length;
        setCurrentTime(0);
        setDuration(0);
        autoPlayPendingRef.current = true;
        setAudioTrackIndex(nextWithinCarousel);
      }
      return;
    }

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

    // Reached the final MP3 of the last Carousel
    if (loopAllCarousels && flatMp3Queue.length > 0) {
      const firstEntry = flatMp3Queue[0];
      setCurrentTime(0);
      setDuration(0);
      setSlideIndex(0);
      slideStartedAtRef.current = Date.now();
      autoPlayPendingRef.current = true;
      setTrackIndex(firstEntry.carouselIndex);
      setAudioTrackIndex(firstEntry.audioIndex);
      pushToast({
        type: 'info',
        title: 'Repeating the Carousels Again',
        description: `Completed all carousels — restarting from "${firstEntry.carouselTitle}".`,
      });
      return;
    }

    autoPlayPendingRef.current = false;
    setIsPlaying(false);
    setHasMusicStarted(false);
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

  const toggleRepeatCarousel = async (item: MotivationMediaItem) => {
    const nextRepeat = !item.repeat;
    await saveMotivationItem({
      ...item,
      repeat: nextRepeat,
    });
    pushToast({
      type: 'info',
      title: nextRepeat ? `Repeat Locked: ${item.title}` : `Repeat Off: ${item.title}`,
      description: nextRepeat
        ? 'This carousel will loop its MP3s continuously without advancing.'
        : 'Playback will continue to the next carousel when tracks finish.',
    });
  };

  // Add Photos directly into an existing Carousel with explicit Landscape (16:9) or Vertical (9:16) choice
  const handleAddPhotosToCarousel = async (
    targetItem: MotivationMediaItem,
    filesList: FileList | null,
    chosenOrientation?: 'landscape' | 'vertical'
  ) => {
    if (!user || !filesList || filesList.length === 0) return;
    const existingPhotos = getCarouselImages(targetItem);
    const remainingSlots = MAX_CAROUSEL_PHOTOS - existingPhotos.length;

    if (remainingSlots <= 0) {
      pushToast({
        type: 'info',
        title: 'Carousel Full (10/10 Photos)',
        description: 'Delete an existing photo from this carousel before adding more.',
      });
      return;
    }

    const incoming = Array.from(filesList).slice(0, remainingSlots);
    if (filesList.length > remainingSlots) {
      pushToast({
        type: 'info',
        title: `Added ${remainingSlots} Photo(s)`,
        description: `Carousels hold up to ${MAX_CAROUSEL_PHOTOS} photos max.`,
      });
    }

    setBusyCarouselId(targetItem.id);
    try {
      const newPhotos = await Promise.all(
        incoming.map(async (file, idx) => {
          const [ori, uploaded] = await Promise.all([
            chosenOrientation
              ? Promise.resolve(chosenOrientation)
              : probeImageOrientation(file),
            uploadUserFile({
              uid: user.uid,
              folder: 'motivation',
              file,
              fileNamePrefix: `carousel_${existingPhotos.length + idx + 1}`,
            }),
          ]);
          return {
            url: uploaded.url,
            storagePath: uploaded.storagePath,
            orientation: ori,
          } satisfies StudioCarouselImage;
        })
      );

      const merged = [...existingPhotos, ...newPhotos];
      const firstImg = merged[0];
      await saveMotivationItem({
        ...targetItem,
        images: merged,
        imageUrl: '',
        imageStoragePath: '',
        imageOrientation: firstImg?.orientation || 'landscape',
      });
      pushToast({
        type: 'success',
        title: 'Photos Added to Carousel',
        description: `${targetItem.title} now has ${merged.length}/10 photos.`,
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Add Photo Failed',
        description: err instanceof Error ? err.message : 'Unable to upload photos.',
      });
    } finally {
      setBusyCarouselId(null);
    }
  };

  // Add MP3 tracks directly into an existing Carousel
  const handleAddMp3sToCarousel = async (
    targetItem: MotivationMediaItem,
    filesList: FileList | null
  ) => {
    if (!user || !filesList || filesList.length === 0) return;
    const incoming = Array.from(filesList);
    const existingTracks = getCarouselAudioTracks(targetItem);

    setBusyCarouselId(targetItem.id);
    try {
      const addedTracks = await Promise.all(
        incoming.map((file, idx) =>
          uploadUserFile({
            uid: user.uid,
            folder: 'motivation',
            file,
            fileNamePrefix: `track_${existingTracks.length + idx + 1}`,
          }).then(
            (res): StudioAudioTrack => ({
              id: createId('aud'),
              title: file.name.replace(/\.[^/.]+$/, ''),
              url: res.url,
              storagePath: res.storagePath,
            })
          )
        )
      );

      const merged = [...existingTracks, ...addedTracks];
      await saveMotivationItem({
        ...targetItem,
        audioTracks: merged,
        audioUrl: '',
        audioStoragePath: '',
      });
      pushToast({
        type: 'success',
        title: 'MP3 Added to Carousel',
        description: `${targetItem.title} now has ${merged.length} MP3 track(s).`,
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Add MP3 Failed',
        description: err instanceof Error ? err.message : 'Unable to upload MP3s.',
      });
    } finally {
      setBusyCarouselId(null);
    }
  };

  // Delete one individual photo from an existing Carousel
  const handleRemovePhotoFromCarousel = async (
    targetItem: MotivationMediaItem,
    photoIndex: number
  ) => {
    const photos = getCarouselImages(targetItem);
    const removed = photos[photoIndex];
    const nextPhotos = photos.filter((_, idx) => idx !== photoIndex);
    const first = nextPhotos[0];

    setBusyCarouselId(targetItem.id);
    try {
      if (removed?.storagePath) {
        await deleteUserStorageFile(removed.storagePath);
      }
      await saveMotivationItem({
        ...targetItem,
        images: nextPhotos,
        imageUrl: '',
        imageStoragePath: '',
        imageOrientation: first?.orientation || 'landscape',
      });
      if (targetItem.id === currentTrack?.id && slideIndex >= nextPhotos.length) {
        setSlideIndex(0);
      }
      pushToast({ type: 'info', title: 'Photo removed from carousel' });
    } finally {
      setBusyCarouselId(null);
    }
  };

  // Flip an individual photo's orientation inside an existing Carousel
  const handleFlipPhotoOrientation = async (
    targetItem: MotivationMediaItem,
    photoIndex: number
  ) => {
    const photos = getCarouselImages(targetItem);
    const nextPhotos = photos.map((p, idx) =>
      idx === photoIndex
        ? {
            ...p,
            orientation:
              p.orientation === 'vertical' ? ('landscape' as const) : ('vertical' as const),
          }
        : p
    );
    const first = nextPhotos[0];
    await saveMotivationItem({
      ...targetItem,
      images: nextPhotos,
      imageOrientation: first?.orientation || targetItem.imageOrientation,
    });
  };

  // Attach an already-uploaded Studio MP3 to an existing Carousel without re-uploading
  const handleAttachExistingMp3ToCarousel = async (
    targetItem: MotivationMediaItem,
    track: StudioAudioTrack
  ) => {
    const existing = getCarouselAudioTracks(targetItem);
    if (existing.some((t) => t.url === track.url)) return;
    const merged = [...existing, { ...track, id: createId('aud') }];
    await saveMotivationItem({
      ...targetItem,
      audioTracks: merged,
      audioUrl: '',
      audioStoragePath: '',
    });
    pushToast({
      type: 'success',
      title: `Attached "${track.title}"`,
      description: `Reused without re-uploading.`,
    });
  };

  // Delete one individual MP3 from an existing Carousel (safe if reused in other Carousels)
  const handleRemoveMp3FromCarousel = async (
    targetItem: MotivationMediaItem,
    audioIdx: number
  ) => {
    const tracks = getCarouselAudioTracks(targetItem);
    const removed = tracks[audioIdx];
    const nextTracks = tracks.filter((_, idx) => idx !== audioIdx);

    if (
      targetItem.id === currentTrack?.id &&
      audioIdx === audioTrackIndex &&
      isPlaying
    ) {
      audioRef.current?.pause();
      setIsPlaying(false);
    }

    setBusyCarouselId(targetItem.id);
    try {
      if (removed?.storagePath) {
        const stillUsedElsewhere = motivationMedia.some(
          (m) =>
            m.id !== targetItem.id &&
            (m.audioStoragePath === removed.storagePath ||
              getCarouselAudioTracks(m).some((t) => t.storagePath === removed.storagePath))
        );
        if (!stillUsedElsewhere) {
          await deleteUserStorageFile(removed.storagePath);
        }
      }
      await saveMotivationItem({
        ...targetItem,
        audioTracks: nextTracks,
        audioUrl: '',
        audioStoragePath: '',
      });
      if (targetItem.id === currentTrack?.id && audioTrackIndex >= nextTracks.length) {
        setAudioTrackIndex(0);
      }
      pushToast({ type: 'info', title: 'MP3 removed from carousel' });
    } finally {
      setBusyCarouselId(null);
    }
  };

  const handleSaveCarouselDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managedCarousel || !editTitle.trim()) return;
    await saveMotivationItem({
      ...managedCarousel,
      title: editTitle.trim(),
      subtitle: editSubtitle.trim(),
      quote: editQuote.trim(),
    });
    pushToast({ type: 'success', title: 'Carousel Details Saved' });
  };

  // Draft file handlers for New Carousel creation modal with explicit Landscape / Vertical choice
  const handleSelectDraftPhotos = async (
    filesList: FileList | null,
    chosenOrientation?: 'landscape' | 'vertical'
  ) => {
    if (!filesList || filesList.length === 0) return;
    const incoming = Array.from(filesList);
    const available = MAX_CAROUSEL_PHOTOS - draftPhotos.length;
    if (available <= 0) {
      pushToast({
        type: 'info',
        title: `Maximum ${MAX_CAROUSEL_PHOTOS} Photos Per Carousel`,
      });
      return;
    }

    const chosen = incoming.slice(0, available);
    if (incoming.length > available) {
      pushToast({
        type: 'info',
        title: `Kept First ${available} Photo(s)`,
        description: `Each carousel supports up to ${MAX_CAROUSEL_PHOTOS} photos.`,
      });
    }

    const prepared: DraftPhotoItem[] = await Promise.all(
      chosen.map(async (file) => ({
        id: createId('dp'),
        file,
        previewUrl: URL.createObjectURL(file),
        orientation: chosenOrientation || (await probeImageOrientation(file)),
      }))
    );

    setDraftPhotos((prev) => [...prev, ...prepared].slice(0, MAX_CAROUSEL_PHOTOS));
  };

  const removeDraftPhoto = (id: string) => {
    setDraftPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const toggleDraftPhotoOrientation = (id: string) => {
    setDraftPhotos((prev) =>
      prev.map((p) =>
        p.id === id
          ? { ...p, orientation: p.orientation === 'vertical' ? 'landscape' : 'vertical' }
          : p
      )
    );
  };

  const handleSelectAudioFiles = (filesList: FileList | null) => {
    if (!filesList || filesList.length === 0) return;
    setAudioFiles((prev) => {
      const existingKeys = new Set(prev.map((f) => `${f.name}_${f.size}`));
      const uniqueNew = Array.from(filesList).filter(
        (f) => !existingKeys.has(`${f.name}_${f.size}`)
      );
      return [...prev, ...uniqueNew];
    });
  };

  const toggleReusedDraftTrack = (trk: StudioAudioTrack) => {
    setReusedDraftTracks((prev) =>
      prev.some((t) => t.url === trk.url)
        ? prev.filter((t) => t.url !== trk.url)
        : [...prev, { ...trk, id: createId('aud') }]
    );
  };

  const handleUploadScene = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !title.trim()) return;
    if (
      draftPhotos.length === 0 &&
      audioFiles.length === 0 &&
      reusedDraftTracks.length === 0
    ) {
      pushToast({
        type: 'error',
        title: 'Add Photos or MP3 Tracks',
        description:
          'Upload up to 10 Landscape/Vertical photos, upload new MP3s, or attach existing Studio MP3s.',
      });
      return;
    }

    setUploading(true);
    try {
      const [uploadedImages, newlyUploadedTracks] = await Promise.all([
        Promise.all(
          draftPhotos.map((draft, idx) =>
            uploadUserFile({
              uid: user.uid,
              folder: 'motivation',
              file: draft.file,
              fileNamePrefix: `carousel_${idx + 1}`,
            }).then(
              (res): StudioCarouselImage => ({
                url: res.url,
                storagePath: res.storagePath,
                orientation: draft.orientation,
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

      const combinedTracks = [...reusedDraftTracks, ...newlyUploadedTracks];
      const firstImg = uploadedImages[0];
      const hasV = uploadedImages.some((i) => i.orientation === 'vertical');
      const hasL = uploadedImages.some((i) => i.orientation === 'landscape');
      const photoWord =
        uploadedImages.length > 1
          ? `${uploadedImages.length}-Photo ${hasV && hasL ? 'Mixed ' : ''}Carousel`
          : uploadedImages.length === 1
            ? firstImg.orientation === 'vertical'
              ? 'Vertical Portrait'
              : 'Landscape Visual'
            : '';
      const audioWord =
        combinedTracks.length > 0
          ? `${combinedTracks.length} MP3 Track${combinedTracks.length > 1 ? 's' : ''}`
          : '';

      await saveMotivationItem({
        id: createId('motiv'),
        title: title.trim(),
        subtitle: subtitle.trim() || [photoWord, audioWord].filter(Boolean).join(' • '),
        quote: quote.trim(),
        imageUrl: '',
        imageStoragePath: '',
        imageOrientation: firstImg?.orientation,
        images: uploadedImages,
        audioUrl: '',
        audioStoragePath: '',
        audioTracks: combinedTracks,
        repeat: false,
        createdAtMs: Date.now(),
        isBuiltIn: false,
      });

      draftPhotos.forEach((d) => URL.revokeObjectURL(d.previewUrl));
      setUploadOpen(false);
      setTitle('');
      setSubtitle('');
      setQuote('');
      setDraftPhotos([]);
      setAudioFiles([]);
      setReusedDraftTracks([]);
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

  const enlargedPhotos = enlargedState ? getCarouselImages(enlargedState.item) : [];
  const enlargedActivePhoto = enlargedState
    ? enlargedPhotos[enlargedState.index] || enlargedPhotos[0] || null
    : null;
  const resolvedEnlargedUrl = useResolvedMediaUrl(enlargedActivePhoto?.url);

  if (isMobile && !mobileAccepted) {
    return (
      <div className="min-h-[68vh] flex items-center justify-center p-3">
        <AnimatePresence mode="wait">
          <motion.div
            key="mobile-studio-prompt"
            initial={{ opacity: 0, scale: 0.92, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: -12 }}
            transition={{ type: 'spring', stiffness: 320, damping: 24 }}
            className="w-full max-w-md"
          >
            <TiltCard className="p-6 sm:p-8 text-center spotlight-amber border border-amber-400/35 shadow-[0_24px_60px_rgba(0,0,0,0.75)]">
              <motion.div
                animate={{ scale: [1, 1.07, 1], rotate: [0, 2, -2, 0] }}
                transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
                className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center shadow-[0_0_28px_rgba(245,158,11,0.3)]"
              >
                <Smartphone className="w-8 h-8 text-accent-amber" />
              </motion.div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-accent-cyan/15 border border-accent-cyan/35 text-[10px] font-mono uppercase tracking-wider text-accent-cyan mb-3">
                Mobile Studio Confirmation
              </span>
              <h1 className="font-montega text-2xl font-bold text-white">
                Open Motivation Studio on Mobile?
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 mt-2.5 leading-relaxed">
                This studio uses the animated <strong className="text-white">G.R.I.N.D Arc Reactor</strong>, live wavy audio visualizers, and carousel slideshows tailored cleanly for mobile screens. Is it OK to launch?
              </p>
              <div className="mt-6 flex flex-col sm:flex-row gap-2.5">
                <MagneticButton
                  variant="amber"
                  className="flex-1 rounded-full py-3"
                  onClick={() => setMobileAccepted(true)}
                >
                  <Sparkles className="w-4 h-4" />
                  OK, Enter Mobile Studio
                </MagneticButton>
                <MagneticButton
                  variant="ghost"
                  className="flex-1 rounded-full py-3"
                  onClick={() => setActivePage('command-center')}
                >
                  Back to Overview
                </MagneticButton>
              </div>
            </TiltCard>
          </motion.div>
        </AnimatePresence>
      </div>
    );
  }

  const isCurrentVertical =
    Boolean(activeSlide?.url) && activeSlide.orientation === 'vertical';

  return (
    <div className="space-y-6">
      {/* Top Floating Stop-Music Hover Dock — Appears ONLY once music is started */}
      <AnimatePresence>
        {hasMusicStarted && (
          <motion.div
            initial={{ opacity: 0, y: -24, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 320, damping: 24 }}
            className="sticky top-3 z-40 flex justify-center pointer-events-none"
          >
            <motion.div
              whileHover={{ scale: 1.025, y: -1 }}
              className="pointer-events-auto obsidian-glass-elevated specular-border rounded-full pl-3 sm:pl-4 pr-2 py-1.5 sm:py-2 flex items-center gap-2 sm:gap-4 max-w-[calc(100vw-24px)] border border-accent-cyan/45 shadow-[0_12px_40px_rgba(0,0,0,0.85),0_0_24px_rgba(0,240,255,0.25)] backdrop-blur-2xl"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="flex items-end gap-[2px] h-4 shrink-0">
                  {[0, 1, 2, 3].map((b) => (
                    <motion.span
                      key={b}
                      animate={
                        isPlaying
                          ? { height: ['25%', '100%', '40%', '90%', '30%'] }
                          : { height: '30%' }
                      }
                      transition={{
                        duration: 0.9 + b * 0.14,
                        repeat: Infinity,
                        ease: 'easeInOut',
                      }}
                      className="w-[3px] rounded-full bg-gradient-to-t from-accent-amber to-accent-cyan"
                    />
                  ))}
                </span>
                <div className="max-w-[120px] sm:max-w-[260px] truncate text-xs">
                  <span className="hidden sm:inline text-slate-400 font-mono mr-1.5">
                    {isPlaying ? 'NOW PLAYING:' : 'PAUSED:'}
                  </span>
                  <span className="font-semibold text-white">
                    {activeAudio?.title || currentTrack?.title}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void togglePlay()}
                className="px-2.5 sm:px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white transition-colors shrink-0"
              >
                {isPlaying ? 'Pause' : 'Resume'}
              </button>

              <button
                type="button"
                onClick={stopAllMusic}
                className="inline-flex items-center gap-1 rounded-full bg-accent-crimson/90 hover:bg-accent-crimson px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-bold text-white shadow-[0_0_18px_rgba(239,68,68,0.45)] transition-all shrink-0"
              >
                <Square className="w-3 h-3 fill-current" />
                <span className="hidden sm:inline">Stop All Music</span>
                <span className="sm:hidden">Stop</span>
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="font-montega text-2xl sm:text-3xl lg:text-4xl font-bold tracking-wide bg-gradient-to-r from-white via-amber-100 to-accent-cyan bg-clip-text text-transparent">
            Motivation Studio
          </h1>
          <p className="font-elegant italic text-sm sm:text-base text-slate-300 mt-1">
            Mixed Landscape &amp; Vertical Carousels, Wavy Reactor Audio &amp; Focus Flow
          </p>
        </div>
        <MagneticButton
          variant="amber"
          className="rounded-full self-start sm:self-auto"
          onClick={() => setUploadOpen(true)}
        >
          <Plus className="w-4 h-4" />
          New Carousel / MP3
        </MagneticButton>
      </div>

      {/* Empty State */}
      {!currentTrack ? (
        <TiltCard className="p-12 text-center spotlight-amber">
          <div className="max-w-lg mx-auto space-y-4">
            <div className="w-16 h-16 mx-auto rounded-full overflow-hidden border-2 border-amber-400/60 shadow-[0_0_28px_rgba(245,158,11,0.35)]">
              <img
                src="/images/logo.png"
                alt="G.R.I.N.D"
                className="w-full h-full object-cover scale-[1.12]"
              />
            </div>
            <h2 className="font-montega text-2xl font-bold text-white">
              Build Your Motivation Carousels
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Combine up to 10 photos (Landscape &amp; Vertical together in the same carousel) with MP3 audio tracks, 15-second auto-slideshows, per-carousel Repeat locks, and the animated G.R.I.N.D Arc Reactor.
            </p>
            <div className="pt-2">
              <MagneticButton
                variant="amber"
                className="rounded-full px-6 py-3"
                onClick={() => setUploadOpen(true)}
              >
                <Upload className="w-4 h-4" />
                Create First Carousel
              </MagneticButton>
            </div>
          </div>
        </TiltCard>
      ) : (
        <>
          {/* Main Dynamic Stage — Morphs cleanly per active slide orientation (Vertical vs Landscape) */}
          <motion.div
            ref={stageRef}
            layout
            className="relative rounded-3xl overflow-hidden obsidian-glass-elevated specular-border min-h-[540px] flex flex-col justify-between spotlight-warm-horizon"
          >
            {/* Smooth Crossfading Backdrop Layer (no black gap between slides) */}
            <AnimatePresence initial={false}>
              {resolvedSlideUrl ? (
                <motion.img
                  key={`${currentTrack.id}-${slideIndex}-${resolvedSlideUrl}`}
                  src={resolvedSlideUrl}
                  alt={currentTrack.title}
                  initial={{ opacity: 0, scale: 1.05 }}
                  animate={{ opacity: isCurrentVertical ? 0.35 : 0.92, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
                  className={`absolute inset-0 w-full h-full object-cover ${
                    isCurrentVertical ? 'blur-2xl scale-110' : ''
                  }`}
                />
              ) : (
                <motion.div
                  key="ambient-void"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 bg-[radial-gradient(circle_at_70%_40%,rgba(0,240,255,0.18),transparent_48%),radial-gradient(circle_at_25%_75%,rgba(245,158,11,0.2),transparent_55%)]"
                />
              )}
            </AnimatePresence>
            <div className="absolute inset-0 bg-gradient-to-t from-[#07090F] via-[#07090F]/55 to-[#07090F]/45" />

            {/* 15s Slideshow Progress Hairline */}
            {currentImages.length > 1 && isPlaying && activeAudio && (
              <div className="relative z-20 h-1 w-full bg-white/10">
                <div
                  className="h-full bg-gradient-to-r from-accent-amber via-accent-cyan to-white transition-[width] duration-200"
                  style={{ width: `${slideProgressPct}%` }}
                />
              </div>
            )}

            {/* Dynamic Stage Grid: Adjusts smoothly on both Mobile & Desktop for Vertical (9:16) vs Landscape (16:9) */}
            <div className="relative z-10 flex-1 grid grid-cols-1 lg:grid-cols-12 items-center p-4 sm:p-7 lg:p-8 gap-5 lg:gap-6">
              <motion.div
                layout
                className={`${isCurrentVertical ? 'lg:col-span-5' : 'lg:col-span-6'} space-y-3 sm:space-y-4`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full obsidian-glass text-xs font-mono text-accent-amber border border-amber-400/30">
                    {currentImages.length > 1 ? (
                      <Layers className="w-3.5 h-3.5" />
                    ) : activeAudio ? (
                      <Headphones className="w-3.5 h-3.5" />
                    ) : (
                      <ImageIcon className="w-3.5 h-3.5" />
                    )}
                    {currentImages.length > 1
                      ? `SLIDE ${slideIndex + 1}/${currentImages.length}${
                          isPlaying && activeAudio
                            ? ` • 15s (${slideCountdownSec}s)`
                            : ' • 15s AUTO'
                        }`
                      : activeSlide
                        ? isCurrentVertical
                          ? 'VERTICAL PORTRAIT (9:16)'
                          : 'LANDSCAPE VIEW (16:9)'
                        : 'MP3 AUDIO TRACK'}
                  </div>

                  {activeSlide && (
                    <span className="px-2.5 py-1 rounded-full bg-black/50 border border-white/15 text-[10px] font-mono text-slate-300">
                      {isCurrentVertical ? '9:16 Frame' : '16:9 Wide'}
                    </span>
                  )}

                  {currentTrack.repeat && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-accent-cyan/20 border border-accent-cyan/60 text-[11px] font-semibold text-accent-cyan">
                      <Repeat className="w-3 h-3" />
                      Repeat Locked
                    </span>
                  )}

                  {activeSlide && (
                    <button
                      type="button"
                      onClick={() =>
                        setEnlargedState({ item: currentTrack, index: slideIndex })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full obsidian-glass hover:border-accent-cyan/60 text-xs font-semibold text-white transition-all"
                    >
                      <Maximize2 className="w-3.5 h-3.5 text-accent-cyan" />
                      Enlarge
                    </button>
                  )}
                </div>

                <h2 className="font-montega text-3xl lg:text-4xl font-bold text-white tracking-wide leading-tight drop-shadow-[0_4px_20px_rgba(0,0,0,0.85)]">
                  {currentTrack.title}
                </h2>

                {activeAudio && (
                  <p className="text-xs font-mono text-amber-200/95 flex items-center gap-2">
                    <Music className="w-3.5 h-3.5 text-accent-amber shrink-0" />
                    <span className="truncate">
                      {activeAudio.title}
                      {currentAudioTracks.length > 1
                        ? ` (${audioTrackIndex + 1} of ${currentAudioTracks.length})`
                        : ''}
                    </span>
                  </p>
                )}

                {currentTrack.subtitle && (
                  <p className="font-elegant italic text-lg text-accent-cyan/95">
                    {currentTrack.subtitle}
                  </p>
                )}

                {currentTrack.quote && (
                  <blockquote className="font-luxena text-lg lg:text-xl text-slate-100 border-l-2 border-accent-amber/80 pl-4 max-w-lg leading-relaxed drop-shadow">
                    &ldquo;{currentTrack.quote}&rdquo;
                  </blockquote>
                )}

                {/* Carousel Slide Dots & Arrows */}
                {currentImages.length > 1 && (
                  <div className="pt-1 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => stepSlide(-1)}
                      aria-label="Previous slide"
                      className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/15 transition-colors"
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
                          title={`Photo ${sIdx + 1} (${img.orientation})`}
                          className={`h-2 rounded-full transition-all ${
                            sIdx === slideIndex
                              ? 'w-7 bg-gradient-to-r from-accent-amber to-accent-cyan shadow-[0_0_10px_rgba(0,240,255,0.65)]'
                              : 'w-2 bg-white/30 hover:bg-white/60'
                          }`}
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => stepSlide(1)}
                      aria-label="Next slide"
                      className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/15 transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {/* Quick Edit Current Carousel Button */}
                <div className="pt-1 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setManagingId(currentTrack.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-xs font-semibold text-slate-200 transition-colors"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-accent-cyan" />
                    Add / Delete Photos &amp; MP3s
                  </button>
                </div>
              </motion.div>

              {/* Right Side: Responsive Vertical Portrait + Arc Reactor on both Mobile & Desktop */}
              {isCurrentVertical && activeSlide ? (
                <motion.div
                  layout
                  className="lg:col-span-7 flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-6"
                >
                  <motion.div
                    key={activeSlide.url}
                    initial={{ opacity: 0, y: 14, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ type: 'spring', stiffness: 220, damping: 22 }}
                    whileHover={{ scale: 1.02 }}
                    onClick={() =>
                      setEnlargedState({ item: currentTrack, index: slideIndex })
                    }
                    title="Click to enlarge vertical portrait"
                    className="cursor-pointer group relative aspect-[9/16] h-[250px] sm:h-[360px] rounded-3xl overflow-hidden border-2 border-white/25 shadow-[0_24px_60px_rgba(0,0,0,0.85),0_0_28px_rgba(0,240,255,0.18)] bg-black/50 shrink-0"
                  >
                    <ResolvedImg
                      src={activeSlide.url}
                      alt={currentTrack.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-full bg-black/75 backdrop-blur-md border border-white/20 text-[10px] font-semibold text-white flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Maximize2 className="w-3 h-3 text-accent-cyan" />
                      Enlarge
                    </div>
                  </motion.div>
                  <div className="w-full sm:flex-1 h-56 sm:h-80">
                    <AudioVisualizer3D
                      analyser={analyserRef.current}
                      isPlaying={isPlaying}
                    />
                  </div>
                </motion.div>
              ) : (
                <motion.div layout className="lg:col-span-6 h-56 sm:h-80">
                  <AudioVisualizer3D
                    analyser={analyserRef.current}
                    isPlaying={isPlaying}
                  />
                </motion.div>
              )}
            </div>

            {/* Wavy Music Player Dock — Responsive Mobile & Desktop with Track-Only / Carousel / Series Repeat Controls */}
            <div className="relative z-10 p-4 sm:p-5 lg:p-6 border-t border-white/10 obsidian-glass-elevated space-y-3 sm:space-y-0">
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

              <div className="flex flex-wrap items-center gap-2.5 sm:gap-3.5">
                <button
                  type="button"
                  disabled={motivationMedia.length <= 1}
                  onClick={() => switchTrack(trackIndex - 1, 0, isPlaying)}
                  aria-label="Previous carousel"
                  className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 disabled:opacity-35 transition-colors"
                >
                  <SkipBack className="w-4 h-4" />
                </button>

                {activeAudio?.url ? (
                  <MagneticButton
                    variant="amber"
                    className="w-11 h-11 sm:w-12 sm:h-12 rounded-full p-0 shadow-[0_0_24px_rgba(245,158,11,0.45)]"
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
                  className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 disabled:opacity-35 transition-colors"
                >
                  <SkipForward className="w-4 h-4" />
                </button>

                {/* Repeat This Audio Only */}
                <button
                  type="button"
                  disabled={!activeAudio?.url}
                  onClick={() => {
                    const next = !repeatSingleAudio;
                    setRepeatSingleAudio(next);
                    pushToast({
                      type: 'info',
                      title: next ? 'Repeat This Audio: ON' : 'Repeat This Audio: OFF',
                      description: next
                        ? `Looping only "${activeAudio?.title}" while viewing this carousel.`
                        : 'Carousel will move to next track when this audio finishes.',
                    });
                  }}
                  title="Repeat ONLY this active MP3 track"
                  className={`px-2.5 sm:px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all disabled:opacity-35 ${
                    repeatSingleAudio
                      ? 'bg-accent-amber/25 border-accent-amber text-amber-100 shadow-[0_0_16px_rgba(245,158,11,0.3)]'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                  }`}
                >
                  <Repeat1 className="w-3.5 h-3.5" />
                  <span>{repeatSingleAudio ? 'Track: ON' : 'This Audio'}</span>
                </button>

                {/* Per-Carousel Repeat Lock */}
                <button
                  type="button"
                  disabled={!activeAudio?.url}
                  onClick={() => void toggleRepeatCarousel(currentTrack)}
                  title={
                    currentTrack.repeat
                      ? 'Repeat Carousel ON: Repeating this carousel only'
                      : 'Repeat Carousel OFF: Advances across carousels'
                  }
                  className={`px-2.5 sm:px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all disabled:opacity-35 ${
                    currentTrack.repeat
                      ? 'bg-accent-cyan/20 border-accent-cyan text-accent-cyan shadow-[0_0_16px_rgba(0,240,255,0.28)]'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                  }`}
                >
                  <Repeat className="w-3.5 h-3.5" />
                  <span>{currentTrack.repeat ? 'Carousel: ON' : 'Repeat Carousel'}</span>
                </button>

                {/* Loop All Carousels After Final Track */}
                <button
                  type="button"
                  onClick={() => setLoopAllCarousels((v) => !v)}
                  title="When all carousels complete, restart from the first carousel automatically"
                  className={`px-2.5 py-2 rounded-xl border text-[11px] font-mono transition-all ${
                    loopAllCarousels
                      ? 'bg-accent-indigo/25 border-indigo-400/60 text-indigo-200'
                      : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  Loop All: {loopAllCarousels ? 'ON' : 'OFF'}
                </button>

                {/* Time + Animated Wavy Progress Scrubber */}
                <div className="w-full sm:w-auto sm:flex-1 flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <span className="font-mono text-xs text-slate-300 w-11 sm:w-12 text-right tabular-nums">
                    {activeAudio?.url
                      ? formatDurationHMS(currentTime).slice(3)
                      : '—'}
                  </span>

                  <WaveformScrubber
                    currentTime={currentTime}
                    duration={duration}
                    isPlaying={isPlaying}
                    disabled={!activeAudio?.url}
                    analyser={analyserRef.current}
                    onSeek={(nextSec) => {
                      if (audioRef.current) audioRef.current.currentTime = nextSec;
                      setCurrentTime(nextSec);
                    }}
                  />

                  <span className="font-mono text-xs text-slate-400 w-11 sm:w-12 tabular-nums">
                    {activeAudio?.url
                      ? formatDurationHMS(duration).slice(3)
                      : 'VISUAL'}
                  </span>
                </div>

                {activeAudio?.url && (
                  <div className="flex items-center gap-2 w-24 sm:w-28">
                    <Volume2 className="w-4 h-4 text-slate-400 shrink-0" />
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
          </motion.div>

          {/* MP3 Playlist Queue Directly Under Carousel */}
          {flatMp3Queue.length > 0 && (
            <TiltCard className="p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
                <div className="flex items-center gap-2">
                  <ListMusic className="w-4 h-4 text-accent-amber" />
                  <h3 className="font-montega text-base font-bold text-white">
                    MP3 Playlist Queue ({flatMp3Queue.length} track
                    {flatMp3Queue.length === 1 ? '' : 's'})
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  {repeatSingleAudio
                    ? `Looping Only "${activeAudio?.title}"`
                    : currentTrack.repeat
                      ? `Repeat Carousel Locked on "${currentTrack.title}"`
                      : loopAllCarousels
                        ? 'Advances carousel by carousel • Repeats from #1 after final track'
                        : 'Click any MP3 to play • Stops after final track'}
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
                          ? 'bg-gradient-to-r from-amber-500/20 to-cyan-500/15 border-amber-400/75 shadow-[0_0_20px_rgba(245,158,11,0.22)]'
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

          {/* Grid Filter Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'all', label: `All Carousels (${motivationMedia.length})` },
                  { id: 'photo_carousels', label: 'Photo Series' },
                  { id: 'has_mp3', label: 'With MP3 Audio' },
                  { id: 'mixed', label: 'Mixed Landscape + Vertical' },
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
            <span className="text-[11px] font-mono text-slate-400">
              Showing {filteredCarousels.length} carousel
              {filteredCarousels.length === 1 ? '' : 's'} in 2-column Grid
            </span>
          </div>

          {/* 2-Column Carousel Grid — Always displays at least 2 Carousels side by side with inline +Photo, +MP3, Repeat & Delete */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {filteredCarousels.map(({ item, index }) => {
              const photos = getCarouselImages(item);
              const tracks = getCarouselAudioTracks(item);
              const isSelected = index === trackIndex;
              const isBusy = busyCarouselId === item.id;
              const coverPhoto =
                (isSelected ? activeSlide : photos[0]) || photos[0] || null;
              const isCoverVertical = coverPhoto?.orientation === 'vertical';

              return (
                <TiltCard
                  key={item.id}
                  className={`p-5 flex flex-col justify-between gap-4 transition-all ${
                    isSelected
                      ? 'border-accent-amber/80 shadow-[0_0_30px_rgba(245,158,11,0.18)]'
                      : 'border-white/10'
                  }`}
                >
                  {/* Card Top Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div
                      onClick={() => switchTrack(index, 0, tracks.length > 0)}
                      className="cursor-pointer min-w-0 flex-1"
                    >
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-mono text-slate-300">
                          #{index + 1}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[10px] font-mono text-amber-200">
                          {photos.length}/10 Photos
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-[10px] font-mono text-cyan-200">
                          {tracks.length} MP3
                        </span>
                        {item.repeat && (
                          <span className="px-2 py-0.5 rounded-full bg-accent-cyan/25 border border-accent-cyan/60 text-[10px] font-semibold text-accent-cyan flex items-center gap-1">
                            <Repeat className="w-2.5 h-2.5" />
                            Repeat
                          </span>
                        )}
                      </div>
                      <h3 className="font-montega text-xl font-bold text-white truncate">
                        {item.title}
                      </h3>
                      {item.subtitle && (
                        <p className="font-elegant italic text-sm text-slate-300 truncate">
                          {item.subtitle}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void toggleRepeatCarousel(item)}
                        title={
                          item.repeat
                            ? 'Repeat ON (repeats this carousel only)'
                            : 'Repeat this carousel only'
                        }
                        className={`p-2 rounded-xl border transition-all ${
                          item.repeat
                            ? 'bg-accent-cyan/20 border-accent-cyan text-accent-cyan'
                            : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        <Repeat className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setManagingId(item.id)}
                        title="Manage photos & MP3s in this carousel"
                        className="p-2 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200 transition-colors"
                      >
                        <SlidersHorizontal className="w-4 h-4 text-accent-cyan" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteMotivationItem(item)}
                        title="Delete entire carousel"
                        className="p-2 rounded-xl bg-white/5 hover:bg-accent-crimson/20 border border-white/10 text-slate-400 hover:text-accent-crimson transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Card Interactive Visual Preview (auto-fits both Landscape and Vertical cleanly!) */}
                  <div
                    onClick={() => switchTrack(index, 0, tracks.length > 0)}
                    className="cursor-pointer relative aspect-video w-full rounded-2xl overflow-hidden border border-white/15 bg-black/70 group"
                  >
                    {coverPhoto ? (
                      <>
                        {isCoverVertical ? (
                          <>
                            <ResolvedImg
                              src={coverPhoto.url}
                              alt=""
                              aria-hidden="true"
                              className="absolute inset-0 w-full h-full object-cover blur-xl opacity-40 scale-110"
                            />
                            <div className="relative z-10 w-full h-full flex items-center justify-center p-2">
                              <ResolvedImg
                                src={coverPhoto.url}
                                alt={item.title}
                                className="h-full aspect-[9/16] object-cover rounded-xl border border-white/25 shadow-2xl group-hover:scale-105 transition-transform duration-300"
                              />
                            </div>
                          </>
                        ) : (
                          <ResolvedImg
                            src={coverPhoto.url}
                            alt={item.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEnlargedState({
                              item,
                              index: isSelected ? slideIndex : 0,
                            });
                          }}
                          className="absolute top-2.5 right-2.5 z-20 px-2.5 py-1 rounded-full bg-black/75 border border-white/20 text-[10px] font-semibold text-white flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity hover:border-accent-cyan"
                        >
                          <Maximize2 className="w-3 h-3 text-accent-cyan" />
                          Enlarge
                        </button>
                      </>
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-[radial-gradient(circle_at_center,rgba(0,240,255,0.16),transparent_65%)]">
                        <Music className="w-8 h-8 text-accent-cyan" />
                        <span className="text-xs font-mono text-slate-300">
                          Audio-Only Series
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Mini Thumbnail Strip inside Card (click photo to focus slide, or click × inside Manage) */}
                  {photos.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                      {photos.map((photo, pIdx) => (
                        <button
                          key={`${photo.storagePath}-${pIdx}`}
                          type="button"
                          onClick={() => {
                            setTrackIndex(index);
                            setSlideIndex(pIdx);
                          }}
                          title={`Photo ${pIdx + 1} (${photo.orientation})`}
                          className={`relative shrink-0 h-11 rounded-lg overflow-hidden border transition-all ${
                            photo.orientation === 'vertical' ? 'w-7' : 'w-16'
                          } ${
                            isSelected && slideIndex === pIdx
                              ? 'border-accent-amber ring-2 ring-accent-amber/40'
                              : 'border-white/15 opacity-75 hover:opacity-100'
                          }`}
                        >
                          <ResolvedImg
                            src={photo.url}
                            alt={`Thumb ${pIdx + 1}`}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Per-Carousel Quick Actions: Play, + Photo, + MP3 */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10">
                    <button
                      type="button"
                      disabled={tracks.length === 0}
                      onClick={() => {
                        if (isSelected && activeAudio) {
                          void togglePlay();
                        } else if (tracks.length > 0) {
                          switchTrack(index, 0, true);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/45 px-3 py-1.5 text-xs font-semibold text-amber-100 disabled:opacity-35 transition-colors"
                    >
                      {isSelected && isPlaying ? (
                        <Pause className="w-3.5 h-3.5" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                      {isSelected && isPlaying
                        ? 'Pause'
                        : tracks.length > 0
                          ? 'Play Carousel'
                          : 'No MP3'}
                    </button>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <label
                        className={`inline-flex items-center gap-1 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 px-2.5 py-1.5 text-[11px] font-semibold text-white cursor-pointer transition-colors ${
                          photos.length >= MAX_CAROUSEL_PHOTOS || isBusy
                            ? 'opacity-40 pointer-events-none'
                            : ''
                        }`}
                      >
                        <Monitor className="w-3 h-3 text-accent-cyan" />
                        + Landscape
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          className="sr-only"
                          onChange={(e) => {
                            void handleAddPhotosToCarousel(
                              item,
                              e.target.files,
                              'landscape'
                            );
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>

                      <label
                        className={`inline-flex items-center gap-1 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 px-2.5 py-1.5 text-[11px] font-semibold text-white cursor-pointer transition-colors ${
                          photos.length >= MAX_CAROUSEL_PHOTOS || isBusy
                            ? 'opacity-40 pointer-events-none'
                            : ''
                        }`}
                      >
                        <ImageIcon className="w-3 h-3 text-accent-amber" />
                        + Vertical
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          className="sr-only"
                          onChange={(e) => {
                            void handleAddPhotosToCarousel(
                              item,
                              e.target.files,
                              'vertical'
                            );
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>

                      <label
                        className={`inline-flex items-center gap-1 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 px-2.5 py-1.5 text-[11px] font-semibold text-white cursor-pointer transition-colors ${
                          isBusy ? 'opacity-40 pointer-events-none' : ''
                        }`}
                      >
                        <Music className="w-3 h-3 text-accent-cyan" />
                        + MP3
                        <input
                          type="file"
                          accept="audio/mpeg,audio/*"
                          multiple
                          className="sr-only"
                          onChange={(e) => {
                            void handleAddMp3sToCarousel(item, e.target.files);
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>
                    </div>
                  </div>
                </TiltCard>
              );
            })}
          </div>
        </>
      )}

      {/* Modal 1: Create New Carousel (Explicit Landscape & Vertical Selection + All MP3s) */}
      <ModalDrawer
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Create Studio Carousel (Photos + All MP3s)"
        subtitle="Select Landscape (16:9) or Vertical (9:16) directly per photo upload, and select all MP3s or reuse Studio tracks at once."
      >
        <form onSubmit={(e) => void handleUploadScene(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Carousel Title *
            </label>
            <input
              required
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Iron Man Arc Reactor Focus Series"
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-sm text-white"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Subtitle (Optional)
              </label>
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="e.g., Deep Coding Marathon"
                className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Quote (Optional)
              </label>
              <input
                type="text"
                value={quote}
                onChange={(e) => setQuote(e.target.value)}
                placeholder="Optional motivational quote..."
                className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          {/* Explicit Landscape vs Vertical Photo Uploader */}
          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-200">
                Carousel Photos (Choose Landscape 16:9 or Vertical 9:16)
              </label>
              <span className="text-[10px] font-mono text-amber-300">
                {draftPhotos.length}/{MAX_CAROUSEL_PHOTOS}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <label
                className={`flex items-center justify-center gap-2 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-dashed border-cyan-400/45 px-3 py-2.5 cursor-pointer transition-all ${
                  draftPhotos.length >= MAX_CAROUSEL_PHOTOS
                    ? 'opacity-40 pointer-events-none'
                    : ''
                }`}
              >
                <Monitor className="w-4 h-4 text-accent-cyan shrink-0" />
                <span className="text-xs font-semibold text-white">
                  + Landscape (16:9)
                </span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={draftPhotos.length >= MAX_CAROUSEL_PHOTOS}
                  onChange={(e) => {
                    void handleSelectDraftPhotos(e.target.files, 'landscape');
                    e.currentTarget.value = '';
                  }}
                  className="sr-only"
                />
              </label>

              <label
                className={`flex items-center justify-center gap-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-dashed border-amber-400/45 px-3 py-2.5 cursor-pointer transition-all ${
                  draftPhotos.length >= MAX_CAROUSEL_PHOTOS
                    ? 'opacity-40 pointer-events-none'
                    : ''
                }`}
              >
                <ImageIcon className="w-4 h-4 text-accent-amber shrink-0" />
                <span className="text-xs font-semibold text-white">
                  + Vertical (9:16)
                </span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={draftPhotos.length >= MAX_CAROUSEL_PHOTOS}
                  onChange={(e) => {
                    void handleSelectDraftPhotos(e.target.files, 'vertical');
                    e.currentTarget.value = '';
                  }}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {/* Series Thumbnail Strip with Explicit 16:9 / 9:16 Switch Per Photo */}
          {draftPhotos.length > 0 && (
            <div className="rounded-2xl bg-black/35 border border-white/10 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono text-slate-300">
                  Selected Photos ({draftPhotos.length}/{MAX_CAROUSEL_PHOTOS}) • Switch any photo between 16:9 &amp; 9:16
                </span>
                <button
                  type="button"
                  onClick={() => {
                    draftPhotos.forEach((d) => URL.revokeObjectURL(d.previewUrl));
                    setDraftPhotos([]);
                  }}
                  className="text-[10px] font-mono text-accent-crimson hover:underline"
                >
                  Clear All
                </button>
              </div>
              <div className="grid grid-cols-5 gap-2">
                {draftPhotos.map((draft, idx) => (
                  <div
                    key={draft.id}
                    className="relative rounded-xl overflow-hidden border border-white/20 bg-black/70 h-22 flex flex-col"
                  >
                    <div className="relative h-16 w-full">
                      <img
                        src={draft.previewUrl}
                        alt={`Slide ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-1 left-1 px-1 rounded bg-black/80 text-[9px] font-mono text-white">
                        {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeDraftPhoto(draft.id)}
                        aria-label={`Remove photo ${idx + 1}`}
                        className="absolute top-1 right-1 w-4 h-4 rounded-full bg-black/85 text-white flex items-center justify-center hover:bg-accent-crimson"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleDraftPhotoOrientation(draft.id)}
                      className={`w-full py-0.5 text-[9px] font-mono font-bold transition-colors ${
                        draft.orientation === 'vertical'
                          ? 'bg-amber-500 text-black'
                          : 'bg-cyan-400 text-black'
                      }`}
                    >
                      {draft.orientation === 'vertical' ? 'Vertical 9:16' : 'Landscape 16:9'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Upload All MP3s at Once OR Reuse Already-Added Studio MP3s */}
          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-200">
                MP3 Audio Tracks (Add All at Once or Reuse Existing)
              </label>
              <span className="text-[10px] font-mono text-accent-cyan">
                {audioFiles.length + reusedDraftTracks.length} attached
              </span>
            </div>

            <label className="flex items-center justify-center gap-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-dashed border-accent-cyan/45 px-3.5 py-2.5 cursor-pointer transition-all">
              <Music className="w-4 h-4 text-accent-cyan shrink-0" />
              <span className="text-xs font-semibold text-white">
                {audioFiles.length > 0
                  ? `${audioFiles.length} New MP3(s) Selected — Click to Add More`
                  : 'Select All New MP3s Together (Multi-Select)'}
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

            {studioMp3Library.length > 0 && (
              <div className="space-y-1.5 pt-1 border-t border-white/10">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono text-slate-300">
                    Reuse Already-Added Studio MP3s (No Re-Upload Needed):
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setReusedDraftTracks(
                        reusedDraftTracks.length === studioMp3Library.length
                          ? []
                          : studioMp3Library.map((t) => ({ ...t, id: createId('aud') }))
                      )
                    }
                    className="text-[10px] font-semibold text-accent-cyan hover:underline"
                  >
                    {reusedDraftTracks.length === studioMp3Library.length
                      ? 'Unselect All'
                      : `Attach All (${studioMp3Library.length})`}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {studioMp3Library.map((trk) => {
                    const selected = reusedDraftTracks.some((r) => r.url === trk.url);
                    return (
                      <button
                        key={trk.url}
                        type="button"
                        onClick={() => toggleReusedDraftTrack(trk)}
                        className={`px-2.5 py-1 rounded-full text-[11px] border transition-all truncate max-w-[220px] ${
                          selected
                            ? 'bg-accent-cyan/25 border-accent-cyan text-white font-semibold'
                            : 'bg-black/40 border-white/10 text-slate-300 hover:border-white/30'
                        }`}
                      >
                        {selected ? '✓ ' : '+ '}
                        {trk.title}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {audioFiles.length > 0 && (
              <div className="space-y-1.5 pt-1 border-t border-white/10">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono text-amber-200">
                    New MP3 Files to Upload ({audioFiles.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setAudioFiles([])}
                    className="text-[10px] font-mono text-accent-crimson hover:underline"
                  >
                    Clear New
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
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <MagneticButton variant="ghost" onClick={() => setUploadOpen(false)}>
              Cancel
            </MagneticButton>
            <MagneticButton type="submit" variant="amber" disabled={uploading}>
              <Upload className="w-4 h-4" />
              {uploading ? 'Saving Carousel...' : 'Save Carousel'}
            </MagneticButton>
          </div>
        </form>
      </ModalDrawer>

      {/* Modal 2: Manage Individual Carousel (Add/Delete Individual Photos & MP3s + Repeat Toggle) */}
      <ModalDrawer
        open={Boolean(managedCarousel)}
        onClose={() => setManagingId(null)}
        title={managedCarousel ? `Manage Carousel: ${managedCarousel.title}` : ''}
        subtitle="Add or delete individual photos (mixed Vertical & Landscape) and MP3 tracks inside this carousel."
        maxWidthClass="max-w-3xl"
      >
        {managedCarousel && (
          <div className="space-y-5">
            <form
              onSubmit={(e) => void handleSaveCarouselDetails(e)}
              className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
            >
              <input
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                placeholder="Carousel title"
                className="rounded-xl bg-black/40 border border-white/15 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={editSubtitle}
                onChange={(e) => setEditSubtitle(e.target.value)}
                placeholder="Subtitle"
                className="rounded-xl bg-black/40 border border-white/15 px-3 py-2 text-xs text-white"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={editQuote}
                  onChange={(e) => setEditQuote(e.target.value)}
                  placeholder="Quote"
                  className="flex-1 min-w-0 rounded-xl bg-black/40 border border-white/15 px-3 py-2 text-xs text-white"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-xl bg-accent-indigo/30 hover:bg-accent-indigo/50 border border-accent-indigo/50 text-xs font-semibold text-white shrink-0"
                >
                  Save
                </button>
              </div>
            </form>

            {/* Photos Section */}
            <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">
                  Carousel Photos ({getCarouselImages(managedCarousel).length}/10)
                </span>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1 rounded-full bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-400/50 px-3 py-1 text-xs font-semibold text-cyan-100 cursor-pointer">
                    <Monitor className="w-3.5 h-3.5" />
                    + Landscape
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="sr-only"
                      onChange={(e) => {
                        void handleAddPhotosToCarousel(
                          managedCarousel,
                          e.target.files,
                          'landscape'
                        );
                        e.currentTarget.value = '';
                      }}
                    />
                  </label>
                  <label className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 px-3 py-1 text-xs font-semibold text-amber-100 cursor-pointer">
                    <Plus className="w-3.5 h-3.5" />
                    + Vertical
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="sr-only"
                      onChange={(e) => {
                        void handleAddPhotosToCarousel(
                          managedCarousel,
                          e.target.files,
                          'vertical'
                        );
                        e.currentTarget.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>

              {getCarouselImages(managedCarousel).length === 0 ? (
                <p className="text-xs text-slate-500">No photos in this carousel yet.</p>
              ) : (
                <div className="grid grid-cols-5 gap-2.5">
                  {getCarouselImages(managedCarousel).map((img, pIdx) => (
                    <div
                      key={`${img.storagePath}-${pIdx}`}
                      className="relative h-24 rounded-xl overflow-hidden border border-white/20 bg-black/60"
                    >
                      <ResolvedImg
                        src={img.url}
                        alt={`Photo ${pIdx + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void handleFlipPhotoOrientation(managedCarousel, pIdx)
                        }
                        title="Click to flip Landscape / Vertical framing"
                        className={`absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold ${
                          img.orientation === 'vertical'
                            ? 'bg-amber-500 text-black'
                            : 'bg-cyan-400 text-black'
                        }`}
                      >
                        {img.orientation === 'vertical' ? '9:16' : '16:9'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleRemovePhotoFromCarousel(managedCarousel, pIdx)
                        }
                        aria-label={`Delete photo ${pIdx + 1}`}
                        className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/85 text-white flex items-center justify-center hover:bg-accent-crimson"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* MP3 Tracks Section */}
            <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white">
                  MP3 Tracks ({getCarouselAudioTracks(managedCarousel).length})
                </span>
                <label className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/50 px-3 py-1 text-xs font-semibold text-cyan-100 cursor-pointer">
                  <Plus className="w-3.5 h-3.5" />
                  Add MP3s
                  <input
                    type="file"
                    accept="audio/mpeg,audio/*"
                    multiple
                    className="sr-only"
                    onChange={(e) => {
                      void handleAddMp3sToCarousel(managedCarousel, e.target.files);
                      e.currentTarget.value = '';
                    }}
                  />
                </label>
              </div>

              {getCarouselAudioTracks(managedCarousel).length === 0 ? (
                <p className="text-xs text-slate-500">No MP3 tracks attached yet.</p>
              ) : (
                <div className="space-y-2">
                  {getCarouselAudioTracks(managedCarousel).map((trk, aIdx) => (
                    <div
                      key={`${trk.id}-${aIdx}`}
                      className="flex items-center justify-between gap-3 rounded-xl bg-black/40 border border-white/10 px-3 py-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Music className="w-4 h-4 text-accent-cyan shrink-0" />
                        <span className="text-xs font-medium text-white truncate">
                          {aIdx + 1}. {trk.title}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void handleRemoveMp3FromCarousel(managedCarousel, aIdx)
                        }
                        aria-label={`Remove MP3 ${trk.title}`}
                        className="p-1 text-slate-400 hover:text-accent-crimson shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {studioMp3Library.some(
                (libTrk) =>
                  !getCarouselAudioTracks(managedCarousel).some(
                    (cur) => cur.url === libTrk.url
                  )
              ) && (
                <div className="pt-2 border-t border-white/10 space-y-1.5">
                  <span className="block text-[11px] font-mono text-slate-400">
                    Quick-Attach Existing Studio MP3s (No Re-Upload):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {studioMp3Library
                      .filter(
                        (libTrk) =>
                          !getCarouselAudioTracks(managedCarousel).some(
                            (cur) => cur.url === libTrk.url
                          )
                      )
                      .map((libTrk) => (
                        <button
                          key={libTrk.url}
                          type="button"
                          onClick={() =>
                            void handleAttachExistingMp3ToCarousel(
                              managedCarousel,
                              libTrk
                            )
                          }
                          className="px-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-accent-cyan/20 border border-white/10 hover:border-accent-cyan text-[11px] text-slate-200 transition-colors"
                        >
                          + {libTrk.title}
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </ModalDrawer>

      {/* Modal 3: Enlarge Full-Resolution Lightbox View */}
      <ModalDrawer
        open={Boolean(enlargedState && enlargedActivePhoto)}
        onClose={() => setEnlargedState(null)}
        title={enlargedState?.item.title || ''}
        subtitle={
          enlargedState
            ? `${
                enlargedActivePhoto?.orientation === 'vertical'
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
              <ResolvedImg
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
              <blockquote className="font-luxena text-base text-slate-200 border-l-2 border-accent-amber pl-3">
                &ldquo;{enlargedState.item.quote}&rdquo;
              </blockquote>
            )}
            <div className="flex items-center justify-end">
              <a
                href={resolvedEnlargedUrl || enlargedActivePhoto.url}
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
