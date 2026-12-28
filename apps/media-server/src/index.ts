import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { config, verifyTokenConstantTime } from './config.js';
import {
  countLevels,
  scanMediaLibrary,
  type LibraryResponse,
} from './library.js';
import {
  launchSamsungKidSafeApp,
  sendSamsungLanPowerOff,
} from './samsungTv.js';
import { handleStreamRequest } from './stream.js';
import { handleSubtitleRequest } from './subtitles.js';
import { handleThumbRequest } from './thumbs.js';

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '64kb' }));

// CORS đầy đủ hỗ trợ Range, Authorization, X-Media-Token cho Samsung Tizen TV & Android TV Kiosk
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, HEAD, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Range, Authorization, X-Media-Token, Content-Type',
  );
  res.setHeader(
    'Access-Control-Expose-Headers',
    'Accept-Ranges, Content-Range, Content-Length, Content-Type, X-Library-Cache, X-Response-Time',
  );
  res.setHeader('Access-Control-Max-Age', '86400');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  next();
});

function extractRequestToken(req: Request): string {
  const headerToken = req.header('X-Media-Token')?.trim();
  if (headerToken) return headerToken;

  const authHeader = req.header('Authorization')?.trim();
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }

  const queryToken =
    typeof req.query.token === 'string' ? req.query.token.trim() : '';
  return queryToken;
}

type TokenRole = 'admin' | 'viewer' | 'none';

function resolveTokenRole(provided: string): TokenRole {
  if (!provided) return 'none';
  if (
    config.mediaToken &&
    verifyTokenConstantTime(provided, config.mediaToken)
  ) {
    return 'admin';
  }
  if (
    config.mediaViewerToken &&
    verifyTokenConstantTime(provided, config.mediaViewerToken)
  ) {
    return 'viewer';
  }
  return 'none';
}

/**
 * Gắn token đúng của từng người gọi (Admin hoặc Viewer) vào bản chụp thư viện từ RAM cache.
 * Đảm bảo Admin và Viewer chia sẻ chung 1 lần quét FUSE (<10ms) nhưng KHÔNG BAO GIỜ lộ token Admin sang Viewer!
 */
export function attachTokenToLibraryResponse(
  baseLibrary: LibraryResponse,
  tokenForUrls: string,
): LibraryResponse {
  const appendToken = (rawUrl: string): string => {
    if (!tokenForUrls) return rawUrl;
    const sep = rawUrl.includes('?') ? '&' : '?';
    return `${rawUrl}${sep}token=${encodeURIComponent(tokenForUrls)}`;
  };

  return {
    ...baseLibrary,
    levels: baseLibrary.levels.map((level) => ({
      ...level,
      series: level.series.map((series) => ({
        ...series,
        coverUrl: appendToken(series.coverUrl),
        episodes: series.episodes.map((ep) => ({
          ...ep,
          streamUrl: appendToken(ep.streamUrl),
          thumbUrl: appendToken(ep.thumbUrl),
          subtitleUrl: ep.subtitleUrl ? appendToken(ep.subtitleUrl) : null,
        })),
      })),
    })),
  };
}

// Cache thư viện trên RAM (TTL 60s mặc định) kèm request coalescing chống bão quét FUSE trên rclone mount
interface LibraryCacheEntry {
  data: LibraryResponse;
  expiresAt: number;
}

let libraryCache: LibraryCacheEntry | null = null;
let inFlightLibraryScan: Promise<LibraryResponse> | null = null;

async function getCachedBaseLibrary(
  forceRefresh: boolean,
): Promise<{ data: LibraryResponse; cacheStatus: 'HIT' | 'MISS' }> {
  const now = Date.now();
  if (!forceRefresh && libraryCache && now < libraryCache.expiresAt) {
    return { data: libraryCache.data, cacheStatus: 'HIT' };
  }

  if (!inFlightLibraryScan) {
    inFlightLibraryScan = scanMediaLibrary(config.mediaRoot, '')
      .then((scanned) => {
        libraryCache = {
          data: scanned,
          expiresAt: Date.now() + config.libraryCacheTtlMs,
        };
        return scanned;
      })
      .finally(() => {
        inFlightLibraryScan = null;
      });
  }

  const data = await inFlightLibraryScan;
  return { data, cacheStatus: 'MISS' };
}

/** Cho phép cả Admin (MEDIA_TOKEN) và Viewer (MEDIA_VIEWER_TOKEN) xem video/thumbnail/phụ đề */
function requireMediaReadToken(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!config.mediaToken && !config.mediaViewerToken) {
    next();
    return;
  }

  const provided = extractRequestToken(req);
  const role = resolveTokenRole(provided);
  if (role === 'none') {
    res.status(401).json({
      ok: false,
      error:
        'Unauthorized: Token truy cập Media Server không đúng hoặc bị thiếu.',
    });
    return;
  }

  next();
}

/** Chỉ cho phép Admin (MEDIA_TOKEN) điều khiển TV LAN — chặn 403 đối với MEDIA_VIEWER_TOKEN */
function requireAdminMediaToken(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!config.mediaToken) {
    next();
    return;
  }

  const provided = extractRequestToken(req);
  const role = resolveTokenRole(provided);

  if (role === 'viewer') {
    res.status(403).json({
      ok: false,
      error:
        'Token này chỉ có quyền xem Thư viện Little Fox (Viewer), không có quyền tắt/mở TV của chủ máy chủ.',
    });
    return;
  }

  if (role !== 'admin') {
    res.status(401).json({
      ok: false,
      error: 'Unauthorized: Cần MEDIA_TOKEN (Admin) để điều khiển TV qua LAN.',
    });
    return;
  }

  next();
}

// 1. Health check (có trả thêm quyền token nếu client gửi kèm X-Media-Token)
app.get('/api/health', async (req: Request, res: Response) => {
  const levelsCount = await countLevels(config.mediaRoot);
  const provided = extractRequestToken(req);
  const tokenRole = provided ? resolveTokenRole(provided) : 'public';

  res.json({
    ok: true,
    mediaRoot: config.mediaRoot,
    thumbsDir: config.thumbsDir,
    levelsCount,
    tvConfigured: Boolean(config.samsungTvIp),
    role: tokenRole,
    streamingMode: {
      maxRangeChunkBytes: config.maxRangeChunkBytes,
      libraryCacheTtlMs: config.libraryCacheTtlMs,
      maxThumbConcurrency: config.maxThumbConcurrency,
    },
  });
});

// 2. Quét thư viện 3 cấp: Level -> Series -> Episodes (có RAM cache 60s + ?refresh=1 làm mới ngay)
app.get(
  '/api/library',
  requireMediaReadToken,
  async (req: Request, res: Response) => {
    const startedAt = Date.now();
    try {
      const forceRefresh =
        req.query.refresh === '1' || req.query.refresh === 'true';
      const tokenForUrls = extractRequestToken(req) || config.mediaToken;
      const { data: baseLib, cacheStatus } =
        await getCachedBaseLibrary(forceRefresh);
      const responsePayload = attachTokenToLibraryResponse(
        baseLib,
        tokenForUrls,
      );

      res.setHeader('X-Library-Cache', cacheStatus);
      res.setHeader('X-Response-Time', `${Date.now() - startedAt}ms`);
      res.json(responsePayload);
    } catch (error) {
      res.status(500).json({
        error: 'Không thể quét thư mục thư viện video.',
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

// 3. Ảnh bìa Series hoặc thumbnail trích từ ffmpeg giây thứ 4 (tối đa 2 luồng đồng thời, lưu trên SSD)
app.get('/api/thumb', requireMediaReadToken, (req: Request, res: Response) => {
  void handleThumbRequest(req, res);
});

// 4. Stream video hỗ trợ HTTP Range 206 Partial Content (cắt mảnh 4 MB tối ưu rclone mount)
app.get('/api/stream', requireMediaReadToken, (req: Request, res: Response) => {
  void handleStreamRequest(req, res);
});
app.head('/api/stream', requireMediaReadToken, (req: Request, res: Response) => {
  void handleStreamRequest(req, res);
});

// 4.5. Phụ đề tiếng Anh .srt -> WebVTT / .vtt (Admin + Viewer)
app.get(
  '/api/subtitle',
  requireMediaReadToken,
  (req: Request, res: Response) => {
    void handleSubtitleRequest(req, res);
  },
);

// 5. Tắt nguồn Samsung TV qua mạng LAN (CHỈ ADMIN MEDIA_TOKEN)
app.post(
  '/api/tv/power-off',
  requireAdminMediaToken,
  async (_req: Request, res: Response) => {
    const result = await sendSamsungLanPowerOff();
    res.status(result.ok ? 200 : 502).json(result);
  },
);

// 6. Mở thẳng ứng dụng KidSafe TV trên Samsung TV qua LAN (CHỈ ADMIN MEDIA_TOKEN)
app.post(
  '/api/tv/launch-app',
  requireAdminMediaToken,
  async (_req: Request, res: Response) => {
    const result = await launchSamsungKidSafeApp();
    res.status(result.ok ? 200 : 502).json(result);
  },
);

app.use((_req: Request, res: Response) => {
  res
    .status(404)
    .json({ error: 'Endpoint không tồn tại trên KidSafe Media Server.' });
});

// Chỉ gọi app.listen() khi chạy trực tiếp (không tự mở port khi import trong Vitest)
const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('index.js') || process.argv[1].endsWith('index.ts'));

if (isDirectRun) {
  app.listen(config.port, '0.0.0.0', () => {
    console.log(
      JSON.stringify({
        service: 'kidsafe-media-server',
        port: config.port,
        mediaRoot: config.mediaRoot,
        thumbsDir: config.thumbsDir,
        maxRangeChunkBytes: config.maxRangeChunkBytes,
        libraryCacheTtlMs: config.libraryCacheTtlMs,
        maxThumbConcurrency: config.maxThumbConcurrency,
        tvConfigured: Boolean(config.samsungTvIp),
        authEnabled: Boolean(config.mediaToken),
      }),
    );
  });
}
