"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Play,
  Pause,
  Loader2,
  Maximize2,
  ChevronDown,
  RotateCcw,
  RotateCw,
  Clock,
  Download,
  Check,
  Lock,
  ListMusic,
  AlertCircle,
  ExternalLink,
} from "lucide-react";
import { useAudio } from "@/context/audio-context";
import { formatChapterDuration } from "@/lib/audiobook-utils";
import { isChapterCachedOffline } from "@/lib/offline-audio";

export function MobileMiniPlayer() {
  const audio = useAudio();
  const [expanded, setExpanded] = useState(false);
  const [showTimerMenu, setShowTimerMenu] = useState(false);
  const [showChapters, setShowChapters] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isOfflineCached, setIsOfflineCached] = useState(false);

  const currentChapterId = audio?.currentChapter?.id;

  useEffect(() => {
    if (!currentChapterId) return;
    let active = true;
    isChapterCachedOffline(currentChapterId)
      .then((cached) => {
        if (active) setIsOfflineCached(cached);
      })
      .catch(() => {
        if (active) setIsOfflineCached(false);
      });
    return () => {
      active = false;
    };
  }, [currentChapterId]);

  if (!audio || !audio.activeBook) return null;

  const {
    activeBook,
    activeChapterIndex,
    currentChapter,
    isPlaying,
    isLoading,
    currentTime,
    duration,
    playbackSpeed,
    sleepMode,
    sleepSecondsLeft,
    streamError,
    tierCapabilities,
    togglePlayPause,
    selectChapter,
    skipBy,
    seekToRatio,
    cycleSpeed,
    setSleepTimer,
    downloadChapterOffline,
    setStreamError,
  } = audio;

  const chapters = activeBook.chapters || [];
  const pct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const sleepLabel =
    sleepMode === "end_of_chapter"
      ? "Ch End"
      : sleepMode === "countdown" && sleepSecondsLeft > 0
      ? formatChapterDuration(sleepSecondsLeft)
      : "Timer";

  const handleDownload = async () => {
    if (!currentChapter || isDownloading) return;
    setIsDownloading(true);
    const res = await downloadChapterOffline(activeBook, currentChapter);
    if (res?.ok) setIsOfflineCached(true);
    setIsDownloading(false);
  };

  const handleSeekClick = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    seekToRatio(ratio);
  };

  const tierRank = { guest: 0, free: 0, plus: 1, premium: 2 };
  const hasBookAccess =
    (tierRank[tierCapabilities?.plan] ?? 0) >= (tierRank[activeBook.tier] ?? 0);

  return (
    <>
      {/* Collapsed Persistent Bottom Mini-Player (Mobile/Tablet Only) */}
      {!expanded && (
        <div className="lg:hidden fixed bottom-14 md:bottom-2 left-0 right-0 z-40 px-2 pb-1.5 pointer-events-none">
          <div className="pointer-events-auto bg-card border-[1.5px] border-ink rounded-xl shadow-hard-md overflow-hidden">
            <div className="flex items-center gap-2.5 p-2.5">
              <button
                type="button"
                onClick={() => setExpanded(true)}
                className="flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer"
                aria-label="Expand full mobile audio player"
              >
                <div className="size-10 relative rounded-full border-[1.5px] border-ink overflow-hidden shrink-0 bg-muted">
                  <Image
                    src={activeBook.coverUrl}
                    alt={activeBook.title}
                    fill
                    sizes="40px"
                    className="object-cover"
                    style={{
                      animation: "spin 12s linear infinite",
                      animationPlayState: isPlaying ? "running" : "paused",
                    }}
                  />
                  <span className="absolute inset-0 m-auto size-2.5 rounded-full bg-card border border-ink" />
                </div>

                <div className="flex-1 min-w-0">
                  <p className="font-heading text-xs font-bold text-foreground truncate">
                    {activeBook.title}
                  </p>
                  <p className="font-mono text-[10px] text-muted-foreground truncate">
                    {currentChapter
                      ? `${!hasBookAccess && currentChapter.is_preview ? "Preview • " : ""}Ch ${currentChapter.chapter_number}: ${currentChapter.title}`
                      : activeBook.author}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setExpanded(true)}
                aria-label="Expand player"
                className="size-9 rounded-lg bg-card hover:bg-muted text-foreground border-[1.5px] border-ink shadow-hard-2xs flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Maximize2 className="size-4" />
              </button>

              <button
                type="button"
                onClick={togglePlayPause}
                disabled={isLoading}
                aria-label={isPlaying ? "Pause" : "Play"}
                className="size-9 rounded-lg bg-terracotta text-white border-[1.5px] border-ink shadow-hard-2xs flex items-center justify-center shrink-0 cursor-pointer"
              >
                {isLoading ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="size-4 fill-white" />
                ) : (
                  <Play className="size-4 fill-white ml-0.5" />
                )}
              </button>
            </div>

            <div className="h-1 w-full bg-muted">
              <div
                className="h-full bg-terracotta transition-all duration-150"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Mobile Audio Player Overlay (Mobile/Tablet Only) */}
      {expanded && (
        <div className="lg:hidden fixed inset-0 z-50 bg-background flex flex-col justify-between p-5 pb-6 overflow-y-auto select-none">
          {/* Top Header */}
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setExpanded(false);
                setShowChapters(false);
                setShowTimerMenu(false);
              }}
              aria-label="Minimize player"
              className="size-10 rounded-xl border-[1.5px] border-ink bg-card shadow-hard-2xs flex items-center justify-center cursor-pointer"
            >
              <ChevronDown className="size-5" />
            </button>

            <div className="text-center min-w-0">
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-terracotta block">
                {!hasBookAccess && currentChapter?.is_preview ? "Preview Only" : "Now Playing"}
              </span>
              <span className="font-heading text-xs font-bold uppercase text-foreground truncate block max-w-[180px]">
                {activeBook.category || "Audiobook"}
              </span>
            </div>

            <Link
              href={`/audiobooks/${activeBook.slug}`}
              onClick={() => setExpanded(false)}
              aria-label="Open book details"
              className="size-10 rounded-xl border-[1.5px] border-ink bg-card shadow-hard-2xs flex items-center justify-center"
            >
              <ExternalLink className="size-4" />
            </Link>
          </div>

          {/* Inline Auth / Upgrade Alert */}
          {streamError && (
            <div className="my-3 p-3 rounded-xl border-[1.5px] border-ink bg-canary/35 shadow-hard-2xs flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="size-4 text-terracotta shrink-0" />
                <p className="font-mono text-[11px] text-ink truncate">
                  {streamError.message}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {streamError.type === "AUTH_REQUIRED" ? (
                  <Link
                    href="/login"
                    onClick={() => setExpanded(false)}
                    className="px-2.5 py-1 rounded-md bg-terracotta text-white border border-ink font-sans text-[10px] font-bold uppercase"
                  >
                    Sign In
                  </Link>
                ) : (
                  <Link
                    href="/pricing"
                    onClick={() => setExpanded(false)}
                    className="px-2.5 py-1 rounded-md bg-terracotta text-white border border-ink font-sans text-[10px] font-bold uppercase"
                  >
                    Upgrade
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setStreamError(null)}
                  className="font-mono text-[10px] underline cursor-pointer px-1"
                >
                  ×
                </button>
              </div>
            </div>
          )}

          {/* Middle Section: Spinning CD Disc OR Chapters List */}
          {!showChapters ? (
            <div className="flex-1 flex flex-col items-center justify-center py-4 gap-6">
              {/* Spinning CD / Vinyl Disc */}
              <div className="relative size-60 sm:size-68 rounded-full border-[3px] border-ink shadow-hard-md bg-ink p-1.5 flex items-center justify-center">
                <div
                  className="relative w-full h-full rounded-full overflow-hidden border-[1.5px] border-ink/80"
                  style={{
                    animation: "spin 14s linear infinite",
                    animationPlayState: isPlaying ? "running" : "paused",
                  }}
                >
                  <Image
                    src={activeBook.coverUrl}
                    alt={activeBook.title}
                    fill
                    sizes="280px"
                    className="object-cover"
                  />
                  {/* Subtle vinyl groove ring */}
                  <div className="absolute inset-4 rounded-full border border-white/25 pointer-events-none" />
                  <div className="absolute inset-10 rounded-full border border-white/15 pointer-events-none" />
                </div>

                {/* Center CD Spindle Ring */}
                <div className="absolute size-14 rounded-full bg-background border-[2.5px] border-ink shadow-hard-2xs flex items-center justify-center pointer-events-none">
                  <div className="size-4 rounded-full bg-terracotta border-[1.5px] border-ink" />
                </div>
              </div>

              {/* Book & Chapter Info */}
              <div className="text-center max-w-xs space-y-1 px-2">
                <h2 className="font-heading text-xl font-bold text-foreground line-clamp-1">
                  {activeBook.title}
                </h2>
                <p className="font-sans text-sm font-semibold text-terracotta line-clamp-1">
                  {currentChapter
                    ? `Chapter ${currentChapter.chapter_number}: ${currentChapter.title}`
                    : "Chapter 1"}
                </p>
                <p className="font-mono text-xs text-muted-foreground truncate">
                  {activeBook.author}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex-1 my-4 border-[1.5px] border-ink bg-card rounded-xl shadow-hard-xs overflow-y-auto divide-y divide-ink/15">
              {chapters.map((ch, idx) => {
                const isSelected = idx === activeChapterIndex;
                return (
                  <button
                    key={ch.id || idx}
                    type="button"
                    onClick={() => {
                      selectChapter(idx);
                      setShowChapters(false);
                    }}
                    className={`w-full p-3.5 flex items-center justify-between text-left cursor-pointer transition-colors ${
                      isSelected ? "bg-terracotta/15 font-bold" : "hover:bg-muted/40"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 pr-2">
                      {!hasBookAccess && !ch.is_preview ? (
                        <Lock className="size-3.5 text-muted-foreground shrink-0" />
                      ) : (
                        <span className="font-mono text-xs text-muted-foreground w-5 shrink-0">
                          {ch.chapter_number}.
                        </span>
                      )}
                      <span className="font-sans text-sm truncate">{ch.title}</span>
                    </div>
                    <span className="font-mono text-xs text-muted-foreground shrink-0">
                      {formatChapterDuration(ch.duration_seconds)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Bottom Controls */}
          <div className="space-y-5">
            {/* Progress Scrubber */}
            <div className="space-y-1.5">
              <div
                onClick={handleSeekClick}
                className="h-3 w-full bg-muted border-[1.5px] border-ink rounded-full overflow-hidden cursor-pointer"
                role="slider"
                aria-label="Audio progress"
                aria-valuenow={Math.floor(currentTime)}
                aria-valuemin={0}
                aria-valuemax={Math.floor(duration || 0)}
              >
                <div
                  className="h-full bg-terracotta transition-all duration-100"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="flex items-center justify-between font-mono text-xs text-muted-foreground">
                <span>{formatChapterDuration(Math.floor(currentTime))}</span>
                <span>{formatChapterDuration(Math.floor(duration))}</span>
              </div>
            </div>

            {/* Main Play / Skip Buttons */}
            <div className="flex items-center justify-center gap-6">
              <button
                type="button"
                onClick={() => skipBy(-15)}
                aria-label="Rewind 15 seconds"
                className="size-12 rounded-full border-[1.5px] border-ink bg-card shadow-hard-xs flex flex-col items-center justify-center cursor-pointer active:translate-y-0.5"
              >
                <RotateCcw className="size-4" />
                <span className="font-mono text-[9px] font-bold">15s</span>
              </button>

              <button
                type="button"
                onClick={togglePlayPause}
                disabled={isLoading}
                aria-label={isPlaying ? "Pause" : "Play"}
                className="size-16 rounded-full bg-terracotta text-white border-2 border-ink shadow-hard-sm flex items-center justify-center cursor-pointer active:translate-y-0.5"
              >
                {isLoading ? (
                  <Loader2 className="size-7 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="size-7 fill-white" />
                ) : (
                  <Play className="size-7 fill-white ml-1" />
                )}
              </button>

              <button
                type="button"
                onClick={() => skipBy(30)}
                aria-label="Skip forward 30 seconds"
                className="size-12 rounded-full border-[1.5px] border-ink bg-card shadow-hard-xs flex flex-col items-center justify-center cursor-pointer active:translate-y-0.5"
              >
                <RotateCw className="size-4" />
                <span className="font-mono text-[9px] font-bold">30s</span>
              </button>
            </div>

            {/* Sleep Timer Picker (when open) */}
            {showTimerMenu && tierCapabilities?.allowSleepTimer && (
              <div className="p-2 border-[1.5px] border-ink bg-card rounded-xl shadow-hard-xs flex items-center gap-1.5">
                {[
                  { id: "off", label: "Off" },
                  { id: "15", label: "15m" },
                  { id: "30", label: "30m" },
                  { id: "end_of_chapter", label: "Ch End" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setSleepTimer(opt.id);
                      setShowTimerMenu(false);
                    }}
                    className="flex-1 py-1.5 rounded-lg border border-ink/30 hover:bg-canary font-mono text-xs font-bold uppercase cursor-pointer"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {/* Utility Strip */}
            <div className="grid grid-cols-4 border-[1.5px] border-ink bg-card rounded-xl overflow-hidden shadow-hard-xs divide-x-[1.5px] divide-ink">
              <button
                type="button"
                onClick={cycleSpeed}
                className="py-2.5 font-mono text-xs font-bold flex items-center justify-center gap-1 cursor-pointer hover:bg-muted"
              >
                <span>{playbackSpeed}</span>
              </button>

              <button
                type="button"
                onClick={handleDownload}
                disabled={isDownloading}
                className={`py-2.5 font-sans text-[11px] font-bold uppercase flex items-center justify-center gap-1 cursor-pointer ${
                  isOfflineCached ? "bg-emerald-100 text-emerald-900" : "hover:bg-muted"
                }`}
              >
                {isDownloading ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : isOfflineCached ? (
                  <Check className="size-3.5" />
                ) : (
                  <Download className="size-3.5" />
                )}
                <span>{isOfflineCached ? "Saved" : "Offline"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!tierCapabilities?.allowSleepTimer) {
                    setStreamError({
                      type: "UPGRADE_REQUIRED",
                      requiredTier: "plus",
                      message: "Sleep Timer requires GolpoBook Plus or Premium.",
                    });
                    return;
                  }
                  setShowTimerMenu((v) => !v);
                }}
                className={`py-2.5 font-sans text-[11px] font-bold uppercase flex items-center justify-center gap-1 cursor-pointer ${
                  sleepMode ? "bg-terracotta/15 text-terracotta" : "hover:bg-muted"
                }`}
              >
                {tierCapabilities?.allowSleepTimer ? (
                  <Clock className="size-3.5" />
                ) : (
                  <Lock className="size-3.5" />
                )}
                <span>{sleepLabel}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowChapters((v) => !v)}
                className={`py-2.5 font-sans text-[11px] font-bold uppercase flex items-center justify-center gap-1 cursor-pointer ${
                  showChapters ? "bg-canary text-ink" : "hover:bg-muted"
                }`}
              >
                <ListMusic className="size-3.5" />
                <span>Tracks</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
