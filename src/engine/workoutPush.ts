const PUSH_ENABLED_KEY = 'fitpulse_workout_webpush_enabled_v1';
const PUSH_DEVICE_ID_KEY = 'fitpulse_workout_webpush_device_id_v1';

export interface PushSupportInfo {
  supported: boolean;
  needsIosHomeScreen: boolean;
  permission: NotificationPermission | 'unsupported';
}

interface SerializedSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(PUSH_DEVICE_ID_KEY);
    if (existing && existing.length >= 8) return existing;
    const fresh =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `fp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(PUSH_DEVICE_ID_KEY, fresh);
    return fresh;
  } catch {
    return `fp_${Date.now().toString(36)}`;
  }
}

export function isWebPushEnabled(): boolean {
  try {
    return localStorage.getItem(PUSH_ENABLED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setWebPushEnabledFlag(enabled: boolean): void {
  try {
    localStorage.setItem(PUSH_ENABLED_KEY, String(enabled));
  } catch {
    // ignore storage errors
  }
}

export function getPushSupportInfo(): PushSupportInfo {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { supported: false, needsIosHomeScreen: false, permission: 'unsupported' };
  }
  const ua = navigator.userAgent || '';
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;

  const hasApi =
    'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  if (!hasApi) {
    return {
      supported: false,
      needsIosHomeScreen: isIos && !isStandalone,
      permission: 'unsupported',
    };
  }

  return {
    supported: true,
    needsIosHomeScreen: isIos && !isStandalone,
    permission: Notification.permission,
  };
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function serializeSubscription(sub: PushSubscription): SerializedSubscription | null {
  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return null;
  return {
    endpoint: json.endpoint,
    keys: {
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
    },
  };
}

async function getReadyRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 5000)),
    ]);
    return reg;
  } catch {
    return null;
  }
}

export async function enableWorkoutPush(): Promise<{ ok: boolean; error?: string }> {
  const info = getPushSupportInfo();
  if (!info.supported) {
    return {
      ok: false,
      error: info.needsIosHomeScreen
        ? '请先在 Safari 点底部分享 →「添加到主屏幕」，再从桌面图标打开即可开启'
        : '当前浏览器不支持系统推送通知',
    };
  }

  let perm = Notification.permission;
  if (perm === 'default') {
    perm = await Notification.requestPermission();
  }
  if (perm !== 'granted') {
    return { ok: false, error: '你未允许通知权限，请在系统设置中打开练记通知' };
  }

  const reg = await getReadyRegistration();
  if (!reg) {
    return { ok: false, error: '离线服务尚未就绪，请刷新页面后重试（本地开发模式需线上 HTTPS 生效）' };
  }

  const keyRes = await fetch('/api/push/vapid-key').catch(() => null);
  if (!keyRes || !keyRes.ok) {
    return { ok: false, error: '推送服务暂不可用（需部署在 Cloudflare 线上环境）' };
  }
  const keyData = (await keyRes.json().catch(() => null)) as { publicKey?: string } | null;
  if (!keyData?.publicKey) {
    return { ok: false, error: '未能获取推送公钥' };
  }

  try {
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
      });
    }
    const serialized = serializeSubscription(sub);
    if (!serialized) {
      return { ok: false, error: '订阅凭证不完整，请重试' };
    }
    setWebPushEnabledFlag(true);
    return { ok: true };
  } catch {
    return { ok: false, error: '订阅推送失败，请确认使用主屏幕 PWA 打开并允许通知' };
  }
}

export async function disableWorkoutPush(): Promise<void> {
  setWebPushEnabledFlag(false);
  void cancelRestPush();
}

async function getActiveSubscription(): Promise<SerializedSubscription | null> {
  if (!isWebPushEnabled()) return null;
  const reg = await getReadyRegistration();
  if (!reg) return null;
  const sub = await reg.pushManager.getSubscription().catch(() => null);
  if (!sub) return null;
  return serializeSubscription(sub);
}

export async function scheduleRestPush(params: {
  fireAtMs: number;
  title: string;
  body: string;
}): Promise<void> {
  const sub = await getActiveSubscription();
  if (!sub) return;
  try {
    await fetch('/api/push/schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        deviceId: getOrCreateDeviceId(),
        subscription: sub,
        fireAtMs: params.fireAtMs,
        title: params.title,
        body: params.body,
        tag: 'fitpulse-rest-timer',
      }),
    });
  } catch {
    // non-fatal when offline
  }
}

export async function cancelRestPush(): Promise<void> {
  try {
    await fetch('/api/push/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        deviceId: getOrCreateDeviceId(),
      }),
    });
  } catch {
    // ignore
  }
}

export async function sendTestWorkoutPush(): Promise<{ ok: boolean; error?: string }> {
  const sub = await getActiveSubscription();
  if (!sub) {
    return { ok: false, error: '请先开启「后台系统推送」' };
  }
  try {
    const res = await fetch('/api/push/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: sub }),
    });
    if (!res.ok) {
      return { ok: false, error: `发送失败 (${res.status})，请重试` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: '网络请求失败，请检查网络连接' };
  }
}
