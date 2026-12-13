import { afterEach, describe, expect, it, vi } from 'vitest';
afterEach(() => vi.restoreAllMocks());

describe('workflow persistence after runtime merge', () => {
    it.each(['indexeddb', 'localstorage'] as const)('round trips existing %s records without reconfiguring OpenTu storage', async (driver) => {
        vi.resetModules();
        const { default: localforage } = await import('localforage');
        const storageDriver = driver === 'localstorage' ? localforage.LOCALSTORAGE : localforage.INDEXEDDB;
        const createInstance = localforage.createInstance.bind(localforage);
        vi.spyOn(localforage, 'createInstance').mockImplementation(options => createInstance({ ...options, driver: storageDriver }));
        const { localForageStorage } = await import('../src/lib/localforage-storage');
        const originalName = localforage.config('name');
        const originalStore = localforage.config('storeName');
        const legacy = localforage.createInstance({ name: 'infinite-canvas', storeName: 'app_state', driver: storageDriver });
        const key = 'infinite-canvas:canvas_store';
        const record = JSON.stringify({ state: { projects: [{ id: 'existing', nodes: [{ id: 'node-1', type: 'text' }], viewport: { x: 7, y: 9, k: 2 } }], deletedProjects: [] }, version: 0 });
        await legacy.setItem(key, record);
        expect(await localForageStorage.getItem(key)).toBe(record);
        const updated = record.replace('node-1', 'node-2');
        await localForageStorage.setItem(key, updated);
        expect(await legacy.getItem(key)).toBe(updated);
        expect(localforage.config('name')).toBe(originalName);
        expect(localforage.config('storeName')).toBe(originalStore);
        await localForageStorage.removeItem(key);
        expect(await legacy.getItem(key)).toBeNull();
    });
});
