import fs from 'node:fs/promises';
import path from 'node:path';
import WebSocket from 'ws';
import { config } from './config.js';

// "KidSafeTV" viết dưới dạng Base64 đúng chuẩn Samsung Remote Control API
const APP_NAME_BASE64 = 'S2lkU2FmZVRW';
const WS_CONNECT_TIMEOUT_MS = 10_000;

interface SavedTvToken {
  token: string;
  updatedAt: string;
}

interface SamsungWsMessage {
  event?: string;
  data?: {
    token?: string;
  };
}

export interface LanPowerOffResult {
  ok: boolean;
  tvIp?: string;
  tokenSaved?: boolean;
  message?: string;
  error?: string;
}

async function readSavedTvToken(): Promise<string> {
  try {
    const raw = await fs.readFile(config.samsungTvTokenFile, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<SavedTvToken>;
    return typeof parsed.token === 'string' ? parsed.token.trim() : '';
  } catch {
    return '';
  }
}

async function saveTvToken(token: string): Promise<void> {
  const dir = path.dirname(config.samsungTvTokenFile);
  await fs.mkdir(dir, { recursive: true });
  const payload: SavedTvToken = {
    token,
    updatedAt: new Date().toISOString(),
  };
  await fs.writeFile(
    config.samsungTvTokenFile,
    `${JSON.stringify(payload, null, 2)}\n`,
    'utf-8',
  );
}

/**
 * Kết nối WebSocket bảo mật (wss://<TV_IP>:8002) trong mạng LAN tới Samsung Q60B 2022 (Tizen 6.5)
 * - Tự động lưu `data.token` khi TV phản hồi `ms.channel.connect`
 * - Gửi phím `KEY_POWER` để tắt TV tức thì không cần Cloud SmartThings
 */
export async function sendSamsungLanPowerOff(): Promise<LanPowerOffResult> {
  const tvIp = config.samsungTvIp;
  if (!tvIp) {
    return {
      ok: false,
      error:
        'Chưa cấu hình SAMSUNG_TV_IP trong file .env của Ubuntu Media Server.',
    };
  }

  const savedToken = await readSavedTvToken();
  const tokenQuery = savedToken
    ? `&token=${encodeURIComponent(savedToken)}`
    : '';
  const wsUrl = `wss://${tvIp}:8002/api/v2/channels/samsung.remote.control?name=${APP_NAME_BASE64}${tokenQuery}`;

  return new Promise<LanPowerOffResult>((resolve) => {
    let settled = false;
    let tokenSaved = false;

    const finish = (result: LanPowerOffResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      try {
        ws.close();
      } catch {
        // Bỏ qua
      }
      resolve(result);
    };

    const ws = new WebSocket(wsUrl, {
      rejectUnauthorized: false,
      handshakeTimeout: 6000,
    });

    const timeoutId = setTimeout(() => {
      finish({
        ok: false,
        tvIp,
        error:
          'Hết thời gian chờ kết nối tới Samsung TV qua LAN (kiểm tra TV đang bật, đúng IP và đã bấm "Cho phép / Allow" lần đầu trên màn hình TV).',
      });
    }, WS_CONNECT_TIMEOUT_MS);

    ws.on('message', (rawData) => {
      let parsed: SamsungWsMessage;
      try {
        parsed = JSON.parse(rawData.toString('utf-8')) as SamsungWsMessage;
      } catch {
        return;
      }

      if (parsed.event === 'ms.channel.unauthorized') {
        finish({
          ok: false,
          tvIp,
          error:
            'Samsung TV từ chối kết nối (unauthorized). Vui lòng cho phép thiết bị "KidSafeTV" trong Cài đặt -> Trình quản lý thiết bị bên ngoài trên TV.',
        });
        return;
      }

      if (parsed.event === 'ms.channel.timeOut') {
        finish({
          ok: false,
          tvIp,
          error:
            'Hộp thoại xin quyền trên màn hình TV Samsung đã hết thời gian chờ. Hãy thử lại và nhấn "Cho phép" bằng Remote.',
        });
        return;
      }

      if (parsed.event === 'ms.channel.connect') {
        const newToken =
          typeof parsed.data?.token === 'string'
            ? parsed.data.token.trim()
            : '';

        const sendKeyAndClose = () => {
          const commandPayload = {
            method: 'ms.remote.control',
            params: {
              Cmd: 'Click',
              DataOfCmd: 'KEY_POWER',
              Option: 'false',
              TypeOfRemote: 'SendRemoteKey',
            },
          };

          ws.send(JSON.stringify(commandPayload), (sendErr) => {
            if (sendErr) {
              finish({
                ok: false,
                tvIp,
                tokenSaved,
                error: `Không gửi được lệnh KEY_POWER tới TV: ${sendErr.message}`,
              });
              return;
            }

            // Đợi 300ms để khung WebSocket kịp truyền qua LAN trước khi đóng socket
            setTimeout(() => {
              finish({
                ok: true,
                tvIp,
                tokenSaved,
                message: tokenSaved
                  ? 'Đã ghép đôi token mới và gửi lệnh tắt nguồn (KEY_POWER) tới Samsung TV qua LAN.'
                  : 'Đã gửi lệnh tắt nguồn (KEY_POWER) tới Samsung TV qua mạng LAN thành công.',
              });
            }, 300);
          });
        };

        if (newToken && newToken !== savedToken) {
          saveTvToken(newToken)
            .then(() => {
              tokenSaved = true;
              sendKeyAndClose();
            })
            .catch(() => {
              sendKeyAndClose();
            });
        } else {
          sendKeyAndClose();
        }
      }
    });

    ws.on('error', (error) => {
      finish({
        ok: false,
        tvIp,
        error: `Không kết nối được WebSocket tới TV (${tvIp}:8002): ${error.message}`,
      });
    });

    ws.on('close', () => {
      if (!settled) {
        finish({
          ok: false,
          tvIp,
          error: 'Kết nối WebSocket với Samsung TV bị ngắt trước khi hoàn tất.',
        });
      }
    });
  });
}

/**
 * Mở trực tiếp ứng dụng KidSafe TV (.wgt) trên Samsung Q60B qua REST API mạng LAN (port 8001)
 */
export async function launchSamsungKidSafeApp(): Promise<LanPowerOffResult> {
  const tvIp = config.samsungTvIp;
  if (!tvIp) {
    return {
      ok: false,
      error:
        'Chưa cấu hình SAMSUNG_TV_IP trong file .env của Ubuntu Media Server.',
    };
  }

  const appId = config.samsungAppId || 'K1dS4f3TV1.KidSafeTV';
  const endpoint = `http://${tvIp}:8001/api/v2/applications/${encodeURIComponent(
    appId,
  )}`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      signal: AbortSignal.timeout(6000),
    });

    if (!response.ok) {
      return {
        ok: false,
        tvIp,
        error: `Samsung TV trả về HTTP ${response.status} khi gọi mở ứng dụng ${appId} (hãy kiểm tra đã cài .wgt lên TV).`,
      };
    }

    return {
      ok: true,
      tvIp,
      message: `Đã gửi lệnh mở thẳng ứng dụng KidSafe TV (${appId}) lên Samsung TV qua mạng LAN.`,
    };
  } catch (error) {
    return {
      ok: false,
      tvIp,
      error: `Không kết nối được cổng 8001 của Samsung TV (${tvIp}): ${
        error instanceof Error ? error.message : String(error)
      }`,
    };
  }
}
