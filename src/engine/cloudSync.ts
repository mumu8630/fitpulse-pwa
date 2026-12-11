import { exportBackupJson, importBackupJson } from '../db/database';
import type { DietCloudPayload } from '../db/types';

export interface CloudSyncConfig {
  syncKey: string;
  autoSync: boolean;
  lastSyncedAt?: number;
}

const CLOUD_SYNC_CONFIG_KEY = 'fitpulse_cloud_sync_v1';
const DIET_CACHE_KEY = 'fitpulse_diet_cache_v1';
const SHARED_COOKIE_NAME = 'zovoel_sync_key';
export const FOOD_SITE_URL = 'https://food.zovoel.me';

function readSharedCookieKey(): string {
  try {
    const m = document.cookie.match(new RegExp(`(?:^|; )${SHARED_COOKIE_NAME}=([^;]+)`));
    return m ? decodeURIComponent(m[1]).trim() : '';
  } catch {
    return '';
  }
}

export function writeSharedCookieKey(syncKey: string): void {
  const trimmed = syncKey.trim();
  if (trimmed.length < 4) return;
  try {
    const host = window.location.hostname;
    const domainPart = host === 'zovoel.me' || host.endsWith('.zovoel.me') ? '; Domain=.zovoel.me' : '';
    const securePart = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${SHARED_COOKIE_NAME}=${encodeURIComponent(trimmed)}; Path=/; Max-Age=31536000; SameSite=Lax${domainPart}${securePart}`;
  } catch {
    // ignore cookie errors
  }
}

export function consumeKeyFromUrlHash(): string {
  try {
    const hash = window.location.hash || '';
    if (!hash || hash.startsWith('#sync')) return '';
    const params = new URLSearchParams(hash.replace(/^#/, ''));
    const k = (params.get('k') || '').trim();
    if (k.length >= 4) {
      params.delete('k');
      const rest = params.toString();
      window.history.replaceState(null, '', window.location.pathname + window.location.search + (rest ? `#${rest}` : ''));
      return k;
    }
  } catch {
    // ignore
  }
  return '';
}

export function buildFoodJumpUrl(dateStr?: string): string {
  const cfg = loadCloudSyncConfig();
  const params = new URLSearchParams();
  if (cfg.syncKey.trim().length >= 4) params.set('k', cfg.syncKey.trim());
  if (dateStr) params.set('d', dateStr);
  const qs = params.toString();
  return qs ? `${FOOD_SITE_URL}/#${qs}` : FOOD_SITE_URL;
}

export function loadCloudSyncConfig(): CloudSyncConfig {
  let localKey = '';
  let autoSync = false;
  let lastSyncedAt: number | undefined;
  try {
    const raw = localStorage.getItem(CLOUD_SYNC_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CloudSyncConfig>;
      localKey = typeof parsed.syncKey === 'string' ? parsed.syncKey.trim() : '';
      autoSync = Boolean(parsed.autoSync);
      lastSyncedAt = typeof parsed.lastSyncedAt === 'number' ? parsed.lastSyncedAt : undefined;
    }
  } catch {
    // ignore storage errors
  }

  // 隐式继承：URL Hash (#k=) 或 .zovoel.me 主域名共享 Cookie
  const hashKey = consumeKeyFromUrlHash();
  const cookieKey = readSharedCookieKey();
  const resolvedKey = hashKey || localKey || cookieKey;

  if (resolvedKey.length >= 4 && resolvedKey !== localKey) {
    const next: CloudSyncConfig = { syncKey: resolvedKey, autoSync: true, lastSyncedAt };
    saveCloudSyncConfig(next);
    return next;
  }
  if (resolvedKey.length >= 4 && !cookieKey) {
    writeSharedCookieKey(resolvedKey);
  }
  return { syncKey: resolvedKey, autoSync, lastSyncedAt };
}

export function saveCloudSyncConfig(cfg: CloudSyncConfig): void {
  try {
    localStorage.setItem(CLOUD_SYNC_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
  if (cfg.syncKey && cfg.syncKey.trim().length >= 4) {
    writeSharedCookieKey(cfg.syncKey);
  }
}

function isLocalDevHtmlResponse(res: Response, text: string): boolean {
  const ct = res.headers.get('content-type') || '';
  return ct.includes('text/html') || text.trimStart().startsWith('<');
}

export async function pushCloudBackup(
  syncKey: string,
): Promise<{ ok: boolean; updatedAt?: number; message: string; code?: string }> {
  const trimmed = syncKey.trim();
  if (trimmed.length < 4) {
    return { ok: false, message: '请先输入至少 4 位的专属同步口令', code: 'INVALID_KEY' };
  }
  try {
    const body = await exportBackupJson();
    const res = await fetch('/api/sync', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Sync-Key': trimmed,
      },
      body,
    });
    const text = await res.text();
    if (isLocalDevHtmlResponse(res, text)) {
      return {
        ok: false,
        code: 'LOCAL_DEV',
        message: '本地预览不支持云端接口，提交部署到 Cloudflare Workers 后即可同步',
      };
    }
    const parsed = JSON.parse(text) as { ok?: boolean; updatedAt?: number; error?: string; code?: string };
    if (!res.ok || !parsed.ok) {
      return {
        ok: false,
        code: parsed.code,
        message: parsed.error || `云端备份失败 (${res.status})`,
      };
    }
    const prev = loadCloudSyncConfig();
    saveCloudSyncConfig({
      ...prev,
      syncKey: trimmed,
      lastSyncedAt: parsed.updatedAt ?? Date.now(),
    });
    return { ok: true, updatedAt: parsed.updatedAt, message: '云端备份成功' };
  } catch {
    return { ok: false, message: '网络异常，云端备份暂未成功' };
  }
}

export async function pullCloudBackup(
  syncKey: string,
): Promise<{ ok: boolean; workouts?: number; weights?: number; message: string; code?: string }> {
  const trimmed = syncKey.trim();
  if (trimmed.length < 4) {
    return { ok: false, message: '请先输入至少 4 位的专属同步口令', code: 'INVALID_KEY' };
  }
  try {
    const res = await fetch('/api/sync', {
      method: 'GET',
      headers: {
        'X-Sync-Key': trimmed,
      },
    });
    const text = await res.text();
    if (isLocalDevHtmlResponse(res, text)) {
      return {
        ok: false,
        code: 'LOCAL_DEV',
        message: '本地预览不支持云端接口，提交部署到 Cloudflare Workers 后即可使用',
      };
    }
    if (!res.ok) {
      try {
        const err = JSON.parse(text) as { error?: string; code?: string };
        return { ok: false, code: err.code, message: err.error || `恢复失败 (${res.status})` };
      } catch {
        return { ok: false, message: `恢复失败 (${res.status})` };
      }
    }
    const stats = await importBackupJson(text);
    const prev = loadCloudSyncConfig();
    saveCloudSyncConfig({
      ...prev,
      syncKey: trimmed,
      lastSyncedAt: Date.now(),
    });
    return {
      ok: true,
      workouts: stats.workouts,
      weights: stats.weights,
      message: `已从云端恢复 ${stats.workouts} 条训练、${stats.weights} 条体重`,
    };
  } catch {
    return { ok: false, message: '网络异常，无法连接云端备份' };
  }
}

export function loadCachedDietData(): DietCloudPayload {
  try {
    const raw = localStorage.getItem(DIET_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DietCloudPayload>;
      if (parsed && typeof parsed.days === 'object' && parsed.days !== null) {
        return { days: parsed.days, updatedAt: parsed.updatedAt ?? 0 };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { days: {}, updatedAt: 0 };
}

export async function pullDietCloudData(
  syncKey: string,
): Promise<{ ok: boolean; data?: DietCloudPayload; message: string }> {
  const trimmed = syncKey.trim();
  if (trimmed.length < 4) {
    return { ok: false, message: '尚未配置同步口令' };
  }
  try {
    const res = await fetch('/api/diet', {
      method: 'GET',
      headers: { 'X-Sync-Key': trimmed },
    });
    const text = await res.text();
    if (isLocalDevHtmlResponse(res, text) || !res.ok) {
      return { ok: false, message: '暂未获取到云端饮食记录' };
    }
    const parsed = JSON.parse(text) as Partial<DietCloudPayload>;
    const payload: DietCloudPayload = {
      days: parsed && typeof parsed.days === 'object' && parsed.days !== null ? parsed.days : {},
      updatedAt: typeof parsed?.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
    try {
      localStorage.setItem(DIET_CACHE_KEY, JSON.stringify(payload));
    } catch {
      // ignore
    }
    return { ok: true, data: payload, message: '已同步轻食厨房饮食记录' };
  } catch {
    return { ok: false, message: '网络异常，饮食记录同步失败' };
  }
}
