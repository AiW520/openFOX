import { create } from "zustand";
import { persist, type PersistStorage, type StorageValue } from "zustand/middleware";

import { nanoid } from "nanoid";
import i18n from "@/i18n";
import { createCanvasProjectStorage } from "@/lib/canvas/canvas-project-storage";
import type { CanvasBackgroundMode } from "@/lib/canvas-theme";
import type { CanvasAssistantSession, CanvasConnection, CanvasNodeData, ViewportTransform } from "@/types/canvas";

export type CanvasProject = {
    id: string;
    title: string;
    createdAt: string;
    updatedAt: string;
    nodes: CanvasNodeData[];
    connections: CanvasConnection[];
    chatSessions: CanvasAssistantSession[];
    activeChatId: string | null;
    backgroundMode: CanvasBackgroundMode;
    showImageInfo: boolean;
    viewport: ViewportTransform;
};

export type CanvasDeletedProject = {
    id: string;
    deletedAt: string;
};

type CanvasStore = {
    hydrated: boolean;
    storageError: string | null;
    projects: CanvasProject[];
    deletedProjects: CanvasDeletedProject[];
    createProject: (title?: string) => string;
    importProject: (project: Partial<CanvasProject>) => string;
    openProject: (id: string) => CanvasProject | null;
    renameProject: (id: string, title: string) => void;
    deleteProjects: (ids: string[]) => void;
    replaceProjects: (projects: CanvasProject[], deletedProjects?: CanvasDeletedProject[]) => void;
    updateProject: (id: string, patch: Partial<Pick<CanvasProject, "nodes" | "connections" | "chatSessions" | "activeChatId" | "backgroundMode" | "showImageInfo" | "viewport">>) => void;
};

const initialViewport: ViewportTransform = { x: 0, y: 0, k: 1 };
const CANVAS_STORE_KEY = "infinite-canvas:canvas_store";
type PersistedCanvasState = Pick<CanvasStore, "projects" | "deletedProjects">;
const repository = createCanvasProjectStorage();
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let queuedPersistState: PersistedCanvasState | null = null;
let persistQueue: Promise<unknown> = Promise.resolve();
let lastWrite: { name: string; state: PersistedCanvasState } | null = null;
function writeCanvasSnapshot(name: string, value: StorageValue<PersistedCanvasState>) {
    if (lastWrite?.name === name && lastWrite.state.projects === value.state.projects && lastWrite.state.deletedProjects === value.state.deletedProjects) return persistQueue;
    const snapshot = { name, state: value.state };
    lastWrite = snapshot;
    persistQueue = persistQueue.catch(() => undefined)
        .then(() => repository.save(value.state))
        .then(() => { if (useCanvasStore.getState().storageError) useCanvasStore.setState({ storageError: null }); })
        .catch(error => {
            // Failed snapshots must remain retryable, including before paid generation.
            if (lastWrite === snapshot) lastWrite = null;
            useCanvasStore.setState({ storageError: error instanceof Error ? error.message : "画布保存失败，请保留当前页面并导出备份" });
            throw error;
        });
    return persistQueue;
}
/** Await the current snapshot before issuing a paid generation request. */
export async function flushCanvasStorage() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    const { projects, deletedProjects } = useCanvasStore.getState();
    await writeCanvasSnapshot(CANVAS_STORE_KEY, { state: { projects, deletedProjects }, version: 0 });
}

const canvasStorage: PersistStorage<CanvasStore> = {
    getItem: async () => {
        const state = await repository.load();
        queuedPersistState = state;
        return { state: state as CanvasStore, version: 0 };
    },
    setItem: (name, value) => {
        const nextState = value.state as PersistedCanvasState;
        if (queuedPersistState && queuedPersistState.projects === nextState.projects && queuedPersistState.deletedProjects === nextState.deletedProjects) return;
        queuedPersistState = nextState;
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
            saveTimer = null;
            void writeCanvasSnapshot(name, value).catch(() => undefined);
        }, 400);
    },
    removeItem: (name) => {
        lastWrite = null;
        queuedPersistState = null;
        return repository.clear();
    },
};

export const useCanvasStore = create<CanvasStore>()(
    persist(
        (set, get) => ({
            hydrated: false,
            storageError: null,
            projects: [],
            deletedProjects: [],
            createProject: (title = i18n.t("canvas.project.untitled")) => {
                const now = new Date().toISOString();
                const id = nanoid();
                const project: CanvasProject = {
                    id,
                    title,
                    createdAt: now,
                    updatedAt: now,
                    nodes: [],
                    connections: [],
                    chatSessions: [],
                    activeChatId: null,
                    backgroundMode: "lines",
                    showImageInfo: false,
                    viewport: initialViewport,
                };
                set((state) => ({ projects: [project, ...state.projects] }));
                return id;
            },
            importProject: (source) => {
                const now = new Date().toISOString();
                const project: CanvasProject = {
                    id: nanoid(),
                    title: source.title || i18n.t("canvas.project.imported"),
                    createdAt: source.createdAt || now,
                    updatedAt: now,
                    nodes: source.nodes || [],
                    connections: source.connections || [],
                    chatSessions: source.chatSessions || [],
                    activeChatId: source.activeChatId || null,
                    backgroundMode: source.backgroundMode || "lines",
                    showImageInfo: source.showImageInfo || false,
                    viewport: source.viewport || initialViewport,
                };
                set((state) => ({ projects: [project, ...state.projects] }));
                return project.id;
            },
            openProject: (id) => {
                return get().projects.find((item) => item.id === id) || null;
            },
            renameProject: (id, title) =>
                set((state) => ({
                    projects: state.projects.map((project) => (project.id === id ? { ...project, title: title.trim() || project.title, updatedAt: new Date().toISOString() } : project)),
                })),
            deleteProjects: (ids) =>
                set((state) => {
                    const now = new Date().toISOString();
                    const removing = new Set(ids);
                    const projects = state.projects.filter((project) => !removing.has(project.id));
                    const deletedProjects = [...state.deletedProjects.filter((item) => !removing.has(item.id)), ...ids.map((id) => ({ id, deletedAt: now }))];
                    return { projects, deletedProjects };
                }),
            replaceProjects: (projects, deletedProjects = []) => set({ projects, deletedProjects }),
            updateProject: (id, patch) =>
                set((state) => {
                    const project = state.projects.find(item => item.id === id);
                    if (!project || Object.keys(patch).every(key => {
                        const field = key as keyof typeof patch;
                        if (field === 'viewport' && patch.viewport) {
                            return project.viewport.x === patch.viewport.x && project.viewport.y === patch.viewport.y && project.viewport.k === patch.viewport.k;
                        }
                        return project[field] === patch[field];
                    })) return state;
                    return { projects: state.projects.map(item => item === project ? { ...item, ...patch, updatedAt: new Date().toISOString() } : item) };
                }),
        }),
        {
            name: CANVAS_STORE_KEY,
            storage: canvasStorage,
            partialize: (state) =>
                ({
                    projects: state.projects,
                    deletedProjects: state.deletedProjects,
                }) as StorageValue<CanvasStore>["state"],
            onRehydrateStorage: () => (_state, error) => {
                useCanvasStore.setState({ hydrated: !error, storageError: error ? (error instanceof Error ? error.message : "画布读取失败，请保留浏览器数据") : null });
            },
        },
    ),
);
