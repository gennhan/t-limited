import { useEffect, useState } from 'react';
import { BellRing, MessageSquareHeart } from 'lucide-react';

interface MessageBannerProps {
  message: string | null;
  messageKey: number;
  durationSeconds?: number;
  onDismiss: () => void;
}

/** Phát âm thanh "ting-tong" nhẹ bằng Web Audio API (không cần file mp3) */
function playNotificationChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);

      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.18, now + startOffset + 0.03);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        now + startOffset + duration,
      );

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    // Hai nốt chuông êm dịu (G5 -> C6)
    playTone(783.99, 0, 0.28);
    playTone(1046.5, 0.16, 0.45);

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 900);
  } catch {
    // Bỏ qua nếu trình duyệt chặn autoplay AudioContext
  }
}

export function MessageBanner({
  message,
  messageKey,
  durationSeconds = 20,
  onDismiss,
}: MessageBannerProps) {
  const [remaining, setRemaining] = useState(durationSeconds);

  useEffect(() => {
    if (!message) return;
    setRemaining(durationSeconds);
    playNotificationChime();

    const interval = window.setInterval(() => {
      setRemaining((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => window.clearInterval(interval);
  }, [message, messageKey, durationSeconds]);

  useEffect(() => {
    if (message && remaining === 0) {
      onDismiss();
    }
  }, [message, remaining, onDismiss]);

  if (!message) return null;

  const progress = Math.round((remaining / durationSeconds) * 100);

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed left-0 right-0 top-5 z-[65] flex justify-center px-6 pointer-events-none"
    >
      <div className="w-full max-w-4xl overflow-hidden rounded-3xl bg-gradient-to-r from-[#1b204a] via-[#2563eb] to-[#db2777] border-2 border-yellow-400 shadow-2xl">
        <div className="flex items-center gap-5 px-7 py-5">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-yellow-400 text-[#0c0e22] shadow-md">
            <MessageSquareHeart className="h-9 w-9" />
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 text-sm lg:text-base font-bold uppercase tracking-wider text-yellow-300">
              <BellRing className="h-4 w-4" />
              <span>Tin nhắn từ Phụ huynh</span>
            </div>
            <p className="font-display text-2xl lg:text-4xl font-extrabold text-white leading-snug break-words">
              {message}
            </p>
          </div>

          <div className="shrink-0 rounded-2xl bg-black/35 border border-white/20 px-4 py-2 text-center">
            <div className="text-xs text-sky-200 font-semibold">Tự ẩn</div>
            <div className="text-2xl font-extrabold text-yellow-300 tabular-nums">
              {remaining}s
            </div>
          </div>
        </div>

        <div className="h-2 w-full bg-black/40">
          <div
            className="h-full bg-yellow-400 transition-all duration-1000 ease-linear"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  );
}
