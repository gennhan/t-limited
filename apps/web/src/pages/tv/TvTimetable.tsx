import { useRef } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  ClipboardList,
  GraduationCap,
  Moon,
  Sun,
} from 'lucide-react';
import {
  formatClockTime,
  formatVietnameseDate,
  formatWatchedSummary,
  getVietnameseDayOfWeek,
} from '../../data/mockData';
import { tvFocusClass, useSpatialNav } from '../../hooks/useSpatialNav';
import type { HouseholdConfig, TimetableDay } from '../../types/tv';

interface TvTimetableProps {
  now: Date;
  household: HouseholdConfig;
  timetable: TimetableDay[];
  watchedSeconds: number;
  totalLimitMinutes: number;
  remainingSeconds: number;
  progressPercent: number;
  navEnabled: boolean;
  onBack: () => void;
}

export function TvTimetable({
  now,
  household,
  timetable,
  watchedSeconds,
  totalLimitMinutes,
  remainingSeconds,
  progressPercent,
  navEnabled,
  onBack,
}: TvTimetableProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const todayVnDay = getVietnameseDayOfWeek(now);
  const remainingMinutes = Math.ceil(remainingSeconds / 60);

  const { isFocused, getItemProps } = useSpatialNav({
    containerRef,
    enabled: navEnabled,
    initialFocusId: 'timetable-back',
    onBack,
    deps: [navEnabled],
  });

  const progressBarColor =
    progressPercent >= 90
      ? 'bg-gradient-to-r from-rose-500 to-red-500'
      : progressPercent >= 70
        ? 'bg-gradient-to-r from-amber-400 to-[#ff4d8d]'
        : 'bg-gradient-to-r from-[#38bdf8] via-[#6366f1] to-[#ff4d8d]';

  return (
    <div
      ref={containerRef}
      className="min-h-screen tv-cosmic-bg text-[#f8faff] p-6 lg:p-10 flex flex-col gap-6"
    >
      {/* Layout 2 cột chuẩn TV 10-foot */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* CỘT TRÁI: Đồng hồ lớn + Ngày + Tiến độ xem + Ghi chú trực + Nút Quay lại */}
        <aside className="lg:col-span-4 flex flex-col justify-between gap-6 rounded-3xl bg-[#151936]/95 border border-[#93b2ff]/20 p-6 lg:p-8 shadow-xl">
          <div className="space-y-6">
            {/* Trường & Lớp */}
            <div className="flex items-center gap-3 text-sky-300">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#ff4d8d] to-[#2f80ff] text-white shadow-md">
                <GraduationCap className="h-7 w-7" />
              </div>
              <div>
                <div className="font-display text-xl font-extrabold text-white">
                  {household.school_name || 'Chưa cập nhật tên trường'}
                </div>
                <div className="text-base font-bold text-[#ff85b8]">
                  {[household.class_name, household.family_name]
                    .filter(Boolean)
                    .join(' • ')}
                </div>
              </div>
            </div>

            {/* Đồng hồ số cỡ lớn */}
            <div className="rounded-3xl bg-[#0c0e22] border border-[#38bdf8]/30 p-6 text-center space-y-2">
              <div className="text-6xl xl:text-7xl font-extrabold tracking-tight text-white tabular-nums">
                {formatClockTime(now, true)}
              </div>
              <div className="text-xl lg:text-2xl font-bold text-[#7dd3fc]">
                {formatVietnameseDate(now)}
              </div>
            </div>

            {/* Thanh tiến độ xem TV hôm nay */}
            <div className="rounded-3xl bg-[#0c0e22] border border-[#ff4d8d]/30 p-5 space-y-3">
              <div className="flex items-center justify-between text-lg font-bold">
                <span className="text-[#cbd5f5]">Năng lượng xem hôm nay</span>
                <span className="text-[#ff85b8] tabular-nums">
                  Còn {remainingMinutes}p
                </span>
              </div>
              <div className="text-2xl font-extrabold text-white tabular-nums">
                {formatWatchedSummary(watchedSeconds)}{' '}
                <span className="text-lg font-semibold text-[#9aa9cc]">
                  / {totalLimitMinutes} phút
                </span>
              </div>
              <div className="h-4 w-full overflow-hidden rounded-full bg-[#1e254b]">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${progressBarColor}`}
                  style={{ width: `${Math.max(progressPercent, watchedSeconds > 0 ? 4 : 0)}%` }}
                />
              </div>
            </div>

            {/* Ghi chú trực nhật & nhắc việc */}
            <div className="rounded-3xl bg-amber-500/15 border-2 border-amber-400/40 p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-lg font-extrabold text-amber-300">
                <ClipboardList className="h-6 w-6" />
                <span>Ghi chú trực & Nhắc việc</span>
              </div>
              <p className="text-lg lg:text-xl leading-relaxed text-amber-50 font-medium">
                {household.duty_note ||
                  'Chưa có ghi chú trực nhật. Phụ huynh có thể thêm tại trang /parent.'}
              </p>
            </div>
          </div>

          {/* Nút Quay lại */}
          <button
            type="button"
            {...getItemProps('timetable-back', onBack, 'two-col-left')}
            className={`flex w-full items-center justify-center gap-3 rounded-2xl bg-yellow-400 px-6 py-4 text-2xl font-extrabold text-slate-950 cursor-pointer ${tvFocusClass(
              isFocused('timetable-back'),
            )}`}
          >
            <ArrowLeft className="h-7 w-7" />
            <span>Về danh sách video</span>
          </button>
        </aside>

        {/* CỘT PHẢI: Bảng Thời khóa biểu Thứ 2 – Thứ 7 */}
        <section className="lg:col-span-8 flex flex-col rounded-3xl bg-[#151936]/95 border border-[#93b2ff]/20 p-6 lg:p-8 space-y-5 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#93b2ff]/20 pb-4">
            <div className="flex items-center gap-3">
              <CalendarDays className="h-8 w-8 text-[#ff85b8]" />
              <h1 className="font-display text-3xl lg:text-4xl font-extrabold text-white">
                Thời khóa biểu (Thứ 2 – Thứ 7)
              </h1>
            </div>

            <div className="flex items-center gap-4 text-base font-bold">
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 border border-amber-400/35 px-3.5 py-1.5 text-amber-200">
                <Sun className="h-5 w-5 text-amber-300" />
                Buổi Sáng
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#ff4d8d]/15 border border-[#ff4d8d]/35 px-3.5 py-1.5 text-[#ffb3d1]">
                <Moon className="h-5 w-5 text-[#ff85b8]" />
                Buổi Chiều
              </span>
            </div>
          </div>

          <div className="flex-1 flex flex-col gap-3.5">
            {timetable.map((day) => {
              const isToday = day.dayOfWeek === todayVnDay;
              const isNextMonday = todayVnDay === 8 && day.dayOfWeek === 2;
              const focusId = `tt-day-${day.dayOfWeek}`;
              const focused = isFocused(focusId);

              return (
                <div
                  key={day.dayOfWeek}
                  {...getItemProps(focusId, () => undefined, 'two-col-right')}
                  className={`grid grid-cols-1 md:grid-cols-12 items-center gap-4 rounded-2xl border-2 px-5 py-4 cursor-pointer ${
                    isToday
                      ? 'bg-gradient-to-r from-[#ff4d8d]/20 to-[#2f80ff]/25 border-[#ff7ab0]'
                      : 'bg-[#0c0e22]/85 border-[#93b2ff]/20'
                  } ${tvFocusClass(focused)}`}
                >
                  {/* Thứ trong tuần */}
                  <div className="md:col-span-2 flex md:flex-col items-center md:items-start gap-2">
                    <span className="font-display text-2xl font-extrabold text-white">
                      {day.dayLabel}
                    </span>
                    {isToday && (
                      <span className="rounded-full bg-gradient-to-r from-[#ff4d8d] to-[#2f80ff] px-3 py-0.5 text-xs font-extrabold uppercase text-white">
                        Hôm nay
                      </span>
                    )}
                    {isNextMonday && (
                      <span className="rounded-full bg-[#38bdf8] px-3 py-0.5 text-xs font-extrabold uppercase text-[#0c0e22]">
                        Ngày mai
                      </span>
                    )}
                  </div>

                  {/* Buổi Sáng */}
                  <div className="md:col-span-5 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                      <Sun className="h-4 w-4" />
                      <span>Sáng</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {day.morningSubjects.length > 0 ? (
                        day.morningSubjects.map((subj, idx) => (
                          <span
                            key={`${day.dayOfWeek}-m-${idx}`}
                            className="rounded-xl bg-[#1c2247] border border-[#38bdf8]/35 px-3 py-1.5 text-base lg:text-lg font-semibold text-white"
                          >
                            {subj}
                          </span>
                        ))
                      ) : (
                        <span className="text-base italic text-slate-500">
                          Chưa có lịch sáng
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Buổi Chiều */}
                  <div className="md:col-span-5 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#ff85b8]">
                      <Moon className="h-4 w-4" />
                      <span>Chiều</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {day.afternoonSubjects.length > 0 ? (
                        day.afternoonSubjects.map((subj, idx) => (
                          <span
                            key={`${day.dayOfWeek}-a-${idx}`}
                            className="rounded-xl bg-[#1c2247] border border-[#ff4d8d]/35 px-3 py-1.5 text-base lg:text-lg font-semibold text-slate-100"
                          >
                            {subj}
                          </span>
                        ))
                      ) : (
                        <span className="text-base italic text-slate-500">
                          Chưa có lịch chiều
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
