import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  resolveSafeMediaPath,
  verifyTokenConstantTime,
} from '../config.js';
import { attachTokenToLibraryResponse } from '../index.js';
import type { LibraryResponse } from '../library.js';
import { parseRangeHeader } from '../stream.js';
import { convertSrtToVtt } from '../subtitles.js';
import { createConcurrencyLimiter } from '../thumbs.js';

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

describe('parseRangeHeader (Chế độ 1A: Cắt mảnh 4 MB chống nghẽn rclone mount)', () => {
  const fileSize = 50 * 1024 * 1024; // 50 MB
  const cap4Mb = 4 * 1024 * 1024;

  it('cắt mảnh tối đa 4 MB cho yêu cầu mở bytes=0- để tăng tốc mở khung hình đầu', () => {
    const parsed = parseRangeHeader('bytes=0-', fileSize, cap4Mb);
    expect(parsed).toEqual({
      start: 0,
      end: cap4Mb - 1,
      chunkSize: cap4Mb,
    });
  });

  it('kẹp đúng cuối tệp khi vị trí tua gần EOF', () => {
    const startNearEnd = fileSize - 1024;
    const parsed = parseRangeHeader(`bytes=${startNearEnd}-`, fileSize, cap4Mb);
    expect(parsed).toEqual({
      start: startNearEnd,
      end: fileSize - 1,
      chunkSize: 1024,
    });
  });

  it('tôn trọng khoảng Range cụ thể và xử lý suffix bytes=-500, từ chối vượt biên', () => {
    expect(parseRangeHeader('bytes=100-1099', fileSize, cap4Mb)).toEqual({
      start: 100,
      end: 1099,
      chunkSize: 1000,
    });
    expect(parseRangeHeader('bytes=-500', fileSize, cap4Mb)).toEqual({
      start: fileSize - 500,
      end: fileSize - 1,
      chunkSize: 500,
    });
    expect(parseRangeHeader(`bytes=${fileSize}-`, fileSize, cap4Mb)).toBeNull();
    expect(parseRangeHeader('bytes=500-100', fileSize, cap4Mb)).toBeNull();
  });
});

describe('createConcurrencyLimiter (Chống bão ffmpeg thumbnail)', () => {
  it('không bao giờ vượt quá giới hạn 2 tác vụ chạy đồng thời', async () => {
    const limit2 = createConcurrencyLimiter(2);
    let running = 0;
    let maxObserved = 0;

    const tasks = Array.from({ length: 6 }, (_, idx) =>
      limit2(async () => {
        running += 1;
        maxObserved = Math.max(maxObserved, running);
        await new Promise((r) => setTimeout(r, 15));
        running -= 1;
        return idx;
      }),
    );

    const results = await Promise.all(tasks);
    expect(results).toEqual([0, 1, 2, 3, 4, 5]);
    expect(maxObserved).toBeLessThanOrEqual(2);
  });
});

describe('attachTokenToLibraryResponse (Tách quyền Admin/Viewer trên chung 1 RAM Cache)', () => {
  const baseLib: LibraryResponse = {
    mediaRoot: '/srv/kidsafe-media',
    levelsCount: 1,
    totalSeries: 1,
    totalEpisodes: 1,
    levels: [
      {
        id: 'lvl-1',
        name: 'Level 2',
        relativePath: 'Level 2',
        seriesCount: 1,
        series: [
          {
            id: 'ser-1',
            levelName: 'Level 2',
            name: 'Rocket Girl',
            relativePath: 'Level 2/Rocket Girl',
            episodeCount: 1,
            coverUrl: '/api/thumb?path=Level+2%2FRocket+Girl',
            episodes: [
              {
                id: 'ep-1',
                title: '01 Episode 1',
                fileName: '01 Episode 1.mp4',
                relativePath: 'Level 2/Rocket Girl/01 Episode 1.mp4',
                streamUrl: '/api/stream?path=Level+2%2FRocket+Girl%2F01+Episode+1.mp4',
                thumbUrl: '/api/thumb?path=Level+2%2FRocket+Girl%2F01+Episode+1.mp4',
                subtitleUrl: '/api/subtitle?path=Level+2%2FRocket+Girl%2F01+Episode+1.srt',
              },
            ],
          },
        ],
      },
    ],
  };

  it('gắn riêng token của từng vai trò và không bao giờ làm biến đổi cache gốc', () => {
    const adminResp = attachTokenToLibraryResponse(baseLib, 'ADMIN_SECRET');
    const viewerResp = attachTokenToLibraryResponse(baseLib, 'VIEWER_ONLY');

    expect(adminResp.levels[0].series[0].episodes[0].streamUrl).toContain('token=ADMIN_SECRET');
    expect(viewerResp.levels[0].series[0].episodes[0].streamUrl).toContain('token=VIEWER_ONLY');
    expect(viewerResp.levels[0].series[0].episodes[0].streamUrl).not.toContain('ADMIN_SECRET');
    expect(baseLib.levels[0].series[0].episodes[0].streamUrl).not.toContain('token=');
  });
});
