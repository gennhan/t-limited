import { useState, type FormEvent } from 'react';
import {
  Clock,
  Loader2,
  Lock,
  MessageSquareText,
  PlayCircle,
  PlusCircle,
  Power,
  Send,
  Tv,
  Unlock,
} from 'lucide-react';
import {
  formatWatchedSummary,
  getVietnamDateKey,
} from '../../data/mockData';
import { triggerLanLaunchAppApi } from '../../lib/mediaApi';
import { callAddBonusMinutes, sendTvCommand } from '../../lib/supabase';
import type { DailyUsageRow, HouseholdConfig } from '../../types/tv';

interface DashboardTabProps {
  household: HouseholdConfig;
  usage: DailyUsageRow | null;
  isDemoMode?: boolean;
  onUsageUpdated: (usage: DailyUsageRow) => void;
  onNotify: (message: string, isError?: boolean) => void;
}

const QUICK_MESSAGES = [
  'Đến giờ học bài rồi!',
  'Ăn cơm thôi con!',
  'Nghỉ mắt 10 phút nhé!',
  'Đi ngủ thôi!',
];

export function DashboardTab({
  household,
  usage,
  isDemoMode = false,
  onUsageUpdated,
  onNotify,
}: DashboardTabProps) {
  const [customMessage, setCustomMessage] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmPowerOff, setConfirmPowerOff] = useState(false);

  const watchedSeconds = usage?.watched_seconds ?? 0;
  const bonusMinutes = usage?.bonus_minutes ?? 0;
  const totalLimitMinutes = household.daily_limit_minutes + bonusMinutes;
  const totalLimitSeconds = totalLimitMinutes * 60;
  const remainingMinutes = Math.max(
    0,
    Math.ceil((totalLimitSeconds - watchedSeconds) / 60),
  );
  const progressPercent =
    totalLimitSeconds > 0
      ? Math.min(100, Math.round((watchedSeconds / totalLimitSeconds) * 100))
      : 100;

  const progressColor =
    progressPercent >= 90
      ? 'bg-gradient-to-r from-rose-500 to-red-600'
      : progressPercent >= 70
        ? 'bg-gradient-to-r from-amber-400 to-[#ff4d8d]'
        : 'bg-gradient-to-r from-[#2563eb] to-[#ff4d8d]';

  const handleAddBonus = async (minutes: number) => {
    if (isDemoMode) {
      onUsageUpdated({
        household_id: household.id,
        usage_date: getVietnamDateKey(),
        watched_seconds: watchedSeconds,
        bonus_minutes: bonusMinutes + minutes,
      });
      onNotify(`[Demo] Đã cộng thêm +${minutes} phút!`);
      return;
    }

    setBusyAction(`bonus-${minutes}`);
    try {
      const updated = await callAddBonusMinutes({
        householdId: household.id,
        usageDate: getVietnamDateKey(),
        minutes,
      });
      onUsageUpdated(updated);
      await sendTvCommand(household.id, 'add_bonus', { minutes });
      onNotify(`Đã cộng thêm +${minutes} phút và đồng bộ lên TV!`);
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Không thể cộng thêm phút.',
        true,
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleLockNow = async () => {
    if (isDemoMode) {
      onNotify('[Demo] Đã gửi lệnh khóa cứng màn hình đỏ lên TV!');
      return;
    }
    setBusyAction('lock');
    try {
      await sendTvCommand(household.id, 'lock_now');
      onNotify('Đã gửi lệnh khóa cứng màn hình đỏ lên TV!');
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Gửi lệnh khóa thất bại.',
        true,
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleUnlock = async () => {
    const needAutoBonus = remainingMinutes <= 0;
    if (isDemoMode) {
      if (needAutoBonus) {
        onUsageUpdated({
          household_id: household.id,
          usage_date: getVietnamDateKey(),
          watched_seconds: watchedSeconds,
          bonus_minutes: bonusMinutes + 15,
        });
        onNotify('[Demo] Đã hết giờ gốc — đã mở khóa và gia hạn +15 phút!');
      } else {
        onNotify('[Demo] Đã gửi lệnh mở khóa TV từ xa!');
      }
      return;
    }
    setBusyAction('unlock');
    try {
      if (needAutoBonus) {
        const updated = await callAddBonusMinutes({
          householdId: household.id,
          usageDate: getVietnamDateKey(),
          minutes: 15,
        });
        onUsageUpdated(updated);
        await sendTvCommand(household.id, 'add_bonus', { minutes: 15 });
        onNotify('Hết giờ quy định — đã mở khóa & gia hạn thêm +15 phút!');
      } else {
        await sendTvCommand(household.id, 'unlock');
        onNotify('Đã gửi lệnh mở khóa TV từ xa!');
      }
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Gửi lệnh mở khóa thất bại.',
        true,
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleLaunchKidSafeLan = async () => {
    const mediaUrl = (household.media_server_url ?? '').trim();
    if (!mediaUrl) {
      onNotify('Cần cấu hình Media Server URL trong tab Cài đặt để mở TV qua LAN.', true);
      return;
    }
    if (isDemoMode) {
      onNotify('[Demo] Đã gửi lệnh mở thẳng ứng dụng KidSafe TV qua mạng LAN!');
      return;
    }
    setBusyAction('launch');
    try {
      const res = await triggerLanLaunchAppApi(
        mediaUrl,
        household.media_server_token ?? '',
      );
      onNotify(res.message || 'Đã gửi lệnh mở KidSafe TV lên màn hình Samsung TV!');
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Không gọi được lệnh mở TV qua LAN.',
        true,
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handlePowerOff = async () => {
    if (!confirmPowerOff) {
      setConfirmPowerOff(true);
      window.setTimeout(() => setConfirmPowerOff(false), 5000);
      return;
    }

    setConfirmPowerOff(false);
    if (isDemoMode) {
      onNotify('[Demo] Đã gửi lệnh tắt TV (đếm ngược 5 giây trên TV)!');
      return;
    }
    setBusyAction('power');
    try {
      await sendTvCommand(household.id, 'power_off');
      onNotify('Đã gửi lệnh tắt nguồn TV (đếm ngược 5 giây trên TV)!');
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Gửi lệnh tắt TV thất bại.',
        true,
      );
    } finally {
      setBusyAction(null);
    }
  };

  const sendMessageText = async (text: string) => {
    const cleaned = text.trim();
    if (!cleaned) return;

    if (isDemoMode) {
      setCustomMessage('');
      onNotify(`[Demo] Đã gửi lên TV: "${cleaned}"`);
      return;
    }

    setBusyAction('message');
    try {
      await sendTvCommand(household.id, 'message', { text: cleaned });
      setCustomMessage('');
      onNotify(`Đã gửi lên TV: "${cleaned}"`);
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Không gửi được tin nhắn.',
        true,
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessageText(customMessage);
  };

  return (
    <div className="space-y-4">
      {/* 1. Thẻ Tiến độ xem hôm nay + Video bé đang xem */}
      <section className="rounded-3xl bg-white border border-[#e3e8ff] p-5 shadow-[0_6px_18px_rgba(37,99,235,0.06)] space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              <Clock className="h-4 w-4 text-[#2563eb]" />
              <span>Thời gian xem hôm nay</span>
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-display text-3xl font-extrabold text-[#161b3d] tabular-nums">
                {formatWatchedSummary(watchedSeconds)}
              </span>
              <span className="text-base font-semibold text-slate-500">
                / {totalLimitMinutes} phút
              </span>
            </div>
          </div>

          <div className="rounded-2xl bg-gradient-to-br from-[#ffe4f0] to-[#e0edff] border border-[#fbcfe8] px-3.5 py-2 text-right">
            <div className="text-[11px] font-extrabold uppercase text-[#be185d]">
              Còn lại
            </div>
            <div className="text-xl font-extrabold text-[#1d4ed8] tabular-nums">
              {remainingMinutes}p
            </div>
          </div>
        </div>

        {/* Thanh tiến độ */}
        <div className="space-y-1.5">
          <div className="h-3.5 w-full overflow-hidden rounded-full bg-[#e8eeff]">
            <div
              className={`h-full rounded-full transition-all duration-300 ${progressColor}`}
              style={{
                width: `${Math.max(progressPercent, watchedSeconds > 0 ? 4 : 0)}%`,
              }}
            />
          </div>
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>
              Hạn mức gốc: {household.daily_limit_minutes}p
              {bonusMinutes > 0 && (
                <span className="ml-1.5 font-bold text-[#2563eb]">
                  (+{bonusMinutes}p thưởng)
                </span>
              )}
            </span>
            <span className="tabular-nums font-bold text-slate-700">
              {progressPercent}%
            </span>
          </div>
        </div>

        {/* Video bé đang xem */}
        <div className="flex items-center gap-3 rounded-2xl bg-[#f6f8ff] border border-[#dbe4ff] px-4 py-3">
          <PlayCircle className="h-6 w-6 shrink-0 text-[#ff4d8d]" />
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Video bé đang xem
            </div>
            <div className="text-sm font-bold text-[#1e2952] truncate">
              {household.current_video_title || 'Bé đang ở màn hình chọn video'}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Nút điều khiển nhanh 1 tay */}
      <section className="rounded-3xl bg-white border border-[#e3e8ff] p-5 shadow-[0_6px_18px_rgba(37,99,235,0.06)] space-y-3.5">
        <h2 className="font-display text-lg font-extrabold text-[#161b3d]">
          Điều khiển nhanh TV
        </h2>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleAddBonus(15)}
            className="flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-[#eff6ff] hover:bg-[#dbeafe] active:scale-[0.98] border border-[#bfdbfe] py-4 px-3 text-[#1d4ed8] font-extrabold transition disabled:opacity-50"
          >
            {busyAction === 'bonus-15' ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <PlusCircle className="h-6 w-6 text-[#2563eb]" />
            )}
            <span className="text-base">+15 phút</span>
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleAddBonus(30)}
            className="flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-[#fff0f6] hover:bg-[#ffe4f0] active:scale-[0.98] border border-[#fbcfe8] py-4 px-3 text-[#be185d] font-extrabold transition disabled:opacity-50"
          >
            {busyAction === 'bonus-30' ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <PlusCircle className="h-6 w-6 text-[#ff4d8d]" />
            )}
            <span className="text-base">+30 phút</span>
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleLockNow()}
            className="flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-amber-50 hover:bg-amber-100 active:scale-[0.98] border border-amber-200 py-4 px-3 text-amber-900 font-extrabold transition disabled:opacity-50"
          >
            {busyAction === 'lock' ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <Lock className="h-6 w-6 text-amber-600" />
            )}
            <span className="text-base">Khóa TV ngay</span>
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handlePowerOff()}
            className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl active:scale-[0.98] border py-4 px-3 font-extrabold transition disabled:opacity-50 ${
              confirmPowerOff
                ? 'bg-red-600 border-red-700 text-white'
                : 'bg-red-50 hover:bg-red-100 border-red-200 text-red-800'
            }`}
          >
            {busyAction === 'power' ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <Power
                className={`h-6 w-6 ${
                  confirmPowerOff ? 'text-white' : 'text-red-600'
                }`}
              />
            )}
            <span className="text-base">
              {confirmPowerOff ? 'Bấm lại để tắt!' : 'Tắt TV'}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleUnlock()}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#2563eb] to-[#ff4d8d] hover:opacity-95 py-3 px-3 text-sm font-extrabold text-white shadow-sm transition disabled:opacity-50"
          >
            {busyAction === 'unlock' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Unlock className="h-4 w-4 text-white" />
            )}
            <span>
              {remainingMinutes <= 0
                ? 'Mở khóa & cộng +15 phút'
                : 'Mở khóa màn hình đỏ'}
            </span>
          </button>

          {Boolean((household.media_server_url ?? '').trim()) && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleLaunchKidSafeLan()}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#eff6ff] hover:bg-[#dbeafe] border border-[#bfdbfe] py-3 px-3 text-sm font-extrabold text-[#1d4ed8] transition disabled:opacity-50"
            >
              {busyAction === 'launch' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Tv className="h-4 w-4 text-[#2563eb]" />
              )}
              <span>Mở KidSafe TV (LAN)</span>
            </button>
          )}
        </div>
      </section>

      {/* 3. Gửi tin nhắn lên TV */}
      <section className="rounded-3xl bg-white border border-[#e3e8ff] p-5 shadow-[0_6px_18px_rgba(37,99,235,0.06)] space-y-4">
        <div className="flex items-center gap-2">
          <MessageSquareText className="h-5 w-5 text-[#ff4d8d]" />
          <h2 className="font-display text-lg font-extrabold text-[#161b3d]">
            Nhắn tin lên màn hình TV
          </h2>
        </div>

        <form onSubmit={handleFormSubmit} className="flex gap-2">
          <input
            type="text"
            placeholder="Nhập lời nhắn cho bé..."
            value={customMessage}
            onChange={(e) => setCustomMessage(e.target.value)}
            maxLength={140}
            className="flex-1 rounded-2xl border border-[#d7e0ff] bg-[#f4f6ff] px-4 py-3 text-sm font-medium text-[#161b3d] placeholder:text-slate-400 focus:border-[#ff4d8d] focus:bg-white focus:ring-4 focus:ring-[#ff4d8d]/15"
          />
          <button
            type="submit"
            disabled={busyAction !== null || !customMessage.trim()}
            className="flex shrink-0 items-center gap-1.5 rounded-2xl bg-gradient-to-r from-[#ff4d8d] to-[#2563eb] hover:opacity-95 disabled:opacity-50 px-4 py-3 text-sm font-extrabold text-white shadow-sm transition"
          >
            {busyAction === 'message' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span>Gửi</span>
          </button>
        </form>

        {/* 4 nút gửi nhanh 1 chạm */}
        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Gửi nhanh 1 chạm
          </div>
          <div className="grid grid-cols-2 gap-2">
            {QUICK_MESSAGES.map((msg) => (
              <button
                key={msg}
                type="button"
                disabled={busyAction !== null}
                onClick={() => void sendMessageText(msg)}
                className="rounded-2xl bg-[#f7f9ff] hover:bg-[#ffe4f0]/60 active:scale-[0.98] border border-[#dbe4ff] px-3 py-3 text-left text-sm font-bold text-[#2b3a67] transition disabled:opacity-50"
              >
                {msg}
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
