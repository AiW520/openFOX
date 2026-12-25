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
import { createVideoGenerationTask, pollVideoGenerationTask } from '../src/services/api/video';
import { defaultConfig, encodeChannelModel, type AiConfig } from '../src/stores/use-config-store';

const baseUrl = 'https://sub-fox.aiw520.com/v1';
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';

function configFor(model: string, capability: 'image' | 'video'): AiConfig {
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

  it('discovers and invokes the shared Sub2 catalog without copying its key into workflow channels', async () => {
    await settingsManager.waitForInitialization();
    const profiles = providerProfilesSettings.get();
    const profile = {
      ...profiles[0], id: 'sub2', name: 'Sub2', baseUrl, apiKey: 'sub2-key',
      enabled: true, providerType: 'openai-compatible' as const, authType: 'bearer' as const,
    };
    const ids = ['gpt-5.5', 'gpt-image-2', 'muse-image-2.0', 'muse-video'];
    const fetcher = vi.fn<typeof fetch>(async url => {
      switch (String(url).slice(baseUrl.length)) {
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
    await providerProfilesSettings.update([...profiles, profile]);
    const models = await runtimeModelDiscovery.discover(profile.id, baseUrl, profile.apiKey, [], { selectAll: true });
    expect(Object.fromEntries(models.map(m => [m.id, m.type]))).toEqual({
      'gpt-5.5': 'text', 'gpt-image-2': 'image', 'muse-image-2.0': 'image', 'muse-video': 'video',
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
    ].map(path => baseUrl + path));
    for (const [, init] of fetcher.mock.calls) {
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer sub2-key');
    }
  }, 15000);
});
