import { useEffect, useRef, useState } from 'react';
import { BookOpen, Clock, Info, Sparkles } from 'lucide-react';
import {
  formatWatchedSummary,
  getUpcomingSchedule,
} from '../../../data/mockData';
import { tvFocusClass, useSpatialNav } from '../../../hooks/useSpatialNav';
import type {
  HouseholdConfig,
  SoftWarnReason,
  TimetableDay,
} from '../../../types/tv';

interface SoftWarnOverlayProps {
  open: boolean;
  reason: SoftWarnReason;
  household: HouseholdConfig;
  timetable: TimetableDay[];
  watchedSeconds: number;
  totalLimitMinutes: number;
  remainingSeconds: number;
  progressPercent: number;
  onDismiss: () => void;
}

const AUTO_DISMISS_SECONDS = 15;

export function SoftWarnOverlay({
  open,
  reason,
  household,
  timetable,
  watchedSeconds,
  totalLimitMinutes,
  remainingSeconds,
  progressPercent,
  onDismiss,
}: SoftWarnOverlayProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [countdown, setCountdown] = useState(AUTO_DISMISS_SECONDS);

  useEffect(() => {
    if (!open) return;
    setCountdown(AUTO_DISMISS_SECONDS);

    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [open]);

  useEffect(() => {
    if (open && countdown === 0) {
      onDismiss();
    }
  }, [open, countdown, onDismiss]);

  const { isFocused, getItemProps } = useSpatialNav({
    containerRef,
    enabled: open,
    initialFocusId: 'soft-warn-continue',
    onBack: onDismiss,
    deps: [open],
  });

  if (!open) return null;

  const upcoming = getUpcomingSchedule(timetable);
  const remainingMinutes = Math.ceil(remainingSeconds / 60);
  const countdownPercent = Math.round((countdown / AUTO_DISMISS_SECONDS) * 100);

  const reasonBadge =
    reason === 'final5'
      ? 'Chỉ còn dưới 5 phút cuối hôm nay'
      : reason === 'dev'
        ? 'Chế độ kiểm thử nhanh (Phím F2)'
        : `Nhắc định kỳ mỗi ${household.soft_warn_interval_minutes} phút`;

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label="Nhắc nhở thời gian xem TV"
      className="fixed top-0 right-0 bottom-0 left-0 z-40 flex flex-col justify-between bg-gradient-to-br from-[#0e1748] via-[#1b2e83] to-[#311b63] p-8 lg:p-12 text-white"
    >
      {/* Hàng trên: Nhãn nhắc nhở & đếm ngược tự đóng */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-3 rounded-full bg-sky-400/20 border border-sky-300/40 px-5 py-2.5 text-lg lg:text-xl font-semibold text-sky-100">
          <Sparkles className="h-6 w-6 text-yellow-300" />
          <span>{reasonBadge}</span>
        </div>

        <div className="flex items-center gap-3 rounded-2xl bg-blue-950/70 border border-sky-400/30 px-5 py-2.5 text-lg lg:text-xl font-semibold">
          <Clock className="h-6 w-6 text-sky-300" />
          <span>
            Tự đóng sau{' '}
            <span className="text-yellow-300 font-extrabold tabular-nums">
              {countdown}s
            </span>
          </span>
        </div>
      </div>

      {/* Nội dung trung tâm */}
      <div className="mx-auto my-auto grid w-full max-w-6xl grid-cols-1 lg:grid-cols-12 gap-8 items-center py-6">
        {/* Cột trái: Thông điệp & thanh tiến độ thời gian */}
        <div className="lg:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 text-sky-200 text-xl font-medium">
            <Info className="h-6 w-6" />
            <span>{household.family_name}</span>
          </div>

          <h1 className="font-display text-4xl lg:text-6xl font-extrabold tracking-tight leading-tight text-white">
            Xem ít thôi, nhớ lịch học nhé!
          </h1>

          <p className="text-xl lg:text-2xl text-sky-100/90 leading-relaxed">
            Cho đôi mắt nghỉ ngơi một chút, uống ngụm nước và chuẩn bị tốt cho
            buổi học sắp tới nhé con.
          </p>

          {/* Thanh tiến độ thời gian đã xem */}
          <div className="rounded-3xl bg-blue-950/70 border border-sky-400/30 p-6 space-y-4">
            <div className="flex items-end justify-between gap-4">
              <div>
                <div className="text-base lg:text-lg text-sky-200 font-medium">
                  Thời gian xem hôm nay
                </div>
                <div className="text-3xl lg:text-4xl font-extrabold text-white tabular-nums mt-1">
                  {formatWatchedSummary(watchedSeconds)}{' '}
                  <span className="text-sky-300 text-2xl font-semibold">
                    / {totalLimitMinutes} phút
                  </span>
                </div>
              </div>
              <div className="text-right">
                <div className="text-base lg:text-lg text-sky-200">Còn lại</div>
                <div className="text-2xl lg:text-3xl font-bold text-yellow-300 tabular-nums">
                  {remainingMinutes} phút
                </div>
              </div>
            </div>

            <div className="h-5 w-full overflow-hidden rounded-full bg-[#0c0e22]/70 border border-[#38bdf8]/40">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#38bdf8] via-[#a855f7] to-[#ff4d8d] transition-all duration-300"
                style={{ width: `${Math.max(4, progressPercent)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Cột phải: Tóm tắt Thời khóa biểu */}
        <div className="lg:col-span-5 rounded-3xl bg-blue-950/75 border-2 border-sky-400/35 p-6 lg:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/25 text-sky-200">
              <BookOpen className="h-7 w-7" />
            </div>
            <div>
              <div className="text-base text-sky-300 font-semibold uppercase tracking-wide">
                {upcoming.title}
              </div>
              <div className="text-2xl lg:text-3xl font-extrabold text-white">
                {upcoming.dayLabel} • {upcoming.sessionLabel}
              </div>
            </div>
          </div>

          <ul className="space-y-2.5">
            {upcoming.subjects.map((subject, idx) => (
              <li
                key={`${subject}-${idx}`}
                className="flex items-center gap-3 rounded-2xl bg-blue-900/80 px-4 py-3 text-xl font-semibold text-white border border-sky-400/20"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-500/30 text-sky-200 text-base font-bold">
                  {idx + 1}
                </span>
                <span>{subject}</span>
              </li>
            ))}
          </ul>

          {household.duty_note && (
            <div className="rounded-2xl bg-amber-400/15 border border-amber-300/35 px-4 py-3 text-base lg:text-lg text-amber-100">
              <span className="font-bold text-amber-300">Nhắc việc: </span>
              {household.duty_note}
            </div>
          )}
        </div>
      </div>

      {/* Hàng dưới: Thanh đếm ngược & Nút đóng */}
      <div className="mx-auto flex w-full max-w-6xl flex-col sm:flex-row items-center justify-between gap-5">
        <div className="w-full sm:max-w-md space-y-2">
          <div className="text-base text-sky-200">
            Thanh đếm ngược tự đóng ({countdown} / {AUTO_DISMISS_SECONDS} giây)
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-blue-950">
            <div
              className="h-full bg-yellow-300 transition-all duration-1000 ease-linear"
              style={{ width: `${countdownPercent}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          {...getItemProps('soft-warn-continue', onDismiss, 'soft-warn')}
          className={`rounded-2xl bg-yellow-400 px-10 py-4 text-2xl font-extrabold text-slate-950 cursor-pointer ${tvFocusClass(
            isFocused('soft-warn-continue'),
          )}`}
        >
          Đã hiểu, tiếp tục xem (Enter)
        </button>
      </div>
    </div>
  );
}
