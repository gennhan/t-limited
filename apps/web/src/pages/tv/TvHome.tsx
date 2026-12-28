import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  BookOpen,
  CalendarDays,
  Clock,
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
import type { RecentSeriesResumeItem } from '../../lib/libraryProgress';
import type {
  CategoryName,
  HouseholdConfig,
  LibraryLevel,
  VideoItem,
  WhitelistChannel,
} from '../../types/tv';

interface TvHomeProps {
  now: Date;
  household: HouseholdConfig;
  categories: CategoryName[];
  channels: WhitelistChannel[];
  videos: VideoItem[];
  libraryLevels?: LibraryLevel[];
  recentLibraryItem?: RecentSeriesResumeItem | null;
  selectedCategory: CategoryName;
  selectedChannelId: string;
  restoreFocusId?: string;
  feedLoading: boolean;
  feedError: string | null;
  isDemoMode: boolean;
  watchedSeconds: number;
  totalLimitMinutes: number;
  bonusMinutes: number;
  progressPercent: number;
  navEnabled: boolean;
  onSelectCategoryChange: (category: CategoryName) => void;
  onSelectChannelChange: (channelId: string) => void;
  onFocusChange?: (focusId: string) => void;
  onSelectVideo: (video: VideoItem, playlist: VideoItem[]) => void;
  onOpenLibrary: (levelId?: string) => void;
  onResumeLibraryItem?: (item: RecentSeriesResumeItem) => void;
  onOpenTimetable: () => void;
  onRefreshFeed: () => void;
  onTriggerSoftWarn: () => void;
  onTriggerHardLock: () => void;
  showDevControls?: boolean;
  onOpenParentPin: () => void;
  onRequestExit: () => void;
}

function ChannelAvatar({ channel }: { channel: WhitelistChannel }) {
  const [imgFailed, setImgFailed] = useState(false);

  if (channel.avatar_url && !imgFailed) {
    return (
      <img
        src={channel.avatar_url}
        alt={channel.title}
        loading="lazy"
        onError={() => setImgFailed(true)}
        className="h-14 w-14 shrink-0 rounded-2xl object-cover border-2 border-white/25 shadow-md"
      />
    );
  }

  return (
    <div
      className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl font-display text-xl font-extrabold text-white shadow-md"
      style={{
        backgroundImage: `linear-gradient(135deg, ${channel.accentFrom}, ${channel.accentTo})`,
      }}
    >
      {channel.badgeText}
    </div>
  );
}

export function TvHome({
  now,
  household,
  categories,
  channels,
  videos,
  libraryLevels = [],
  recentLibraryItem = null,
  selectedCategory,
  selectedChannelId,
  restoreFocusId,
  feedLoading,
  feedError,
  isDemoMode,
  watchedSeconds,
  totalLimitMinutes,
  bonusMinutes,
  progressPercent,
  navEnabled,
  onSelectCategoryChange,
  onSelectChannelChange,
  onFocusChange,
  onSelectVideo,
  onOpenLibrary,
  onResumeLibraryItem,
  onOpenTimetable,
  onRefreshFeed,
  onTriggerSoftWarn,
  onTriggerHardLock,
  showDevControls = false,
  onOpenParentPin,
  onRequestExit,
}: TvHomeProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  // Reset bộ lọc nếu kênh/danh mục cũ không còn tồn tại sau khi phụ huynh sửa Whitelist
  useEffect(() => {
    if (
      selectedChannelId !== 'all' &&
      !channels.some((c) => c.channel_id === selectedChannelId)
    ) {
      onSelectChannelChange('all');
    }
    if (!categories.includes(selectedCategory)) {
      onSelectCategoryChange('Tất cả');
    }
  }, [
    channels,
    categories,
    selectedChannelId,
    selectedCategory,
    onSelectChannelChange,
    onSelectCategoryChange,
  ]);

  const filteredVideos = useMemo(() => {
    return videos.filter((video) => {
      if (selectedChannelId !== 'all') {
        return video.channelId === selectedChannelId;
      }
      if (selectedCategory !== 'Tất cả') {
        return video.category === selectedCategory;
      }
      return true;
    });
  }, [videos, selectedCategory, selectedChannelId]);

  const channelVideoCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const video of videos) {
      counts.set(video.channelId, (counts.get(video.channelId) ?? 0) + 1);
    }
    return counts;
  }, [videos]);

  const defaultFocusId =
    restoreFocusId ||
    (filteredVideos[0] ? `video-${filteredVideos[0].id}` : 'header-timetable');

  const { isFocused, getItemProps } = useSpatialNav({
    containerRef,
    enabled: navEnabled,
    initialFocusId: defaultFocusId,
    onBack: onRequestExit,
    onFocusChange,
    deps: [
      selectedCategory,
      selectedChannelId,
      filteredVideos.length,
      channels.length,
      feedLoading,
      navEnabled,
    ],
  });

  const handleSelectCategory = (category: CategoryName) => {
    onSelectCategoryChange(category);
    onSelectChannelChange('all');
  };

  const handleSelectChannel = (channelId: string) => {
    onSelectChannelChange(channelId);
    if (channelId === 'all') {
      onSelectCategoryChange('Tất cả');
    } else {
      const matched = channels.find((c) => c.channel_id === channelId);
      if (matched) {
        onSelectCategoryChange(matched.category);
      }
    }
  };

  const progressBarColor =
    progressPercent >= 90
      ? 'bg-gradient-to-r from-rose-500 to-red-500'
      : progressPercent >= 70
        ? 'bg-gradient-to-r from-amber-400 to-[#ff4d8d]'
        : 'bg-gradient-to-r from-[#38bdf8] via-[#6366f1] to-[#ff4d8d]';

  const activeChannel =
    selectedChannelId === 'all'
      ? null
      : channels.find((c) => c.channel_id === selectedChannelId) ?? null;

  // Tự cân lưới hàng kênh (kể cả 6 kênh + 1 nút Tất cả = 7 thẻ nằm gọn 1 hàng không rơi lẻ)
  const totalChannelSlots = channels.length + 1;
  const channelGridClass =
    totalChannelSlots === 7
      ? 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-7'
      : totalChannelSlots <= 5
        ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
        : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6';

  return (
    <div
      ref={containerRef}
      className="min-h-screen flex flex-col justify-between tv-cosmic-bg text-[#f8faff] px-6 py-5 lg:px-10 lg:py-7 gap-6"
    >
      <div className="space-y-6">
        {/* 1. HEADER COSMIC POP: Logo Hồng-Xanh, Đồng hồ, Năng lượng xem, Segmented Switch YouTube | Little Fox & Nút nhanh */}
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-[26px] bg-[#151936]/95 border border-[#93b2ff]/20 px-6 py-4 shadow-xl">
          {/* Trái: Nhận diện KidSafe TV + Gia đình + Đồng hồ */}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#ff4d8d] via-[#8b5cf6] to-[#2f80ff] shadow-[0_8px_22px_rgba(255,77,141,0.35)]">
                <Tv className="h-8 w-8 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display text-2xl lg:text-[26px] font-extrabold tracking-tight text-white leading-none">
                    {household.family_name}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-extrabold ${
                      isDemoMode
                        ? 'bg-amber-500/20 border-amber-400/40 text-amber-300'
                        : 'bg-sky-400/15 border-sky-400/40 text-sky-300'
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {isDemoMode ? 'DEMO' : 'LIVE'}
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

          {/* Giữa: Thanh năng lượng thời gian xem hôm nay */}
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

          {/* Phải: Segmented Mode Switch (YouTube | Little Fox) + Lịch học + Làm mới + PIN */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 rounded-2xl bg-[#0c0e22] border border-[#93b2ff]/25 p-1.5">
              <span
                aria-current="page"
                className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#ff4d8d] to-[#e11d48] px-4 py-2.5 text-base lg:text-lg font-extrabold text-white shadow-[0_6px_16px_rgba(255,77,141,0.35)]"
              >
                <Youtube className="h-5 w-5" />
                <span>YouTube</span>
              </span>

              <button
                type="button"
                {...getItemProps('header-library', () => onOpenLibrary(), 'header')}
                className={`flex items-center gap-2 rounded-xl bg-[#2f80ff]/20 border border-[#38bdf8]/40 px-4 py-2.5 text-base lg:text-lg font-extrabold text-[#bae6fd] cursor-pointer ${tvFocusClass(
                  isFocused('header-library'),
                )}`}
              >
                <BookOpen className="h-5 w-5 text-[#38bdf8]" />
                <span>Little Fox</span>
              </button>
            </div>

            <button
              type="button"
              {...getItemProps('header-timetable', onOpenTimetable, 'header')}
              className={`flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#2563eb] to-[#3b82f6] border border-sky-300/40 px-5 py-3 text-base lg:text-lg font-extrabold text-white cursor-pointer ${tvFocusClass(
                isFocused('header-timetable'),
              )}`}
            >
              <CalendarDays className="h-5 w-5" />
              <span>Thời khóa biểu</span>
            </button>

            <button
              type="button"
              {...getItemProps('header-refresh', onRefreshFeed, 'header')}
              className={`flex items-center gap-2 rounded-2xl bg-[#1c2247] border border-[#93b2ff]/25 px-4 py-3 text-base lg:text-lg font-bold text-[#bae6fd] cursor-pointer ${tvFocusClass(
                isFocused('header-refresh'),
              )}`}
            >
              <RefreshCw
                className={`h-5 w-5 text-[#38bdf8] ${feedLoading ? 'animate-spin' : ''}`}
              />
              <span>Làm mới</span>
            </button>

            {showDevControls && (
              <>
                <button
                  type="button"
                  {...getItemProps('header-test-soft', onTriggerSoftWarn, 'header')}
                  className={`flex items-center gap-1.5 rounded-2xl bg-sky-700/90 border border-sky-400/40 px-4 py-3 text-base font-bold text-white cursor-pointer ${tvFocusClass(
                    isFocused('header-test-soft'),
                  )}`}
                >
                  <BellRing className="h-5 w-5 text-yellow-300" />
                  <span>F2</span>
                </button>

                <button
                  type="button"
                  {...getItemProps('header-test-hard', onTriggerHardLock, 'header')}
                  className={`flex items-center gap-1.5 rounded-2xl bg-red-800/90 border border-red-400/40 px-4 py-3 text-base font-bold text-white cursor-pointer ${tvFocusClass(
                    isFocused('header-test-hard'),
                  )}`}
                >
                  <ShieldAlert className="h-5 w-5 text-yellow-300" />
                  <span>F3</span>
                </button>
              </>
            )}

            <button
              type="button"
              {...getItemProps('header-parent-pin', onOpenParentPin, 'header')}
              className={`flex items-center gap-2 rounded-2xl bg-[#1c2247] border border-[#93b2ff]/25 px-4 py-3 text-base lg:text-lg font-bold text-white cursor-pointer ${tvFocusClass(
                isFocused('header-parent-pin'),
              )}`}
            >
              <KeyRound className="h-5 w-5 text-yellow-300" />
              <span>PIN</span>
            </button>
          </div>
        </header>

        {/* 2. BỘ LỌC DANH MỤC (Tuyệt đối không có ô tìm kiếm tự do) */}
        {channels.length > 0 && (
          <section aria-label="Bộ lọc danh mục" className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              {categories.map((category) => {
                const active =
                  selectedChannelId === 'all' && selectedCategory === category;
                const focusId = `cat-${category}`;
                return (
                  <button
                    key={category}
                    type="button"
                    {...getItemProps(
                      focusId,
                      () => handleSelectCategory(category),
                      'categories',
                    )}
                    className={`rounded-full px-6 py-2.5 text-lg lg:text-xl font-extrabold cursor-pointer border ${
                      active
                        ? 'bg-gradient-to-r from-[#ff4d8d] to-[#2f80ff] text-white border-white/40 shadow-[0_6px_18px_rgba(47,128,255,0.35)]'
                        : 'bg-[#151936] text-[#cbd5f5] border-[#93b2ff]/20'
                    } ${tvFocusClass(isFocused(focusId))}`}
                  >
                    {category}
                  </button>
                );
              })}
            </div>
            <span className="rounded-full bg-[#2f80ff]/15 border border-[#38bdf8]/35 px-4 py-2 text-sm lg:text-base font-bold text-[#93c5fd]">
              {filteredVideos.length} video an toàn • Không Shorts
            </span>
          </section>
        )}

        {/* 3. HÀNG LOGO CÁC KÊNH YOUTUBE WHITELIST — LƯỚI CÂN ĐỐI 7 CỘT KHÔNG RƠI LẺ */}
        {channels.length > 0 && (
          <section aria-label="Kênh đã phê duyệt" className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-2xl lg:text-[26px] font-extrabold text-white">
                Kênh được phụ huynh phê duyệt ({channels.length} kênh)
              </h2>
              {activeChannel && (
                <span className="text-base lg:text-lg text-[#ff85b8] font-bold truncate">
                  {activeChannel.description}
                </span>
              )}
            </div>

            <div className={`grid ${channelGridClass} gap-3.5`}>
              <button
                type="button"
                {...getItemProps(
                  'channel-all',
                  () => handleSelectChannel('all'),
                  'channels',
                )}
                className={`flex flex-col items-center justify-center gap-2 rounded-2xl px-3 py-3.5 text-center border-2 cursor-pointer ${
                  selectedChannelId === 'all'
                    ? 'bg-gradient-to-b from-[#ff4d8d]/25 to-[#2f80ff]/25 border-[#ff7ab0] text-white'
                    : 'bg-[#151936] border-[#93b2ff]/20 text-[#dbe4ff]'
                } ${tvFocusClass(isFocused('channel-all'))}`}
              >
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#ff4d8d] to-[#2f80ff] font-display text-xl font-extrabold text-white shadow-md">
                  ALL
                </div>
                <div className="min-w-0 w-full">
                  <div className="text-base font-extrabold truncate">Tất cả kênh</div>
                  <div className="text-xs lg:text-sm text-[#a6b4d4] font-semibold">
                    {videos.length} video
                  </div>
                </div>
              </button>

              {channels.map((channel) => {
                const active = selectedChannelId === channel.channel_id;
                const focusId = `channel-${channel.channel_id}`;
                const count = channelVideoCounts.get(channel.channel_id) ?? 0;

                return (
                  <button
                    key={channel.id}
                    type="button"
                    {...getItemProps(
                      focusId,
                      () => handleSelectChannel(channel.channel_id),
                      'channels',
                    )}
                    className={`flex flex-col items-center justify-center gap-2 rounded-2xl px-3 py-3.5 text-center border-2 cursor-pointer ${
                      active
                        ? 'bg-gradient-to-b from-[#ff4d8d]/25 to-[#2f80ff]/25 border-[#ff7ab0] text-white'
                        : 'bg-[#151936] border-[#93b2ff]/20 text-[#dbe4ff]'
                    } ${tvFocusClass(isFocused(focusId))}`}
                  >
                    <ChannelAvatar channel={channel} />
                    <div className="min-w-0 w-full">
                      <div className="text-base font-extrabold truncate">
                        {channel.shortName}
                      </div>
                      <div className="text-xs lg:text-sm text-[#a6b4d4] font-semibold truncate">
                        {channel.category} • {count}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* 4. LƯỚI VIDEO 16:9 WHITELIST HOẶC TRẠNG THÁI CHƯA CÓ KÊNH / ĐANG TẢI */}
        <section aria-label="Danh sách video an toàn" className="space-y-4">
          {channels.length === 0 ? (
            <div className="rounded-3xl bg-[#131d33] border-2 border-[#273859] p-10 text-center space-y-5">
              <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-sky-500/20 text-sky-300">
                <Smartphone className="h-11 w-11" />
              </div>
              <h2 className="text-3xl font-extrabold text-white">
                Chưa có kênh YouTube nào trong Whitelist
              </h2>
              <p className="mx-auto max-w-2xl text-xl text-slate-300 leading-relaxed">
                Phụ huynh hãy mở <strong className="text-sky-300">/parent</strong>{' '}
                trên điện thoại (Mã ghép đôi:{' '}
                <strong className="text-yellow-300">
                  {formatPairingCode(household.pairing_code)}
                </strong>
                ), vào mục <strong>Kênh YouTube</strong> và dán link kênh yêu thích
                cho bé. Danh sách video sẽ tự động xuất hiện tại đây!
              </p>
              <button
                type="button"
                {...getItemProps('empty-refresh', onRefreshFeed, 'videos')}
                className={`inline-flex items-center gap-3 rounded-2xl bg-yellow-400 px-8 py-4 text-2xl font-extrabold text-slate-950 cursor-pointer ${tvFocusClass(
                  isFocused('empty-refresh'),
                )}`}
              >
                <RefreshCw className="h-6 w-6" />
                <span>Kiểm tra lại danh sách</span>
              </button>
            </div>
          ) : feedError ? (
            <div className="rounded-3xl bg-amber-950/40 border-2 border-amber-400/50 p-8 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <AlertTriangle className="h-10 w-10 text-amber-300 shrink-0" />
                <div>
                  <div className="text-2xl font-extrabold text-white">
                    Chưa tải được danh sách video từ Edge Worker
                  </div>
                  <div className="text-lg text-amber-100 mt-1">{feedError}</div>
                </div>
              </div>
              <button
                type="button"
                {...getItemProps('error-retry-feed', onRefreshFeed, 'videos')}
                className={`flex items-center gap-2 rounded-2xl bg-yellow-400 px-6 py-3.5 text-xl font-extrabold text-slate-950 cursor-pointer ${tvFocusClass(
                  isFocused('error-retry-feed'),
                )}`}
              >
                <RefreshCw className="h-6 w-6" />
                <span>Thử tải lại</span>
              </button>
            </div>
          ) : feedLoading && videos.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-4 py-16">
              <Loader2 className="h-14 w-14 animate-spin text-yellow-400" />
              <div className="text-2xl font-bold text-slate-200">
                Đang tải video mới nhất từ các kênh Whitelist...
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-4">
                <h2 className="font-display text-2xl lg:text-3xl font-extrabold text-white">
                  {activeChannel
                    ? `Video từ ${activeChannel.title}`
                    : selectedCategory === 'Tất cả'
                      ? 'Video mới nhất hôm nay'
                      : `Danh mục: ${selectedCategory}`}
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {filteredVideos.map((video, idx) => {
                  const focusId = `video-${video.id}`;
                  const focused = isFocused(focusId);
                  const isPinkAccent = idx % 2 === 1;

                  return (
                    <button
                      key={video.id}
                      type="button"
                      {...getItemProps(
                        focusId,
                        () => onSelectVideo(video, filteredVideos),
                        'videos',
                      )}
                      className={`group flex flex-col overflow-hidden rounded-3xl bg-[#151936] border-2 text-left cursor-pointer ${
                        focused
                          ? 'border-yellow-400 bg-[#1c2247]'
                          : 'border-[#93b2ff]/20'
                      } ${tvFocusClass(focused)}`}
                    >
                      <div className="relative w-full pb-[56.25%] overflow-hidden bg-[#0c0e22]">
                        <img
                          src={video.thumbnailUrl}
                          alt={video.title}
                          loading="lazy"
                          className="absolute top-0 right-0 bottom-0 left-0 h-full w-full object-cover"
                        />

                        <span
                          className={`absolute left-3 top-3 rounded-full bg-[#0c0e22]/90 px-3 py-1 text-xs font-extrabold border ${
                            isPinkAccent
                              ? 'text-[#ff99c2] border-[#ff4d8d]/55'
                              : 'text-[#bae6fd] border-[#38bdf8]/55'
                          }`}
                        >
                          {video.category}
                        </span>

                        {video.durationLabel && (
                          <span className="absolute bottom-3 right-3 rounded-lg bg-[#0c0e22]/90 px-2.5 py-1 text-sm font-bold text-white tabular-nums">
                            {video.durationLabel}
                          </span>
                        )}

                        {focused && (
                          <div className="absolute top-0 right-0 bottom-0 left-0 flex items-center justify-center bg-[#0c0e22]/30">
                            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-yellow-400 to-orange-400 text-[#0c0e22] shadow-lg">
                              <Play className="h-8 w-8 fill-current ml-1" />
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-1 flex-col justify-between p-4 lg:p-5 space-y-3">
                        <h3 className="text-xl lg:text-2xl font-bold leading-snug text-white line-clamp-2">
                          {video.title}
                        </h3>
                        <div className="flex items-center justify-between gap-2 text-base">
                          <span
                            className={`font-bold truncate ${
                              isPinkAccent ? 'text-[#ff85b8]' : 'text-[#7dd3fc]'
                            }`}
                          >
                            {video.channelTitle}
                          </span>
                          <span className="shrink-0 text-sm text-[#9aa9cc] font-medium">
                            {video.publishedLabel}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </section>

        {/* 5. THANH TRUY CẬP NHANH KHO LITTLE FOX 5TB (Khi đã kết nối Media Server) */}
        {libraryLevels.length > 0 && (
          <section
            aria-label="Truy cập nhanh Kho truyện Little Fox"
            className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-gradient-to-r from-[#2f80ff]/20 via-[#8b5cf6]/15 to-[#ff4d8d]/20 border border-[#38bdf8]/35 px-6 py-4"
          >
            <div className="flex items-center gap-4 min-w-0">
              <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2f80ff] to-[#38bdf8] text-white shadow-md p-3">
                <BookOpen className="h-7 w-7" />
              </div>
              <div className="min-w-0">
                <div className="font-display text-xl lg:text-2xl font-extrabold text-white truncate">
                  {recentLibraryItem
                    ? `Kho Little Fox — Xem tiếp: ${recentLibraryItem.series.name} (Tập ${recentLibraryItem.episodeIndex + 1}${
                        recentLibraryItem.currentTime > 5
                          ? ` • ${formatDurationSeconds(recentLibraryItem.currentTime)}`
                          : ''
                      })`
                    : 'Kho truyện tiếng Anh Little Fox 5TB (Full HD 1080p)'}
                </div>
                <div className="text-sm lg:text-base text-[#cbd5f5] font-medium">
                  Chọn nhanh cấp độ bên phải hoặc bấm OK để mở kho truyện không quảng cáo
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {recentLibraryItem && onResumeLibraryItem && (
                <button
                  type="button"
                  {...getItemProps(
                    'home-lf-resume',
                    () => onResumeLibraryItem(recentLibraryItem),
                    'littlefox-strip',
                  )}
                  className={`flex items-center gap-2 rounded-2xl bg-yellow-400 px-5 py-2.5 text-base font-extrabold text-[#0c0e22] cursor-pointer ${tvFocusClass(
                    isFocused('home-lf-resume'),
                  )}`}
                >
                  <Play className="h-5 w-5 fill-current" />
                  <span>Xem tiếp ngay</span>
                </button>
              )}

              {libraryLevels.map((lv, idx) => {
                const fid = `home-lf-level-${lv.id}`;
                return (
                  <button
                    key={lv.id}
                    type="button"
                    {...getItemProps(fid, () => onOpenLibrary(lv.id), 'littlefox-strip')}
                    className={`rounded-2xl px-4 py-2.5 text-base font-extrabold cursor-pointer border ${
                      idx === 0
                        ? 'bg-gradient-to-r from-[#2f80ff] to-[#ff4d8d] border-white/30 text-white'
                        : 'bg-[#151936] border-[#93b2ff]/25 text-[#dbeafe]'
                    } ${tvFocusClass(isFocused(fid))}`}
                  >
                    {lv.name} ({lv.seriesCount})
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* Thanh hướng dẫn phím Remote / Bàn phím PC */}
      <footer className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#0c0e22]/80 border border-[#93b2ff]/15 px-5 py-3 text-sm lg:text-base text-[#a6b4d4]">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <span>
            <kbd className="rounded-lg bg-[#1c2247] px-2.5 py-0.5 font-mono text-yellow-300 font-bold">
              ▲ ▼ ◄ ►
            </kbd>{' '}
            Di chuyển
          </span>
          <span>
            <kbd className="rounded-lg bg-[#1c2247] px-2.5 py-0.5 font-mono text-yellow-300 font-bold">
              OK / Enter
            </kbd>{' '}
            Chọn / Phát
          </span>
          <span>
            <kbd className="rounded-lg bg-[#1c2247] px-2.5 py-0.5 font-mono text-yellow-300 font-bold">
              Return / Esc
            </kbd>{' '}
            Quay lại
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[#a6b4d4]">
          {!isDemoMode && household.pairing_code && (
            <span>
              Mã TV:{' '}
              <strong className="font-mono text-yellow-300">
                {formatPairingCode(household.pairing_code)}
              </strong>
            </span>
          )}
          {showDevControls && (
            <>
              <span>
                <kbd className="rounded bg-sky-950 border border-sky-700 px-2 py-0.5 font-mono text-sky-300">
                  F2
                </kbd>{' '}
                Xanh
              </span>
              <span>
                <kbd className="rounded bg-red-950 border border-red-700 px-2 py-0.5 font-mono text-red-300">
                  F3
                </kbd>{' '}
                Đỏ
              </span>
            </>
          )}
          {!showDevControls && (
            <span className="font-semibold text-[#ff85b8]">KidSafe TV • Cosmic Pop</span>
          )}
        </div>
      </footer>
    </div>
  );
}
