import { describe, expect, it, vi } from 'vitest';
import { GPT_IMAGE_26_MODEL_IDS } from '../../constants/model-config';
import { buildGPTImageGenerationBody, buildGPTImageEditFormData, gptImageAdapter } from '../model-adapters/gpt-image-adapter';
import { buildTuziGPTImageRequestBody, buildTuziGPTImageEditFormData, tuziGPTImageAdapter } from '../model-adapters/tuzi-gpt-image-adapter';
import { normalizeGPTImage26Request } from '../model-adapters/gpt-image-26-request';

const gif = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

describe.each(GPT_IMAGE_26_MODEL_IDS)('%s OpenFox resolution policy', (model) => {
  const ratios = ['auto', '1x1', '2x3', '3x2', '3x4', '4x3', '4x5', '5x4', '9x16', '16x9', '21x9'];
  it.each(ratios)('ignores stale %s dimensions on generation and reference edits', async (size) => {
    for (const resolution of ['auto', '1k', '2k', '4k']) {
      const request = { model, prompt: '16:9 的湖泊', params: { size, resolution } };
      const normalized = normalizeGPTImage26Request(request);
      expect(normalizeGPTImage26Request(normalized)).toEqual(normalized);
      for (const build of [buildGPTImageGenerationBody, buildTuziGPTImageRequestBody]) {
        const body = build(request);
        expect(body).toMatchObject({ model, prompt: request.prompt, response_format: 'b64_json' });
        expect(body.size).toBe(build === buildTuziGPTImageRequestBody ? 'auto' : undefined);
        expect(body).not.toHaveProperty('resolution');
      }
      const edit = { ...request, prompt: '生成 GIF 图', referenceImages: [gif] };
      for (const build of [buildGPTImageEditFormData, buildTuziGPTImageEditFormData]) {
        const form = await build(edit);
        expect(form.get('model')).toBe(model);
        expect(form.get('image[]')).toBeInstanceOf(Blob);
        expect(form.has('mask')).toBe(false);
        expect(form.get('size')).toBe(build === buildTuziGPTImageEditFormData ? 'auto' : null);
        expect(form.has('resolution')).toBe(false);
      }
    }
  });

  it('rejects unverified mask edits on the OpenFox adapter', async () => {
    await expect(buildGPTImageEditFormData({
      model, prompt: '编辑', referenceImages: [gif], maskImage: gif,
    })).rejects.toThrow('尚未验证遮罩编辑');
  });

  it.each(['2048x2048', '4096x4096'])('drops an old explicit size %s without mutating the request', (size) => {
    const request = { model, prompt: '静态风景', size, params: { size, resolution: '4k' } };
    for (const build of [buildGPTImageGenerationBody, buildTuziGPTImageRequestBody]) {
      expect(build(request).size).toBe(build === buildTuziGPTImageRequestBody ? 'auto' : undefined);
    }
    expect(request).toEqual({ model, prompt: '静态风景', size, params: { size, resolution: '4k' } });
  });

  it.each(['gif', 'gif_official', 'svg'])('rejects the unverified %s mode even with a saved size', (output) => {
    const request = { model, prompt: '图', params: { size: '1x1', resolution: '4k', gpt_image_26_output: output } };
    for (const build of [buildGPTImageGenerationBody, buildTuziGPTImageRequestBody]) {
      expect(() => build(request)).toThrow('当前 OpenFox 渠道尚未验证');
    }
  });

  it.each([gptImageAdapter, tuziGPTImageAdapter])(
    '$id accepts the actual returned dimensions without regeneration', async (adapter) => {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
        data: [{ url: 'https://example.com/4k-tier.png', width: 2880, height: 2880 }],
      }));
      const result = await adapter.generateImage(
        { baseUrl: 'https://api.aiw520.com/v1', authType: 'bearer', fetcher },
        { model, prompt: '静态风景', size: '4096x4096' }
      );
      expect(fetcher).toHaveBeenCalledOnce();
      const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
      expect(body.size).toBe(adapter === tuziGPTImageAdapter ? 'auto' : undefined);
      expect(result).toMatchObject({ width: 2880, height: 2880, format: 'png' });
    }
  );
});
