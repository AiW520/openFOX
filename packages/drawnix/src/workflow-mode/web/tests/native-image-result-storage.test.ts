import { afterEach, describe, expect, it, vi } from 'vitest';
import { restoreBatchImages, storeWorkflowImageResults } from '../src/lib/canvas/canvas-generation-helpers';
import { mergeWorkflowImageResults } from '../src/lib/canvas/workflow-recovery-target';
import { CanvasNodeType, type CanvasNodeData, type CanvasNodeImage } from '../src/types/canvas';
import { prepareCanvasTaskAttempts } from '../src/lib/canvas/canvas-task-attempts';
import { deleteStoredImages, uploadImage } from '../src/services/image-storage';

vi.mock('../src/services/image-storage', () => ({ uploadImage: vi.fn(), deleteStoredImages: vi.fn().mockResolvedValue(undefined) }));
afterEach(() => vi.resetAllMocks());

describe('workflow multi-image result storage', () => {
    it('publishes the first usable image immediately and keeps the selection and IDs as slower siblings arrive', async () => {
        let node: CanvasNodeData = { id: 'slot', type: CanvasNodeType.Image, title: '', position: { x: 0, y: 0 }, width: 10, height: 10 };
        const finish: Array<() => void> = [];
        vi.mocked(uploadImage).mockImplementation(url => new Promise(resolve => {
            finish[Number(url)] = () => resolve({ url: 'blob:' + url, storageKey: 'image:' + url, width: 10, height: 10, bytes: 1, mimeType: 'image/png' });
        }));
        const project = (images: CanvasNodeImage[]) => { node = mergeWorkflowImageResults(node, 'slot', images); };
        const pending = storeWorkflowImageResults(['0', '1', '2'], 'slot', { onProgress: project });
        finish[2]();
        await vi.waitFor(() => expect(node.metadata?.content).toBe('blob:2'));
        const first = node.metadata!.images!;
        expect(first.map(image => image.status)).toEqual(['loading', 'loading', 'success']);
        finish[1]();
        finish[0]();
        project(await pending);
        expect(node.metadata?.images?.map(image => image.id)).toEqual(first.map(image => image.id));
        expect(node.metadata?.images?.map(image => image.content)).toEqual(['blob:0', 'blob:1', 'blob:2']);
        expect(node.metadata).toMatchObject({ primaryImageId: first[2].id, status: 'success', content: 'blob:2' });
    });
    it('after refresh downloads only unfinished slots and retains original lookup indexes even after deletion', async () => {
        const pending = { id: 'third', batchOutput: { slotId: 'slot', index: 2, count: 3 }, status: 'loading' as const, content: '', naturalWidth: 0, naturalHeight: 0, bytes: 0, mimeType: '' };
        const chosen = { ...pending, id: 'second', status: 'success' as const, content: 'blob:1', batchOutput: { ...pending.batchOutput, index: 1 } };
        const source = { id: 'node', type: CanvasNodeType.Image, title: '', position: { x: 0, y: 0 }, width: 10, height: 10, metadata: { images: [chosen, pending], primaryImageId: 'second' } };
        const recoverImageUrl = vi.fn(async () => 'url-2');
        vi.mocked(uploadImage).mockResolvedValue({ url: 'blob:2', width: 1, height: 1, bytes: 1, mimeType: 'image/png' });
        const images = await storeWorkflowImageResults(['0', '1', '2'], 'slot', { resume: [pending], recoverImageUrl });
        expect(vi.mocked(uploadImage).mock.calls.map(([url]) => url)).toEqual(['2']);
        await vi.mocked(uploadImage).mock.calls[0][1]!.recoverImageUrl!(1);
        expect(recoverImageUrl).toHaveBeenCalledWith(1, 2);
        const restored = mergeWorkflowImageResults(source, 'slot', images);
        expect(restored.metadata?.images?.map(image => image.id)).toEqual(['second', 'third']);
        expect(restored.metadata).toMatchObject({ status: 'success', content: 'blob:1' });
    });
    it('cleans up only late images on stop, leaving a visible result usable', async () => {
        const controller = new AbortController();
        const good = { url: 'blob:one', storageKey: 'image:one', width: 10, height: 10, bytes: 1, mimeType: 'image/png' };
        vi.mocked(uploadImage).mockResolvedValueOnce(good).mockResolvedValueOnce({ ...good, storageKey: 'image:late' });
        await expect(storeWorkflowImageResults(['first', 'late'], 'slot', {
            signal: controller.signal, onProgress: () => controller.abort(),
        })).rejects.toMatchObject({ name: 'AbortError' });
        expect(deleteStoredImages).toHaveBeenCalledWith(['image:late']);
    });
    it('preserves provider ordering and the original slot when downloads finish out of order', async () => {
        const urls = Array.from({ length: 4 }, (_, i) => `https://example.test/${i}.png`);
        const finish: Array<() => void> = [];
        vi.mocked(uploadImage).mockImplementation(url => new Promise(resolve => {
            const index = urls.indexOf(String(url));
            finish[index] = () => resolve({ url: `blob:${index}`, storageKey: `image:${index}`, width: 1200, height: 800, bytes: 10 + index, mimeType: 'image/png' });
        }));
        const pending = storeWorkflowImageResults(urls, 'original-slot');
        expect(vi.mocked(uploadImage).mock.calls.every(([, options]) => options?.direct === true)).toBe(true);
        for (const index of [3, 1, 2, 0]) finish[index]();
        const images = await pending;
        expect(images).toHaveLength(4);
        expect(images[0].id).toBe('original-slot');
        expect(new Set(images.map(image => image.id)).size).toBe(4);
        expect(images.map(image => image.storageKey)).toEqual(['image:0', 'image:1', 'image:2', 'image:3']);
        expect(images.every(image => image.status === 'success' && image.naturalWidth === 1200 && image.naturalHeight === 800)).toBe(true);
    });

    it('passes the original task ID and each output index into image recovery', async () => {
        const recoverImageUrl = vi.fn(async () => 'https://oss.example/recovered.png');
        vi.mocked(uploadImage).mockResolvedValue({ url: 'blob:recovered', width: 1, height: 1, bytes: 1, mimeType: 'image/png' });

        await storeWorkflowImageResults(['https://cdn.example/one.png', 'https://cdn.example/two.png'], 'task-request-id', { recoverImageUrl });

        expect(vi.mocked(uploadImage).mock.calls[0][1]?.recoverImageUrl).toBeDefined();
        await vi.mocked(uploadImage).mock.calls[0][1]!.recoverImageUrl!(1);
        await vi.mocked(uploadImage).mock.calls[1][1]!.recoverImageUrl!(2);
        expect(recoverImageUrl.mock.calls).toEqual([[1, 0], [2, 1]]);
    });

    it('keeps the second image when the first fails and fills only the missing slot on manual recovery', async () => {
        const source = { id: 'slot', type: CanvasNodeType.Image, title: '', position: { x: 0, y: 0 }, width: 10, height: 10 };
        const good = { url: 'blob:1', storageKey: 'image:1', width: 10, height: 10, bytes: 1, mimeType: 'image/png' };
        vi.mocked(uploadImage).mockRejectedValueOnce(new Error('download failed')).mockResolvedValueOnce(good);
        const images = await storeWorkflowImageResults(['bad', 'good'], 'slot');
        const partial = mergeWorkflowImageResults(source, 'slot', images);
        expect(partial.metadata).toMatchObject({ status: 'error', content: 'blob:1', primaryImageId: images[1].id, count: 2 });
        expect(images[0]).toMatchObject({ id: 'slot', status: 'error', batchOutput: { index: 0, count: 2 } });
        expect(deleteStoredImages).not.toHaveBeenCalled();
        await expect(restoreBatchImages(['ambiguous'], [images[0]], () => true)).rejects.toThrow('数量');
        vi.mocked(uploadImage).mockResolvedValueOnce({ ...good, url: 'blob:0', storageKey: 'image:0' });
        const recovered = await restoreBatchImages(['fresh', 'unchanged'], [images[0]], () => true);
        expect(vi.mocked(uploadImage).mock.calls.map(([url]) => url)).toEqual(['bad', 'good', 'fresh']);
        const merged = mergeWorkflowImageResults(partial, 'slot', recovered);
        expect(merged.metadata).toMatchObject({ status: 'success', primaryImageId: images[1].id, count: 2 });
        expect(merged.metadata?.images?.map(i => i.storageKey)).toEqual(['image:0', 'image:1']);
    });
    it('keeps exhausted slots available for manual recovery without changing the selected image', async () => {
        const source = { id: 'slot', type: CanvasNodeType.Image, title: '', position: { x: 0, y: 0 }, width: 10, height: 10 };
        vi.mocked(uploadImage).mockRejectedValue(new Error('download failed'));
        const slots = await storeWorkflowImageResults(['a', 'b'], 'slot', { recoverImageUrl: vi.fn() });
        const failed = mergeWorkflowImageResults(source, 'slot', slots);
        expect(failed.metadata).toMatchObject({ count: 2, status: 'error' });
        expect(slots.map(image => image.status)).toEqual(['error', 'error']);
        vi.mocked(uploadImage).mockResolvedValueOnce({ url: 'blob:0', width: 10, height: 10, bytes: 1, mimeType: 'image/png' });
        const one = await restoreBatchImages(['fresh', 'missing'], slots, () => true);
        const partial = mergeWorkflowImageResults(failed, 'slot', one);
        expect(partial.metadata).toMatchObject({ count: 2, primaryImageId: 'slot', status: 'error', content: 'blob:0' });
        const last = { ...slots[1], status: 'success' as const, content: 'blob:1' };
        const complete = mergeWorkflowImageResults(partial, 'slot', [last]);
        expect(complete.metadata).toMatchObject({ count: 2, primaryImageId: 'slot', status: 'success', content: 'blob:0' });
        await prepareCanvasTaskAttempts(complete, ['slot'], 'owner', 'image', async next => {
            expect(next.metadata?.images?.every(image => !image.batchOutput)).toBe(true);
        });
    });
    it('rejects a completely failed batch without an OpenFox recovery route', async () => {
        vi.mocked(uploadImage).mockRejectedValue(new Error('download failed'));
        await expect(storeWorkflowImageResults(['a', 'b'], 'slot')).rejects.toThrow('download failed');
    });
    it('removes newly stored images when the target was deleted during download', async () => {
        vi.mocked(uploadImage).mockResolvedValue({ url: 'blob:new', storageKey: 'image:new', width: 1, height: 1, bytes: 1, mimeType: 'image/png' });
        await expect(storeWorkflowImageResults(['https://example.test/0.png'], 'slot', { isCurrent: () => false })).rejects.toMatchObject({ name: 'AbortError' });
        expect(deleteStoredImages).toHaveBeenCalledWith(['image:new']);
    });

    it('discards late downloads after cancellation and rejects empty results', async () => {
        const controller = new AbortController();
        vi.mocked(uploadImage).mockImplementation(async () => {
            controller.abort();
            return { url: 'blob:0', width: 1, height: 1, bytes: 1, mimeType: 'image/png' };
        });
        await expect(storeWorkflowImageResults(['https://example.test/0.png'], 'slot', { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
        await expect(storeWorkflowImageResults([], 'slot')).rejects.toThrow('未返回图片结果');
    });
});
