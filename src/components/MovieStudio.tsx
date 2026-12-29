import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Film,
  Plus,
  Play,
  Pause,
  Square,
  SkipBack,
  SkipForward,
  Scissors,
  Trash2,
  GripVertical,
  ArrowLeft,
  ArrowRight,
  FolderPlus,
  Search,
  Clock,
  Check,
  X,
  Pencil,
  Sparkles,
  Download,
  Volume2,
  VolumeX,
  AlertCircle,
  Cloud,
  HardDrive,
  RefreshCw,
  Layers,
  ListVideo,
  RotateCcw,
  ExternalLink,
  Copy
} from 'lucide-react';

export type StudioClipSource = 'media-lab' | 'assembly-council' | 'b-roll' | 'external';

export interface StudioClip {
  id: string;
  title: string;
  url: string;
  duration: number;
  trimStart: number;
  trimEnd: number;
  source: StudioClipSource;
  order: number;
  chapterId?: string;
  prompt?: string;
  notes?: string;
  aspectRatio?: string;
  resolution?: string;
  createdAt?: string;
}

export interface StudioChapter {
  id: string;
  title: string;
  order: number;
  description?: string;
  createdAt?: string;
}

interface AppBRollRef {
  id: string;
  url: string;
  label: string;
}

interface AppCharacterRef {
  id: string;
  name: string;
  role: string;
  lipSyncUrl?: string;
  animatedVideoUrl?: string;
  trailerUrl?: string;
}

interface SessionGeneratedClip {
  id: string;
  url: string;
  label: string;
  prompt: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: number;
}

interface MovieStudioProps {
  clips: StudioClip[];
  chapters: StudioChapter[];
  bRolls: AppBRollRef[];
  characters: AppCharacterRef[];
  isCloudSynced: boolean;
  isSyncing: boolean;
  onAddClip: (clip: Omit<StudioClip, 'id' | 'order' | 'createdAt'>) => void;
  onUpdateClip: (clipId: string, patch: Partial<StudioClip>) => void;
  onDeleteClip: (clipId: string) => void;
  onReorderClips: (chapterId: string, orderedClipIds: string[]) => void;
  onAddChapter: (title: string, description?: string) => string;
  onUpdateChapter: (chapterId: string, patch: Partial<StudioChapter>) => void;
  onDeleteChapter: (chapterId: string) => void;
  onReorderChapters: (orderedChapterIds: string[]) => void;
  onNotify?: (message: string, type: 'success' | 'info' | 'error') => void;
}

const TARGET_RUNTIME_OPTIONS = [
  { label: '10m Short', seconds: 600 },
  { label: '30m Episode', seconds: 1800 },
  { label: '1h Feature', seconds: 3600 },
  { label: '2h Movie', seconds: 7200 },
  { label: '3h Epic', seconds: 10800 },
];

const SOURCE_META: Record<StudioClipSource, { label: string; className: string }> = {
  'media-lab': { label: 'Media Lab', className: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  'assembly-council': { label: 'Council', className: 'bg-purple-500/15 text-purple-300 border-purple-500/30' },
  'b-roll': { label: 'B-Roll', className: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30' },
  external: { label: 'Custom', className: 'bg-white/10 text-starlight/80 border-white/15' },
};

function getTrimmedDuration(clip: StudioClip): number {
  const safeStart = Math.max(0, Number.isFinite(clip.trimStart) ? clip.trimStart : 0);
  const safeEnd = Math.max(safeStart, Number.isFinite(clip.trimEnd) ? clip.trimEnd : clip.duration || 0);
  return Math.max(0, safeEnd - safeStart);
}

function formatTimecode(totalSeconds: number, includeHours = false): string {
  const clamped = Math.max(0, Number.isFinite(totalSeconds) ? totalSeconds : 0);
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  if (includeHours || hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

function formatShortSeconds(sec: number): string {
  const val = Math.max(0, Number.isFinite(sec) ? sec : 0);
  if (val >= 60) return formatTimecode(val);
  return `${val.toFixed(1)}s`;
}

function getClipCardWidthClass(durationSec: number): string {
  if (durationSec <= 5) return 'w-36';
  if (durationSec <= 9) return 'w-44';
  if (durationSec <= 15) return 'w-52';
  if (durationSec <= 30) return 'w-60';
  return 'w-68';
}

export const MovieStudio: React.FC<MovieStudioProps> = ({
  clips,
  chapters,
  bRolls,
  characters,
  isCloudSynced,
  isSyncing,
  onAddClip,
  onUpdateClip,
  onDeleteClip,
  onReorderClips,
  onAddChapter,
  onUpdateChapter,
  onDeleteChapter,
  onReorderChapters,
  onNotify,
}) => {
  const sortedChapters = useMemo(
    () => [...chapters].sort((a, b) => a.order - b.order),
    [chapters]
  );

  const [activeChapterId, setActiveChapterId] = useState<string>(sortedChapters[0]?.id || '');
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [targetRuntimeSec, setTargetRuntimeSec] = useState<number>(7200);

  // Playback / Preview Engine State
  const [previewMode, setPreviewMode] = useState<'single' | 'chapter' | 'movie'>('single');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [videoErrorMap, setVideoErrorMap] = useState<Record<string, boolean>>({});
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const autoAdvanceRef = useRef<boolean>(false);

  // Library Filter State
  const [librarySearch, setLibrarySearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | StudioClipSource>('all');
  const [libraryScope, setLibraryScope] = useState<'all' | 'unassigned'>('all');

  // Chapter Form / Edit State
  const [showNewChapterForm, setShowNewChapterForm] = useState(false);
  const [newChapterTitle, setNewChapterTitle] = useState('');
  const [newChapterDesc, setNewChapterDesc] = useState('');
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [editChapterTitle, setEditChapterTitle] = useState('');
  const [editChapterDesc, setEditChapterDesc] = useState('');
  const [confirmDeleteChapterId, setConfirmDeleteChapterId] = useState<string | null>(null);

  // Selected Clip Edit Draft State (saves on button/blur to avoid keystroke Firestore writes)
  const [draftTitle, setDraftTitle] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [draftTrimStart, setDraftTrimStart] = useState(0);
  const [draftTrimEnd, setDraftTrimEnd] = useState(6);
  const [confirmDeleteClipId, setConfirmDeleteClipId] = useState<string | null>(null);

  // Drag-and-Drop Timeline Reorder State
  const [draggedClipId, setDraggedClipId] = useState<string | null>(null);
  const [dragOverClipId, setDragOverClipId] = useState<string | null>(null);

  // Add Clip Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [addModalTab, setAddModalTab] = useState<'url' | 'session' | 'app'>('session');
  const [newClipTitle, setNewClipTitle] = useState('');
  const [newClipUrl, setNewClipUrl] = useState('');
  const [newClipDuration, setNewClipDuration] = useState('10');
  const [newClipSource, setNewClipSource] = useState<StudioClipSource>('external');
  const [newClipNotes, setNewClipNotes] = useState('');
  const [assignOnAdd, setAssignOnAdd] = useState(true);
  const [sessionClips, setSessionClips] = useState<SessionGeneratedClip[]>([]);
  const [loadingSessionClips, setLoadingSessionClips] = useState(false);

  // Keep activeChapterId synced if chapters are created/deleted
  useEffect(() => {
    if (sortedChapters.length === 0) {
      if (activeChapterId !== '') setActiveChapterId('');
      return;
    }
    if (!sortedChapters.some((ch) => ch.id === activeChapterId)) {
      setActiveChapterId(sortedChapters[0].id);
    }
  }, [sortedChapters, activeChapterId]);

  const activeChapterClips = useMemo(
    () =>
      clips
        .filter((c) => c.chapterId === activeChapterId)
        .sort((a, b) => a.order - b.order),
    [clips, activeChapterId]
  );

  // Full movie ordered queue across all chapters
  const fullMovieQueue = useMemo(() => {
    const queue: Array<{ clip: StudioClip; chapter: StudioChapter; chapterIdx: number; sceneIdx: number }> = [];
    sortedChapters.forEach((chapter, chIdx) => {
      const chClips = clips
        .filter((c) => c.chapterId === chapter.id)
        .sort((a, b) => a.order - b.order);
      chClips.forEach((clip, sIdx) => {
        queue.push({ clip, chapter, chapterIdx: chIdx, sceneIdx: sIdx });
      });
    });
    return queue;
  }, [sortedChapters, clips]);

  // Active playback queue based on previewMode
  const activeQueue = useMemo(() => {
    if (previewMode === 'movie') return fullMovieQueue;
    if (previewMode === 'chapter') {
      const ch = sortedChapters.find((c) => c.id === activeChapterId);
      const chIdx = sortedChapters.findIndex((c) => c.id === activeChapterId);
      if (!ch) return [];
      return activeChapterClips.map((clip, sIdx) => ({
        clip,
        chapter: ch,
        chapterIdx: chIdx,
        sceneIdx: sIdx,
      }));
    }
    return [];
  }, [previewMode, fullMovieQueue, sortedChapters, activeChapterId, activeChapterClips]);

  const selectedClip = useMemo(() => {
    if (selectedClipId) {
      const found = clips.find((c) => c.id === selectedClipId);
      if (found) return found;
    }
    return activeChapterClips[0] || clips[0] || null;
  }, [clips, selectedClipId, activeChapterClips]);

  // Keep draft inputs in sync when switching selected clip
  useEffect(() => {
    if (selectedClip) {
      setDraftTitle(selectedClip.title);
      setDraftNotes(selectedClip.notes || '');
      setDraftTrimStart(selectedClip.trimStart);
      setDraftTrimEnd(selectedClip.trimEnd > selectedClip.trimStart ? selectedClip.trimEnd : Math.max(selectedClip.duration, selectedClip.trimStart));
    }
  }, [selectedClip?.id]);

  // Keep draft trims aligned if metadata auto-update adjusts duration/trimEnd
  useEffect(() => {
    if (selectedClip) {
      setDraftTrimStart(selectedClip.trimStart);
      setDraftTrimEnd(selectedClip.trimEnd);
    }
  }, [selectedClip?.trimStart, selectedClip?.trimEnd, selectedClip?.duration]);

  // Total runtime metrics
  const totalMovieSeconds = useMemo(
    () => fullMovieQueue.reduce((sum, entry) => sum + getTrimmedDuration(entry.clip), 0),
    [fullMovieQueue]
  );

  const chapterDurations = useMemo(() => {
    const map: Record<string, { seconds: number; count: number }> = {};
    sortedChapters.forEach((ch) => {
      const chClips = clips.filter((c) => c.chapterId === ch.id);
      map[ch.id] = {
        count: chClips.length,
        seconds: chClips.reduce((s, c) => s + getTrimmedDuration(c), 0),
      };
    });
    return map;
  }, [sortedChapters, clips]);

  // Cumulative movie timecode for selected clip
  const activeQueueIndex = useMemo(() => {
    if (!selectedClip) return -1;
    return activeQueue.findIndex((item) => item.clip.id === selectedClip.id);
  }, [activeQueue, selectedClip]);

  const queueTotalSeconds = useMemo(
    () => activeQueue.reduce((sum, item) => sum + getTrimmedDuration(item.clip), 0),
    [activeQueue]
  );

  const queueElapsedSeconds = useMemo(() => {
    if (!selectedClip || activeQueueIndex < 0) return 0;
    const prior = activeQueue
      .slice(0, activeQueueIndex)
      .reduce((sum, item) => sum + getTrimmedDuration(item.clip), 0);
    const localOffset = Math.max(0, currentTime - selectedClip.trimStart);
    return prior + Math.min(localOffset, getTrimmedDuration(selectedClip));
  }, [activeQueue, activeQueueIndex, currentTime, selectedClip]);

  // Filtered Library Clips
  const filteredLibraryClips = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    return [...clips]
      .filter((clip) => {
        if (libraryScope === 'unassigned' && clip.chapterId) return false;
        if (sourceFilter !== 'all' && clip.source !== sourceFilter) return false;
        if (q) {
          return (
            clip.title.toLowerCase().includes(q) ||
            (clip.prompt || '').toLowerCase().includes(q) ||
            (clip.notes || '').toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '') || a.order - b.order);
  }, [clips, librarySearch, sourceFilter, libraryScope]);

  // App-sourced available character videos
  const appAssetClips = useMemo(() => {
    const list: Array<{ key: string; title: string; url: string; source: StudioClipSource; notes: string }> = [];
    characters.forEach((char) => {
      if (char.animatedVideoUrl && !char.animatedVideoUrl.includes('cosmic_fallback')) {
        list.push({
          key: `char-anim-${char.id}`,
          title: `Council Clip: ${char.name}`,
          url: char.animatedVideoUrl,
          source: 'assembly-council',
          notes: `Animated portrait for ${char.name} (${char.role})`,
        });
      }
      if (char.lipSyncUrl && !char.lipSyncUrl.includes('cosmic_fallback')) {
        list.push({
          key: `char-lip-${char.id}`,
          title: `Council Speech: ${char.name}`,
          url: char.lipSyncUrl,
          source: 'assembly-council',
          notes: `Lip-sync clip for ${char.name}`,
        });
      }
      if (char.trailerUrl && !char.trailerUrl.includes('cosmic_fallback')) {
        list.push({
          key: `char-trailer-${char.id}`,
          title: `Trailer: ${char.name}`,
          url: char.trailerUrl,
          source: 'assembly-council',
          notes: `Character trailer for ${char.name}`,
        });
      }
    });
    bRolls.forEach((br) => {
      if (br.url && br.url !== 'cosmic_fallback') {
        list.push({
          key: `broll-${br.id}`,
          title: br.label || 'Cosmic B-Roll',
          url: br.url,
          source: br.url.startsWith('/api/generated-video/') ? 'media-lab' : 'b-roll',
          notes: 'Imported from B-Roll Library',
        });
      }
    });
    return list;
  }, [characters, bRolls]);

  // Sync playbackRate & mute to <video>
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackSpeed;
      videoRef.current.muted = isMuted;
    }
  }, [playbackSpeed, isMuted, selectedClip?.id]);

  // When selected clip changes during sequential preview, seek to trimStart and play
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !selectedClip) return;
    setCurrentTime(selectedClip.trimStart);

    const onReady = () => {
      try {
        if (Math.abs(vid.currentTime - selectedClip.trimStart) > 0.15) {
          vid.currentTime = selectedClip.trimStart;
        }
        vid.playbackRate = playbackSpeed;
        vid.muted = isMuted;
      } catch {}
      if (autoAdvanceRef.current || isPlaying) {
        autoAdvanceRef.current = false;
        vid.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
      }
    };

    if (vid.readyState >= 1) {
      onReady();
    } else {
      vid.addEventListener('loadedmetadata', onReady, { once: true });
      return () => vid.removeEventListener('loadedmetadata', onReady);
    }
  }, [selectedClip?.id]);

  // Fetch session AI clips from backend
  const fetchSessionGeneratedClips = async () => {
    setLoadingSessionClips(true);
    try {
      const res = await fetch('/api/generated-videos');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setSessionClips(Array.isArray(data.clips) ? data.clips : []);
    } catch {
      setSessionClips([]);
      onNotify?.('Unable to fetch completed server video clips right now.', 'error');
    } finally {
      setLoadingSessionClips(false);
    }
  };

  useEffect(() => {
    if (showAddModal && addModalTab === 'session') {
      fetchSessionGeneratedClips();
    }
  }, [showAddModal, addModalTab]);

  // Sequential Advance Helper
  const advanceToClipOffset = (delta: number, keepPlaying: boolean) => {
    const queue = previewMode === 'single' ? activeChapterClips.map((clip) => ({ clip, chapterId: clip.chapterId || activeChapterId })) : activeQueue.map((item) => ({ clip: item.clip, chapterId: item.chapter.id }));
    if (queue.length === 0 || !selectedClip) {
      setIsPlaying(false);
      return;
    }
    const idx = queue.findIndex((item) => item.clip.id === selectedClip.id);
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= queue.length) {
      setIsPlaying(false);
      autoAdvanceRef.current = false;
      if (videoRef.current) {
        videoRef.current.pause();
        videoRef.current.currentTime = selectedClip.trimStart;
      }
      if (nextIdx >= queue.length && previewMode !== 'single') {
        onNotify?.(
          previewMode === 'movie' ? 'Full movie preview completed.' : 'Chapter preview completed.',
          'info'
        );
      }
      return;
    }
    const target = queue[nextIdx];
    autoAdvanceRef.current = keepPlaying;
    if (target.chapterId && target.chapterId !== activeChapterId) {
      setActiveChapterId(target.chapterId);
    }
    setSelectedClipId(target.clip.id);
    if (!keepPlaying) {
      setIsPlaying(false);
    }
  };

  const handleVideoLoadedMetadata = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    if (!selectedClip) return;
    const realDur = e.currentTarget.duration;
    if (Number.isFinite(realDur) && realDur > 0.2) {
      const rounded = Math.round(realDur * 10) / 10;
      const shouldUpdateDuration = Math.abs((selectedClip.duration || 0) - rounded) > 0.35;
      if (shouldUpdateDuration) {
        const nextTrimEnd =
          selectedClip.trimEnd <= 0 ||
          selectedClip.trimEnd > rounded ||
          Math.abs(selectedClip.trimEnd - selectedClip.duration) < 0.35
            ? rounded
            : selectedClip.trimEnd;
        const nextTrimStart = Math.min(selectedClip.trimStart, Math.max(0, nextTrimEnd - 0.5));
        onUpdateClip(selectedClip.id, {
          duration: rounded,
          trimStart: Math.round(nextTrimStart * 10) / 10,
          trimEnd: Math.round(nextTrimEnd * 10) / 10,
        });
      }
      try {
        e.currentTarget.currentTime = Math.min(selectedClip.trimStart, Math.max(0, rounded - 0.1));
      } catch {}
    }
  };

  const handleVideoTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    if (!selectedClip) return;
    const t = e.currentTarget.currentTime;
    setCurrentTime(t);

    if (selectedClip.trimEnd > selectedClip.trimStart + 0.1 && t >= selectedClip.trimEnd - 0.04) {
      if (previewMode !== 'single' && isPlaying) {
        advanceToClipOffset(1, true);
      } else {
        e.currentTarget.pause();
        e.currentTarget.currentTime = selectedClip.trimStart;
        setCurrentTime(selectedClip.trimStart);
        setIsPlaying(false);
      }
    }
  };

  const handleVideoEnded = () => {
    if (previewMode !== 'single' && isPlaying) {
      advanceToClipOffset(1, true);
    } else {
      setIsPlaying(false);
      if (selectedClip && videoRef.current) {
        videoRef.current.currentTime = selectedClip.trimStart;
      }
    }
  };

  const handleTogglePlay = () => {
    const vid = videoRef.current;
    if (!vid || !selectedClip) return;
    if (isPlaying) {
      vid.pause();
      setIsPlaying(false);
      autoAdvanceRef.current = false;
    } else {
      if (vid.currentTime < selectedClip.trimStart || vid.currentTime >= selectedClip.trimEnd - 0.1) {
        vid.currentTime = selectedClip.trimStart;
      }
      vid.playbackRate = playbackSpeed;
      vid.muted = isMuted;
      vid.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    }
  };

  const handleStopPreview = () => {
    autoAdvanceRef.current = false;
    setIsPlaying(false);
    if (videoRef.current && selectedClip) {
      videoRef.current.pause();
      videoRef.current.currentTime = selectedClip.trimStart;
      setCurrentTime(selectedClip.trimStart);
    }
  };

  const startChapterPreview = () => {
    if (activeChapterClips.length === 0) {
      onNotify?.('Add at least one clip to this chapter first.', 'info');
      return;
    }
    setPreviewMode('chapter');
    const first = activeChapterClips[0];
    if (selectedClip?.id === first.id && videoRef.current) {
      videoRef.current.currentTime = first.trimStart;
      videoRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      autoAdvanceRef.current = true;
      setSelectedClipId(first.id);
    }
  };

  const startFullMoviePreview = () => {
    if (fullMovieQueue.length === 0) {
      onNotify?.('Assign clips to one or more chapters to preview the full movie.', 'info');
      return;
    }
    setPreviewMode('movie');
    const first = fullMovieQueue[0];
    setActiveChapterId(first.chapter.id);
    if (selectedClip?.id === first.clip.id && videoRef.current) {
      videoRef.current.currentTime = first.clip.trimStart;
      videoRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      autoAdvanceRef.current = true;
      setSelectedClipId(first.clip.id);
    }
  };

  const ensureActiveChapter = (): string => {
    if (activeChapterId && sortedChapters.some((ch) => ch.id === activeChapterId)) {
      return activeChapterId;
    }
    const newId = onAddChapter(`Chapter ${sortedChapters.length + 1}`, 'Opening sequence');
    setActiveChapterId(newId);
    return newId;
  };

  const handleCreateChapter = () => {
    const title = newChapterTitle.trim() || `Chapter ${sortedChapters.length + 1}`;
    const id = onAddChapter(title, newChapterDesc.trim());
    setActiveChapterId(id);
    setNewChapterTitle('');
    setNewChapterDesc('');
    setShowNewChapterForm(false);
  };

  const handleSaveChapterEdit = () => {
    if (!editingChapterId) return;
    const title = editChapterTitle.trim();
    if (!title) return;
    onUpdateChapter(editingChapterId, {
      title,
      description: editChapterDesc.trim(),
    });
    setEditingChapterId(null);
  };

  const handleMoveChapter = (chapterId: string, dir: -1 | 1) => {
    const idx = sortedChapters.findIndex((c) => c.id === chapterId);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= sortedChapters.length) return;
    const ordered = sortedChapters.map((c) => c.id);
    const [moved] = ordered.splice(idx, 1);
    ordered.splice(swapIdx, 0, moved);
    onReorderChapters(ordered);
  };

  const handleMoveClipInChapter = (clipId: string, dir: -1 | 1) => {
    const idx = activeChapterClips.findIndex((c) => c.id === clipId);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= activeChapterClips.length) return;
    const ordered = activeChapterClips.map((c) => c.id);
    const [moved] = ordered.splice(idx, 1);
    ordered.splice(swapIdx, 0, moved);
    onReorderClips(activeChapterId, ordered);
  };

  const handleTimelineDrop = (targetClipId: string) => {
    if (!draggedClipId || draggedClipId === targetClipId) {
      setDraggedClipId(null);
      setDragOverClipId(null);
      return;
    }
    const ordered = activeChapterClips.map((c) => c.id);
    const fromIdx = ordered.indexOf(draggedClipId);
    const toIdx = ordered.indexOf(targetClipId);
    if (fromIdx === -1 || toIdx === -1) {
      setDraggedClipId(null);
      setDragOverClipId(null);
      return;
    }
    const [moved] = ordered.splice(fromIdx, 1);
    ordered.splice(toIdx, 0, moved);
    onReorderClips(activeChapterId, ordered);
    setDraggedClipId(null);
    setDragOverClipId(null);
  };

  const handleAssignClipToActiveChapter = (clip: StudioClip) => {
    const targetChapterId = ensureActiveChapter();
    const maxOrder = clips
      .filter((c) => c.chapterId === targetChapterId)
      .reduce((m, c) => Math.max(m, c.order), -1);
    onUpdateClip(clip.id, {
      chapterId: targetChapterId,
      order: maxOrder + 1,
    });
    setSelectedClipId(clip.id);
    onNotify?.(`Added "${clip.title}" to timeline.`, 'success');
  };

  const handleSaveClipDetails = () => {
    if (!selectedClip) return;
    const cleanTitle = draftTitle.trim() || selectedClip.title;
    onUpdateClip(selectedClip.id, {
      title: cleanTitle.slice(0, 200),
      notes: draftNotes.trim().slice(0, 2048),
    });
    onNotify?.('Clip details saved.', 'success');
  };

  const handleApplyTrim = (nextStart: number, nextEnd: number) => {
    if (!selectedClip) return;
    const maxDur = Math.max(0.5, selectedClip.duration || 10);
    const safeStart = Math.max(0, Math.min(maxDur - 0.5, Math.round(nextStart * 10) / 10));
    const safeEnd = Math.max(safeStart + 0.5, Math.min(maxDur, Math.round(nextEnd * 10) / 10));
    setDraftTrimStart(safeStart);
    setDraftTrimEnd(safeEnd);
    onUpdateClip(selectedClip.id, { trimStart: safeStart, trimEnd: safeEnd });
  };

  const handleDuplicateClipInChapter = (clip: StudioClip) => {
    const targetChapterId = clip.chapterId || ensureActiveChapter();
    onAddClip({
      title: `${clip.title} (Copy)`.slice(0, 200),
      url: clip.url,
      duration: clip.duration,
      trimStart: clip.trimStart,
      trimEnd: clip.trimEnd,
      source: clip.source,
      chapterId: targetChapterId,
      prompt: clip.prompt,
      notes: clip.notes,
      aspectRatio: clip.aspectRatio,
      resolution: clip.resolution,
    });
    onNotify?.(`Duplicated "${clip.title}".`, 'success');
  };

  const handleAddCustomClipSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const url = newClipUrl.trim();
    if (!url || (!url.startsWith('http://') && !url.startsWith('https://') && !url.startsWith('/api/'))) {
      onNotify?.('Enter a valid video URL (http://, https://, or /api/...).', 'error');
      return;
    }
    const dur = Math.max(1, Math.min(86400, parseFloat(newClipDuration) || 10));
    const title = newClipTitle.trim() || `Clip ${clips.length + 1}`;
    const targetChapterId = assignOnAdd ? ensureActiveChapter() : '';

    onAddClip({
      title: title.slice(0, 200),
      url: url.slice(0, 2048),
      duration: dur,
      trimStart: 0,
      trimEnd: dur,
      source: newClipSource,
      chapterId: targetChapterId,
      notes: newClipNotes.trim().slice(0, 2048),
    });
    setNewClipTitle('');
    setNewClipUrl('');
    setNewClipDuration('10');
    setNewClipNotes('');
    setShowAddModal(false);
  };

  const handleQuickImportClip = (item: {
    title: string;
    url: string;
    source: StudioClipSource;
    prompt?: string;
    notes?: string;
    duration?: number;
  }) => {
    if (clips.some((c) => c.url === item.url)) {
      onNotify?.(`"${item.title}" is already in your Clip Library.`, 'info');
      return;
    }
    const targetChapterId = assignOnAdd ? ensureActiveChapter() : '';
    const dur = item.duration || 8;
    onAddClip({
      title: item.title.slice(0, 200),
      url: item.url.slice(0, 2048),
      duration: dur,
      trimStart: 0,
      trimEnd: dur,
      source: item.source,
      chapterId: targetChapterId,
      prompt: (item.prompt || '').slice(0, 4096),
      notes: (item.notes || '').slice(0, 2048),
    });
    onNotify?.(`Saved "${item.title}" to Movie Studio.`, 'success');
  };

  const progressPct = Math.min(100, targetRuntimeSec > 0 ? Math.round((totalMovieSeconds / targetRuntimeSec) * 100) : 0);
  const activeClipDuration = selectedClip ? getTrimmedDuration(selectedClip) : 0;
  const activeClipElapsed = selectedClip
    ? Math.max(0, Math.min(activeClipDuration, currentTime - selectedClip.trimStart))
    : 0;

  return (
    <div className="space-y-6">
      {/* Header & Movie Runtime Telemetry */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-white/5 pb-5">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-3xl sm:text-4xl font-display font-medium">
              Movie <span className="text-amber-400">Studio</span>
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono border ${
                isCloudSynced
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                  : 'bg-white/5 text-starlight/60 border-white/10'
              }`}
              title={
                isCloudSynced
                  ? 'Clips and chapters sync automatically to Firestore'
                  : 'Saved locally in your browser. Sign in to sync across devices.'
              }
            >
              {isSyncing ? (
                <RefreshCw className="w-3 h-3 animate-spin" />
              ) : isCloudSynced ? (
                <Cloud className="w-3 h-3" />
              ) : (
                <HardDrive className="w-3 h-3" />
              )}
              {isSyncing ? 'Syncing…' : isCloudSynced ? 'Cloud Synced' : 'Local Storage'}
            </span>
          </div>
          <p className="text-starlight/45 font-mono text-[11px] uppercase tracking-wider mt-1.5">
            Persistent Clip Library · Chapter Organizer · Trim & Sequential Timeline Preview
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setAddModalTab('session');
              setShowAddModal(true);
            }}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer shadow-[0_0_20px_rgba(251,191,36,0.18)]"
          >
            <Plus className="w-4 h-4" />
            Add / Import Clips
          </button>
          <button
            type="button"
            onClick={() => setShowNewChapterForm(true)}
            className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-starlight font-bold text-xs uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer"
          >
            <FolderPlus className="w-4 h-4 text-purple-400" />
            New Chapter
          </button>
          <button
            type="button"
            onClick={startFullMoviePreview}
            disabled={fullMovieQueue.length === 0}
            className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white font-bold text-xs uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Preview Movie
          </button>
        </div>
      </div>

      {/* Movie Runtime & Target Bar */}
      <div className="glass-panel p-4 bg-[#070713]/85 border border-white/5 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
        <div className="md:col-span-3 flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/25">
            <Clock className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <p className="text-[10px] font-mono uppercase tracking-widest text-starlight/40">Assembled Runtime</p>
            <p className="text-xl font-mono font-bold text-white leading-tight">
              {formatTimecode(totalMovieSeconds, true)}
            </p>
          </div>
        </div>

        <div className="md:col-span-3 flex items-center gap-5 text-xs font-mono">
          <div>
            <span className="text-starlight/40 block text-[9px] uppercase tracking-wider">Chapters</span>
            <span className="text-purple-300 font-bold text-sm">{sortedChapters.length}</span>
          </div>
          <div className="h-6 w-px bg-white/10" />
          <div>
            <span className="text-starlight/40 block text-[9px] uppercase tracking-wider">Timeline Clips</span>
            <span className="text-amber-300 font-bold text-sm">{fullMovieQueue.length}</span>
          </div>
          <div className="h-6 w-px bg-white/10" />
          <div>
            <span className="text-starlight/40 block text-[9px] uppercase tracking-wider">Library Total</span>
            <span className="text-cyan-300 font-bold text-sm">{clips.length}</span>
          </div>
        </div>

        <div className="md:col-span-6 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-wider">
            <span className="text-starlight/50">Target Movie Progress ({progressPct}%)</span>
            <div className="flex items-center gap-1.5">
              {TARGET_RUNTIME_OPTIONS.map((opt) => (
                <button
                  key={opt.seconds}
                  type="button"
                  onClick={() => setTargetRuntimeSec(opt.seconds)}
                  className={`px-2 py-0.5 rounded-md border text-[9px] cursor-pointer transition-colors ${
                    targetRuntimeSec === opt.seconds
                      ? 'bg-amber-500/20 border-amber-500/40 text-amber-300 font-bold'
                      : 'bg-white/[0.03] border-white/10 text-starlight/45 hover:text-starlight'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="w-full h-2 bg-white/5 rounded-full overflow-hidden border border-white/5">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${progressPct}%` }}
              transition={{ duration: 0.4, ease: 'easeOut' }}
              className="h-full bg-linear-to-r from-amber-500 via-orange-400 to-purple-500 rounded-full"
            />
          </div>
        </div>
      </div>

      {/* Main Studio Workspace: Monitor + Trimmer (Left 8) | Persistent Clip Library (Right 4) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Sequential Preview Monitor + Trimmer */}
        <div className="xl:col-span-8 space-y-5">
          {/* Preview Monitor */}
          <div className="glass-panel bg-[#05050f]/90 border border-white/10 overflow-hidden rounded-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-white/5 bg-black/40">
              <div className="flex items-center gap-2 min-w-0">
                <Film className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-amber-300">
                  {previewMode === 'movie'
                    ? 'Full Movie Preview'
                    : previewMode === 'chapter'
                    ? 'Chapter Preview'
                    : 'Clip Preview'}
                </span>
                {selectedClip && (
                  <span className="text-xs text-starlight/70 truncate">
                    — {selectedClip.title}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {(['single', 'chapter', 'movie'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setPreviewMode(mode)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-mono uppercase border cursor-pointer transition-all ${
                      previewMode === mode
                        ? 'bg-purple-500/20 border-purple-500/40 text-purple-200 font-bold'
                        : 'bg-white/[0.02] border-white/10 text-starlight/45 hover:text-starlight'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            {/* 16:9 Cinema Canvas */}
            <div className="relative aspect-video bg-black flex items-center justify-center overflow-hidden">
              {selectedClip ? (
                videoErrorMap[selectedClip.id] ? (
                  <div className="text-center p-8 space-y-3 max-w-md">
                    <AlertCircle className="w-10 h-10 text-rose-400 mx-auto" />
                    <p className="text-sm font-bold text-white">Video stream unavailable</p>
                    <p className="text-xs text-starlight/55 leading-relaxed">
                      This clip&apos;s URL could not be loaded (in-memory generated clips reset after a server restart). Replace the URL or skip to the next clip.
                    </p>
                    <div className="flex items-center justify-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() =>
                          setVideoErrorMap((prev) => {
                            const next = { ...prev };
                            delete next[selectedClip.id];
                            return next;
                          })
                        }
                        className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-mono text-white cursor-pointer"
                      >
                        Retry
                      </button>
                      {previewMode !== 'single' && (
                        <button
                          type="button"
                          onClick={() => advanceToClipOffset(1, true)}
                          className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-mono font-bold text-black cursor-pointer"
                        >
                          Skip to Next Clip
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <video
                    key={selectedClip.id + '|' + selectedClip.url}
                    ref={videoRef}
                    src={selectedClip.url}
                    playsInline
                    preload="metadata"
                    muted={isMuted}
                    onLoadedMetadata={handleVideoLoadedMetadata}
                    onTimeUpdate={handleVideoTimeUpdate}
                    onEnded={handleVideoEnded}
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onError={() => setVideoErrorMap((prev) => ({ ...prev, [selectedClip.id]: true }))}
                    className="w-full h-full object-contain"
                  />
                )
              ) : (
                <div className="text-center p-10 space-y-3">
                  <ListVideo className="w-12 h-12 text-starlight/20 mx-auto" />
                  <p className="text-sm font-bold text-starlight/70">Your Movie Studio is ready</p>
                  <p className="text-xs text-starlight/40 max-w-sm mx-auto">
                    Import your generated AI clips from Media Lab or Assembly Council, or add any MP4/WebM URL to start assembling chapters.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowAddModal(true)}
                    className="mt-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold uppercase tracking-wider cursor-pointer"
                  >
                    Add Your First Clip
                  </button>
                </div>
              )}

              {/* Active Sequence Overlay Badge */}
              {selectedClip && previewMode !== 'single' && activeQueueIndex >= 0 && (
                <div className="absolute top-3 left-3 px-3 py-1.5 rounded-lg bg-black/70 backdrop-blur-md border border-white/10 text-[10px] font-mono text-starlight/90 flex items-center gap-2 pointer-events-none">
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                  <span>
                    {activeQueue[activeQueueIndex]?.chapter.title} · Clip {activeQueueIndex + 1} / {activeQueue.length}
                  </span>
                </div>
              )}

              {selectedClip && (
                <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-md bg-black/75 backdrop-blur-md border border-white/10 text-[10px] font-mono text-amber-300 pointer-events-none">
                  IN {formatShortSeconds(selectedClip.trimStart)} → OUT {formatShortSeconds(selectedClip.trimEnd)}
                </div>
              )}
            </div>

            {/* Transport Controls Bar */}
            <div className="p-4 bg-black/50 border-t border-white/5 space-y-3">
              {/* Scrub bar across active trimmed window */}
              {selectedClip && (
                <div className="flex items-center gap-3">
                  <span className="text-[10px] font-mono text-starlight/60 w-12 text-right">
                    {formatShortSeconds(activeClipElapsed)}
                  </span>
                  <input
                    type="range"
                    min={selectedClip.trimStart}
                    max={Math.max(selectedClip.trimStart + 0.1, selectedClip.trimEnd)}
                    step="0.1"
                    value={Math.max(selectedClip.trimStart, Math.min(selectedClip.trimEnd, currentTime))}
                    onChange={(e) => {
                      const next = parseFloat(e.target.value);
                      setCurrentTime(next);
                      if (videoRef.current) videoRef.current.currentTime = next;
                    }}
                    className="flex-1 h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer accent-amber-500"
                  />
                  <span className="text-[10px] font-mono text-starlight/60 w-12">
                    {formatShortSeconds(activeClipDuration)}
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => advanceToClipOffset(-1, isPlaying)}
                    disabled={!selectedClip}
                    className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-starlight disabled:opacity-30 cursor-pointer"
                    title="Previous clip"
                  >
                    <SkipBack className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    disabled={!selectedClip}
                    className="w-10 h-10 rounded-full bg-amber-500 hover:bg-amber-400 text-black flex items-center justify-center disabled:opacity-30 cursor-pointer transition-transform active:scale-95"
                    title={isPlaying ? 'Pause' : 'Play'}
                  >
                    {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={handleStopPreview}
                    disabled={!selectedClip}
                    className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-starlight disabled:opacity-30 cursor-pointer"
                    title="Stop & return to trim start"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                  </button>
                  <button
                    type="button"
                    onClick={() => advanceToClipOffset(1, isPlaying)}
                    disabled={!selectedClip}
                    className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-starlight disabled:opacity-30 cursor-pointer"
                    title="Next clip"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>

                  {previewMode !== 'single' && activeQueue.length > 0 && (
                    <span className="ml-2 text-[10px] font-mono text-purple-300">
                      Sequence: {formatTimecode(queueElapsedSeconds, true)} / {formatTimecode(queueTotalSeconds, true)}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1 bg-white/5 rounded-lg p-1 border border-white/10">
                    {[0.5, 1, 1.5, 2].map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => setPlaybackSpeed(spd)}
                        className={`px-2 py-0.5 rounded text-[10px] font-mono cursor-pointer transition-colors ${
                          playbackSpeed === spd
                            ? 'bg-amber-500 text-black font-bold'
                            : 'text-starlight/60 hover:text-white'
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsMuted((m) => !m)}
                    className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-starlight cursor-pointer"
                    title={isMuted ? 'Unmute' : 'Mute'}
                  >
                    {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-amber-400" />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Clip Trimmer & Inspector */}
          {selectedClip && (
            <div className="glass-panel p-5 bg-[#070713]/85 border border-white/10 rounded-2xl space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/5 pb-3">
                <h3 className="text-sm font-display font-bold flex items-center gap-2">
                  <Scissors className="w-4 h-4 text-amber-400" />
                  <span>Clip Trimmer & Inspector</span>
                  <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono border ${SOURCE_META[selectedClip.source].className}`}>
                    {SOURCE_META[selectedClip.source].label}
                  </span>
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDuplicateClipInChapter(selectedClip)}
                    className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-mono text-starlight flex items-center gap-1 cursor-pointer"
                    title="Duplicate clip"
                  >
                    <Copy className="w-3 h-3" />
                    Duplicate
                  </button>
                  <a
                    href={selectedClip.url}
                    download
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-mono text-starlight flex items-center gap-1"
                    title="Open or download clip"
                  >
                    <Download className="w-3 h-3" />
                    Download
                  </a>
                </div>
              </div>

              {/* Trim Controls */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-2">
                  <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider">
                    <span className="text-starlight/60">Trim Start (In-Point)</span>
                    <span className="text-amber-300 font-bold">{draftTrimStart.toFixed(1)}s</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0.5, selectedClip.duration - 0.5)}
                    step="0.1"
                    value={Math.min(draftTrimStart, Math.max(0, selectedClip.duration - 0.5))}
                    onChange={(e) => setDraftTrimStart(parseFloat(e.target.value))}
                    onMouseUp={() => handleApplyTrim(draftTrimStart, Math.max(draftTrimStart + 0.5, draftTrimEnd))}
                    onTouchEnd={() => handleApplyTrim(draftTrimStart, Math.max(draftTrimStart + 0.5, draftTrimEnd))}
                    onKeyUp={() => handleApplyTrim(draftTrimStart, Math.max(draftTrimStart + 0.5, draftTrimEnd))}
                    className="w-full h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer accent-amber-500"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleApplyTrim(currentTime, draftTrimEnd)}
                      className="px-2 py-1 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-[10px] font-mono text-amber-300 cursor-pointer"
                    >
                      Set In = Playhead
                    </button>
                    <span className="text-[10px] font-mono text-starlight/40">Max {selectedClip.duration.toFixed(1)}s</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-2">
                  <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider">
                    <span className="text-starlight/60">Trim End (Out-Point)</span>
                    <span className="text-purple-300 font-bold">{draftTrimEnd.toFixed(1)}s</span>
                  </div>
                  <input
                    type="range"
                    min={Math.min(selectedClip.duration, Math.max(0.5, draftTrimStart + 0.5))}
                    max={Math.max(0.5, selectedClip.duration)}
                    step="0.1"
                    value={Math.max(draftTrimStart + 0.5, Math.min(draftTrimEnd, selectedClip.duration))}
                    onChange={(e) => setDraftTrimEnd(parseFloat(e.target.value))}
                    onMouseUp={() => handleApplyTrim(draftTrimStart, draftTrimEnd)}
                    onTouchEnd={() => handleApplyTrim(draftTrimStart, draftTrimEnd)}
                    onKeyUp={() => handleApplyTrim(draftTrimStart, draftTrimEnd)}
                    className="w-full h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer accent-purple-500"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleApplyTrim(draftTrimStart, currentTime)}
                      className="px-2 py-1 rounded-md bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/30 text-[10px] font-mono text-purple-300 cursor-pointer"
                    >
                      Set Out = Playhead
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyTrim(0, selectedClip.duration)}
                      className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-mono text-starlight/70 flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                      Reset
                    </button>
                  </div>
                </div>
              </div>

              {/* Editable Title, Chapter Assignment & Notes */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-6 space-y-1">
                  <label className="text-[10px] font-mono uppercase tracking-wider text-starlight/45">Clip Title</label>
                  <input
                    type="text"
                    value={draftTitle}
                    maxLength={200}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    onBlur={handleSaveClipDetails}
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:border-amber-400/50 outline-none"
                  />
                </div>

                <div className="md:col-span-4 space-y-1">
                  <label className="text-[10px] font-mono uppercase tracking-wider text-starlight/45">Assigned Chapter</label>
                  <select
                    value={selectedClip.chapterId || ''}
                    onChange={(e) => {
                      const nextChId = e.target.value;
                      const maxOrd = nextChId
                        ? clips.filter((c) => c.chapterId === nextChId).reduce((m, c) => Math.max(m, c.order), -1) + 1
                        : 0;
                      onUpdateClip(selectedClip.id, { chapterId: nextChId, order: maxOrd });
                      if (nextChId) setActiveChapterId(nextChId);
                    }}
                    className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:border-amber-400/50 outline-none cursor-pointer"
                  >
                    <option value="" className="bg-[#0b0b18]">Unassigned (Library Pool)</option>
                    {sortedChapters.map((ch, idx) => (
                      <option key={ch.id} value={ch.id} className="bg-[#0b0b18]">
                        Ch {idx + 1}: {ch.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2 flex items-end">
                  <button
                    type="button"
                    onClick={handleSaveClipDetails}
                    className="w-full px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/35 text-amber-300 text-xs font-bold cursor-pointer flex items-center justify-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Save
                  </button>
                </div>

                <div className="md:col-span-12 space-y-1">
                  <label className="text-[10px] font-mono uppercase tracking-wider text-starlight/45">Scene Notes / Continuity</label>
                  <textarea
                    value={draftNotes}
                    maxLength={2048}
                    rows={2}
                    onChange={(e) => setDraftNotes(e.target.value)}
                    onBlur={handleSaveClipDetails}
                    placeholder="Add camera direction, narration cue, or transition note..."
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-starlight placeholder-starlight/25 focus:border-amber-400/50 outline-none resize-none"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Persistent Clip Library Pool */}
        <div className="xl:col-span-4 glass-panel bg-[#060612]/90 border border-white/10 rounded-2xl flex flex-col max-h-[760px] overflow-hidden">
          <div className="p-4 border-b border-white/5 space-y-3 shrink-0">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-display font-bold flex items-center gap-2">
                <Layers className="w-4 h-4 text-amber-400" />
                <span>Clip Library</span>
                <span className="text-[10px] font-mono text-starlight/45">({filteredLibraryClips.length})</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-[10px] font-mono font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Add
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-starlight/35 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={librarySearch}
                onChange={(e) => setLibrarySearch(e.target.value)}
                placeholder="Search clips or prompts..."
                className="w-full bg-black/45 border border-white/10 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder-starlight/30 focus:border-amber-400/40 outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'media-lab', 'assembly-council', 'b-roll', 'external'] as const).map((src) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setSourceFilter(src)}
                  className={`px-2 py-0.5 rounded-md text-[9px] font-mono uppercase border cursor-pointer transition-colors ${
                    sourceFilter === src
                      ? 'bg-amber-500/20 border-amber-500/40 text-amber-300 font-bold'
                      : 'bg-white/[0.02] border-white/10 text-starlight/45 hover:text-starlight'
                  }`}
                >
                  {src === 'all' ? 'All' : SOURCE_META[src].label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setLibraryScope((s) => (s === 'all' ? 'unassigned' : 'all'))}
                className={`ml-auto px-2 py-0.5 rounded-md text-[9px] font-mono uppercase border cursor-pointer transition-colors ${
                  libraryScope === 'unassigned'
                    ? 'bg-purple-500/20 border-purple-500/40 text-purple-300 font-bold'
                    : 'bg-white/[0.02] border-white/10 text-starlight/45 hover:text-starlight'
                }`}
              >
                {libraryScope === 'unassigned' ? 'Pool Only' : 'Show All'}
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {filteredLibraryClips.length === 0 ? (
              <div className="text-center py-12 px-4 space-y-2">
                <Sparkles className="w-8 h-8 text-starlight/20 mx-auto" />
                <p className="text-xs font-bold text-starlight/60">No matching clips yet</p>
                <p className="text-[11px] text-starlight/40 leading-relaxed">
                  Generate videos in Media Lab or Assembly Council—they automatically save here—or click &ldquo;Add&rdquo; above to import.
                </p>
              </div>
            ) : (
              filteredLibraryClips.map((clip) => {
                const isSelected = selectedClip?.id === clip.id;
                const chapterIdx = clip.chapterId
                  ? sortedChapters.findIndex((c) => c.id === clip.chapterId)
                  : -1;
                const trimmedDur = getTrimmedDuration(clip);
                const isTrimmed = clip.trimStart > 0.05 || clip.trimEnd < clip.duration - 0.05;

                return (
                  <div
                    key={clip.id}
                    onClick={() => {
                      setPreviewMode('single');
                      setSelectedClipId(clip.id);
                    }}
                    className={`p-3 rounded-xl border transition-all cursor-pointer space-y-2 ${
                      isSelected
                        ? 'bg-amber-500/10 border-amber-500/40 shadow-[0_0_16px_rgba(251,191,36,0.12)]'
                        : 'bg-black/35 border-white/5 hover:border-white/15 hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-white truncate">{clip.title}</p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className={`px-1.5 py-0.5 rounded text-[8px] font-mono uppercase border ${SOURCE_META[clip.source].className}`}>
                            {SOURCE_META[clip.source].label}
                          </span>
                          <span className="text-[9px] font-mono text-starlight/55">
                            {formatShortSeconds(trimmedDur)}
                            {isTrimmed && <span className="text-amber-400"> (trimmed)</span>}
                          </span>
                          {chapterIdx >= 0 && (
                            <span className="text-[9px] font-mono text-purple-300">
                              · Ch {chapterIdx + 1}
                            </span>
                          )}
                        </div>
                      </div>
                      {confirmDeleteClipId === clip.id ? (
                        <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteClip(clip.id);
                              setConfirmDeleteClipId(null);
                              if (selectedClipId === clip.id) setSelectedClipId(null);
                            }}
                            className="px-1.5 py-1 rounded bg-rose-500 text-white text-[9px] font-bold cursor-pointer"
                          >
                            Del
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteClipId(null)}
                            className="p-1 rounded bg-white/10 text-starlight cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteClipId(clip.id);
                          }}
                          className="p-1 rounded-lg text-starlight/35 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer shrink-0"
                          title="Delete clip from library"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {clip.prompt && (
                      <p className="text-[10px] text-starlight/40 line-clamp-2 leading-relaxed">
                        {clip.prompt}
                      </p>
                    )}

                    <div className="flex items-center gap-1.5 pt-1" onClick={(e) => e.stopPropagation()}>
                      {clip.chapterId !== activeChapterId ? (
                        <button
                          type="button"
                          onClick={() => handleAssignClipToActiveChapter(clip)}
                          className="flex-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-[10px] font-mono font-bold cursor-pointer transition-colors"
                        >
                          + Add to Active Chapter
                        </button>
                      ) : (
                        <span className="flex-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-[10px] font-mono text-center">
                          In Active Chapter
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* BOTTOM SECTION: Chapter Organizer & Visual Timeline Track */}
      <div className="glass-panel bg-[#050510]/90 border border-white/10 rounded-2xl overflow-hidden">
        {/* Chapter Tabs Bar */}
        <div className="p-4 border-b border-white/5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-display font-bold flex items-center gap-2">
              <ListVideo className="w-4 h-4 text-purple-400" />
              <span>Chapter Organizer & Timeline Track</span>
            </h3>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={startChapterPreview}
                disabled={activeChapterClips.length === 0}
                className="px-3 py-1.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/35 text-purple-200 text-[10px] font-mono font-bold uppercase flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Play className="w-3 h-3 fill-current" />
                Preview Chapter
              </button>
              <button
                type="button"
                onClick={() => setShowNewChapterForm((v) => !v)}
                className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-starlight text-[10px] font-mono font-bold uppercase flex items-center gap-1.5 cursor-pointer"
              >
                <FolderPlus className="w-3 h-3 text-amber-400" />
                Add Chapter
              </button>
            </div>
          </div>

          {/* Inline New Chapter Form */}
          <AnimatePresence>
            {showNewChapterForm && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="p-3.5 rounded-xl bg-black/50 border border-purple-500/25 flex flex-col md:flex-row gap-2.5 items-stretch md:items-center">
                  <input
                    type="text"
                    value={newChapterTitle}
                    maxLength={200}
                    onChange={(e) => setNewChapterTitle(e.target.value)}
                    placeholder={`Chapter ${sortedChapters.length + 1}: Title...`}
                    className="flex-1 bg-black/50 border border-white/10 rounded-lg px-3 py-2 text-xs text-white focus:border-purple-400 outline-none"
                  />
                  <input
                    type="text"
                    value={newChapterDesc}
                    maxLength={1024}
                    onChange={(e) => setNewChapterDesc(e.target.value)}
                    placeholder="Short synopsis or mood (optional)"
                    className="flex-1 bg-black/50 border border-white/10 rounded-lg px-3 py-2 text-xs text-starlight focus:border-purple-400 outline-none"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCreateChapter}
                      className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold cursor-pointer"
                    >
                      Create
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowNewChapterForm(false)}
                      className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-starlight/60 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Horizontal Chapter Pills */}
          <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1">
            {sortedChapters.length === 0 ? (
              <div className="text-xs text-starlight/40 py-2">
                No chapters yet. Create a chapter to organize clips into sequential scenes.
              </div>
            ) : (
              sortedChapters.map((ch, idx) => {
                const isActive = ch.id === activeChapterId;
                const meta = chapterDurations[ch.id] || { seconds: 0, count: 0 };

                if (editingChapterId === ch.id) {
                  return (
                    <div
                      key={ch.id}
                      className="shrink-0 w-72 p-2.5 rounded-xl bg-black/70 border border-purple-400/50 space-y-2"
                    >
                      <input
                        type="text"
                        value={editChapterTitle}
                        maxLength={200}
                        onChange={(e) => setEditChapterTitle(e.target.value)}
                        className="w-full bg-black/60 border border-white/15 rounded-lg px-2.5 py-1 text-xs text-white outline-none"
                      />
                      <input
                        type="text"
                        value={editChapterDesc}
                        maxLength={1024}
                        onChange={(e) => setEditChapterDesc(e.target.value)}
                        placeholder="Description"
                        className="w-full bg-black/60 border border-white/10 rounded-lg px-2.5 py-1 text-[10px] text-starlight outline-none"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={handleSaveChapterEdit}
                          className="px-2.5 py-1 rounded bg-purple-600 text-white text-[10px] font-bold cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingChapterId(null)}
                          className="px-2 py-1 rounded bg-white/10 text-starlight text-[10px] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={ch.id}
                    onClick={() => setActiveChapterId(ch.id)}
                    className={`shrink-0 min-w-[200px] p-3 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                      isActive
                        ? 'bg-purple-500/15 border-purple-500/45 shadow-[0_0_20px_rgba(168,85,247,0.14)]'
                        : 'bg-black/35 border-white/5 hover:border-white/15'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[9px] font-mono uppercase tracking-widest text-purple-300">
                          Chapter {idx + 1}
                        </span>
                        <p className="text-xs font-bold text-white truncate max-w-[155px]">{ch.title}</p>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => handleMoveChapter(ch.id, -1)}
                          disabled={idx === 0}
                          className="p-1 rounded text-starlight/40 hover:text-white disabled:opacity-20 cursor-pointer"
                          title="Move chapter earlier"
                        >
                          <ArrowLeft className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveChapter(ch.id, 1)}
                          disabled={idx === sortedChapters.length - 1}
                          className="p-1 rounded text-starlight/40 hover:text-white disabled:opacity-20 cursor-pointer"
                          title="Move chapter later"
                        >
                          <ArrowRight className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingChapterId(ch.id);
                            setEditChapterTitle(ch.title);
                            setEditChapterDesc(ch.description || '');
                          }}
                          className="p-1 rounded text-starlight/40 hover:text-amber-300 cursor-pointer"
                          title="Rename chapter"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        {confirmDeleteChapterId === ch.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteChapter(ch.id);
                              setConfirmDeleteChapterId(null);
                            }}
                            className="px-1.5 py-0.5 rounded bg-rose-500 text-white text-[9px] font-bold cursor-pointer"
                            title="Confirm delete chapter (clips stay in Library)"
                          >
                            Yes
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteChapterId(ch.id)}
                            className="p-1 rounded text-starlight/40 hover:text-rose-400 cursor-pointer"
                            title="Delete chapter (keeps clips in Library)"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono text-starlight/50">
                      <span>{meta.count} {meta.count === 1 ? 'clip' : 'clips'}</span>
                      <span className="text-amber-300">{formatTimecode(meta.seconds)}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Visual Drag-and-Drop Timeline Strip */}
        <div className="p-4 bg-black/40">
          {activeChapterClips.length === 0 ? (
            <div className="border border-dashed border-white/10 rounded-xl py-10 px-6 text-center space-y-2">
              <Film className="w-7 h-7 text-starlight/20 mx-auto" />
              <p className="text-xs font-bold text-starlight/65">
                This chapter timeline is empty
              </p>
              <p className="text-[11px] text-starlight/40">
                Click &ldquo;+ Add to Active Chapter&rdquo; on any clip in the Library above, or import new clips to begin sequencing.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-[10px] font-mono text-starlight/45">
                <span>Drag clips horizontally or use arrows to reorder playback sequence</span>
                <span>
                  Chapter Total:{' '}
                  <strong className="text-amber-300">
                    {formatTimecode(chapterDurations[activeChapterId]?.seconds || 0)}
                  </strong>
                </span>
              </div>

              <div className="flex items-stretch gap-3 overflow-x-auto pb-2 pt-1">
                {activeChapterClips.map((clip, idx) => {
                  const trimmedDur = getTrimmedDuration(clip);
                  const isSelected = selectedClip?.id === clip.id;
                  const isDragOver = dragOverClipId === clip.id;
                  const cumulativeBefore = activeChapterClips
                    .slice(0, idx)
                    .reduce((s, c) => s + getTrimmedDuration(c), 0);

                  return (
                    <div
                      key={clip.id}
                      draggable
                      onDragStart={() => setDraggedClipId(clip.id)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (dragOverClipId !== clip.id) setDragOverClipId(clip.id);
                      }}
                      onDragLeave={() => setDragOverClipId(null)}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleTimelineDrop(clip.id);
                      }}
                      onDragEnd={() => {
                        setDraggedClipId(null);
                        setDragOverClipId(null);
                      }}
                      onClick={() => {
                        setSelectedClipId(clip.id);
                      }}
                      className={`shrink-0 ${getClipCardWidthClass(trimmedDur)} rounded-xl border transition-all cursor-pointer p-3 flex flex-col justify-between gap-2.5 select-none ${
                        isDragOver
                          ? 'bg-purple-500/25 border-purple-400 scale-[1.02]'
                          : isSelected
                          ? 'bg-amber-500/15 border-amber-400 shadow-[0_0_20px_rgba(251,191,36,0.18)]'
                          : 'bg-[#0b0b18] border-white/10 hover:border-white/25'
                      }`}
                    >
                      {/* Top Strip Row */}
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1 min-w-0">
                          <GripVertical className="w-3.5 h-3.5 text-starlight/35 shrink-0" />
                          <span className="text-[9px] font-mono font-bold text-amber-300">
                            #{idx + 1}
                          </span>
                          <span className="text-[9px] font-mono text-starlight/40">
                            {formatTimecode(cumulativeBefore)}
                          </span>
                        </div>
                        <span className={`px-1.5 py-0.5 rounded text-[8px] font-mono uppercase border ${SOURCE_META[clip.source].className}`}>
                          {SOURCE_META[clip.source].label}
                        </span>
                      </div>

                      {/* Title & Trim Range */}
                      <div>
                        <p className="text-xs font-bold text-white truncate">{clip.title}</p>
                        <p className="text-[10px] font-mono text-starlight/50 mt-0.5">
                          {formatShortSeconds(trimmedDur)}
                          {(clip.trimStart > 0.05 || clip.trimEnd < clip.duration - 0.05) && (
                            <span className="text-amber-300/90">
                              {' '}({clip.trimStart.toFixed(1)}–{clip.trimEnd.toFixed(1)}s)
                            </span>
                          )}
                        </p>
                      </div>

                      {/* Reorder & Remove Controls */}
                      <div
                        className="flex items-center justify-between pt-2 border-t border-white/5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleMoveClipInChapter(clip.id, -1)}
                            disabled={idx === 0}
                            className="p-1 rounded bg-white/5 hover:bg-white/10 text-starlight/65 disabled:opacity-25 cursor-pointer"
                            title="Move left"
                          >
                            <ArrowLeft className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveClipInChapter(clip.id, 1)}
                            disabled={idx === activeChapterClips.length - 1}
                            className="p-1 rounded bg-white/5 hover:bg-white/10 text-starlight/65 disabled:opacity-25 cursor-pointer"
                            title="Move right"
                          >
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => onUpdateClip(clip.id, { chapterId: '' })}
                          className="p-1 rounded bg-white/5 hover:bg-rose-500/20 text-starlight/50 hover:text-rose-300 cursor-pointer"
                          title="Remove from chapter (keeps clip in Library)"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Add / Import Clips Modal */}
      <AnimatePresence>
        {showAddModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setShowAddModal(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl bg-[#090917] border border-white/15 rounded-2xl overflow-hidden shadow-2xl"
            >
              <div className="p-5 border-b border-white/10 flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-display font-bold text-white">Add Clips to Movie Studio</h3>
                  <p className="text-[11px] text-starlight/45 font-mono">
                    Import generated AI scenes, existing app reels, or custom MP4/WebM URLs
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-starlight/70 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-5 pt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {[
                    { id: 'session' as const, label: 'Session AI Clips' },
                    { id: 'app' as const, label: 'Council & B-Roll' },
                    { id: 'url' as const, label: 'Custom Video URL' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setAddModalTab(tab.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-mono border cursor-pointer transition-all ${
                        addModalTab === tab.id
                          ? 'bg-amber-500/20 border-amber-500/40 text-amber-300 font-bold'
                          : 'bg-white/5 border-white/10 text-starlight/55 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <label className="flex items-center gap-2 text-[11px] font-mono text-starlight/70 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={assignOnAdd}
                    onChange={(e) => setAssignOnAdd(e.target.checked)}
                    className="accent-amber-500"
                  />
                  Auto-add to active chapter
                </label>
              </div>

              <div className="p-5 max-h-[60vh] overflow-y-auto">
                {addModalTab === 'session' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-mono text-starlight/50">
                        Completed Gemini Omni clips currently available on the server
                      </span>
                      <button
                        type="button"
                        onClick={fetchSessionGeneratedClips}
                        className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-mono text-starlight flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className={`w-3 h-3 ${loadingSessionClips ? 'animate-spin' : ''}`} />
                        Refresh
                      </button>
                    </div>

                    {loadingSessionClips ? (
                      <div className="py-10 text-center text-xs text-starlight/50">Scanning server video cache…</div>
                    ) : sessionClips.length === 0 ? (
                      <div className="py-10 text-center border border-dashed border-white/10 rounded-xl space-y-2">
                        <Sparkles className="w-7 h-7 text-starlight/25 mx-auto" />
                        <p className="text-xs text-starlight/65 font-bold">No completed AI clips in current server memory</p>
                        <p className="text-[11px] text-starlight/40 max-w-sm mx-auto">
                          Generate a clip in Media Lab or Assembly Council—it will be added here automatically—or use the Custom Video URL tab.
                        </p>
                      </div>
                    ) : (
                      sessionClips.map((sc) => {
                        const exists = clips.some((c) => c.url === sc.url);
                        return (
                          <div
                            key={sc.id}
                            className="p-3 rounded-xl bg-black/45 border border-white/10 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-white truncate">{sc.label}</p>
                              <p className="text-[10px] text-starlight/45 truncate mt-0.5">{sc.prompt}</p>
                              <p className="text-[9px] font-mono text-starlight/35 mt-1">
                                {(sc.sizeBytes / (1024 * 1024)).toFixed(2)} MB · {new Date(sc.createdAt).toLocaleTimeString()}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={exists}
                              onClick={() =>
                                handleQuickImportClip({
                                  title: sc.label,
                                  url: sc.url,
                                  source: 'media-lab',
                                  prompt: sc.prompt,
                                  duration: 8,
                                })
                              }
                              className={`px-3 py-1.5 rounded-lg text-[10px] font-mono font-bold shrink-0 cursor-pointer ${
                                exists
                                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 cursor-default'
                                  : 'bg-amber-500 hover:bg-amber-400 text-black'
                              }`}
                            >
                              {exists ? 'Saved' : 'Import'}
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {addModalTab === 'app' && (
                  <div className="space-y-2.5">
                    {appAssetClips.length === 0 ? (
                      <div className="py-10 text-center text-xs text-starlight/50">
                        No character videos or B-roll assets available yet.
                      </div>
                    ) : (
                      appAssetClips.map((asset) => {
                        const exists = clips.some((c) => c.url === asset.url);
                        return (
                          <div
                            key={asset.key}
                            className="p-3 rounded-xl bg-black/45 border border-white/10 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className={`px-1.5 py-0.5 rounded text-[8px] font-mono uppercase border ${SOURCE_META[asset.source].className}`}>
                                  {SOURCE_META[asset.source].label}
                                </span>
                                <p className="text-xs font-bold text-white truncate">{asset.title}</p>
                              </div>
                              <p className="text-[10px] text-starlight/40 truncate mt-1">{asset.url}</p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <a
                                href={asset.url}
                                target="_blank"
                                rel="noreferrer"
                                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-starlight/60"
                                title="Open clip link"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                              <button
                                type="button"
                                disabled={exists}
                                onClick={() =>
                                  handleQuickImportClip({
                                    title: asset.title,
                                    url: asset.url,
                                    source: asset.source,
                                    notes: asset.notes,
                                    duration: 8,
                                  })
                                }
                                className={`px-3 py-1.5 rounded-lg text-[10px] font-mono font-bold cursor-pointer ${
                                  exists
                                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 cursor-default'
                                    : 'bg-amber-500 hover:bg-amber-400 text-black'
                                }`}
                              >
                                {exists ? 'Saved' : 'Add'}
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {addModalTab === 'url' && (
                  <form onSubmit={handleAddCustomClipSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[10px] font-mono uppercase tracking-wider text-starlight/50">Clip Title</label>
                        <input
                          type="text"
                          required
                          maxLength={200}
                          value={newClipTitle}
                          onChange={(e) => setNewClipTitle(e.target.value)}
                          placeholder="e.g., Act 1 — Galaxy Walk"
                          className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:border-amber-400 outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-mono uppercase tracking-wider text-starlight/50">Source Label</label>
                        <select
                          value={newClipSource}
                          onChange={(e) => setNewClipSource(e.target.value as StudioClipSource)}
                          className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:border-amber-400 outline-none cursor-pointer"
                        >
                          <option value="external" className="bg-[#0b0b18]">Custom / External</option>
                          <option value="media-lab" className="bg-[#0b0b18]">Media Lab</option>
                          <option value="assembly-council" className="bg-[#0b0b18]">Assembly Council</option>
                          <option value="b-roll" className="bg-[#0b0b18]">B-Roll</option>
                        </select>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-mono uppercase tracking-wider text-starlight/50">Video URL (MP4 / WebM)</label>
                      <input
                        type="text"
                        required
                        maxLength={2048}
                        value={newClipUrl}
                        onChange={(e) => setNewClipUrl(e.target.value)}
                        placeholder="https://... or /api/generated-video/omni-..."
                        className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:border-amber-400 outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="space-y-1">
                        <label className="text-[10px] font-mono uppercase tracking-wider text-starlight/50">Duration (sec)</label>
                        <input
                          type="number"
                          min="1"
                          max="86400"
                          step="0.5"
                          value={newClipDuration}
                          onChange={(e) => setNewClipDuration(e.target.value)}
                          className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:border-amber-400 outline-none"
                        />
                      </div>
                      <div className="sm:col-span-2 space-y-1">
                        <label className="text-[10px] font-mono uppercase tracking-wider text-starlight/50">Notes (Optional)</label>
                        <input
                          type="text"
                          maxLength={2048}
                          value={newClipNotes}
                          onChange={(e) => setNewClipNotes(e.target.value)}
                          placeholder="Story beat or transition cue"
                          className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:border-amber-400 outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setShowAddModal(false)}
                        className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-starlight cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold uppercase tracking-wider cursor-pointer"
                      >
                        Save Clip
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
