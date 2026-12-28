import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  LogOut,
  PlusCircle,
  RotateCcw,
  ShieldCheck,
  Unlink,
  X,
} from 'lucide-react';
import {
  formatRelativePublished,
  getVietnamDateKey,
  isWithinQuietHours,
  mapChannelRowToUi,
  mergeTimetableRows,
  MOCK_CATEGORIES,
  MOCK_CHANNELS,
  MOCK_HOUSEHOLD,
  MOCK_LITTLE_FOX_LEVELS,
  MOCK_TIMETABLE,
  MOCK_VIDEOS,
} from '../../data/mockData';
import { tvFocusClass, useSpatialNav } from '../../hooks/useSpatialNav';
import { useTvRealtime } from '../../hooks/useTvRealtime';
import { useWatchTimer } from '../../hooks/useWatchTimer';
import { fetchChannelFeedApi, triggerTvPowerOffApi } from '../../lib/api';
import {
  getRecentSeriesItems,
  readLibraryProgress,
  type LibraryProgressStore,
} from '../../lib/libraryProgress';
import {
  fetchMediaLibraryApi,
  MediaApiError,
  triggerLanTvPowerOffApi,
} from '../../lib/mediaApi';
import {
  fetchDailyUsage,
  fetchHouseholdById,
  fetchTimetables,
  fetchWhitelistChannels,
  isSupabaseConfigured,
  updateHousehold,
} from '../../lib/supabase';
import {
  exitTizenApp,
  normalizeTvKey,
  registerTizenKeys,
  setTizenScreenSaver,
  turnOffKioskScreen,
} from '../../lib/tizenKeys';
import type {
  CategoryName,
  HouseholdConfig,
  LibraryEpisode,
  LibraryLevel,
  LibrarySeries,
  TimetableDay,
  TvView,
  VideoItem,
  WhitelistChannel,
} from '../../types/tv';
import { TvHome } from './TvHome';
import { TvLibrary } from './TvLibrary';
import { TvLocalPlayer } from './TvLocalPlayer';
import { TvPairing } from './TvPairing';
import { TvPlayer } from './TvPlayer';
import { TvTimetable } from './TvTimetable';
import { HardLockOverlay } from './overlays/HardLockOverlay';
import { MessageBanner } from './overlays/MessageBanner';
import { PinModal } from './overlays/PinModal';
import { PowerOffOverlay } from './overlays/PowerOffOverlay';
import { SoftWarnOverlay } from './overlays/SoftWarnOverlay';

const HOUSEHOLD_STORAGE_KEY = 'kidsafe_tv_household_id_v1';

type PinPurpose = 'unlock' | 'settings' | 'exit';

export function TvShell() {
  const [now, setNow] = useState<Date>(() => new Date());
  const [householdId, setHouseholdId] = useState<string | null>(() => {
    if (!isSupabaseConfigured) return null;
    return window.localStorage.getItem(HOUSEHOLD_STORAGE_KEY);
  });
  const [demoMode, setDemoMode] = useState<boolean>(false);

  const [household, setHousehold] = useState<HouseholdConfig>(MOCK_HOUSEHOLD);
  const [channels, setChannels] = useState<WhitelistChannel[]>(MOCK_CHANNELS);
  const [videos, setVideos] = useState<VideoItem[]>(MOCK_VIDEOS);
  const [timetable, setTimetable] = useState<TimetableDay[]>(MOCK_TIMETABLE);
  const [bootLoading, setBootLoading] = useState<boolean>(
    Boolean(householdId && isSupabaseConfigured),
  );
  const [feedLoading, setFeedLoading] = useState<boolean>(false);
  const [feedError, setFeedError] = useState<string | null>(null);

  // Kho video Little Fox từ Ubuntu Media Server
  const [libraryLevels, setLibraryLevels] = useState<LibraryLevel[]>([]);
  const [libraryLoading, setLibraryLoading] = useState<boolean>(false);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [selectedLevelId, setSelectedLevelId] = useState<string>('');
  const [selectedSeriesId, setSelectedSeriesId] = useState<string | null>(null);
  const [lastLibraryFocusId, setLastLibraryFocusId] = useState<
    string | undefined
  >(undefined);
  const [libraryProgress, setLibraryProgress] = useState<LibraryProgressStore>(
    () => readLibraryProgress(),
  );
  const [playingSeries, setPlayingSeries] = useState<LibrarySeries | null>(null);
  const [playingEpisode, setPlayingEpisode] = useState<LibraryEpisode | null>(
    null,
  );

  // Quản lý màn hình hiện tại + khôi phục vị trí focus
  const [activeView, setActiveView] = useState<TvView>('home');
  const [timetableReturnView, setTimetableReturnView] = useState<
    'home' | 'library'
  >('home');
  const [homeCategory, setHomeCategory] = useState<CategoryName>('Tất cả');
  const [homeChannelId, setHomeChannelId] = useState<string>('all');
  const [lastHomeFocusId, setLastHomeFocusId] = useState<string | undefined>(
    undefined,
  );
  const [selectedVideo, setSelectedVideo] = useState<VideoItem | null>(null);
  const [currentPlaylist, setCurrentPlaylist] = useState<VideoItem[]>([]);
  const [isPlayerPlaying, setIsPlayerPlaying] = useState(false);

  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinPurpose, setPinPurpose] = useState<PinPurpose>('unlock');
  const [pinInitialDigit, setPinInitialDigit] = useState<string | undefined>(
    undefined,
  );
  const [parentActionsOpen, setParentActionsOpen] = useState(false);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [pageHidden, setPageHidden] = useState<boolean>(
    typeof document !== 'undefined' ? document.hidden : false,
  );
  const [quietBypassUntilMs, setQuietBypassUntilMs] = useState<number>(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // State cho lệnh Realtime từ Phụ huynh: MessageBanner & PowerOffOverlay
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [bannerKey, setBannerKey] = useState<number>(0);
  const [powerOffOpen, setPowerOffOpen] = useState(false);
  const [powerOffCompleted, setPowerOffCompleted] = useState(false);
  const [powerOffStatus, setPowerOffStatus] = useState<string | null>(null);

  const toastTimeoutRef = useRef<number | null>(null);
  const parentMenuRef = useRef<HTMLDivElement>(null);
  const exitConfirmRef = useRef<HTMLDivElement>(null);
  const channelsRef = useRef<WhitelistChannel[]>(channels);
  channelsRef.current = channels;

  const isLiveSupabaseMode = Boolean(
    !demoMode && householdId && isSupabaseConfigured,
  );
  const libraryOnlyMode = Boolean(household.library_only_mode);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimeoutRef.current) {
      window.clearTimeout(toastTimeoutRef.current);
    }
    toastTimeoutRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 4500);
  }, []);

  // Đăng ký phím cứng Remote Samsung trên Tizen TV + lắng nghe Standby/Resume (Autorun Last App)
  useEffect(() => {
    registerTizenKeys();

    const handleVisibility = () => {
      const hidden = document.hidden;
      setPageHidden(hidden);
      if (hidden) {
        setIsPlayerPlaying(false);
      } else {
        setNow(new Date());
        try {
          window.focus();
        } catch {
          // Bỏ qua
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () =>
      document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // Đồng hồ thực mỗi giây
  useEffect(() => {
    const clock = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(clock);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimeoutRef.current) window.clearTimeout(toastTimeoutRef.current);
    };
  }, []);

  // Chế độ "Chỉ cho xem Thư viện" -> khóa cứng khỏi YouTube, tự chuyển thẳng vào Little Fox
  useEffect(() => {
    if (libraryOnlyMode && (activeView === 'home' || activeView === 'player')) {
      setIsPlayerPlaying(false);
      setActiveView('library');
    }
  }, [libraryOnlyMode, activeView]);

  const currentPlayingTitle =
    activeView === 'player'
      ? selectedVideo?.title ?? ''
      : activeView === 'local-player' && playingSeries && playingEpisode
        ? `[Little Fox] ${playingSeries.name} — ${playingEpisode.title}`
        : '';

  const isActivelyPlayingVideo =
    (activeView === 'player' || activeView === 'local-player') &&
    isPlayerPlaying &&
    !pageHidden &&
    !pinModalOpen &&
    !parentActionsOpen &&
    !exitConfirmOpen &&
    !powerOffOpen;

  // Bộ đếm giờ chung cho CẢ YouTube Player và HTML5 Local Player (Little Fox)
  const timer = useWatchTimer({
    householdId: isLiveSupabaseMode ? householdId : null,
    dailyLimitMinutes: household.daily_limit_minutes,
    softWarnIntervalMinutes: household.soft_warn_interval_minutes,
    isVideoPlaying: isActivelyPlayingVideo,
    currentVideoTitle: currentPlayingTitle,
  });

  const {
    hardLockOpen: timerHardLockOpen,
    hardLockReason: timerHardLockReason,
    triggerSoftWarn: timerTriggerSoftWarn,
    triggerHardLock: timerTriggerHardLock,
    unlockHardLock: timerUnlockHardLock,
  } = timer;

  // Heartbeat trạng thái TV Online mỗi 60s khi TV đang mở (kể cả lúc chỉ duyệt Home/Library)
  useEffect(() => {
    if (!isLiveSupabaseMode || !householdId || pageHidden) return;

    const pingOnline = () => {
      void updateHousehold(householdId, {
        last_active_at: new Date().toISOString(),
      }).catch(() => undefined);
    };

    pingOnline();
    const id = window.setInterval(pingOnline, 60_000);
    return () => window.clearInterval(id);
  }, [isLiveSupabaseMode, householdId, pageHidden]);

  // Quản lý Screen Saver Samsung QLED Q60B: tắt khi video đang phát, bật lại khi dừng/khóa
  useEffect(() => {
    const keepAwake =
      isActivelyPlayingVideo && !timer.softWarnOpen && !timerHardLockOpen;
    setTizenScreenSaver(!keepAwake);
    return () => {
      setTizenScreenSaver(true);
    };
  }, [isActivelyPlayingVideo, timer.softWarnOpen, timerHardLockOpen]);

  // Kiểm tra Khung giờ cấm xem tự động (Giờ ngủ / Giờ học) mỗi giây
  const inQuietHoursNow = isWithinQuietHours(
    now,
    household.quiet_hours_enabled,
    household.quiet_start_time,
    household.quiet_end_time,
  );

  useEffect(() => {
    if (!demoMode && !householdId) return;
    const isBypassed = Date.now() < quietBypassUntilMs;

    if (inQuietHoursNow && !isBypassed) {
      if (!timerHardLockOpen) {
        setPinModalOpen(false);
        setParentActionsOpen(false);
        setExitConfirmOpen(false);
        timerTriggerHardLock('quiet');
      }
    } else if (
      !inQuietHoursNow &&
      timerHardLockOpen &&
      timerHardLockReason === 'quiet'
    ) {
      timerUnlockHardLock();
    }
  }, [
    demoMode,
    householdId,
    inQuietHoursNow,
    quietBypassUntilMs,
    timerHardLockOpen,
    timerHardLockReason,
    timerTriggerHardLock,
    timerUnlockHardLock,
  ]);

  // Tải kho video Little Fox từ Ubuntu Media Server
  const loadLocalLibrary = useCallback(
    async (serverUrl: string, serverToken: string) => {
      const cleanedUrl = serverUrl.trim();
      const cleanedToken = serverToken.trim();
      if (!cleanedUrl) {
        setLibraryLevels([]);
        setLibraryError(null);
        setLibraryLoading(false);
        return;
      }

      if (
        !cleanedToken &&
        !cleanedUrl.includes('localhost') &&
        !cleanedUrl.includes('127.0.0.1')
      ) {
        setLibraryLevels([]);
        setLibraryError(
          'Chưa nhập MEDIA_TOKEN — vào trang Phụ huynh → Cài đặt → Thư viện Video nội bộ để nhập Token.',
        );
        setLibraryLoading(false);
        return;
      }

      setLibraryLoading(true);
      setLibraryError(null);
      try {
        const lib = await fetchMediaLibraryApi(cleanedUrl, cleanedToken);
        setLibraryLevels(lib.levels);
        setSelectedLevelId((prev) => {
          if (prev && lib.levels.some((l) => l.id === prev)) return prev;
          return lib.levels[0]?.id ?? '';
        });
      } catch (error) {
        if (error instanceof MediaApiError && error.status === 401) {
          setLibraryError(
            'Chưa nhập hoặc sai MEDIA_TOKEN — vào trang Phụ huynh → Cài đặt → Thư viện Video nội bộ để điền Token.',
          );
        } else {
          setLibraryError(
            error instanceof Error
              ? error.message
              : 'Không tải được thư viện video từ Ubuntu Media Server.',
          );
        }
      } finally {
        setLibraryLoading(false);
      }
    },
    [],
  );

  // Tự tải lại thư viện khi media_server_url hoặc media_server_token thay đổi qua Realtime
  useEffect(() => {
    if (demoMode) return;
    const url = (household.media_server_url ?? '').trim();
    const token = (household.media_server_token ?? '').trim();
    if (!url) {
      setLibraryLevels([]);
      setLibraryError(null);
      return;
    }
    void loadLocalLibrary(url, token);
  }, [
    demoMode,
    household.media_server_url,
    household.media_server_token,
    loadLocalLibrary,
  ]);

  // Tải feed video từ Cloudflare Worker /api/feed dựa trên danh sách kênh Whitelist
  const loadFeedForChannels = useCallback(
    async (activeChannels: WhitelistChannel[]) => {
      const ids = activeChannels.map((c) => c.channel_id).filter(Boolean);
      if (ids.length === 0) {
        setVideos([]);
        setFeedError(null);
        setFeedLoading(false);
        return;
      }

      setFeedLoading(true);
      setFeedError(null);

      try {
        const feed = await fetchChannelFeedApi(ids);
        const channelById = new Map(
          activeChannels.map((c) => [c.channel_id, c]),
        );

        const mapped: VideoItem[] = feed.videos.map((item) => {
          const ch = channelById.get(item.channelId);
          return {
            id: item.videoId,
            channelId: item.channelId,
            channelTitle: ch?.title || item.channelTitle,
            category: ch?.category || 'Tổng hợp',
            title: item.title,
            durationLabel: '',
            publishedLabel: formatRelativePublished(item.publishedAt),
            publishedAt: item.publishedAt,
            thumbnailUrl: item.thumbnail,
          };
        });

        setVideos(mapped);
      } catch (error) {
        setFeedError(
          error instanceof Error
            ? error.message
            : 'Không kết nối được Cloudflare Worker (/api/feed).',
        );
      } finally {
        setFeedLoading(false);
      }
    },
    [],
  );

  const reloadChannelsAndFeed = useCallback(
    async (hid: string) => {
      const rows = await fetchWhitelistChannels(hid, true);
      const uiChannels = rows.map((row, idx) => mapChannelRowToUi(row, idx));
      setChannels(uiChannels);
      await loadFeedForChannels(uiChannels);
    },
    [loadFeedForChannels],
  );

  const reloadTimetable = useCallback(async (hid: string) => {
    const rows = await fetchTimetables(hid);
    setTimetable(mergeTimetableRows(rows));
  }, []);

  // Tải toàn bộ dữ liệu thật của hộ gia đình khi đã ghép đôi
  useEffect(() => {
    if (demoMode) {
      setHousehold({
        ...MOCK_HOUSEHOLD,
        media_server_url: 'http://localhost:3456',
      });
      setChannels(MOCK_CHANNELS);
      setVideos(MOCK_VIDEOS);
      setTimetable(MOCK_TIMETABLE);
      setLibraryLevels(MOCK_LITTLE_FOX_LEVELS);
      setSelectedLevelId(MOCK_LITTLE_FOX_LEVELS[0]?.id ?? '');
      setLibraryError(null);
      setFeedError(null);
      setBootLoading(false);
      return;
    }

    if (!householdId || !isSupabaseConfigured) {
      setBootLoading(false);
      return;
    }

    let cancelled = false;
    setBootLoading(true);

    (async () => {
      try {
        const found = await fetchHouseholdById(householdId);
        if (cancelled) return;

        if (!found) {
          window.localStorage.removeItem(HOUSEHOLD_STORAGE_KEY);
          setHouseholdId(null);
          setBootLoading(false);
          return;
        }

        setHousehold(found);
        if (found.library_only_mode) {
          setActiveView('library');
        }

        const [usageRow, channelRows, ttRows] = await Promise.all([
          fetchDailyUsage(householdId, getVietnamDateKey()),
          fetchWhitelistChannels(householdId, true),
          fetchTimetables(householdId),
        ]);

        if (cancelled) return;

        if (usageRow) {
          timer.syncUsageFromServer(
            usageRow.usage_date,
            usageRow.watched_seconds,
            usageRow.bonus_minutes,
          );
        }

        const uiChannels = channelRows.map((row, idx) =>
          mapChannelRowToUi(row, idx),
        );
        setChannels(uiChannels);
        setTimetable(mergeTimetableRows(ttRows));
        setBootLoading(false);

        if (!found.library_only_mode) {
          await loadFeedForChannels(uiChannels);
        }
      } catch (error) {
        if (cancelled) return;
        setFeedError(
          error instanceof Error
            ? error.message
            : 'Lỗi tải dữ liệu gia đình từ Supabase.',
        );
        setBootLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [householdId, demoMode]);

  // Thứ tự ưu tiên tắt nguồn TV thông minh cho đa gia đình:
  // 1) Android TV Kiosk / Fully Kiosk (tắt màn hình + HDMI-CEC tắt TV ngay không cần Server)
  // 2) Ubuntu Media Server LAN (chỉ khi dùng Admin MEDIA_TOKEN; nếu gặp 403 Viewer Token thì tự bỏ qua sang bước 3)
  // 3) Cloudflare Worker SmartThings Cloud (hỗ trợ SmartThings PAT riêng từng hộ gia đình)
  const executePowerOffCommand = useCallback(async () => {
    setPowerOffCompleted(true);

    if (turnOffKioskScreen()) {
      setPowerOffStatus(
        'Đã đưa thiết bị Android TV Kiosk về chế độ ngủ (HDMI-CEC sẽ tự tắt TV).',
      );
      return;
    }

    const mediaUrl = (household.media_server_url ?? '').trim();
    const mediaToken = (household.media_server_token ?? '').trim();

    if (mediaUrl && mediaToken) {
      try {
        const lanRes = await triggerLanTvPowerOffApi(mediaUrl, mediaToken);
        setPowerOffStatus(
          lanRes.message ||
            'Đã gửi lệnh tắt nguồn (KEY_POWER) tới Samsung TV qua mạng LAN thành công.',
        );
        return;
      } catch (error) {
        // Nếu là 401/403 (thiếu quyền Admin hoặc nhà anh em dùng MEDIA_VIEWER_TOKEN) -> rơi xuống SmartThings / chế độ khóa đen
        const isAuthFallback =
          error instanceof MediaApiError &&
          (error.status === 401 || error.status === 403);
        if (!isAuthFallback && !household.smartthings_device_id) {
          setPowerOffStatus(
            error instanceof Error
              ? `Lỗi tắt TV qua LAN (${mediaUrl}): ${error.message}`
              : 'Không gửi được lệnh tắt TV qua LAN.',
          );
          return;
        }
      }
    }

    try {
      const res = await triggerTvPowerOffApi({
        deviceId: household.smartthings_device_id,
        householdPin: household.pin_code,
        smartthingsPat: household.smartthings_pat,
      });
      setPowerOffStatus(
        res.message ||
          (res.simulated
            ? 'TV đang ở chế độ khóa đen toàn màn hình (chưa cấu hình tắt nguồn phần cứng SmartThings/LAN).'
            : 'Đã gửi lệnh tắt nguồn TV Samsung qua SmartThings thành công.'),
      );
    } catch (error) {
      setPowerOffStatus(
        error instanceof Error
          ? `Không gửi được lệnh tắt TV: ${error.message}`
          : 'Không gửi được lệnh tắt TV tới Worker.',
      );
    }
  }, [
    household.media_server_url,
    household.media_server_token,
    household.smartthings_device_id,
    household.smartthings_pat,
    household.pin_code,
  ]);

  // Lắng nghe lệnh Realtime & thay đổi cấu hình từ trang Phụ huynh (/parent)
  useTvRealtime({
    householdId: isLiveSupabaseMode ? householdId : null,
    enabled: isLiveSupabaseMode && !bootLoading,
    onMessage: (text) => {
      setBannerMessage(text);
      setBannerKey((prev) => prev + 1);
    },
    onLockNow: () => {
      setPinModalOpen(false);
      setParentActionsOpen(false);
      setExitConfirmOpen(false);
      timer.triggerHardLock('remote');
    },
    onUnlock: () => {
      setPowerOffOpen(false);
      setPowerOffCompleted(false);
      setPowerOffStatus(null);
      if (inQuietHoursNow) {
        setQuietBypassUntilMs(Date.now() + 15 * 60_000);
      }
      if (timer.isLimitReached) {
        void timer.grantBonusMinutes(15, true);
        showToast('Phụ huynh đã mở khóa & gia hạn thêm +15 phút xem TV!');
      } else {
        timerUnlockHardLock();
        showToast('Phụ huynh đã mở khóa TV từ xa!');
      }
    },
    onAddBonus: (minutes) => {
      setPowerOffOpen(false);
      setPowerOffCompleted(false);
      setPowerOffStatus(null);
      if (inQuietHoursNow) {
        setQuietBypassUntilMs(Date.now() + minutes * 60_000);
      }
      if (householdId) {
        void fetchDailyUsage(householdId, getVietnamDateKey()).then((row) => {
          if (row) {
            timer.syncUsageFromServer(
              row.usage_date,
              row.watched_seconds,
              row.bonus_minutes,
            );
          }
          timer.unlockHardLock();
        });
      }
      showToast(`Phụ huynh vừa cộng thêm +${minutes} phút xem TV!`);
    },
    onPowerOff: () => {
      setPinModalOpen(false);
      setParentActionsOpen(false);
      setExitConfirmOpen(false);
      setPowerOffCompleted(false);
      setPowerOffStatus(null);
      setPowerOffOpen(true);
    },
    onRefreshFeed: () => {
      if (householdId) {
        void reloadChannelsAndFeed(householdId);
      }
      if (household.media_server_url) {
        void loadLocalLibrary(
          household.media_server_url,
          household.media_server_token ?? '',
        );
      }
    },
    onHouseholdUpdated: (updated) => {
      setHousehold(updated);
    },
    onChannelsChanged: () => {
      if (householdId) {
        void reloadChannelsAndFeed(householdId);
      }
    },
    onUsageChanged: (usageRow) => {
      timer.syncUsageFromServer(
        usageRow.usage_date,
        usageRow.watched_seconds,
        usageRow.bonus_minutes,
      );
    },
    onTimetablesChanged: () => {
      if (householdId) {
        void reloadTimetable(householdId);
      }
    },
  });

  // Chỉ hiện nút kiểm thử F2/F3 khi chạy DEV cục bộ hoặc mở rõ ?dev=1 trên URL
  const showDevControls = useMemo(() => {
    if (import.meta.env.DEV) return true;
    try {
      return new URLSearchParams(window.location.search).get('dev') === '1';
    } catch {
      return false;
    }
  }, []);

  // Bẫy chống thoát khỏi /tv bằng nút Back trình duyệt (window.history.back() / Alt+Left)
  // & chặn chuột phải / nhấn giữ mở menu ngữ cảnh (ContextMenu -> Back / View Source / Web Search)
  useEffect(() => {
    try {
      window.history.pushState({ kidsafeTvGuard: true }, '', window.location.href);
    } catch {
      // Bỏ qua nếu môi trường giới hạn History API
    }

    const handlePopState = () => {
      try {
        window.history.pushState({ kidsafeTvGuard: true }, '', window.location.href);
      } catch {
        // Bỏ qua
      }
      if (!timerHardLockOpen && !powerOffOpen && !pinModalOpen) {
        setExitConfirmOpen(true);
      }
    };

    const handleContextMenu = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('contextmenu', handleContextMenu, true);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('contextmenu', handleContextMenu, true);
    };
  }, [timerHardLockOpen, powerOffOpen, pinModalOpen]);

  // Phím tắt dev toàn cục: F2 (màn hình xanh) & F3 (màn hình đỏ) — tuyệt đối không đè lên Khóa đỏ đang bật
  useEffect(() => {
    if (!demoMode && !householdId) return;

    const handleGlobalDevKeys = (event: KeyboardEvent) => {
      const { action } = normalizeTvKey(event);

      if (action === 'DEV_SOFT_WARN') {
        event.preventDefault();
        event.stopPropagation();
        if (
          !timerHardLockOpen &&
          !pinModalOpen &&
          !powerOffOpen &&
          !exitConfirmOpen
        ) {
          timerTriggerSoftWarn();
        }
        return;
      }

      if (action === 'DEV_HARD_LOCK') {
        event.preventDefault();
        event.stopPropagation();
        if (timerHardLockOpen || powerOffOpen) {
          return;
        }
        setPinModalOpen(false);
        setParentActionsOpen(false);
        setExitConfirmOpen(false);
        timerTriggerHardLock('dev');
      }
    };

    window.addEventListener('keydown', handleGlobalDevKeys, true);
    return () => window.removeEventListener('keydown', handleGlobalDevKeys, true);
  }, [
    demoMode,
    householdId,
    timerHardLockOpen,
    timerTriggerSoftWarn,
    timerTriggerHardLock,
    pinModalOpen,
    powerOffOpen,
    exitConfirmOpen,
  ]);

  const handlePaired = useCallback((pairedHousehold: HouseholdConfig) => {
    window.localStorage.setItem(HOUSEHOLD_STORAGE_KEY, pairedHousehold.id);
    setDemoMode(false);
    setHousehold(pairedHousehold);
    setHouseholdId(pairedHousehold.id);
    if (pairedHousehold.library_only_mode) {
      setActiveView('library');
    }
  }, []);

  const handleUnpairTv = useCallback(() => {
    window.localStorage.removeItem(HOUSEHOLD_STORAGE_KEY);
    setParentActionsOpen(false);
    setDemoMode(false);
    setHouseholdId(null);
    setActiveView('home');
    setSelectedVideo(null);
    setPlayingSeries(null);
    setPlayingEpisode(null);
  }, []);

  const handleSelectVideo = useCallback(
    (video: VideoItem, playlist: VideoItem[]) => {
      if (timer.isLimitReached) {
        timer.triggerHardLock('limit');
        return;
      }
      setLastHomeFocusId(`video-${video.id}`);
      setSelectedVideo(video);
      setCurrentPlaylist(playlist.length > 0 ? playlist : videos);
      setActiveView('player');

      if (isLiveSupabaseMode && householdId) {
        void updateHousehold(householdId, {
          current_video_title: video.title,
          last_active_at: new Date().toISOString(),
        }).catch(() => undefined);
      }
    },
    [timer, videos, isLiveSupabaseMode, householdId],
  );

  const handleSelectNextVideo = useCallback(
    (nextVideo: VideoItem) => {
      setLastHomeFocusId(`video-${nextVideo.id}`);
      setSelectedVideo(nextVideo);
      if (isLiveSupabaseMode && householdId) {
        void updateHousehold(householdId, {
          current_video_title: nextVideo.title,
          last_active_at: new Date().toISOString(),
        }).catch(() => undefined);
      }
    },
    [isLiveSupabaseMode, householdId],
  );

  const handleExitPlayer = useCallback(() => {
    setIsPlayerPlaying(false);
    setActiveView(libraryOnlyMode ? 'library' : 'home');
    if (isLiveSupabaseMode && householdId) {
      void updateHousehold(householdId, {
        current_video_title: '',
        last_active_at: new Date().toISOString(),
      }).catch(() => undefined);
    }
  }, [libraryOnlyMode, isLiveSupabaseMode, householdId]);

  const handlePlayLocalEpisode = useCallback(
    (series: LibrarySeries, episode: LibraryEpisode) => {
      if (timer.isLimitReached) {
        timer.triggerHardLock('limit');
        return;
      }
      setLastLibraryFocusId(`ep-${episode.id}`);
      setSelectedSeriesId(series.id);
      setPlayingSeries(series);
      setPlayingEpisode(episode);
      setActiveView('local-player');

      if (isLiveSupabaseMode && householdId) {
        void updateHousehold(householdId, {
          current_video_title: `[Little Fox] ${series.name} — ${episode.title}`,
          last_active_at: new Date().toISOString(),
        }).catch(() => undefined);
      }
    },
    [timer, isLiveSupabaseMode, householdId],
  );

  const handleSelectNextLocalEpisode = useCallback(
    (nextEpisode: LibraryEpisode) => {
      setLastLibraryFocusId(`ep-${nextEpisode.id}`);
      setPlayingEpisode(nextEpisode);
      if (isLiveSupabaseMode && householdId && playingSeries) {
        void updateHousehold(householdId, {
          current_video_title: `[Little Fox] ${playingSeries.name} — ${nextEpisode.title}`,
          last_active_at: new Date().toISOString(),
        }).catch(() => undefined);
      }
    },
    [isLiveSupabaseMode, householdId, playingSeries],
  );

  const handleExitLocalPlayer = useCallback(() => {
    setIsPlayerPlaying(false);
    setActiveView('library');
    if (isLiveSupabaseMode && householdId) {
      void updateHousehold(householdId, {
        current_video_title: '',
        last_active_at: new Date().toISOString(),
      }).catch(() => undefined);
    }
  }, [isLiveSupabaseMode, householdId]);

  const handleRequestPinFromLock = useCallback((initialDigit?: string) => {
    setPinPurpose('unlock');
    setPinInitialDigit(initialDigit);
    setPinModalOpen(true);
  }, []);

  const handleOpenParentPin = useCallback(() => {
    setPinPurpose('settings');
    setPinInitialDigit(undefined);
    setPinModalOpen(true);
  }, []);

  const handlePinSuccess = useCallback(() => {
    setPinModalOpen(false);
    setPinInitialDigit(undefined);

    if (pinPurpose === 'unlock') {
      setPowerOffOpen(false);
      setPowerOffCompleted(false);
      setPowerOffStatus(null);
      if (inQuietHoursNow) {
        setQuietBypassUntilMs(Date.now() + 15 * 60_000);
      }
      void timer.grantBonusMinutes(15, true);
      showToast(
        inQuietHoursNow
          ? 'Đã mở khóa tạm thời 15 phút trong khung giờ cấm xem!'
          : 'Đã mở khóa thành công! Gia hạn thêm +15 phút xem TV.',
      );
    } else if (pinPurpose === 'exit') {
      setExitConfirmOpen(false);
      const exited = exitTizenApp();
      if (!exited) {
        showToast(
          'Đã xác thực PIN phụ huynh — Trên TV Samsung sẽ thoát ứng dụng về màn hình chính.',
        );
      }
    } else {
      setParentActionsOpen(true);
    }
  }, [pinPurpose, inQuietHoursNow, timer, showToast]);

  const handlePinClose = useCallback(() => {
    setPinModalOpen(false);
    setPinInitialDigit(undefined);
  }, []);

  const categories = useMemo(() => {
    if (demoMode) return MOCK_CATEGORIES;
    const set = new Set<string>(['Tất cả']);
    for (const ch of channels) {
      if (ch.category) set.add(ch.category);
    }
    return Array.from(set);
  }, [demoMode, channels]);

  const parentMenuNav = useSpatialNav({
    containerRef: parentMenuRef,
    enabled:
      parentActionsOpen &&
      !pinModalOpen &&
      !timer.hardLockOpen &&
      !powerOffOpen,
    initialFocusId: 'parent-add-15',
    onBack: () => setParentActionsOpen(false),
    deps: [parentActionsOpen],
  });

  const exitConfirmNav = useSpatialNav({
    containerRef: exitConfirmRef,
    enabled:
      exitConfirmOpen &&
      !pinModalOpen &&
      !timer.hardLockOpen &&
      !powerOffOpen,
    initialFocusId: 'exit-guard-stay',
    onBack: () => setExitConfirmOpen(false),
    deps: [exitConfirmOpen],
  });

  const recentLibraryItem = useMemo(
    () => getRecentSeriesItems(libraryLevels, libraryProgress, 1)[0] ?? null,
    [libraryLevels, libraryProgress],
  );

  // 1. Chưa ghép đôi & chưa chọn Demo -> màn hình TvPairing (Mã 6 số + QR SVG)
  if (!demoMode && !householdId) {
    return (
      <TvPairing
        onPaired={handlePaired}
        onUseDemoMode={() => setDemoMode(true)}
      />
    );
  }

  // 2. Đang tải cấu hình gia đình từ Supabase lần đầu
  if (bootLoading) {
    return (
      <div className="min-h-screen tv-cosmic-bg text-white flex flex-col items-center justify-center gap-5">
        <Loader2 className="h-16 w-16 animate-spin text-[#ff4d8d]" />
        <div className="font-display text-2xl font-extrabold text-slate-100">
          Đang đồng bộ dữ liệu gia đình từ Supabase...
        </div>
      </div>
    );
  }

  const hasAnyOverlayOpen =
    pageHidden ||
    timer.softWarnOpen ||
    timer.hardLockOpen ||
    powerOffOpen ||
    pinModalOpen ||
    parentActionsOpen ||
    exitConfirmOpen;

  return (
    <div className="relative min-h-screen bg-[#0c0e22] text-white select-none">
      {/* Banner tin nhắn Realtime từ điện thoại Phụ huynh */}
      <MessageBanner
        message={bannerMessage}
        messageKey={bannerKey}
        onDismiss={() => {
          setBannerMessage(null);
          try {
            window.focus();
          } catch {
            // Bỏ qua
          }
        }}
      />

      {/* Toast xác nhận cục bộ */}
      {toastMessage && (
        <div className="fixed left-1/2 bottom-6 z-[70] -translate-x-1/2 flex items-center gap-3 rounded-2xl bg-gradient-to-r from-[#2563eb] to-[#ff4d8d] border-2 border-white/40 px-6 py-3.5 text-xl font-extrabold text-white shadow-2xl">
          <CheckCircle2 className="h-7 w-7 shrink-0 text-yellow-300" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* MÀN HÌNH YOUTUBE WHITELIST (ẩn hoàn toàn khi library_only_mode === true) */}
      {activeView === 'home' && !libraryOnlyMode && (
        <TvHome
          now={now}
          household={household}
          categories={categories}
          channels={channels}
          videos={videos}
          libraryLevels={libraryLevels}
          recentLibraryItem={recentLibraryItem}
          selectedCategory={homeCategory}
          selectedChannelId={homeChannelId}
          restoreFocusId={lastHomeFocusId}
          feedLoading={feedLoading}
          feedError={feedError}
          isDemoMode={demoMode}
          watchedSeconds={timer.watchedSeconds}
          totalLimitMinutes={timer.totalLimitMinutes}
          bonusMinutes={timer.bonusMinutes}
          progressPercent={timer.progressPercent}
          navEnabled={!hasAnyOverlayOpen}
          onSelectCategoryChange={setHomeCategory}
          onSelectChannelChange={setHomeChannelId}
          onFocusChange={setLastHomeFocusId}
          onSelectVideo={handleSelectVideo}
          onOpenLibrary={(levelId?: string) => {
            setLastHomeFocusId('header-library');
            if (levelId) {
              setSelectedLevelId(levelId);
              setSelectedSeriesId(null);
            }
            setActiveView('library');
          }}
          onResumeLibraryItem={(item) => {
            setLastHomeFocusId('home-lf-resume');
            handlePlayLocalEpisode(item.series, item.episode);
          }}
          onOpenTimetable={() => {
            setLastHomeFocusId('header-timetable');
            setTimetableReturnView('home');
            setActiveView('timetable');
          }}
          onRefreshFeed={() => {
            if (isLiveSupabaseMode && householdId) {
              void reloadChannelsAndFeed(householdId);
            } else {
              void loadFeedForChannels(channelsRef.current);
            }
          }}
          onTriggerSoftWarn={timer.triggerSoftWarn}
          onTriggerHardLock={() => timer.triggerHardLock('dev')}
          showDevControls={showDevControls}
          onOpenParentPin={handleOpenParentPin}
          onRequestExit={() => setExitConfirmOpen(true)}
        />
      )}

      {/* MÀN HÌNH THƯ VIỆN LITTLE FOX (3 CẤP: LEVEL -> SERIES -> EPISODES) */}
      {activeView === 'library' && (
        <TvLibrary
          now={now}
          household={household}
          levels={libraryLevels}
          selectedLevelId={selectedLevelId}
          selectedSeriesId={selectedSeriesId}
          restoreFocusId={lastLibraryFocusId}
          progressStore={libraryProgress}
          libraryLoading={libraryLoading}
          libraryError={libraryError}
          libraryOnlyMode={libraryOnlyMode}
          isDemoMode={demoMode}
          watchedSeconds={timer.watchedSeconds}
          totalLimitMinutes={timer.totalLimitMinutes}
          bonusMinutes={timer.bonusMinutes}
          progressPercent={timer.progressPercent}
          navEnabled={!hasAnyOverlayOpen}
          onSelectLevelChange={setSelectedLevelId}
          onSelectSeriesChange={setSelectedSeriesId}
          onFocusChange={setLastLibraryFocusId}
          onPlayEpisode={handlePlayLocalEpisode}
          onSwitchToYouTube={() => {
            if (!libraryOnlyMode) {
              setActiveView('home');
            }
          }}
          onOpenTimetable={() => {
            setLastLibraryFocusId('lib-header-timetable');
            setTimetableReturnView('library');
            setActiveView('timetable');
          }}
          onRefreshLibrary={() => {
            if (demoMode) {
              setLibraryLevels(MOCK_LITTLE_FOX_LEVELS);
              showToast('Đang dùng dữ liệu mẫu Little Fox (Level 2 – Level 5).');
              return;
            }
            void loadLocalLibrary(
              household.media_server_url ?? '',
              household.media_server_token ?? '',
            );
          }}
          onTriggerSoftWarn={timer.triggerSoftWarn}
          onTriggerHardLock={() => timer.triggerHardLock('dev')}
          showDevControls={showDevControls}
          onOpenParentPin={handleOpenParentPin}
          onRequestExit={() => setExitConfirmOpen(true)}
        />
      )}

      {/* TRÌNH PHÁT YOUTUBE AN TOÀN */}
      {activeView === 'player' && selectedVideo && !libraryOnlyMode && (
        <TvPlayer
          video={selectedVideo}
          playlist={currentPlaylist}
          watchedSeconds={timer.watchedSeconds}
          totalLimitMinutes={timer.totalLimitMinutes}
          isBlockedByOverlay={hasAnyOverlayOpen}
          onPlayingChange={setIsPlayerPlaying}
          onSelectNextVideo={handleSelectNextVideo}
          onExit={handleExitPlayer}
        />
      )}

      {/* TRÌNH PHÁT HTML5 VIDEO NỘI BỘ (LITTLE FOX) */}
      {activeView === 'local-player' && playingSeries && playingEpisode && (
        <TvLocalPlayer
          series={playingSeries}
          episode={playingEpisode}
          watchedSeconds={timer.watchedSeconds}
          totalLimitMinutes={timer.totalLimitMinutes}
          isBlockedByOverlay={hasAnyOverlayOpen}
          onPlayingChange={setIsPlayerPlaying}
          onProgressSaved={setLibraryProgress}
          onSelectEpisode={handleSelectNextLocalEpisode}
          onExit={handleExitLocalPlayer}
        />
      )}

      {/* MÀN HÌNH THỜI KHÓA BIỂU */}
      {activeView === 'timetable' && (
        <TvTimetable
          now={now}
          household={household}
          timetable={timetable}
          watchedSeconds={timer.watchedSeconds}
          totalLimitMinutes={timer.totalLimitMinutes}
          remainingSeconds={timer.remainingSeconds}
          progressPercent={timer.progressPercent}
          navEnabled={!hasAnyOverlayOpen}
          onBack={() =>
            setActiveView(libraryOnlyMode ? 'library' : timetableReturnView)
          }
        />
      )}

      {/* Hộp thoại bảo vệ nút Return (10009) */}
      {exitConfirmOpen && (
        <div
          ref={exitConfirmRef}
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận thoát ứng dụng KidSafe TV"
          className="fixed top-0 right-0 bottom-0 left-0 z-[54] flex items-center justify-center bg-[#0c0e22]/95 p-6"
        >
          <div className="w-full max-w-xl rounded-3xl bg-[#151936] border-2 border-[#ff4d8d]/45 p-8 space-y-6 text-center shadow-2xl">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#ff4d8d] to-[#2f80ff] text-white shadow-lg">
              <ShieldCheck className="h-9 w-9" />
            </div>

            <div className="space-y-2">
              <h2 className="font-display text-3xl font-extrabold text-white">
                Bạn muốn thoát KidSafe TV?
              </h2>
              <p className="text-lg text-slate-300 leading-relaxed">
                Để tránh trẻ thoát nhầm ra màn hình chính TV Samsung, cần nhập{' '}
                <strong className="text-yellow-300">mã PIN Phụ huynh</strong>{' '}
                để đóng ứng dụng.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3.5 pt-2">
              <button
                type="button"
                {...exitConfirmNav.getItemProps(
                  'exit-guard-stay',
                  () => setExitConfirmOpen(false),
                  'exit-guard',
                )}
                className={`flex items-center justify-center gap-3 rounded-2xl bg-yellow-400 px-6 py-4 text-2xl font-extrabold text-slate-950 cursor-pointer ${tvFocusClass(
                  exitConfirmNav.isFocused('exit-guard-stay'),
                )}`}
              >
                <X className="h-7 w-7" />
                <span>Ở lại xem tiếp</span>
              </button>

              <button
                type="button"
                {...exitConfirmNav.getItemProps(
                  'exit-guard-pin',
                  () => {
                    setExitConfirmOpen(false);
                    setPinPurpose('exit');
                    setPinInitialDigit(undefined);
                    setPinModalOpen(true);
                  },
                  'exit-guard',
                )}
                className={`flex items-center justify-center gap-3 rounded-2xl bg-red-700/90 border border-red-400/40 px-6 py-4 text-xl font-bold text-white cursor-pointer ${tvFocusClass(
                  exitConfirmNav.isFocused('exit-guard-pin'),
                )}`}
              >
                <KeyRound className="h-6 w-6 text-yellow-300" />
                <LogOut className="h-6 w-6" />
                <span>Thoát ứng dụng (Yêu cầu mã PIN)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bảng tùy chọn nhanh Phụ huynh sau khi nhập PIN */}
      {parentActionsOpen && (
        <div
          ref={parentMenuRef}
          role="dialog"
          aria-modal="true"
          aria-label="Tùy chọn Phụ huynh"
          className="fixed top-0 right-0 bottom-0 left-0 z-[55] flex items-center justify-center bg-[#0c0e22]/90 p-6"
        >
          <div className="w-full max-w-xl rounded-3xl bg-[#151936] border-2 border-[#38bdf8]/40 p-8 space-y-6 shadow-2xl">
            <div className="flex items-center gap-3">
              <Clock className="h-8 w-8 text-[#ff85b8]" />
              <h2 className="font-display text-3xl font-extrabold text-white">
                Quản lý TV (Phụ huynh)
              </h2>
            </div>

            <div className="rounded-2xl bg-[#0c0e22] border border-[#93b2ff]/25 p-4 text-lg text-slate-200 flex justify-between">
              <span>Hạn mức hiện tại hôm nay:</span>
              <span className="font-extrabold text-yellow-300">
                {timer.totalLimitMinutes} phút
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3.5">
              <button
                type="button"
                {...parentMenuNav.getItemProps(
                  'parent-add-15',
                  () => {
                    void timer.grantBonusMinutes(15, true);
                    setParentActionsOpen(false);
                    showToast('Đã cộng thêm +15 phút xem TV hôm nay!');
                  },
                  'parent-menu',
                )}
                className={`flex items-center justify-center gap-3 rounded-2xl bg-emerald-600 px-6 py-4 text-2xl font-extrabold text-white cursor-pointer ${tvFocusClass(
                  parentMenuNav.isFocused('parent-add-15'),
                )}`}
              >
                <PlusCircle className="h-7 w-7" />
                <span>Gia hạn thêm +15 phút</span>
              </button>

              <button
                type="button"
                {...parentMenuNav.getItemProps(
                  'parent-reset-today',
                  () => {
                    void timer.resetTodayUsage();
                    setParentActionsOpen(false);
                    showToast('Đã đặt lại bộ đếm thời gian xem hôm nay về 0 phút.');
                  },
                  'parent-menu',
                )}
                className={`flex items-center justify-center gap-3 rounded-2xl bg-amber-600 px-6 py-4 text-2xl font-extrabold text-white cursor-pointer ${tvFocusClass(
                  parentMenuNav.isFocused('parent-reset-today'),
                )}`}
              >
                <RotateCcw className="h-7 w-7" />
                <span>Đặt lại giờ hôm nay (0 phút)</span>
              </button>

              <button
                type="button"
                {...parentMenuNav.getItemProps(
                  'parent-unpair',
                  handleUnpairTv,
                  'parent-menu',
                )}
                className={`flex items-center justify-center gap-3 rounded-2xl bg-rose-700/90 px-6 py-4 text-2xl font-bold text-white cursor-pointer ${tvFocusClass(
                  parentMenuNav.isFocused('parent-unpair'),
                )}`}
              >
                <Unlink className="h-7 w-7" />
                <span>Ghép đôi lại / Xem mã QR</span>
              </button>

              <button
                type="button"
                {...parentMenuNav.getItemProps(
                  'parent-close',
                  () => setParentActionsOpen(false),
                  'parent-menu',
                )}
                className={`flex items-center justify-center gap-3 rounded-2xl bg-slate-700 px-6 py-4 text-2xl font-bold text-white cursor-pointer ${tvFocusClass(
                  parentMenuNav.isFocused('parent-close'),
                )}`}
              >
                <X className="h-7 w-7" />
                <span>Đóng</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3 OVERLAY TOÀN CỤC + POWER OFF */}
      <SoftWarnOverlay
        open={timer.softWarnOpen && !timer.hardLockOpen && !powerOffOpen}
        reason={timer.softWarnReason}
        household={household}
        timetable={timetable}
        watchedSeconds={timer.watchedSeconds}
        totalLimitMinutes={timer.totalLimitMinutes}
        remainingSeconds={timer.remainingSeconds}
        progressPercent={timer.progressPercent}
        onDismiss={timer.dismissSoftWarn}
      />

      <HardLockOverlay
        open={timer.hardLockOpen && !powerOffOpen}
        reason={timer.hardLockReason}
        pinModalOpen={pinModalOpen}
        household={household}
        timetable={timetable}
        watchedSeconds={timer.watchedSeconds}
        dailyLimitMinutes={timer.dailyLimitMinutes}
        bonusMinutes={timer.bonusMinutes}
        powerOffStatus={powerOffStatus}
        onPowerOffTimeout={() => void executePowerOffCommand()}
        onRequestPin={handleRequestPinFromLock}
      />

      <PowerOffOverlay
        open={powerOffOpen}
        pinModalOpen={pinModalOpen}
        statusMessage={powerOffStatus}
        completed={powerOffCompleted}
        onCountdownDone={() => void executePowerOffCommand()}
        onRequestPin={handleRequestPinFromLock}
      />

      <PinModal
        open={pinModalOpen}
        expectedPin={household.pin_code}
        initialDigit={pinInitialDigit}
        idleTimeoutSeconds={timer.hardLockOpen || powerOffOpen ? 25 : undefined}
        title={
          pinPurpose === 'unlock'
            ? 'Nhập mã PIN Phụ huynh'
            : pinPurpose === 'exit'
              ? 'Xác nhận thoát KidSafe TV'
              : 'Xác thực Phụ huynh'
        }
        subtitle={
          pinPurpose === 'unlock'
            ? 'Nhập mã PIN 4 số để mở khóa và gia hạn thêm +15 phút xem TV'
            : pinPurpose === 'exit'
              ? 'Nhập mã PIN 4 số của Phụ huynh để đóng ứng dụng trên TV'
              : 'Nhập mã PIN 4 số để quản lý thời gian hoặc ghép đôi lại TV'
        }
        onSuccess={handlePinSuccess}
        onClose={handlePinClose}
      />
    </div>
  );
}
