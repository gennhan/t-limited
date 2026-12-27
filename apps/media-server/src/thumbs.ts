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
  const thumbsDir = path.join(config.mediaRoot, '.thumbs');
  const hash = sha1Hex(normalizedRelativePath);
  const thumbPath = path.join(thumbsDir, `${hash}.jpg`);

  if (await fileExists(thumbPath)) {
    return thumbPath;
  }

  const existingJob = inFlightThumbJobs.get(hash);
  if (existingJob) {
    return existingJob;
  }

  const job = (async () => {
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
    } finally {
      inFlightThumbJobs.delete(hash);
    }
  })();

  inFlightThumbJobs.set(hash, job);
  return job;
}

/**
 * GET /api/thumb?path=<relativePath>&token=...
 * - Nếu là thư mục Series có cover.jpg/cover.png -> trả trực tiếp
 * - Nếu không (hoặc là file video) -> trích 1 khung hình ở giây thứ 4 bằng ffmpeg (480px JPEG)
 *   và lưu cache vĩnh viễn vào ${MEDIA_ROOT}/.thumbs/<sha1>.jpg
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
