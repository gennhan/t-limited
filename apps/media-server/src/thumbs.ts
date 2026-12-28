import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type { Request, Response } from 'express';
import {
  ALLOWED_VIDEO_EXTENSIONS,
  config,
  resolveSafeMediaPath,
  sha1Hex,
} from './config.js';
import { findSeriesCoverFile, listSortedVideoFiles } from './library.js';

const execFileAsync = promisify(execFile);

const inFlightThumbJobs = new Map<string, Promise<string>>();

/**
 * Hàng đợi giới hạn số tiến trình ffmpeg chạy đồng thời (mặc định 2)
 * nhằm tránh "bão thumbnail" kéo hàng chục file MP4 cùng lúc trên rclone mount gây giật video đang phát.
 */
export function createConcurrencyLimiter(maxConcurrent: number) {
  const limit = Math.max(1, Math.floor(maxConcurrent));
  let active = 0;
  const queue: Array<() => void> = [];

  const next = () => {
    if (active >= limit) return;
    const task = queue.shift();
    if (task) task();
  };

  return function runLimited<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const execute = () => {
        active += 1;
        fn()
          .then(resolve, reject)
          .finally(() => {
            active -= 1;
            next();
          });
      };

      if (active < limit) {
        execute();
      } else {
        queue.push(execute);
      }
    });
  };
}

const runFfmpegLimited = createConcurrencyLimiter(config.maxThumbConcurrency);

function getImageContentType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
}

async function runFfmpegSnapshot(
  videoAbsPath: string,
  outputPath: string,
  seekTime: string,
): Promise<void> {
  await execFileAsync(
    'ffmpeg',
    [
      '-y',
      '-ss',
      seekTime,
      '-i',
      videoAbsPath,
      '-frames:v',
      '1',
      '-vf',
      'scale=480:-1',
      '-q:v',
      '3',
      outputPath,
    ],
    { timeout: 25_000 },
  );
}

async function fileExists(targetPath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(targetPath);
    return stat.isFile() && stat.size > 0;
  } catch {
    return false;
  }
}

async function ensureVideoThumbnail(
  videoAbsPath: string,
  normalizedRelativePath: string,
): Promise<string> {
  const thumbsDir = config.thumbsDir;
  const hash = sha1Hex(normalizedRelativePath);
  const thumbPath = path.join(thumbsDir, `${hash}.jpg`);

  if (await fileExists(thumbPath)) {
    return thumbPath;
  }

  const existingJob = inFlightThumbJobs.get(hash);
  if (existingJob) {
    return existingJob;
  }

  const job = runFfmpegLimited(async () => {
    // Kiểm tra lại cache lần 2 phòng trường hợp vừa có job khác tạo xong trong lúc chờ hàng đợi
    if (await fileExists(thumbPath)) {
      return thumbPath;
    }

    await fs.mkdir(thumbsDir, { recursive: true });
    const tmpPath = path.join(thumbsDir, `${hash}.${Date.now()}.tmp.jpg`);

    try {
      await runFfmpegSnapshot(videoAbsPath, tmpPath, '00:00:04');
      if (!(await fileExists(tmpPath))) {
        // Fallback cho clip rất ngắn dưới 4 giây
        await runFfmpegSnapshot(videoAbsPath, tmpPath, '00:00:01');
      }

      if (!(await fileExists(tmpPath))) {
        throw new Error('ffmpeg không tạo được file ảnh thumbnail.');
      }

      await fs.rename(tmpPath, thumbPath);
      return thumbPath;
    } catch (error) {
      await fs.unlink(tmpPath).catch(() => undefined);
      throw error;
    }
  }).finally(() => {
    inFlightThumbJobs.delete(hash);
  });

  inFlightThumbJobs.set(hash, job);
  return job;
}

/**
 * GET /api/thumb?path=<relativePath>&token=...
 * - Nếu là thư mục Series có cover.jpg/cover.png -> trả trực tiếp
 * - Nếu không (hoặc là file video) -> trích 1 khung hình ở giây thứ 4 bằng ffmpeg (480px JPEG)
 *   và lưu cache vĩnh viễn vào THUMBS_DIR (mặc định ổ SSD cục bộ, không ghi ngược lên Google Drive)
 */
export async function handleThumbRequest(
  req: Request,
  res: Response,
): Promise<void> {
  const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
  const resolved = resolveSafeMediaPath(config.mediaRoot, rawPath);

  if (!resolved) {
    res.status(400).json({ error: 'Đường dẫn path không hợp lệ.' });
    return;
  }

  let stat;
  try {
    stat = await fs.stat(resolved.absPath);
  } catch {
    res.status(404).json({ error: 'Không tìm thấy tệp hoặc thư mục media.' });
    return;
  }

  // Trường hợp 1: Đường dẫn trỏ vào thư mục Series
  if (stat.isDirectory()) {
    const coverFile = await findSeriesCoverFile(resolved.absPath);
    if (coverFile) {
      res.setHeader('Content-Type', getImageContentType(coverFile));
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(coverFile);
      return;
    }

    const videos = await listSortedVideoFiles(resolved.absPath);
    if (videos.length === 0) {
      res.status(404).json({ error: 'Thư mục không có ảnh bìa hay video.' });
      return;
    }

    const firstVideoName = videos[0];
    const firstVideoAbs = path.join(resolved.absPath, firstVideoName);
    const firstVideoRel = `${resolved.normalizedRelativePath}/${firstVideoName}`;

    try {
      const thumbPath = await ensureVideoThumbnail(firstVideoAbs, firstVideoRel);
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
      res.sendFile(thumbPath);
    } catch (error) {
      res.status(500).json({
        error: 'Không tạo được ảnh thumbnail cho bộ truyện.',
        detail: error instanceof Error ? error.message : String(error),
      });
    }
    return;
  }

  // Trường hợp 2: Đường dẫn trỏ trực tiếp tới tệp video
  const ext = path.extname(resolved.absPath).toLowerCase();
  if (!ALLOWED_VIDEO_EXTENSIONS.has(ext)) {
    res.status(400).json({ error: 'Định dạng tệp không phải video được hỗ trợ.' });
    return;
  }

  try {
    const thumbPath = await ensureVideoThumbnail(
      resolved.absPath,
      resolved.normalizedRelativePath,
    );
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.sendFile(thumbPath);
  } catch (error) {
    res.status(500).json({
      error: 'Lỗi ffmpeg khi trích xuất thumbnail (hãy kiểm tra đã cài ffmpeg).',
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}
