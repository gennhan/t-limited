import { describe, expect, it } from 'vitest';
import {
  decodeHtmlEntities,
  isYouTubeShort,
  normalizeYouTubeChannelUrl,
  parseChannelIdsParam,
  parseYouTubeRssXml,
} from '../youtubeRss';

describe('normalizeYouTubeChannelUrl (Chống SSRF & URL rác)', () => {
  it('chấp nhận các dạng URL kênh YouTube hợp lệ', () => {
    expect(
      normalizeYouTubeChannelUrl('https://www.youtube.com/@SuperSimpleSongs').toString(),
    ).toContain('youtube.com/@SuperSimpleSongs');
    expect(
      normalizeYouTubeChannelUrl('https://youtube.com/channel/UCLsooMJoIpl_7ux2jvdPB-Q').toString(),
    ).toContain('/channel/UCLsooMJoIpl_7ux2jvdPB-Q');
  });

  it('từ chối domain không phải YouTube (chống SSRF)', () => {
    expect(() => normalizeYouTubeChannelUrl('https://example.com/not-youtube')).toThrow();
    expect(() => normalizeYouTubeChannelUrl('https://youtube.com.evil.com/@test')).toThrow();
    expect(() => normalizeYouTubeChannelUrl('http://127.0.0.1:3456/api/health')).toThrow();
  });
});

describe('isYouTubeShort & parseYouTubeRssXml (Lọc sạch Shorts)', () => {
  it('nhận diện chính xác YouTube Shorts qua link hoặc tiêu đề', () => {
    expect(isYouTubeShort('https://www.youtube.com/shorts/abc123', 'Fun song')).toBe(true);
    expect(isYouTubeShort('https://www.youtube.com/watch?v=abc123', 'Dance #SHORTS')).toBe(true);
    expect(isYouTubeShort('https://www.youtube.com/watch?v=abc123', 'Wheels on the Bus')).toBe(false);
  });

  it('parse XML và loại bỏ 100% video Shorts, giải mã HTML entities', () => {
    const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns="http://www.w3.org/2005/Atom">
  <title>Super Simple Songs</title>
  <entry>
    <yt:videoId>vidNormal001</yt:videoId>
    <yt:channelId>UCLsooMJoIpl_7ux2jvdPB-Q</yt:channelId>
    <title>Twinkle &amp; Friends &quot;Part 1&quot;</title>
    <link rel="alternate" href="https://www.youtube.com/watch?v=vidNormal001"/>
    <published>2026-12-20T10:00:00+00:00</published>
  </entry>
  <entry>
    <yt:videoId>vidShort002</yt:videoId>
    <yt:channelId>UCLsooMJoIpl_7ux2jvdPB-Q</yt:channelId>
    <title>Quick Dance Clip</title>
    <link rel="alternate" href="https://www.youtube.com/shorts/vidShort002"/>
    <published>2026-12-21T10:00:00+00:00</published>
  </entry>
  <entry>
    <yt:videoId>vidShort003</yt:videoId>
    <yt:channelId>UCLsooMJoIpl_7ux2jvdPB-Q</yt:channelId>
    <title>Counting 1-10 #Shorts</title>
    <link rel="alternate" href="https://www.youtube.com/watch?v=vidShort003"/>
    <published>2026-12-22T10:00:00+00:00</published>
  </entry>
</feed>`;

    const items = parseYouTubeRssXml(sampleXml, 'UCLsooMJoIpl_7ux2jvdPB-Q');
    expect(items).toHaveLength(1);
    expect(items[0].videoId).toBe('vidNormal001');
    expect(items[0].title).toBe('Twinkle & Friends "Part 1"');
    expect(items[0].thumbnail).toBe('https://i.ytimg.com/vi/vidNormal001/mqdefault.jpg');
  });
});

describe('parseChannelIdsParam & decodeHtmlEntities', () => {
  it('loại bỏ trùng lặp và từ chối channelId sai định dạng', () => {
    const ids = parseChannelIdsParam('UCLsooMJoIpl_7ux2jvdPB-Q,UCLsooMJoIpl_7ux2jvdPB-Q');
    expect(ids).toEqual(['UCLsooMJoIpl_7ux2jvdPB-Q']);
    expect(() => parseChannelIdsParam('bad_id_123')).toThrow();
  });

  it('giải mã entity số và cơ bản', () => {
    expect(decodeHtmlEntities('Tom &amp; Jerry &#39;Hi&#39;')).toBe("Tom & Jerry 'Hi'");
  });
});
