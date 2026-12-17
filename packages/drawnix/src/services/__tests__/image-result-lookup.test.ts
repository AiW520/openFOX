import { afterEach, describe, expect, it, vi } from 'vitest';
import { lookupOriginalImage } from '../image-result-lookup';

const route = { baseUrl: 'https://api.aiw520.com/coding/v1', apiKey: 'fictional-key' };
afterEach(() => vi.unstubAllGlobals());
describe('original image lookup without generation or image proxying', () => {
  it('queries the client ID then the upstream log ID, returning only direct URLs', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ status: 'processing_or_not_found' }))
      .mockResolvedValueOnce(Response.json({ status: 'succeeded', request_id: 'upstream', data: [{ url: 'https://cdn.example/image.png', b64_json: 'ignore' }] }));
    vi.stubGlobal('fetch', fetcher);
    expect(await lookupOriginalImage(route, 'local', 'upstream')).toEqual(['https://cdn.example/image.png']);
    expect(fetcher.mock.calls.map(call => call[0])).toEqual([
      'https://api.aiw520.com/coding/v1/images/generations/result?request_id=local',
      'https://api.aiw520.com/coding/v1/images/generations/result?request_id=upstream',
    ]);
    expect(fetcher.mock.calls.every(call => call[1].method === 'GET')).toBe(true);
  });
  it('does not mistake an unknown result for failure or submit again', async () => {
    const fetcher = vi.fn().mockImplementation(async () => Response.json({ status: 'processing_or_not_found' }));
    vi.stubGlobal('fetch', fetcher);
    expect(await lookupOriginalImage(route, 'local')).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('accepts the server request ID returned for a client task ID lookup', async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({
      status: 'succeeded', request_id: 'server-generated-id',
      data: [{ url: 'https://cdn.example/image.png' }],
    }));
    vi.stubGlobal('fetch', fetcher);
    expect(await lookupOriginalImage(route, 'client-task-id')).toEqual([
      'https://cdn.example/image.png',
    ]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]?.[0]).toBe(
      'https://api.aiw520.com/coding/v1/images/generations/result?request_id=client-task-id'
    );
  });

  it.each([
    { status: 'succeeded', data: [{ b64_json: 'image' }, { url: 'data:image/png;base64,AAAA' }] },
    { status: 'succeeded', data: [{ url: 'https://user:secret@cdn.example/image.png' }] },
  ])('rejects successful results without a safe direct URL', async payload => {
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
