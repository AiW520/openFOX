import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateImageSync } from '../media-api/image-api';
import { generateVideo, submitVideoTask } from '../media-api/video-api';
import { gptImageAdapter } from '../model-adapters/gpt-image-adapter';
import { GPT_IMAGE_EDIT_REQUEST_SCHEMAS } from '../model-adapters/image-request-schemas';
import { planInvocation } from '../provider-routing/invocation-planner';
import { inferBindingsForProviderModel } from '../provider-routing/binding-inference';
import { getStaticModelConfig, ModelVendor } from '../../constants/model-config';
import { NANO_BANANA_3_MODEL_ID } from '../../constants/nano-banana';
import { unifiedCacheService } from '../unified-cache-service';
import type { ProviderProfileSnapshot } from '../provider-routing/types';

const sub2Profile: ProviderProfileSnapshot = {
  id: 'sub2',
  name: 'Sub2',
  providerType: 'openai-compatible',
  baseUrl: 'https://sub-fox.aiw520.com/v1',
  apiKey: 'sub2-key',
  authType: 'bearer',
};

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
const imageModel = getStaticModelConfig('gpt-image-2')!;
const videoModel = getStaticModelConfig('muse-video')!;
afterEach(() => vi.restoreAllMocks());

function imagePlan(edit: boolean) {
  return planInvocation({
    getProviderProfile: () => sub2Profile,
    getModelBindings: () => inferBindingsForProviderModel(sub2Profile, imageModel),
  }, {
    operation: 'image',
    modelRef: { profileId: sub2Profile.id, modelId: imageModel.id },
    preferredRequestSchema: edit ? GPT_IMAGE_EDIT_REQUEST_SCHEMAS : undefined,
  });
}

describe('Sub2 provider routing', () => {
  it('routes Sub2 Nano Banana through the Gemini generateContent API', () => {
    const model = getStaticModelConfig(NANO_BANANA_3_MODEL_ID)!;
    const bindings = inferBindingsForProviderModel(sub2Profile, model);
    expect(bindings[0]).toMatchObject({
      protocol: 'google.generateContent',
      requestSchema: 'google.generate-content.image-inline',
      submitPath: '/v1beta/models/{model}:generateContent',
      metadata: { image: { maxImageCount: 14 } },
    });
  });

  it('keeps text and image models on OpenAI-compatible paths', () => {
    const text = inferBindingsForProviderModel(sub2Profile, {
      id: 'gpt-5.5',
      label: 'GPT',
      type: 'text',
      vendor: ModelVendor.GPT,
    });
    const image = inferBindingsForProviderModel(sub2Profile, imageModel);

    expect(text).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          protocol: 'openai.chat.completions',
          submitPath: '/chat/completions',
        }),
      ])
    );
    expect(image).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          protocol: 'openai.images.generations',
          requestSchema: 'openai.image.gpt-generation-json',
          submitPath: '/images/generations',
        }),
        expect.objectContaining({
          protocol: 'openai.images.edits',
          requestSchema: 'openai.image.gpt-edit-form',
          submitPath: '/images/edits',
        }),
      ])
    );
  });

  it('uses Gemini only for Sub2 Gemini models and keeps GPT on OpenAI-compatible routes', () => {
    const geminiImage = inferBindingsForProviderModel(sub2Profile, getStaticModelConfig('gemini-3.1-flash-image')!);
    const geminiText = inferBindingsForProviderModel(sub2Profile, {
      id: 'gemini-3.1-pro-preview', label: 'Gemini', type: 'text', vendor: ModelVendor.GEMINI,
    });
    expect(geminiImage[0]?.protocol).toBe('google.generateContent');
    expect(geminiText[0]).toMatchObject({ protocol: 'google.generateContent', submitPath: '/v1beta/models/{model}:generateContent' });
    expect(inferBindingsForProviderModel(sub2Profile, {
      id: 'gpt-5.5', label: 'GPT', type: 'text', vendor: ModelVendor.GPT,
    })[0]?.protocol).toBe('openai.chat.completions');
  });

  it('respects explicit basic compatibility and leaves unrelated hosts alone', () => {
    for (const profile of [
      { ...sub2Profile, imageApiCompatibility: 'openai-compatible-basic' as const },
      { ...sub2Profile, baseUrl: 'https://sub-fox.aiw520.com.example.org/v1' },
    ]) {
      expect(inferBindingsForProviderModel(profile, imageModel).map(b => b.requestSchema))
        .toEqual(['openai.image.basic-json']);
    }
  });

  it('submits GPT Image edits with files and a mask, and decodes b64_json', async () => {
    const { provider, binding } = imagePlan(true);
    expect(binding.requestSchema).toBe('openai.image.gpt-edit-form');
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        { data: [{ b64_json: png, width: 1, height: 1 }] },
        { headers: { 'Content-Length': String(65 * 1024 * 1024) } }
      )
    );
    const input = 'data:image/png;base64,' + png;
    const result = await gptImageAdapter.generateImage(
      { ...provider, binding, fetcher },
      { prompt: 'edit', referenceImages: [input, input], maskImage: input }
    );
    expect(result.url).toBe(input);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe(sub2Profile.baseUrl + '/images/edits');
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer ' + sub2Profile.apiKey });
    const form = init?.body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect(form.get('model')).toBe(imageModel.id);
    expect(form.getAll('image[]')).toHaveLength(2);
    expect(form.get('image[]')).toBeInstanceOf(Blob);
    expect(form.get('mask')).toBeInstanceOf(Blob);
  });

  it('submits Muse video as Sub2 JSON and polls request_id to done', async () => {
    const binding = inferBindingsForProviderModel(
      sub2Profile,
      videoModel
    ).find((candidate) => candidate.requestSchema === 'sub2.muse-video.json');
    expect(binding).toBeDefined();

    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({ request_id: 'muse-task-1' }, { status: 200 })
      )
      .mockResolvedValueOnce(Response.json({ status: 'pending' }))
      .mockResolvedValueOnce(
        Response.json(
          {
            request_id: 'muse-task-1',
            status: 'done',
            video: { url: 'https://cdn.example.test/muse.mp4' },
          },
          { status: 200 }
        )
      );

    const result = await generateVideo(
      {
        model: 'muse-video',
        prompt: 'camera moves over the sea',
        duration: '5',
        size: '720x1280',
        referenceImages: [
          'data:image/png;base64,first',
          'data:image/png;base64,reference',
        ],
      },
      {
        apiKey: 'sub2-key',
        baseUrl: sub2Profile.baseUrl,
        authType: 'bearer',
        defaultModel: 'muse-video',
        binding,
        fetchImpl,
      },
      { interval: 0 }
    );

    expect(result.url).toBe('https://cdn.example.test/muse.mp4');
    expect(String(fetchImpl.mock.calls[0]?.[0])).toBe(
      'https://sub-fox.aiw520.com/v1/videos/generations'
    );
    expect(JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body))).toEqual({
      model: 'muse-video',
      prompt: 'camera moves over the sea',
      duration: 5,
      aspect_ratio: '9:16',
      image: { url: 'data:image/png;base64,first' },
      reference_images: [{ url: 'data:image/png;base64,reference' }],
    });
    expect(String(fetchImpl.mock.calls[1]?.[0])).toBe(
      'https://sub-fox.aiw520.com/v1/videos/muse-task-1'
    );
    expect(fetchImpl.mock.calls[2][0]).toBe(fetchImpl.mock.calls[1][0]);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it.each(['expired', 'failed', 'error'])('stops polling on Muse %s', async status => {
    const [binding] = inferBindingsForProviderModel(sub2Profile, videoModel);
    const fetchImpl = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ request_id: 'terminal' }))
      .mockResolvedValueOnce(Response.json({ status, error: status === 'expired' ? undefined : { message: 'rejected' } }));
    await expect(generateVideo(
      { model: videoModel.id, prompt: 'pan' },
      { ...sub2Profile, defaultModel: videoModel.id, binding, fetchImpl },
      { interval: 0 }
    )).rejects.toThrow(status === 'expired' ? /过期/ : /rejected/);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('downloads Muse content when done has no inline video URL', async () => {
    const binding = inferBindingsForProviderModel(sub2Profile, videoModel).find(
      (candidate) => candidate.requestSchema === 'sub2.muse-video.json'
    );
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ request_id: 'muse-task-content' }))
      .mockResolvedValueOnce(
        Response.json({ request_id: 'muse-task-content', status: 'done' })
      )
      .mockResolvedValueOnce(
        new Response(new Blob(['video'], { type: 'video/mp4' }), { status: 200 })
      );
    vi.spyOn(unifiedCacheService, 'cacheMediaFromBlob').mockImplementation(
      async (url) => url
    );

    const result = await generateVideo(
      { model: 'muse-video', prompt: 'camera pan' },
      {
        apiKey: sub2Profile.apiKey,
        baseUrl: sub2Profile.baseUrl,
        authType: 'bearer',
        defaultModel: 'muse-video',
        binding,
        fetchImpl,
      },
      { interval: 0 }
    );

    expect(result.url).toContain('/__aitu_cache__/video/muse-task-content.mp4');
    expect(String(fetchImpl.mock.calls[2]?.[0])).toBe(
      'https://sub-fox.aiw520.com/v1/videos/muse-task-content/content'
    );
  });

  it('sends GPT Image text prompts as JSON and keeps the output URL', async () => {
    const { provider, binding } = imagePlan(false);
    expect(binding.requestSchema).toBe('openai.image.gpt-generation-json');
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({ data: [{ url: 'https://cdn.example.test/image.png', size: '1024x1024' }] })
    );
    const result = await gptImageAdapter.generateImage(
      { ...provider, binding, fetcher },
      { prompt: 'a red fox in snow', size: '1:1' }
    );

    expect(result.url).toBe('https://cdn.example.test/image.png');
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe(sub2Profile.baseUrl + '/images/generations');
    expect(init?.headers).toMatchObject({ 'Content-Type': 'application/json' });
    expect(JSON.parse(String(init?.body))).toMatchObject({
      model: 'gpt-image-2',
      prompt: 'a red fox in snow',
      size: '1024x1024',
    });
  });

  it('keeps Sub2 Muse Image on the OpenAI-compatible generation path', async () => {
    const model = { id: 'muse-image-2.0', label: 'Muse Image', type: 'image' as const };
    const binding = inferBindingsForProviderModel(sub2Profile, model)[0];
    expect(binding).toMatchObject({
      protocol: 'openai.images.generations',
      requestSchema: 'openai.image.basic-json',
      submitPath: '/images/generations',
    });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({ data: [{ url: 'https://cdn.example.test/muse-image.png', width: 1, height: 1 }] })
    );
    const result = await generateImageSync(
      { model: model.id, prompt: 'a glass fox' },
      { ...sub2Profile, binding, fetchImpl: fetcher }
    );
    expect(result.url).toBe('https://cdn.example.test/muse-image.png');
    expect(String(fetcher.mock.calls[0]?.[0])).toBe(
      'https://sub-fox.aiw520.com/v1/images/generations'
    );
  });

  it('rejects more than four Muse images before submission', async () => {
    const [binding] = inferBindingsForProviderModel(sub2Profile, videoModel);
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(submitVideoTask(
      { model: videoModel.id, prompt: 'pan', referenceImages: Array(5).fill('https://example.test/a.png') },
      { ...sub2Profile, defaultModel: videoModel.id, binding, fetchImpl }
    )).rejects.toThrow(/4/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
