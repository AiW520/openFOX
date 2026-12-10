import { nanoid } from 'nanoid';
import type { CanvasNodeData } from '@/types/canvas';

/** The caller may issue requests only after the whole batch is durably committed. */
export async function prepareCanvasTaskAttempts(
    node: CanvasNodeData,
    slotIds: string[],
    scopeId: string,
    kind: 'image' | 'text' | 'video' | 'audio',
    commit: (updated: CanvasNodeData) => Promise<void>,
) {
    const attempts = Object.fromEntries(slotIds.map(slotId => [slotId, { id: nanoid(), scopeId, kind }]));
    await commit({ ...node, metadata: { ...node.metadata, workflowTasks: { ...node.metadata?.workflowTasks, ...attempts } } });
    return attempts;
}
