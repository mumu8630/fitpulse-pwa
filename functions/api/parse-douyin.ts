// Cloudflare Pages Function: GET /api/parse-douyin?url=...
// Fetches public page title/description from a Douyin share link.
// If Douyin serves a verification/login gate, returns ok: false so the user can paste text directly.

interface Env {}

const ALLOWED_HOSTS = ['douyin.com', 'www.douyin.com', 'v.douyin.com', 'iesdouyin.com', 'www.iesdouyin.com'];

function extractMeta(html: string, name: string): string {
  const re1 = new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]+content=["']([^"']+)["']`, 'i');
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${name}["']`, 'i');
  return (html.match(re1)?.[1] ?? html.match(re2)?.[1] ?? '').trim();
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export const onRequestGet = async (context: { request: Request; env: Env }): Promise<Response> => {
  const reqUrl = new URL(context.request.url);
  const rawUrl = (reqUrl.searchParams.get('url') || '').trim();

  const matchUrl = rawUrl.match(/https?:\/\/[^\s]+/i)?.[0] ?? rawUrl;
  let target: URL;
  try {
    target = new URL(matchUrl);
  } catch {
    return Response.json({ ok: false, error: '请输入有效的抖音分享链接' }, { status: 400 });
  }

  if (!ALLOWED_HOSTS.some((h) => target.hostname === h || target.hostname.endsWith(`.${h}`))) {
    return Response.json({ ok: false, error: '仅支持 douyin.com / v.douyin.com 链接' }, { status: 400 });
  }

  try {
    const res = await fetch(target.toString(), {
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'zh-CN,zh;q=0.9',
      },
    });

    const html = await res.text();
    if (/验证码|安全验证|滑块|captcha|waf/i.test(html.slice(0, 4000)) && !html.includes('og:description')) {
      return Response.json({
        ok: false,
        error: '抖音链接触发了安全验证，请直接复制视频文案或评论区动作列表粘贴到下方解析',
      });
    }

    const title = decodeHtmlEntities(html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] ?? '').trim();
    const desc = decodeHtmlEntities(
      extractMeta(html, 'description') || extractMeta(html, 'og:description') || extractMeta(html, 'og:title'),
    );

    const combined = [desc, title && title !== '抖音' ? title : ''].filter(Boolean).join('\n').trim();
    if (!combined || combined.length < 4 || /^抖音/.test(combined)) {
      return Response.json({
        ok: false,
        error: '未能从链接公开页提取到动作文案（纯视频内容），请把视频文案或动作清单粘贴到下方一键解析',
      });
    }

    return Response.json({ ok: true, text: combined });
  } catch {
    return Response.json({
      ok: false,
      error: '读取抖音链接失败，请直接复制视频文案粘贴到下方解析',
    });
  }
};
