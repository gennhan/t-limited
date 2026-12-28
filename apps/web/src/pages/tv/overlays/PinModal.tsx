import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Delete, KeyRound, ShieldCheck } from 'lucide-react';
import { tvFocusClass, useSpatialNav } from '../../../hooks/useSpatialNav';
import { normalizeTvKey } from '../../../lib/tizenKeys';

interface PinModalProps {
  open: boolean;
  expectedPin: string;
  initialDigit?: string;
  title?: string;
  subtitle?: string;
  onSuccess: () => void;
  onClose: () => void;
}

const PIN_LENGTH = 4;

// Bàn phím số ảo 3×4 tối ưu 100% cho Samsung SolarCell Remote (1-9, Xóa, 0, OK)
const KEYPAD_ROWS: ReadonlyArray<
  ReadonlyArray<{ id: string; label: string; value: string }>
> = [
  [
    { id: 'pin-key-1', label: '1', value: '1' },
    { id: 'pin-key-2', label: '2', value: '2' },
    { id: 'pin-key-3', label: '3', value: '3' },
  ],
  [
    { id: 'pin-key-4', label: '4', value: '4' },
    { id: 'pin-key-5', label: '5', value: '5' },
    { id: 'pin-key-6', label: '6', value: '6' },
  ],
  [
    { id: 'pin-key-7', label: '7', value: '7' },
    { id: 'pin-key-8', label: '8', value: '8' },
    { id: 'pin-key-9', label: '9', value: '9' },
  ],
  [
    { id: 'pin-key-clear', label: 'Xóa', value: 'DELETE' },
    { id: 'pin-key-0', label: '0', value: '0' },
    { id: 'pin-key-ok', label: 'OK', value: 'OK' },
  ],
];

export function PinModal({
  open,
  expectedPin,
  initialDigit,
  title = 'Nhập mã PIN Phụ huynh',
  subtitle = 'Nhập 4 chữ số để mở khóa và gia hạn thêm +15 phút xem TV',
  onSuccess,
  onClose,
}: PinModalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);

  const verifyTimeoutRef = useRef<number | null>(null);
  const clearTimeoutRef = useRef<number | null>(null);
  const pinRef = useRef(pin);
  pinRef.current = pin;
  // Chống gọi đúp onSuccess() khi nhập số thứ 4 và nhấn OK liên tiếp trong < 150ms
  const verifiedLockRef = useRef(false);
  // Chống rò sự kiện Enter từ màn hình HardLockOverlay/PowerOffOverlay sang nút pin-key-1
  const openedAtRef = useRef(0);

  useEffect(() => {
    if (!open) {
      setPin('');
      pinRef.current = '';
      setErrorMsg(null);
      setShaking(false);
      verifiedLockRef.current = false;
      if (verifyTimeoutRef.current) window.clearTimeout(verifyTimeoutRef.current);
      if (clearTimeoutRef.current) window.clearTimeout(clearTimeoutRef.current);
      return;
    }
    const init = initialDigit && /^[0-9]$/.test(initialDigit) ? initialDigit : '';
    setPin(init);
    pinRef.current = init;
    setErrorMsg(null);
    setShaking(false);
    verifiedLockRef.current = false;
    openedAtRef.current = Date.now();
  }, [open, initialDigit]);

  useEffect(() => {
    return () => {
      if (verifyTimeoutRef.current) window.clearTimeout(verifyTimeoutRef.current);
      if (clearTimeoutRef.current) window.clearTimeout(clearTimeoutRef.current);
    };
  }, []);

  const verifyPinCode = useCallback(
    (candidate: string) => {
      if (verifiedLockRef.current) return;

      if (candidate.length < PIN_LENGTH) {
        setErrorMsg(`Vui lòng nhập đủ ${PIN_LENGTH} chữ số mã PIN.`);
        setShaking(true);
        if (clearTimeoutRef.current) window.clearTimeout(clearTimeoutRef.current);
        clearTimeoutRef.current = window.setTimeout(() => setShaking(false), 380);
        return;
      }

      verifiedLockRef.current = true;
      if (verifyTimeoutRef.current) {
        window.clearTimeout(verifyTimeoutRef.current);
      }

      verifyTimeoutRef.current = window.setTimeout(() => {
        if (candidate === expectedPin) {
          setPin('');
          pinRef.current = '';
          setErrorMsg(null);
          onSuccess();
        } else {
          setErrorMsg('Mã PIN không đúng! Vui lòng nhập lại.');
          setShaking(true);
          if (clearTimeoutRef.current) {
            window.clearTimeout(clearTimeoutRef.current);
          }
          clearTimeoutRef.current = window.setTimeout(() => {
            setPin('');
            pinRef.current = '';
            setShaking(false);
            verifiedLockRef.current = false;
          }, 550);
        }
      }, 100);
    },
    [expectedPin, onSuccess],
  );

  const appendDigit = useCallback(
    (digit: string) => {
      if (verifiedLockRef.current) return;
      const cur = pinRef.current;
      if (cur.length >= PIN_LENGTH) return;
      const next = cur + digit;
      pinRef.current = next;
      setErrorMsg(null);
      setPin(next);
      if (next.length === PIN_LENGTH) {
        verifyPinCode(next);
      }
    },
    [verifyPinCode],
  );

  const deleteLastDigit = useCallback(() => {
    if (verifiedLockRef.current) return;
    const next = pinRef.current.slice(0, -1);
    pinRef.current = next;
    setErrorMsg(null);
    setPin(next);
  }, []);

  // Điều hướng 100% bàn phím số ảo 3×4 bằng D-Pad (Arrow + Enter)
  const { isFocused, getItemProps } = useSpatialNav({
    containerRef,
    enabled: open,
    initialFocusId: 'pin-key-1',
    deps: [open],
  });

  // Hỗ trợ thêm phím số cứng 0-9 (cho PC/Remote thường) + nút Back/Return để đóng
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const normalized = normalizeTvKey(event);

      if (normalized.action === 'DIGIT' && normalized.digit) {
        event.preventDefault();
        event.stopPropagation();
        appendDigit(normalized.digit);
        return;
      }

      if (normalized.action === 'BACK') {
        event.preventDefault();
        event.stopPropagation();
        if (event.key === 'Backspace' && pinRef.current.length > 0) {
          deleteLastDigit();
        } else {
          onClose();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, appendDigit, deleteLastDigit, onClose]);

  if (!open) return null;

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed top-0 right-0 bottom-0 left-0 z-[60] flex items-center justify-center bg-slate-950/95 p-6 text-white"
    >
      <div
        className={`w-full max-w-xl rounded-3xl bg-[#131d33] border-2 border-slate-700 p-8 shadow-2xl space-y-6 ${
          shaking ? 'animate-tv-shake border-red-400' : ''
        }`}
      >
        {/* Tiêu đề */}
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-yellow-400/20 border border-yellow-400/40 text-yellow-300">
            <KeyRound className="h-9 w-9" />
          </div>
          <h2 className="text-3xl font-extrabold text-white">{title}</h2>
          <p className="text-lg text-slate-300">{subtitle}</p>
        </div>

        {/* 4 ô hiển thị mã PIN */}
        <div className="flex items-center justify-center gap-4 py-1">
          {Array.from({ length: PIN_LENGTH }).map((_, index) => {
            const filled = index < pin.length;
            const isCurrent = index === pin.length;
            return (
              <div
                key={index}
                className={`flex h-20 w-20 items-center justify-center rounded-2xl border-2 text-4xl font-extrabold transition-colors ${
                  errorMsg
                    ? 'border-red-400 bg-red-950/50 text-red-200'
                    : filled
                      ? 'border-yellow-400 bg-yellow-400/15 text-yellow-300'
                      : isCurrent
                        ? 'border-sky-400 bg-slate-800/80 text-white'
                        : 'border-slate-700 bg-slate-900/70 text-slate-500'
                }`}
              >
                {filled ? '●' : ''}
              </div>
            );
          })}
        </div>

        {/* Thông báo lỗi hoặc hướng dẫn SolarCell Remote */}
        <div className="min-h-[2rem] text-center">
          {errorMsg ? (
            <div className="text-lg font-bold text-red-400">{errorMsg}</div>
          ) : (
            <div className="inline-flex items-center gap-2 text-base text-slate-300">
              <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0" />
              <span>
                Dùng <strong className="text-yellow-300">▲▼◄► + OK</strong> chọn
                số (hoặc phím 0–9 trên PC) • Bấm{' '}
                <strong className="text-slate-100">Back</strong> để đóng
              </span>
            </div>
          )}
        </div>

        {/* Bàn phím số ảo 3×4 (1-9, Xóa, 0, OK) */}
        <div className="grid grid-cols-3 gap-3.5">
          {KEYPAD_ROWS.flat().map((item) => {
            const handlePress = () => {
              if (Date.now() - openedAtRef.current < 120) return;
              if (item.value === 'DELETE') {
                deleteLastDigit();
              } else if (item.value === 'OK') {
                verifyPinCode(pinRef.current);
              } else {
                appendDigit(item.value);
              }
            };

            const isOk = item.value === 'OK';
            const isDelete = item.value === 'DELETE';

            return (
              <button
                key={item.id}
                type="button"
                {...getItemProps(item.id, handlePress, 'pin-pad')}
                className={`flex h-16 items-center justify-center gap-2 rounded-2xl text-2xl font-extrabold cursor-pointer ${
                  isOk
                    ? 'bg-emerald-600 text-white border border-emerald-400'
                    : isDelete
                      ? 'bg-slate-800 text-amber-200 border border-slate-600'
                      : 'bg-[#1f2f50] text-white border border-slate-600/80'
                } ${tvFocusClass(isFocused(item.id))}`}
              >
                {isDelete && <Delete className="h-6 w-6" />}
                {isOk && <Check className="h-6 w-6" />}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
