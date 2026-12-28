import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { Request, Response } from 'express';
import {
  ALLOWED_VIDEO_EXTENSIONS,
  config,
  resolveSafeMediaPath,
} from './config.js';

function getVideoMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.webm') return 'video/webm';
  return 'video/mp4';
}

export interface ParsedByteRange {
  start: number;
  end: number;
  chunkSize: number;
}

/**
 * Phân tích HTTP Range chuẩn RFC 7233 kèm giới hạn mảnh tối đa cho yêu cầu mở `bytes=start-`
 * (mặc định 4 MB) để tối ưu độ mượt khi tua trên rclone mount Google Drive & Cloudflare Tunnel.
 */
export function parseRangeHeader(
  rangeHeader: string,
  fileSize: number,
  maxOpenEndedChunkBytes: number,
): ParsedByteRange | null {
  if (fileSize <= 0) return null;

  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return null;

  const rawStart = match[1];
  const rawEnd = match[2];

  let start: number;
  let end: number;

  if (rawStart === '' && rawEnd !== '') {
    // Suffix byte range: bytes=-500
    const suffixLength = Number.parseInt(rawEnd, 10);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) {
      return null;
    }
    start = Math.max(0, fileSize - suffixLength);
    end = fileSize - 1;
  } else {
    start = Number.parseInt(rawStart, 10);
    if (!Number.isFinite(start) || start < 0 || start >= fileSize) {
      return null;
    }

    if (rawEnd === '') {
      // Yêu cầu mở `bytes=start-`: cắt mảnh tối đa (VD 4 MB) để trình phát nhận khung hình đầu nhanh & tua không kéo thừa dữ liệu
      const cappedEnd =
        maxOpenEndedChunkBytes > 0
          ? start + maxOpenEndedChunkBytes - 1
          : fileSize - 1;
      end = Math.min(fileSize - 1, cappedEnd);
    } else {
      end = Number.parseInt(rawEnd, 10);
      if (!Number.isFinite(end) || end < start) {
        return null;
      }
      end = Math.min(end, fileSize - 1);
    }
  }

  return {
    start,
    end,
    chunkSize: end - start + 1,
  };
}

/**
 * GET /api/stream?path=<relativePath>&token=...
 * Hỗ trợ đầy đủ HTTP Range Requests (206 Partial Content, Accept-Ranges: bytes)
 * tối ưu cho Samsung Tizen, Android TV Kiosk & rclone mount Google Drive 5TB.
 */
export async function handleStreamRequest(
  req: Request,
  res: Response,
): Promise<void> {
  const startedAt = Date.now();
  const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
  const resolved = resolveSafeMediaPath(config.mediaRoot, rawPath);

  if (!resolved) {
    res.status(400).json({ error: 'Đường dẫn path không hợp lệ.' });
    return;
  }

  const ext = path.extname(resolved.absPath).toLowerCase();
  if (!ALLOWED_VIDEO_EXTENSIONS.has(ext)) {
    res.status(400).json({ error: 'Chỉ cho phép stream định dạng .mp4, .m4v, .webm.' });
    return;
  }

  let stat;
  try {
    stat = await fsp.stat(resolved.absPath);
    if (!stat.isFile()) {
      res.status(404).json({ error: 'Không tìm thấy tệp video.' });
      return;
    }
  } catch {
    res.status(404).json({ error: 'Không tìm thấy tệp video.' });
    return;
  }

  const fileSize = stat.size;
  const contentType = getVideoMimeType(resolved.absPath);
  const rangeHeader = req.headers.range;

  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'private, max-age=3600');

  // Nếu là HEAD request (trình phát kiểm tra kích thước trước)
  if (req.method === 'HEAD') {
    res.setHeader('Content-Length', String(fileSize));
    res.setHeader('X-Response-Time', `${Date.now() - startedAt}ms`);
    res.status(200).end();
    return;
  }

  if (!rangeHeader) {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'X-Response-Time': `${Date.now() - startedAt}ms`,
    });
    const fullStream = fs.createReadStream(resolved.absPath, {
      highWaterMark: 256 * 1024,
    });
    req.on('close', () => fullStream.destroy());
    fullStream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });
    fullStream.pipe(res);
    return;
  }

  const parsed = parseRangeHeader(
    rangeHeader,
    fileSize,
    config.maxRangeChunkBytes,
  );
  if (!parsed) {
    res.setHeader('Content-Range', `bytes */${fileSize}`);
    res.status(416).end();
    return;
  }

  const { start, end, chunkSize } = parsed;

  res.writeHead(206, {
    'Content-Range': `bytes ${start}-${end}/${fileSize}`,
    'Accept-Ranges': 'bytes',
    'Content-Length': chunkSize,
    'Content-Type': contentType,
    'X-Response-Time': `${Date.now() - startedAt}ms`,
  });

  const stream = fs.createReadStream(resolved.absPath, {
    start,
    end,
    highWaterMark: 256 * 1024,
  });
  req.on('close', () => stream.destroy());
  stream.on('error', () => {
    if (!res.headersSent) res.status(500).end();
    else res.end();
  });
  stream.pipe(res);
}
