import { useEffect, useRef, useState } from 'react';
import { BookOpen, KeyRound, Lock, Power, ShieldAlert } from 'lucide-react';
import {
  formatWatchedSummary,
  getUpcomingSchedule,
} from '../../../data/mockData';
import { tvFocusClass } from '../../../hooks/useSpatialNav';
import { normalizeTvKey } from '../../../lib/tizenKeys';
import type {
  HardLockReason,
  HouseholdConfig,
  TimetableDay,
} from '../../../types/tv';

interface HardLockOverlayProps {
  open: boolean;
  reason: HardLockReason;
  pinModalOpen: boolean;
  household: HouseholdConfig;
  timetable: TimetableDay[];
  watchedSeconds: number;
  dailyLimitMinutes: number;
  bonusMinutes: number;
  powerOffStatus?: string | null;
  onPowerOffTimeout?: () => void;
  onRequestPin: (initialDigit?: string) => void;
}

const POWER_OFF_COUNTDOWN_SECONDS = 60;

export function HardLockOverlay({
  open,
  reason,
  pinModalOpen,
  household,
  timetable,
  watchedSeconds,
  dailyLimitMinutes,
  bonusMinutes,
  powerOffStatus,
  onPowerOffTimeout,
  onRequestPin,
}: HardLockOverlayProps) {
  const [countdown, setCountdown] = useState(POWER_OFF_COUNTDOWN_SECONDS);
  const [powerOffTriggered, setPowerOffTriggered] = useState(false);
  const [lockedNotice, setLockedNotice] = useState<string | null>(null);

  const noticeTimeoutRef = useRef<number | null>(null);

  // Reset bộ đếm 60 giây khi màn hình khóa đỏ mới mở
  useEffect(() => {
    if (!open) {
      setCountdown(POWER_OFF_COUNTDOWN_SECONDS);
      setPowerOffTriggered(false);
      setLockedNotice(null);
      return;
    }
    setCountdown(POWER_OFF_COUNTDOWN_SECONDS);
    setPowerOffTriggered(false);
  }, [open]);

  // Đếm ngược 60 giây tự tắt TV (tạm dừng khi phụ huynh đang mở PinModal)
  useEffect(() => {
    if (!open || pinModalOpen || powerOffTriggered) return;

    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [open, pinModalOpen, powerOffTriggered]);

  useEffect(() => {
    if (open && countdown === 0 && !powerOffTriggered) {
      setPowerOffTriggered(true);
      onPowerOffTimeout?.();
    }
  }, [open, countdown, powerOffTriggered, onPowerOffTimeout]);

  // Khóa cứng toàn bộ phím thoát; hỗ trợ tối ưu Samsung SolarCell Remote (không có phím số):
  // - Nhấn Enter trên nút đang focus sẵn -> mở PinModal bàn phím số ảo 3x4
  // - Nhấn phím số 0-9 (PC / Remote thường) -> mở ngay PinModal kèm chữ số đầu tiên
  useEffect(() => {
    if (!open || pinModalOpen) return;

    try {
      window.focus();
    } catch {
      // Bỏ qua
    }

    const showHint = (message: string) => {
      setLockedNotice(message);
      if (noticeTimeoutRef.current) {
        window.clearTimeout(noticeTimeoutRef.current);
      }
      noticeTimeoutRef.current = window.setTimeout(() => {
        setLockedNotice(null);
      }, 3200);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const normalized = normalizeTvKey(event);

      // Chặn hoàn toàn mọi phím điều hướng/thoát ra ngoài
      event.preventDefault();
      event.stopPropagation();

      if (normalized.action === 'DIGIT' && normalized.digit) {
        onRequestPin(normalized.digit);
        return;
      }

      if (normalized.action === 'ENTER') {
        onRequestPin();
        return;
      }

      if (normalized.action === 'BACK') {
        showHint(
          'Phím thoát đã bị khóa cứng! Nhấn OK / Enter vào nút "Mở khóa bằng mã PIN (Phụ huynh)" để nhập PIN.',
        );
      } else {
        showHint(
          'TV đã khóa. Nhấn OK / Enter để mở bàn phím nhập mã PIN phụ huynh.',
        );
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      if (noticeTimeoutRef.current) {
        window.clearTimeout(noticeTimeoutRef.current);
      }
    };
  }, [open, pinModalOpen, onRequestPin]);

  if (!open) return null;

  const upcoming = getUpcomingSchedule(timetable);
  const totalLimitMinutes = dailyLimitMinutes + bonusMinutes;
  const countdownPercent = Math.round(
    (countdown / POWER_OFF_COUNTDOWN_SECONDS) * 100,
  );

  const quietRangeText = `${household.quiet_start_time || '21:30'} – ${
    household.quiet_end_time || '06:30'
  }`;

  const badgeLabel =
    reason === 'quiet'
      ? `KHÓA CỨNG TV — KHUNG GIỜ CẤM XEM (${quietRangeText})`
      : reason === 'remote'
        ? 'KHÓA CỨNG TV — PHỤ HUYNH ĐÃ KHÓA TỪ ĐIỆN THOẠI'
        : reason === 'dev'
          ? 'KHÓA CỨNG TV (Chế độ kiểm thử F3)'
          : 'KHÓA CỨNG TV — HẾT THỜI GIAN XEM HÔM NAY';

  const headlineText =
    reason === 'quiet'
      ? household.quiet_label?.trim() || 'Đang trong giờ nghỉ ngơi / học bài'
      : 'Đã xem quá thời gian quy định';

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label="Đã xem quá thời gian quy định"
      className={`fixed top-0 right-0 bottom-0 left-0 z-50 flex flex-col justify-between p-8 lg:p-12 text-white ${
        powerOffTriggered
          ? 'bg-slate-950'
          : 'bg-gradient-to-br from-red-950 via-red-900 to-rose-950'
      }`}
    >
      {/* Hàng trên: Trạng thái khóa cứng & bộ đếm ngược 60s */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-3 rounded-full bg-red-500/25 border border-red-300/45 px-5 py-2.5 text-lg lg:text-xl font-bold text-red-100">
          <ShieldAlert className="h-6 w-6 text-yellow-300" />
          <span>{badgeLabel}</span>
        </div>

        <div className="flex items-center gap-3 rounded-2xl bg-black/45 border border-red-400/40 px-6 py-3 text-xl lg:text-2xl font-extrabold">
          <Power
            className={`h-7 w-7 ${
              powerOffTriggered ? 'text-red-500' : 'text-yellow-300'
            }`}
          />
          {powerOffTriggered ? (
            <span className="text-red-300">Đã kích hoạt tắt TV tự động</span>
          ) : (
            <span>
              Tự tắt TV sau{' '}
              <span className="text-yellow-300 tabular-nums text-3xl">
                {countdown}s
              </span>
            </span>
          )}
        </div>
      </div>

      {/* Nội dung chính */}
      <div className="mx-auto my-auto grid w-full max-w-6xl grid-cols-1 lg:grid-cols-12 gap-8 items-center py-6">
        <div className="lg:col-span-7 space-y-6">
          <div className="inline-flex h-20 w-20 items-center justify-center rounded-3xl bg-red-500/30 border-2 border-red-300/50">
            <Lock className="h-11 w-11 text-yellow-300" />
          </div>

          <h1 className="text-4xl lg:text-6xl font-extrabold tracking-tight leading-tight">
            {headlineText}
          </h1>

          <p className="text-xl lg:text-2xl text-red-100/90 leading-relaxed">
            {powerOffTriggered
              ? powerOffStatus ||
                'Hệ thống đã gửi lệnh tắt nguồn TV và giữ màn hình khóa cứng cho đến ngày mai hoặc khi phụ huynh nhập mã PIN.'
              : reason === 'quiet'
                ? `TV đang tự động khóa trong khung giờ quy định (${quietRangeText}). Hãy cất điều khiển, nghỉ ngơi hoặc học bài đúng giờ nhé con!`
                : reason === 'remote'
                  ? 'Bố/Mẹ đã tạm khóa TV từ điện thoại. Con hãy nghỉ mắt và chuẩn bị theo lịch học nhé!'
                  : 'Con đã dùng hết thời gian xem TV hôm nay rồi! Hãy tắt TV, cất điều khiển và chuẩn bị học bài nhé.'}
          </p>

          {/* Thống kê tổng thời gian đã xem */}
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-3xl bg-black/40 border border-red-400/35 p-5">
              <div className="text-base lg:text-lg text-red-200">
                Tổng thời gian đã xem
              </div>
              <div className="mt-1 text-3xl lg:text-4xl font-extrabold text-yellow-300 tabular-nums">
                {formatWatchedSummary(watchedSeconds)}
              </div>
            </div>
            <div className="rounded-3xl bg-black/40 border border-red-400/35 p-5">
              <div className="text-base lg:text-lg text-red-200">
                Hạn mức hôm nay
              </div>
              <div className="mt-1 text-3xl lg:text-4xl font-extrabold text-white tabular-nums">
                {totalLimitMinutes} phút
                {bonusMinutes > 0 && (
                  <span className="ml-2 text-lg font-semibold text-emerald-300">
                    (+{bonusMinutes}p)
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Thanh đếm ngược 60 giây */}
          {!powerOffTriggered && (
            <div className="space-y-2">
              <div className="flex justify-between text-base lg:text-lg text-red-100 font-medium">
                <span>Đếm ngược tự động tắt TV (LAN / SmartThings)</span>
                <span className="tabular-nums font-bold text-yellow-300">
                  {countdown} / {POWER_OFF_COUNTDOWN_SECONDS} giây
                </span>
              </div>
              <div className="h-4 w-full overflow-hidden rounded-full bg-black/50 border border-red-400/35">
                <div
                  className="h-full bg-yellow-400 transition-all duration-1000 ease-linear"
                  style={{ width: `${countdownPercent}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Cột phải: Lịch học buổi kế tiếp */}
        <div className="lg:col-span-5 rounded-3xl bg-black/45 border-2 border-red-400/40 p-6 lg:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/30 text-yellow-300">
              <BookOpen className="h-7 w-7" />
            </div>
            <div>
              <div className="text-base text-red-200 font-semibold uppercase tracking-wide">
                {upcoming.title}
              </div>
              <div className="text-2xl lg:text-3xl font-extrabold text-white">
                {upcoming.dayLabel} • {upcoming.sessionLabel}
              </div>
            </div>
          </div>

          {(household.school_name || household.class_name) && (
            <div className="text-base text-red-200 font-medium">
              {[household.school_name, household.class_name]
                .filter(Boolean)
                .join(' • ')}
            </div>
          )}

          <ul className="space-y-2.5">
            {upcoming.subjects.map((subject, idx) => (
              <li
                key={`${subject}-${idx}`}
                className="flex items-center gap-3 rounded-2xl bg-red-950/80 px-4 py-3 text-xl font-semibold text-white border border-red-400/25"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-red-500/35 text-yellow-300 text-base font-bold">
                  {idx + 1}
                </span>
                <span>{subject}</span>
              </li>
            ))}
          </ul>

          {household.duty_note && (
            <div className="rounded-2xl bg-yellow-400/15 border border-yellow-300/40 px-4 py-3 text-base lg:text-lg text-yellow-100">
              <span className="font-bold text-yellow-300">Ghi chú trực: </span>
              {household.duty_note}
            </div>
          )}
        </div>
      </div>

      {/* Hàng dưới: Nút focus sẵn tối ưu cho Samsung SolarCell Remote (không cần phím số cứng) */}
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-3">
        {lockedNotice && (
          <div className="rounded-2xl bg-black/75 border border-yellow-400/60 px-5 py-3 text-lg font-semibold text-yellow-200 text-center">
            {lockedNotice}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-black/45 border border-red-400/35 px-6 py-4">
          <div className="flex items-center gap-3 text-lg lg:text-xl text-red-100">
            <KeyRound className="h-6 w-6 text-yellow-300 shrink-0" />
            <span>
              <strong>SolarCell Remote:</strong> Nhấn{' '}
              <kbd className="rounded bg-white/15 px-2 py-0.5 font-mono text-yellow-300">
                OK / Enter
              </kbd>{' '}
              để mở bàn phím số ảo nhập PIN (+15 phút)
            </span>
          </div>

          <button
            type="button"
            tabIndex={-1}
            onClick={() => onRequestPin()}
            className={`flex items-center gap-3 rounded-2xl bg-yellow-400 px-8 py-4 text-xl lg:text-2xl font-extrabold text-slate-950 cursor-pointer ${tvFocusClass(
              !pinModalOpen,
            )}`}
          >
            <KeyRound className="h-6 w-6" />
            <span>Mở khóa bằng mã PIN (Phụ huynh)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
