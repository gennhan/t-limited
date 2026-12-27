import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';

export interface MediaServerConfig {
  port: number;
  mediaRoot: string;
  mediaToken: string;
  mediaViewerToken: string;
  samsungTvIp: string;
  samsungTvTokenFile: string;
  samsungAppId: string;
}

const rawPort = Number.parseInt(process.env.PORT ?? '3456', 10);

export const config: MediaServerConfig = {
  port: Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 3456,
  mediaRoot: path.resolve(process.env.MEDIA_ROOT || '/srv/kidsafe-media'),
  mediaToken: (process.env.MEDIA_TOKEN ?? '').trim(),
  mediaViewerToken: (process.env.MEDIA_VIEWER_TOKEN ?? '').trim(),
  samsungTvIp: (process.env.SAMSUNG_TV_IP ?? '').trim(),
  samsungTvTokenFile: path.resolve(
    process.env.SAMSUNG_TV_TOKEN_FILE || './.tv-token.json',
  ),
  samsungAppId: (process.env.SAMSUNG_APP_ID ?? 'K1dS4f3TV1.KidSafeTV').trim(),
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
  mediaRoot: string,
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

  const resolvedRoot = path.resolve(mediaRoot);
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
