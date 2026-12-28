import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  LayoutDashboard,
  Loader2,
  LogOut,
  Settings,
  ShieldCheck,
  Youtube,
} from 'lucide-react';
import {
  formatPairingCode,
  getVietnamDateKey,
  mergeTimetableRows,
  MOCK_CHANNELS,
  MOCK_HOUSEHOLD,
  MOCK_TIMETABLE,
} from '../../data/mockData';
import {
  fetchDailyUsage,
  fetchHouseholdById,
  fetchTimetables,
  fetchWhitelistChannels,
  isSupabaseConfigured,
  supabase,
} from '../../lib/supabase';
import type {
  DailyUsageRow,
  HouseholdConfig,
  TimetableDay,
  WhitelistChannelRow,
} from '../../types/tv';
import { ChannelsTab } from './ChannelsTab';
import { DashboardTab } from './DashboardTab';
import { ParentLogin } from './ParentLogin';
import { SettingsTab } from './SettingsTab';

const PARENT_SESSION_KEY = 'kidsafe_parent_household_id_v1';

type ParentTab = 'dashboard' | 'channels' | 'settings';

export function ParentLayout() {
  const [demoMode, setDemoMode] = useState(false);

  // Đăng ký Service Worker tối giản chỉ riêng cho /parent để cài thành ứng dụng PWA trên Android/iOS
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Bỏ qua nếu trình duyệt chặn SW
      });
    }
  }, []);

  const [householdId, setHouseholdId] = useState<string | null>(() =>
    isSupabaseConfigured
      ? window.localStorage.getItem(PARENT_SESSION_KEY)
      : null,
  );
  const [household, setHousehold] = useState<HouseholdConfig | null>(null);
  const [channels, setChannels] = useState<WhitelistChannelRow[]>([]);
  const [usage, setUsage] = useState<DailyUsageRow | null>(null);
  const [timetable, setTimetable] = useState<TimetableDay[]>(() =>
    mergeTimetableRows([]),
  );
  const [loading, setLoading] = useState<boolean>(Boolean(householdId));
  const [activeTab, setActiveTab] = useState<ParentTab>('dashboard');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [toast, setToast] = useState<{ text: string; isError: boolean } | null>(
    null,
  );

  // Tự động cuộn lên đầu trang khi đăng nhập hoặc đổi Tab trên di động
  useEffect(() => {
    try {
      window.scrollTo({ top: 0, behavior: 'auto' });
    } catch {
      window.scrollTo(0, 0);
    }
  }, [activeTab, householdId, demoMode]);

  // Làm mới đồng hồ kiểm tra trạng thái TV Online / Đang chờ mỗi 30 giây
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const toastTimerRef = useRef<number | null>(null);

  const showNotify = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(
      () => {
        setToast(null);
      },
      isError ? 6000 : 3500,
    );
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const loadChannels = useCallback(async (hid: string) => {
    const rows = await fetchWhitelistChannels(hid, false);
    setChannels(rows);
  }, []);

  const loadAllData = useCallback(async (hid: string) => {
    setLoading(true);
    try {
      const found = await fetchHouseholdById(hid);
      if (!found) {
        window.localStorage.removeItem(PARENT_SESSION_KEY);
        setHouseholdId(null);
        setHousehold(null);
        setLoading(false);
        return;
      }

      const [usageRow, channelRows, ttRows] = await Promise.all([
        fetchDailyUsage(hid, getVietnamDateKey()),
        fetchWhitelistChannels(hid, false),
        fetchTimetables(hid),
      ]);

      setHousehold(found);
      setUsage(usageRow);
      setChannels(channelRows);
      setTimetable(mergeTimetableRows(ttRows));
    } catch (error) {
      showNotify(
        error instanceof Error
          ? error.message
          : 'Không tải được dữ liệu từ Supabase.',
        true,
      );
    } finally {
      setLoading(false);
    }
  }, [showNotify]);

  useEffect(() => {
    if (!householdId || !isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    void loadAllData(householdId);
  }, [householdId, loadAllData]);

  // Đồng bộ Realtime trên điện thoại Phụ huynh (thời gian xem, video đang phát, danh sách kênh)
  useEffect(() => {
    if (!householdId || !isSupabaseConfigured || !supabase) return;

    const channel = supabase
      .channel(`kidsafe-parent-${householdId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'households',
          filter: `id=eq.${householdId}`,
        },
        (payload) => {
          const updated = payload.new as HouseholdConfig | undefined;
          if (updated?.id) setHousehold(updated);
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'households',
          filter: `id=eq.${householdId}`,
        },
        () => {
          window.localStorage.removeItem(PARENT_SESSION_KEY);
          setHouseholdId(null);
          setHousehold(null);
          setActiveTab('dashboard');
          showNotify(
            'Phiên TV này đã bị xóa hoặc đặt lại. Vui lòng ghép đôi lại với mã 6 số đang hiện trên TV.',
            true,
          );
        },
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'daily_usage',
          filter: `household_id=eq.${householdId}`,
        },
        (payload) => {
          const updated = payload.new as DailyUsageRow | undefined;
          if (updated?.usage_date === getVietnamDateKey()) {
            setUsage(updated);
          }
        },
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'whitelist_channels',
          filter: `household_id=eq.${householdId}`,
        },
        () => {
          void loadChannels(householdId);
        },
      )
      .subscribe();

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [householdId, loadChannels, showNotify]);

  const handleLoginSuccess = (loggedIn: HouseholdConfig) => {
    window.localStorage.setItem(PARENT_SESSION_KEY, loggedIn.id);
    setDemoMode(false);
    setHousehold(loggedIn);
    setHouseholdId(loggedIn.id);
  };

  const handleEnterDemoMode = () => {
    setDemoMode(true);
    setHousehold({
      ...MOCK_HOUSEHOLD,
      media_server_url: 'http://localhost:3456',
      current_video_title: 'KABOOM! All About Volcanoes! | SciShow Kids',
      last_active_at: new Date().toISOString(),
    });
    setUsage({
      household_id: MOCK_HOUSEHOLD.id,
      usage_date: getVietnamDateKey(),
      watched_seconds: 1520,
      bonus_minutes: 0,
    });
    setChannels(
      MOCK_CHANNELS.map((c) => ({
        id: c.id,
        household_id: MOCK_HOUSEHOLD.id,
        channel_id: c.channel_id,
        channel_handle: c.channel_handle,
        title: c.title,
        avatar_url: c.avatar_url,
        category: c.category,
        is_active: c.is_active,
        sort_order: c.sort_order,
      })),
    );
    setTimetable(MOCK_TIMETABLE);
    setLoading(false);
  };

  const handleLogout = () => {
    window.localStorage.removeItem(PARENT_SESSION_KEY);
    setDemoMode(false);
    setHouseholdId(null);
    setHousehold(null);
    setActiveTab('dashboard');
  };

  if (!demoMode && !householdId) {
    return (
      <ParentLogin
        onSuccess={handleLoginSuccess}
        onUseDemoMode={handleEnterDemoMode}
      />
    );
  }

  if (loading || !household) {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-800 flex flex-col items-center justify-center gap-3 p-6">
        <Loader2 className="h-10 w-10 animate-spin text-indigo-600" />
        <div className="text-sm font-bold text-slate-600">
          Đang tải bảng điều khiển Phụ huynh...
        </div>
      </div>
    );
  }

  const isRecentlyActive =
    Boolean(household.last_active_at) &&
    nowMs - Date.parse(household.last_active_at as string) < 120_000;

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-24">
      {/* Sticky Header mobile-first */}
      <header className="sticky top-0 z-30 bg-white/95 border-b border-slate-200 backdrop-blur">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-sky-500 text-white">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base font-extrabold text-slate-900 truncate">
                  {household.family_name}
                </h1>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    isRecentlyActive
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isRecentlyActive ? 'bg-emerald-500' : 'bg-slate-400'
                    }`}
                  />
                  {isRecentlyActive ? 'TV Online' : 'Đang chờ'}
                </span>
              </div>
              <div className="text-xs font-semibold text-slate-500">
                Mã TV:{' '}
                <span className="font-mono text-indigo-700">
                  {formatPairingCode(household.pairing_code)}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            aria-label="Đăng xuất"
            className="flex items-center gap-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 px-3 py-2 text-xs font-bold text-slate-700 transition"
          >
            <LogOut className="h-4 w-4" />
            <span>Đổi TV</span>
          </button>
        </div>
      </header>

      {/* Thông báo Toast nổi */}
      {toast && (
        <div className="fixed inset-x-0 top-16 z-40 flex justify-center px-4 pointer-events-none">
          <div
            className={`flex max-w-md items-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold shadow-lg ${
              toast.isError
                ? 'bg-red-600 text-white'
                : 'bg-slate-900 text-white'
            }`}
          >
            {toast.isError ? (
              <AlertCircle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            )}
            <span>{toast.text}</span>
          </div>
        </div>
      )}

      {/* Nội dung từng Tab */}
      <main className="mx-auto max-w-lg px-4 py-4">
        {activeTab === 'dashboard' && (
          <DashboardTab
            household={household}
            usage={usage}
            isDemoMode={demoMode}
            onUsageUpdated={setUsage}
            onNotify={showNotify}
          />
        )}

        {activeTab === 'channels' && (
          <ChannelsTab
            householdId={household.id}
            channels={channels}
            isDemoMode={demoMode}
            onDemoChannelsChange={setChannels}
            onChannelsReload={() => loadChannels(household.id)}
            onNotify={showNotify}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsTab
            household={household}
            timetable={timetable}
            isDemoMode={demoMode}
            onHouseholdUpdated={setHousehold}
            onTimetableUpdated={setTimetable}
            onNotify={showNotify}
            onSessionInvalidated={handleLogout}
          />
        )}
      </main>

      {/* Thanh Bottom Navigation 3 Tab tối ưu thao tác 1 tay */}
      <nav
        aria-label="Điều hướng trang Phụ huynh"
        className="fixed inset-x-0 bottom-0 z-30 bg-white border-t border-slate-200 shadow-[0_-4px_20px_rgba(15,23,42,0.06)]"
      >
        <div className="mx-auto grid max-w-lg grid-cols-3">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className={`flex flex-col items-center justify-center gap-1 py-3 text-xs font-extrabold transition ${
              activeTab === 'dashboard'
                ? 'text-indigo-600'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <LayoutDashboard className="h-5 w-5" />
            <span>Điều khiển</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('channels')}
            className={`flex flex-col items-center justify-center gap-1 py-3 text-xs font-extrabold transition ${
              activeTab === 'channels'
                ? 'text-indigo-600'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Youtube className="h-5 w-5" />
            <span>Kênh ({channels.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`flex flex-col items-center justify-center gap-1 py-3 text-xs font-extrabold transition ${
              activeTab === 'settings'
                ? 'text-indigo-600'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Settings className="h-5 w-5" />
            <span>Cài đặt</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
