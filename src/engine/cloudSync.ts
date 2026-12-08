import { exportBackupJson, importBackupJson } from '../db/database';

export interface CloudSyncConfig {
  syncKey: string;
  autoSync: boolean;
  lastSyncedAt?: number;
}

const CLOUD_SYNC_CONFIG_KEY = 'fitpulse_cloud_sync_v1';

export function loadCloudSyncConfig(): CloudSyncConfig {
  try {
    const raw = localStorage.getItem(CLOUD_SYNC_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CloudSyncConfig>;
      return {
        syncKey: typeof parsed.syncKey === 'string' ? parsed.syncKey : '',
        autoSync: Boolean(parsed.autoSync),
        lastSyncedAt: typeof parsed.lastSyncedAt === 'number' ? parsed.lastSyncedAt : undefined,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { syncKey: '', autoSync: false };
}

export function saveCloudSyncConfig(cfg: CloudSyncConfig): void {
  try {
    localStorage.setItem(CLOUD_SYNC_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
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
