import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BellRing,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  Film,
  History,
  KeyRound,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Tv,
  Youtube,
} from 'lucide-react';
import {
  formatClockTime,
  formatDurationSeconds,
  formatPairingCode,
  formatVietnameseDate,
  formatWatchedSummary,
} from '../../data/mockData';
import { tvFocusClass, useSpatialNav } from '../../hooks/useSpatialNav';
import {
  getRecentSeriesItems,
  type LibraryProgressStore,
} from '../../lib/libraryProgress';
import type {
  HouseholdConfig,
  LibraryEpisode,
  LibraryLevel,
  LibrarySeries,
} from '../../types/tv';

interface TvLibraryProps {
  now: Date;
  household: HouseholdConfig;
  levels: LibraryLevel[];
  selectedLevelId: string;
  selectedSeriesId: string | null;
  restoreFocusId?: string;
  progressStore: LibraryProgressStore;
  libraryLoading: boolean;
  libraryError: string | null;
  libraryOnlyMode: boolean;
  isDemoMode: boolean;
  watchedSeconds: number;
  totalLimitMinutes: number;
  bonusMinutes: number;
  progressPercent: number;
  navEnabled: boolean;
  onSelectLevelChange: (levelId: string) => void;
  onSelectSeriesChange: (seriesId: string | null) => void;
  onFocusChange?: (focusId: string) => void;
  onPlayEpisode: (series: LibrarySeries, episode: LibraryEpisode) => void;
  onSwitchToYouTube: () => void;
  onOpenTimetable: () => void;
  onRefreshLibrary: () => void;
  onTriggerSoftWarn: () => void;
  onTriggerHardLock: () => void;
  showDevControls?: boolean;
  onOpenParentPin: () => void;
  onRequestExit: () => void;
}

function SafeMediaThumb({
  src,
  alt,
  fallbackText,
  className,
}: {
  src: string;
  alt: string;
  fallbackText: string;
  className: string;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`${className} flex flex-col items-center justify-center bg-gradient-to-br from-indigo-900 via-slate-900 to-sky-950 text-sky-200 p-3 text-center`}
      >
        <Film className="h-10 w-10 mb-2 text-yellow-300" />
        <span className="text-sm font-bold line-clamp-2">{fallbackText}</span>
      </div>
    );
  }

  return (
    <>
      {!loaded && (
        <div
          aria-hidden="true"
          className={`${className} flex items-center justify-center bg-slate-900 animate-pulse`}
        >
          <Film className="h-9 w-9 text-slate-600" />
        </div>
      )}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={className}
      />
    </>
  );
}

export function TvLibrary({
  now,
  household,
  levels,
  selectedLevelId,
  selectedSeriesId,
  restoreFocusId,
  progressStore,
  libraryLoading,
  libraryError,
  libraryOnlyMode,
  isDemoMode,
  watchedSeconds,
  totalLimitMinutes,
  bonusMinutes,
  progressPercent,
  navEnabled,
  onSelectLevelChange,
  onSelectSeriesChange,
  onFocusChange,
  onPlayEpisode,
  onSwitchToYouTube,
  onOpenTimetable,
  onRefreshLibrary,
  onTriggerSoftWarn,
  onTriggerHardLock,
  showDevControls = false,
  onOpenParentPin,
  onRequestExit,
}: TvLibraryProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  const activeLevel = useMemo(() => {
    if (levels.length === 0) return null;
    return levels.find((l) => l.id === selectedLevelId) ?? levels[0];
  }, [levels, selectedLevelId]);

  const activeSeries = useMemo(() => {
    if (!selectedSeriesId || !activeLevel) return null;
    return activeLevel.series.find((s) => s.id === selectedSeriesId) ?? null;
  }, [activeLevel, selectedSeriesId]);

  // Đồng bộ level hợp lệ nếu danh sách level thay đổi
  useEffect(() => {
    if (activeLevel && activeLevel.id !== selectedLevelId) {
      onSelectLevelChange(activeLevel.id);
    }
  }, [activeLevel, selectedLevelId, onSelectLevelChange]);

  const seriesResumeInfo = useMemo(() => {
    if (!activeSeries || activeSeries.episodes.length === 0) return null;
    const savedLast = progressStore.lastBySeries[activeSeries.id];
    if (savedLast) {
      const matched = activeSeries.episodes.find(
        (ep) => ep.id === savedLast.episodeId,
      );
      if (matched) {
        const epProg = progressStore.episodes[matched.id];
        // Nếu tập vừa xem đã xong -> gợi ý tập kế tiếp
        if (epProg?.completed) {
          const idx = activeSeries.episodes.findIndex((e) => e.id === matched.id);
          const nextEp =
            idx >= 0 && idx + 1 < activeSeries.episodes.length
              ? activeSeries.episodes[idx + 1]
              : matched;
          return { episode: nextEp, isResume: nextEp.id !== activeSeries.episodes[0].id };
        }
        return { episode: matched, isResume: true };
      }
    }
    return { episode: activeSeries.episodes[0], isResume: false };
  }, [activeSeries, progressStore]);

  const recentItems = useMemo(
    () => getRecentSeriesItems(levels, progressStore, 4),
    [levels, progressStore],
  );

  const defaultFocusId = useMemo(() => {
    if (restoreFocusId) return restoreFocusId;
    if (activeSeries) {
      return 'series-resume-btn';
    }
    if (recentItems.length > 0) {
      return `recent-${recentItems[0].series.id}`;
    }
    if (activeLevel && activeLevel.series.length > 0) {
      return `series-${activeLevel.series[0].id}`;
    }
    return 'lib-header-refresh';
  }, [restoreFocusId, activeSeries, recentItems, activeLevel]);

  const handleBackAction = () => {
    if (activeSeries) {
      const prevSeriesId = activeSeries.id;
      onSelectSeriesChange(null);
      onFocusChange?.(`series-${prevSeriesId}`);
      return;
    }
    onRequestExit();
  };

  const { isFocused, getItemProps } = useSpatialNav({
    containerRef,
    enabled: navEnabled,
    initialFocusId: defaultFocusId,
    onBack: handleBackAction,
    onFocusChange,
    deps: [
      activeLevel?.id,
      activeSeries?.id,
      levels.length,
      libraryLoading,
      navEnabled,
    ],
  });

  const progressBarColor =
    progressPercent >= 90
      ? 'bg-gradient-to-r from-rose-500 to-red-500'
      : progressPercent >= 70
        ? 'bg-gradient-to-r from-amber-400 to-[#ff4d8d]'
        : 'bg-gradient-to-r from-[#38bdf8] via-[#6366f1] to-[#ff4d8d]';

  const hasMediaServerUrl = Boolean((household.media_server_url ?? '').trim());

  return (
    <div
      ref={containerRef}
      className="min-h-screen flex flex-col justify-between tv-cosmic-bg text-[#f8faff] px-6 py-5 lg:px-10 lg:py-7 gap-6"
    >
      <div className="space-y-6">
        {/* 1. HEADER COSMIC POP */}
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-[26px] bg-[#151936]/95 border border-[#93b2ff]/20 px-6 py-4 shadow-xl">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2f80ff] via-[#8b5cf6] to-[#ff4d8d] shadow-[0_8px_22px_rgba(47,128,255,0.35)]">
                <BookOpen className="h-8 w-8 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display text-2xl lg:text-[26px] font-extrabold tracking-tight text-white leading-none">
                    {household.family_name}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#ff4d8d]/20 border border-[#ff4d8d]/45 px-2.5 py-0.5 text-xs font-extrabold text-[#ff99c2]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {libraryOnlyMode ? 'CHỈ THƯ VIỆN' : 'LITTLE FOX'}
                  </span>
                </div>
                <div className="text-sm lg:text-base text-[#a6b4d4] font-semibold mt-0.5">
                  {formatVietnameseDate(now)}
                </div>
              </div>
            </div>

            <div className="hidden sm:flex items-center gap-2 rounded-2xl bg-[#0c0e22] border border-sky-400/30 px-4 py-2">
              <Clock className="h-6 w-6 text-[#38bdf8]" />
              <span className="text-3xl font-extrabold tabular-nums tracking-tight text-white">
                {formatClockTime(now)}
              </span>
            </div>
          </div>

          {/* Tiến độ xem hôm nay */}
          <div className="flex-1 min-w-[230px] max-w-sm rounded-2xl bg-[#0c0e22] border border-[#ff4d8d]/30 px-4 py-2.5 space-y-2">
            <div className="flex items-center justify-between text-sm lg:text-base font-bold">
              <span className="text-[#cbd5f5]">Năng lượng xem hôm nay</span>
              <span className="tabular-nums text-white">
                <span className="text-[#ff85b8] font-extrabold">
                  {formatWatchedSummary(watchedSeconds)}
                </span>{' '}
                / {totalLimitMinutes}p
                {bonusMinutes > 0 && (
                  <span className="ml-1.5 text-xs text-sky-300 font-extrabold">
                    (+{bonusMinutes}p)
                  </span>
                )}
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-[#1e254b]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${progressBarColor}`}
                style={{
                  width: `${Math.max(progressPercent, watchedSeconds > 0 ? 4 : 0)}%`,
                }}
              />
            </div>
          </div>

          {/* Các nút thao tác nhanh trên Header */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Chỉ hiện Segmented Switch YouTube | Little Fox khi library_only_mode === false */}
            {!libraryOnlyMode && (
              <div className="flex items-center gap-1.5 rounded-2xl bg-[#0c0e22] border border-[#93b2ff]/25 p-1.5">
                <button
                  type="button"
                  {...getItemProps(
                    'lib-header-youtube',
                    onSwitchToYouTube,
                    'header',
                  )}
                  className={`flex items-center gap-2 rounded-xl bg-[#ff4d8d]/20 border border-[#ff4d8d]/45 px-4 py-2.5 text-base lg:text-lg font-extrabold text-[#ffb3d1] cursor-pointer ${tvFocusClass(
                    isFocused('lib-header-youtube'),
                  )}`}
                >
                  <Youtube className="h-5 w-5 text-[#ff4d8d]" />
                  <span>YouTube</span>
                </button>
                <span
                  aria-current="page"
                  className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#2f80ff] to-[#38bdf8] px-4 py-2.5 text-base lg:text-lg font-extrabold text-white shadow-[0_6px_16px_rgba(47,128,255,0.35)]"
                >
                  <BookOpen className="h-5 w-5" />
                  <span>Little Fox</span>
                </span>
              </div>
            )}

            <button
              type="button"
              {...getItemProps(
                'lib-header-timetable',
                onOpenTimetable,
                'header',
              )}
              className={`flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#2563eb] to-[#3b82f6] border border-sky-300/40 px-5 py-3 text-base lg:text-lg font-extrabold text-white cursor-pointer ${tvFocusClass(
                isFocused('lib-header-timetable'),
              )}`}
            >
              <CalendarDays className="h-5 w-5" />
              <span>Thời khóa biểu</span>
            </button>

            <button
              type="button"
              {...getItemProps('lib-header-refresh', onRefreshLibrary, 'header')}
              className={`flex items-center gap-2 rounded-2xl bg-[#1c2247] border border-[#93b2ff]/25 px-4 py-3 text-base lg:text-lg font-bold text-[#bae6fd] cursor-pointer ${tvFocusClass(
                isFocused('lib-header-refresh'),
              )}`}
            >
              <RefreshCw
                className={`h-5 w-5 text-[#38bdf8] ${libraryLoading ? 'animate-spin' : ''}`}
              />
              <span>Làm mới</span>
            </button>

            {showDevControls && (
              <>
                <button
                  type="button"
                  {...getItemProps(
                    'lib-header-test-soft',
                    onTriggerSoftWarn,
                    'header',
                  )}
                  className={`flex items-center gap-1.5 rounded-2xl bg-sky-700/90 border border-sky-400/40 px-4 py-3 text-base font-bold text-white cursor-pointer ${tvFocusClass(
                    isFocused('lib-header-test-soft'),
                  )}`}
                >
                  <BellRing className="h-5 w-5 text-yellow-300" />
                  <span>F2</span>
                </button>

                <button
                  type="button"
                  {...getItemProps(
                    'lib-header-test-hard',
                    onTriggerHardLock,
                    'header',
                  )}
                  className={`flex items-center gap-1.5 rounded-2xl bg-red-800/90 border border-red-400/40 px-4 py-3 text-base font-bold text-white cursor-pointer ${tvFocusClass(
                    isFocused('lib-header-test-hard'),
                  )}`}
                >
                  <ShieldAlert className="h-5 w-5 text-yellow-300" />
                  <span>F3</span>
                </button>
              </>
            )}

            <button
              type="button"
              {...getItemProps('lib-header-pin', onOpenParentPin, 'header')}
              className={`flex items-center gap-2 rounded-2xl bg-[#1c2247] border border-[#93b2ff]/25 px-4 py-3 text-base lg:text-lg font-bold text-white cursor-pointer ${tvFocusClass(
                isFocused('lib-header-pin'),
              )}`}
            >
              <KeyRound className="h-5 w-5 text-yellow-300" />
              <span>PIN</span>
            </button>
          </div>
        </header>

        {/* 1.5. HÀNG "XEM TIẾP GẦN ĐÂY" — BẬT TV LÊN BẤM OK LÀ XEM TIẾP NGAY */}
        {!activeSeries && recentItems.length > 0 && (
          <section aria-label="Xem tiếp gần đây" className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <History className="h-7 w-7 text-[#ff85b8]" />
                <h2 className="font-display text-2xl lg:text-3xl font-extrabold text-white">
                  Xem tiếp gần đây
                </h2>
              </div>
              <span className="text-base font-semibold text-[#ff99c2]">
                Nhấn OK để xem tiếp ngay tập đang xem dở
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {recentItems.map((item) => {
                const focusId = `recent-${item.series.id}`;
                const focused = isFocused(focusId);
                const pct =
                  item.duration > 0 && item.currentTime > 0
                    ? Math.min(
                        100,
                        Math.round((item.currentTime / item.duration) * 100),
                      )
                    : 0;

                return (
                  <button
                    key={focusId}
                    type="button"
                    {...getItemProps(
                      focusId,
                      () => onPlayEpisode(item.series, item.episode),
                      'recent',
                    )}
                    className={`flex flex-col overflow-hidden rounded-3xl bg-[#151936] border-2 text-left cursor-pointer ${
                      focused
                        ? 'border-yellow-400 bg-[#1c2247]'
                        : 'border-[#ff4d8d]/45'
                    } ${tvFocusClass(focused)}`}
                  >
                    <div className="relative w-full pb-[56.25%] overflow-hidden bg-[#0c0e22]">
                      <SafeMediaThumb
                        src={item.episode.thumbUrl || item.series.coverUrl}
                        alt={item.episode.title}
                        fallbackText={item.series.name}
                        className="absolute top-0 right-0 bottom-0 left-0 h-full w-full object-cover"
                      />

                      <span className="absolute left-3 top-3 rounded-full bg-[#0c0e22]/90 px-3 py-1 text-xs font-extrabold text-[#bae6fd] border border-[#38bdf8]/45">
                        {item.series.levelName} • Tập {item.episodeIndex + 1}
                      </span>

                      <span className="absolute right-3 top-3 rounded-full bg-gradient-to-r from-[#ff4d8d] to-[#facc15] px-3 py-1 text-xs font-extrabold text-[#0c0e22] shadow">
                        {item.isNextEpisode
                          ? 'Tập tiếp theo'
                          : item.currentTime > 5
                            ? `Tiếp ${formatDurationSeconds(item.currentTime)}`
                            : 'Xem tiếp'}
                      </span>

                      {focused && (
                        <div className="absolute top-0 right-0 bottom-0 left-0 flex items-center justify-center bg-[#0c0e22]/30">
                          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-yellow-400 to-orange-400 text-[#0c0e22] shadow-lg">
                            <Play className="h-8 w-8 fill-current ml-1" />
                          </div>
                        </div>
                      )}

                      {pct > 0 && (
                        <div className="absolute bottom-0 left-0 right-0 h-2 bg-black/70">
                          <div
                            className="h-full bg-gradient-to-r from-[#38bdf8] to-[#ff4d8d]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                    </div>

                    <div className="p-4 space-y-1">
                      <div className="text-sm font-bold text-[#ff85b8] truncate">
                        {item.series.name}
                      </div>
                      <h3 className="text-lg font-extrabold leading-snug text-white line-clamp-1">
                        {item.episode.title}
                      </h3>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* 2. TẦNG 1: THANH CHỌN LEVEL (Level 2 | Level 3 | Level 4 | Level 5) */}
        {levels.length > 0 && (
          <section aria-label="Chọn cấp độ Little Fox">
            <div className="flex flex-wrap items-center gap-3">
              {levels.map((level) => {
                const active = activeLevel?.id === level.id;
                const focusId = `level-${level.id}`;
                return (
                  <button
                    key={level.id}
                    type="button"
                    {...getItemProps(
                      focusId,
                      () => {
                        onSelectLevelChange(level.id);
                        onSelectSeriesChange(null);
                      },
                      'levels',
                    )}
                    className={`rounded-full px-7 py-3 text-xl lg:text-2xl font-extrabold cursor-pointer border ${
                      active
                        ? 'bg-gradient-to-r from-[#2f80ff] to-[#ff4d8d] text-white border-white/40 shadow-[0_6px_18px_rgba(47,128,255,0.35)]'
                        : 'bg-[#151936] text-[#cbd5f5] border-[#93b2ff]/20'
                    } ${tvFocusClass(isFocused(focusId))}`}
                  >
                    <span>{level.name}</span>
                    <span
                      className={`ml-2.5 text-base font-bold ${
                        active ? 'text-white/90' : 'text-[#8c9cc2]'
                      }`}
                    >
                      ({level.seriesCount})
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* 3. TRẠNG THÁI CHƯA CẤU HÌNH / ĐANG TẢI / LỖI / NỘI DUNG 2 CẤP (SERIES -> EPISODES) */}
        {!hasMediaServerUrl ? (
          <div className="rounded-3xl bg-[#131d33] border-2 border-emerald-500/40 p-10 text-center space-y-5">
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-emerald-500/20 text-emerald-300">
              <Smartphone className="h-11 w-11" />
            </div>
            <h2 className="text-3xl font-extrabold text-white">
              Chưa cấu hình Ubuntu Media Server (Little Fox)
            </h2>
            <p className="mx-auto max-w-2xl text-xl text-slate-300 leading-relaxed">
              Phụ huynh hãy mở <strong className="text-sky-300">/parent</strong>{' '}
              trên điện thoại → tab <strong>Cài đặt</strong> → mục{' '}
              <strong className="text-emerald-300">
                Thư viện Video nội bộ &amp; Điều khiển LAN
              </strong>{' '}
              để điền Media Server URL và Media Token.
            </p>
            <div className="flex flex-wrap justify-center gap-4 pt-2">
              <button
                type="button"
                {...getItemProps('lib-empty-refresh', onRefreshLibrary, 'series')}
                className={`inline-flex items-center gap-3 rounded-2xl bg-yellow-400 px-8 py-4 text-2xl font-extrabold text-slate-950 cursor-pointer ${tvFocusClass(
                  isFocused('lib-empty-refresh'),
                )}`}
              >
                <RefreshCw className="h-6 w-6" />
                <span>Kiểm tra lại kết nối</span>
              </button>
              {!libraryOnlyMode && (
                <button
                  type="button"
                  {...getItemProps(
                    'lib-empty-youtube',
                    onSwitchToYouTube,
                    'series',
                  )}
                  className={`inline-flex items-center gap-3 rounded-2xl bg-red-600 px-8 py-4 text-2xl font-extrabold text-white cursor-pointer ${tvFocusClass(
                    isFocused('lib-empty-youtube'),
                  )}`}
                >
                  <Youtube className="h-7 w-7" />
                  <span>Sang YouTube Whitelist</span>
                </button>
              )}
            </div>
          </div>
        ) : libraryError ? (
          <div className="rounded-3xl bg-amber-950/40 border-2 border-amber-400/50 p-8 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <AlertTriangle className="h-10 w-10 text-amber-300 shrink-0" />
              <div>
                <div className="text-2xl font-extrabold text-white">
                  Không kết nối được Kho Video Little Fox
                </div>
                <div className="text-lg text-amber-100 mt-1">{libraryError}</div>
              </div>
            </div>
            <button
              type="button"
              {...getItemProps('lib-error-retry', onRefreshLibrary, 'series')}
              className={`flex items-center gap-2 rounded-2xl bg-yellow-400 px-6 py-3.5 text-xl font-extrabold text-slate-950 cursor-pointer ${tvFocusClass(
                isFocused('lib-error-retry'),
              )}`}
            >
              <RefreshCw className="h-6 w-6" />
              <span>Thử lại</span>
            </button>
          </div>
        ) : libraryLoading && levels.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-4 py-16">
            <Loader2 className="h-14 w-14 animate-spin text-emerald-400" />
            <div className="text-2xl font-bold text-slate-200">
              Đang tải Thư viện Little Fox từ Ubuntu Server...
            </div>
          </div>
        ) : activeSeries ? (
          /* TẦNG 3: DANH SÁCH TẬP TRONG BỘ TRUYỆN ĐÃ CHỌN */
          <section aria-label={`Danh sách tập ${activeSeries.name}`} className="space-y-6">
            {/* Hero bộ truyện + nút Xem tiếp & Quay lại */}
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 rounded-3xl bg-[#151936] border-2 border-[#ff4d8d]/35 p-6">
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 min-w-0">
                <SafeMediaThumb
                  src={activeSeries.coverUrl}
                  alt={activeSeries.name}
                  fallbackText={activeSeries.name}
                  className="w-56 h-[126px] shrink-0 rounded-2xl object-cover border border-[#93b2ff]/30"
                />
                <div className="space-y-2 min-w-0">
                  <div className="inline-flex items-center gap-2 rounded-full bg-[#2f80ff]/20 border border-[#38bdf8]/40 px-3.5 py-1 text-sm font-extrabold text-[#bae6fd]">
                    <span>{activeSeries.levelName}</span>
                    <span>•</span>
                    <span>{activeSeries.episodeCount} tập</span>
                  </div>
                  <h2 className="font-display text-3xl lg:text-4xl font-extrabold text-white">
                    {activeSeries.name}
                  </h2>
                  <div className="text-lg text-[#cbd5f5] font-medium">
                    Đã xem hoàn thành:{' '}
                    <strong className="text-[#ff85b8]">
                      {
                        activeSeries.episodes.filter(
                          (ep) => progressStore.episodes[ep.id]?.completed,
                        ).length
                      }
                    </strong>{' '}
                    / {activeSeries.episodeCount} tập
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                {seriesResumeInfo && (
                  <button
                    type="button"
                    {...getItemProps(
                      'series-resume-btn',
                      () =>
                        onPlayEpisode(activeSeries, seriesResumeInfo.episode),
                      'series-actions',
                    )}
                    className={`flex items-center gap-2.5 rounded-2xl bg-gradient-to-r from-[#ff4d8d] to-[#2f80ff] px-7 py-4 text-xl lg:text-2xl font-extrabold text-white shadow-[0_8px_22px_rgba(255,77,141,0.35)] cursor-pointer ${tvFocusClass(
                      isFocused('series-resume-btn'),
                    )}`}
                  >
                    <Play className="h-7 w-7 fill-current" />
                    <span>
                      {seriesResumeInfo.isResume ? 'Xem tiếp' : 'Xem từ đầu'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  {...getItemProps(
                    'series-back-btn',
                    handleBackAction,
                    'series-actions',
                  )}
                  className={`flex items-center gap-2 rounded-2xl bg-[#1c2247] border border-[#93b2ff]/30 px-6 py-4 text-xl font-bold text-white cursor-pointer ${tvFocusClass(
                    isFocused('series-back-btn'),
                  )}`}
                >
                  <ArrowLeft className="h-6 w-6" />
                  <span>Các bộ truyện</span>
                </button>
              </div>
            </div>

            {/* Lưới các tập trong bộ truyện */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {activeSeries.episodes.map((episode, idx) => {
                const focusId = `ep-${episode.id}`;
                const focused = isFocused(focusId);
                const epProg = progressStore.episodes[episode.id];
                const isCompleted = Boolean(epProg?.completed);
                const inProgress =
                  !isCompleted && Boolean(epProg && epProg.currentTime > 5);
                const pct =
                  epProg && epProg.duration > 0
                    ? Math.min(
                        100,
                        Math.round((epProg.currentTime / epProg.duration) * 100),
                      )
                    : 0;

                return (
                  <button
                    key={episode.id}
                    type="button"
                    {...getItemProps(
                      focusId,
                      () => onPlayEpisode(activeSeries, episode),
                      'episodes',
                    )}
                    className={`flex flex-col overflow-hidden rounded-3xl bg-[#151936] border-2 text-left cursor-pointer ${
                      focused
                        ? 'border-yellow-400 bg-[#1c2247]'
                        : isCompleted
                          ? 'border-[#38bdf8]/60'
                          : 'border-[#93b2ff]/20'
                    } ${tvFocusClass(focused)}`}
                  >
                    {/* Thumbnail 16:9 dùng pb-[56.25%] chuẩn Chromium 85 */}
                    <div className="relative w-full pb-[56.25%] overflow-hidden bg-slate-900">
                      <SafeMediaThumb
                        src={episode.thumbUrl}
                        alt={episode.title}
                        fallbackText={episode.title}
                        className="absolute top-0 right-0 bottom-0 left-0 h-full w-full object-cover"
                      />

                      <span className="absolute left-3 top-3 rounded-lg bg-slate-950/85 px-2.5 py-1 text-xs font-extrabold text-sky-300 border border-sky-400/30">
                        Tập {idx + 1}
                      </span>

                      {episode.subtitleUrl && (
                        <span className="absolute left-3 bottom-3 rounded-md bg-slate-950/85 px-2 py-0.5 text-xs font-extrabold text-yellow-300 border border-yellow-400/40">
                          CC
                        </span>
                      )}

                      {isCompleted && (
                        <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-1 text-xs font-extrabold text-slate-950 shadow">
                          <CheckCircle2 className="h-4 w-4" />
                          <span>Đã xem</span>
                        </span>
                      )}

                      {inProgress && epProg && (
                        <span className="absolute right-3 top-3 rounded-full bg-yellow-400 px-2.5 py-1 text-xs font-extrabold text-slate-950 shadow">
                          Xem tiếp {formatDurationSeconds(epProg.currentTime)}
                        </span>
                      )}

                      {focused && (
                        <div className="absolute top-0 right-0 bottom-0 left-0 flex items-center justify-center bg-black/30">
                          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-yellow-400 text-slate-950 shadow-lg">
                            <Play className="h-8 w-8 fill-current ml-1" />
                          </div>
                        </div>
                      )}

                      {inProgress && pct > 0 && (
                        <div className="absolute bottom-0 left-0 right-0 h-2 bg-black/70">
                          <div
                            className="h-full bg-yellow-400"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                    </div>

                    <div className="p-4 lg:p-5 space-y-1.5">
                      <h3 className="text-xl font-bold leading-snug text-white line-clamp-2">
                        {episode.title}
                      </h3>
                      <div className="text-sm text-slate-400 font-medium">
                        {isCompleted
                          ? 'Đã hoàn thành • Nhấn Enter để xem lại'
                          : inProgress
                            ? 'Đang xem dở • Nhấn Enter để tiếp tục'
                            : 'Chưa xem'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        ) : (
          /* TẦNG 2: LƯỚI BỘ TRUYỆN (SERIES) CỦA LEVEL ĐANG CHỌN */
          <section aria-label="Danh sách bộ truyện Little Fox" className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-2xl lg:text-3xl font-extrabold text-white">
                {activeLevel
                  ? `Bộ truyện ${activeLevel.name}`
                  : 'Kho truyện Little Fox'}
              </h2>
              <span className="rounded-full bg-[#2f80ff]/15 border border-[#38bdf8]/35 px-4 py-1.5 text-base font-bold text-[#93c5fd]">
                {activeLevel?.series.length ?? 0} bộ truyện • Nội bộ siêu mượt
              </span>
            </div>

            {!activeLevel || activeLevel.series.length === 0 ? (
              <div className="rounded-3xl bg-[#151936] border border-[#93b2ff]/20 p-10 text-center text-xl text-[#cbd5f5]">
                Chưa có bộ truyện nào trong thư mục cấp độ này.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {activeLevel.series.map((series, idx) => {
                  const focusId = `series-${series.id}`;
                  const focused = isFocused(focusId);
                  const isPinkAccent = idx % 2 === 1;
                  const watchedCount = series.episodes.filter(
                    (ep) => progressStore.episodes[ep.id]?.completed,
                  ).length;
                  const hasResume = Boolean(progressStore.lastBySeries[series.id]);
                  const allWatched =
                    series.episodeCount > 0 && watchedCount >= series.episodeCount;

                  return (
                    <button
                      key={series.id}
                      type="button"
                      {...getItemProps(
                        focusId,
                        () => {
                          onSelectSeriesChange(series.id);
                          onFocusChange?.('series-resume-btn');
                        },
                        'series',
                      )}
                      className={`flex flex-col overflow-hidden rounded-3xl bg-[#151936] border-2 text-left cursor-pointer ${
                        focused
                          ? 'border-yellow-400 bg-[#1c2247]'
                          : 'border-[#93b2ff]/20'
                      } ${tvFocusClass(focused)}`}
                    >
                      {/* Ảnh bìa 16:9 dùng pb-[56.25%] chuẩn Chromium 85 */}
                      <div className="relative w-full pb-[56.25%] overflow-hidden bg-[#0c0e22]">
                        <SafeMediaThumb
                          src={series.coverUrl}
                          alt={series.name}
                          fallbackText={series.name}
                          className="absolute top-0 right-0 bottom-0 left-0 h-full w-full object-cover"
                        />

                        <span
                          className={`absolute left-3 top-3 rounded-full bg-[#0c0e22]/90 px-3 py-1 text-xs font-extrabold border ${
                            isPinkAccent
                              ? 'text-[#ff99c2] border-[#ff4d8d]/50'
                              : 'text-[#bae6fd] border-[#38bdf8]/50'
                          }`}
                        >
                          {series.levelName}
                        </span>

                        <span className="absolute bottom-3 right-3 rounded-lg bg-[#0c0e22]/90 px-3 py-1 text-sm font-extrabold text-white">
                          {series.episodeCount} tập
                        </span>

                        {allWatched ? (
                          <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-emerald-400 px-2.5 py-1 text-xs font-extrabold text-[#0c0e22]">
                            <CheckCircle2 className="h-4 w-4" />
                            <span>Hoàn thành</span>
                          </span>
                        ) : hasResume ? (
                          <span className="absolute right-3 top-3 rounded-full bg-yellow-400 px-2.5 py-1 text-xs font-extrabold text-[#0c0e22]">
                            Đang xem dở
                          </span>
                        ) : null}
                      </div>

                      <div className="p-4 lg:p-5 space-y-2">
                        <h3 className="font-display text-xl lg:text-2xl font-extrabold leading-snug text-white line-clamp-2">
                          {series.name}
                        </h3>
                        <div className="flex items-center justify-between text-base">
                          <span
                            className={`font-bold ${
                              isPinkAccent ? 'text-[#ff85b8]' : 'text-[#7dd3fc]'
                            }`}
                          >
                            Đã xem {watchedCount}/{series.episodeCount} tập
                          </span>
                          <Tv className="h-5 w-5 text-[#6474a8]" />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Footer hướng dẫn SolarCell Remote */}
      <footer className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#0c0e22]/80 border border-[#93b2ff]/15 px-5 py-3 text-sm lg:text-base text-[#a6b4d4]">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <span>
            <kbd className="rounded bg-slate-800 px-2 py-0.5 font-mono text-yellow-300">
              ▲ ▼ ◄ ►
            </kbd>{' '}
            Di chuyển
          </span>
          <span>
            <kbd className="rounded bg-slate-800 px-2 py-0.5 font-mono text-yellow-300">
              OK / Enter
            </kbd>{' '}
            Mở bộ truyện / Phát tập
          </span>
          <span>
            <kbd className="rounded bg-slate-800 px-2 py-0.5 font-mono text-yellow-300">
              Return / Esc
            </kbd>{' '}
            {activeSeries ? 'Quay lại bộ truyện' : 'Thoát (cần PIN)'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-slate-400">
          {!isDemoMode && household.pairing_code && (
            <span>
              Mã TV:{' '}
              <strong className="font-mono text-yellow-300">
                {formatPairingCode(household.pairing_code)}
              </strong>
            </span>
          )}
          <span>Kho nội bộ Ubuntu LAN • H.264/AAC</span>
        </div>
      </footer>
    </div>
  );
}
