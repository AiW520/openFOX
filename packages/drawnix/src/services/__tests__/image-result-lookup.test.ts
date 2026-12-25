import { afterEach, describe, expect, it, vi } from 'vitest';
import { createImageRecovery, lookupOriginalImage } from '../image-result-lookup';

const route = { baseUrl: 'https://api.aiw520.com/coding/v1', apiKey: 'fictional-key' };
afterEach(() => vi.unstubAllGlobals());
describe('original image lookup without generation or image proxying', () => {
  it('shares each GET across four downloads, including late callers and alias fallback', async () => {
    const data = [0, 1, 2, 3].map(i => ({ url: `https://cdn.example/${i}.png` }));
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(Response.json({ status: 'succeeded', data }));
    vi.stubGlobal('fetch', fetcher);
    const recover = createImageRecovery(route, 'local', 4, 'upstream');
    await Promise.all(data.map((_, index) => expect(recover(1, index)).resolves.toBeUndefined()));
    for (const index of [2, 1, 0, 3]) await expect(recover(2, index)).rejects.toThrow('offline');
    expect(await Promise.all(data.map((_, index) => recover(3, index)))).toEqual(data.map(item => item.url));
    expect(fetcher.mock.calls.map(([url]) => new URL(url).searchParams.get('request_id'))).toEqual(['local', 'upstream', 'upstream']);
    expect(fetcher.mock.calls.every(([, init]) => init.method === 'GET')).toBe(true);
  });

  it('does not shift slots or repeat the first image when the result is incomplete', async () => {
    const fetcher = vi.fn().mockImplementation(async () => Response.json({ status: 'succeeded', data: [{ url: 'https://cdn.example/a.png' }] }));
    vi.stubGlobal('fetch', fetcher);
    const recover = createImageRecovery(route, 'local', 4);
    expect(await recover(1, 3)).toBeUndefined();
    expect(await recover(1, 0)).toBeUndefined();
    expect(await createImageRecovery(route, 'other', 1)(1)).toBe('https://cdn.example/a.png');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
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
