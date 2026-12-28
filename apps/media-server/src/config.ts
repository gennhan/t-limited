import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';

export interface MediaServerConfig {
  port: number;
  mediaRoot: string;
  thumbsDir: string;
  mediaToken: string;
  mediaViewerToken: string;
  samsungTvIp: string;
  samsungTvTokenFile: string;
  samsungAppId: string;
  libraryCacheTtlMs: number;
  maxRangeChunkBytes: number;
  maxThumbConcurrency: number;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const n = Number.parseInt(raw ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

const mediaRoot = path.resolve(process.env.MEDIA_ROOT || '/srv/kidsafe-media');
const rawThumbsDir = (process.env.THUMBS_DIR ?? '').trim();
const maxRangeChunkMb = parsePositiveInt(process.env.MAX_RANGE_CHUNK_MB, 4);

export const config: MediaServerConfig = {
  port: parsePositiveInt(process.env.PORT, 3456),
  mediaRoot,
  // Tách thư mục cache thumbnail sang SSD cục bộ để tương thích 100% với rclone mount --read-only
  thumbsDir: rawThumbsDir
    ? path.resolve(rawThumbsDir)
    : path.join(mediaRoot, '.thumbs'),
  mediaToken: (process.env.MEDIA_TOKEN ?? '').trim(),
  mediaViewerToken: (process.env.MEDIA_VIEWER_TOKEN ?? '').trim(),
  samsungTvIp: (process.env.SAMSUNG_TV_IP ?? '').trim(),
  samsungTvTokenFile: path.resolve(
    process.env.SAMSUNG_TV_TOKEN_FILE || './.tv-token.json',
  ),
  samsungAppId: (process.env.SAMSUNG_APP_ID ?? 'K1dS4f3TV1.KidSafeTV').trim(),
  libraryCacheTtlMs: parsePositiveInt(process.env.LIBRARY_CACHE_TTL_MS, 60_000),
  maxRangeChunkBytes: maxRangeChunkMb * 1024 * 1024,
  maxThumbConcurrency: Math.min(
    8,
    parsePositiveInt(process.env.MAX_THUMB_CONCURRENCY, 2),
  ),
};

export const ALLOWED_VIDEO_EXTENSIONS = new Set(['.mp4', '.m4v', '.webm']);
export const COVER_FILE_CANDIDATES = [
  'cover.jpg',
  'cover.jpeg',
  'cover.png',
  'cover.webp',
];

/** So sánh token theo thời gian hằng số chống timing side-channel */
export function verifyTokenConstantTime(
  provided: string,
  expected: string,
): boolean {
  const hashA = crypto.createHash('sha256').update(provided).digest();
  const hashB = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Chặn triệt để Path Traversal:
 * - Cấm null byte, cấm segment `..`, cấm thư mục/file ẩn bắt đầu bằng `.`
 * - Bắt buộc `path.resolve` cuối cùng phải nằm trong `MEDIA_ROOT`
 */
export function resolveSafeMediaPath(
  mediaRootDir: string,
  rawRelativePath: string,
): { absPath: string; normalizedRelativePath: string } | null {
  if (!rawRelativePath || rawRelativePath.includes('\0')) {
    return null;
  }

  const slashNormalized = rawRelativePath
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\/+$/, '');

  if (!slashNormalized) {
    return null;
  }

  const segments = slashNormalized.split('/').filter(Boolean);
  if (segments.length === 0) {
    return null;
  }

  for (const segment of segments) {
    if (segment === '.' || segment === '..' || segment.startsWith('.')) {
      return null;
    }
  }

  const resolvedRoot = path.resolve(mediaRootDir);
  const absPath = path.resolve(resolvedRoot, ...segments);

  if (
    absPath !== resolvedRoot &&
    !absPath.startsWith(`${resolvedRoot}${path.sep}`)
  ) {
    return null;
  }

  return {
    absPath,
    normalizedRelativePath: segments.join('/'),
  };
}

export function sha1Hex(input: string): string {
  return crypto.createHash('sha1').update(input).digest('hex');
}
