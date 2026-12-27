import fs from 'node:fs/promises';
import path from 'node:path';
import type { Request, Response } from 'express';
import { config, resolveSafeMediaPath } from './config.js';

const ALLOWED_SUBTITLE_EXTENSIONS = new Set(['.srt', '.vtt']);

/** Chuyển đổi chuẩn file phụ đề SubRip (.srt) sang WebVTT (.vtt) cho thẻ <track> HTML5 */
export function convertSrtToVtt(srtRaw: string): string {
  // Bỏ UTF-8 BOM nếu có và chuẩn hóa xuống dòng LF
  const cleaned = srtRaw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

  const lines = cleaned.split('\n');
  const out: string[] = ['WEBVTT', ''];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const nextLine = lines[i + 1] ?? '';

    // Bỏ dòng số thứ tự cue thuần túy của .srt ngay trước dòng timestamp
    if (
      /^\s*\d+\s*$/.test(line) &&
      /^\s*\d{1,2}:\d{2}:\d{2}[,.]\d{3}\s*-->\s*\d{1,2}:\d{2}:\d{2}[,.]\d{3}/.test(
        nextLine,
      )
    ) {
      continue;
    }

    // Đổi dấu phẩy thập phân (00:00:01,250) thành dấu chấm chuẩn WebVTT (00:00:01.250)
    if (
      /^\s*\d{1,2}:\d{2}:\d{2}[,.]\d{3}\s*-->\s*\d{1,2}:\d{2}:\d{2}[,.]\d{3}/.test(
        line,
      )
    ) {
      const normalizedCue = line.replace(
        /(\d{1,2}:\d{2}:\d{2}),(\d{3})/g,
        '$1.$2',
      );
      out.push(normalizedCue);
      continue;
    }

    out.push(line);
  }

  return `${out.join('\n').trim()}\n`;
}

/**
 * GET /api/subtitle?path=<relativePath>&token=...
 * - Chỉ phục vụ tệp .vtt hoặc .srt nằm trong MEDIA_ROOT
 * - Tự động chuyển đổi .srt -> WebVTT on-the-fly kèm Content-Type: text/vtt
 */
export async function handleSubtitleRequest(
  req: Request,
  res: Response,
): Promise<void> {
  const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
  const resolved = resolveSafeMediaPath(config.mediaRoot, rawPath);

  if (!resolved) {
    res.status(400).json({ error: 'Đường dẫn phụ đề không hợp lệ.' });
    return;
  }

  const ext = path.extname(resolved.absPath).toLowerCase();
  if (!ALLOWED_SUBTITLE_EXTENSIONS.has(ext)) {
    res.status(400).json({ error: 'Chỉ hỗ trợ phụ đề định dạng .srt hoặc .vtt.' });
    return;
  }

  let content: string;
  try {
    const stat = await fs.stat(resolved.absPath);
    if (!stat.isFile() || stat.size > 5 * 1024 * 1024) {
      res.status(404).json({ error: 'Không tìm thấy tệp phụ đề hợp lệ.' });
      return;
    }
    content = await fs.readFile(resolved.absPath, 'utf-8');
  } catch {
    res.status(404).json({ error: 'Không tìm thấy tệp phụ đề.' });
    return;
  }

  const vttBody =
    ext === '.vtt'
      ? content.replace(/^\uFEFF/, '')
      : convertSrtToVtt(content);

  res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.status(200).send(vttBody);
}
