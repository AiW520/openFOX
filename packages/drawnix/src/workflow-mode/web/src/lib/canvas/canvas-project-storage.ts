import { openCanvasStateDatabase } from '@/lib/localforage-storage';
import type { CanvasProject, CanvasDeletedProject } from '@/stores/canvas/use-canvas-store';

export type CanvasSnapshot = { projects: CanvasProject[]; deletedProjects: CanvasDeletedProject[] };
const LEGACY = 'infinite-canvas:canvas_store';
const MANIFEST = `${LEGACY}:manifest`;
const projectKey = (id: string) => `${LEGACY}:project:${id}`;
type Manifest = { format: 1; revision: number; ids: string[]; deletedProjects: CanvasDeletedProject[] };
const read = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
});

async function transaction<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => Promise<T>): Promise<T> {
    const db = await openCanvasStateDatabase();
    try {
        const tx = db.transaction('app_state', mode);
        const done = new Promise<void>((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onabort = () => reject(tx.error || new Error('画布保存未完成'));
            tx.onerror = () => reject(tx.error || new Error('画布保存失败'));
        });
        void done.catch(() => undefined);
        try {
            const result = await action(tx.objectStore('app_state'));
            await done;
            return result;
        } catch (error) {
            try { tx.abort(); } catch { /* already completed */ }
            await done.catch(() => undefined);
            throw error;
        }
    } finally { db.close(); }
}

function validateManifest(value: Manifest) {
    if (!value || value.format !== 1 || !Number.isSafeInteger(value.revision) || value.revision < 1 ||
        !Array.isArray(value.ids) || value.ids.some(id => typeof id !== 'string') ||
        new Set(value.ids).size !== value.ids.length || !Array.isArray(value.deletedProjects)) {
        throw new Error('画布存储版本未知或索引损坏，已停止写入，请保留浏览器数据');
    }
}
function validateSnapshot(value: CanvasSnapshot) {
    if (!value || !Array.isArray(value.projects) || !Array.isArray(value.deletedProjects) ||
        value.projects.some(p => !p || typeof p.id !== 'string' || !Array.isArray(p.nodes) || !Array.isArray(p.connections)) ||
        new Set(value.projects.map(p => p.id)).size !== value.projects.length) {
        throw new Error('画布数据损坏，已停止写入，请保留浏览器数据');
    }
}

/** One repository per tab. Revision checks prevent silently overwriting another tab. */
export function createCanvasProjectStorage() {
    let revision: number | null = null;
    let committed = new Map<string, CanvasProject>();
    let queue: Promise<unknown> = Promise.resolve();

    const load = async (): Promise<CanvasSnapshot> => {
        const current = await transaction('readonly', async store => {
            const manifest = await read(store.get(MANIFEST)) as Manifest | undefined;
            if (manifest === undefined) return null;
            validateManifest(manifest);
            const projects = await Promise.all(manifest.ids.map(id => read(store.get(projectKey(id))) as Promise<CanvasProject>));
            if (projects.some((p, i) => !p || p.id !== manifest.ids[i])) throw new Error('画布记录缺失，已停止写入');
            const state = { projects, deletedProjects: manifest.deletedProjects };
            validateSnapshot(state);
            return { state, revision: manifest.revision };
        });
        if (current) {
            revision = current.revision;
            committed = new Map(current.state.projects.map(p => [p.id, p]));
            return current.state;
        }
        // Read failures must propagate, never masquerade as an empty legacy database.
        const raw = await transaction("readonly", store => read(store.get(LEGACY)))
            ?? window.localStorage.getItem(LEGACY);
        const legacy = raw ? JSON.parse(raw) : { version: 0, state: { projects: [], deletedProjects: [] } };
        if (legacy.version !== 0) throw new Error('旧画布版本不受支持，已停止迁移');
        validateSnapshot(legacy.state);
        // Keep the original legacy record intact as a migration backup.
        await transaction('readwrite', async store => {
            if (await read(store.get(MANIFEST)) !== undefined) throw new Error('另一标签页已迁移画布，请刷新');
            for (const project of legacy.state.projects) store.put(project, projectKey(project.id));
            store.put({ format: 1, revision: 1, ids: legacy.state.projects.map((p: CanvasProject) => p.id), deletedProjects: legacy.state.deletedProjects }, MANIFEST);
        });
        revision = 1;
        committed = new Map(legacy.state.projects.map((p: CanvasProject) => [p.id, p]));
        return legacy.state;
    };

    const save = (state: CanvasSnapshot): Promise<void> => {
        const pending = queue.catch(() => undefined).then(async () => {
            if (revision === null) throw new Error('画布尚未安全加载，未保存或发送生成请求');
            validateSnapshot(state);
            const nextRevision = revision + 1;
            await transaction('readwrite', async store => {
                const manifest = await read(store.get(MANIFEST)) as Manifest | undefined;
                if (manifest === undefined) throw new Error('画布存储已被清除，请刷新后重试');
                validateManifest(manifest);
                if (manifest.revision !== revision) throw new Error('另一标签页已更新画布，请先导出当前画布，再刷新核对');
                const ids = new Set(state.projects.map(p => p.id));
                for (const project of state.projects) {
                    if (committed.get(project.id) !== project) store.put(project, projectKey(project.id));
                }
                for (const id of committed.keys()) if (!ids.has(id)) store.delete(projectKey(id));
                store.put({ format: 1, revision: nextRevision, ids: [...ids], deletedProjects: state.deletedProjects }, MANIFEST);
            });
            revision = nextRevision;
            committed = new Map(state.projects.map(p => [p.id, p]));
        });
        queue = pending;
        return pending;
    };

    const clear = (): Promise<void> => {
        const pending = queue.catch(() => undefined).then(async () => {
            await transaction('readwrite', async store => {
                const manifest = await read(store.get(MANIFEST)) as Manifest | undefined;
                if (manifest !== undefined) {
                    validateManifest(manifest);
                    if (manifest.revision !== revision) throw new Error('另一标签页已更新画布，请刷新后重试');
                    for (const id of manifest.ids) store.delete(projectKey(id));
                }
                // Keep an empty authoritative manifest so the backup cannot resurrect deleted data.
                store.put({ format: 1, revision: (revision || 0) + 1, ids: [], deletedProjects: [] }, MANIFEST);
            });
            revision = (revision || 0) + 1;
            committed.clear();
        });
        queue = pending;
        return pending;
    };
    return { load, save, clear };
}
