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
      <div className="min-h-screen bg-[#f5f7ff] text-[#161b3d] flex flex-col items-center justify-center gap-3 p-6">
        <Loader2 className="h-10 w-10 animate-spin text-[#ff4d8d]" />
        <div className="font-display text-base font-extrabold text-[#475569]">
          Đang tải bảng điều khiển Phụ huynh...
        </div>
      </div>
    );
  }

  const isRecentlyActive =
    Boolean(household.last_active_at) &&
    nowMs - Date.parse(household.last_active_at as string) < 120_000;

  return (
    <div className="min-h-screen bg-[#f5f7ff] text-[#161b3d] pb-24">
      {/* Sticky Header mobile-first Cosmic Pop (Xanh Dương -> Hồng Magenta đồng bộ TV) */}
      <header className="sticky top-0 z-30 bg-gradient-to-r from-[#1b204a] via-[#2563eb] to-[#ff4d8d] text-white shadow-md">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/20 border border-white/35 text-white">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-display text-lg font-extrabold text-white truncate leading-tight">
                  {household.family_name}
                </h1>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold border ${
                    isRecentlyActive
                      ? 'bg-emerald-400/25 border-emerald-200/60 text-emerald-50'
                      : 'bg-white/15 border-white/25 text-white/90'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isRecentlyActive ? 'bg-emerald-300' : 'bg-white/70'
                    }`}
                  />
                  {isRecentlyActive ? 'TV Online' : 'Đang chờ'}
                </span>
              </div>
              <div className="text-xs font-semibold text-white/90">
                Mã TV:{' '}
                <span className="font-mono font-extrabold text-yellow-200">
                  {formatPairingCode(household.pairing_code)}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            aria-label="Đăng xuất"
            className="min-h-[40px] flex items-center gap-1.5 rounded-xl bg-white/20 hover:bg-white/30 border border-white/25 px-3 py-2 text-xs font-extrabold text-white transition"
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
        className="fixed inset-x-0 bottom-0 z-30 bg-white border-t border-[#e3e8ff] shadow-[0_-6px_22px_rgba(37,99,235,0.08)]"
      >
        <div className="mx-auto grid max-w-lg grid-cols-3">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className={`flex flex-col items-center justify-center gap-1 py-3 text-xs font-extrabold transition ${
              activeTab === 'dashboard'
                ? 'text-[#ff4d8d]'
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
                ? 'text-[#ff4d8d]'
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
                ? 'text-[#ff4d8d]'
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
