import { useCallback, useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  ArrowRight,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Tv,
} from 'lucide-react';
import { formatPairingCode } from '../../data/mockData';
import { tvFocusClass, useSpatialNav } from '../../hooks/useSpatialNav';
import {
  createNewHousehold,
  fetchHouseholdById,
  isSupabaseConfigured,
  supabase,
} from '../../lib/supabase';
import type { HouseholdConfig } from '../../types/tv';

interface TvPairingProps {
  onPaired: (household: HouseholdConfig) => void;
  onUseDemoMode: () => void;
}

const PENDING_PAIR_STORAGE_KEY = 'kidsafe_tv_pending_household_id_v1';

export function TvPairing({ onPaired, onUseDemoMode }: TvPairingProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [household, setHousehold] = useState<HouseholdConfig | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const initPairingHousehold = useCallback(async (forceNew = false) => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      if (!forceNew) {
        const pendingId = window.localStorage.getItem(PENDING_PAIR_STORAGE_KEY);
        if (pendingId) {
          const existing = await fetchHouseholdById(pendingId);
          if (existing) {
            setHousehold(existing);
            setLoading(false);
            return;
          }
        }
      }

      const created = await createNewHousehold();
      window.localStorage.setItem(PENDING_PAIR_STORAGE_KEY, created.id);
      setHousehold(created);
    } catch (error) {
      setErrorMsg(
        error instanceof Error
          ? error.message
          : 'Không thể khởi tạo mã ghép đôi từ Supabase.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void initPairingHousehold(false);
  }, [initPairingHousehold]);

  // Lắng nghe Realtime khi phụ huynh kết nối từ /parent?pair=<CODE> -> tự động vào màn hình TV
  useEffect(() => {
    if (!household?.id || !isSupabaseConfigured || !supabase) return;

    const handleConnected = (updated?: HouseholdConfig) => {
      window.localStorage.removeItem(PENDING_PAIR_STORAGE_KEY);
      onPaired(updated ?? household);
    };

    const channel = supabase
      .channel(`pairing-watch-${household.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'households',
          filter: `id=eq.${household.id}`,
        },
        (payload) => {
          const updated = payload.new as HouseholdConfig | undefined;
          if (updated?.last_active_at || (updated && updated.family_name !== household.family_name)) {
            handleConnected(updated);
          }
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'whitelist_channels',
          filter: `household_id=eq.${household.id}`,
        },
        () => {
          handleConnected();
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'tv_commands',
          filter: `household_id=eq.${household.id}`,
        },
        () => {
          handleConnected();
        },
      )
      .subscribe();

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [household, onPaired]);

  const { isFocused, getItemProps } = useSpatialNav({
    containerRef,
    enabled: true,
    initialFocusId: isSupabaseConfigured ? 'pair-enter-tv' : 'pair-demo-mode',
    // Chặn nút Return (10009) thoát đột ngột khi đang chờ ghép đôi trên TV Samsung
    onBack: () => undefined,
    deps: [loading, household?.id, isSupabaseConfigured],
  });

  const parentUrl = household
    ? `${window.location.origin}/parent?pair=${household.pairing_code}`
    : `${window.location.origin}/parent`;

  return (
    <div
      ref={containerRef}
      className="min-h-screen bg-[#0b1220] text-white flex flex-col justify-between p-8 lg:p-14"
    >
      {/* Header thương hiệu */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 shadow-lg">
            <Tv className="h-9 w-9 text-white" />
          </div>
          <div>
            <h1 className="text-3xl lg:text-4xl font-extrabold tracking-tight">
              KidSafe TV
            </h1>
            <p className="text-lg text-slate-300">
              Ghép đôi TV với điện thoại Phụ huynh
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 border border-emerald-400/35 px-5 py-2 text-lg font-bold text-emerald-300">
          <ShieldCheck className="h-6 w-6" />
          <span>Whitelist An Toàn • Không Quảng Cáo Rác</span>
        </div>
      </div>

      {/* Nội dung ghép đôi trung tâm */}
      <div className="mx-auto my-auto w-full max-w-6xl py-8">
        {!isSupabaseConfigured ? (
          <div className="rounded-3xl bg-[#131d33] border-2 border-amber-400/50 p-8 lg:p-10 space-y-6">
            <div className="flex items-center gap-4 text-amber-300">
              <AlertTriangle className="h-12 w-12 shrink-0" />
              <div>
                <h2 className="text-3xl font-extrabold text-white">
                  Chưa cấu hình biến môi trường Supabase (.env)
                </h2>
                <p className="text-xl text-slate-300 mt-1">
                  Tạo file <code className="text-yellow-300">apps/web/.env</code>{' '}
                  với <code className="text-sky-300">VITE_SUPABASE_URL</code> và{' '}
                  <code className="text-sky-300">VITE_SUPABASE_ANON_KEY</code> để
                  kích hoạt ghép đôi thật & đồng bộ Realtime.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-2">
              <button
                type="button"
                {...getItemProps('pair-demo-mode', onUseDemoMode, 'pair-actions')}
                className={`flex items-center gap-3 rounded-2xl bg-yellow-400 px-8 py-4 text-2xl font-extrabold text-slate-950 cursor-pointer ${tvFocusClass(
                  isFocused('pair-demo-mode'),
                )}`}
              >
                <ArrowRight className="h-7 w-7" />
                <span>Dùng thử chế độ Demo (Mock Data)</span>
              </button>
            </div>
          </div>
        ) : loading ? (
          <div className="flex flex-col items-center justify-center gap-5 py-16">
            <Loader2 className="h-16 w-16 animate-spin text-yellow-400" />
            <div className="text-2xl font-bold text-slate-200">
              Đang tạo mã ghép đôi 6 số từ Supabase...
            </div>
          </div>
        ) : errorMsg ? (
          <div className="rounded-3xl bg-red-950/60 border-2 border-red-400/50 p-8 space-y-6">
            <div className="flex items-center gap-4">
              <AlertTriangle className="h-12 w-12 text-yellow-300 shrink-0" />
              <div>
                <h2 className="text-3xl font-extrabold text-white">
                  Không kết nối được cơ sở dữ liệu Supabase
                </h2>
                <p className="text-xl text-red-200 mt-1">{errorMsg}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-4">
              <button
                type="button"
                {...getItemProps(
                  'pair-retry',
                  () => void initPairingHousehold(false),
                  'pair-actions',
                )}
                className={`flex items-center gap-3 rounded-2xl bg-sky-500 px-7 py-4 text-2xl font-extrabold text-slate-950 cursor-pointer ${tvFocusClass(
                  isFocused('pair-retry'),
                )}`}
              >
                <RefreshCw className="h-6 w-6" />
                <span>Thử lại</span>
              </button>

              <button
                type="button"
                {...getItemProps('pair-demo-mode', onUseDemoMode, 'pair-actions')}
                className={`flex items-center gap-3 rounded-2xl bg-[#1a2742] border border-slate-600 px-7 py-4 text-2xl font-bold text-white cursor-pointer ${tvFocusClass(
                  isFocused('pair-demo-mode'),
                )}`}
              >
                <span>Dùng chế độ Demo</span>
              </button>
            </div>
          </div>
        ) : household ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center rounded-3xl bg-[#131d33] border-2 border-[#273859] p-8 lg:p-12">
            {/* Cột trái: Hướng dẫn & Mã ghép đôi 6 số lớn */}
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full bg-sky-500/20 border border-sky-400/40 px-4 py-1.5 text-base font-bold text-sky-200">
                <Smartphone className="h-5 w-5" />
                <span>Bước 1: Quét QR hoặc mở trang Phụ huynh trên điện thoại</span>
              </div>

              <h2 className="text-4xl lg:text-5xl font-extrabold leading-tight">
                Nhập mã ghép đôi dưới đây trên điện thoại của Bố / Mẹ
              </h2>

              <div className="rounded-3xl bg-[#0b1220] border-2 border-yellow-400/70 px-8 py-6 text-center space-y-2">
                <div className="text-base uppercase tracking-widest text-slate-400 font-bold">
                  Mã ghép đôi TV
                </div>
                <div className="text-6xl lg:text-7xl font-extrabold tracking-[0.18em] text-yellow-300 tabular-nums">
                  {formatPairingCode(household.pairing_code)}
                </div>
                <div className="text-lg text-slate-300 pt-1">
                  Mã PIN phụ huynh mặc định:{' '}
                  <strong className="text-white">{household.pin_code}</strong>
                </div>
              </div>

              <div className="text-lg text-slate-300 space-y-1">
                <div>
                  Hoặc mở trực tiếp:{' '}
                  <span className="font-mono text-sky-300 break-all">
                    {parentUrl}
                  </span>
                </div>
                <div className="text-base text-emerald-300 font-medium">
                  ● Đang chờ tín hiệu kết nối từ điện thoại — màn hình TV sẽ tự mở
                  ngay khi ghép đôi xong.
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-2">
                <button
                  type="button"
                  {...getItemProps(
                    'pair-enter-tv',
                    () => {
                      window.localStorage.removeItem(PENDING_PAIR_STORAGE_KEY);
                      onPaired(household);
                    },
                    'pair-actions',
                  )}
                  className={`flex items-center gap-3 rounded-2xl bg-yellow-400 px-8 py-4 text-2xl font-extrabold text-slate-950 cursor-pointer ${tvFocusClass(
                    isFocused('pair-enter-tv'),
                  )}`}
                >
                  <ArrowRight className="h-7 w-7" />
                  <span>Vào màn hình TV ngay</span>
                </button>

                <button
                  type="button"
                  {...getItemProps(
                    'pair-regenerate',
                    () => void initPairingHousehold(true),
                    'pair-actions',
                  )}
                  className={`flex items-center gap-2.5 rounded-2xl bg-[#1a2742] border border-slate-600 px-6 py-4 text-xl font-bold text-slate-100 cursor-pointer ${tvFocusClass(
                    isFocused('pair-regenerate'),
                  )}`}
                >
                  <RefreshCw className="h-6 w-6 text-sky-300" />
                  <span>Tạo mã mới</span>
                </button>

                <button
                  type="button"
                  {...getItemProps('pair-demo-mode', onUseDemoMode, 'pair-actions')}
                  className={`flex items-center gap-2 rounded-2xl bg-slate-800 border border-slate-700 px-6 py-4 text-xl font-bold text-slate-300 cursor-pointer ${tvFocusClass(
                    isFocused('pair-demo-mode'),
                  )}`}
                >
                  <span>Chế độ Demo</span>
                </button>
              </div>
            </div>

            {/* Cột phải: Mã QR SVG sắc nét */}
            <div className="lg:col-span-5 flex flex-col items-center justify-center gap-5">
              <div className="rounded-3xl bg-white p-6 shadow-2xl">
                <QRCodeSVG
                  value={parentUrl}
                  size={260}
                  level="M"
                  bgColor="#ffffff"
                  fgColor="#0b1220"
                  includeMargin={false}
                />
              </div>
              <div className="text-center space-y-1">
                <div className="text-xl font-bold text-white">
                  Quét mã QR bằng camera điện thoại
                </div>
                <div className="text-base text-slate-400">
                  Tự động điền sẵn mã {formatPairingCode(household.pairing_code)}
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Footer điều khiển */}
      <footer className="text-center text-base text-slate-400">
        Dùng phím <kbd className="rounded bg-slate-800 px-2 py-0.5 text-yellow-300">◄ ►</kbd> để chọn nút và{' '}
        <kbd className="rounded bg-slate-800 px-2 py-0.5 text-yellow-300">Enter</kbd> để xác nhận.
      </footer>
    </div>
  );
}
