import { describe, expect, it } from 'vitest';
import {
  formatDurationSeconds,
  formatPairingCode,
  formatWatchedSummary,
  isWithinQuietHours,
} from '../../data/mockData';
import {
  getRecentSeriesItems,
  saveEpisodeProgress,
} from '../libraryProgress';
import type { LibraryLevel } from '../../types/tv';
import { normalizeMediaServerUrl } from '../mediaApi';
import { normalizeTvKey } from '../tizenKeys';

describe('isWithinQuietHours', () => {
  it('trả về false khi tắt khung giờ cấm xem', () => {
    const d = new Date('2026-12-28T22:00:00+07:00');
    expect(isWithinQuietHours(d, false, '21:30', '06:30')).toBe(false);
  });

  it('xử lý chính xác khung giờ trong ngày (12:30 – 14:00)', () => {
    expect(
      isWithinQuietHours(new Date('2026-12-28T12:29:00+07:00'), true, '12:30', '14:00'),
    ).toBe(false);
    expect(
      isWithinQuietHours(new Date('2026-12-28T12:30:00+07:00'), true, '12:30', '14:00'),
    ).toBe(true);
    expect(
      isWithinQuietHours(new Date('2026-12-28T13:59:00+07:00'), true, '12:30', '14:00'),
    ).toBe(true);
    expect(
      isWithinQuietHours(new Date('2026-12-28T14:00:00+07:00'), true, '12:30', '14:00'),
    ).toBe(false);
  });

  it('xử lý chính xác khung giờ qua đêm (21:30 – 06:30)', () => {
    expect(
      isWithinQuietHours(new Date('2026-12-28T21:29:00+07:00'), true, '21:30', '06:30'),
    ).toBe(false);
    expect(
      isWithinQuietHours(new Date('2026-12-28T21:30:00+07:00'), true, '21:30', '06:30'),
    ).toBe(true);
    expect(
      isWithinQuietHours(new Date('2026-12-28T02:15:00+07:00'), true, '21:30', '06:30'),
    ).toBe(true);
    expect(
      isWithinQuietHours(new Date('2026-12-28T06:29:00+07:00'), true, '21:30', '06:30'),
    ).toBe(true);
    expect(
      isWithinQuietHours(new Date('2026-12-28T06:30:00+07:00'), true, '21:30', '06:30'),
    ).toBe(false);
  });
});

describe('normalizeTvKey (Tizen + Android TV + PC)', () => {
  const mkEvent = (key: string, keyCode = 0) =>
    ({ key, keyCode, which: keyCode }) as KeyboardEvent;

  it('chuẩn hóa phím Back/Exit trên Samsung Tizen (10009, 10182), Android TV (4 / GoBack) và PC (Escape)', () => {
    expect(normalizeTvKey(mkEvent('Unidentified', 10009)).action).toBe('BACK');
    expect(normalizeTvKey(mkEvent('Unidentified', 10182)).action).toBe('BACK');
    expect(normalizeTvKey(mkEvent('Exit', 0)).action).toBe('BACK');
    expect(normalizeTvKey(mkEvent('Unidentified', 4)).action).toBe('BACK');
    expect(normalizeTvKey(mkEvent('GoBack', 0)).action).toBe('BACK');
    expect(normalizeTvKey(mkEvent('Escape', 27)).action).toBe('BACK');
  });

  it('chuẩn hóa phím OK/Enter trên Samsung Remote (13) và Android TV DPAD_CENTER (23 / Select)', () => {
    expect(normalizeTvKey(mkEvent('Enter', 13)).action).toBe('ENTER');
    expect(normalizeTvKey(mkEvent('Select', 0)).action).toBe('ENTER');
    expect(normalizeTvKey(mkEvent('Unidentified', 23)).action).toBe('ENTER');
  });

  it('chuẩn hóa phím số hàng chính, Numpad và phím tắt Dev F2/F3', () => {
    expect(normalizeTvKey(mkEvent('5', 53))).toMatchObject({
      action: 'DIGIT',
      digit: '5',
    });
    expect(normalizeTvKey(mkEvent('Unidentified', 103))).toMatchObject({
      action: 'DIGIT',
      digit: '7',
    });
    expect(normalizeTvKey(mkEvent('F2', 113)).action).toBe('DEV_SOFT_WARN');
    expect(normalizeTvKey(mkEvent('F3', 114)).action).toBe('DEV_HARD_LOCK');
  });
});

describe('format helpers', () => {
  it('format mã ghép đôi 6 số và bộ đếm thời gian chuẩn', () => {
    expect(formatPairingCode('453093')).toBe('453-093');
    expect(formatWatchedSummary(0)).toBe('0 giây');
    expect(formatWatchedSummary(125)).toBe('2p 05s');
    expect(formatDurationSeconds(65)).toBe('01:05');
  });

  it('chuẩn hóa Media Server URL tự thêm https:// và bỏ dấu gạch chéo thừa', () => {
    expect(normalizeMediaServerUrl('  media.example.com///  ')).toBe(
      'https://media.example.com',
    );
    expect(normalizeMediaServerUrl('http://192.168.1.10:3456/')).toBe(
      'http://192.168.1.10:3456',
    );
    expect(normalizeMediaServerUrl('   ')).toBe('');
  });
});

describe('libraryProgress (Auto-Resume & Completed state)', () => {
  const sampleLevels: LibraryLevel[] = [
    {
      id: 'lv2',
      name: 'Level 2',
      relativePath: 'Level 2',
      seriesCount: 1,
      series: [
        {
          id: 's1',
          levelName: 'Level 2',
          name: 'Magic_Marker',
          relativePath: 'Level 2/Magic_Marker',
          coverUrl: '/cover.jpg',
          episodeCount: 2,
          episodes: [
            {
              id: 'ep1',
              title: 'Ep 1',
              fileName: 'ep1.mp4',
              relativePath: 'Level 2/Magic_Marker/ep1.mp4',
              streamUrl: '/stream1',
              thumbUrl: '/thumb1',
              subtitleUrl: null,
            },
            {
              id: 'ep2',
              title: 'Ep 2',
              fileName: 'ep2.mp4',
              relativePath: 'Level 2/Magic_Marker/ep2.mp4',
              streamUrl: '/stream2',
              thumbUrl: '/thumb2',
              subtitleUrl: null,
            },
          ],
        },
      ],
    },
  ];

  it('gợi ý tập tiếp theo khi xem xong >= 90%, nhưng khôi phục đúng vị trí nếu tua lùi về giữa tập', () => {
    const mem = new Map<string, string>();
    const prevWin = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => mem.set(k, v),
        removeItem: (k: string) => mem.delete(k),
      },
    };

    try {
      // 1. Xem đến 95% -> đánh dấu hoàn thành & gợi ý Tập 2
      const doneStore = saveEpisodeProgress({
        seriesId: 's1',
        episodeId: 'ep1',
        episodeTitle: 'Ep 1',
        currentTime: 86,
        duration: 90,
      });
      expect(doneStore.episodes.ep1.completed).toBe(true);
      const recentDone = getRecentSeriesItems(sampleLevels, doneStore);
      expect(recentDone[0].episode.id).toBe('ep2');
      expect(recentDone[0].isNextEpisode).toBe(true);

      // 2. Tua lùi về 29s -> bỏ dính completed để Xem tiếp gần đây & Auto-Resume giữ đúng Tập 1 ở 29s
      const rewoundStore = saveEpisodeProgress({
        seriesId: 's1',
        episodeId: 'ep1',
        episodeTitle: 'Ep 1',
        currentTime: 29,
        duration: 90,
      });
      expect(rewoundStore.episodes.ep1.completed).toBe(false);
      expect(rewoundStore.episodes.ep1.currentTime).toBe(29);
      const recentRewound = getRecentSeriesItems(sampleLevels, rewoundStore);
      expect(recentRewound[0].episode.id).toBe('ep1');
      expect(recentRewound[0].isNextEpisode).toBe(false);
      expect(recentRewound[0].currentTime).toBe(29);
    } finally {
      (globalThis as { window?: unknown }).window = prevWin;
    }
  });
});
