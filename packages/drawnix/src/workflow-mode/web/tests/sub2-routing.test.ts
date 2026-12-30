import { planImageRequests } from '../../../services/image-request-plan';
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { unifiedCacheService } from '../../../services/unified-cache-service';
import { runtimeModelDiscovery } from '../../../utils/runtime-model-discovery';
import { settingsManager, providerProfilesSettings } from '../../../utils/settings-manager';
import { readNativeModels } from '../../host/native-models';
import { generateNative } from '../../host/native-generation';
import { localModelContract } from '../../host/local-model-contract';
import { localVideoContract } from '../../host/local-video-contract';
import { requestLocalModelImage } from '../src/services/api/local-model';
import { requestImageQuestion } from '../src/services/api/image';
import { createVideoGenerationTask, pollVideoGenerationTask } from '../src/services/api/video';
import { defaultConfig, encodeChannelModel, modelOptionName, resolveModelRequestConfig, type AiConfig } from '../src/stores/use-config-store';
import { nativeImageCount, imageRequestConfig, setNativeParameterValue } from '../src/integration/native-parameters';

const baseUrl = 'https://sub-fox.aiw520.com/v1';
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';

function configFor(model: string, capability: 'image' | 'video' | 'text'): AiConfig {
  const selected = encodeChannelModel('sub2', model);
  return {
    ...defaultConfig,
    model: selected,
    imageModel: selected,
    videoModel: selected,
    channels: [{
      id: 'openfox',
      name: 'OpenFox',
      baseUrl: 'https://api.aiw520.com/v1',
      apiKey: 'openfox-key',
      apiFormat: 'openai',
      models: [{ name: model, capability }],
    }, {
      id: 'sub2',
      name: 'Sub2',
      baseUrl,
      apiKey: 'sub2-key',
      apiFormat: 'openai',
      models: [{ name: model, capability }],
    }],
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Sub2 workflow routing', () => {
  it('streams Sub2 Gemini text through v1beta with Bearer authentication', async () => {
    const payload = { candidates: [{ content: { parts: [{ text: 'Gemini reply' }] }, finishReason: 'STOP' }] };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(
      'data: ' + JSON.stringify(payload) + '\n\n',
      { headers: { 'content-type': 'text/event-stream' } }
    ));
    vi.stubGlobal('fetch', fetcher);
    const config = configFor('gemini-3.1-pro-preview', 'text');
    const reply = await requestImageQuestion(config, [{ role: 'user', content: 'Hello' }], vi.fn());
    expect(reply).toBe('Gemini reply');
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe('https://sub-fox.aiw520.com/v1beta/models/gemini-3.1-pro-preview:streamGenerateContent?alt=sse');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer sub2-key');
    expect(new Headers(init?.headers).has('x-goog-api-key')).toBe(false);
  });

  it('selects Gemini request format only for Sub2 Gemini models', () => {
    const config = configFor('gemini-nano-banana-3', 'image');
    expect(resolveModelRequestConfig(config, config.model, 'image')).toMatchObject({
      baseUrl, apiKey: 'sub2-key', apiFormat: 'gemini',
    });
    const gpt = configFor('gpt-image-2', 'image');
    expect(resolveModelRequestConfig(gpt, gpt.model, 'image')).toMatchObject({
      baseUrl, apiKey: 'sub2-key', apiFormat: 'openai',
    });
  });

  it.each([false, true])('routes Sub2 Nano Banana 3 generation/edit=%s through Gemini and preserves 8K', async edit => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: png.split(',')[1] } }] } }],
    }));
    vi.stubGlobal('fetch', fetcher);
    const config = configFor('gemini-nano-banana-3', 'image');
    config.nativeParams = setNativeParameterValue(config, config.model, 'image', 'imageSize', '8K');
    config.nativeParams = setNativeParameterValue(config, config.model, 'image', 'size', '9x16');
    expect(await requestLocalModelImage(config, 'a fox', edit ? [png] : [])).toEqual([png]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe('https://sub-fox.aiw520.com/v1beta/models/gemini-nano-banana-3:generateContent');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer sub2-key');
    expect(JSON.parse(String(init?.body))).toMatchObject({
      generationConfig: { responseModalities: ['IMAGE'], imageConfig: { imageSize: '8K', aspectRatio: '9:16' } },
    });
    const body = JSON.parse(String(init?.body));
    expect(body.contents[0].parts).toHaveLength(edit ? 2 : 1);
  });

  it.each([false, true])('submits one NB3 request and returns all parts (edit=%s)', async edit => {
    const config = configFor('gemini-nano-banana-3', 'image');
    config.nativeParams = setNativeParameterValue(config, config.model, 'image', 'n', 5);
    const count = nativeImageCount(config);
    expect(count).toBe(5);
    const plan = planImageRequests(modelOptionName(config.model), count!, 'a fox');
    const parts = ['YQ==', 'Yg==', 'Yw==', 'ZA==', 'ZQ=='].slice(0, edit ? 4 : 5)
      .map(data => ({ inlineData: { mimeType: 'image/png', data } }));
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ candidates: [{ content: { parts } }] },
      { headers: { 'Content-Length': String(300 * 1024 * 1024) } }));
    vi.stubGlobal('fetch', fetcher);
    const outputs = await Promise.all(plan.map(({n, prompt}) =>
      requestLocalModelImage(imageRequestConfig(config, n), prompt, edit ? [png] : [])));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(outputs.flat()).toEqual(parts.map(part => 'data:image/png;base64,' + part.inlineData.data));
    const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
    expect(body.contents[0].parts.some((part: { text?: string }) => part.text?.includes('5 张独立图片'))).toBe(true);
    expect(body).not.toHaveProperty('n');
    expect(body.generationConfig).not.toHaveProperty('candidateCount');
  });

  it('preserves single-image prompts and other models', () => {
    expect(planImageRequests('gemini-nano-banana-3', 1, 'a fox')).toEqual([{ n: 1, prompt: 'a fox' }]);
    expect(planImageRequests('other', 4, 'a fox')).toEqual(Array(4).fill({ n: 1, prompt: 'a fox' }));
  });

  it.each([false, true])('sends n=4 once for GPT 2.5 native or four single requests when split (edit=%s)', async edit => {
    const model = 'gpt-image-2.5-sunburst';
    const config = configFor(model, 'image');
    for (const native of [true, false]) {
      const fetcher = vi.fn<typeof fetch>(async (_url, init) => {
        const body = init?.body;
        const n = Number(body instanceof FormData ? body.get('n') : JSON.parse(String(body)).n);
        expect(n).toBe(native ? 4 : 1);
        return Response.json({ data: Array.from({ length: n }, () => ({ b64_json: png.split(',')[1], width: 1, height: 1 })) },
          { headers: { 'Content-Length': String((native ? 300 : 1) * 1024 * 1024) } });
      });
      vi.stubGlobal('fetch', fetcher);
      const results = await Promise.all(planImageRequests(model, 4, 'fox', native).map(({ n, prompt }) =>
        requestLocalModelImage(imageRequestConfig(config, n), prompt, edit ? [png] : [])));
      expect(fetcher).toHaveBeenCalledTimes(native ? 1 : 4);
      expect(results.flat()).toHaveLength(4);
    }
  });

  it('exposes GPT Image generation and edit contracts for Sub2', () => {
    const generation = localModelContract('gpt-image-2', 'image', 'openai', baseUrl, 'generation');
    const edit = localModelContract('gpt-image-2', 'image', 'openai', baseUrl, 'edit');
    expect(generation?.requestSchema).toBe('openai.image.gpt-generation-json');
    expect(generation?.binding?.submitPath).toBe('/images/generations');
    expect(edit?.requestSchema).toBe('openai.image.gpt-edit-form');
    expect(edit?.binding?.submitPath).toBe('/images/edits');
  });

  it('uses the Sub2 Muse binding in the workflow video contract and submit path', async () => {
    const contract = localVideoContract('muse-video', baseUrl);
    expect(contract?.requestSchema).toBe('sub2.muse-video.json');
    expect(contract?.referenceInputs?.images?.maxCount).toBe(4);

    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ request_id: 'workflow-muse-1' }))
      .mockResolvedValueOnce(Response.json({ status: 'pending' }))
      .mockResolvedValueOnce(Response.json({ status: 'done' }))
      .mockResolvedValueOnce(new Response(new Blob(['clip'], { type: 'video/mp4' })));
    vi.spyOn(unifiedCacheService, 'cacheMediaFromBlob').mockImplementation(async url => url);
    vi.stubGlobal('fetch', fetcher);
    const task = await createVideoGenerationTask(
      configFor('muse-video', 'video'),
      'a fox running through snow'
    );
    expect(task).toMatchObject({
      id: 'workflow-muse-1',
      protocol: 'sub2-muse-video',
      model: 'sub2::muse-video',
    });
    expect(String(fetcher.mock.calls[0]?.[0])).toBe(`${baseUrl}/videos/generations`);
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({
      model: 'muse-video',
      prompt: 'a fox running through snow',
      duration: 8,
      aspect_ratio: '16:9',
    });
    const config = { ...configFor('muse-video', 'video'), model: 'openfox::muse-video' };
    expect(await pollVideoGenerationTask(config, task)).toEqual({ status: 'pending' });
    expect(await pollVideoGenerationTask(config, task)).toMatchObject({
      status: 'completed', result: { url: expect.stringContaining('workflow-muse-1.mp4') },
    });
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      baseUrl + '/videos/generations', baseUrl + '/videos/workflow-muse-1',
      baseUrl + '/videos/workflow-muse-1', baseUrl + '/videos/workflow-muse-1/content',
    ]);
    for (const [, init] of fetcher.mock.calls) {
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer sub2-key');
    }
    await expect(pollVideoGenerationTask({ ...config, channels: config.channels.slice(0, 1) }, task))
      .rejects.toThrow(/Sub2/);
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it('sends workflow GPT Image generation to the selected Sub2 URL', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({ data: [{ b64_json: png.slice('data:image/png;base64,'.length), width: 1, height: 1 }] })
    );
    vi.stubGlobal('fetch', fetcher);
    const result = await requestLocalModelImage(
      configFor('gpt-image-2', 'image'),
      'a red fox',
      []
    );
    expect(result).toEqual([png]);
    expect(String(fetcher.mock.calls[0]?.[0])).toBe(`${baseUrl}/images/generations`);
    expect(new Headers(fetcher.mock.calls[0][1]?.headers).get('authorization')).toBe('Bearer sub2-key');
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).model).toBe('gpt-image-2');
  });

  it('sends workflow GPT Image edits as multipart to Sub2', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({ data: [{ b64_json: png.slice('data:image/png;base64,'.length), width: 1, height: 1 }] })
    );
    vi.stubGlobal('fetch', fetcher);
    await requestLocalModelImage(
      configFor('gpt-image-2', 'image'),
      'make it winter',
      [png]
    );
    expect(String(fetcher.mock.calls[0]?.[0])).toBe(`${baseUrl}/images/edits`);
    const body = fetcher.mock.calls[0]?.[1]?.body as FormData;
    expect(new Headers(fetcher.mock.calls[0][1]?.headers).get('authorization')).toBe('Bearer sub2-key');
    expect(body.get('model')).toBe('gpt-image-2');
    expect(body.get('image[]')).toBeInstanceOf(Blob);
  });

  it.each([false, true])('discovers and invokes the shared Sub2 catalog without copying its key into workflow channels (gateway=%s)', async gateway => {
    if (gateway) vi.stubGlobal('location', new URL('https://openfox.vip/'));
    const target = gateway ? 'https://openfox.vip/api/publisher/sub2/v1' : baseUrl;
    await settingsManager.waitForInitialization();
    const profiles = providerProfilesSettings.get();
    const profile = { ...profiles.find(item => item.baseUrl === baseUrl)!, apiKey: 'sub2-key' };
    const ids = ['gpt-5.5', 'gpt-image-2', 'muse-image-2.0', 'muse-video', 'gemini-nano-banana-3', 'gemini-3.1-pro-preview'];
    const gemini = target + 'beta/models/';
    const fetcher = vi.fn<typeof fetch>(async url => {
      if (url === gemini + ids[4] + ':generateContent') {
        return Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: png.split(',')[1] } }] } }] },
          { headers: { 'Content-Length': String(256 * 1024 * 1024) } });
      }
      if (url === gemini + ids[5] + ':generateContent') {
        return Response.json({ candidates: [{ content: { parts: [{ text: 'Gemini reply' }] } }] });
      }
      switch (String(url).slice(target.length)) {
        case '/models': return Response.json({ data: ids.map(id => ({ id, object: 'model' })) });
        case '/chat/completions': return Response.json({ choices: [{ message: { content: 'Hello' } }] });
        case '/images/generations':
        case '/images/edits': return Response.json({ data: [{ url: 'https://cdn.example.test/image.png', width: 1, height: 1 }] });
        case '/videos/generations': return Response.json({ request_id: 'test-video' });
        case '/videos/test-video': return Response.json({ status: 'done', video: { url: 'https://cdn.example.test/test.mp4' } });
        default: throw new Error('Unexpected API endpoint');
      }
    });
    vi.stubGlobal('fetch', fetcher);
    await providerProfilesSettings.update(profiles.map(item => item.id === profile.id ? profile : item));
    const models = await runtimeModelDiscovery.discover(profile.id, baseUrl, profile.apiKey, [], { selectAll: true });
    expect(Object.fromEntries(models.map(m => [m.id, m.type]))).toEqual({
      'gpt-5.5': 'text', 'gpt-image-2': 'image', 'muse-image-2.0': 'image', 'muse-video': 'video',
      'gemini-nano-banana-3': 'image', 'gemini-3.1-pro-preview': 'text',
    });
    const catalog = await readNativeModels();
    const channel = catalog.channels.find(item => item.opentuProfileId === profile.id)!;
    expect(channel.apiKey).toBe('');
    const invoke = (capability: 'image' | 'video' | 'text', model: string, images: string[] = []) =>
      generateNative({ channelId: channel.id, model, capability, prompt: 'a fox', images }, new AbortController().signal);
    expect((await invoke('text', ids[0])).text).toBe('Hello');
    for (const id of ids.slice(1, 3)) {
      expect((await invoke('image', id)).urls).toEqual(['https://cdn.example.test/image.png']);
      expect(JSON.parse(String(fetcher.mock.lastCall?.[1]?.body)).model).toBe(id);
    }
    await invoke('image', ids[1], [png]);
    expect((fetcher.mock.lastCall?.[1]?.body as FormData).get('image[]')).toBeInstanceOf(Blob);
    expect((await invoke('video', ids[3], [png])).urls).toEqual(['https://cdn.example.test/test.mp4']);
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      '/models', '/chat/completions', '/images/generations', '/images/generations',
      '/images/edits', '/videos/generations', '/videos/test-video',
    ].map(path => target + path));
    expect((await generateNative({
      channelId: channel.id, model: ids[4], capability: 'image', prompt: 'a fox',
      images: [], params: { imageSize: '8K', size: '9x16' },
    }, new AbortController().signal)).urls).toEqual([png]);
    expect(JSON.parse(String(fetcher.mock.lastCall?.[1]?.body)).generationConfig.imageConfig)
      .toEqual({ imageSize: '8K', aspectRatio: '9:16' });
    expect((await invoke('text', ids[5])).text).toBe('Gemini reply');
    for (const [, init] of fetcher.mock.calls) {
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer sub2-key');
    }
  }, 15000);
});
