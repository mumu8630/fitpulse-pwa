import { describe, expect, it } from 'vitest';
import {
  base64UrlEncode,
  createVapidAuthHeader,
  encryptWebPushPayload,
  generateVapidKeys,
} from '../../../worker/webPush';

describe('worker/webPush RFC 8291 + RFC 8292', () => {
  it('generates VAPID keys, signs ES256 auth header, and encrypts aes128gcm payload', async () => {
    const vapid = await generateVapidKeys();
    expect(vapid.publicKey.length).toBeGreaterThan(80);
    expect(vapid.privateJwk.kty).toBe('EC');

    const header = await createVapidAuthHeader('https://web.push.apple.com/test-sub-123', vapid);
    expect(header.startsWith('vapid t=')).toBe(true);
    expect(header).toContain(`, k=${vapid.publicKey}`);
    const jwtPart = header.slice('vapid t='.length, header.indexOf(', k='));
    expect(jwtPart.split('.')).toHaveLength(3);

    // Create a mock client ECDH subscription
    const clientKeys = (await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits'],
    )) as CryptoKeyPair;
    const clientPub = new Uint8Array(await crypto.subtle.exportKey('raw', clientKeys.publicKey));
    const clientAuth = crypto.getRandomValues(new Uint8Array(16));

    const encrypted = await encryptWebPushPayload(
      {
        endpoint: 'https://web.push.apple.com/test-sub-123',
        keys: {
          p256dh: base64UrlEncode(clientPub),
          auth: base64UrlEncode(clientAuth),
        },
      },
      JSON.stringify({ title: '🔔 休息结束！', body: '下一组开始' }),
    );

    // Header: 16 (salt) + 4 (rs=4096) + 1 (idlen=65) + 65 (asPublic) = 86 bytes, plus ciphertext + 16-byte GCM tag
    expect(encrypted.byteLength).toBeGreaterThan(86 + 20);
    const view = new DataView(encrypted.buffer, encrypted.byteOffset, encrypted.byteLength);
    expect(view.getUint32(16, false)).toBe(4096);
    expect(encrypted[20]).toBe(65);
  });
});
