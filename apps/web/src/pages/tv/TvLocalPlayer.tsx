import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  FastForward,
  Loader2,
  Pause,
  Play,
  Rewind,
  RotateCcw,
  SkipBack,
  SkipForward,
  Subtitles,
} from 'lucide-react';
import {
  formatDurationSeconds,
  formatWatchedSummary,
} from '../../data/mockData';
import { tvFocusClass, useSpatialNav } from '../../hooks/useSpatialNav';
import {
  readLibraryProgress,
  saveEpisodeProgress,
  type LibraryProgressStore,
} from '../../lib/libraryProgress';
import { normalizeTvKey } from '../../lib/tizenKeys';
import type { LibraryEpisode, LibrarySeries } from '../../types/tv';

interface TvLocalPlayerProps {
  series: LibrarySeries;
  episode: LibraryEpisode;
  watchedSeconds: number;
  totalLimitMinutes: number;
  isBlockedByOverlay: boolean;
  onPlayingChange: (playing: boolean) => void;
  onProgressSaved: (store: LibraryProgressStore) => void;
  onSelectEpisode: (episode: LibraryEpisode) => void;
  onExit: () => void;
}

const SEEK_STEP_SECONDS = 15;
const OSD_AUTO_HIDE_MS = 5000;
const AUTO_NEXT_SECONDS = 5;
const SUBTITLE_PREF_KEY = 'kidsafe_subtitle_enabled_v1';

function readSubtitlePref(): boolean {
  try {
    const raw = window.localStorage.getItem(SUBTITLE_PREF_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function TvLocalPlayer({
  series,
  episode,
  watchedSeconds,
  totalLimitMinutes,
  isBlockedByOverlay,
  onPlayingChange,
  onProgressSaved,
  onSelectEpisode,
  onExit,
}: TvLocalPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const osdContainerRef = useRef<HTMLDivElement>(null);
  const autoNextContainerRef = useRef<HTMLDivElement>(null);
  const osdHideTimeoutRef = useRef<number | null>(null);
  const seekToastTimeoutRef = useRef<number | null>(null);
  const lastSavedSecRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(true);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [osdVisible, setOsdVisible] = useState(true);
  const [osdNavActive, setOsdNavActive] = useState(false);
  const [seekFeedback, setSeekFeedback] = useState<string | null>(null);

  const [endedOverlayOpen, setEndedOverlayOpen] = useState(false);
  const [autoNextCountdown, setAutoNextCountdown] = useState(AUTO_NEXT_SECONDS);
  const [subtitlesEnabled, setSubtitlesEnabled] = useState<boolean>(() =>
    readSubtitlePref(),
  );

  const hasSubtitle = Boolean(episode.subtitleUrl);

  const applySubtitleTrackMode = useCallback((enabled: boolean) => {
    const vid = videoRef.current;
    if (!vid || !vid.textTracks) return;
    for (let i = 0; i < vid.textTracks.length; i++) {
      vid.textTracks[i].mode = enabled ? 'showing' : 'hidden';
    }
  }, []);

  useEffect(() => {
    applySubtitleTrackMode(hasSubtitle && subtitlesEnabled);
  }, [hasSubtitle, subtitlesEnabled, episode.subtitleUrl, applySubtitleTrackMode]);

  const episodeIndex = useMemo(
    () => series.episodes.findIndex((e) => e.id === episode.id),
    [series.episodes, episode.id],
  );
  const prevEpisode =
    episodeIndex > 0 ? series.episodes[episodeIndex - 1] : null;
  const nextEpisode =
    episodeIndex >= 0 && episodeIndex + 1 < series.episodes.length
      ? series.episodes[episodeIndex + 1]
      : null;

  const scheduleOsdAutoHide = useCallback(() => {
    if (osdHideTimeoutRef.current) {
      window.clearTimeout(osdHideTimeoutRef.current);
    }
    osdHideTimeoutRef.current = window.setTimeout(() => {
      const vid = videoRef.current;
      if (vid && !vid.paused && !vid.ended) {
        setOsdVisible(false);
        setOsdNavActive(false);
      }
    }, OSD_AUTO_HIDE_MS);
  }, []);

  const revealOsd = useCallback(
    (interactive: boolean) => {
      setOsdVisible(true);
      if (interactive) {
        setOsdNavActive(true);
      }
      scheduleOsdAutoHide();
    },
    [scheduleOsdAutoHide],
  );

  const handleToggleSubtitles = useCallback(() => {
    setSubtitlesEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SUBTITLE_PREF_KEY, String(next));
      } catch {
        // Bỏ qua
      }
      applySubtitleTrackMode(next);
      return next;
    });
    revealOsd(true);
  }, [applySubtitleTrackMode, revealOsd]);

  const flashSeekFeedback = useCallback((label: string) => {
    setSeekFeedback(label);
    if (seekToastTimeoutRef.current) {
      window.clearTimeout(seekToastTimeoutRef.current);
    }
    seekToastTimeoutRef.current = window.setTimeout(() => {
      setSeekFeedback(null);
    }, 1100);
  }, []);

  const persistCurrentProgress = useCallback(
    (forceCompleted = false) => {
      const vid = videoRef.current;
      const cur = vid ? vid.currentTime : currentTime;
      const dur = vid ? vid.duration : duration;
      const store = saveEpisodeProgress({
        seriesId: series.id,
        episodeId: episode.id,
        episodeTitle: episode.title,
        currentTime: cur,
        duration: dur,
        forceCompleted,
      });
      onProgressSaved(store);
    },
    [series.id, episode.id, episode.title, currentTime, duration, onProgressSaved],
  );

  // Báo trạng thái đang phát lên TvShell -> useWatchTimer chỉ cộng giây khi !video.paused && !video.ended
  useEffect(() => {
    onPlayingChange(
      isPlaying && !isBlockedByOverlay && !endedOverlayOpen && !videoError,
    );
  }, [isPlaying, isBlockedByOverlay, endedOverlayOpen, videoError, onPlayingChange]);

  useEffect(() => {
    return () => {
      onPlayingChange(false);
      if (osdHideTimeoutRef.current) window.clearTimeout(osdHideTimeoutRef.current);
      if (seekToastTimeoutRef.current) window.clearTimeout(seekToastTimeoutRef.current);
    };
  }, [onPlayingChange]);

  // Reset trạng thái khi chuyển tập mới
  useEffect(() => {
    setIsPlaying(false);
    setIsBuffering(true);
    setVideoError(null);
    setCurrentTime(0);
    setDuration(0);
    setEndedOverlayOpen(false);
    setAutoNextCountdown(AUTO_NEXT_SECONDS);
    setOsdVisible(true);
    setOsdNavActive(false);
    lastSavedSecRef.current = 0;

    const vid = videoRef.current;
    if (vid) {
      vid.load();
      void vid.play().catch(() => {
        setOsdVisible(true);
        setOsdNavActive(true);
      });
    }
  }, [episode.id, episode.streamUrl]);

  // Tạm dừng ngay khi SoftWarnOverlay / HardLockOverlay / PowerOffOverlay / PinModal phủ lên
  useEffect(() => {
    const vid = videoRef.current;
    if (isBlockedByOverlay) {
      if (vid && !vid.paused) {
        vid.pause();
      }
      persistCurrentProgress(false);
    } else {
      try {
        window.focus();
      } catch {
        // Bỏ qua
      }
    }
  }, [isBlockedByOverlay, persistCurrentProgress]);

  // Đếm ngược 5 giây chuyển tập kế tiếp khi hết tập
  useEffect(() => {
    if (!endedOverlayOpen || !nextEpisode || isBlockedByOverlay) return;

    const timer = window.setInterval(() => {
      setAutoNextCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [endedOverlayOpen, nextEpisode, isBlockedByOverlay]);

  useEffect(() => {
    if (
      endedOverlayOpen &&
      nextEpisode &&
      !isBlockedByOverlay &&
      autoNextCountdown === 0
    ) {
      onSelectEpisode(nextEpisode);
    }
  }, [
    endedOverlayOpen,
    nextEpisode,
    isBlockedByOverlay,
    autoNextCountdown,
    onSelectEpisode,
  ]);

  const handleTogglePlayPause = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused || vid.ended) {
      setEndedOverlayOpen(false);
      void vid.play().catch(() => undefined);
      scheduleOsdAutoHide();
    } else {
      vid.pause();
      persistCurrentProgress(false);
      setOsdVisible(true);
      setOsdNavActive(true);
    }
  }, [scheduleOsdAutoHide, persistCurrentProgress]);

  const handleReplay = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;
    setEndedOverlayOpen(false);
    setVideoError(null);
    vid.currentTime = 0;
    setCurrentTime(0);
    void vid.play().catch(() => undefined);
    revealOsd(false);
  }, [revealOsd]);

  const handleSeekDelta = useCallback(
    (deltaSeconds: number) => {
      const vid = videoRef.current;
      if (!vid) return;
      const dur = Number.isFinite(vid.duration) ? vid.duration : duration;
      const target = Math.max(
        0,
        dur > 0 ? Math.min(dur - 0.5, vid.currentTime + deltaSeconds) : vid.currentTime + deltaSeconds,
      );
      vid.currentTime = target;
      setCurrentTime(target);
      flashSeekFeedback(
        deltaSeconds > 0 ? `+${deltaSeconds} giây` : `${deltaSeconds} giây`,
      );
      revealOsd(false);
    },
    [duration, flashSeekFeedback, revealOsd],
  );

  const handleExitPlayer = useCallback(() => {
    persistCurrentProgress(false);
    onExit();
  }, [persistCurrentProgress, onExit]);

  const handleSwitchEpisode = useCallback(
    (target: LibraryEpisode | null) => {
      if (!target) return;
      persistCurrentProgress(false);
      onSelectEpisode(target);
    },
    [persistCurrentProgress, onSelectEpisode],
  );

  // 1. D-Pad cho Overlay kết thúc tập (đếm ngược 5 giây chuyển tập kế tiếp)
  const endedNav = useSpatialNav({
    containerRef: autoNextContainerRef,
    enabled: (endedOverlayOpen || Boolean(videoError)) && !isBlockedByOverlay,
    initialFocusId: nextEpisode ? 'auto-next-play' : 'auto-next-replay',
    onBack: handleExitPlayer,
    deps: [endedOverlayOpen, Boolean(videoError), nextEpisode?.id, isBlockedByOverlay],
  });

  // 2. D-Pad cho thanh OSD khi đang phát hoặc tạm dừng
  const osdNav = useSpatialNav({
    containerRef: osdContainerRef,
    enabled:
      !endedOverlayOpen &&
      !videoError &&
      osdVisible &&
      osdNavActive &&
      !isBlockedByOverlay,
    initialFocusId: 'osd-playpause',
    onBack: handleExitPlayer,
    deps: [endedOverlayOpen, Boolean(videoError), osdVisible, osdNavActive, isBlockedByOverlay],
  });

  // 3. Phím tắt điều khiển nhanh khi đang phát video
  useEffect(() => {
    if (endedOverlayOpen || videoError || isBlockedByOverlay) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const { action } = normalizeTvKey(event);

      if (osdVisible && osdNavActive) {
        if (
          action === 'LEFT' ||
          action === 'RIGHT' ||
          action === 'UP' ||
          action === 'DOWN' ||
          action === 'ENTER'
        ) {
          scheduleOsdAutoHide();
          return;
        }
      }

      if (action === 'PLAY_PAUSE') {
        event.preventDefault();
        event.stopPropagation();
        handleTogglePlayPause();
        return;
      }

      if (action === 'PAUSE') {
        event.preventDefault();
        event.stopPropagation();
        videoRef.current?.pause();
        setOsdVisible(true);
        setOsdNavActive(true);
        return;
      }

      if (action === 'PLAY') {
        event.preventDefault();
        event.stopPropagation();
        void videoRef.current?.play().catch(() => undefined);
        scheduleOsdAutoHide();
        return;
      }

      if (action === 'REWIND') {
        event.preventDefault();
        event.stopPropagation();
        handleSeekDelta(-SEEK_STEP_SECONDS);
        return;
      }

      if (action === 'FAST_FORWARD') {
        event.preventDefault();
        event.stopPropagation();
        handleSeekDelta(SEEK_STEP_SECONDS);
        return;
      }

      if (!osdNavActive) {
        if (action === 'LEFT') {
          event.preventDefault();
          event.stopPropagation();
          handleSeekDelta(-SEEK_STEP_SECONDS);
          return;
        }
        if (action === 'RIGHT') {
          event.preventDefault();
          event.stopPropagation();
          handleSeekDelta(SEEK_STEP_SECONDS);
          return;
        }
        if (action === 'UP' || action === 'DOWN') {
          event.preventDefault();
          event.stopPropagation();
          revealOsd(true);
          return;
        }
        if (action === 'ENTER') {
          event.preventDefault();
          event.stopPropagation();
          handleTogglePlayPause();
          return;
        }
        if (action === 'BACK') {
          event.preventDefault();
          event.stopPropagation();
          handleExitPlayer();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    endedOverlayOpen,
    videoError,
    isBlockedByOverlay,
    osdVisible,
    osdNavActive,
    scheduleOsdAutoHide,
    handleTogglePlayPause,
    handleSeekDelta,
    revealOsd,
    handleExitPlayer,
  ]);

  const progressRatio =
    duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      className="fixed top-0 right-0 bottom-0 left-0 z-20 bg-black text-white select-none overflow-hidden"
      onMouseMove={() => {
        if (!endedOverlayOpen && !videoError && !isBlockedByOverlay) {
          revealOsd(true);
        }
      }}
    >
      {/* HTML5 Video Player tối ưu cho Samsung Tizen 6.5 (H.264 + AAC + HTTP Range 206 + WebVTT CC) */}
      <video
        ref={videoRef}
        src={episode.streamUrl}
        crossOrigin={hasSubtitle ? 'anonymous' : undefined}
        preload="metadata"
        playsInline
        autoPlay
        className="h-full w-full object-contain bg-black"
        onLoadedMetadata={(e) => {
          const vid = e.currentTarget;
          const dur = Number.isFinite(vid.duration) ? vid.duration : 0;
          setDuration(dur);
          setIsBuffering(false);
          applySubtitleTrackMode(hasSubtitle && subtitlesEnabled);

          // Khôi phục vị trí xem dở nếu còn trong đoạn giữa tập
          const store = readLibraryProgress();
          const saved = store.episodes[episode.id];
          if (
            saved &&
            !saved.completed &&
            saved.currentTime > 5 &&
            (dur === 0 || saved.currentTime < dur - 10)
          ) {
            vid.currentTime = saved.currentTime;
            setCurrentTime(saved.currentTime);
          }
        }}
        onPlaying={() => {
          setIsPlaying(true);
          setIsBuffering(false);
          setVideoError(null);
          setEndedOverlayOpen(false);
          scheduleOsdAutoHide();
        }}
        onPause={() => {
          setIsPlaying(false);
        }}
        onWaiting={() => {
          setIsBuffering(true);
        }}
        onCanPlay={() => {
          setIsBuffering(false);
        }}
        onTimeUpdate={(e) => {
          const vid = e.currentTarget;
          const cur = vid.currentTime || 0;
          setCurrentTime(cur);
          if (Number.isFinite(vid.duration) && vid.duration > 0) {
            setDuration(vid.duration);
          }

          // Lưu tiến độ vào localStorage mỗi 3 giây phát
          if (Math.abs(cur - lastSavedSecRef.current) >= 3) {
            lastSavedSecRef.current = cur;
            const store = saveEpisodeProgress({
              seriesId: series.id,
              episodeId: episode.id,
              episodeTitle: episode.title,
              currentTime: cur,
              duration: vid.duration || 0,
            });
            onProgressSaved(store);
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
          setOsdVisible(false);
          setOsdNavActive(false);
          persistCurrentProgress(true);
          setAutoNextCountdown(AUTO_NEXT_SECONDS);
          setEndedOverlayOpen(true);
        }}
        onError={() => {
          setIsPlaying(false);
          setIsBuffering(false);
          setVideoError(
            'Không phát được tệp video này trên TV. Hãy chạy script audit-media.sh --fix trên Ubuntu Server để đảm bảo codec H.264 + AAC.',
          );
        }}
      >
        {episode.subtitleUrl && (
          <track
            key={episode.subtitleUrl}
            kind="subtitles"
            src={episode.subtitleUrl}
            srcLang="en"
            label="English"
            default={subtitlesEnabled}
          />
        )}
      </video>

      {/* Đang đệm video */}
      {isBuffering && !endedOverlayOpen && !videoError && (
        <div className="pointer-events-none absolute top-0 right-0 bottom-0 left-0 z-20 flex flex-col items-center justify-center gap-4 bg-black/50">
          <Loader2 className="h-16 w-16 animate-spin text-emerald-400" />
          <div className="text-2xl font-bold text-white">
            Đang tải tập truyện...
          </div>
        </div>
      )}

      {/* Badge phản hồi tua ±15s */}
      {seekFeedback && !endedOverlayOpen && !videoError && (
        <div className="pointer-events-none absolute left-0 right-0 top-1/2 z-20 -translate-y-1/2 flex justify-center">
          <div className="rounded-3xl bg-slate-950/90 border-2 border-yellow-400 px-8 py-4 text-3xl font-extrabold text-yellow-300 shadow-2xl">
            {seekFeedback}
          </div>
        </div>
      )}

      {/* THANH OSD TỰ TẠO */}
      {!endedOverlayOpen && !videoError && osdVisible && (
        <div
          ref={osdContainerRef}
          className="absolute top-0 right-0 bottom-0 left-0 z-20 flex flex-col justify-between p-6 lg:p-10 pointer-events-none"
        >
          {/* OSD Trên: Tên bộ truyện + Số tập + Thời gian đã xem hôm nay */}
          <div className="flex flex-wrap items-start justify-between gap-4 rounded-3xl bg-[#0c0e22]/90 border border-[#93b2ff]/30 px-6 py-4 pointer-events-auto">
            <div className="min-w-0 max-w-3xl space-y-1">
              <div className="inline-flex items-center gap-2 text-base font-bold text-[#ff85b8]">
                <span>{series.levelName}</span>
                <span>•</span>
                <span>{series.name}</span>
                <span>•</span>
                <span>
                  Tập {episodeIndex + 1} / {series.episodes.length}
                </span>
              </div>
              <h1 className="font-display text-2xl lg:text-3xl font-extrabold text-white truncate">
                {episode.title}
              </h1>
            </div>

            <div className="rounded-2xl bg-[#151936] border border-[#ff4d8d]/35 px-4 py-2 text-right">
              <div className="text-xs uppercase tracking-wide text-[#a6b4d4]">
                Hôm nay đã xem
              </div>
              <div className="text-xl font-extrabold text-yellow-300 tabular-nums">
                {formatWatchedSummary(watchedSeconds)} / {totalLimitMinutes}p
              </div>
            </div>
          </div>

          {/* OSD Dưới: Thanh tiến độ + 6 nút điều khiển */}
          <div className="rounded-3xl bg-[#0c0e22]/95 border border-[#93b2ff]/35 p-6 space-y-5 shadow-2xl pointer-events-auto">
            <div className="space-y-2">
              <div className="h-3.5 w-full overflow-hidden rounded-full bg-[#1e254b]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#38bdf8] via-[#6366f1] to-[#ff4d8d] transition-all duration-300"
                  style={{ width: `${progressRatio}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-base lg:text-lg font-bold text-slate-100 tabular-nums">
                <span>{formatDurationSeconds(currentTime)}</span>
                <span className="text-sm font-medium text-slate-300">
                  {osdNavActive
                    ? '◄ ► Chọn nút • OK/Enter Thực hiện • Return Quay lại'
                    : '◄ ► Tua ±15s • ▲ ▼ Mở thanh nút • OK Tạm dừng • Return Quay lại'}
                </span>
                <span>{formatDurationSeconds(duration)}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                data-focus-disabled={prevEpisode ? 'false' : 'true'}
                {...osdNav.getItemProps(
                  'osd-prev',
                  () => handleSwitchEpisode(prevEpisode),
                  'osd',
                )}
                disabled={!prevEpisode}
                className={`flex items-center gap-2 rounded-2xl border px-5 py-3.5 text-lg font-bold cursor-pointer ${
                  prevEpisode
                    ? 'bg-[#1a2742] border-slate-600 text-white'
                    : 'bg-[#151936] border-[#2d3561] text-slate-400 cursor-not-allowed'
                } ${tvFocusClass(osdNav.isFocused('osd-prev'))}`}
              >
                <SkipBack className="h-5 w-5" />
                <span>Tập trước</span>
              </button>

              <button
                type="button"
                {...osdNav.getItemProps(
                  'osd-rewind',
                  () => handleSeekDelta(-SEEK_STEP_SECONDS),
                  'osd',
                )}
                className={`flex items-center gap-2 rounded-2xl bg-[#1a2742] border border-slate-600 px-5 py-3.5 text-lg font-bold text-white cursor-pointer ${tvFocusClass(
                  osdNav.isFocused('osd-rewind'),
                )}`}
              >
                <Rewind className="h-5 w-5 text-sky-300" />
                <span>-15s</span>
              </button>

              <button
                type="button"
                {...osdNav.getItemProps(
                  'osd-playpause',
                  handleTogglePlayPause,
                  'osd',
                )}
                className={`flex items-center gap-2.5 rounded-2xl bg-yellow-400 px-8 py-3.5 text-xl font-extrabold text-slate-950 cursor-pointer ${tvFocusClass(
                  osdNav.isFocused('osd-playpause'),
                )}`}
              >
                {isPlaying ? (
                  <>
                    <Pause className="h-6 w-6 fill-current" />
                    <span>Tạm dừng</span>
                  </>
                ) : (
                  <>
                    <Play className="h-6 w-6 fill-current" />
                    <span>Phát tiếp</span>
                  </>
                )}
              </button>

              <button
                type="button"
                {...osdNav.getItemProps(
                  'osd-forward',
                  () => handleSeekDelta(SEEK_STEP_SECONDS),
                  'osd',
                )}
                className={`flex items-center gap-2 rounded-2xl bg-[#1a2742] border border-slate-600 px-5 py-3.5 text-lg font-bold text-white cursor-pointer ${tvFocusClass(
                  osdNav.isFocused('osd-forward'),
                )}`}
              >
                <span>+15s</span>
                <FastForward className="h-5 w-5 text-sky-300" />
              </button>

              <button
                type="button"
                data-focus-disabled={nextEpisode ? 'false' : 'true'}
                {...osdNav.getItemProps(
                  'osd-next',
                  () => handleSwitchEpisode(nextEpisode),
                  'osd',
                )}
                disabled={!nextEpisode}
                className={`flex items-center gap-2 rounded-2xl border px-5 py-3.5 text-lg font-bold cursor-pointer ${
                  nextEpisode
                    ? 'bg-[#1a2742] border-slate-600 text-white'
                    : 'bg-[#151936] border-[#2d3561] text-slate-400 cursor-not-allowed'
                } ${tvFocusClass(osdNav.isFocused('osd-next'))}`}
              >
                <span>Tập sau</span>
                <SkipForward className="h-5 w-5" />
              </button>

              {hasSubtitle && (
                <button
                  type="button"
                  {...osdNav.getItemProps(
                    'osd-subtitle',
                    handleToggleSubtitles,
                    'osd',
                  )}
                  className={`flex items-center gap-2 rounded-2xl border px-5 py-3.5 text-lg font-bold cursor-pointer ${
                    subtitlesEnabled
                      ? 'bg-emerald-600 border-emerald-400 text-white'
                      : 'bg-[#1a2742] border-slate-600 text-slate-300'
                  } ${tvFocusClass(osdNav.isFocused('osd-subtitle'))}`}
                >
                  <Subtitles className="h-5 w-5" />
                  <span>{subtitlesEnabled ? 'CC: Bật' : 'CC: Tắt'}</span>
                </button>
              )}

              <button
                type="button"
                {...osdNav.getItemProps('osd-back', handleExitPlayer, 'osd')}
                className={`flex items-center gap-2 rounded-2xl bg-slate-800 border border-slate-600 px-5 py-3.5 text-lg font-bold text-slate-100 cursor-pointer ${tvFocusClass(
                  osdNav.isFocused('osd-back'),
                )}`}
              >
                <ArrowLeft className="h-5 w-5" />
                <span>Quay lại</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* OVERLAY KẾT THÚC TẬP (ĐẾM NGƯỢC 5 GIÂY CHUYỂN SANG TẬP KẾ TIẾP) HOẶC LỖI PHÁT */}
      {(endedOverlayOpen || videoError) && (
        <div
          ref={autoNextContainerRef}
          className="absolute top-0 right-0 bottom-0 left-0 z-30 flex flex-col justify-between tv-cosmic-bg p-8 lg:p-14"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex items-center gap-3 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-5 py-2 text-lg font-bold text-emerald-200">
              {videoError ? (
                <>
                  <AlertTriangle className="h-6 w-6 text-amber-300" />
                  <span>Không thể phát tập này</span>
                </>
              ) : nextEpisode ? (
                <>
                  <SkipForward className="h-6 w-6 text-yellow-300" />
                  <span>
                    Tự động chuyển sang tập kế tiếp sau{' '}
                    <strong className="text-yellow-300 tabular-nums text-2xl">
                      {autoNextCountdown}s
                    </strong>
                  </span>
                </>
              ) : (
                <>
                  <RotateCcw className="h-6 w-6 text-emerald-300" />
                  <span>Con đã xem xong tập cuối của bộ truyện!</span>
                </>
              )}
            </div>

            <div className="text-lg font-bold text-slate-300 tabular-nums">
              Hôm nay đã xem:{' '}
              <span className="text-yellow-300">
                {formatWatchedSummary(watchedSeconds)}
              </span>{' '}
              / {totalLimitMinutes} phút
            </div>
          </div>

          <div className="mx-auto my-auto w-full max-w-4xl space-y-6">
            {videoError ? (
              <div className="rounded-3xl bg-amber-950/50 border-2 border-amber-400/50 p-8 text-center space-y-3">
                <h2 className="text-3xl font-extrabold text-white">
                  {episode.title}
                </h2>
                <p className="text-xl text-amber-100 leading-relaxed">
                  {videoError}
                </p>
              </div>
            ) : nextEpisode ? (
              <div className="flex flex-col sm:flex-row items-center gap-6 rounded-3xl bg-[#131d33] border-2 border-emerald-400/40 p-6">
                <img
                  src={nextEpisode.thumbUrl}
                  alt={nextEpisode.title}
                  className="w-64 h-[144px] shrink-0 rounded-2xl object-cover border border-slate-700"
                />
                <div className="space-y-2.5 min-w-0">
                  <div className="text-base font-bold text-emerald-300">
                    Tiếp theo trong {series.name} • Tập {episodeIndex + 2} /{' '}
                    {series.episodes.length}
                  </div>
                  <h2 className="text-3xl font-extrabold text-white">
                    {nextEpisode.title}
                  </h2>
                  <div className="h-3 w-full max-w-md overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full bg-yellow-400 transition-all duration-1000 ease-linear"
                      style={{
                        width: `${Math.round(
                          (autoNextCountdown / AUTO_NEXT_SECONDS) * 100,
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-3xl bg-[#131d33] border-2 border-emerald-400/40 p-8 text-center space-y-2">
                <div className="text-lg font-bold text-emerald-300">
                  {series.levelName} • {series.name}
                </div>
                <h2 className="text-4xl font-extrabold text-white">
                  Hoàn thành trọn bộ {series.episodes.length} tập!
                </h2>
              </div>
            )}
          </div>

          <div className="mx-auto grid w-full max-w-5xl grid-cols-1 md:grid-cols-3 gap-5">
            {nextEpisode && (
              <button
                type="button"
                {...endedNav.getItemProps(
                  'auto-next-play',
                  () => handleSwitchEpisode(nextEpisode),
                  'auto-next',
                )}
                className={`flex items-center justify-center gap-3 rounded-3xl bg-yellow-400 px-8 py-6 text-2xl font-extrabold text-slate-950 cursor-pointer ${tvFocusClass(
                  endedNav.isFocused('auto-next-play'),
                )}`}
              >
                <Play className="h-8 w-8 fill-current" />
                <span>Phát tập tiếp theo</span>
              </button>
            )}

            <button
              type="button"
              {...endedNav.getItemProps(
                'auto-next-replay',
                handleReplay,
                'auto-next',
              )}
              className={`flex items-center justify-center gap-3 rounded-3xl bg-sky-600 px-8 py-6 text-2xl font-extrabold text-white cursor-pointer ${tvFocusClass(
                endedNav.isFocused('auto-next-replay'),
              )}`}
            >
              <RotateCcw className="h-8 w-8" />
              <span>Xem lại tập này</span>
            </button>

            <button
              type="button"
              {...endedNav.getItemProps(
                'auto-next-back',
                handleExitPlayer,
                'auto-next',
              )}
              className={`flex items-center justify-center gap-3 rounded-3xl bg-[#1a2742] border-2 border-[#344970] px-8 py-6 text-2xl font-extrabold text-white cursor-pointer ${tvFocusClass(
                endedNav.isFocused('auto-next-back'),
              )}`}
            >
              <ArrowLeft className="h-8 w-8" />
              <span>Về danh sách tập</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
