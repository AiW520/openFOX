import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchTuziModels, parseTuziModels, tuziPricingUrl } from '../src/services/tuzi-model-discovery';
import { OPENFOX_API_BASE_URL, createModelChannel, defaultConfig, guessCapability, normalizeChannelModels, resolveModelRequestConfig, selectableModelsByCapability } from '../src/stores/use-config-store';
import { sanitizeConfigForExport } from '../src/services/config-file';
import { pollVideoGenerationTask } from '../src/services/api/video';
import axios from 'axios';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });
const channel = () => createModelChannel({ id: 'tuzi', baseUrl: OPENFOX_API_BASE_URL, apiKey: 'test-b',
    models: [{ name: 'video-model', capability: 'video' }] });

describe('Tuzi explicit discovery', () => {
    it('classifies Nano Banana models as images without relying on provider tags', () => {
        for (const name of ['gemini-nano-banana-2.1', 'nano-banana-2', 'nano-banana-pro']) {
            expect(guessCapability(name)).toBe('image');
            expect(parseTuziModels({ success: true, data: [{ model_name: name, tags: ['文本'], hot_rank: 1 }] }, 'hot')[0].capability).toBe('image');
        }
        expect(guessCapability('gemini-3-pro-preview')).toBe('text');
    });
    it('repairs saved Nano Banana 2.1 text classification while preserving model settings', () => {
        const name = 'gemini-nano-banana-2.1';
        const models = normalizeChannelModels([{ name, capability: 'text', script: 'custom-script' }, { name, capability: 'image' }]);
        expect(models).toEqual([{ name, capability: 'image', script: 'custom-script' }]);
        const config = { ...defaultConfig, channels: [createModelChannel({ id: 'tuzi', models })] };
        expect(selectableModelsByCapability(config, 'image')).toEqual([`tuzi::${name}`]);
        expect(selectableModelsByCapability(config, 'text')).toEqual([]);
    });
    it('sorts valid ranks, caps hot at 200 and keeps all mode complete', () => {
        const data = Array.from({ length: 250 }, (_, i) => ({ model_name: `m${250-i}`, hot_rank: 250-i }));
        data.push({ model_name: 'unranked', hot_rank: 0 }, data[0]);
        const hot = parseTuziModels({ success: true, data }, 'hot');
        expect(hot).toHaveLength(200);
        expect(hot[0].name).toBe('m1');
        expect(hot[199].name).toBe('m200');
        expect(parseTuziModels({ success: true, data }, 'all')).toHaveLength(251);
    });
    it('rejects invalid, empty and over-budget lists and recognizes video tags', () => {
        for (const data of [null, [], Array(10001).fill({ model_name: 'a' })]) {
            expect(() => parseTuziModels({ success: true, data }, 'all')).toThrow();
        }
        expect(() => parseTuziModels({ success: true, data: [{ model_name: 'a' }] }, 'hot')).toThrow();
        expect(parseTuziModels({ success: true, data: [{ model_name: 'minimaxh3', tags: '视频' }] }, 'all')[0].capability).toBe('video');
    });
    it('fetches public data without credentials only when invoked', async () => {
        const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true, data: [{ model_name: 'a', hot_rank: 1 }] }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        vi.stubGlobal('fetch', fetcher);
        expect(fetcher).not.toHaveBeenCalled();
        await fetchTuziModels('hot');
        expect(fetcher).toHaveBeenCalledWith('/__opentu_tuzi_session__/api/pricing', expect.objectContaining({ credentials: 'omit', redirect: 'error' }));
        expect(fetcher.mock.calls[0][1].headers).toBeUndefined();
    });
    it('uses the same-origin proxy for local, LAN and hosted apps, and direct path on Tuzi', () => {
        for (const origin of ['http://localhost:7204', 'http://192.168.50.87:7204', 'https://opentu.ai']) {
            expect(tuziPricingUrl(origin)).toBe('/__opentu_tuzi_session__/api/pricing');
        }
        expect(tuziPricingUrl('https://api.tu-zi.com')).toBe('/api/pricing');
    });
    it('explains missing proxy SPA responses and malformed JSON', async () => {
        const fetcher = vi.fn()
            .mockResolvedValueOnce(new Response('<html>app</html>', { headers: { 'Content-Type': 'text/html' } }))
            .mockResolvedValueOnce(new Response('{', { headers: { 'Content-Type': 'application/json' } }));
        vi.stubGlobal('fetch', fetcher);
        await expect(fetchTuziModels('all')).rejects.toThrow('同源代理配置');
        await expect(fetchTuziModels('hot')).rejects.toThrow('不是有效 JSON');
    });
    it('explains network failures without exposing transport details', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
        await expect(fetchTuziModels('all')).rejects.toThrow('无法连接 OpenFox 榜单');
    });
    it('propagates HTTP failure and cancellation', async () => {
        const fetcher = vi.fn().mockResolvedValue(new Response('', { status: 503 }));
        vi.stubGlobal('fetch', fetcher);
        await expect(fetchTuziModels('all')).rejects.toThrow('HTTP 503');
        const controller = new AbortController(); controller.abort();
        await expect(fetchTuziModels('all', controller.signal)).rejects.toThrow();
        expect(fetcher).toHaveBeenCalledTimes(1);
    });
    it('aborts timed-out discovery', async () => {
        vi.useFakeTimers();
        vi.stubGlobal('fetch', vi.fn((_url, options) => new Promise((_resolve, reject) => {
            options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        })));
        const assertion = expect(fetchTuziModels('all')).rejects.toThrow('超时');
        await vi.advanceTimersByTimeAsync(20000);
        await assertion;
    });
    it('clears a foreign key when migrating to the OpenFox endpoint', () => {
        const migrated = createModelChannel({ ...channel(), baseUrl: 'https://wrong.example', apiKey: 'foreign-key' });
        expect(resolveModelRequestConfig({ ...defaultConfig, channels: [migrated] }, 'tuzi::video-model'))
            .toMatchObject({ baseUrl: OPENFOX_API_BASE_URL, apiKey: '', apiFormat: 'openai' });
    });
    it('redacts the channel key and the top-level key without mutating the config', () => {
        const config = { ...defaultConfig, apiKey: 'mirror-key', channels: [channel()] };
        const json = JSON.stringify(sanitizeConfigForExport(config));
        expect(json).not.toContain('mirror-key');
        expect(json).not.toContain('test-b');
        expect(config.channels[0].apiKey).toBe('test-b');
    });
    it.each(['deleted', 'a'])('stops legacy task polling before using a different account key (%s)', async credentialId => {
        const fetcher = vi.fn();
        vi.stubGlobal('fetch', fetcher);
        const get = vi.spyOn(axios, 'get');
        const saved = { id: 'task', provider: 'openai' as const, model: 'tuzi::video-model', tuziCredential: { channelId: 'tuzi', credentialId } };
        await expect(pollVideoGenerationTask({ ...defaultConfig, channels: [channel()] }, saved)).rejects.toThrow('原任务');
        expect(get).not.toHaveBeenCalled();
        expect(fetcher).not.toHaveBeenCalled();
    });
});
