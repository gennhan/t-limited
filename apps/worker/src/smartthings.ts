import { readBoundedText } from './youtubeRss';

export interface TvPowerRequestBody {
  deviceId?: string;
  householdPin?: string;
  smartthingsPat?: string;
}

export interface TvPowerResponsePayload {
  ok: boolean;
  simulated?: boolean;
  deviceId?: string | null;
  status?: number;
  upstreamStatus?: number;
  message?: string;
  error?: string;
  result?: unknown;
}

const DEVICE_ID_REGEX = /^[a-zA-Z0-9_-]{4,128}$/;
const PIN_REGEX = /^\d{4,6}$/;
const MAX_UPSTREAM_RESPONSE_BYTES = 64 * 1024;

/** So sánh secret theo thời gian hằng số dùng Web Crypto (chống timing attack) */
async function verifySecretConstantTime(
  provided: string,
  expected: string,
): Promise<boolean> {
  const encoder = new TextEncoder();
  const [providedDigest, expectedDigest] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(provided)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);
  return crypto.subtle.timingSafeEqual(providedDigest, expectedDigest);
}

/** Xử lý lệnh tắt nguồn TV Samsung qua SmartThings REST API */
export async function executeTvPowerOff(
  request: Request,
  env: Env,
): Promise<{ status: number; payload: TvPowerResponsePayload }> {
  let body: TvPowerRequestBody;
  try {
    const raw = (await request.json()) as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return {
        status: 400,
        payload: {
          ok: false,
          error: 'Body JSON phải là object dạng { deviceId, householdPin }.',
        },
      };
    }
    body = raw as TvPowerRequestBody;
  } catch {
    return {
      status: 400,
      payload: {
        ok: false,
        error: 'Body JSON không hợp lệ.',
      },
    };
  }

  const deviceId =
    typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
  const householdPin =
    typeof body.householdPin === 'string' ? body.householdPin.trim() : '';
  const bodySmartThingsPat =
    typeof body.smartthingsPat === 'string' ? body.smartthingsPat.trim() : '';

  // 1. Xác thực qua X-Worker-Secret (ưu tiên) hoặc householdPin khi chạy local chưa đặt WORKER_SECRET
  const configuredSecret = env.WORKER_SECRET?.trim() ?? '';
  const providedSecret = request.headers.get('X-Worker-Secret')?.trim() ?? '';

  if (configuredSecret.length > 0) {
    const secretValid =
      providedSecret.length > 0 &&
      (await verifySecretConstantTime(providedSecret, configuredSecret));

    if (!secretValid) {
      return {
        status: 401,
        payload: {
          ok: false,
          error: 'Unauthorized: Header X-Worker-Secret bị thiếu hoặc không khớp.',
        },
      };
    }
  } else if (householdPin.length > 0 && !PIN_REGEX.test(householdPin)) {
    return {
      status: 400,
      payload: {
        ok: false,
        error: 'Mã householdPin phải gồm 4 đến 6 chữ số.',
      },
    };
  }

  // 2. Ưu tiên PAT riêng của hộ gia đình (đa gia đình), fallback sang env.SMARTTHINGS_PAT
  const smartThingsPat = bodySmartThingsPat || (env.SMARTTHINGS_PAT?.trim() ?? '');
  if (!smartThingsPat) {
    console.log(
      JSON.stringify({
        message: 'tv_power_simulated',
        reason: 'missing_smartthings_pat',
        deviceId: deviceId || null,
      }),
    );

    return {
      status: 200,
      payload: {
        ok: true,
        simulated: true,
        deviceId: deviceId || null,
        message:
          'SMARTTHINGS_PAT chưa được cấu hình trên Worker — đã trả về trạng thái mô phỏng tắt TV an toàn.',
      },
    };
  }

  // 3. Kiểm tra deviceId hợp lệ trước khi gọi SmartThings API
  if (!deviceId || !DEVICE_ID_REGEX.test(deviceId)) {
    return {
      status: 400,
      payload: {
        ok: false,
        simulated: false,
        error: 'Thiếu hoặc sai định dạng deviceId của thiết bị Samsung SmartThings.',
      },
    };
  }

  const endpoint = `https://api.smartthings.com/v1/devices/${encodeURIComponent(
    deviceId,
  )}/commands`;

  const commandPayload = {
    commands: [
      {
        component: 'main',
        capability: 'switch',
        command: 'off',
      },
    ],
  };

  let upstream: Response;
  try {
    upstream = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${smartThingsPat}`,
        'Content-Type': 'application/json;charset=utf-8',
        Accept: 'application/json',
      },
      body: JSON.stringify(commandPayload),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    console.error(
      JSON.stringify({
        message: 'smartthings_network_error',
        deviceId,
        error: error instanceof Error ? error.message : String(error),
      }),
    );

    return {
      status: 502,
      payload: {
        ok: false,
        simulated: false,
        deviceId,
        error: 'Không thể kết nối tới Samsung SmartThings API.',
      },
    };
  }

  const upstreamText = await readBoundedText(upstream, MAX_UPSTREAM_RESPONSE_BYTES);
  let parsedUpstream: unknown = null;
  if (upstreamText) {
    try {
      parsedUpstream = JSON.parse(upstreamText) as unknown;
    } catch {
      parsedUpstream = upstreamText;
    }
  }

  if (!upstream.ok) {
    console.error(
      JSON.stringify({
        message: 'smartthings_api_error',
        deviceId,
        upstreamStatus: upstream.status,
      }),
    );

    const status =
      upstream.status === 401 ||
      upstream.status === 403 ||
      upstream.status === 404
        ? upstream.status
        : 502;

    return {
      status,
      payload: {
        ok: false,
        simulated: false,
        deviceId,
        upstreamStatus: upstream.status,
        error: `SmartThings API từ chối lệnh tắt TV (HTTP ${upstream.status}).`,
        result: parsedUpstream,
      },
    };
  }

  console.log(
    JSON.stringify({
      message: 'smartthings_power_off_sent',
      deviceId,
      upstreamStatus: upstream.status,
    }),
  );

  return {
    status: 200,
    payload: {
      ok: true,
      simulated: false,
      deviceId,
      status: upstream.status,
      message: 'Đã gửi lệnh tắt nguồn TV tới Samsung SmartThings thành công.',
      result: parsedUpstream,
    },
  };
}
