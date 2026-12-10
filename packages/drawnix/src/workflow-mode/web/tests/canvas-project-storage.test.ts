import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createCanvasProjectStorage } from '../src/lib/canvas/canvas-project-storage';
import type { CanvasProject } from '../src/stores/canvas/use-canvas-store';

const fixture = vi.hoisted(() => ({ legacy: null as string | null, open: null as unknown as () => Promise<IDBDatabase> }));
vi.mock('../src/lib/localforage-storage', () => ({
    localForageStorage: { getItem: async () => fixture.legacy },
    openCanvasStateDatabase: () => fixture.open(),
}));
vi.mock('../src/i18n', () => ({ default: { t: (key: string) => key } }));
const base = 'infinite-canvas:canvas_store';
const project = (id: string): CanvasProject => ({ id, title: id, nodes: [], connections: [], chatSessions: [], activeChatId: null, backgroundMode: 'lines', showImageInfo: false, viewport: { x: 0, y: 0, k: 1 }, createdAt: '', updatedAt: '' });
beforeEach(() => {
    const factory = new IDBFactory();
    fixture.legacy = null;
    fixture.open = () => new Promise((resolve, reject) => {
        const req = factory.open('test', 1);
        req.onupgradeneeded = () => {
            const store = req.result.createObjectStore('app_state');
            if (fixture.legacy !== null) store.put(fixture.legacy, base);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
});
afterEach(() => vi.restoreAllMocks());
async function overwrite(key: string, value: unknown) {
    const db = await fixture.open();
    await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('app_state', 'readwrite');
        tx.objectStore('app_state').put(value, key);
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
    });
    db.close();
}

describe('atomic project persistence', () => {
    it('migrates legacy projects without modifying the backup and reloads current edits', async () => {
        fixture.legacy = JSON.stringify({ version: 0, state: { projects: [project('a')], deletedProjects: [] } });
        const backup = fixture.legacy;
        const repo = createCanvasProjectStorage();
        const state = await repo.load();
        state.projects = [{ ...state.projects[0], title: 'edited' }];
        await repo.save(state);
        expect((await createCanvasProjectStorage().load()).projects[0].title).toBe('edited');
        expect(fixture.legacy).toBe(backup);
    });

    it('writes only one changed body among 100 projects, without JSON serialization', async () => {
        const repo = createCanvasProjectStorage();
        await repo.load();
        const projects = Array.from({ length: 100 }, (_, i) => ({ ...project(String(i)), title: 'x'.repeat(10000) }));
        await repo.save({ projects, deletedProjects: [] });
        const put = vi.spyOn(IDBObjectStore.prototype, 'put');
        const stringify = vi.spyOn(JSON, 'stringify');
        const changed = { ...projects[0], title: 'edited' };
        await repo.save({ projects: [changed, ...projects.slice(1)], deletedProjects: [] });
        expect(put.mock.calls.map(([, key]) => key)).toEqual([`${base}:project:0`, `${base}:manifest`]);
        expect(stringify).not.toHaveBeenCalled();
        console.info('100-project update: 1 project body + manifest, 0 JSON.stringify calls');
    });

    it('aborts project changes when manifest write fails and permits retry', async () => {
        const repo = createCanvasProjectStorage();
        await repo.load();
        await repo.save({ projects: [project('a')], deletedProjects: [] });
        const original = IDBObjectStore.prototype.put;
        const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, key) {
            if (key === `${base}:manifest`) throw new DOMException('Quota exceeded', 'QuotaExceededError');
            return original.call(this, value, key);
        });
        const next = { projects: [{ ...project('a'), title: 'new' }], deletedProjects: [] };
        await expect(repo.save(next)).rejects.toThrow('Quota');
        spy.mockRestore();
        expect((await createCanvasProjectStorage().load()).projects[0].title).toBe('a');
        await repo.save(next);
        expect((await createCanvasProjectStorage().load()).projects[0].title).toBe('new');
    });

    it('leaves interrupted migration retryable', async () => {
        fixture.legacy = JSON.stringify({ version: 0, state: { projects: [project('a')], deletedProjects: [] } });
        (await fixture.open()).close();
        const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new Error('disk failure'); });
        await expect(createCanvasProjectStorage().load()).rejects.toThrow('disk failure');
        spy.mockRestore();
        expect((await createCanvasProjectStorage().load()).projects[0].id).toBe('a');
    });

    it('rejects stale-tab commits and preserves the winning snapshot', async () => {
        const a = createCanvasProjectStorage(), b = createCanvasProjectStorage();
        await a.load(); await b.load();
        await a.save({ projects: [project('winner')], deletedProjects: [] });
        await expect(b.save({ projects: [project('stale')], deletedProjects: [] })).rejects.toThrow('另一标签页');
        expect((await createCanvasProjectStorage().load()).projects.map(p => p.id)).toEqual(['winner']);
    });

    it('preserves deletion tombstones and clearing does not resurrect the legacy backup', async () => {
        fixture.legacy = JSON.stringify({ version: 0, state: { projects: [project('a')], deletedProjects: [] } });
        const repo = createCanvasProjectStorage();
        await repo.load();
        await repo.save({ projects: [], deletedProjects: [{ id: 'a', deletedAt: 'today' }] });
        expect((await createCanvasProjectStorage().load()).deletedProjects).toEqual([{ id: 'a', deletedAt: 'today' }]);
        await repo.clear();
        expect((await createCanvasProjectStorage().load()).projects).toEqual([]);
        await repo.save({ projects: [project('restored')], deletedProjects: [] });
        expect((await createCanvasProjectStorage().load()).projects[0].id).toBe('restored');
    });

    it('rejects corrupt and unknown records instead of resetting data', async () => {
        fixture.legacy = '{bad';
        await expect(createCanvasProjectStorage().load()).rejects.toThrow();
        await overwrite(base, JSON.stringify({ version: 8, state: { projects: [], deletedProjects: [] } }));
        await expect(createCanvasProjectStorage().load()).rejects.toThrow('版本');
        await overwrite(`${base}:manifest`, { format: 8, revision: 1, ids: [], deletedProjects: [] });
        await expect(createCanvasProjectStorage().load()).rejects.toThrow('版本');
    });

    it('rejects missing project bodies and saving before successful hydration', async () => {
        await overwrite(`${base}:manifest`, { format: 1, revision: 1, ids: ['missing'], deletedProjects: [] });
        const repo = createCanvasProjectStorage();
        await expect(repo.load()).rejects.toThrow('记录缺失');
        await expect(repo.save({ projects: [], deletedProjects: [] })).rejects.toThrow('尚未安全加载');
    });

    it('hydrates the actual Zustand store and flushes edits through the repository', async () => {
        fixture.legacy = JSON.stringify({ version: 0, state: { projects: [project('a')], deletedProjects: [] } });
        const { useCanvasStore, flushCanvasStorage } = await import('../src/stores/canvas/use-canvas-store');
        await vi.waitFor(() => expect(useCanvasStore.getState().hydrated).toBe(true));
        useCanvasStore.getState().updateProject('a', { activeChatId: 'draft' });
        await flushCanvasStorage();
        expect(useCanvasStore.getState().storageError).toBeNull();
        expect((await createCanvasProjectStorage().load()).projects[0].activeChatId).toBe('draft');
    });
});
