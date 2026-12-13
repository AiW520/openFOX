import { describe, expect, it, vi } from 'vitest';
import { GPT_IMAGE_26_MODEL_IDS } from '../../constants/model-config';
import { buildGPTImageEditFormData, buildGPTImageGenerationBody, gptImageAdapter } from '../model-adapters/gpt-image-adapter';
import { buildTuziGPTImageEditFormData, buildTuziGPTImageRequestBody, tuziGPTImageAdapter } from '../model-adapters/tuzi-gpt-image-adapter';
import type { ImageGenerationRequest } from '../model-adapters/types';

const gif = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

describe.each(GPT_IMAGE_26_MODEL_IDS)('%s OpenFox output contract', (model) => {
  const prompt = '小猫挥手\n透明图\n生成 GIF 图';
  const request: ImageGenerationRequest = {
    model, prompt, background: 'transparent', inputFidelity: 'high', outputCompression: 75,
    params: { gpt_image_26_output: 'auto', quality: 'max', resolution: '4k',
      moderation: 'low', user: 'saved-user', frame_count: 9, n: 4 },
  };

  it.each(['png', 'jpeg', 'webp'])('drops saved %s encoding options and preserves the prompt, count and response format', async (output_format) => {
    const input = { ...request, params: { ...request.params, output_format, response_format: 'url' } };
    const original = structuredClone(input);
    for (const build of [buildGPTImageGenerationBody, buildTuziGPTImageRequestBody]) {
      expect(build(input)).toEqual({
        model, prompt, response_format: 'url', n: 4,
        ...(build === buildTuziGPTImageRequestBody ? { size: 'auto' } : {}),
      });
    }
    for (const build of [buildGPTImageEditFormData, buildTuziGPTImageEditFormData]) {
      const form = await build({ ...input, referenceImages: [`data:image/gif;base64,${gif}`] });
      expect(form.get('image[]')).toBeInstanceOf(Blob);
      expect(form.get('model')).toBe(model);
      expect(form.get('prompt')).toBe(prompt);
      expect(form.get('n')).toBe('4');
      expect(form.get('response_format')).toBe('url');
      for (const key of ['output_format', 'quality', 'resolution', 'background', 'output_compression', 'input_fidelity', 'frame_count', 'moderation', 'user']) {
        expect(form.has(key)).toBe(false);
      }
    }
    expect(input).toEqual(original);
  });

  it.each([gptImageAdapter, tuziGPTImageAdapter])('$id rejects unsupported fields before sending text or reference requests', async adapter => {
    const fetcher = vi.fn<typeof fetch>();
    for (const params of [
      { output_format: 'gif' }, { gpt_image_26_output: 'gif_official', frame_count: 9 },
      { output_format: 'svg' }, { svg: { model: 'writer' } }, { markup: 'region' }, { complexity: 'high' },
    ]) {
      for (const referenceImages of [[], [`data:image/gif;base64,${gif}`]]) {
        await expect(adapter.generateImage({ baseUrl: 'https://api.aiw520.com/v1', fetcher },
          { model, prompt, params, referenceImages })).rejects.toThrow('尚未验证');
      }
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([gptImageAdapter, tuziGPTImageAdapter])('$id retains actual GIF bytes despite stale raster encoding without a second request', async adapter => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      output_format: 'png', data: [{ b64_json: gif, width: 1, height: 1 }],
    }));
    const result = await adapter.generateImage({ baseUrl: 'https://api.aiw520.com/v1', fetcher },
      { ...request, outputFormat: 'jpeg' });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ format: 'gif', url: `data:image/gif;base64,${gif}` });
  });
});
