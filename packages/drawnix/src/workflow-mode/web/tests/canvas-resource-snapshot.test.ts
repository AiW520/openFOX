import { describe, expect, it, vi } from 'vitest';
import { reuseResourceNodes } from '../src/lib/canvas/canvas-resource-snapshot';
import { buildNodeMentionReferences } from '../src/lib/canvas/canvas-resource-references';
import { CanvasNodeType, type CanvasNodeData } from '../src/types/canvas';

vi.mock('../src/i18n', () => ({ default: { t: (key: string) => key } }));

const makeNode = (id: string): CanvasNodeData => ({ id, type: CanvasNodeType.Image, title: id, position: { x: 0, y: 0 }, width: 300, height: 200, metadata: { content: 'https://example.test/image.png' } });

describe('resource snapshot invalidation', () => {
  it('reuses reference computation over 20 drag frames without changing results', () => {
    const nodes = Array.from({ length: 50 }, (_, i) => makeNode(String(i)));
    let snapshot = nodes;
    let recomputations = 0;
    const expected = nodes.map(node => buildNodeMentionReferences(node, nodes, []));
    for (let frame = 1; frame <= 20; frame++) {
      const moved = nodes.map((node, i) => i === 0 ? { ...node, position: { x: frame, y: frame } } : node);
      const next = reuseResourceNodes(snapshot, moved);
      if (next !== snapshot) recomputations++;
      snapshot = next;
      expect(snapshot.map(node => buildNodeMentionReferences(node, snapshot, []))).toEqual(expected);
      expect(moved[0].position.x).toBe(frame);
    }
    expect(recomputations).toBe(0);
  });

  it('invalidates content, titles, group membership, types, order and deletions', () => {
    const nodes = [makeNode('a'), makeNode('b')];
    for (const change of [
      { title: 'renamed' }, { metadata: { content: 'new' } },
      { metadata: { ...nodes[0].metadata, groupId: 'group' } }, { type: CanvasNodeType.Text },
    ]) {
      const changed = { ...nodes[0], ...change };
      expect(reuseResourceNodes(nodes, [changed, nodes[1]])[0]).toBe(changed);
    }
    expect(reuseResourceNodes(nodes, [nodes[1], nodes[0]])).toEqual([nodes[1], nodes[0]]);
    expect(reuseResourceNodes(nodes, [nodes[0]])).toHaveLength(1);
    expect(reuseResourceNodes(nodes, [...nodes, makeNode('c')])).toHaveLength(3);
  });

  it('preserves geometry changes for plugin resource functions', () => {
    const plugin = { ...makeNode('plugin'), type: 'plugin:custom' };
    const moved = { ...plugin, width: 500, position: { x: 30, y: 20 } };
    expect(reuseResourceNodes([plugin], [moved])[0]).toBe(moved);
  });
});
