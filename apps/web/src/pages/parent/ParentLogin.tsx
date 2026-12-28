import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Loader2,
  ShieldCheck,
  Tv,
} from 'lucide-react';
import { formatPairingCode } from '../../data/mockData';
import {
  fetchHouseholdByPairingCode,
  isSupabaseConfigured,
  updateHousehold,
} from '../../lib/supabase';
import type { HouseholdConfig } from '../../types/tv';

interface ParentLoginProps {
  onSuccess: (household: HouseholdConfig) => void;
  onUseDemoMode: () => void;
}

export function ParentLogin({ onSuccess, onUseDemoMode }: ParentLoginProps) {
  const [searchParams] = useSearchParams();
  const [pairingCode, setPairingCode] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Tự động điền mã ghép đôi 6 số khi mở từ QR (?pair=842915)
  useEffect(() => {
    const queryPair = searchParams.get('pair');
    if (queryPair) {
      const clean = queryPair.replace(/\D/g, '').slice(0, 6);
      if (clean) setPairingCode(clean);
    }
  }, [searchParams]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);

    const cleanCode = pairingCode.replace(/\D/g, '');
    const cleanPin = pinCode.replace(/\D/g, '');

    if (cleanCode.length !== 6) {
      setErrorMsg('Vui lòng nhập đủ 6 chữ số mã ghép đôi hiển thị trên TV.');
      return;
    }

    if (cleanPin.length < 4) {
      setErrorMsg('Vui lòng nhập mã PIN phụ huynh (4 chữ số).');
      return;
    }

    setSubmitting(true);
    try {
      const household = await fetchHouseholdByPairingCode(cleanCode);
      if (!household) {
        setErrorMsg(
          `Không tìm thấy TV nào có mã ghép đôi ${formatPairingCode(cleanCode)}.`,
        );
        return;
      }

      if (household.pin_code !== cleanPin) {
        setErrorMsg('Mã PIN phụ huynh chưa chính xác. Vui lòng kiểm tra lại.');
        return;
      }

      // Đánh dấu thời điểm hoạt động để màn hình TvPairing tự động mở khóa sang trang chủ
      const updated = await updateHousehold(household.id, {
        last_active_at: new Date().toISOString(),
      }).catch(() => household);

      onSuccess(updated);
    } catch (error) {
      setErrorMsg(
        error instanceof Error
          ? error.message
          : 'Không thể kết nối tới Supabase. Vui lòng thử lại.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#eef3ff] via-[#f8f5ff] to-[#fff0f6] text-[#161b3d] flex flex-col justify-center px-4 py-8">
      <div className="mx-auto w-full max-w-md space-y-6">
        {/* Logo & Tiêu đề */}
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#ff4d8d] via-[#8b5cf6] to-[#2563eb] text-white shadow-lg shadow-[#ff4d8d]/30">
            <ShieldCheck className="h-9 w-9" />
          </div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#161b3d]">
            KidSafe TV • Phụ Huynh
          </h1>
          <p className="text-sm text-slate-600 font-medium">
            Kết nối điện thoại để quản lý kênh an toàn, giờ xem và lịch học của bé
          </p>
        </div>

        {/* Cảnh báo nếu chưa cấu hình Supabase */}
        {!isSupabaseConfigured && (
          <div className="rounded-2xl bg-amber-50 border border-amber-300 p-4 flex gap-3 text-sm text-amber-900">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold">Chưa cấu hình file apps/web/.env</div>
              <p className="text-amber-800 leading-relaxed">
                Hãy điền <code className="font-mono font-semibold">VITE_SUPABASE_URL</code> và{' '}
                <code className="font-mono font-semibold">VITE_SUPABASE_ANON_KEY</code> để đăng nhập và đồng bộ từ xa với TV.
              </p>
            </div>
          </div>
        )}

        {/* Form Đăng nhập / Ghép đôi */}
        <form
          onSubmit={handleSubmit}
          className="rounded-3xl bg-white border border-[#e3e8ff] shadow-[0_12px_32px_rgba(37,99,235,0.08)] p-6 space-y-5"
        >
          <div className="space-y-2">
            <label
              htmlFor="pairing-code"
              className="flex items-center gap-2 text-sm font-bold text-slate-700"
            >
              <Link2 className="h-4 w-4 text-indigo-600" />
              <span>Mã ghép đôi 6 số trên TV</span>
            </label>
            <input
              id="pairing-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="Ví dụ: 842915"
              value={pairingCode}
              onChange={(e) =>
                setPairingCode(e.target.value.replace(/\D/g, '').slice(0, 6))
              }
              className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3.5 text-center text-2xl font-extrabold tracking-[0.25em] text-slate-900 placeholder:text-slate-400 placeholder:tracking-normal placeholder:text-base placeholder:font-normal focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/15"
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="parent-pin"
              className="flex items-center justify-between text-sm font-bold text-slate-700"
            >
              <span className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-indigo-600" />
                <span>Mã PIN Phụ huynh</span>
              </span>
              <span className="text-xs font-medium text-slate-500">
                Mặc định lần đầu: 1234
              </span>
            </label>
            <div className="relative">
              <input
                id="parent-pin"
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                placeholder="Nhập 4 số PIN"
                value={pinCode}
                onChange={(e) =>
                  setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                }
                className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3.5 pr-12 text-center text-2xl font-extrabold tracking-[0.35em] text-slate-900 placeholder:text-slate-400 placeholder:tracking-normal placeholder:text-base placeholder:font-normal focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/15"
              />
              <button
                type="button"
                onClick={() => setShowPin((v) => !v)}
                aria-label={showPin ? 'Ẩn mã PIN' : 'Hiện mã PIN'}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-xl p-2 text-slate-500 hover:bg-slate-200/70"
              >
                {showPin ? (
                  <EyeOff className="h-5 w-5" />
                ) : (
                  <Eye className="h-5 w-5" />
                )}
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-sm font-semibold text-red-700">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !isSupabaseConfigured}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#2563eb] to-[#ff4d8d] hover:opacity-95 active:scale-[0.99] disabled:opacity-50 px-6 py-4 text-base font-extrabold text-white shadow-md shadow-[#ff4d8d]/25 transition"
          >
            {submitting ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>Đang kết nối với TV...</span>
              </>
            ) : (
              <span>Kết nối &amp; Quản lý TV</span>
            )}
          </button>

          <button
            type="button"
            onClick={onUseDemoMode}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-6 py-3.5 text-sm font-extrabold text-emerald-800 transition"
          >
            <span>Xem thử giao diện Demo (không cần Supabase)</span>
          </button>
        </form>

        {/* Link mở nhanh giao diện /tv khi test trên cùng máy */}
        <div className="text-center">
          <Link
            to="/tv"
            className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 transition"
          >
            <Tv className="h-4 w-4" />
            <span>Mở giao diện màn hình TV (/tv)</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
