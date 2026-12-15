import {
  generateVapidKeys,
  sendWebPush,
  type PushSubscriptionData,
  type StoredVapidKeys,
} from './webPush';

interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

interface AssetsFetcher {
  fetch(request: Request): Promise<Response>;
}

interface DurableObjectStorageLike {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put<T = unknown>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
  setAlarm(scheduledTime: number | Date): Promise<void>;
  deleteAlarm(): Promise<void>;
}

interface DurableObjectStateLike {
  storage: DurableObjectStorageLike;
}

interface DurableObjectStubLike {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

interface DurableObjectNamespaceLike {
  idFromName(name: string): unknown;
  get(id: unknown): DurableObjectStubLike;
}

interface WorkerEnv {
  FITPULSE_KV?: KVNamespaceLike;
  PUSH_TIMER?: DurableObjectNamespaceLike;
  ASSETS: AssetsFetcher;
}

const VAPID_KV_KEY = 'fitpulse:vapid:v1';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS',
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

async function getOrCreateVapidKeys(env: WorkerEnv): Promise<StoredVapidKeys | null> {
  const kv = env.FITPULSE_KV;
  if (!kv) return null;
  const cached = await kv.get(VAPID_KV_KEY);
  if (cached) {
    try {
      const parsed = JSON.parse(cached) as StoredVapidKeys;
      if (parsed?.publicKey && parsed?.privateJwk) return parsed;
    } catch {
      // regenerate if corrupted
    }
  }
  const fresh = await generateVapidKeys();
  await kv.put(VAPID_KV_KEY, JSON.stringify(fresh));
  return fresh;
}

function isValidSubscription(sub: unknown): sub is PushSubscriptionData {
  if (!sub || typeof sub !== 'object') return false;
  const s = sub as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  return (
    typeof s.endpoint === 'string' &&
    s.endpoint.startsWith('https://') &&
    typeof s.keys?.p256dh === 'string' &&
    s.keys.p256dh.length > 10 &&
    typeof s.keys?.auth === 'string' &&
    s.keys.auth.length > 5
  );
}

interface PendingPushTask {
  subscription: PushSubscriptionData;
  title: string;
  body: string;
  tag: string;
}

export class PushTimerDO {
  private state: DurableObjectStateLike;
  private env: WorkerEnv;

  constructor(state: DurableObjectStateLike, env: WorkerEnv) {
    this.state = state;
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/schedule') {
      const payload = (await request.json()) as {
        subscription: PushSubscriptionData;
        fireAtMs: number;
        title: string;
        body: string;
        tag?: string;
      };
      const now = Date.now();
      const clampedAt = Math.min(now + 15 * 60 * 1000, Math.max(now + 1000, Math.round(payload.fireAtMs)));
      const task: PendingPushTask = {
        subscription: payload.subscription,
        title: payload.title || '🔔 休息结束！',
        body: payload.body || '开始下一组训练吧',
        tag: payload.tag || 'fitpulse-rest-timer',
      };
      await this.state.storage.put('pending', task);
      await this.state.storage.setAlarm(clampedAt);
      return jsonRes({ ok: true, scheduledAt: clampedAt }, 200);
    }

    if (request.method === 'POST' && url.pathname === '/cancel') {
      await this.state.storage.delete('pending');
      await this.state.storage.deleteAlarm();
      return jsonRes({ ok: true, cancelled: true }, 200);
    }

    return jsonRes({ error: 'Not Found' }, 404);
  }

  async alarm(): Promise<void> {
    const task = await this.state.storage.get<PendingPushTask>('pending');
    await this.state.storage.delete('pending');
    if (!task) return;
    const vapid = await getOrCreateVapidKeys(this.env);
    if (!vapid) return;
    try {
      await sendWebPush(
        task.subscription,
        { title: task.title, body: task.body, tag: task.tag },
        vapid,
      );
    } catch {
      // ignore delivery failure on expired subscription
    }
  }
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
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

    if (url.pathname === '/api/push/vapid-key' && request.method === 'GET') {
      const vapid = await getOrCreateVapidKeys(env);
      if (!vapid) {
        return jsonRes({ error: '未绑定 FITPULSE_KV', code: 'KV_NOT_BOUND' }, 503);
      }
      return jsonRes({ publicKey: vapid.publicKey }, 200);
    }

    if (url.pathname === '/api/push/schedule' && request.method === 'POST') {
      if (!env.PUSH_TIMER) {
        return jsonRes({ error: '未绑定 PUSH_TIMER 定时服务', code: 'DO_NOT_BOUND' }, 503);
      }
      const body = (await request.json().catch(() => null)) as {
        deviceId?: string;
        subscription?: unknown;
        fireAtMs?: number;
        title?: string;
        body?: string;
        tag?: string;
      } | null;
      if (
        !body ||
        typeof body.deviceId !== 'string' ||
        body.deviceId.trim().length < 4 ||
        !isValidSubscription(body.subscription) ||
        typeof body.fireAtMs !== 'number'
      ) {
        return jsonRes({ error: '无效的推送参数', code: 'INVALID_PUSH_PAYLOAD' }, 400);
      }
      const stub = env.PUSH_TIMER.get(env.PUSH_TIMER.idFromName(body.deviceId.trim()));
      return stub.fetch('https://push-timer/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription: body.subscription,
          fireAtMs: body.fireAtMs,
          title: body.title ?? '🔔 休息结束！',
          body: body.body ?? '开始下一组训练吧',
          tag: body.tag ?? 'fitpulse-rest-timer',
        }),
      });
    }

    if (url.pathname === '/api/push/cancel' && request.method === 'POST') {
      if (!env.PUSH_TIMER) {
        return jsonRes({ ok: true, skipped: true }, 200);
      }
      const body = (await request.json().catch(() => null)) as { deviceId?: string } | null;
      if (!body || typeof body.deviceId !== 'string' || body.deviceId.trim().length < 4) {
        return jsonRes({ error: '缺少 deviceId', code: 'INVALID_DEVICE_ID' }, 400);
      }
      const stub = env.PUSH_TIMER.get(env.PUSH_TIMER.idFromName(body.deviceId.trim()));
      return stub.fetch('https://push-timer/cancel', { method: 'POST' });
    }

    if (url.pathname === '/api/push/test' && request.method === 'POST') {
      const vapid = await getOrCreateVapidKeys(env);
      if (!vapid) {
        return jsonRes({ error: '未绑定 FITPULSE_KV', code: 'KV_NOT_BOUND' }, 503);
      }
      const body = (await request.json().catch(() => null)) as { subscription?: unknown } | null;
      if (!body || !isValidSubscription(body.subscription)) {
        return jsonRes({ error: '无效的推送订阅', code: 'INVALID_SUBSCRIPTION' }, 400);
      }
      const result = await sendWebPush(
        body.subscription,
        {
          title: '🔔 练记推送测试成功！',
          body: '组间休息到点后，就算刷抖音/听歌也会这样提醒你',
          tag: 'fitpulse-rest-test',
        },
        vapid,
      );
      return jsonRes(result, result.ok ? 200 : 502);
    }

    return env.ASSETS.fetch(request);
  },
};
