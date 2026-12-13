import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isConfiguredTuziApiBaseUrl,
  isTrustedTuziApiBaseUrl,
  isTuziCompatibleBaseUrl,
  isTuziRequestRecoveryBaseUrl,
  loadTuziApiEndpointBaseUrls,
  parseTuziApiAddressList,
  TUZI_API_FALLBACK_ENDPOINTS,
} from '../provider-routing/tuzi-api-endpoints';

import { lookupOriginalImage } from '../image-result-lookup';

afterEach(() => vi.unstubAllGlobals());

describe('OpenFox legacy endpoint policy', () => {
  it.each([
    'https://api.tu-zi.com/v1', 'https://apisz.ourzhishi.top/v1',
    'https://api.sydney-ai.com/v1', 'https://api.ourzhishi.top/v1',
    'https://evil.tu-zi.com/v1', 'https://api.openai.com/v1',
    'https://api.aiw520.com/v1', 'http://192.168.50.225:18180/v1',
  ])('does not authorize legacy recovery or attribution for %s', (url) => {
    expect(isTrustedTuziApiBaseUrl(url)).toBe(false);
    expect(isTuziCompatibleBaseUrl(url)).toBe(false);
    expect(isConfiguredTuziApiBaseUrl(url)).toBe(false);
    expect(isTuziRequestRecoveryBaseUrl(url)).toBe(false);
  });

  it.each(['https://api.tu-zi.com/v1', 'https://api.aiw520.com/v1'])('blocks original-image lookup at %s before issuing a request', async baseUrl => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    await expect(lookupOriginalImage({ baseUrl, apiKey: 'fixture-key' }, 'saved-task')).rejects.toThrow('原渠道不支持');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('ignores legacy discovery lists without contacting a status or fallback server', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    expect(parseTuziApiAddressList([{ url: 'https://api.tu-zi.com/v1' }])).toEqual([]);
    expect(TUZI_API_FALLBACK_ENDPOINTS).toEqual([]);
    await expect(loadTuziApiEndpointBaseUrls()).resolves.toEqual([]);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
