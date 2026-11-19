import { beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { queryWorkflowImageResult } from '../src/services/api/image-recovery';

vi.mock('axios', () => ({ default: { get: vi.fn() } }));
beforeEach(() => vi.clearAllMocks());

describe('workflow image recovery uses the OpenFox direct query contract', () => {
    it('queries OpenFox directly with request id and bearer credential', async () => {
        vi.mocked(axios.get).mockResolvedValueOnce({ data: { status: 'succeeded', data: [{ url: 'https://example.test/result.png' }] } });
        expect(await queryWorkflowImageResult('https://api.openfox.vip/v1', 'fictional-key', 'attempt')).toMatchObject({ status: 'succeeded' });
        expect(axios.get).toHaveBeenCalledWith('https://api.openfox.vip/v1/images/generations/result', expect.objectContaining({ params: { request_id: 'attempt' }, headers: { Authorization: 'Bearer fictional-key' } }));
    });
    it.each([401, 403, 400])('preserves HTTP %s query errors without retrying another node', async status => {
        const error = Object.assign(new Error('denied'), { response: { status } });
        vi.mocked(axios.get).mockRejectedValueOnce(error);
        await expect(queryWorkflowImageResult('https://api.openfox.vip/v1', 'fictional-key', 'attempt')).rejects.toBe(error);
        expect(axios.get).toHaveBeenCalledTimes(1);
    });
    it.each(['processing_or_not_found', 'failed'])('returns a valid %s response', async status => {
        vi.mocked(axios.get).mockResolvedValueOnce({ data: { status } });
        expect(await queryWorkflowImageResult('https://api.openfox.vip/v1', 'fictional-key', 'attempt')).toEqual({ status });
        expect(axios.get).toHaveBeenCalledTimes(1);
    });
    it('rejects non-OpenFox URLs before making a request', async () => {
        await expect(queryWorkflowImageResult('https://untrusted.example/v1', 'fictional-key', 'attempt')).rejects.toThrow('当前渠道不支持');
        expect(axios.get).not.toHaveBeenCalled();
    });
});
