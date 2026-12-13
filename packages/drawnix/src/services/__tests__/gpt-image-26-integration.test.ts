import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_IMAGE_MODEL_ID,
  getCompatibleParams,
  getStaticModelConfig,
  isGPTImage2ModelId,
  isGPTImage25ModelId,
  isGPTImage26ModelId,
} from '../../constants/model-config';
import {
  buildGPTImageEditFormData,
  gptImageAdapter,
  parseGPTImageResponse,
} from '../model-adapters/gpt-image-adapter';
import {
  buildTuziGPTImageRequestBody,
  buildTuziGPTImageEditFormData,
  getTuziGPTImageRequestPath,
  tuziGPTImageAdapter,
} from '../model-adapters/tuzi-gpt-image-adapter';
import { inferBindingsForProviderModel } from '../provider-routing';
import type { ImageGenerationRequest } from '../model-adapters/types';
import { normalizeGPTImage26Request } from '../model-adapters/gpt-image-26-request';

const model = 'gpt-image-2.6-1k';
const gif = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
const svg = btoa(
  '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><circle r="10"/></svg>'
);
const staleRequest: ImageGenerationRequest = {
  model,
  prompt: '小猫挥手',
  size: '4096x4096',
  background: 'transparent',
  outputFormat: 'jpeg',
  outputCompression: 40,
  inputFidelity: 'high',
  params: {
    gpt_image_26_output: 'auto',
    size: '4096x4096',
    resolution: '4k',
    quality: 'max',
    n: 4,
    output_format: 'png',
    response_format: 'url',
    background: 'opaque',
    moderation: 'low',
    user: 'old-setting',
    thinking: 'high',
  },
};

describe.each(['gpt-image-2.6', 'gpt-image-2.6-1k', 'gpt-image-2.6-flare', 'gpt-image-2.6-sunburst'])(
  'GPT Image 2.6 integration: %s', (model) => {
  const staleRequestForModel = { ...staleRequest, model };
  const sentPrompt = `${staleRequest.prompt}\n生成 GIF 图`;
  const staleEditRequestForModel = {
    ...staleRequestForModel,
    outputFormat: undefined,
    params: { ...staleRequest.params, gpt_image_26_output: 'auto', output_format: undefined },
  };


  it('keeps the chosen provider while aligning a stale model reference with the binding', () => {
    expect(
      normalizeGPTImage26Request(
        {
          ...staleRequestForModel,
          modelRef: {
            profileId: 'selected-provider',
            modelId: 'gpt-image-2.5',
          },
        },
        model
      ).modelRef
    ).toEqual({ profileId: 'selected-provider', modelId: model });
  });

  it('sends reference-guided GIF requests to multipart edits', async () => {
    const modelId = model;
    for (const adapter of [gptImageAdapter, tuziGPTImageAdapter]) {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(
        JSON.stringify({ data: [{ b64_json: gif, width: 437, height: 389 }] }),
        { status: 200 }
      ));
      const result = await adapter.generateImage({
        baseUrl: 'https://api.tu-zi.com/v1', fetcher,
      }, {
        model: modelId,
        prompt: '生成 GIF 图，让主体挥手，背景不变',
        referenceImages: [png],
        size: 'auto',
        outputFormat: 'jpeg',
        outputCompression: 40,
        params: {
          gpt_image_26_output: 'auto',
          output_format: 'png',
          response_format: 'url',
          frame_count: 5,
        },
      });
      expect(fetcher).toHaveBeenCalledOnce();
      expect(fetcher.mock.calls[0][0]).toContain('/images/edits');
      const form = fetcher.mock.calls[0][1]?.body as FormData;
      expect(form).toBeInstanceOf(FormData);
      expect(form.get('model')).toBe(modelId);
      expect(form.has('output_format')).toBe(false);
      expect(form.get('response_format')).toBe('url');
      expect(form.get('image[]')).toBeInstanceOf(Blob);
      expect(form.has('mask')).toBe(false);
      expect(form.has('output_compression')).toBe(false);
      expect(form.has('frame_count')).toBe(false);
      expect(result).toMatchObject({ format: 'gif', width: 437, height: 389 });
    }
  });

  it('keeps ordinary Tuzi reference edits on the existing JSON route', () => {
    const request = { model, prompt: '调整颜色', referenceImages: [png] };
    expect(getTuziGPTImageRequestPath(request)).toBe('/images/generations');
    expect(buildTuziGPTImageRequestBody(request).image).toEqual([png]);
    expect(normalizeGPTImage26Request(request).params?.output_format).toBeUndefined();
    expect(getTuziGPTImageRequestPath({ model, prompt: '生成 GIF 图' })).toBe('/images/generations');
    expect(getTuziGPTImageRequestPath({ model, prompt: '循环播放', referenceImages: [png] })).toBe('/images/edits');
    expect(getTuziGPTImageRequestPath({ model: 'gpt-image-2.5', prompt: '生成 GIF 图', referenceImages: [png] })).toBe('/images/generations');
  });

  it('does not interpret English words containing gif as animation intent', () => {
    const request = { model, prompt: 'A gift box with a gifted painter', referenceImages: [png] };
    expect(getTuziGPTImageRequestPath(request)).toBe('/images/generations');
    expect(normalizeGPTImage26Request(request).params).not.toHaveProperty('gpt_image_26_output');
    expect(getTuziGPTImageRequestPath({ ...request, prompt: 'Create an animated GIF.' })).toBe('/images/edits');
  });

  it('preserves explicit SVG reference restrictions when the prompt mentions GIF', () => {
    const request = { model, prompt: 'Convert this GIF into SVG', referenceImages: [png],
      params: { output_format: 'svg' },
    };
    expect(getTuziGPTImageRequestPath(request)).toBe('/images/generations');
    expect(() => normalizeGPTImage26Request(request)).toThrow();
    // The dedicated output selector takes precedence over a stale format field.
    expect(getTuziGPTImageRequestPath({ ...request, params: {
      output_format: 'svg', gpt_image_26_output: model === 'gpt-image-2.6-1k' ? 'gif' : 'gif_official',
    } })).toBe('/images/edits');
  });

  it('rejects explicit GIF output for a reference edit before any request is sent', async () => {
    const request = { model, prompt: 'Wave once', referenceImages: [png], params: { output_format: 'gif' } };
    for (const build of [buildGPTImageEditFormData, buildTuziGPTImageEditFormData]) {
      await expect(build(request)).rejects.toThrow('尚未验证');
    }
  });
  it('registers the channel model without changing the default', () => {
    expect(getStaticModelConfig(model)).toMatchObject({
      id: model,
      label: model,
      shortCode: {
        'gpt-image-2.6': 'gpt26',
        'gpt-image-2.6-1k': 'gpt261k',
        'gpt-image-2.6-flare': 'gpt26f',
        'gpt-image-2.6-sunburst': 'gpt26s',
      }[model],
      type: 'image',
      vendor: 'GPT',
    });
    expect(DEFAULT_IMAGE_MODEL_ID).toBe('gpt-image-2.5-sunburst');
    expect(getCompatibleParams(model).map(parameter => parameter.id)).toEqual(['response_format']);
    expect(isGPTImage26ModelId(` ${model.toUpperCase()} `)).toBe(true);
    expect(isGPTImage2ModelId(model)).toBe(false);
    expect(isGPTImage25ModelId(model)).toBe(false);
    for (const unavailable of [
      'gpt-image-2.6-exact',
      'gpt-image-2.6-unknown',
    ]) {
      expect(getStaticModelConfig(unavailable)).toBeUndefined();
      expect(isGPTImage26ModelId(unavailable)).toBe(false);
      expect(isGPTImage2ModelId(unavailable)).toBe(false);
    }
  });

  it('ignores stale output and size controls in masked edits without submitting the request', async () => {
    const request = { ...staleEditRequestForModel, referenceImages: [png], maskImage: png };
    await expect(buildGPTImageEditFormData(request)).rejects.toThrow('尚未验证遮罩编辑');
    const form = await buildTuziGPTImageEditFormData(request);
    expect(form.get('model')).toBe(model);
    expect(form.get('image[]')).toBeInstanceOf(Blob);
    expect(form.get('mask')).toBeInstanceOf(Blob);
    expect(form.get('size')).toBe('auto');
    expect(form.has('quality')).toBe(false);
    expect(form.has('output_format')).toBe(false);
  });

  it('normalizes against the binding model and keeps references for Tuzi edits', () => {
    expect(
      buildTuziGPTImageRequestBody(
        {
          ...staleEditRequestForModel,
          model: 'gpt-image-2.5',
          referenceImages: ['https://example.com/source.png'],
        },
        model
      )
    ).toEqual({
      model,
      prompt: staleRequest.prompt,
      size: 'auto',
      n: 4,
      response_format: 'url',
      image: ['https://example.com/source.png'],
    });
  });

  it('keeps references in multipart edits without inherited quality/output fields', async () => {
    const form = await buildGPTImageEditFormData({
      ...staleEditRequestForModel,
      referenceImages: [`data:image/gif;base64,${gif}`],
    });
    expect([...form.keys()].sort()).toEqual(['image[]', 'model', 'n', 'prompt', 'response_format']);
    expect(form.get('model')).toBe(model);
    expect(form.get('response_format')).toBe('url');
    expect((form.get('image[]') as File).type).toBe('image/gif');
  });

  it.each(['auto', 'openai-gpt-image'] as const)(
    'retains provider/model identities when inferring %s routes',
    (compatibility) => {
      const bindings = inferBindingsForProviderModel(
        {
          id: 'selected-openfox',
          name: 'Selected provider',
          providerType: 'openai-compatible',
          baseUrl: 'https://api.aiw520.com/v1',
          mediaEndpoints: [{ modelId: model, endpoint: '/v1/images/generations' }],
          apiKey: 'test-key',
          authType: 'bearer',
          imageApiCompatibility: compatibility,
        },
        getStaticModelConfig(model)!
      );
      expect(bindings).toHaveLength(2);
      expect(
        bindings.every(
          (binding) =>
            binding.modelId === model && binding.profileId === 'selected-openfox'
        )
      ).toBe(true);
      expect(bindings[0].requestSchema).toBe(
        'openai.image.gpt-generation-json'
      );
    }
  );

  it.each([
    ['gif', gif, 'image/gif'],
    ['svg', svg, 'image/svg+xml'],
  ])(
    'preserves %s bytes in both primary and batch results despite PNG format hints',
    (format, encoded, mime) => {
      const result = parseGPTImageResponse({
        output_format: 'png',
        data: [{ b64_json: encoded, width: 80, height: 40 }],
      });
      expect(result).toMatchObject({
        url: `data:${mime};base64,${encoded}`,
        urls: [`data:${mime};base64,${encoded}`],
        format,
        width: 80,
        height: 40,
      });
      expect(
        parseGPTImageResponse({
          data: [{ b64_json: `data:image/png;base64,${encoded}` }],
        }).format
      ).toBe(format);
    }
  );

  it.each([
    'sandbox:/mnt/data/result.svg',
    '[下载图片](sandbox:/mnt/data/result.svg)',
    'javascript:alert(1)',
    'data:text/html;base64,PHNjcmlwdD4=',
    'not an image',
    'data:image/png;base64,bm90YW5pbWFnZQ==',
  ])('rejects unusable successful response content: %s', (url) => {
    expect(() => parseGPTImageResponse({ data: [null, { url }] })).toThrow(
      '未返回有效的图片数据'
    );
  });

  it('falls back to a valid URL when an invalid base64 field accompanies it', () => {
    expect(
      parseGPTImageResponse({
        data: [{ b64_json: 'invalid', url: 'https://example.com/result.gif' }],
      })
    ).toMatchObject({ url: 'https://example.com/result.gif', format: 'gif' });
  });

  it.each([gptImageAdapter, tuziGPTImageAdapter])(
    '$id completes an animated result without changing model or output format',
    async (adapter) => {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
        new Response(
          JSON.stringify({
            data: [{ b64_json: gif, width: 553, height: 309 }],
          }),
          { status: 200 }
        )
      );
      const result = await adapter.generateImage(
        {
          baseUrl: 'https://api.tu-zi.com/v1',
          apiKey: 'test-key',
          authType: 'bearer',
          fetcher,
        },
        { ...staleRequestForModel, prompt: sentPrompt }
      );
      expect(fetcher).toHaveBeenCalledOnce();
      expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
        model,
        prompt: sentPrompt,
        ...(adapter === tuziGPTImageAdapter ? { size: 'auto' } : {}),
        n: 4,
        response_format: 'url',
      });
      expect(result).toMatchObject({ format: 'gif', width: 553, height: 309 });
    }
  );

  it.each([gptImageAdapter, tuziGPTImageAdapter])(
    '$id surfaces upstream SVG rejection without retrying or claiming success',
    async (adapter) => {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
        new Response(
          JSON.stringify({
            accepted: true,
            retryable: false,
            error: {
              message: '[下载 SVG](sandbox:/mnt/data/result.svg)',
              code: 'bad_request',
              request_id: 'upstream-svg-request',
            },
          }),
          { status: 400, headers: { 'x-request-id': 'gateway-hop' } }
        )
      );
      await expect(
        adapter.generateImage(
          { baseUrl: 'https://api.tu-zi.com/v1', fetcher },
          staleRequestForModel
        )
      ).rejects.toMatchObject({
        httpStatus: 400,
        message: expect.stringContaining('上游仅返回了无法访问的内部文件链接'),
        diagnostics: {
          requestId: 'upstream-svg-request',
          apiErrorCode: 'bad_request',
          httpStatus: 400,
          modelId: model,
        },
      });
      expect(fetcher).toHaveBeenCalledOnce();
    }
  );
});
