import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { config, verifyTokenConstantTime } from './config.js';
import { countLevels, scanMediaLibrary } from './library.js';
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

// CORS đầy đủ hỗ trợ Range, Authorization, X-Media-Token cho Samsung Tizen TV & Parent PWA
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, HEAD, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Range, Authorization, X-Media-Token, Content-Type',
  );
  res.setHeader(
    'Access-Control-Expose-Headers',
    'Accept-Ranges, Content-Range, Content-Length, Content-Type',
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

  const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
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
      error: 'Unauthorized: Token truy cập Media Server không đúng hoặc bị thiếu.',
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
    levelsCount,
    tvConfigured: Boolean(config.samsungTvIp),
    role: tokenRole,
  });
});

// 2. Quét thư viện 3 cấp: Level -> Series -> Episodes (Admin + Viewer)
app.get('/api/library', requireMediaReadToken, async (req: Request, res: Response) => {
  try {
    const tokenForUrls = extractRequestToken(req) || config.mediaToken;
    const library = await scanMediaLibrary(config.mediaRoot, tokenForUrls);
    res.json(library);
  } catch (error) {
    res.status(500).json({
      error: 'Không thể quét thư mục thư viện video.',
      detail: error instanceof Error ? error.message : String(error),
    });
  }
});

// 3. Ảnh bìa Series hoặc thumbnail trích từ ffmpeg giây thứ 4 (Admin + Viewer)
app.get('/api/thumb', requireMediaReadToken, (req: Request, res: Response) => {
  void handleThumbRequest(req, res);
});

// 4. Stream video hỗ trợ HTTP Range 206 Partial Content (Admin + Viewer)
app.get('/api/stream', requireMediaReadToken, (req: Request, res: Response) => {
  void handleStreamRequest(req, res);
});
app.head('/api/stream', requireMediaReadToken, (req: Request, res: Response) => {
  void handleStreamRequest(req, res);
});

// 4.5. Phụ đề tiếng Anh .srt -> WebVTT / .vtt (Admin + Viewer)
app.get('/api/subtitle', requireMediaReadToken, (req: Request, res: Response) => {
  void handleSubtitleRequest(req, res);
});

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
  res.status(404).json({ error: 'Endpoint không tồn tại trên KidSafe Media Server.' });
});

app.listen(config.port, '0.0.0.0', () => {
  console.log(
    JSON.stringify({
      service: 'kidsafe-media-server',
      port: config.port,
      mediaRoot: config.mediaRoot,
      tvConfigured: Boolean(config.samsungTvIp),
      authEnabled: Boolean(config.mediaToken),
    }),
  );
});
