import { IDBFactory } from 'fake-indexeddb';
import { webcrypto } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { taskStorageWriter } from '../../../services/media-executor/task-storage-writer';
import { runLocalWorkflowTask, recoverWorkflowTask } from '../src/services/workflow-local-task';
import { defaultConfig, useConfigStore } from '../src/stores/use-config-store';
import { imageExecutionQueue } from '../../../services/image-execution-queue';
vi.mock('../src/services/document-batch-scope', () => ({ getDocumentBatchScope: () => 'owner' }));
afterEach(() => { taskStorageWriter.close(); taskStorageWriter.resumeWrites(); vi.unstubAllGlobals(); });
it('does not submit a queued image when the selected local credentials changed', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory()); vi.stubGlobal('crypto', webcrypto);
  const before = useConfigStore.getState().config;
  const channel = { id: 'local', name: 'Local', baseUrl: 'https://example.test', apiFormat: 'openai' as const, apiKey: 'fake-key', models: [{ name: 'test', capability: 'image' as const }] };
  const config = { ...defaultConfig, model: 'local::test', channels: [channel] };
  const post = vi.fn();
  useConfigStore.setState({ config });
  imageExecutionQueue.setPaused(true);
  try {
    const run = runLocalWorkflowTask('queued-switch', 'image', config, config.model, { prompt: 'example' }, post, () => null);
    await vi.waitFor(() => expect(imageExecutionQueue.snapshot().waiting).toContain('queued-switch'));
    useConfigStore.setState({ config: { ...config, channels: [{ ...channel, apiKey: 'new-key' }] } });
    imageExecutionQueue.setPaused(false);
    await expect(run).rejects.toThrow('未提交生成请求');
    expect(post).not.toHaveBeenCalled();
    expect(await taskStorageWriter.getTask('queued-switch')).toMatchObject({ status: 'pending' });
  } finally { imageExecutionQueue.setPaused(false); useConfigStore.setState({ config: before }); }
});
it('recovers an uncertain image submission through the configured API without another charge', async () => {
  taskStorageWriter.close(); taskStorageWriter.resumeWrites();
  vi.stubGlobal('indexedDB', new IDBFactory()); vi.stubGlobal('crypto', webcrypto);
  const config = { ...defaultConfig, baseUrl: 'https://api.aiw520.com/v1', apiKey: 'fictional-key', apiFormat: 'openai' as const, channels: [] };
  const post = vi.fn().mockRejectedValue(new Error('connection closed'));
  const fetcher = vi.fn().mockResolvedValue(Response.json({ status: 'succeeded', data: [{ url: 'https://oss.example/recovered.png' }] }));
  vi.stubGlobal('fetch', fetcher);
  await expect(runLocalWorkflowTask('openfox-timeout', 'image', config, 'gpt-image-2', { prompt: 'cat' }, post, () => null)).rejects.toThrow();
  expect(await taskStorageWriter.getTask('openfox-timeout')).toMatchObject({ status: 'processing', params: { imageOutcomeUnknown: true } });
  taskStorageWriter.close();
  await expect(recoverWorkflowTask('openfox-timeout', config)).resolves.toMatchObject({ resultKind: 'image', urls: ['https://oss.example/recovered.png'] });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(new URL(fetcher.mock.calls[0][0]).pathname).toBe('/v1/images/generations/result');
  expect(new URL(fetcher.mock.calls[0][0]).searchParams.get('request_id')).toBe('openfox-timeout');
  expect(fetcher.mock.calls[0][1].headers.Authorization).toBe('Bearer fictional-key');
  await expect(runLocalWorkflowTask('openfox-timeout', 'image', config, 'gpt-image-2', {}, post, () => null)).rejects.toThrow();
  expect(post).toHaveBeenCalledTimes(1);
  expect((await taskStorageWriter.getTask('openfox-timeout'))?.status).toBe('completed');
});
