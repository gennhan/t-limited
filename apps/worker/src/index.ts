import { executeTvPowerOff } from './smartthings';
import {
  fetchCombinedFeed,
  normalizeYouTubeChannelUrl,
  parseChannelIdsParam,
  resolveYouTubeChannel,
  WorkerHttpError,
} from './youtubeRss';

const FEED_CACHE_TTL_SECONDS = 900; // 15 phút
const RESOLVE_CACHE_TTL_SECONDS = 3600; // 60 phút

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Worker-Secret',
  'Access-Control-Max-Age': '86400',
};

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function withCorsHeaders(
  response: Response,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    headers.set(key, value);
  }
  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      headers.set(key, value);
    }
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function getDefaultCache(): Cache | null {
  try {
    return (caches as CacheStorage & { default?: Cache }).default ?? null;
  } catch {
    return null;
  }
}

async function handleResolveChannel(
  url: URL,
  ctx: ExecutionContext,
): Promise<Response> {
  const rawChannelUrl = url.searchParams.get('url') ?? '';
  const normalizedChannelUrl = normalizeYouTubeChannelUrl(rawChannelUrl);

  const cache = getDefaultCache();
  const cacheKey = new Request(
    `https://kidsafe-tv-cache.internal/api/resolve-channel?url=${encodeURIComponent(
      normalizedChannelUrl.toString(),
    )}`,
    { method: 'GET' },
  );

  if (cache) {
    const cached = await cache.match(cacheKey);
    if (cached) {
      return withCorsHeaders(cached, { 'X-Cache': 'HIT' });
    }
  }

  const resolved = await resolveYouTubeChannel(normalizedChannelUrl.toString());
  const response = jsonResponse(resolved, 200, {
    'Cache-Control': `public, max-age=${RESOLVE_CACHE_TTL_SECONDS}, s-maxage=${RESOLVE_CACHE_TTL_SECONDS}`,
    'X-Cache': 'MISS',
  });

  if (cache) {
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }

  return response;
}

async function handleFeed(
  url: URL,
  ctx: ExecutionContext,
): Promise<Response> {
  const channelIds = parseChannelIdsParam(url.searchParams.get('channelIds'));
  const canonicalIds = channelIds.join(',');

  const cache = getDefaultCache();
  const cacheKey = new Request(
    `https://kidsafe-tv-cache.internal/api/feed?channelIds=${encodeURIComponent(
      canonicalIds,
    )}`,
    { method: 'GET' },
  );

  if (cache) {
    const cached = await cache.match(cacheKey);
    if (cached) {
      return withCorsHeaders(cached, { 'X-Cache': 'HIT' });
    }
  }

  const feedResult = await fetchCombinedFeed(channelIds);
  const response = jsonResponse(feedResult, 200, {
    'Cache-Control': `public, max-age=${FEED_CACHE_TTL_SECONDS}, s-maxage=${FEED_CACHE_TTL_SECONDS}`,
    'X-Cache': 'MISS',
  });

  if (cache) {
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }

  return response;
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    console.log(
      JSON.stringify({
        message: 'incoming_request',
        method: request.method,
        path: pathname,
      }),
    );

    try {
      if (
        request.method === 'GET' &&
        (pathname === '/' || pathname === '/health')
      ) {
        return jsonResponse({
          service: 'kidsafe-tv-worker',
          status: 'ok',
          endpoints: [
            'GET /api/resolve-channel?url=<youtube_url>',
            'GET /api/feed?channelIds=UC1,UC2,...',
            'POST /api/tv-power',
          ],
        });
      }

      if (pathname === '/api/resolve-channel') {
        if (request.method !== 'GET') {
          return jsonResponse({ error: 'Method Not Allowed. Dùng GET.' }, 405);
        }
        return await handleResolveChannel(url, ctx);
      }

      if (pathname === '/api/feed') {
        if (request.method !== 'GET') {
          return jsonResponse({ error: 'Method Not Allowed. Dùng GET.' }, 405);
        }
        return await handleFeed(url, ctx);
      }

      if (pathname === '/api/tv-power') {
        if (request.method !== 'POST') {
          return jsonResponse({ error: 'Method Not Allowed. Dùng POST.' }, 405);
        }
        const { status, payload } = await executeTvPowerOff(request, env);
        return jsonResponse(payload, status, {
          'Cache-Control': 'no-store',
        });
      }

      return jsonResponse(
        {
          error: 'Endpoint không tồn tại.',
          path: pathname,
        },
        404,
      );
    } catch (error) {
      if (error instanceof WorkerHttpError) {
        return jsonResponse(
          { error: error.message },
          error.status,
          { 'Cache-Control': 'no-store' },
        );
      }

      console.error(
        JSON.stringify({
          message: 'unhandled_worker_error',
          path: pathname,
          error: error instanceof Error ? error.message : String(error),
        }),
      );

      return jsonResponse(
        { error: 'Lỗi hệ thống nội bộ tại Edge Proxy Worker.' },
        500,
        { 'Cache-Control': 'no-store' },
      );
    }
  },
} satisfies ExportedHandler<Env>;
