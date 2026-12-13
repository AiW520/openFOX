import { describe, expect, it, vi } from 'vitest';
import { normalizeGPTImage26Request } from '../model-adapters/gpt-image-26-request';
import { buildGPTImageGenerationBody, gptImageAdapter } from '../model-adapters/gpt-image-adapter';
import { buildTuziGPTImageRequestBody, tuziGPTImageAdapter } from '../model-adapters/tuzi-gpt-image-adapter';

const gif = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

describe.each(['gpt-image-2.6', 'gpt-image-2.6-flare', 'gpt-image-2.6-sunburst'])(
  '%s prompt GIF', (model) => {
    it.each([
      { gpt_image_26_output: 'gif' },
      { gpt_image_26_output: 'gif_official' },
      { output_format: 'gif' },
    ])('rejects saved GIF extension %j without changing the input', (output) => {
      for (const frame_count of [undefined, '', 9, '9', 48]) {
        const request = { model, prompt: '小猫挥手', size: '1024x1024', params: {
          ...output, size: '3x2', resolution: '4k', background: 'transparent', frame_count,
        } };
        const original = structuredClone(request);
        for (const build of [buildGPTImageGenerationBody, buildTuziGPTImageRequestBody]) {
          expect(() => build(request)).toThrow(/GIF\/SVG/);
        }
        expect(request).toEqual(original);
      }
    });

    it('preserves the ratio hint in a user-written prompt', () => {
      const prompt = '小猫挥手\nGIF 每帧画面比例：3:2\n生成 GIF 图';
      const request = { model, prompt, size: '1536x1024' };
      expect(normalizeGPTImage26Request(request).prompt).toBe(prompt);
      for (const build of [buildGPTImageGenerationBody, buildTuziGPTImageRequestBody]) {
        expect(build(request).prompt).toBe(prompt);
      }
    });

    it.each([gptImageAdapter, tuziGPTImageAdapter])(
      '$id sends a prompt GIF once and keeps the returned bytes', async (adapter) => {
        const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
          Response.json({ data: [{ b64_json: gif, width: 1, height: 1 }] })
        );
        const prompt = '小猫挥手，生成 GIF 图';
        const result = await adapter.generateImage(
          { baseUrl: 'https://gateway.example.com/v1', fetcher },
          { model, prompt, size: '1536x1024', params: { frame_count: 9 } }
        );
        expect(fetcher).toHaveBeenCalledOnce();
        const [url, init] = fetcher.mock.calls[0];
        expect(String(url)).toBe('https://gateway.example.com/v1/images/generations');
        const body = JSON.parse(String(init?.body));
        expect(body).toMatchObject({ model, prompt });
        expect(body.size).toBe(adapter === tuziGPTImageAdapter ? 'auto' : undefined);
        for (const field of ['frame_count', 'output_format']) {
          expect(body).not.toHaveProperty(field);
        }
        expect(result.format).toBe('gif');
        expect(result.url).toBe(`data:image/gif;base64,${gif}`);
      }
    );
  }
);
