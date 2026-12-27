export interface ResolvedChannel {
  channelId: string;
  title: string;
  avatarUrl: string;
  handle: string | null;
}

export interface FeedVideoItem {
  videoId: string;
  channelId: string;
  channelTitle: string;
  title: string;
  thumbnail: string;
  publishedAt: string;
  link: string;
}

export interface CombinedFeedResult {
  videos: FeedVideoItem[];
  total: number;
  channelCount: number;
  failedChannels: string[];
  cachedAt: string;
}

export class WorkerHttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'WorkerHttpError';
    this.status = status;
  }
}

const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
]);

const CHANNEL_ID_REGEX = /^UC[\w-]{20,30}$/;
const MAX_CHANNEL_IDS = 25;
const MAX_HTML_BYTES = 2 * 1024 * 1024; // 2 MB cap để bảo vệ bộ nhớ Worker
const MAX_RSS_BYTES = 1 * 1024 * 1024; // 1 MB cap cho mỗi RSS feed XML

const YOUTUBE_FETCH_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9,vi;q=0.8',
  Cookie: 'SOCS=CAI',
};

/** Giải mã HTML/XML entities cơ bản và mã Unicode dạng &#...; / &#x...; */
export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#(\d+);/g, (_match, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    });
}

/** Đọc response stream có giới hạn dung lượng để tránh tràn RAM 128MB của Worker */
export async function readBoundedText(
  response: Response,
  maxBytes: number,
): Promise<string> {
  if (!response.body) {
    return '';
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let totalBytes = 0;
  let output = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      if (totalBytes + value.byteLength > maxBytes) {
        const remaining = maxBytes - totalBytes;
        if (remaining > 0) {
          output += decoder.decode(value.subarray(0, remaining), { stream: false });
        }
        await reader.cancel();
        break;
      }

      totalBytes += value.byteLength;
      output += decoder.decode(value, { stream: true });
    }
    output += decoder.decode();
  } finally {
    reader.releaseLock();
  }

  return output;
}

/** Chuẩn hóa & kiểm tra URL kênh YouTube hợp lệ (chống SSRF) */
export function normalizeYouTubeChannelUrl(rawInput: string): URL {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new WorkerHttpError(400, 'Thiếu tham số url của kênh YouTube.');
  }

  let candidate = trimmed;
  if (candidate.startsWith('@')) {
    candidate = `https://www.youtube.com/${candidate}`;
  } else if (CHANNEL_ID_REGEX.test(candidate)) {
    candidate = `https://www.youtube.com/channel/${candidate}`;
  } else if (
    /^(?:www\.|m\.)?youtube\.com\//i.test(candidate)
  ) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new WorkerHttpError(400, 'URL kênh YouTube không đúng định dạng.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new WorkerHttpError(400, 'Chỉ hỗ trợ giao thức http hoặc https.');
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(host)) {
    throw new WorkerHttpError(
      400,
      'Chỉ chấp nhận URL thuộc tên miền youtube.com.',
    );
  }

  // Luôn chuẩn hóa sang https://www.youtube.com và bỏ các tab phụ như /videos, /shorts, /featured
  const cleanedPath = parsed.pathname
    .replace(/\/(videos|shorts|streams|playlists|community|channels|about|featured)\/?$/i, '')
    .replace(/\/+$/, '');

  if (!cleanedPath || cleanedPath === '/') {
    throw new WorkerHttpError(
      400,
      'URL chưa trỏ tới một kênh YouTube cụ thể (ví dụ /@handle, /channel/UC..., hoặc /c/...).',
    );
  }

  return new URL(`https://www.youtube.com${cleanedPath}`);
}

function extractMetaContent(html: string, attrName: string, attrValue: string): string | null {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patternA = new RegExp(
    `<meta\\b[^>]*\\b${attrName}=["']${escaped}["'][^>]*\\bcontent=["']([^"']+)["'][^>]*>`,
    'i',
  );
  const matchA = html.match(patternA);
  if (matchA?.[1]) return decodeHtmlEntities(matchA[1].trim());

  const patternB = new RegExp(
    `<meta\\b[^>]*\\bcontent=["']([^"']+)["'][^>]*\\b${attrName}=["']${escaped}["'][^>]*>`,
    'i',
  );
  const matchB = html.match(patternB);
  if (matchB?.[1]) return decodeHtmlEntities(matchB[1].trim());

  return null;
}

function extractLinkHref(html: string, relValue: string): string | null {
  const escaped = relValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patternA = new RegExp(
    `<link\\b[^>]*\\brel=["']${escaped}["'][^>]*\\bhref=["']([^"']+)["'][^>]*>`,
    'i',
  );
  const matchA = html.match(patternA);
  if (matchA?.[1]) return decodeHtmlEntities(matchA[1].trim());

  const patternB = new RegExp(
    `<link\\b[^>]*\\bhref=["']([^"']+)["'][^>]*\\brel=["']${escaped}["'][^>]*>`,
    'i',
  );
  const matchB = html.match(patternB);
  if (matchB?.[1]) return decodeHtmlEntities(matchB[1].trim());

  return null;
}

function extractHandleFromPath(urlOrPath: string): string | null {
  const match = urlOrPath.match(/\/(@[^/?#"'\s]+)/);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

function extractChannelIdFromHtml(html: string, urls: string[]): string | null {
  // 1. Trích trực tiếp từ URL nếu là dạng /channel/UC...
  for (const urlStr of urls) {
    const urlMatch = urlStr.match(/\/channel\/(UC[\w-]{20,30})\b/);
    if (urlMatch?.[1]) return urlMatch[1];
  }

  // 2. Từ <link rel="canonical" href=".../channel/UC...">
  const canonical = extractLinkHref(html, 'canonical');
  if (canonical) {
    const match = canonical.match(/\/channel\/(UC[\w-]{20,30})\b/);
    if (match?.[1]) return match[1];
  }

  // 3. Từ các thẻ <meta> chuẩn của YouTube
  const metaIdentifier =
    extractMetaContent(html, 'itemprop', 'identifier') ??
    extractMetaContent(html, 'itemprop', 'channelId');
  if (metaIdentifier && CHANNEL_ID_REGEX.test(metaIdentifier)) {
    return metaIdentifier;
  }

  const ogUrl = extractMetaContent(html, 'property', 'og:url');
  if (ogUrl) {
    const match = ogUrl.match(/\/channel\/(UC[\w-]{20,30})\b/);
    if (match?.[1]) return match[1];
  }

  // 4. Fallback từ JSON nhúng (ytInitialData / metadata)
  const jsonPatterns = [
    /"externalId"\s*:\s*"(UC[\w-]{20,30})"/,
    /"channelId"\s*:\s*"(UC[\w-]{20,30})"/,
    /"browseId"\s*:\s*"(UC[\w-]{20,30})"/,
    /https?:\/\/www\.youtube\.com\/channel\/(UC[\w-]{20,30})\b/,
  ];

  for (const pattern of jsonPatterns) {
    const match = html.match(pattern);
    if (match?.[1]) return match[1];
  }

  return null;
}

/** Fetch trang kênh YouTube và trích xuất { channelId, title, avatarUrl, handle } */
export async function resolveYouTubeChannel(
  rawUrl: string,
): Promise<ResolvedChannel> {
  const normalizedUrl = normalizeYouTubeChannelUrl(rawUrl);

  let response: Response;
  try {
    response = await fetch(normalizedUrl.toString(), {
      method: 'GET',
      redirect: 'follow',
      headers: YOUTUBE_FETCH_HEADERS,
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new WorkerHttpError(
      502,
      `Không thể kết nối tới YouTube để lấy thông tin kênh: ${
        error instanceof Error ? error.message : 'Lỗi mạng'
      }`,
    );
  }

  if (response.status === 404) {
    throw new WorkerHttpError(404, 'Không tìm thấy kênh YouTube theo đường dẫn đã nhập.');
  }

  if (!response.ok) {
    throw new WorkerHttpError(
      502,
      `YouTube trả về mã lỗi HTTP ${response.status} khi truy cập trang kênh.`,
    );
  }

  const html = await readBoundedText(response, MAX_HTML_BYTES);

  const channelId = extractChannelIdFromHtml(html, [
    normalizedUrl.toString(),
    response.url,
  ]);
  if (!channelId) {
    throw new WorkerHttpError(
      404,
      'Không trích xuất được channelId (bắt đầu bằng UC) từ trang kênh YouTube này.',
    );
  }

  const ogTitle =
    extractMetaContent(html, 'property', 'og:title') ??
    extractMetaContent(html, 'name', 'title');
  const titleTagMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
  const fallbackTitle = titleTagMatch?.[1]
    ? decodeHtmlEntities(titleTagMatch[1]).replace(/\s*-\s*YouTube\s*$/i, '').trim()
    : '';
  const title = (ogTitle || fallbackTitle || channelId).trim();

  const avatarUrl =
    extractMetaContent(html, 'property', 'og:image') ??
    extractLinkHref(html, 'image_src') ??
    '';

  let handle =
    extractHandleFromPath(normalizedUrl.pathname) ??
    extractHandleFromPath(response.url);

  if (!handle) {
    const vanityMatch =
      html.match(/"vanityChannelUrl"\s*:\s*"https?:\/\/(?:www\.)?youtube\.com\/(@[^"/?#\\]+)"/i) ??
      html.match(/"canonicalBaseUrl"\s*:\s*"\/(@[^"/?#\\]+)"/i);
    if (vanityMatch?.[1]) {
      try {
        handle = decodeURIComponent(vanityMatch[1]);
      } catch {
        handle = vanityMatch[1];
      }
    }
  }

  return {
    channelId,
    title,
    avatarUrl,
    handle,
  };
}

/** Kiểm tra video có phải YouTube Shorts hay không (lọc sạch /shorts/ và #shorts) */
export function isYouTubeShort(link: string, title: string): boolean {
  const lowerLink = link.toLowerCase();
  if (lowerLink.includes('/shorts/')) {
    return true;
  }

  const lowerTitle = title.toLowerCase();
  if (lowerTitle.includes('#shorts') || /(?:^|\s)#short(?:\b|$)/i.test(title)) {
    return true;
  }

  return false;
}

function extractXmlTag(block: string, tagName: string): string {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = block.match(
    new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i'),
  );
  return match?.[1] ? decodeHtmlEntities(match[1].trim()) : '';
}

function extractEntryLink(entryXml: string, videoId: string): string {
  const alternateA = entryXml.match(
    /<link\b[^>]*\brel=["']alternate["'][^>]*\bhref=["']([^"']+)["'][^>]*\/?>/i,
  );
  if (alternateA?.[1]) return decodeHtmlEntities(alternateA[1].trim());

  const alternateB = entryXml.match(
    /<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\brel=["']alternate["'][^>]*\/?>/i,
  );
  if (alternateB?.[1]) return decodeHtmlEntities(alternateB[1].trim());

  const genericLink = entryXml.match(/<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\/?>/i);
  if (genericLink?.[1]) return decodeHtmlEntities(genericLink[1].trim());

  return `https://www.youtube.com/watch?v=${videoId}`;
}

/** Parse nhẹ YouTube Atom RSS XML (không dùng DOM parser Node) + lọc bỏ Shorts */
export function parseYouTubeRssXml(
  xml: string,
  fallbackChannelId: string,
): FeedVideoItem[] {
  // Lấy tiêu đề kênh ở đầu feed (trước thẻ <entry> đầu tiên)
  const firstEntryIdx = xml.indexOf('<entry>');
  const headerXml = firstEntryIdx >= 0 ? xml.slice(0, firstEntryIdx) : xml;
  const feedTitle = extractXmlTag(headerXml, 'title');

  const items: FeedVideoItem[] = [];
  const entryRegex = /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi;

  let match: RegExpExecArray | null;
  while ((match = entryRegex.exec(xml)) !== null) {
    const entryXml = match[1];
    const videoId = extractXmlTag(entryXml, 'yt:videoId');
    if (!videoId) continue;

    const title = extractXmlTag(entryXml, 'title');
    const link = extractEntryLink(entryXml, videoId);

    // Lọc bỏ triệt để YouTube Shorts
    if (isYouTubeShort(link, title)) {
      continue;
    }

    const channelId =
      extractXmlTag(entryXml, 'yt:channelId') || fallbackChannelId;

    const authorBlockMatch = entryXml.match(/<author\b[^>]*>([\s\S]*?)<\/author>/i);
    const channelTitle =
      (authorBlockMatch?.[1]
        ? extractXmlTag(authorBlockMatch[1], 'name')
        : '') ||
      feedTitle ||
      channelId;

    const publishedAt =
      extractXmlTag(entryXml, 'published') ||
      extractXmlTag(entryXml, 'updated') ||
      '';

    items.push({
      videoId,
      channelId,
      channelTitle,
      title,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
      publishedAt,
      link,
    });
  }

  return items;
}

/** Chuẩn hóa danh sách channelIds từ query string (lọc hợp lệ, chống trùng, sắp xếp để tối ưu Cache) */
export function parseChannelIdsParam(rawParam: string | null): string[] {
  if (!rawParam || !rawParam.trim()) {
    throw new WorkerHttpError(
      400,
      'Thiếu tham số channelIds (ví dụ: ?channelIds=UC1,UC2).',
    );
  }

  const rawList = rawParam
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

  if (rawList.length === 0) {
    throw new WorkerHttpError(400, 'Danh sách channelIds không được để trống.');
  }

  const uniqueValid = new Set<string>();
  const invalid: string[] = [];

  for (const id of rawList) {
    if (CHANNEL_ID_REGEX.test(id)) {
      uniqueValid.add(id);
    } else {
      invalid.push(id);
    }
  }

  if (uniqueValid.size === 0) {
    throw new WorkerHttpError(
      400,
      `Không có channelId hợp lệ nào (phải bắt đầu bằng UC). Giá trị sai: ${invalid.slice(0, 3).join(', ')}`,
    );
  }

  return Array.from(uniqueValid).sort().slice(0, MAX_CHANNEL_IDS);
}

async function fetchSingleChannelRss(channelId: string): Promise<FeedVideoItem[]> {
  const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(
    channelId,
  )}`;

  const response = await fetch(feedUrl, {
    method: 'GET',
    headers: {
      'User-Agent': YOUTUBE_FETCH_HEADERS['User-Agent'],
      Accept: 'application/atom+xml,application/xml,text/xml;q=0.9,*/*;q=0.8',
    },
    signal: AbortSignal.timeout(8_000),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const xml = await readBoundedText(response, MAX_RSS_BYTES);
  return parseYouTubeRssXml(xml, channelId);
}

/** Đọc đồng thời RSS Feed các kênh, gộp, lọc Shorts và sắp xếp mới nhất trước */
export async function fetchCombinedFeed(
  channelIds: string[],
): Promise<CombinedFeedResult> {
  const settled = await Promise.allSettled(
    channelIds.map(async (channelId) => ({
      channelId,
      items: await fetchSingleChannelRss(channelId),
    })),
  );

  const dedupedByVideoId = new Map<string, FeedVideoItem>();
  const failedChannels: string[] = [];

  for (let i = 0; i < settled.length; i++) {
    const result = settled[i];
    if (result.status === 'fulfilled') {
      for (const item of result.value.items) {
        if (!dedupedByVideoId.has(item.videoId)) {
          dedupedByVideoId.set(item.videoId, item);
        }
      }
    } else {
      failedChannels.push(channelIds[i]);
      console.error(
        JSON.stringify({
          message: 'rss_fetch_failed',
          channelId: channelIds[i],
          error:
            result.reason instanceof Error
              ? result.reason.message
              : String(result.reason),
        }),
      );
    }
  }

  const videos = Array.from(dedupedByVideoId.values()).sort((a, b) => {
    const tsA = Date.parse(a.publishedAt) || 0;
    const tsB = Date.parse(b.publishedAt) || 0;
    return tsB - tsA;
  });

  return {
    videos,
    total: videos.length,
    channelCount: channelIds.length,
    failedChannels,
    cachedAt: new Date().toISOString(),
  };
}
