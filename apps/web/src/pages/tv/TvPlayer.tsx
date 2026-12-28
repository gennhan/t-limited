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
  SkipForward,
} from 'lucide-react';
import {
  formatDurationSeconds,
  formatWatchedSummary,
} from '../../data/mockData';
import { tvFocusClass, useSpatialNav } from '../../hooks/useSpatialNav';
import { normalizeTvKey } from '../../lib/tizenKeys';
import {
  loadYouTubeIframeApi,
  YT_PLAYER_STATE,
  type YTPlayerInstance,
} from '../../lib/youtubeApi';
import type { VideoItem } from '../../types/tv';

interface TvPlayerProps {
  video: VideoItem;
  playlist: VideoItem[];
  watchedSeconds: number;
  totalLimitMinutes: number;
  isBlockedByOverlay: boolean;
  onPlayingChange: (playing: boolean) => void;
  onSelectNextVideo: (nextVideo: VideoItem) => void;
  onExit: () => void;
}

const SEEK_STEP_SECONDS = 15;
const OSD_AUTO_HIDE_MS = 5000;

export function TvPlayer({
  video,
  playlist,
  watchedSeconds,
  totalLimitMinutes,
  isBlockedByOverlay,
  onPlayingChange,
  onSelectNextVideo,
  onExit,
}: TvPlayerProps) {
  const playerHostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const osdContainerRef = useRef<HTMLDivElement>(null);
  const antiRecContainerRef = useRef<HTMLDivElement>(null);
  const osdHideTimeoutRef = useRef<number | null>(null);
  const seekToastTimeoutRef = useRef<number | null>(null);

  const [playerState, setPlayerState] = useState<number>(YT_PLAYER_STATE.BUFFERING);
  const [isReady, setIsReady] = useState(false);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [osdVisible, setOsdVisible] = useState(true);
  const [osdNavActive, setOsdNavActive] = useState(false);
  const [seekFeedback, setSeekFeedback] = useState<string | null>(null);
  const [needsManualPlay, setNeedsManualPlay] = useState(false);

  const nextVideo = useMemo(() => {
    if (playlist.length <= 1) return video;
    const idx = playlist.findIndex((item) => item.id === video.id);
    if (idx === -1) return playlist[0];
    return playlist[(idx + 1) % playlist.length];
  }, [playlist, video]);

  const showAntiRecOverlay =
    playerState === YT_PLAYER_STATE.PAUSED ||
    playerState === YT_PLAYER_STATE.ENDED ||
    playerError !== null ||
    needsManualPlay;

  const isPlaying = playerState === YT_PLAYER_STATE.PLAYING;

  const scheduleOsdAutoHide = useCallback(() => {
    if (osdHideTimeoutRef.current) {
      window.clearTimeout(osdHideTimeoutRef.current);
    }
    osdHideTimeoutRef.current = window.setTimeout(() => {
      setOsdVisible(false);
      setOsdNavActive(false);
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

  const flashSeekFeedback = useCallback((label: string) => {
    setSeekFeedback(label);
    if (seekToastTimeoutRef.current) {
      window.clearTimeout(seekToastTimeoutRef.current);
    }
    seekToastTimeoutRef.current = window.setTimeout(() => {
      setSeekFeedback(null);
    }, 1100);
  }, []);

  // Báo trạng thái đang phát về TvShell để chỉ cộng giây khi video thực sự phát
  useEffect(() => {
    onPlayingChange(isPlaying && !isBlockedByOverlay);
  }, [isPlaying, isBlockedByOverlay, onPlayingChange]);

  useEffect(() => {
    return () => {
      onPlayingChange(false);
    };
  }, [onPlayingChange]);

  // Nếu có cảnh báo xanh / khóa cứng đỏ / PIN modal phủ lên -> lập tức tạm dừng video;
  // khi overlay đóng -> trả lại window focus để D-Pad hoạt động tức thì trên Tizen Chromium
  useEffect(() => {
    if (isBlockedByOverlay) {
      try {
        playerRef.current?.pauseVideo();
      } catch {
        // Bỏ qua nếu player chưa sẵn sàng
      }
    } else {
      try {
        window.focus();
      } catch {
        // Bỏ qua
      }
    }
  }, [isBlockedByOverlay]);

  // Khởi tạo YouTube IFrame Player API với cấu hình khóa UI gốc hoàn toàn
  useEffect(() => {
    let cancelled = false;

    setIsReady(false);
    setPlayerError(null);
    setNeedsManualPlay(false);
    setPlayerState(YT_PLAYER_STATE.BUFFERING);
    setCurrentTime(0);
    setDuration(0);
    setOsdVisible(true);
    setOsdNavActive(false);

    const mountHost = playerHostRef.current;
    if (!mountHost) return;
    mountHost.innerHTML = '';
    const mountDiv = document.createElement('div');
    mountDiv.className = 'h-full w-full pointer-events-none';
    mountHost.appendChild(mountDiv);

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled) return;

        const instance = new YT.Player(mountDiv, {
          videoId: video.id,
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 1,
            controls: 0,
            disablekb: 1,
            rel: 0,
            modestbranding: 1,
            fs: 0,
            iv_load_policy: 3,
            playsinline: 1,
            enablejsapi: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              const iframe = event.target.getIframe();
              if (iframe) {
                iframe.style.pointerEvents = 'none';
                iframe.setAttribute('tabindex', '-1');
              }
              setIsReady(true);
              setDuration(event.target.getDuration() || 0);
              event.target.playVideo();
              scheduleOsdAutoHide();
            },
            onStateChange: (event) => {
              if (cancelled) return;
              const state = event.data;
              setPlayerState(state);
              if (state === YT_PLAYER_STATE.PLAYING) {
                setNeedsManualPlay(false);
                setPlayerError(null);
                setDuration(event.target.getDuration() || 0);
                scheduleOsdAutoHide();
              } else if (
                state === YT_PLAYER_STATE.PAUSED ||
                state === YT_PLAYER_STATE.ENDED
              ) {
                setOsdVisible(false);
                setOsdNavActive(false);
              }
            },
            onError: (event) => {
              if (cancelled) return;
              setPlayerError(
                `Video tạm không phát được (mã lỗi YouTube ${event.data}). Bạn có thể chuyển sang video tiếp theo trong danh sách an toàn.`,
              );
              setPlayerState(YT_PLAYER_STATE.PAUSED);
            },
          },
        });

        playerRef.current = instance;
      })
      .catch(() => {
        if (cancelled) return;
        setPlayerError(
          'Không tải được YouTube IFrame Player API. Vui lòng kiểm tra kết nối mạng.',
        );
      });

    return () => {
      cancelled = true;
      if (osdHideTimeoutRef.current) window.clearTimeout(osdHideTimeoutRef.current);
      if (seekToastTimeoutRef.current) window.clearTimeout(seekToastTimeoutRef.current);
      try {
        playerRef.current?.destroy();
      } catch {
        // Bỏ qua lỗi khi destroy
      }
      playerRef.current = null;
    };
  }, [video.id, scheduleOsdAutoHide]);

  // Nếu trình duyệt PC chặn autoplay có tiếng sau 3 giây -> hiện Overlay nút "Bắt đầu phát" để người dùng bấm Enter
  useEffect(() => {
    if (!isReady || isPlaying || showAntiRecOverlay) return;
    const timeout = window.setTimeout(() => {
      const state = playerRef.current?.getPlayerState();
      if (
        state === YT_PLAYER_STATE.UNSTARTED ||
        state === YT_PLAYER_STATE.CUED
      ) {
        setNeedsManualPlay(true);
      }
    }, 3000);
    return () => window.clearTimeout(timeout);
  }, [isReady, isPlaying, showAntiRecOverlay]);

  // Cập nhật thanh tiến độ phát mỗi 500ms
  useEffect(() => {
    if (!isReady) return;
    const interval = window.setInterval(() => {
      const player = playerRef.current;
      if (!player) return;
      try {
        const cur = player.getCurrentTime();
        const dur = player.getDuration();
        if (Number.isFinite(cur)) setCurrentTime(cur);
        if (Number.isFinite(dur) && dur > 0) setDuration(dur);
      } catch {
        // Bỏ qua lỗi tạm thời từ iframe
      }
    }, 500);
    return () => window.clearInterval(interval);
  }, [isReady]);

  const handlePlayOrResume = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    setPlayerError(null);
    setNeedsManualPlay(false);
    if (playerState === YT_PLAYER_STATE.ENDED) {
      player.seekTo(0, true);
    }
    player.playVideo();
    revealOsd(false);
  }, [playerState, revealOsd]);

  const handleTogglePlayPause = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    if (playerState === YT_PLAYER_STATE.PLAYING) {
      player.pauseVideo();
    } else {
      handlePlayOrResume();
    }
  }, [playerState, handlePlayOrResume]);

  const handleSeekDelta = useCallback(
    (deltaSeconds: number) => {
      const player = playerRef.current;
      if (!player) return;
      try {
        const cur = player.getCurrentTime() || 0;
        const dur = player.getDuration() || 0;
        const target = Math.max(0, dur > 0 ? Math.min(dur - 1, cur + deltaSeconds) : cur + deltaSeconds);
        player.seekTo(target, true);
        setCurrentTime(target);
        flashSeekFeedback(deltaSeconds > 0 ? `+${deltaSeconds} giây` : `${deltaSeconds} giây`);
        revealOsd(false);
      } catch {
        // Bỏ qua nếu chưa thể seek
      }
    },
    [flashSeekFeedback, revealOsd],
  );

  const handlePlayNext = useCallback(() => {
    onSelectNextVideo(nextVideo);
  }, [nextVideo, onSelectNextVideo]);

  // 1) Điều hướng D-Pad cho Overlay toàn màn hình khi PAUSED / ENDED (che sạch video đề xuất YouTube)
  const antiRecNav = useSpatialNav({
    containerRef: antiRecContainerRef,
    enabled: showAntiRecOverlay && !isBlockedByOverlay,
    initialFocusId: 'anti-rec-resume',
    onBack: onExit,
    deps: [showAntiRecOverlay, isBlockedByOverlay, video.id],
  });

  // 2) Điều hướng D-Pad cho thanh OSD tự tạo khi đang phát video
  const osdNav = useSpatialNav({
    containerRef: osdContainerRef,
    enabled: !showAntiRecOverlay && osdVisible && osdNavActive && !isBlockedByOverlay,
    initialFocusId: 'osd-playpause',
    onBack: onExit,
    deps: [showAntiRecOverlay, osdVisible, osdNavActive, isBlockedByOverlay],
  });

  // 3) Phím điều khiển nhanh khi đang phát video (OSD ẩn hoặc phím Media Remote Samsung)
  useEffect(() => {
    if (showAntiRecOverlay || isBlockedByOverlay) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const { action } = normalizeTvKey(event);

      // Khi thanh OSD đang ở chế độ chọn nút, chỉ xử lý thêm phím Media & gia hạn timer auto-hide
      if (osdVisible && osdNavActive) {
        if (action === 'LEFT' || action === 'RIGHT' || action === 'UP' || action === 'DOWN' || action === 'ENTER') {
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
        playerRef.current?.pauseVideo();
        return;
      }

      if (action === 'PLAY') {
        event.preventDefault();
        event.stopPropagation();
        handlePlayOrResume();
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

      // Khi OSD chưa ở chế độ chọn nút: ArrowLeft/Right tua nhanh ±15s, ArrowUp/Down mở thanh OSD tương tác, Enter tạm dừng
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
          onExit();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    showAntiRecOverlay,
    isBlockedByOverlay,
    osdVisible,
    osdNavActive,
    scheduleOsdAutoHide,
    handleTogglePlayPause,
    handlePlayOrResume,
    handleSeekDelta,
    revealOsd,
    onExit,
  ]);

  const progressRatio = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const isEnded = playerState === YT_PLAYER_STATE.ENDED;

  return (
    <div
      className="fixed top-0 right-0 bottom-0 left-0 z-20 bg-black text-white select-none overflow-hidden"
      onMouseMove={() => {
        if (!showAntiRecOverlay && !isBlockedByOverlay) {
          revealOsd(true);
        }
      }}
    >
      {/* YouTube IFrame container — KHÓA TUYỆT ĐỐI pointer-events để không click được logo/link YouTube */}
      <div
        ref={playerHostRef}
        className="absolute top-0 right-0 bottom-0 left-0 h-full w-full pointer-events-none"
      />

      {/* Lớp chắn trong suốt phủ toàn bộ iframe để chặn mọi tương tác chuột/chạm vào YouTube */}
      <div
        className="absolute top-0 right-0 bottom-0 left-0 z-10"
        onClick={() => {
          if (!showAntiRecOverlay && !isBlockedByOverlay) {
            revealOsd(true);
          }
        }}
      />

      {/* Trạng thái đang đệm video */}
      {!showAntiRecOverlay && playerState === YT_PLAYER_STATE.BUFFERING && (
        <div className="pointer-events-none absolute top-0 right-0 bottom-0 left-0 z-20 flex flex-col items-center justify-center gap-4 bg-black/55">
          <Loader2 className="h-16 w-16 animate-spin text-yellow-400" />
          <div className="text-2xl font-bold text-white">Đang tải video an toàn...</div>
        </div>
      )}

      {/* Badge phản hồi tua nhanh ±15s */}
      {seekFeedback && !showAntiRecOverlay && (
        <div className="pointer-events-none absolute left-0 right-0 top-1/2 z-20 -translate-y-1/2 flex justify-center">
          <div className="rounded-3xl bg-slate-950/90 border-2 border-yellow-400 px-8 py-4 text-3xl font-extrabold text-yellow-300 shadow-2xl">
            {seekFeedback}
          </div>
        </div>
      )}

      {/* THANH OSD TỰ TẠO (chỉ hiện khi video đang phát/tải và chưa hiện Anti-Rec Overlay) */}
      {!showAntiRecOverlay && osdVisible && (
        <div
          ref={osdContainerRef}
          className="absolute top-0 right-0 bottom-0 left-0 z-20 flex flex-col justify-between p-6 lg:p-10 pointer-events-none"
        >
          {/* OSD Trên: Tên video + Kênh + Thời gian đã xem hôm nay */}
          <div className="flex flex-wrap items-start justify-between gap-4 rounded-3xl bg-[#0c0e22]/90 border border-[#93b2ff]/30 px-6 py-4 pointer-events-auto">
            <div className="min-w-0 max-w-3xl space-y-1">
              <div className="inline-flex items-center gap-2 text-base font-bold text-[#ff85b8]">
                <span>{video.channelTitle}</span>
                <span>•</span>
                <span>{video.category}</span>
              </div>
              <h1 className="font-display text-2xl lg:text-3xl font-extrabold text-white truncate">
                {video.title}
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

          {/* OSD Dưới: Thanh tiến độ + Nút Play/Pause, Tua ±15s, Quay lại */}
          <div className="rounded-3xl bg-[#0c0e22]/95 border border-[#93b2ff]/35 p-6 space-y-5 shadow-2xl pointer-events-auto">
            {/* Thanh tiến độ video */}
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
                    ? '◄ ► Chọn nút • Enter Thực hiện • Esc Quay lại'
                    : '◄ ► Tua ±15s • ▲ ▼ Mở thanh nút • Enter Tạm dừng • Esc Quay lại'}
                </span>
                <span>{formatDurationSeconds(duration)}</span>
              </div>
            </div>

            {/* 4 nút điều khiển OSD bằng D-Pad */}
            <div className="flex flex-wrap items-center justify-center gap-4">
              <button
                type="button"
                {...osdNav.getItemProps(
                  'osd-rewind',
                  () => handleSeekDelta(-SEEK_STEP_SECONDS),
                  'osd',
                )}
                className={`flex items-center gap-2.5 rounded-2xl bg-[#1a2742] border border-slate-600 px-6 py-3.5 text-xl font-bold text-white cursor-pointer ${tvFocusClass(
                  osdNav.isFocused('osd-rewind'),
                )}`}
              >
                <Rewind className="h-6 w-6 text-sky-300" />
                <span>Tua lùi 15s</span>
              </button>

              <button
                type="button"
                {...osdNav.getItemProps(
                  'osd-playpause',
                  handleTogglePlayPause,
                  'osd',
                )}
                className={`flex items-center gap-2.5 rounded-2xl bg-sky-500 px-8 py-3.5 text-xl font-extrabold text-slate-950 cursor-pointer ${tvFocusClass(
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
                className={`flex items-center gap-2.5 rounded-2xl bg-[#1a2742] border border-slate-600 px-6 py-3.5 text-xl font-bold text-white cursor-pointer ${tvFocusClass(
                  osdNav.isFocused('osd-forward'),
                )}`}
              >
                <span>Tua tới 15s</span>
                <FastForward className="h-6 w-6 text-sky-300" />
              </button>

              <button
                type="button"
                {...osdNav.getItemProps('osd-back', onExit, 'osd')}
                className={`flex items-center gap-2.5 rounded-2xl bg-slate-800 border border-slate-600 px-6 py-3.5 text-xl font-bold text-slate-100 cursor-pointer ${tvFocusClass(
                  osdNav.isFocused('osd-back'),
                )}`}
              >
                <ArrowLeft className="h-6 w-6" />
                <span>Quay lại</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* OVERLAY TOÀN MÀN HÌNH KHI PAUSED HOẶC ENDED — CHE SẠCH VIDEO ĐỀ XUẤT CỦA YOUTUBE */}
      {showAntiRecOverlay && (
        <div
          ref={antiRecContainerRef}
          className="absolute top-0 right-0 bottom-0 left-0 z-30 flex flex-col justify-between tv-cosmic-bg p-8 lg:p-14"
        >
          {/* Tiêu đề trạng thái */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex items-center gap-3 rounded-full bg-sky-500/20 border border-sky-400/40 px-5 py-2 text-lg font-bold text-sky-200">
              {playerError ? (
                <>
                  <AlertTriangle className="h-6 w-6 text-amber-300" />
                  <span>Tạm dừng do lỗi phát</span>
                </>
              ) : isEnded ? (
                <>
                  <RotateCcw className="h-6 w-6 text-emerald-300" />
                  <span>Đã phát xong video</span>
                </>
              ) : needsManualPlay ? (
                <>
                  <Play className="h-6 w-6 text-yellow-300" />
                  <span>Sẵn sàng phát video</span>
                </>
              ) : (
                <>
                  <Pause className="h-6 w-6 text-yellow-300" />
                  <span>Đang tạm dừng — Đã ẩn toàn bộ đề xuất YouTube</span>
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

          {/* Nội dung giữa: Video hiện tại + Xem trước video kế tiếp trong Whitelist */}
          <div className="mx-auto my-auto grid w-full max-w-6xl grid-cols-1 lg:grid-cols-12 gap-8 items-center py-6">
            <div className="lg:col-span-7 flex flex-col sm:flex-row items-start sm:items-center gap-6 rounded-3xl bg-[#131d33] border border-[#273859] p-6">
              <img
                src={video.thumbnailUrl}
                alt={video.title}
                className="w-56 h-[126px] shrink-0 rounded-2xl object-cover border border-slate-700"
              />
              <div className="space-y-2.5 min-w-0">
                <div className="text-base font-bold text-sky-300">
                  {video.channelTitle} • {video.category}
                </div>
                <h2 className="text-2xl lg:text-3xl font-extrabold text-white leading-snug">
                  {video.title}
                </h2>
                {playerError ? (
                  <p className="text-base text-amber-300 font-medium">
                    {playerError}
                  </p>
                ) : (
                  <div className="text-lg text-slate-300 tabular-nums">
                    Tiến độ: {formatDurationSeconds(currentTime)} /{' '}
                    {formatDurationSeconds(duration)}
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 rounded-3xl bg-[#131d33] border border-slate-700/80 p-6 space-y-3">
              <div className="text-sm font-bold uppercase tracking-wider text-emerald-300">
                Tiếp theo trong danh sách an toàn
              </div>
              <div className="flex items-center gap-4">
                <img
                  src={nextVideo.thumbnailUrl}
                  alt={nextVideo.title}
                  className="w-32 h-[72px] shrink-0 rounded-xl object-cover border border-slate-700"
                />
                <div className="min-w-0 space-y-1">
                  <div className="text-lg font-bold text-white line-clamp-2">
                    {nextVideo.title}
                  </div>
                  <div className="text-sm text-sky-300 font-medium">
                    {nextVideo.channelTitle} • {nextVideo.durationLabel}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 3 Nút lớn D-Pad: Xem tiếp / Video tiếp theo / Về danh sách */}
          <div className="mx-auto grid w-full max-w-5xl grid-cols-1 md:grid-cols-3 gap-5">
            <button
              type="button"
              {...antiRecNav.getItemProps(
                'anti-rec-resume',
                handlePlayOrResume,
                'anti-rec',
              )}
              className={`flex items-center justify-center gap-3 rounded-3xl bg-yellow-400 px-8 py-6 text-2xl font-extrabold text-slate-950 cursor-pointer ${tvFocusClass(
                antiRecNav.isFocused('anti-rec-resume'),
              )}`}
            >
              {isEnded ? (
                <>
                  <RotateCcw className="h-8 w-8" />
                  <span>Phát lại</span>
                </>
              ) : (
                <>
                  <Play className="h-8 w-8 fill-current" />
                  <span>{needsManualPlay ? 'Bắt đầu phát' : 'Xem tiếp'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              {...antiRecNav.getItemProps(
                'anti-rec-next',
                handlePlayNext,
                'anti-rec',
              )}
              className={`flex items-center justify-center gap-3 rounded-3xl bg-sky-600 px-8 py-6 text-2xl font-extrabold text-white cursor-pointer ${tvFocusClass(
                antiRecNav.isFocused('anti-rec-next'),
              )}`}
            >
              <SkipForward className="h-8 w-8" />
              <span>Video tiếp theo</span>
            </button>

            <button
              type="button"
              {...antiRecNav.getItemProps('anti-rec-back', onExit, 'anti-rec')}
              className={`flex items-center justify-center gap-3 rounded-3xl bg-[#1a2742] border-2 border-[#344970] px-8 py-6 text-2xl font-extrabold text-white cursor-pointer ${tvFocusClass(
                antiRecNav.isFocused('anti-rec-back'),
              )}`}
            >
              <ArrowLeft className="h-8 w-8" />
              <span>Về danh sách</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
