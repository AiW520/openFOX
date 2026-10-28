import { describe, expect, it, vi } from 'vitest';
import { prepareCanvasTaskAttempts } from '../src/lib/canvas/canvas-task-attempts';
import { CanvasNodeType, type CanvasNodeData } from '../src/types/canvas';

const node: CanvasNodeData = { id: 'node', type: CanvasNodeType.Image, title: '', position: { x: 0, y: 0 }, width: 100, height: 100,
    metadata: { workflowTasks: { old: { id: 'old-attempt', scopeId: 'account', kind: 'image' } } } };
describe('batch generation preparation', () => {
    it('waits for one durable commit for eight unique attempts and preserves prior ownership', async () => {
        let finish!: () => void;
        const commit = vi.fn((_updated: CanvasNodeData) => new Promise<void>(resolve => { finish = resolve; }));
        let ready = false;
        const result = prepareCanvasTaskAttempts(node, Array.from({ length: 8 }, (_, i) => String(i)), 'account', 'image', commit).then(value => { ready = true; return value; });
        await Promise.resolve();
        expect(ready).toBe(false);
        expect(commit).toHaveBeenCalledTimes(1);
        finish();
        const attempts = await result;
        expect(new Set(Object.values(attempts).map(a => a.id)).size).toBe(8);
        expect(Object.values(attempts).every(a => a.scopeId === 'account')).toBe(true);
        expect(commit.mock.calls[0][0].metadata!.workflowTasks!.old.id).toBe('old-attempt');
        expect(Object.keys(node.metadata!.workflowTasks!)).toEqual(['old']);
    });
    it('does not release attempts when persistence fails', async () => {
        await expect(prepareCanvasTaskAttempts(node, ['new'], 'account', 'image', async () => { throw new Error('disk full'); })).rejects.toThrow('disk full');
    });
});
