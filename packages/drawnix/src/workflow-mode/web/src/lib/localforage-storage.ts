import localforage from "localforage";
import type { StateStorage } from "zustand/middleware";

// Keep the standalone workflow database and store names, but avoid mutating
// localforage's global default instance used by the rest of OpenTu.
const store = localforage.createInstance({ name: "infinite-canvas", storeName: "app_state" });
const canvasMediaStores = ['image_files', 'image_previews', 'image_generation_logs', 'video_generation_logs', 'media_files', 'video_task_results', 'prompt_cache']
    .map(storeName => localforage.createInstance({ name: 'infinite-canvas', storeName }));
let canvasSchemaReady: Promise<void> | null = null;

function prepareCanvasSchema() {
    if (!canvasSchemaReady) {
        canvasSchemaReady = (async () => {
            await store.ready();
            // Hydration can immediately restore many images. Create their stores
            // sequentially before releasing it, avoiding competing IDB upgrades.
            for (const mediaStore of canvasMediaStores) await mediaStore.ready();
        })().catch(error => { canvasSchemaReady = null; throw error; });
    }
    return canvasSchemaReady;
}

/** Initialize the shared store before opening native atomic canvas transactions. */
export async function openCanvasStateDatabase(): Promise<IDBDatabase> {
    await prepareCanvasSchema();
    return new Promise((resolve, reject) => {
        const request = indexedDB.open("infinite-canvas");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains("app_state")) {
                db.close();
                reject(new Error("画布数据库不可用，请检查浏览器存储权限"));
                return;
            }
            db.onversionchange = () => db.close();
            resolve(db);
        };
    });
}

export const localForageStorage: StateStorage = {
    getItem: async (name) => {
        if (typeof window === "undefined") return null;
        try { return (await store.getItem<string>(name)) || null; }
        catch { return window.localStorage.getItem(name); }
    },
    setItem: async (name, value) => {
        if (typeof window === "undefined") return;
        try { await store.setItem(name, value); }
        catch { window.localStorage.setItem(name, value); }
    },
    removeItem: async (name) => {
        if (typeof window === "undefined") return;
        try { await store.removeItem(name); }
        catch { window.localStorage.removeItem(name); }
    },
};
