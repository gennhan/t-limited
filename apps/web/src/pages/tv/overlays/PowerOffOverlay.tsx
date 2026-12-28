import { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Power, ShieldAlert } from 'lucide-react';
import { tvFocusClass } from '../../../hooks/useSpatialNav';
import { normalizeTvKey } from '../../../lib/tizenKeys';

interface PowerOffOverlayProps {
  open: boolean;
  pinModalOpen: boolean;
  statusMessage: string | null;
  completed: boolean;
  onCountdownDone: () => void;
  onRequestPin: (initialDigit?: string) => void;
}

const REMOTE_POWER_OFF_SECONDS = 5;

export function PowerOffOverlay({
  open,
  pinModalOpen,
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
  }, [open]);

  // Đếm ngược 5 giây (tự tạm dừng nếu phụ huynh đang mở PinModal hủy lệnh tắt)
  useEffect(() => {
    if (!open || pinModalOpen || completed) return;

    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [open, pinModalOpen, completed]);

  useEffect(() => {
    if (open && !pinModalOpen && countdown === 0 && !completed) {
      onCountdownDone();
    }
  }, [open, pinModalOpen, countdown, completed, onCountdownDone]);

  // Khóa phím thoát khi đang tắt TV từ xa; hỗ trợ cả OK/Enter (SolarCell/Android Remote) và phím số 0–9
  useEffect(() => {
    if (!open || pinModalOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const normalized = normalizeTvKey(event);
      event.preventDefault();
      event.stopPropagation();

      if (normalized.action === 'DIGIT' && normalized.digit) {
        onRequestPin(normalized.digit);
        return;
      }

      if (normalized.action === 'ENTER') {
        onRequestPin();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, pinModalOpen, onRequestPin]);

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
              'Đã gửi lệnh tắt nguồn TV. Nhấn OK / Enter hoặc phím 0–9 để phụ huynh nhập mã PIN mở khóa lại.'}
          </p>
        )}

        <div className="pt-2 flex justify-center">
          <button
            type="button"
            tabIndex={-1}
            onClick={() => onRequestPin()}
            className={`flex items-center gap-3 rounded-2xl bg-yellow-400 px-8 py-4 text-xl lg:text-2xl font-extrabold text-slate-950 cursor-pointer ${tvFocusClass(
              !pinModalOpen,
            )}`}
          >
            <KeyRound className="h-6 w-6" />
            <span>
              {completed
                ? 'Mở khóa bằng mã PIN (Phụ huynh)'
                : 'Hủy tắt & Mở khóa bằng PIN (OK)'}
            </span>
          </button>
        </div>

        <p className="text-lg text-slate-400">
          Hỗ trợ mọi Remote TV (nhấn <strong>OK / Enter</strong> mở bàn phím ảo) hoặc phím số <strong>0–9</strong>.
        </p>
      </div>
    </div>
  );
}
