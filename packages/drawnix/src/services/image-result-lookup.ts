import { isOpenFoxImageApiBaseUrl, joinProviderUrl } from '../utils/provider-base-url';
import { publisherAwareFetch } from './publisher-transport';

export interface ImageLookupRoute { baseUrl: string; apiKey: string }

export class ImageLookupStopped extends Error {}
export class ImageGenerationFailed extends ImageLookupStopped {}

// One instance per download batch. Late and sequential downloads reuse the
// same round, including rejected requests, without sharing across accounts.
export function createImageRecovery(route: ImageLookupRoute, requestId: string, count: number, upstreamId?: string) {
  const rounds = new Map<number, Promise<string[]>>();
  let id = requestId;
  return async (attempt: number, index = 0) => {
    let round = rounds.get(attempt);
    if (!round) {
      round = lookupOriginalImage(route, id).then(urls => {
        if (!urls.length && upstreamId) id = upstreamId;
        return urls;
      });
      rounds.set(attempt, round);
    }
    const urls = await round;
    // The API can omit expired items. A shorter list has no stable slot IDs.
    return urls.length === count ? urls[index] : undefined;
  };
}

/** Query the configured OpenFox API result endpoint without resubmitting generation. */
export async function lookupOriginalImage(route: ImageLookupRoute, requestId: string, upstreamId?: string): Promise<string[]> {
  if (!requestId || !isOpenFoxImageApiBaseUrl(route.baseUrl)) throw new Error('原 API 地址不支持按请求 ID 找回图片');
  const endpoint = joinProviderUrl(route.baseUrl, '/v1/images/generations/result');
  const ids = [...new Set([requestId, upstreamId].filter((id): id is string => Boolean(id?.trim())))];
  for (const id of ids) {
    const url = new URL(endpoint);
    url.searchParams.set('request_id', id);
    const response = await publisherAwareFetch(route.apiKey, url.href, {
      method: 'GET', headers: { Authorization: `Bearer ${route.apiKey}` },
      signal: AbortSignal.timeout(20_000), redirect: 'error',
    });
    if (response.status === 404) continue;
    if (response.status === 429) throw new ImageLookupStopped('找回查询过于频繁（429），请稍后手动找回');
    if (response.status === 410) throw new ImageLookupStopped('原图已过期（410）');
    if ([400, 401, 403].includes(response.status)) throw new ImageLookupStopped(`找回查询失败（${response.status}），请检查原渠道和 Key`);
    if (!response.ok) throw new Error(`找回查询失败（${response.status}），请稍后重试`);
    const payload = await response.json();
    // OpenFox resolves the client X-Request-Id alias under the authenticated
    // token, then returns its own server-generated request_id.
    if (payload.status === 'failed') throw new ImageGenerationFailed('供应商确认原任务失败，暂无可找回的图片');
    if (['processing', 'processing_or_not_found', 'unknown', 'unavailable'].includes(payload.status)) continue;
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
