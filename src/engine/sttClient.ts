import type { SttConfig } from '../db/types';

function pickAudioFilename(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('mp4') || lower.includes('m4a') || lower.includes('aac')) return 'recording.m4a';
  if (lower.includes('webm')) return 'recording.webm';
  if (lower.includes('ogg')) return 'recording.ogg';
  return 'recording.wav';
}

export async function transcribeAudioBlob(blob: Blob, config: SttConfig): Promise<string> {
  const baseUrl = config.baseUrl.replace(/\/+$/, '');
  const formData = new FormData();
  formData.append('file', blob, pickAudioFilename(blob.type));
  formData.append('model', config.model.trim() || 'FunAudioLLM/SenseVoiceSmall');
  formData.append('language', 'zh');

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey.trim()}`,
      },
      body: formData,
    });
  } catch {
    throw new Error('网络请求失败，请检查语音接口地址或网络连接');
  }

  if (res.status === 401 || res.status === 403) {
    throw new Error('语音转文字 API Key 无效或无权限，请在「我的 → 语音转文字」检查');
  }
  if (!res.ok) {
    throw new Error(`语音转文字失败 (${res.status})`);
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const data = (await res.json()) as { text?: string };
    return (data.text ?? '').trim();
  }
  return (await res.text()).trim();
}
