"use client";

import {
  createContext,
  useContext,
  useState,
  useRef,
  useEffect,
  useCallback,
} from "react";
import {
  getOfflineChapterBlobUrl,
  saveChapterOffline,
  isChapterCachedOffline,
  getOfflineCachedCount,
} from "@/lib/offline-audio";
import { createClient } from "@/lib/supabase/client";

const AudioContext = createContext(null);

export function AudioProvider({ children }) {
  const audioRef = useRef(null);

  const [activeBook, setActiveBook] = useState(null);
  const [activeChapterIndex, setActiveChapterIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState("1.0x");
  const [isMuted, setIsMuted] = useState(false);
  const [streamError, setStreamError] = useState(null);
  const [tierCapabilities, setTierCapabilities] = useState({
    plan: "guest",
    maxSpeed: 1.0,
    allowSleepTimer: false,
    allowFullSeeking: false,
  });

  // Sleep timer state: null | "end_of_chapter" | number (seconds remaining)
  const [sleepMode, setSleepMode] = useState(null);
  const [sleepSecondsLeft, setSleepSecondsLeft] = useState(0);

  const lastProgressSyncRef = useRef(0);

  const chapters =
    activeBook?.chapters && activeBook.chapters.length > 0
      ? activeBook.chapters
      : [];
  const currentChapter = chapters[activeChapterIndex] || null;

  // Hydrate tierCapabilities from active Supabase subscription on mount & auth changes
  useEffect(() => {
    const supabase = createClient();
    const hydratePlan = async (uid) => {
      if (!uid) {
        setTierCapabilities({
          plan: "guest",
          maxSpeed: 1.0,
          allowSleepTimer: false,
          allowFullSeeking: false,
        });
        return;
      }
      const { data: sub } = await supabase
        .from("user_subscriptions")
        .select("plan_id")
        .eq("user_id", uid)
        .eq("status", "active")
        .maybeSingle();
      const plan = sub?.plan_id || "free";
      setTierCapabilities({
        plan,
        maxSpeed: plan === "premium" ? 2.0 : plan === "plus" ? 1.5 : 1.0,
        allowSleepTimer: plan === "plus" || plan === "premium",
        allowFullSeeking: plan === "plus" || plan === "premium",
      });
    };

    supabase.auth
      .getUser()
      .then(({ data: { user } }) => hydratePlan(user?.id))
      .catch(() => {});
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_e, session) => {
      hydratePlan(session?.user?.id);
    });
    return () => subscription.unsubscribe();
  }, []);

  // Save playback progress locally (all tiers) + cloud sync (/api/audio/progress for Plus & Premium)
  const syncProgress = useCallback(
    async (posSeconds, completed = false) => {
      if (!activeBook?.id || !currentChapter?.id) return;
      const safePos = Math.floor(posSeconds);
      try {
        localStorage.setItem(
          `golpobook_progress_${activeBook.id}`,
          JSON.stringify({
            chapterId: currentChapter.id,
            positionSeconds: safePos,
            completed: Boolean(completed),
            updatedAt: Date.now(),
          }),
        );
      } catch {
        // Ignore storage quota errors
      }
      if (
        tierCapabilities.plan !== "plus" &&
        tierCapabilities.plan !== "premium"
      ) {
        return;
      }
      try {
        await fetch("/api/audio/progress", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audiobookId: activeBook.id,
            chapterId: currentChapter.id,
            positionSeconds: safePos,
            completed,
          }),
        });
      } catch {
        // Silent fail for network
      }
    },
    [activeBook, currentChapter, tierCapabilities.plan],
  );

  // Load and play a chapter
  const loadAndPlayChapter = useCallback(
    async (book, chapterIdx, autoPlay = true, resumeAtSeconds = 0) => {
      const chList = book?.chapters || [];
      const chapter = chList[chapterIdx];
      if (!chapter) return;

      setIsLoading(true);
      setStreamError(null);

      try {
        // 1. Check IndexedDB offline cache first (REQ-30)
        const offlineUrl = await getOfflineChapterBlobUrl(chapter.id);
        if (offlineUrl && audioRef.current) {
          audioRef.current.src = offlineUrl;
          audioRef.current.playbackRate = parseFloat(playbackSpeed) || 1.0;
          audioRef.current.load();
          if (resumeAtSeconds > 0) {
            audioRef.current.currentTime = resumeAtSeconds;
            setCurrentTime(resumeAtSeconds);
          }
          if (autoPlay) {
            try {
              await audioRef.current.play();
              setIsPlaying(true);
            } catch {
              setIsPlaying(false);
            }
          }
          setIsLoading(false);
          return;
        }

        const response = await fetch("/api/audio/stream-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chapterId: chapter.id }),
        });

        const data = await response.json();

        if (!response.ok) {
          if (audioRef.current) {
            audioRef.current.pause();
            audioRef.current.removeAttribute("src");
            audioRef.current.load();
          }
          setCurrentTime(0);
          setDuration(0);
          setIsLoading(false);
          setIsPlaying(false);
          setStreamError({
            type: data.error || "GENERIC_ERROR",
            message: data.message || "Unable to play this chapter.",
            requiredTier: data.requiredTier,
          });
          return;
        }

        if (data.tierCapabilities) {
          setTierCapabilities(data.tierCapabilities);
        }

        if (audioRef.current && data.streamUrl) {
          const maxSpd = data.tierCapabilities?.maxSpeed || 1.0;
          const requestedSpd = parseFloat(playbackSpeed) || 1.0;
          const safeSpd = Math.min(requestedSpd, maxSpd);
          if (safeSpd !== requestedSpd) {
            setPlaybackSpeed(`${safeSpd.toFixed(1)}x`);
          }

          audioRef.current.src = data.streamUrl;
          audioRef.current.playbackRate = safeSpd;
          audioRef.current.load();

          if (resumeAtSeconds > 0) {
            audioRef.current.currentTime = resumeAtSeconds;
            setCurrentTime(resumeAtSeconds);
          }

          // Update browser lockscreen media controls
          if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
            navigator.mediaSession.metadata = new MediaMetadata({
              title: `${chapter.chapter_number}. ${chapter.title}`,
              artist: book.author || "GolpoBook",
              album: book.title,
              artwork: book.coverUrl
                ? [{ src: book.coverUrl, sizes: "512x512", type: "image/webp" }]
                : [],
            });
          }

          if (autoPlay) {
            try {
              await audioRef.current.play();
              setIsPlaying(true);
            } catch {
              setIsPlaying(false);
            }
          }
        }
      } catch {
        setStreamError({
          type: "NETWORK_ERROR",
          message: "Failed to connect to audio service.",
        });
      } finally {
        setIsLoading(false);
      }
    },
    [playbackSpeed],
  );

  // Select a book into the global player (without interrupting if it's already playing)
  const selectBook = useCallback(
    async (book, autoPlay = false) => {
      if (!book) return;
      if (activeBook?.id === book.id) {
        if (autoPlay && !isPlaying) {
          await loadAndPlayChapter(book, activeChapterIndex, true);
        }
        return;
      }

      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute("src");
        audioRef.current.load();
      }

      setActiveBook(book);
      setActiveChapterIndex(0);
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      setStreamError(null);

      // Check cloud progress (Plus/Premium) or local device fallback (Free/Guest)
      let resumeIdx = 0;
      let resumeSec = 0;
      try {
        const res = await fetch(`/api/audio/progress?audiobookId=${book.id}`);
        let progress = null;
        if (res.ok) {
          const json = await res.json();
          progress = json.progress;
        }
        if (!progress) {
          const raw = localStorage.getItem(`golpobook_progress_${book.id}`);
          if (raw) {
            const local = JSON.parse(raw);
            progress = {
              chapter_id: local.chapterId,
              position_seconds: local.positionSeconds,
            };
          }
        }
        if (progress?.chapter_id && book.chapters?.length) {
          const foundIdx = book.chapters.findIndex(
            (c) => c.id === progress.chapter_id,
          );
          if (foundIdx >= 0) {
            resumeIdx = foundIdx;
            resumeSec = progress.position_seconds || 0;
            setActiveChapterIndex(foundIdx);
            setCurrentTime(resumeSec);
          }
        }
      } catch {
        // Ignore for guests/storage errors
      }

      if (autoPlay) {
        await loadAndPlayChapter(book, resumeIdx, true, resumeSec);
      }
    },
    [activeBook?.id, activeChapterIndex, isPlaying, loadAndPlayChapter],
  );

  const togglePlayPause = useCallback(async () => {
    if (!audioRef.current || !activeBook) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
      syncProgress(audioRef.current.currentTime);
      return;
    }
    const hasSrc = Boolean(audioRef.current.getAttribute("src"));
    if (
      !hasSrc ||
      streamError?.type === "UPGRADE_REQUIRED" ||
      streamError?.type === "AUTH_REQUIRED"
    ) {
      await loadAndPlayChapter(
        activeBook,
        activeChapterIndex,
        true,
        hasSrc ? currentTime : 0,
      );
    } else {
      try {
        await audioRef.current.play();
        setIsPlaying(true);
      } catch {
        await loadAndPlayChapter(
          activeBook,
          activeChapterIndex,
          true,
          currentTime,
        );
      }
    }
  }, [
    activeBook,
    activeChapterIndex,
    currentTime,
    isPlaying,
    loadAndPlayChapter,
    streamError?.type,
    syncProgress,
  ]);

  const selectChapter = useCallback(
    async (index) => {
      if (!activeBook) return;
      setActiveChapterIndex(index);
      setCurrentTime(0);
      setDuration(0);
      await loadAndPlayChapter(activeBook, index, true, 0);
    },
    [activeBook, loadAndPlayChapter],
  );

  const skipBy = useCallback(
    (deltaSeconds) => {
      if (!audioRef.current) return;
      const dur = audioRef.current.duration || duration || 0;
      let effectiveDelta = deltaSeconds;
      if (!tierCapabilities.allowFullSeeking && deltaSeconds > 15) {
        effectiveDelta = 15;
        setStreamError({
          type: "UPGRADE_REQUIRED",
          requiredTier: "plus",
          message:
            "Free tier limits forward seeking to +15s. Upgrade to Plus for unrestricted scrubbing.",
        });
      }
      const maxTarget = tierCapabilities.previewLimitSeconds
        ? Math.min(dur || Infinity, tierCapabilities.previewLimitSeconds)
        : dur || Infinity;
      const next = Math.max(
        0,
        Math.min(maxTarget, audioRef.current.currentTime + effectiveDelta),
      );
      audioRef.current.currentTime = next;
      setCurrentTime(next);
    },
    [
      duration,
      tierCapabilities.allowFullSeeking,
      tierCapabilities.previewLimitSeconds,
    ],
  );

  const seekToRatio = useCallback(
    (ratio) => {
      if (!audioRef.current || !duration) return;
      let target = Math.max(0, Math.min(1, ratio)) * duration;

      // REQ-13: Free/Guest tier allows rewind, but caps forward seeking to +15s
      if (
        !tierCapabilities.allowFullSeeking &&
        target > audioRef.current.currentTime + 15
      ) {
        target = Math.min(duration, audioRef.current.currentTime + 15);
        setStreamError({
          type: "UPGRADE_REQUIRED",
          requiredTier: "plus",
          message:
            "Free tier limits forward seeking to +15s. Upgrade to Plus for unrestricted scrubbing.",
        });
      }

      if (
        tierCapabilities.previewLimitSeconds &&
        target > tierCapabilities.previewLimitSeconds
      ) {
        target = tierCapabilities.previewLimitSeconds;
      }

      audioRef.current.currentTime = target;
      setCurrentTime(target);
    },
    [
      duration,
      tierCapabilities.allowFullSeeking,
      tierCapabilities.previewLimitSeconds,
    ],
  );

  const cycleSpeed = useCallback(() => {
    const speeds = ["1.0x", "1.25x", "1.5x", "2.0x"];
    const maxAllowed = tierCapabilities.maxSpeed || 1.0;
    const currentIndex = speeds.indexOf(playbackSpeed);
    const nextSpeed = speeds[(currentIndex + 1) % speeds.length];
    const nextNumeric = parseFloat(nextSpeed);

    if (nextNumeric > maxAllowed) {
      setPlaybackSpeed("1.0x");
      if (audioRef.current) audioRef.current.playbackRate = 1.0;
      setStreamError({
        type: "UPGRADE_REQUIRED",
        requiredTier: nextNumeric > 1.5 ? "premium" : "plus",
        message: `Speed ${nextSpeed} requires ${nextNumeric > 1.5 ? "PREMIUM" : "PLUS"}. Free tier is capped at 1.0x.`,
      });
      return;
    }

    setPlaybackSpeed(nextSpeed);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextNumeric;
    }
  }, [playbackSpeed, tierCapabilities.maxSpeed]);

  const toggleMute = useCallback(() => {
    if (!audioRef.current) return;
    const next = !isMuted;
    audioRef.current.muted = next;
    setIsMuted(next);
  }, [isMuted]);

  const closePlayer = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute("src");
      audioRef.current.load();
    }
    setIsPlaying(false);
    setIsLoading(false);
    setCurrentTime(0);
    setDuration(0);
    setStreamError(null);
    setSleepMode(null);
    setSleepSecondsLeft(0);
    setActiveBook(null);
  }, []);

  const setSleepTimer = useCallback(
    (mode) => {
      if (!mode || mode === "off") {
        setSleepMode(null);
        setSleepSecondsLeft(0);
        return;
      }
      if (!tierCapabilities.allowSleepTimer) {
        setStreamError({
          type: "UPGRADE_REQUIRED",
          requiredTier: "plus",
          message: "Sleep Timer requires GolpoBook Plus or Premium.",
        });
        return;
      }
      if (mode === "end_of_chapter") {
        setSleepMode("end_of_chapter");
        setSleepSecondsLeft(0);
        return;
      }
      const mins = Number(mode);
      if (mins > 0) {
        setSleepMode("countdown");
        setSleepSecondsLeft(mins * 60);
      }
    },
    [tierCapabilities.allowSleepTimer],
  );

  // Cache authorized chapter in IndexedDB for offline playback (REQ-30)
  const downloadChapterOffline = useCallback(async (book, chapter) => {
    if (!book || !chapter) return { ok: false };
    try {
      const already = await isChapterCachedOffline(chapter.id);
      if (already) return { ok: true, cached: true };

      const res = await fetch("/api/audio/stream-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chapterId: chapter.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStreamError({
          type: data.error || "GENERIC_ERROR",
          message: data.message || "Sign in to download chapters.",
          requiredTier: data.requiredTier,
        });
        return { ok: false };
      }

      const plan = data.tierCapabilities?.plan || "guest";
      if (plan === "guest" || plan === "free") {
        setStreamError({
          type: "UPGRADE_REQUIRED",
          requiredTier: "plus",
          message:
            "Offline caching requires Plus (1 chapter) or Premium (unlimited).",
        });
        return { ok: false };
      }
      if (plan === "plus") {
        const count = await getOfflineCachedCount();
        if (count >= 1) {
          setStreamError({
            type: "UPGRADE_REQUIRED",
            requiredTier: "premium",
            message:
              "Plus allows 1 offline chapter at a time. Upgrade to Premium for unlimited offline chapters.",
          });
          return { ok: false };
        }
      }

      const audioRes = await fetch(data.streamUrl);
      if (!audioRes.ok) {
        setStreamError({
          type: "DOWNLOAD_ERROR",
          message: `Failed to download chapter audio (HTTP ${audioRes.status}).`,
        });
        return { ok: false };
      }
      const blob = await audioRes.blob();
      await saveChapterOffline({
        chapterId: chapter.id,
        audiobookId: book.id,
        title: chapter.title,
        blob,
      });
      return { ok: true, cached: true };
    } catch (err) {
      setStreamError({
        type: "DOWNLOAD_ERROR",
        message:
          err?.message ||
          "Unable to cache chapter offline. Check your connection or storage space.",
      });
      return { ok: false };
    }
  }, []);

  // Sleep Timer 1-second tick
  useEffect(() => {
    if (sleepMode !== "countdown" || !isPlaying) return;
    const id = setInterval(() => {
      setSleepSecondsLeft((prev) => {
        if (prev <= 1) {
          if (audioRef.current) audioRef.current.pause();
          setIsPlaying(false);
          setSleepMode(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [sleepMode, isPlaying]);

  return (
    <AudioContext.Provider
      value={{
        activeBook,
        activeChapterIndex,
        currentChapter,
        isPlaying,
        isLoading,
        currentTime,
        duration,
        playbackSpeed,
        isMuted,
        streamError,
        setStreamError,
        tierCapabilities,
        sleepMode,
        sleepSecondsLeft,
        selectBook,
        togglePlayPause,
        selectChapter,
        skipBy,
        seekToRatio,
        cycleSpeed,
        toggleMute,
        setSleepTimer,
        downloadChapterOffline,
        closePlayer,
      }}
    >
      {/* Persistent Hidden HTML5 Audio Element */}
      <audio
        ref={audioRef}
        onTimeUpdate={() => {
          if (!audioRef.current) return;
          const t = audioRef.current.currentTime;
          if (
            tierCapabilities.previewLimitSeconds &&
            t >= tierCapabilities.previewLimitSeconds
          ) {
            audioRef.current.pause();
            audioRef.current.currentTime = tierCapabilities.previewLimitSeconds;
            setCurrentTime(tierCapabilities.previewLimitSeconds);
            setIsPlaying(false);
            const reqTier = activeBook?.tier || "plus";
            setStreamError({
              type: "UPGRADE_REQUIRED",
              requiredTier: reqTier,
              message: `20-second preview ended. Please subscribe to ${
                reqTier === "premium"
                  ? "GolpoBook Premium"
                  : "GolpoBook Plus or Premium"
              } to continue listening.`,
            });
            return;
          }
          setCurrentTime(t);
          const now = Date.now();
          if (now - lastProgressSyncRef.current > 10000) {
            lastProgressSyncRef.current = now;
            syncProgress(t);
          }
        }}
        onLoadedMetadata={() => {
          if (audioRef.current) {
            setDuration(audioRef.current.duration);
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
          syncProgress(duration || currentTime, true);
          if (sleepMode === "end_of_chapter") {
            setSleepMode(null);
            return;
          }
          if (activeBook && activeChapterIndex < chapters.length - 1) {
            selectChapter(activeChapterIndex + 1);
          }
        }}
        onError={() => {
          setIsLoading(false);
          setIsPlaying(false);
        }}
      />
      {children}
    </AudioContext.Provider>
  );
}

export function useAudio() {
  return useContext(AudioContext);
}
