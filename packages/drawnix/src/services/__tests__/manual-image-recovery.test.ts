import { beforeEach, describe, expect, it, vi } from 'vitest';
import { recoverOriginalImage } from '../manual-image-recovery';
const state = vi.hoisted(() => ({ scope: 'owner', read: vi.fn(), write: vi.fn(), lookup: vi.fn(), cache: vi.fn(), sync: vi.fn() }));
vi.mock('../media-executor/task-storage-writer', () => ({ taskStorageWriter: { getTask: state.read, completeRecoveredImage: state.write } }));
vi.mock('../image-result-lookup', async importOriginal => ({
  ...await importOriginal<typeof import('../image-result-lookup')>(),
  lookupOriginalImage: state.lookup,
}));
vi.mock('../media-executor/fallback-utils', () => ({ cacheRemoteUrls: state.cache }));
vi.mock('../provider-routing', () => ({ resolveInvocationPlanFromRoute: vi.fn() }));
vi.mock('../task-invocation-route', () => ({ resolveTaskInvocationRouteModel: vi.fn(), assertTaskInvocationRouteAvailable: vi.fn() }));
vi.mock('../task-queue-service', () => ({ taskQueueService: { syncTaskFromStorage: state.sync } }));
vi.mock('../../workflow-mode/web/src/services/document-batch-scope', () => ({ getDocumentBatchScope: () => state.scope }));
const route = { baseUrl: 'https://api.aiw520.com/v1', apiKey: 'fictional' };
beforeEach(() => {
  state.scope = 'owner';
  state.read.mockReset().mockResolvedValue({ id: 'task', type: 'image', status: 'failed', params: { submissionRequestId: 'original' } });
  state.write.mockReset().mockResolvedValue(true);
  state.lookup.mockReset(); state.sync.mockReset();
  state.cache.mockReset().mockImplementation(async (urls: string[]) => urls);
});
describe('manual original image recovery lifecycle', () => {
  it('leaves downloading and merging partial workflow results to the original canvas slots', async () => {
    const urls = ['https://cdn.example/first.png', 'https://cdn.example/second.png'];
    state.lookup.mockResolvedValue(urls);
    const resolve = vi.fn().mockResolvedValue(route);
    expect(await recoverOriginalImage('task', resolve, true)).toEqual(urls);
    expect(resolve).toHaveBeenCalledTimes(2);
    expect(state.cache).not.toHaveBeenCalled();
    expect(state.write).not.toHaveBeenCalled();
  });
  it('coalesces repeated clicks and writes the original task once', async () => {
    let release!: (urls: string[]) => void;
    state.lookup.mockImplementation(() => new Promise(resolve => { release = resolve; }));
    const first = recoverOriginalImage('task', async () => route);
    const second = recoverOriginalImage('task', async () => route);
    expect(second).toBe(first);
    await vi.waitFor(() => expect(state.lookup).toHaveBeenCalledTimes(1));
    release(['https://cdn.example/original.png']);
    expect(await first).toEqual(['https://cdn.example/original.png']);
    expect(state.write).toHaveBeenCalledTimes(1);
  });
  it('does not write when account or channel changes during the query', async () => {
    state.lookup.mockImplementation(async () => { state.scope = 'other'; return ['https://cdn.example/image.png']; });
    await expect(recoverOriginalImage('task', async () => route)).rejects.toThrow('账号');
    expect(state.write).not.toHaveBeenCalled();
    state.scope = 'owner';
    state.lookup.mockResolvedValue(['https://cdn.example/image.png']);
    const resolve = vi.fn().mockResolvedValueOnce(route).mockResolvedValueOnce({ ...route, apiKey: 'changed' });
    await expect(recoverOriginalImage('task', resolve)).rejects.toThrow('渠道');
    expect(state.write).not.toHaveBeenCalled();
  });
  it('leaves the original state intact when no image is found', async () => {
    state.lookup.mockResolvedValue([]);
    expect(await recoverOriginalImage('task', async () => route)).toEqual([]);
    expect(state.write).not.toHaveBeenCalled();
    expect(state.sync).not.toHaveBeenCalled();
  });
  it('stores recovered images locally before updating the original task', async () => {
    state.lookup.mockResolvedValue(['https://cdn.example/original.png']);
    state.cache.mockResolvedValue(['/__aitu_cache__/image/recovered.png']);

    expect(await recoverOriginalImage('task', async () => route)).toEqual([
      '/__aitu_cache__/image/recovered.png',
    ]);
    expect(state.cache).toHaveBeenCalledWith(
      ['https://cdn.example/original.png'],
      'task',
      'image',
      'png',
      expect.objectContaining({ forceRemoteCache: true, returnLocalCacheUrl: true })
    );
    expect(state.write).toHaveBeenCalledWith(
      expect.any(Object),
      ['/__aitu_cache__/image/recovered.png'],
      expect.any(Function)
    );
  });
});
