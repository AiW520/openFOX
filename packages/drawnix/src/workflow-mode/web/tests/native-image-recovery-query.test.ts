import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { queryWorkflowImageResult } from '../src/services/api/image-recovery';

const fetcher = vi.fn();
beforeEach(() => { vi.stubGlobal('fetch', fetcher.mockReset()); });
afterEach(() => vi.unstubAllGlobals());

describe('workflow image recovery uses the OpenFox direct query contract', () => {
    it('queries OpenFox directly with request id and bearer credential', async () => {
        fetcher.mockResolvedValueOnce(Response.json({ status: 'succeeded', data: [{ url: 'https://example.test/result.png' }] }));
        expect(await queryWorkflowImageResult('https://api.aiw520.com/v1', 'fictional-key', 'attempt')).toMatchObject({ status: 'succeeded' });
        expect(fetcher).toHaveBeenCalledWith('https://api.aiw520.com/v1/images/generations/result?request_id=attempt', expect.objectContaining({ method: 'GET', redirect: 'error', headers: { Authorization: 'Bearer fictional-key' } }));
    });
    it.each([401, 403, 400, 410, 429])('preserves HTTP %s query errors without retrying another node', async status => {
        fetcher.mockResolvedValueOnce(new Response(null, { status }));
        await expect(queryWorkflowImageResult('https://api.aiw520.com/v1', 'fictional-key', 'attempt')).rejects.toThrow(String(status));
        expect(fetcher).toHaveBeenCalledTimes(1);
    });
    it.each(['processing_or_not_found', 'failed'])('returns a valid %s response', async status => {
        fetcher.mockResolvedValueOnce(Response.json({ status }));
        expect(await queryWorkflowImageResult('https://api.aiw520.com/v1', 'fictional-key', 'attempt')).toMatchObject({ status, data: [] });
        expect(fetcher).toHaveBeenCalledTimes(1);
    });
    it('rejects non-OpenFox URLs before making a request', async () => {
        await expect(queryWorkflowImageResult('https://untrusted.example/v1', 'fictional-key', 'attempt')).rejects.toThrow('原 API 地址不支持');
        expect(fetcher).not.toHaveBeenCalled();
    });
});
