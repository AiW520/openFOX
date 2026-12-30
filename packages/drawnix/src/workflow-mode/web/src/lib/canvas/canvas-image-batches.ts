import type { AiConfig } from '@/stores/use-config-store';
import type { CanvasNodeData } from '@/types/canvas';
import type { ReferenceImage } from '@/types/image';

export type CanvasImageBatch = {
    originId: string;
    targetId: string;
    preparing: boolean;
};

export type ImageSubmission = { key: string; time: number };

/** Compare only the last gesture, without serializing blobs, credentials or the full graph. */
export function repeatedImageSubmission(
    last: { current: ImageSubmission | null }, node: CanvasNodeData, config: AiConfig,
    context: { prompt: string; referenceImages: ReferenceImage[] }, now = Date.now(),
) {
    const key = JSON.stringify([
        node.id, node.metadata?.storageKey, node.metadata?.primaryImageId, context.prompt,
        config.model, config.nativeParams, config.count, config.size, config.quality, config.background,
        context.referenceImages.map(image => [image.id, image.storageKey]),
    ]);
    if (last.current?.key === key && now - last.current.time < 200) return true;
    last.current = { key, time: now };
    return false;
}

/** Keep the original anchor, moving down only past occupied rectangles in this column. */
export function imageOutputPosition(
    nodes: CanvasNodeData[], parent: CanvasNodeData, image: { width: number; height: number },
) {
    const x = parent.position.x + parent.width + 96;
    let y = parent.position.y + (parent.height - image.height) / 2;
    const gap = 32;
    const column = nodes.filter(node => node.position.x < x + image.width + gap && node.position.x + node.width + gap > x)
        .sort((a, b) => a.position.y - b.position.y);
    for (const node of column) {
        if (node.position.y >= y + image.height + gap) break;
        y = Math.max(y, node.position.y + node.height + gap);
    }
    return { x, y };
}
