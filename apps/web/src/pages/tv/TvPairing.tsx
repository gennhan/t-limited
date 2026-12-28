import { useCallback, useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Delete,
  KeyRound,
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
  fetchHouseholdByPairingCode,
  isSupabaseConfigured,
  supabase,
} from '../../lib/supabase';
import { normalizeTvKey } from '../../lib/tizenKeys';
import type { HouseholdConfig } from '../../types/tv';

interface TvPairingProps {
  onPaired: (household: HouseholdConfig) => void;
  onUseDemoMode: () => void;
}

const PENDING_PAIR_STORAGE_KEY = 'kidsafe_tv_pending_household_id_v1';
const CODE_LENGTH = 6;

const KEYPAD_ROWS: ReadonlyArray<
  ReadonlyArray<{ id: string; label: string; value: string }>
> = [
  [
    { id: 'repair-key-1', label: '1', value: '1' },
    { id: 'repair-key-2', label: '2', value: '2' },
    { id: 'repair-key-3', label: '3', value: '3' },
  ],
  [
    { id: 'repair-key-4', label: '4', value: '4' },
    { id: 'repair-key-5', label: '5', value: '5' },
    { id: 'repair-key-6', label: '6', value: '6' },
  ],
  [
    { id: 'repair-key-7', label: '7', value: '7' },
    { id: 'repair-key-8', label: '8', value: '8' },
    { id: 'repair-key-9', label: '9', value: '9' },
  ],
  [
    { id: 'repair-key-del', label: 'Xóa', value: 'DELETE' },
    { id: 'repair-key-0', label: '0', value: '0' },
    { id: 'repair-key-ok', label: 'OK', value: 'OK' },
  ],
];

export function TvPairing({ onPaired, onUseDemoMode }: TvPairingProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const repairModalRef = useRef<HTMLDivElement>(null);

  const [household, setHousehold] = useState<HouseholdConfig | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Hộp thoại nhập lại mã ghép đôi 6 số cũ (khôi phục toàn bộ cấu hình nếu TV bị xóa cache)
  const [repairModalOpen, setRepairModalOpen] = useState(false);
  const [existingCode, setExistingCode] = useState('');
  const [repairLoading, setRepairLoading] = useState(false);
  const [repairError, setRepairError] = useState<string | null>(null);

  const existingCodeRef = useRef(existingCode);
  existingCodeRef.current = existingCode;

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
          if (
            updated?.last_active_at ||
            (updated && updated.family_name !== household.family_name)
          ) {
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

  const submitExistingCode = useCallback(
    async (candidate: string) => {
      const clean = candidate.replace(/\D/g, '');
      if (clean.length !== CODE_LENGTH) {
        setRepairError('Vui lòng nhập đủ 6 chữ số mã ghép đôi cũ.');
        return;
      }

      setRepairLoading(true);
      setRepairError(null);
      try {
        const found = await fetchHouseholdByPairingCode(clean);
        if (!found) {
          setRepairError(
            `Không tìm thấy hộ gia đình nào có mã ${formatPairingCode(clean)}.`,
          );
          return;
        }
        window.localStorage.removeItem(PENDING_PAIR_STORAGE_KEY);
        setRepairModalOpen(false);
        onPaired(found);
      } catch (error) {
        setRepairError(
          error instanceof Error
            ? error.message
            : 'Lỗi kết nối Supabase khi tra cứu mã ghép đôi.',
        );
      } finally {
        setRepairLoading(false);
      }
    },
    [onPaired],
  );

  const appendRepairDigit = useCallback((digit: string) => {
    setRepairError(null);
    setExistingCode((prev) =>
      prev.length >= CODE_LENGTH ? prev : prev + digit,
    );
  }, []);

  const deleteRepairDigit = useCallback(() => {
    setRepairError(null);
    setExistingCode((prev) => prev.slice(0, -1));
  }, []);

  // D-Pad cho màn hình chính TvPairing
  const { isFocused, getItemProps } = useSpatialNav({
    containerRef,
    enabled: !repairModalOpen,
    initialFocusId: isSupabaseConfigured ? 'pair-enter-tv' : 'pair-demo-mode',
    onBack: () => undefined,
    deps: [loading, household?.id, isSupabaseConfigured, repairModalOpen],
  });

  // D-Pad cho bàn phím ảo 3×4 khi nhập lại mã ghép đôi cũ
  const repairNav = useSpatialNav({
    containerRef: repairModalRef,
    enabled: repairModalOpen && !repairLoading,
    initialFocusId: 'repair-key-1',
    deps: [repairModalOpen, repairLoading],
  });

  // Hỗ trợ bấm phím số 0-9 trực tiếp (PC) & Back/Return đóng modal nhập mã cũ
  useEffect(() => {
    if (!repairModalOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const normalized = normalizeTvKey(event);

      if (normalized.action === 'DIGIT' && normalized.digit) {
        event.preventDefault();
        event.stopPropagation();
        appendRepairDigit(normalized.digit);
        return;
      }

      if (normalized.action === 'BACK') {
        event.preventDefault();
        event.stopPropagation();
        if (event.key === 'Backspace' && existingCodeRef.current.length > 0) {
          deleteRepairDigit();
        } else {
          setRepairModalOpen(false);
          setRepairError(null);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [repairModalOpen, appendRepairDigit, deleteRepairDigit]);

  const parentUrl = household
    ? `${window.location.origin}/parent?pair=${household.pairing_code}`
    : `${window.location.origin}/parent`;

  return (
    <div
      ref={containerRef}
      className="min-h-screen tv-cosmic-bg text-[#f8faff] flex flex-col justify-between p-8 lg:p-14"
    >
      {/* Header thương hiệu */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#ff4d8d] via-[#8b5cf6] to-[#2f80ff] shadow-[0_10px_25px_rgba(255,77,141,0.38)]">
            <Tv className="h-9 w-9 text-white" />
          </div>
          <div>
            <h1 className="font-display text-3xl lg:text-4xl font-extrabold tracking-tight text-white">
              KidSafe TV
            </h1>
            <p className="text-lg text-[#cbd5f5]">
              Ghép đôi TV với điện thoại Phụ huynh
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-2 rounded-full bg-[#2f80ff]/20 border border-[#38bdf8]/40 px-5 py-2 text-lg font-bold text-[#bae6fd]">
          <ShieldCheck className="h-6 w-6 text-[#ff85b8]" />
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
                  kích hoạt ghép đôi thật &amp; đồng bộ Realtime.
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
                {...getItemProps(
                  'pair-enter-existing',
                  () => {
                    setExistingCode('');
                    setRepairError(null);
                    setRepairModalOpen(true);
                  },
                  'pair-actions',
                )}
                className={`flex items-center gap-3 rounded-2xl bg-emerald-600 px-7 py-4 text-2xl font-extrabold text-white cursor-pointer ${tvFocusClass(
                  isFocused('pair-enter-existing'),
                )}`}
              >
                <KeyRound className="h-6 w-6" />
                <span>Nhập lại mã ghép đôi cũ</span>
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
                  Mã ghép đôi TV mới
                </div>
                <div className="text-6xl lg:text-7xl font-extrabold tracking-[0.18em] text-yellow-300 tabular-nums">
                  {formatPairingCode(household.pairing_code)}
                </div>
                <div className="text-lg text-slate-300 pt-1">
                  Mã PIN phụ huynh mặc định:{' '}
                  <strong className="text-white">{household.pin_code}</strong>
                </div>
              </div>

              <div className="text-lg text-slate-300 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span>Hoặc mở trực tiếp:</span>
                  <span className="inline-block rounded-xl bg-[#0b1220] border border-sky-400/30 px-3 py-1 font-mono text-base text-sky-300 whitespace-nowrap">
                    {parentUrl}
                  </span>
                </div>
                <div className="text-base text-emerald-300 font-medium">
                  ● Đang chờ tín hiệu kết nối từ điện thoại — màn hình TV sẽ tự mở
                  ngay khi ghép đôi xong.
                </div>
              </div>

              <div className="flex flex-wrap gap-3.5 pt-2">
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
                  className={`flex items-center gap-3 rounded-2xl bg-yellow-400 px-7 py-4 text-xl lg:text-2xl font-extrabold text-slate-950 cursor-pointer ${tvFocusClass(
                    isFocused('pair-enter-tv'),
                  )}`}
                >
                  <ArrowRight className="h-7 w-7" />
                  <span>Vào màn hình TV ngay</span>
                </button>

                <button
                  type="button"
                  {...getItemProps(
                    'pair-enter-existing',
                    () => {
                      setExistingCode('');
                      setRepairError(null);
                      setRepairModalOpen(true);
                    },
                    'pair-actions',
                  )}
                  className={`flex items-center gap-2.5 rounded-2xl bg-emerald-600 px-6 py-4 text-xl font-extrabold text-white cursor-pointer ${tvFocusClass(
                    isFocused('pair-enter-existing'),
                  )}`}
                >
                  <KeyRound className="h-6 w-6" />
                  <span>Nhập lại mã ghép đôi cũ</span>
                </button>

                <button
                  type="button"
                  {...getItemProps(
                    'pair-regenerate',
                    () => void initPairingHousehold(true),
                    'pair-actions',
                  )}
                  className={`flex items-center gap-2 rounded-2xl bg-[#1a2742] border border-slate-600 px-5 py-4 text-lg font-bold text-slate-100 cursor-pointer ${tvFocusClass(
                    isFocused('pair-regenerate'),
                  )}`}
                >
                  <RefreshCw className="h-5 w-5 text-sky-300" />
                  <span>Tạo mã mới</span>
                </button>

                <button
                  type="button"
                  {...getItemProps('pair-demo-mode', onUseDemoMode, 'pair-actions')}
                  className={`flex items-center gap-2 rounded-2xl bg-slate-800 border border-slate-700 px-5 py-4 text-lg font-bold text-slate-300 cursor-pointer ${tvFocusClass(
                    isFocused('pair-demo-mode'),
                  )}`}
                >
                  <span>Demo</span>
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

      {/* HỘP THOẠI NHẬP LẠI MÃ GHÉP ĐÔI 6 SỐ CŨ (BÀN PHÍM SỐ ẢO 3×4 CHO SOLARCELL REMOTE) */}
      {repairModalOpen && (
        <div
          ref={repairModalRef}
          role="dialog"
          aria-modal="true"
          aria-label="Nhập lại mã ghép đôi 6 số cũ"
          className="fixed top-0 right-0 bottom-0 left-0 z-[60] flex items-center justify-center bg-slate-950/95 p-6 text-white"
        >
          <div className="w-full max-w-xl rounded-3xl bg-[#131d33] border-2 border-emerald-400/50 p-8 shadow-2xl space-y-5">
            <div className="text-center space-y-1.5">
              <h2 className="text-3xl font-extrabold text-white">
                Khôi phục mã ghép đôi cũ
              </h2>
              <p className="text-lg text-slate-300">
                Nhập 6 chữ số mã TV cũ (xem trên trang Phụ huynh) để tải lại toàn
                bộ kênh, Little Fox &amp; thời khóa biểu
              </p>
            </div>

            {/* 6 ô hiển thị mã ghép đôi */}
            <div className="flex items-center justify-center gap-2.5 py-1">
              {Array.from({ length: CODE_LENGTH }).map((_, idx) => {
                const digit = existingCode[idx] ?? '';
                const isCurrent = idx === existingCode.length;
                return (
                  <div
                    key={idx}
                    className={`flex h-16 w-14 items-center justify-center rounded-2xl border-2 text-3xl font-extrabold tabular-nums ${
                      digit
                        ? 'border-yellow-400 bg-yellow-400/15 text-yellow-300'
                        : isCurrent
                          ? 'border-sky-400 bg-slate-800/80 text-white'
                          : 'border-slate-700 bg-slate-900/70 text-slate-500'
                    }`}
                  >
                    {digit}
                  </div>
                );
              })}
            </div>

            <div className="min-h-[1.75rem] text-center">
              {repairLoading ? (
                <div className="inline-flex items-center gap-2 text-lg font-bold text-sky-300">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>Đang kiểm tra mã trên Supabase...</span>
                </div>
              ) : repairError ? (
                <div className="text-lg font-bold text-red-400">
                  {repairError}
                </div>
              ) : (
                <div className="text-base text-slate-400">
                  Dùng ▲▼◄► + OK để nhập số (hoặc phím 0–9 trên PC) • Bấm Back để
                  quay lại
                </div>
              )}
            </div>

            {/* Bàn phím ảo 3×4 */}
            <div className="grid grid-cols-3 gap-3">
              {KEYPAD_ROWS.flat().map((item) => {
                const handlePress = () => {
                  if (item.value === 'DELETE') {
                    deleteRepairDigit();
                  } else if (item.value === 'OK') {
                    void submitExistingCode(existingCodeRef.current);
                  } else {
                    appendRepairDigit(item.value);
                  }
                };

                const isOk = item.value === 'OK';
                const isDel = item.value === 'DELETE';

                return (
                  <button
                    key={item.id}
                    type="button"
                    {...repairNav.getItemProps(item.id, handlePress, 'repair-pad')}
                    className={`flex h-14 items-center justify-center gap-2 rounded-2xl text-2xl font-extrabold cursor-pointer ${
                      isOk
                        ? 'bg-emerald-600 text-white border border-emerald-400'
                        : isDel
                          ? 'bg-slate-800 text-amber-200 border border-slate-600'
                          : 'bg-[#1f2f50] text-white border border-slate-600/80'
                    } ${tvFocusClass(repairNav.isFocused(item.id))}`}
                  >
                    {isDel && <Delete className="h-5 w-5" />}
                    {isOk && <Check className="h-5 w-5" />}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              {...repairNav.getItemProps(
                'repair-close',
                () => {
                  setRepairModalOpen(false);
                  setRepairError(null);
                },
                'repair-close',
              )}
              className={`flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-800 border border-slate-600 py-3 text-lg font-bold text-slate-200 cursor-pointer ${tvFocusClass(
                repairNav.isFocused('repair-close'),
              )}`}
            >
              <ArrowLeft className="h-5 w-5" />
              <span>Quay lại màn hình mã QR</span>
            </button>
          </div>
        </div>
      )}

      {/* Footer điều khiển */}
      <footer className="text-center text-base text-slate-400">
        Dùng phím{' '}
        <kbd className="rounded bg-slate-800 px-2 py-0.5 text-yellow-300">
          ◄ ►
        </kbd>{' '}
        để chọn nút và{' '}
        <kbd className="rounded bg-slate-800 px-2 py-0.5 text-yellow-300">
          OK / Enter
        </kbd>{' '}
        để xác nhận.
      </footer>
    </div>
  );
}
