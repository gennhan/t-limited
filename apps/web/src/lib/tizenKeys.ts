/**
 * Chuẩn hóa phím bấm Samsung Smart TV Remote (Tizen OS) + bàn phím PC để test.
 * Hỗ trợ:
 * - D-Pad: ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Enter
 * - Phím số: 0-9 (hàng phím trên + Numpad)
 * - Nút Back: keyCode === 10009 (Samsung Tizen Return) + Escape / Backspace (PC)
 * - Phím Media Remote Samsung: MediaPlayPause, MediaPlay, MediaPause, MediaRewind, MediaFastForward
 * - Phím tắt Dev: F2 (Test màn hình xanh), F3 (Test màn hình đỏ)
 */

interface TizenTvInputDevice {
  registerKey?: (keyName: string) => void;
  registerKeyBatch?: (keyNames: string[]) => void;
}

interface TizenApplicationHandle {
  exit?: () => void;
  hide?: () => void;
}

interface TizenApplicationApi {
  getCurrentApplication?: () => TizenApplicationHandle;
}

interface TizenAppCommonApi {
  AppCommonScreenSaverState?: {
    SCREEN_SAVER_OFF: number;
    SCREEN_SAVER_ON: number;
  };
  setScreenSaver?: (
    state: number,
    onSuccess?: () => void,
    onError?: (err: unknown) => void,
  ) => void;
}

interface FullyKioskBridge {
  exit?: () => void;
  turnScreenOff?: () => void;
  turnScreenOn?: () => void;
  keepScreenOn?: (keepOn: boolean) => void;
}

interface KidSafeAndroidBridge {
  exitApp?: () => void;
  sleepDevice?: () => void;
  keepScreenOn?: (enable: boolean) => void;
  isKioskMode?: () => boolean;
  reloadApp?: () => void;
}

declare global {
  interface Window {
    tizen?: {
      tvinputdevice?: TizenTvInputDevice;
      application?: TizenApplicationApi;
    };
    webapis?: {
      appcommon?: TizenAppCommonApi;
    };
    fully?: FullyKioskBridge;
    KidSafeAndroid?: KidSafeAndroidBridge;
  }
}

export const TIZEN_KEY_CODES = {
  RETURN: 10009,
  EXIT: 10182,
  ENTER: 13,
  ARROW_LEFT: 37,
  ARROW_UP: 38,
  ARROW_RIGHT: 39,
  ARROW_DOWN: 40,
  ESCAPE: 27,
  BACKSPACE: 8,
  MEDIA_PLAY_PAUSE: 10252,
  MEDIA_PLAY: 415,
  MEDIA_PAUSE: 19,
  MEDIA_STOP: 413,
  MEDIA_REWIND: 412,
  MEDIA_FAST_FORWARD: 417,
  F2: 113,
  F3: 114,
} as const;

export type TvKeyAction =
  | 'UP'
  | 'DOWN'
  | 'LEFT'
  | 'RIGHT'
  | 'ENTER'
  | 'BACK'
  | 'PLAY_PAUSE'
  | 'PLAY'
  | 'PAUSE'
  | 'REWIND'
  | 'FAST_FORWARD'
  | 'DIGIT'
  | 'DEV_SOFT_WARN'
  | 'DEV_HARD_LOCK'
  | 'UNKNOWN';

export interface NormalizedTvKey {
  action: TvKeyAction;
  digit?: string;
  key: string;
  keyCode: number;
}

const TIZEN_KEYS_TO_REGISTER = [
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  'MediaPlayPause',
  'MediaPlay',
  'MediaPause',
  'MediaRewind',
  'MediaFastForward',
];

let tizenKeysRegistered = false;

/** Đăng ký phím cứng Remote Samsung trên Tizen OS (an toàn khi chạy trên PC) */
export function registerTizenKeys(): void {
  if (tizenKeysRegistered) return;
  tizenKeysRegistered = true;

  try {
    const inputDevice = window.tizen?.tvinputdevice;
    if (!inputDevice) return;

    if (typeof inputDevice.registerKeyBatch === 'function') {
      try {
        inputDevice.registerKeyBatch(TIZEN_KEYS_TO_REGISTER);
      } catch {
        // Fallback đăng ký từng phím riêng cho các dòng Tizen 5.0 cũ hơn
        if (typeof inputDevice.registerKey === 'function') {
          for (const keyName of TIZEN_KEYS_TO_REGISTER) {
            try {
              inputDevice.registerKey(keyName);
            } catch {
              // Bỏ qua phím không hỗ trợ trên model TV cụ thể
            }
          }
        }
      }
    } else if (typeof inputDevice.registerKey === 'function') {
      for (const keyName of TIZEN_KEYS_TO_REGISTER) {
        try {
          inputDevice.registerKey(keyName);
        } catch {
          // Bỏ qua phím không hỗ trợ
        }
      }
    }
  } catch {
    // Bỏ qua lỗi khi chạy trên trình duyệt PC không có Tizen Web API
  }
}

/** Thoát ứng dụng an toàn trên Samsung Tizen TV hoặc Android TV Kiosk (sau khi xác thực PIN) */
export function exitTizenApp(): boolean {
  try {
    const app = window.tizen?.application?.getCurrentApplication?.();
    if (app && typeof app.exit === 'function') {
      app.exit();
      return true;
    }
  } catch {
    // Không phải Tizen
  }

  try {
    if (typeof window.KidSafeAndroid?.exitApp === 'function') {
      window.KidSafeAndroid.exitApp();
      return true;
    }
    if (typeof window.fully?.exit === 'function') {
      window.fully.exit();
      return true;
    }
  } catch {
    // Không phải Android Kiosk
  }

  return false;
}

/**
 * Tắt màn hình / đưa Android TV Kiosk (Fully Kiosk Browser hoặc APK Kiosk) về trạng thái ngủ
 * -> HDMI-CEC sẽ tự động tắt TV Samsung/LG/Sony mà không cần Ubuntu hay SmartThings!
 */
export function turnOffKioskScreen(): boolean {
  try {
    if (typeof window.KidSafeAndroid?.sleepDevice === 'function') {
      window.KidSafeAndroid.sleepDevice();
      return true;
    }
    if (typeof window.fully?.turnScreenOff === 'function') {
      window.fully.turnScreenOff();
      return true;
    }
  } catch {
    // Bỏ qua trên trình duyệt thường
  }
  return false;
}

/**
 * Bật/tắt Screen Saver trên Samsung Tizen QLED TV & Android TV Kiosk:
 * - Tắt Screen Saver (`enabled = false`) khi đang phát video để không bị tối màn hình giữa chừng
 * - Bật lại Screen Saver (`enabled = true`) khi tạm dừng/khóa cứng để bảo vệ tấm nền QLED Q60B
 */
export function setTizenScreenSaver(enabled: boolean): void {
  try {
    const appcommon = window.webapis?.appcommon;
    if (appcommon && typeof appcommon.setScreenSaver === 'function') {
      const states = appcommon.AppCommonScreenSaverState;
      const stateValue = enabled
        ? (states?.SCREEN_SAVER_ON ?? 1)
        : (states?.SCREEN_SAVER_OFF ?? 0);
      appcommon.setScreenSaver(stateValue);
    }
  } catch {
    // Bỏ qua khi chạy trên trình duyệt PC không có Samsung webapis
  }

  try {
    window.KidSafeAndroid?.keepScreenOn?.(!enabled);
    window.fully?.keepScreenOn?.(!enabled);
  } catch {
    // Bỏ qua khi không chạy trong Android TV Kiosk
  }
}

/** Chuẩn hóa KeyboardEvent từ cả Samsung Tizen Remote và bàn phím máy tính */
export function normalizeTvKey(event: KeyboardEvent): NormalizedTvKey {
  const key = event.key;
  const keyCode = event.keyCode || event.which || 0;

  // 1. Nút Back / Exit (Samsung Tizen Return 10009, Exit 10182 + Android TV Back keyCode 4/GoBack + Escape/Backspace cho PC)
  if (
    keyCode === TIZEN_KEY_CODES.RETURN ||
    keyCode === TIZEN_KEY_CODES.EXIT ||
    keyCode === 4 ||
    key === 'XF86Back' ||
    key === 'Return' ||
    key === 'Exit' ||
    key === 'GoBack' ||
    key === 'BrowserBack' ||
    key === 'Escape' ||
    keyCode === TIZEN_KEY_CODES.ESCAPE ||
    key === 'Backspace' ||
    keyCode === TIZEN_KEY_CODES.BACKSPACE
  ) {
    return { action: 'BACK', key, keyCode };
  }

  // 2. D-Pad 4 hướng
  if (key === 'ArrowUp' || keyCode === TIZEN_KEY_CODES.ARROW_UP) {
    return { action: 'UP', key, keyCode };
  }
  if (key === 'ArrowDown' || keyCode === TIZEN_KEY_CODES.ARROW_DOWN) {
    return { action: 'DOWN', key, keyCode };
  }
  if (key === 'ArrowLeft' || keyCode === TIZEN_KEY_CODES.ARROW_LEFT) {
    return { action: 'LEFT', key, keyCode };
  }
  if (key === 'ArrowRight' || keyCode === TIZEN_KEY_CODES.ARROW_RIGHT) {
    return { action: 'RIGHT', key, keyCode };
  }

  // 3. Nút Chọn / OK (Samsung Remote Enter 13 + Android TV DPAD_CENTER 23 / Select)
  if (
    key === 'Enter' ||
    key === 'Select' ||
    keyCode === TIZEN_KEY_CODES.ENTER ||
    keyCode === 23
  ) {
    return { action: 'ENTER', key, keyCode };
  }

  // 4. Phím số 0-9 (hàng phím chính và Numpad)
  if (/^[0-9]$/.test(key)) {
    return { action: 'DIGIT', digit: key, key, keyCode };
  }
  if (keyCode >= 48 && keyCode <= 57) {
    return { action: 'DIGIT', digit: String(keyCode - 48), key, keyCode };
  }
  if (keyCode >= 96 && keyCode <= 105) {
    return { action: 'DIGIT', digit: String(keyCode - 96), key, keyCode };
  }

  // 5. Phím Media trên Remote Samsung + bàn phím PC
  if (
    key === 'MediaPlayPause' ||
    keyCode === TIZEN_KEY_CODES.MEDIA_PLAY_PAUSE ||
    keyCode === 179
  ) {
    return { action: 'PLAY_PAUSE', key, keyCode };
  }
  if (key === 'MediaPlay' || keyCode === TIZEN_KEY_CODES.MEDIA_PLAY) {
    return { action: 'PLAY', key, keyCode };
  }
  if (key === 'MediaPause' || keyCode === TIZEN_KEY_CODES.MEDIA_PAUSE) {
    return { action: 'PAUSE', key, keyCode };
  }
  if (key === 'MediaRewind' || keyCode === TIZEN_KEY_CODES.MEDIA_REWIND) {
    return { action: 'REWIND', key, keyCode };
  }
  if (
    key === 'MediaFastForward' ||
    keyCode === TIZEN_KEY_CODES.MEDIA_FAST_FORWARD
  ) {
    return { action: 'FAST_FORWARD', key, keyCode };
  }

  // 6. Phím tắt Dev để test nhanh cảnh báo xanh / khóa đỏ
  if (key === 'F2' || keyCode === TIZEN_KEY_CODES.F2) {
    return { action: 'DEV_SOFT_WARN', key, keyCode };
  }
  if (key === 'F3' || keyCode === TIZEN_KEY_CODES.F3) {
    return { action: 'DEV_HARD_LOCK', key, keyCode };
  }

  return { action: 'UNKNOWN', key, keyCode };
}

export function isNavigationalTvKey(action: TvKeyAction): boolean {
  return (
    action === 'UP' ||
    action === 'DOWN' ||
    action === 'LEFT' ||
    action === 'RIGHT' ||
    action === 'ENTER' ||
    action === 'BACK'
  );
}
