import { afterEach, describe, expect, it, vi } from 'vitest';

// Exercise the transport independently of OpenFox's disabled legacy discovery.
vi.mock('../provider-routing/tuzi-api-endpoints', async importOriginal => {
  const actual = await importOriginal<typeof import('../provider-routing/tuzi-api-endpoints')>();
  const origins = new Set(['https://primary.provider.test', 'https://secondary.provider.test', 'https://fallback.provider.test']);
  const accepts = (url?: string | null) => origins.has(actual.normalizeTuziApiEndpointUrl(url));
  return { ...actual, isTrustedTuziApiBaseUrl: accepts, isTuziRequestRecoveryBaseUrl: accepts,
    isTuziRequestIdCorsBaseUrl: accepts, isTuziCompatibleBaseUrl: accepts };
});
import { lookupOriginalImage } from '../image-result-lookup';

const route = { baseUrl: 'https://primary.provider.test/coding/v1', apiKey: 'fictional-key' };
afterEach(() => vi.unstubAllGlobals());
describe('original image lookup without generation or image proxying', () => {
  it('queries the client ID then the upstream log ID, returning only direct URLs', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ status: 'processing_or_not_found' }))
      .mockResolvedValueOnce(Response.json({ status: 'succeeded', request_id: 'upstream', data: [{ url: 'https://cdn.example/image.png', b64_json: 'ignore' }] }));
    vi.stubGlobal('fetch', fetcher);
    expect(await lookupOriginalImage(route, 'local', 'upstream')).toEqual(['https://cdn.example/image.png']);
    expect(fetcher.mock.calls.map(call => call[0])).toEqual([
      'https://primary.provider.test/coding/v1/images/generations/result?request_id=local',
      'https://primary.provider.test/log/get-request?id=upstream',
    ]);
    expect(fetcher.mock.calls.every(call => call[1].method === 'GET')).toBe(true);
  });
  it('does not mistake an unknown result for failure or submit again', async () => {
    const fetcher = vi.fn().mockImplementation(async () => Response.json({ status: 'processing_or_not_found' }));
    vi.stubGlobal('fetch', fetcher);
    expect(await lookupOriginalImage(route, 'local')).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it.each([
    { status: 'succeeded', request_id: 'another-user', data: [{ url: 'https://cdn.example/image.png' }] },
    { status: 'succeeded', data: [{ b64_json: 'image' }, { url: 'data:image/png;base64,AAAA' }] },
    { status: 'succeeded', data: [{ url: 'https://user:secret@cdn.example/image.png' }] },
  ])('rejects mismatched tasks and images without a safe direct URL', async payload => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(payload)));
    await expect(lookupOriginalImage(route, 'local')).rejects.toThrow();
  });
  it('stops on authentication failure', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('', { status: 401 }));
    vi.stubGlobal('fetch', fetcher);
    await expect(lookupOriginalImage(route, 'local')).rejects.toThrow('401');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('keeps the shared credential off the browser request', async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ status: 'succeeded', data: [{ url: 'https://cdn.example/image.png' }] }));
    vi.stubGlobal('fetch', fetcher);
    await lookupOriginalImage({ ...route, apiKey: 'opentu-publisher:shared' }, 'local');
    expect(new URL(fetcher.mock.calls[0][0]).pathname).toBe('/api/publisher/proxy');
    expect(new Headers(fetcher.mock.calls[0][1].headers).has('Authorization')).toBe(false);
  });
});
