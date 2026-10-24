import { isTuziRequestRecoveryBaseUrl } from './provider-routing/tuzi-api-endpoints';
import { publisherAwareFetch } from './publisher-transport';

export interface ImageLookupRoute { baseUrl: string; apiKey: string }

/** Query metadata only. Never download an image or submit a generation here. */
export async function lookupOriginalImage(route: ImageLookupRoute, requestId: string, upstreamId?: string): Promise<string[]> {
  if (!requestId || !isTuziRequestRecoveryBaseUrl(route.baseUrl)) throw new Error('原渠道不支持找回图片');
  const base = route.baseUrl.replace(/\/+$/, '').replace(/\/v1$/, '');
  const resultUrl = new URL(`${base}/v1/images/generations/result`);
  resultUrl.searchParams.set('request_id', requestId);
  const logUrl = new URL('/log/get-request', route.baseUrl);
  logUrl.searchParams.set('id', upstreamId || requestId);
  for (const url of [resultUrl, logUrl]) {
    const response = await publisherAwareFetch(route.apiKey, url.href, {
      method: 'GET', headers: { Authorization: `Bearer ${route.apiKey}` },
      signal: AbortSignal.timeout(20_000), redirect: 'error',
    });
    if (response.status === 404) continue;
    if (!response.ok) throw new Error(`找回查询失败（${response.status}），请检查原渠道和 Key`);
    const payload = await response.json();
    for (const id of [payload.request_id, payload.requestId]) {
      if (id && id !== requestId && id !== upstreamId) throw new Error('查询结果与原任务不匹配');
    }
    if (payload.status === 'failed') throw new Error('供应商确认原任务失败，暂无可找回的图片');
    if (payload.status === 'processing_or_not_found') continue;
    if (payload.status !== 'succeeded' || !Array.isArray(payload.data)) throw new Error('查询结果格式不支持，未重新生成');
    const urls: string[] = payload.data.flatMap((item: { url?: unknown }) => {
      if (typeof item?.url !== 'string') return [];
      try {
        const parsed = new URL(item.url);
        return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? [parsed.href] : [];
      } catch { return []; }
    });
    if (urls.length) return [...new Set(urls)];
    throw new Error('供应商未返回可直连的图片链接，未通过服务器转发图片');
  }
  return [];
}
