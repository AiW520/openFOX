import { planImageRequests } from '../../../services/image-request-plan';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import * as ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { CanvasNodeType, type CanvasNodeData } from '../src/types/canvas';
import { mergeWorkflowImageResults, workflowOutputStatus } from '../src/lib/canvas/workflow-recovery-target';

// Exercise the actual async generation callback, with only transport/storage mocked.
const source = readFileSync(resolve(__dirname, '../src/pages/canvas/project.tsx'), 'utf8');
const tree = ts.createSourceFile('project.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let callback = '';
function visit(node: ts.Node) {
  if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'handleGenerateNode' && node.initializer && ts.isCallExpression(node.initializer)) callback = node.initializer.arguments[0].getText(tree);
  ts.forEachChild(node, visit);
}
visit(tree);
if (!callback) throw new Error('Generation callback not found');
const compiled = ts.transpileModule(`exports.generate = ${callback};`, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;

function harness(behavior = 'overwrite', model = 'test', count = 1) {
  const original: CanvasNodeData = { id: 'original', type: CanvasNodeType.Image, title: 'Original', position: { x: 10, y: 20 }, width: 200, height: 100, metadata: { content: 'old.png', storageKey: 'old-file', status: 'success', images: [{ id: 'old-slot', content: 'old.png', status: 'success', naturalWidth: 200, naturalHeight: 100, bytes: 10, mimeType: 'image/png' }] } };
  const nodesRef = { current: [original] };
  const requests = new Map();
  let resolveRequest!: (value: unknown[]) => void;
  let rejectRequest!: (reason: Error) => void;
  const pending = new Promise<unknown[]>((yes, no) => { resolveRequest = yes; rejectRequest = no; });
  const request = vi.fn(() => pending);
  const setNodes = (update: (nodes: CanvasNodeData[]) => CanvasNodeData[]) => { nodesRef.current = update(nodesRef.current); };
  const noop = () => undefined;
  let sequence = 0;
  const exports = {} as { generate: (id: string, prompt: string, mode: string) => Promise<void> };
  runInNewContext(compiled, {
    exports, AbortController, DOMException, CanvasNodeType, nodesRef, connectionsRef: { current: [] },
    generationRequestsRef: { current: requests }, effectiveConfig: { nodeRegenerateBehavior: behavior },
    buildGenerationConfig: () => ({ model, count: String(count) }), isAiConfigReady: () => true,
    getNodeDefinition: noop, openConfigDialog: noop, setNodes,
    startGenerationRequest: (id: string, originNodeId: string, _running: string, controller = new AbortController()) => { requests.set(id, { originNodeId, controller }); return controller; },
    finishGenerationRequest: (id: string, controller: AbortController) => { if (requests.get(id)?.controller === controller) requests.delete(id); },
    setRunningNodeId: noop, setPreparingNodeId: noop, setConnections: noop,
    setSelectedNodeIds: noop, setSelectedConnectionId: noop, setDialogNodeId: noop,
    yieldGenerationPreparation: async () => undefined,
    buildNodeGenerationContext: (_id: string, _nodes: unknown, _connections: unknown, prompt: string) => ({ prompt, referenceImages: [] }),
    hydrateNodeGenerationContext: async (context: unknown) => context,
    planImageRequests, imageRequestConfig: (config: unknown) => config, modelOptionName: (value: string) => value, createWorkflowImageRecovery: noop,
    nativeImageCount: () => count, getGenerationCount: Number,
    buildImageGenerationMetadata: () => ({}), nanoid: () => `new-${++sequence}`,
    NODE_DEFAULT_SIZE: { image: { width: 200, height: 100 }, text: { width: 200, height: 100 } },
    NODE_STATUS_LOADING: 'loading', NODE_STATUS_SUCCESS: 'success', NODE_STATUS_ERROR: 'error', NODE_STATUS_IDLE: 'idle',
    prepareCanvasAttempts: async (id: string, slots: string[]) => {
      const attempts = Object.fromEntries(slots.map(slot => [slot, { id: `task-${slot}` }]));
      setNodes(nodes => nodes.map(node => node.id === id ? { ...node, metadata: { ...node.metadata, workflowTasks: attempts } } : node));
      return attempts;
    },
    requestGeneration: request, requestEdit: request, singleImageConfig: (config: unknown) => config,
    storeWorkflowImageResults: async (urls: string[], slotId: string) => urls.map((content, index) => ({
      id: index ? slotId + ':' + index : slotId, content, status: 'success', naturalWidth: 200, naturalHeight: 100, bytes: 20, mimeType: 'image/png',
    })),
    fitNodeSize: () => ({ width: 200, height: 100 }), mergeWorkflowImageResults, workflowOutputStatus,
    isGenerationCanceled: (error: Error) => error.name === 'AbortError',
    getDocumentBatchScope: () => 'scope', readWorkflowTask: async () => null, isVideoTaskFailed: () => false,
    message: { error: (error: unknown) => console.error(error) }, t: (key: string) => key,
  });
  return { ...exports, original, nodesRef, requests, request, resolveRequest, rejectRequest };
}

describe('regenerate existing image', () => {
  it('submits NB3 once and replaces its placeholder with all actual outputs', async () => {
    const h = harness('new-node', 'gemini-nano-banana-3', 5);
    const run = h.generate('original', 'image', 'variant');
    await vi.waitFor(() => expect(h.request).toHaveBeenCalledOnce());
    const urls = ['a.png', 'b.png', 'c.png', 'd.png'];
    h.resolveRequest(urls.map(dataUrl => ({ dataUrl })));
    await run;
    expect(h.request).toHaveBeenCalledOnce();
    const result = h.nodesRef.current[1].metadata;
    expect(result?.images?.map(image => image.content)).toEqual(urls);
    expect(result?.status).toBe('success');
    expect(result?.count).toBe(4);
  });

  it.each(['failure', 'cancel'])('retains the previous result on %s and sends only one request', async outcome => {
    const h = harness();
    const run = h.generate('original', 'image', 'new prompt');
    await vi.waitFor(() => expect(h.request).toHaveBeenCalledOnce());
    expect(h.nodesRef.current[0].metadata?.content).toBe('old.png');
    await h.generate('original', 'image', 'duplicate click');
    expect(h.request).toHaveBeenCalledOnce();
    if (outcome === 'cancel') {
      h.requests.get('original').controller.abort();
      await h.generate('original', 'image', 'new click while abort settles');
      expect(h.request).toHaveBeenCalledOnce();
    }
    h.rejectRequest(outcome === 'cancel' ? new DOMException('Cancelled', 'AbortError') : new Error('Rejected'));
    await run;
    expect(h.nodesRef.current).toHaveLength(1);
    expect(h.nodesRef.current[0].metadata?.content).toBe('old.png');
    expect(h.nodesRef.current[0].metadata?.images).toEqual(h.original.metadata?.images);
    expect(h.nodesRef.current[0].position).toEqual(h.original.position);
    expect(h.requests.size).toBe(0);
    expect(h.nodesRef.current[0].metadata?.workflowTasks).toBeDefined();
  });
  it('replaces only after receiving the result', async () => {
    const h = harness();
    const run = h.generate('original', 'image', 'new prompt');
    await vi.waitFor(() => expect(h.request).toHaveBeenCalledOnce());
    h.resolveRequest([{ dataUrl: 'new.png' }]);
    await run;
    expect(h.nodesRef.current).toHaveLength(1);
    expect(h.nodesRef.current[0].metadata?.content).toBe('new.png');
  });
  it('keeps the original untouched with the default new-node preference', async () => {
    const h = harness('new-node');
    const run = h.generate('original', 'image', 'variant');
    await vi.waitFor(() => expect(h.request).toHaveBeenCalledOnce());
    h.resolveRequest([{ dataUrl: 'new.png' }]);
    await run;
    expect(h.nodesRef.current).toHaveLength(2);
    expect(h.nodesRef.current[0].metadata?.content).toBe('old.png');
    expect(h.nodesRef.current[1].metadata?.content).toBe('new.png');
  });
});
