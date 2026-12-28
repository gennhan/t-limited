import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  resolveSafeMediaPath,
  verifyTokenConstantTime,
} from '../config.js';
import { convertSrtToVtt } from '../subtitles.js';

describe('resolveSafeMediaPath (Chống Path Traversal)', () => {
  const mediaRoot = path.resolve('/srv/kidsafe-media');

  it('chấp nhận đường dẫn 3 cấp Little Fox hợp lệ', () => {
    const res = resolveSafeMediaPath(mediaRoot, 'Level 2/Rocket Girl/01 Episode 1.mp4');
    expect(res).not.toBeNull();
    expect(res?.normalizedRelativePath).toBe('Level 2/Rocket Girl/01 Episode 1.mp4');
    expect(res?.absPath.startsWith(mediaRoot)).toBe(true);
  });

  it('chặn triệt để Path Traversal, null byte và thư mục ẩn (.thumbs, .env)', () => {
    expect(resolveSafeMediaPath(mediaRoot, '../etc/passwd')).toBeNull();
    expect(resolveSafeMediaPath(mediaRoot, 'Level 2/../../.env')).toBeNull();
    expect(resolveSafeMediaPath(mediaRoot, '.thumbs/abc.jpg')).toBeNull();
    expect(resolveSafeMediaPath(mediaRoot, 'Level 2/.hidden/a.mp4')).toBeNull();
    expect(resolveSafeMediaPath(mediaRoot, 'Level 2/a.mp4\0.jpg')).toBeNull();
    expect(resolveSafeMediaPath(mediaRoot, '')).toBeNull();
  });
});

describe('convertSrtToVtt', () => {
  it('chuyển đổi chuẩn UTF-8 BOM, bỏ số thứ tự cue và đổi dấu phẩy sang dấu chấm WebVTT', () => {
    const srt = [
      '\uFEFF1',
      '00:00:01,250 --> 00:00:03,800',
      'Hello Rocket Girl!',
      '',
      '2',
      '00:00:04,000 --> 00:00:06,500',
      'Let us save the city!',
    ].join('\r\n');

    const vtt = convertSrtToVtt(srt);
    expect(vtt.startsWith('WEBVTT\n\n')).toBe(true);
    expect(vtt).toContain('00:00:01.250 --> 00:00:03.800');
    expect(vtt).toContain('00:00:04.000 --> 00:00:06.500');
    expect(vtt).not.toContain('00:00:01,250');
    expect(vtt).toContain('Hello Rocket Girl!');
  });
});

describe('verifyTokenConstantTime', () => {
  it('xác thực chính xác token và từ chối chuỗi sai/độ dài khác', () => {
    expect(verifyTokenConstantTime('secret-admin-123', 'secret-admin-123')).toBe(true);
    expect(verifyTokenConstantTime('secret-admin-124', 'secret-admin-123')).toBe(false);
    expect(verifyTokenConstantTime('short', 'secret-admin-123')).toBe(false);
  });
});
