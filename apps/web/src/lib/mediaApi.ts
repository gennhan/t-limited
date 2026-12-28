import type {
  LibraryEpisode,
  LibraryLevel,
  LibraryResponse,
  LibrarySeries,
  MediaServerHealthResponse,
} from '../types/tv';

export class MediaApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'MediaApiError';
    this.status = status;
  }
}

export interface LanPowerOffApiResponse {
  ok: boolean;
  tvIp?: string;
  tokenSaved?: boolean;
  message?: string;
  error?: string;
}

export function normalizeMediaServerUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function normalizeBaseUrl(rawUrl: string): string {
  return normalizeMediaServerUrl(rawUrl);
}

function resolveAssetUrl(baseUrl: string, rawPathOrUrl: string): string {
  if (!rawPathOrUrl) return '';
  if (/^https?:\/\//i.test(rawPathOrUrl)) return rawPathOrUrl;
  const cleanPath = rawPathOrUrl.startsWith('/')
    ? rawPathOrUrl
    : `/${rawPathOrUrl}`;
  return `${baseUrl}${cleanPath}`;
}

async function readErrorText(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string; message?: string };
    return data.error || data.message || `HTTP ${response.status}`;
  } catch {
    return `HTTP ${response.status}`;
  }
}

/** GET ${mediaServerUrl}/api/health — kiểm tra kết nối & phân quyền token (Admin vs Viewer) */
export async function checkMediaServerHealthApi(
  mediaServerUrl: string,
  mediaToken?: string,
): Promise<MediaServerHealthResponse> {
  const baseUrl = normalizeBaseUrl(mediaServerUrl);
  if (!baseUrl) {
    throw new Error('Vui lòng nhập Media Server URL trước khi kiểm tra.');
  }

  const headers: Record<string, string> = {};
  const trimmedToken = (mediaToken ?? '').trim();
  if (trimmedToken) {
    headers['X-Media-Token'] = trimmedToken;
  }

  const response = await fetch(`${baseUrl}/api/health`, {
    method: 'GET',
    headers,
  });
  if (!response.ok) {
    throw new MediaApiError(response.status, await readErrorText(response));
  }

  return (await response.json()) as MediaServerHealthResponse;
}

/** GET ${mediaServerUrl}/api/library — lấy cây Level -> Series -> Episodes của Little Fox */
export async function fetchMediaLibraryApi(
  mediaServerUrl: string,
  mediaToken: string,
): Promise<LibraryResponse> {
  const baseUrl = normalizeBaseUrl(mediaServerUrl);
  if (!baseUrl) {
    throw new Error('Chưa cấu hình Media Server URL.');
  }

  const headers: Record<string, string> = {};
  const trimmedToken = mediaToken.trim();
  if (trimmedToken) {
    headers['X-Media-Token'] = trimmedToken;
  }

  const query = trimmedToken
    ? `?token=${encodeURIComponent(trimmedToken)}`
    : '';

  const response = await fetch(`${baseUrl}/api/library${query}`, {
    method: 'GET',
    headers,
  });

  if (!response.ok) {
    throw new Error(await readErrorText(response));
  }

  const data = (await response.json()) as LibraryResponse;

  // Chuẩn hóa đường dẫn tương đối thành URL đầy đủ trỏ tới mediaServerUrl
  const levels: LibraryLevel[] = (data.levels || []).map((level) => ({
    ...level,
    series: (level.series || []).map((series): LibrarySeries => ({
      ...series,
      coverUrl: resolveAssetUrl(baseUrl, series.coverUrl),
      episodes: (series.episodes || []).map((ep): LibraryEpisode => ({
        ...ep,
        streamUrl: resolveAssetUrl(baseUrl, ep.streamUrl),
        thumbUrl: resolveAssetUrl(baseUrl, ep.thumbUrl),
        subtitleUrl: ep.subtitleUrl ? resolveAssetUrl(baseUrl, ep.subtitleUrl) : null,
      })),
    })),
  }));

  return {
    ...data,
    levels,
  };
}

/** POST ${mediaServerUrl}/api/tv/power-off — tắt TV Samsung qua WebSocket LAN (port 8002) */
export async function triggerLanTvPowerOffApi(
  mediaServerUrl: string,
  mediaToken: string,
): Promise<LanPowerOffApiResponse> {
  const baseUrl = normalizeBaseUrl(mediaServerUrl);
  if (!baseUrl) {
    throw new Error('Chưa cấu hình Media Server URL.');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const trimmedToken = mediaToken.trim();
  if (trimmedToken) {
    headers['X-Media-Token'] = trimmedToken;
  }

  const response = await fetch(`${baseUrl}/api/tv/power-off`, {
    method: 'POST',
    headers,
    body: JSON.stringify({}),
  });

  const payload = (await response.json().catch(() => null)) as
    | LanPowerOffApiResponse
    | null;

  if (!response.ok) {
    throw new MediaApiError(
      response.status,
      payload?.error || payload?.message || `HTTP ${response.status}`,
    );
  }

  return payload ?? { ok: true };
}

/** POST ${mediaServerUrl}/api/tv/launch-app — mở thẳng KidSafe TV trên Samsung TV qua LAN */
export async function triggerLanLaunchAppApi(
  mediaServerUrl: string,
  mediaToken: string,
): Promise<LanPowerOffApiResponse> {
  const baseUrl = normalizeBaseUrl(mediaServerUrl);
  if (!baseUrl) {
    throw new Error('Chưa cấu hình Media Server URL.');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const trimmedToken = mediaToken.trim();
  if (trimmedToken) {
    headers['X-Media-Token'] = trimmedToken;
  }

  const response = await fetch(`${baseUrl}/api/tv/launch-app`, {
    method: 'POST',
    headers,
    body: JSON.stringify({}),
  });

  const payload = (await response.json().catch(() => null)) as
    | LanPowerOffApiResponse
    | null;

  if (!response.ok) {
    throw new MediaApiError(
      response.status,
      payload?.error || payload?.message || `HTTP ${response.status}`,
    );
  }

  return payload ?? { ok: true };
}
