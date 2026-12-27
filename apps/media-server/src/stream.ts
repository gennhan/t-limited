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

/**
 * GET /api/stream?path=<relativePath>&token=...
 * Hỗ trợ đầy đủ HTTP Range Requests (206 Partial Content, Accept-Ranges: bytes)
 * để Samsung TV Tizen 6.5 tua video mượt tức thì.
 */
export async function handleStreamRequest(
  req: Request,
  res: Response,
): Promise<void> {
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
    res.status(200).end();
    return;
  }

  if (!rangeHeader) {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
    });
    const fullStream = fs.createReadStream(resolved.absPath);
    req.on('close', () => fullStream.destroy());
    fullStream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });
    fullStream.pipe(res);
    return;
  }

  // Parse Range: bytes=<start>-<end>
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) {
    res.setHeader('Content-Range', `bytes */${fileSize}`);
    res.status(416).end();
    return;
  }

  const rawStart = match[1];
  const rawEnd = match[2];

  let start: number;
  let end: number;

  if (rawStart === '' && rawEnd !== '') {
    // Suffix byte range: bytes=-500
    const suffixLength = Number.parseInt(rawEnd, 10);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) {
      res.setHeader('Content-Range', `bytes */${fileSize}`);
      res.status(416).end();
      return;
    }
    start = Math.max(0, fileSize - suffixLength);
    end = fileSize - 1;
  } else {
    start = Number.parseInt(rawStart, 10);
    end = rawEnd === '' ? fileSize - 1 : Number.parseInt(rawEnd, 10);
  }

  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    start >= fileSize ||
    end < start
  ) {
    res.setHeader('Content-Range', `bytes */${fileSize}`);
    res.status(416).end();
    return;
  }

  end = Math.min(end, fileSize - 1);
  const chunkSize = end - start + 1;

  res.writeHead(206, {
    'Content-Range': `bytes ${start}-${end}/${fileSize}`,
    'Accept-Ranges': 'bytes',
    'Content-Length': chunkSize,
    'Content-Type': contentType,
  });

  const stream = fs.createReadStream(resolved.absPath, { start, end });
  req.on('close', () => stream.destroy());
  stream.on('error', () => {
    if (!res.headersSent) res.status(500).end();
    else res.end();
  });
  stream.pipe(res);
}
