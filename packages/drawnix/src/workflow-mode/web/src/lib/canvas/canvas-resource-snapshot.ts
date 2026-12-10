import { CanvasNodeType, type CanvasNodeData } from '@/types/canvas';

const builtins = new Set<string>(Object.values(CanvasNodeType));

/** Only for reference/config data, never for hit testing or drawing positions.
 * Plugins may derive resources from geometry, so keep their full identity.
 */
export function reuseResourceNodes(previous: CanvasNodeData[], next: CanvasNodeData[]): CanvasNodeData[] {
    if (previous === next) return previous;
    const old = new Map(previous.map(node => [node.id, node]));
    const result = next.map(node => {
        const prior = old.get(node.id);
        return prior && builtins.has(node.type) && prior.type === node.type && prior.title === node.title && prior.metadata === node.metadata ? prior : node;
    });
    return previous.length === result.length && result.every((node, index) => previous[index] === node) ? previous : result;
}
