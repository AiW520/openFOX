import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { runtimeModelDiscovery } from '../../../utils/runtime-model-discovery';
import { settingsManager, geminiSettings } from '../../../utils/settings-manager';
import { resolveInvocationPlanFromRoute } from '../../../services/provider-routing';
import { requestGeneration } from '../src/services/api/image';
import { createVideoGenerationTask } from '../src/services/api/video';
import { generateNative } from '../../host/native-generation';
import { defaultConfig, type AiConfig } from '../src/stores/use-config-store';
vi.mock('../../../utils/crypto-utils', () => ({ CryptoUtils: { testCrypto: async () => false, isEncrypted: () => false } }));

const origin = 'https://api.aiw520.com';
const entries = [
  ['alias-a', '生图', 'gemini'], ['alias-b', '生图', 'image-generation'],
  ['alias-c', '生图', 'openai'], ['alias-d', '视频生成', 'openai-video'],
  ['alias-e', '图像理解', 'gemini'], ['alias-f', '图生视频', 'openai'],
  ['alias-g', '文生视频', 'site-video'],
] as const;
const endpoints = {
  gemini: '/v1beta/models/{model}:generateContent', openai: '/v1/chat/completions',
  'image-generation': '/v1/images/generations', 'openai-video': '/v1/videos', 'site-video': '/v1/video/generations',
};
const json = (value: unknown) => Response.json(value);
afterEach(() => { vi.unstubAllGlobals(); });

it('uses authenticated gateway models and selects image and video contracts for new aliases', async () => {
  await settingsManager.waitForInitialization();
  await geminiSettings.update({ apiKey: 'test-key', mediaEndpoints: [] });
  const fetcher = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    if (path === '/v1/models') return json({ data: entries.map(([id,,type]) => ({ id, supported_endpoint_types: [type] })) });
    if (path === '/api/pricing') {
      expect(new Headers(init?.headers).has('Authorization')).toBe(false);
      return json({ success: true, data: [...entries, ['public-only', '生图', 'gemini']].map(([model_name,tags,type]) =>
        ({ model_name, tags, supported_endpoint_types: [type] })), supported_endpoint: Object.fromEntries(
          Object.entries(endpoints).map(([key, path]) => [key, { path, method: 'POST' }])) });
    }
    if (path.endsWith(':generateContent')) return json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'AAAA' } }] } }] });
    if (path === '/v1/images/generations') return json({ data: [{ url: 'https://cdn.example/b.png' }] });
    if (path === '/v1/chat/completions') return json({ choices: [{ message: { content: '![output](https://cdn.example/c.png)' } }] });
    if (path === '/v1/videos') return json({ id: 'job', status: 'queued' });
    if (path === '/v1/video/generations') return json({ code: 'success', data: { task_id: 'job' } });
    if (path === '/v1/videos/job') return json({ id: 'job', status: 'completed', video_url: 'https://cdn.example/d.mp4' });
    if (path === '/v1/video/generations/job') return json({ code: 'success', data: { task_id: 'job', status: 'SUCCESS', result_url: 'https://cdn.example/g.mp4' } });
    throw new Error('Unexpected URL ' + url);
  });
  vi.stubGlobal('fetch', fetcher);
  const models = await runtimeModelDiscovery.discover('legacy-default', origin + '/v1', 'test-key', [], { selectAll: true });
  expect(models.map(m => m.id).sort()).toEqual(entries.map(([id]) => id).sort());
  expect(models.find(m => m.id === 'alias-e')?.type).toBe('text');
  for (const [id, , type] of entries.filter(([id]) => id !== 'alias-e')) {
    const capability = ['alias-d', 'alias-f', 'alias-g'].includes(id) ? 'video' : 'image';
    const path = id === 'alias-f' ? '/v1/videos' : endpoints[type];
    const model = models.find(m => m.id === id)!;
    expect(model.type, id).toBe(capability);
    const plan = resolveInvocationPlanFromRoute(capability, { profileId: 'legacy-default', modelId: id });
    expect(plan?.binding.submitPath, id).toBe(path);
    const config: AiConfig = { ...defaultConfig, model: 'local::' + id,
      channels: [{ id: 'local', name: 'OpenFox', apiFormat: 'openai', baseUrl: origin + '/v1', apiKey: 'test-key', models: [{ name: id, capability }] }] };
    if (capability === 'video') {
      const task = await createVideoGenerationTask(config, 'clip');
      expect(task.id).toBe('job');
      if (id === 'alias-g') expect(task.protocol).toBe('openfox-video-generations');
    } else {
      const images = await requestGeneration(config, 'draw');
      expect(images).toHaveLength(1);
      if (type === 'openai') {
        expect(images[0].dataUrl).toBe('https://cdn.example/c.png');
        expect(JSON.parse(fetcher.mock.lastCall![1]!.body as string)).toMatchObject({ model: id, messages: [{ role: 'user' }] });
      }
    }
    expect(fetcher.mock.lastCall![0]).toBe(origin + path.replace('{model}', id));
    const start = fetcher.mock.calls.length;
    const native = await generateNative({ channelId: 'opentu-native-legacy-default', model: id, capability, prompt: 'test', images: [] }, new AbortController().signal);
    expect(native.urls).toHaveLength(1);
    const nativePaths = fetcher.mock.calls.slice(start).map(([url]) => new URL(String(url)).pathname);
    const submitPath = path.replace('{model}', id);
    expect(nativePaths).toEqual(capability === 'video' ? [submitPath, submitPath + '/job'] : [submitPath]);
  }
  const ref = { profileId: 'legacy-default', modelId: 'alias-a' };
  await geminiSettings.update({ mediaEndpoints: [{ modelId: ref.modelId, endpoint: '/v1/images/generations' }] });
  expect(resolveInvocationPlanFromRoute('image', ref)?.binding.submitPath).toBe('/v1/images/generations');
  await geminiSettings.update({ mediaEndpoints: [] });
  expect(resolveInvocationPlanFromRoute('image', ref)?.binding.submitPath).toBe(endpoints.gemini);
  fetcher.mockImplementation(async url => String(url).endsWith('/v1/models')
    ? json({ data: [{ id: ref.modelId }] }) : new Response('', { status: 503 }));
  const retained = await runtimeModelDiscovery.discover(ref.profileId, origin + '/v1', 'test-key', [], { selectAll: true });
  expect(retained.map(model => model.id)).toEqual([ref.modelId]);
  expect(resolveInvocationPlanFromRoute('image', ref)?.binding.submitPath).toBe(endpoints.gemini);
});

it('uses the correct Gemini image protocol for discovered models and older catalogs', async () => {
  await settingsManager.waitForInitialization();
  const preview = 'gemini-3.1-flash-image-preview';
  const chatAlias = 'nano-banana-2';
  const legacyPro = 'gemini-3-pro-image';
  const original = geminiSettings.get();
  await geminiSettings.update({ baseUrl: origin + '/v1', apiKey: 'test-key', imageModelName: chatAlias, mediaEndpoints: [] });
  const modelsResponse = {
    data: [
      { id: preview, category: 'image', supported_endpoint_types: [] },
      { id: chatAlias, supported_endpoint_types: ['openai'] },
      { id: legacyPro },
    ],
  };
  const fetcher = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    if (path === '/v1/models') return json(modelsResponse);
    if (path === '/api/pricing') return json({
      success: true,
      data: [{ model_name: preview, supported_endpoint_types: ['image-generation', 'openai', 'gemini'] }],
      supported_endpoint: endpoints,
    });
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer test-key');
    const body = JSON.parse(init?.body as string);
    if (path === '/v1/chat/completions') {
      expect(body).toMatchObject({ model: chatAlias, messages: [{ role: 'user' }] });
      return json({ choices: [{ message: { content: '![output](https://cdn.example/c.png)' } }] });
    }
    expect([preview, legacyPro].map((model) => endpoints.gemini.replace('{model}', model))).toContain(path);
    expect(body).toMatchObject({ contents: [{ role: 'user' }], generationConfig: { responseModalities: ['IMAGE'] } });
    return json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'AAAA' } }] } }] });
  });
  vi.stubGlobal('fetch', fetcher);
  try {
    const models = await runtimeModelDiscovery.discover('legacy-default', origin + '/v1', 'test-key', [], { selectAll: true });
    expect(models.find((model) => model.id === preview)?.supportedEndpointTypes).toEqual([
      endpoints['image-generation'], endpoints.openai, endpoints.gemini,
    ]);
    for (const [id, endpoint, result] of [
      [preview, endpoints.gemini, 'data:image/png;base64,AAAA'],
      [chatAlias, endpoints.openai, 'https://cdn.example/c.png'],
      [legacyPro, endpoints.gemini, 'data:image/png;base64,AAAA'],
    ]) {
      const ref = { profileId: 'legacy-default', modelId: id };
      const submitUrl = origin + endpoint.replace('{model}', id);
      expect(resolveInvocationPlanFromRoute('image', ref)?.binding.submitPath).toBe(endpoint);
      const config: AiConfig = { ...defaultConfig, model: 'local::' + id,
        channels: [{ id: 'local', name: 'OpenFox', apiFormat: 'openai', baseUrl: origin + '/v1',
          apiKey: 'test-key', models: [{ name: id, capability: 'image' }] }] };
      const start = fetcher.mock.calls.length;
      const images = await requestGeneration(config, 'draw');
      expect(images.map((image) => image.dataUrl)).toEqual([result]);
      const native = await generateNative({
        channelId: 'opentu-native-legacy-default', model: id, capability: 'image', prompt: 'draw', images: [],
      }, new AbortController().signal);
      expect(native.urls).toEqual([result]);
      expect(fetcher.mock.calls.slice(start).map(([url]) => url)).toEqual([submitUrl, submitUrl]);
    }
    const ref = { profileId: 'legacy-default', modelId: preview };
    await geminiSettings.update({ mediaEndpoints: [{ modelId: preview, endpoint: '/v1/images/generations' }] });
    expect(resolveInvocationPlanFromRoute('image', ref)?.binding).toMatchObject({
      submitPath: '/v1/images/generations', source: 'manual',
    });
  } finally {
    await geminiSettings.update(original);
  }
});
