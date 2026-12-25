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
    const metadata = { ...node.metadata, workflowTasks: { ...node.metadata?.workflowTasks, ...attempts } };
    if (kind === 'image' && metadata.images) {
        metadata.images = metadata.images.map(image =>
            image.batchOutput && (slotIds.includes(image.id) || slotIds.includes(image.batchOutput.slotId))
                ? { ...image, batchOutput: undefined } : image);
    }
    await commit({ ...node, metadata });
    return attempts;
}
