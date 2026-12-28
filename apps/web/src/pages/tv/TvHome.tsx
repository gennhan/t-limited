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
} from 'lucide-react';
import {
  formatClockTime,
  formatPairingCode,
  formatVietnameseDate,
  formatWatchedSummary,
} from '../../data/mockData';
import { tvFocusClass, useSpatialNav } from '../../hooks/useSpatialNav';
import type {
  CategoryName,
  HouseholdConfig,
  VideoItem,
  WhitelistChannel,
} from '../../types/tv';

interface TvHomeProps {
  now: Date;
  household: HouseholdConfig;
  categories: CategoryName[];
  channels: WhitelistChannel[];
  videos: VideoItem[];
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
  onOpenLibrary: () => void;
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
        className="h-14 w-14 shrink-0 rounded-full object-cover border-2 border-white/25"
      />
    );
  }

  return (
    <div
      className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-lg font-extrabold text-white shadow-inner"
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
      ? 'bg-red-500'
      : progressPercent >= 70
        ? 'bg-amber-400'
        : 'bg-emerald-400';

  const activeChannel =
    selectedChannelId === 'all'
      ? null
      : channels.find((c) => c.channel_id === selectedChannelId) ?? null;

  return (
    <div
      ref={containerRef}
      className="min-h-screen flex flex-col justify-between bg-[#0b1220] text-white px-6 py-5 lg:px-10 lg:py-7 gap-6"
    >
      <div className="space-y-6">
        {/* 1. HEADER: Tên gia đình, đồng hồ, thanh tiến độ xem, nút Thời khóa biểu & Test cảnh báo */}
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-[#131d33] border border-[#273859] px-6 py-4">
          {/* Trái: Nhận diện KidSafe TV + Gia đình + Đồng hồ */}
          <div className="flex items-center gap-5">
            <div className="flex items-center gap-3">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 shadow-md">
                <Tv className="h-8 w-8 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-2xl font-extrabold tracking-tight text-white">
                    {household.family_name}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                      isDemoMode
                        ? 'bg-amber-500/20 border-amber-400/40 text-amber-300'
                        : 'bg-emerald-500/20 border-emerald-400/35 text-emerald-300'
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {isDemoMode ? 'DEMO' : 'LIVE'}
                  </span>
                </div>
                <div className="text-sm lg:text-base text-slate-300 font-medium">
                  {formatVietnameseDate(now)}
                </div>
              </div>
            </div>

            <div className="hidden sm:flex items-center gap-2 rounded-2xl bg-[#0b1220] border border-[#273859] px-4 py-2">
              <Clock className="h-6 w-6 text-sky-400" />
              <span className="text-3xl font-extrabold tabular-nums tracking-tight text-white">
                {formatClockTime(now)}
              </span>
            </div>
          </div>

          {/* Giữa: Thanh tiến độ thời gian đã xem hôm nay */}
          <div className="flex-1 min-w-[230px] max-w-md rounded-2xl bg-[#0b1220] border border-[#273859] px-4 py-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-sm lg:text-base font-semibold">
              <span className="text-slate-300">Đã xem hôm nay</span>
              <span className="tabular-nums text-white">
                <span className="text-yellow-300 font-extrabold">
                  {formatWatchedSummary(watchedSeconds)}
                </span>{' '}
                / {totalLimitMinutes} phút
                {bonusMinutes > 0 && (
                  <span className="ml-1.5 text-xs text-emerald-400 font-bold">
                    (+{bonusMinutes}p)
                  </span>
                )}
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full transition-all duration-300 ${progressBarColor}`}
                style={{
                  width: `${Math.max(progressPercent, watchedSeconds > 0 ? 3 : 0)}%`,
                }}
              />
            </div>
          </div>

          {/* Phải: Nút Thư viện Little Fox + Thời khóa biểu + Làm mới + Test nhanh + PIN */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              {...getItemProps('header-library', onOpenLibrary, 'header')}
              className={`flex items-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3 text-lg font-extrabold text-white cursor-pointer ${tvFocusClass(
                isFocused('header-library'),
              )}`}
            >
              <BookOpen className="h-5 w-5" />
              <span>Little Fox</span>
            </button>

            <button
              type="button"
              {...getItemProps('header-timetable', onOpenTimetable, 'header')}
              className={`flex items-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3 text-lg font-bold text-white cursor-pointer ${tvFocusClass(
                isFocused('header-timetable'),
              )}`}
            >
              <CalendarDays className="h-5 w-5" />
              <span>Thời khóa biểu</span>
            </button>

            <button
              type="button"
              {...getItemProps('header-refresh', onRefreshFeed, 'header')}
              className={`flex items-center gap-2 rounded-2xl bg-[#1a2742] border border-[#324770] px-4 py-3 text-base lg:text-lg font-bold text-sky-200 cursor-pointer ${tvFocusClass(
                isFocused('header-refresh'),
              )}`}
            >
              <RefreshCw
                className={`h-5 w-5 ${feedLoading ? 'animate-spin' : ''}`}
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
              className={`flex items-center gap-2 rounded-2xl bg-[#1a2742] border border-[#324770] px-4 py-3 text-base lg:text-lg font-bold text-slate-100 cursor-pointer ${tvFocusClass(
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
          <section aria-label="Bộ lọc danh mục" className="space-y-2.5">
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
                    className={`rounded-2xl px-6 py-3 text-xl font-bold cursor-pointer border ${
                      active
                        ? 'bg-sky-500 text-slate-950 border-sky-300'
                        : 'bg-[#131d33] text-slate-200 border-[#273859]'
                    } ${tvFocusClass(isFocused(focusId))}`}
                  >
                    {category}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* 3. HÀNG LOGO CÁC KÊNH YOUTUBE WHITELIST */}
        {channels.length > 0 && (
          <section aria-label="Kênh đã phê duyệt" className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-xl lg:text-2xl font-bold text-slate-200">
                Kênh được phụ huynh phê duyệt ({channels.length} kênh)
              </h2>
              {activeChannel && (
                <span className="text-base lg:text-lg text-sky-300 font-medium truncate">
                  {activeChannel.description}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              <button
                type="button"
                {...getItemProps(
                  'channel-all',
                  () => handleSelectChannel('all'),
                  'channels',
                )}
                className={`flex items-center gap-3.5 rounded-2xl p-3.5 text-left border cursor-pointer ${
                  selectedChannelId === 'all'
                    ? 'bg-sky-500/20 border-sky-400 text-white'
                    : 'bg-[#131d33] border-[#273859] text-slate-200'
                } ${tvFocusClass(isFocused('channel-all'))}`}
              >
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-sky-400 to-blue-600 text-xl font-extrabold text-white">
                  ALL
                </div>
                <div className="min-w-0">
                  <div className="text-lg font-extrabold truncate">Tất cả kênh</div>
                  <div className="text-sm text-slate-300">{videos.length} video</div>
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
                    className={`flex items-center gap-3.5 rounded-2xl p-3.5 text-left border cursor-pointer ${
                      active
                        ? 'bg-sky-500/20 border-sky-400 text-white'
                        : 'bg-[#131d33] border-[#273859] text-slate-200'
                    } ${tvFocusClass(isFocused(focusId))}`}
                  >
                    <ChannelAvatar channel={channel} />
                    <div className="min-w-0">
                      <div className="text-lg font-extrabold truncate">
                        {channel.shortName}
                      </div>
                      <div className="text-sm text-slate-300 truncate">
                        {channel.category} • {count} video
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
                <h2 className="text-2xl lg:text-3xl font-extrabold text-white">
                  {activeChannel
                    ? `Video từ ${activeChannel.title}`
                    : selectedCategory === 'Tất cả'
                      ? 'Video mới nhất hôm nay'
                      : `Danh mục: ${selectedCategory}`}
                </h2>
                <span className="rounded-xl bg-[#131d33] border border-[#273859] px-4 py-1.5 text-base font-semibold text-slate-300">
                  {filteredVideos.length} video an toàn • Không Shorts
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {filteredVideos.map((video) => {
                  const focusId = `video-${video.id}`;
                  const focused = isFocused(focusId);

                  return (
                    <button
                      key={video.id}
                      type="button"
                      {...getItemProps(
                        focusId,
                        () => onSelectVideo(video, filteredVideos),
                        'videos',
                      )}
                      className={`group flex flex-col overflow-hidden rounded-3xl bg-[#131d33] border-2 text-left cursor-pointer ${
                        focused
                          ? 'border-yellow-400 bg-[#1a2742]'
                          : 'border-[#243452]'
                      } ${tvFocusClass(focused)}`}
                    >
                      <div className="relative w-full pb-[56.25%] overflow-hidden bg-slate-900">
                        <img
                          src={video.thumbnailUrl}
                          alt={video.title}
                          loading="lazy"
                          className="absolute top-0 right-0 bottom-0 left-0 h-full w-full object-cover"
                        />

                        <span className="absolute left-3 top-3 rounded-lg bg-slate-950/85 px-2.5 py-1 text-xs font-bold text-sky-300 border border-sky-400/30">
                          {video.category}
                        </span>

                        {video.durationLabel && (
                          <span className="absolute bottom-3 right-3 rounded-lg bg-black/85 px-2.5 py-1 text-sm font-bold text-white tabular-nums">
                            {video.durationLabel}
                          </span>
                        )}

                        {focused && (
                          <div className="absolute top-0 right-0 bottom-0 left-0 flex items-center justify-center bg-black/30">
                            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-yellow-400 text-slate-950 shadow-lg">
                              <Play className="h-8 w-8 fill-current ml-1" />
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-1 flex-col justify-between p-4 lg:p-5 space-y-3">
                        <h3 className="text-xl lg:text-2xl font-bold leading-snug text-white line-clamp-2">
                          {video.title}
                        </h3>
                        <div className="flex items-center justify-between gap-2 text-base text-slate-300">
                          <span className="font-semibold text-sky-300 truncate">
                            {video.channelTitle}
                          </span>
                          <span className="shrink-0 text-sm text-slate-400">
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
      </div>

      {/* Thanh hướng dẫn phím Remote / Bàn phím PC */}
      <footer className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#111a2e] border border-[#22314f] px-5 py-3 text-sm lg:text-base text-slate-300">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <span>
            <kbd className="rounded bg-slate-800 px-2 py-0.5 font-mono text-yellow-300">
              ▲ ▼ ◄ ►
            </kbd>{' '}
            Di chuyển
          </span>
          <span>
            <kbd className="rounded bg-slate-800 px-2 py-0.5 font-mono text-yellow-300">
              Enter
            </kbd>{' '}
            Chọn / Phát
          </span>
          <span>
            <kbd className="rounded bg-slate-800 px-2 py-0.5 font-mono text-yellow-300">
              Esc / Return
            </kbd>{' '}
            Quay lại
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-slate-400">
          {!isDemoMode && household.pairing_code && (
            <span>
              Mã ghép đôi:{' '}
              <strong className="font-mono text-yellow-300">
                {formatPairingCode(household.pairing_code)}
              </strong>
            </span>
          )}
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
        </div>
      </footer>
    </div>
  );
}
