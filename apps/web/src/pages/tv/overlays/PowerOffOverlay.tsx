import { useEffect, useState } from 'react';
import { CheckCircle2, Power, ShieldAlert } from 'lucide-react';
import { normalizeTvKey } from '../../../lib/tizenKeys';

interface PowerOffOverlayProps {
  open: boolean;
  statusMessage: string | null;
  completed: boolean;
  onCountdownDone: () => void;
  onRequestPin: (initialDigit?: string) => void;
}

const REMOTE_POWER_OFF_SECONDS = 5;

export function PowerOffOverlay({
  open,
  statusMessage,
  completed,
  onCountdownDone,
  onRequestPin,
}: PowerOffOverlayProps) {
  const [countdown, setCountdown] = useState(REMOTE_POWER_OFF_SECONDS);

  useEffect(() => {
    if (!open) {
      setCountdown(REMOTE_POWER_OFF_SECONDS);
      return;
    }
    setCountdown(REMOTE_POWER_OFF_SECONDS);

    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [open]);

  useEffect(() => {
    if (open && countdown === 0 && !completed) {
      onCountdownDone();
    }
  }, [open, countdown, completed, onCountdownDone]);

  // Khóa phím thoát khi đang tắt TV từ xa; vẫn cho phép phụ huynh bấm số 0-9 mở PIN
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const normalized = normalizeTvKey(event);
      event.preventDefault();
      event.stopPropagation();

      if (normalized.action === 'DIGIT' && normalized.digit) {
        onRequestPin(normalized.digit);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, onRequestPin]);

  if (!open) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label="Tắt nguồn TV theo lệnh phụ huynh"
      className={`fixed top-0 right-0 bottom-0 left-0 z-[58] flex flex-col items-center justify-center p-8 text-center text-white ${
        completed
          ? 'bg-slate-950'
          : 'bg-gradient-to-br from-rose-950 via-red-950 to-slate-950'
      }`}
    >
      <div className="max-w-3xl space-y-6">
        <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-red-500/25 border-2 border-red-400">
          {completed ? (
            <CheckCircle2 className="h-14 w-14 text-emerald-400" />
          ) : (
            <Power className="h-14 w-14 text-yellow-300" />
          )}
        </div>

        <div className="inline-flex items-center gap-2 rounded-full bg-red-500/20 border border-red-400/40 px-5 py-2 text-lg font-bold text-red-200">
          <ShieldAlert className="h-5 w-5 text-yellow-300" />
          <span>Lệnh từ điện thoại Phụ huynh</span>
        </div>

        <h1 className="text-4xl lg:text-6xl font-extrabold">
          {completed ? 'TV đã chuyển sang chế độ tắt' : 'Chuẩn bị tắt nguồn TV'}
        </h1>

        {!completed ? (
          <div className="text-7xl lg:text-8xl font-extrabold text-yellow-300 tabular-nums">
            {countdown}s
          </div>
        ) : (
          <p className="text-2xl text-slate-300 leading-relaxed">
            {statusMessage ||
              'Đã gửi lệnh tắt nguồn TV. Bấm phím số 0–9 để phụ huynh nhập mã PIN mở khóa lại nếu cần.'}
          </p>
        )}

        <p className="text-lg text-slate-400">
          Phụ huynh có thể nhấn phím số <strong>0–9</strong> để nhập mã PIN mở khóa lại.
        </p>
      </div>
    </div>
  );
}
