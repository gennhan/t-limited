export interface ResolvedChannelResponse {
  channelId: string;
  title: string;
  avatarUrl: string;
  handle: string | null;
}

export interface WorkerFeedVideo {
  videoId: string;
  channelId: string;
  channelTitle: string;
  title: string;
  thumbnail: string;
  publishedAt: string;
  link: string;
}

export interface WorkerFeedResponse {
  videos: WorkerFeedVideo[];
  total: number;
  channelCount: number;
  failedChannels: string[];
  cachedAt: string;
}

export interface TvPowerResponse {
  ok: boolean;
  simulated?: boolean;
  deviceId?: string | null;
  status?: number;
  message?: string;
  error?: string;
}

const RAW_WORKER_URL = (import.meta.env.VITE_WORKER_URL ?? 'http://localhost:8787').trim();
const WORKER_SECRET = (import.meta.env.VITE_WORKER_SECRET ?? '').trim();

export function getWorkerBaseUrl(): string {
  return RAW_WORKER_URL.replace(/\/+$/, '');
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string; message?: string };
    return data.error || data.message || `HTTP ${response.status}`;
  } catch {
    return `HTTP ${response.status}`;
  }
}

/** Gọi Worker GET /api/resolve-channel?url=... để lấy channelId, tên và avatar kênh */
export async function resolveYouTubeChannelApi(
  channelUrl: string,
): Promise<ResolvedChannelResponse> {
  const baseUrl = getWorkerBaseUrl();
  const endpoint = `${baseUrl}/api/resolve-channel?url=${encodeURIComponent(
    channelUrl.trim(),
  )}`;

  const response = await fetch(endpoint, { method: 'GET' });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }

  return (await response.json()) as ResolvedChannelResponse;
}

/** Gọi Worker GET /api/feed?channelIds=UC1,UC2,... để lấy danh sách video RSS đã lọc Shorts */
export async function fetchChannelFeedApi(
  channelIds: string[],
): Promise<WorkerFeedResponse> {
  const cleanIds = Array.from(
    new Set(channelIds.map((id) => id.trim()).filter(Boolean)),
  );
  if (cleanIds.length === 0) {
    return {
      videos: [],
      total: 0,
      channelCount: 0,
      failedChannels: [],
      cachedAt: new Date().toISOString(),
    };
  }

  const baseUrl = getWorkerBaseUrl();
  const endpoint = `${baseUrl}/api/feed?channelIds=${encodeURIComponent(
    cleanIds.join(','),
  )}`;

  const response = await fetch(endpoint, { method: 'GET' });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }

  return (await response.json()) as WorkerFeedResponse;
}

/** Gọi Worker POST /api/tv-power để kích hoạt tắt nguồn TV qua SmartThings API */
export async function triggerTvPowerOffApi(params: {
  deviceId?: string;
  householdPin?: string;
  smartthingsPat?: string;
}): Promise<TvPowerResponse> {
  const baseUrl = getWorkerBaseUrl();
  const endpoint = `${baseUrl}/api/tv-power`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (WORKER_SECRET) {
    headers['X-Worker-Secret'] = WORKER_SECRET;
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      deviceId: params.deviceId ?? '',
      householdPin: params.householdPin ?? '',
      smartthingsPat: params.smartthingsPat ?? '',
    }),
  });

  const data = (await response.json().catch(() => null)) as TvPowerResponse | null;
  if (!response.ok) {
    throw new Error(data?.error || data?.message || `HTTP ${response.status}`);
  }

  return data ?? { ok: true, simulated: true };
}
