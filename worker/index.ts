interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

interface AssetsFetcher {
  fetch(request: Request): Promise<Response>;
}

interface WorkerEnv {
  FITPULSE_KV?: KVNamespaceLike;
  ASSETS: AssetsFetcher;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Sync-Key',
  'Access-Control-Max-Age': '86400',
};

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

async function hashSyncKey(rawKey: string): Promise<string> {
  const bytes = new TextEncoder().encode(rawKey);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function resolveStorageKey(
  request: Request,
  prefix = 'fitpulse:backup:',
): Promise<{ key?: string; errorRes?: Response }> {
  const raw = (request.headers.get('X-Sync-Key') || '').trim();
  if (raw.length < 4) {
    return { errorRes: jsonRes({ error: '同步口令至少需要 4 位字符', code: 'INVALID_KEY' }, 400) };
  }
  const hex = await hashSyncKey(raw);
  return { key: `${prefix}${hex}` };
}

async function handleGet(request: Request, env: WorkerEnv): Promise<Response> {
  const kv = env.FITPULSE_KV;
  if (!kv) {
    return jsonRes({ error: '尚未在 Cloudflare 控制台绑定 FITPULSE_KV 存储', code: 'KV_NOT_BOUND' }, 503);
  }
  const { key, errorRes } = await resolveStorageKey(request);
  if (!key) return errorRes!;

  const stored = await kv.get(key);
  if (!stored) {
    return jsonRes({ error: '云端暂无该口令的备份记录', code: 'NOT_FOUND' }, 404);
  }
  return new Response(stored, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

async function handlePut(request: Request, env: WorkerEnv): Promise<Response> {
  const kv = env.FITPULSE_KV;
  if (!kv) {
    return jsonRes({ error: '尚未在 Cloudflare 控制台绑定 FITPULSE_KV 存储', code: 'KV_NOT_BOUND' }, 503);
  }
  const { key, errorRes } = await resolveStorageKey(request);
  if (!key) return errorRes!;

  const bodyText = await request.text();
  if (bodyText.length > 5 * 1024 * 1024) {
    return jsonRes({ error: '备份体积超过 5MB 上限', code: 'PAYLOAD_TOO_LARGE' }, 413);
  }
  try {
    const parsed = JSON.parse(bodyText) as { workouts?: unknown };
    if (!parsed || !Array.isArray(parsed.workouts)) {
      return jsonRes({ error: '无效的备份格式', code: 'INVALID_PAYLOAD' }, 400);
    }
  } catch {
    return jsonRes({ error: 'JSON 解析失败', code: 'INVALID_JSON' }, 400);
  }

  await kv.put(key, bodyText);
  return jsonRes({ ok: true, updatedAt: Date.now() }, 200);
}

async function handleDietGet(request: Request, env: WorkerEnv): Promise<Response> {
  const kv = env.FITPULSE_KV;
  if (!kv) {
    return jsonRes({ error: '尚未在 Cloudflare 控制台绑定 FITPULSE_KV 存储', code: 'KV_NOT_BOUND' }, 503);
  }
  const { key, errorRes } = await resolveStorageKey(request, 'fitpulse:diet:');
  if (!key) return errorRes!;

  const stored = await kv.get(key);
  if (!stored) {
    return jsonRes({ days: {}, updatedAt: 0 }, 200);
  }
  return new Response(stored, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

async function handleDietPut(request: Request, env: WorkerEnv): Promise<Response> {
  const kv = env.FITPULSE_KV;
  if (!kv) {
    return jsonRes({ error: '尚未在 Cloudflare 控制台绑定 FITPULSE_KV 存储', code: 'KV_NOT_BOUND' }, 503);
  }
  const { key, errorRes } = await resolveStorageKey(request, 'fitpulse:diet:');
  if (!key) return errorRes!;

  const bodyText = await request.text();
  if (bodyText.length > 2 * 1024 * 1024) {
    return jsonRes({ error: '饮食记录体积超过 2MB 上限', code: 'PAYLOAD_TOO_LARGE' }, 413);
  }
  try {
    const parsed = JSON.parse(bodyText) as { days?: unknown };
    if (!parsed || typeof parsed.days !== 'object' || parsed.days === null) {
      return jsonRes({ error: '无效的饮食数据格式', code: 'INVALID_PAYLOAD' }, 400);
    }
  } catch {
    return jsonRes({ error: 'JSON 解析失败', code: 'INVALID_JSON' }, 400);
  }

  await kv.put(key, bodyText);
  return jsonRes({ ok: true, updatedAt: Date.now() }, 200);
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/sync' || url.pathname === '/api/diet') {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }
    }
    if (url.pathname === '/api/sync') {
      if (request.method === 'GET') {
        return handleGet(request, env);
      }
      if (request.method === 'PUT') {
        return handlePut(request, env);
      }
      return jsonRes({ error: 'Method Not Allowed', code: 'METHOD_NOT_ALLOWED' }, 405);
    }
    if (url.pathname === '/api/diet') {
      if (request.method === 'GET') {
        return handleDietGet(request, env);
      }
      if (request.method === 'PUT') {
        return handleDietPut(request, env);
      }
      return jsonRes({ error: 'Method Not Allowed', code: 'METHOD_NOT_ALLOWED' }, 405);
    }

    return env.ASSETS.fetch(request);
  },
};
