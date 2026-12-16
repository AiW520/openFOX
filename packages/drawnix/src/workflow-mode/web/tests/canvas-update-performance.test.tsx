import React, { createRef } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InfiniteCanvas } from '../src/components/canvas/infinite-canvas';

const storage = vi.hoisted(() => ({ getItem: vi.fn(async () => null), setItem: vi.fn(async (_key: string, _value: string) => undefined), removeItem: vi.fn() }));
vi.mock('../src/lib/canvas/canvas-project-storage', () => ({ createCanvasProjectStorage: () => ({
    load: async () => ({ projects: [], deletedProjects: [] }),
    save: (state: unknown) => storage.setItem('canvas', JSON.stringify({ state })),
    clear: () => storage.removeItem(),
}) }));
vi.mock('../src/i18n', () => ({ default: { t: (key: string) => key } }));

beforeEach(() => { vi.useFakeTimers(); storage.setItem.mockReset().mockResolvedValue(undefined); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

async function documentStore() {
    const module = await import('../src/stores/canvas/use-canvas-store');
    const id = module.useCanvasStore.getState().createProject('Performance fixture');
    await module.flushCanvasStorage();
    storage.setItem.mockClear();
    return { ...module, id };
}

describe('canvas persistence workload', () => {
    it('avoids writes when returning to an unchanged document 20 times', async () => {
        const { flushCanvasStorage } = await documentStore();
        for (let i = 0; i < 20; i++) await flushCanvasStorage();
        console.info('unchanged flush writes:', storage.setItem.mock.calls.length);
        expect(storage.setItem).toHaveBeenCalledTimes(0);
    });

    it('does not notify or save for 20 identical viewport patches', async () => {
        const { useCanvasStore, id } = await documentStore();
        const notify = vi.fn();
        const unsubscribe = useCanvasStore.subscribe(notify);
        for (let i = 0; i < 20; i++) useCanvasStore.getState().updateProject(id, { viewport: { x: 0, y: 0, k: 1 } });
        unsubscribe();
        await vi.advanceTimersByTimeAsync(400);
        console.info('unchanged patch notifications/writes:', notify.mock.calls.length, storage.setItem.mock.calls.length);
        expect(notify).not.toHaveBeenCalled();
        expect(storage.setItem).not.toHaveBeenCalled();
    });

    it('shares an in-flight save but still waits for durability', async () => {
        const { useCanvasStore, flushCanvasStorage, id } = await documentStore();
        let finish!: () => void;
        storage.setItem.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
        useCanvasStore.getState().updateProject(id, { activeChatId: 'draft' });
        let completed = false;
        const save = Promise.all([flushCanvasStorage(), flushCanvasStorage()]).then(() => { completed = true; });
        await vi.advanceTimersByTimeAsync(0);
        expect(completed).toBe(false);
        expect(storage.setItem).toHaveBeenCalledTimes(1);
        finish();
        await save;
        expect(storage.setItem).toHaveBeenCalledTimes(1);
    });

    it('retries a failed snapshot and persists subsequent edits in order', async () => {
        const { useCanvasStore, flushCanvasStorage, id } = await documentStore();
        useCanvasStore.getState().updateProject(id, { activeChatId: 'draft' });
        storage.setItem.mockRejectedValueOnce(new Error('disk failure'));
        await expect(flushCanvasStorage()).rejects.toThrow('disk failure');
        await flushCanvasStorage();
        useCanvasStore.getState().updateProject(id, { activeChatId: 'edited' });
        await flushCanvasStorage();
        const snapshots = storage.setItem.mock.calls.map(([, value]) => JSON.parse(value).state.projects.find((p: { id: string }) => p.id === id).activeChatId);
        expect(snapshots).toEqual(['draft', 'draft', 'edited']);
    });

    it('queues changed content behind an in-flight snapshot and preserves undo content', async () => {
        const { useCanvasStore, flushCanvasStorage, id } = await documentStore();
        let finish!: () => void;
        storage.setItem.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
        useCanvasStore.getState().updateProject(id, { activeChatId: 'first' });
        const first = flushCanvasStorage();
        await vi.advanceTimersByTimeAsync(0);
        useCanvasStore.getState().updateProject(id, { activeChatId: 'second' });
        const second = flushCanvasStorage();
        expect(storage.setItem).toHaveBeenCalledTimes(1);
        finish();
        await Promise.all([first, second]);
        useCanvasStore.getState().updateProject(id, { activeChatId: 'first' });
        await flushCanvasStorage();
        const snapshots = storage.setItem.mock.calls.map(([, value]) => JSON.parse(value).state.projects.find((p: { id: string }) => p.id === id).activeChatId);
        expect(snapshots).toEqual(['first', 'second', 'first']);
    });

    it('persists again after explicitly clearing storage', async () => {
        const { useCanvasStore, flushCanvasStorage } = await documentStore();
        await useCanvasStore.persist.clearStorage();
        await flushCanvasStorage();
        expect(storage.setItem).toHaveBeenCalledTimes(1);
    });
});

describe('wheel navigation workload', () => {
    it('publishes once per frame without losing zoom deltas or pointer anchoring', () => {
        let frame: FrameRequestCallback | undefined;
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frame = callback; return 1; });
        vi.stubGlobal('cancelAnimationFrame', vi.fn());
        const ref = createRef<HTMLDivElement>();
        const change = vi.fn();
        render(<InfiniteCanvas containerRef={ref} viewport={{ x: 0, y: 0, k: 1 }} tool="pan" onViewportChange={change}><button data-canvas-no-zoom>Overlay</button></InfiniteCanvas>);
        for (let i = 0; i < 20; i++) fireEvent.wheel(ref.current!, { deltaY: -1, clientX: 100, clientY: 80 });
        act(() => frame?.(0));
        console.info('wheel burst viewport publications:', change.mock.calls.length);
        expect(change).toHaveBeenCalledTimes(1);
        const viewport = change.mock.calls[0][0];
        expect(viewport.k).toBeCloseTo(Math.pow(1.1, 0.2), 10);
        expect((100 - viewport.x) / viewport.k).toBeCloseTo(100, 10);
        expect((80 - viewport.y) / viewport.k).toBeCloseTo(80, 10);
        change.mockClear();
        fireEvent.wheel(ref.current!.querySelector('button')!, { deltaY: 100 });
        expect(change).not.toHaveBeenCalled();
    });

    it('anchors each wheel event at its own pointer and cancels on unmount', () => {
        let frame: FrameRequestCallback | undefined;
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frame = callback; return 7; });
        const cancel = vi.fn();
        vi.stubGlobal('cancelAnimationFrame', cancel);
        const ref = createRef<HTMLDivElement>();
        const change = vi.fn();
        const view = render(<InfiniteCanvas containerRef={ref} viewport={{ x: 0, y: 0, k: 1 }} tool="pan" onViewportChange={change} children={null} />);
        fireEvent.wheel(ref.current!, { deltaY: -100, clientX: 100, clientY: 100 });
        fireEvent.wheel(ref.current!, { deltaY: -100, clientX: 200, clientY: 200 });
        act(() => frame?.(0));
        const next = change.mock.calls[0][0];
        expect(next.k).toBeCloseTo(1.21);
        expect(next.x).toBeCloseTo(-31);
        expect(next.y).toBeCloseTo(-31);
        view.rerender(<InfiniteCanvas containerRef={ref} viewport={next} tool="pan" onViewportChange={change} children={null} />);
        fireEvent.wheel(ref.current!, { deltaY: 100, clientX: 200, clientY: 200 });
        act(() => frame?.(0));
        expect(change.mock.calls[1][0].k).toBeCloseTo(1.1);
        fireEvent.wheel(ref.current!, { deltaY: 100 });
        view.unmount();
        expect(cancel).toHaveBeenCalledWith(7);
    });
});
