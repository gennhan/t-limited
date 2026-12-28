import { describe, expect, it } from 'vitest';
import {
  formatDurationSeconds,
  formatPairingCode,
  formatWatchedSummary,
  isWithinQuietHours,
} from '../../data/mockData';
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

  it('chuẩn hóa phím Back trên Samsung Tizen (10009), Android TV (4 / GoBack) và PC (Escape)', () => {
    expect(normalizeTvKey(mkEvent('Unidentified', 10009)).action).toBe('BACK');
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
