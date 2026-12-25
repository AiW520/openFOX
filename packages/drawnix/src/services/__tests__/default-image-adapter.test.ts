import { afterEach, describe, expect, it, vi } from 'vitest';
import { geminiImageAdapter } from '../model-adapters/default-adapters';
import { GPT_IMAGE_26_MODEL_IDS } from '../../constants/model-config';

const mocks = vi.hoisted(() => ({
  generateImage: vi.fn(),
  generateWithPolling: vi.fn(),
  extractUrlAndFormat: vi.fn(),
}));

vi.mock('../../utils/gemini-api', () => ({
  defaultGeminiClient: {
    generateImage: mocks.generateImage,
  },
}));

vi.mock('../async-image-api-service', () => ({
  asyncImageAPIService: {
    generateWithPolling: mocks.generateWithPolling,
    extractUrlAndFormat: mocks.extractUrlAndFormat,
  },
}));

vi.mock('../audio-api-service', () => ({
  audioAPIService: {},
  extractAudioGenerationResult: vi.fn(),
}));

vi.mock('../video-api-service', () => ({
  videoAPIService: {},
}));

vi.mock('../unified-cache-service', () => ({
  unifiedCacheService: {},
}));

describe('default image adapter compatibility', () => {
  describe.each(GPT_IMAGE_26_MODEL_IDS)('basic GPT Image 2.6 client for %s', model => {
    const gif = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    const modelRef = { profileId: 'selected-provider', modelId: model };

    it.each(['1024x1024', '1536x1024', '16x9', '3x4'])(
      'drops saved %s and static options while preserving the selected provider and output bytes',
      async size => {
        mocks.generateImage.mockResolvedValue({
          data: [{ b64_json: gif, width: 1, height: 1 }],
        });
        const fetcher = vi.fn<typeof fetch>();
        const result = await geminiImageAdapter.generateImage(
          { baseUrl: 'https://gateway.example.com/v1', fetcher },
          {
            model, modelRef, prompt: '生成 GIF 图', size,
            params: {
              resolution: '4k', size, n: 1, quality: 'high', background: 'transparent',
              output_format: 'webp', output_compression: '80', response_format: 'b64_json',
            },
          }
        );
        expect(mocks.generateImage).toHaveBeenCalledTimes(1);
        const [prompt, options] = mocks.generateImage.mock.calls[0];
        expect(prompt).toBe('生成 GIF 图');
        expect(options).toMatchObject({
          model, modelRef, count: 1, response_format: 'b64_json',
          size: undefined, quality: undefined,
        });
        for (const key of ['background', 'output_format', 'output_compression']) {
          expect(options).not.toHaveProperty(key);
        }
        expect(fetcher).not.toHaveBeenCalled();
        expect(result).toMatchObject({
          format: 'gif', urls: [`data:image/gif;base64,${gif}`],
        });
      }
    );

    it.each(['gif', 'gif_official', 'svg'])(
      'rejects the saved %s control before calling either client',
      async output => {
        const fetcher = vi.fn<typeof fetch>();
        await expect(geminiImageAdapter.generateImage(
          { baseUrl: 'https://gateway.example.com/v1', fetcher },
          { model, modelRef, prompt: '花朵', params: { gpt_image_26_output: output } }
        )).rejects.toThrow('尚未验证');
        expect(mocks.generateImage).not.toHaveBeenCalled();
        expect(fetcher).not.toHaveBeenCalled();
      }
    );
  });
  it('forwards the canvas 8K selection with ordered references to Nano Banana 3', async () => {
    mocks.generateImage.mockResolvedValue({ data: [{ url: 'https://cdn.example.com/image.png' }] });
    const model = 'gemini-nano-banana-3';
    const refs = ['https://cdn.example.com/front.png', 'https://cdn.example.com/back.png'];
    await geminiImageAdapter.generateImage({ baseUrl: 'https://api.aiw520.com' }, {
      model, prompt: 'edit', size: '9x16', referenceImages: refs, params: { imageSize: '8K' },
    });
    expect(mocks.generateImage).toHaveBeenCalledWith('edit', expect.objectContaining({
      model, size: '9x16', image: refs, params: { imageSize: '8K' },
    }));
  });

  afterEach(() => {
    mocks.generateImage.mockReset();
    mocks.generateWithPolling.mockReset();
    mocks.extractUrlAndFormat.mockReset();
  });

  it.each([
    'nano-banana',
    'nano-banana-2',
    'gemini-3.1-flash-image',
    'gemini-3-pro-image',
  ])(
    'preserves the exact model ID %s when forwarding image options',
    async (model) => {
      mocks.generateImage.mockResolvedValue({
        data: [{ url: 'https://example.com/result.png' }],
      });

      await geminiImageAdapter.generateImage({
        baseUrl: 'https://api.aiw520.com/v1',
        apiKey: 'test-key',
        authType: 'bearer',
      }, {
        model,
        modelRef: { profileId: 'provider', modelId: model },
        prompt: 'Test',
        size: '16x9',
        params: model === 'nano-banana' ? {} : { quality: '2k' },
      });

      expect(mocks.generateImage).toHaveBeenCalledWith(
        'Test',
        expect.objectContaining({
          model,
          modelRef: { profileId: 'provider', modelId: model },
          size: '16x9',
          quality: model === 'nano-banana' ? undefined : '2k',
        })
      );
    }
  );

  it('keeps generic GPT image fallback on the basic compatibility request shape', async () => {
    mocks.generateImage.mockResolvedValue({
      data: [
        {
          url: 'https://example.com/basic.png',
        },
      ],
    });

    const result = await geminiImageAdapter.generateImage(
      {
        baseUrl: 'https://gateway.example.com/v1',
        apiKey: 'test-key',
        authType: 'bearer',
        requestId: 'task-image-1',
      },
      {
        model: 'gpt-image-2',
        prompt: 'Draw a clean product photo',
        size: '1024x1024',
        referenceImages: ['data:image/png;base64,abc123'],
        params: {
          resolution: '4k',
          quality: 'high',
          n: 2,
        },
      }
    );

    expect(mocks.generateImage).toHaveBeenCalledWith(
      'Draw a clean product photo',
      {
        size: '1024x1024',
        image: ['data:image/png;base64,abc123'],
        quality: '4k',
        count: 2,
        model: 'gpt-image-2',
        modelRef: null,
        omitDefaultResponseFormat: true,
        requestId: 'task-image-1',
      }
    );
    expect(result).toMatchObject({
      url: 'https://example.com/basic.png',
      format: 'png',
    });
  });

  it('defaults GPT Image 2 generic fallback quality to 1k when resolution is unset', async () => {
    mocks.generateImage.mockResolvedValue({
      data: [
        {
          url: 'https://example.com/basic.png',
        },
      ],
    });

    await geminiImageAdapter.generateImage(
      {
        baseUrl: 'https://gateway.example.com/v1',
        apiKey: 'test-key',
        authType: 'bearer',
      },
      {
        model: 'gpt-image-2',
        prompt: 'Draw a clean product photo',
        size: '16x9',
        params: {
          quality: 'high',
        },
      }
    );

    expect(mocks.generateImage).toHaveBeenCalledWith(
      'Draw a clean product photo',
      expect.objectContaining({
        quality: '1k',
      })
    );
  });

  it('forwards the formal submission callback to the basic image client', async () => {
    const onSubmissionAttempt = vi.fn();
    mocks.generateImage.mockResolvedValue({
      data: [{ url: 'https://example.com/basic.png' }],
    });

    await geminiImageAdapter.generateImage(
      {
        baseUrl: 'https://api.aiw520.com/v1',
        apiKey: 'test-key',
        authType: 'bearer',
        requestId: 'task-image-submit-1',
        onSubmissionAttempt,
      },
      {
        model: 'gpt-image-2',
        prompt: 'Draw a clean product photo',
      }
    );

    expect(mocks.generateImage).toHaveBeenCalledWith(
      'Draw a clean product photo',
      expect.objectContaining({ onSubmissionAttempt })
    );
  });

  it('uses async image polling when provider binding comes from pricing async-image endpoint', async () => {
    const onSubmissionAttempt = vi.fn();
    mocks.generateWithPolling.mockResolvedValue({
      id: 'task-1',
      status: 'completed',
      video_url: 'https://example.com/async.png',
    });
    mocks.extractUrlAndFormat.mockReturnValue({
      url: 'https://example.com/async.png',
      format: 'png',
    });

    const result = await geminiImageAdapter.generateImage(
      {
        baseUrl: 'https://gateway.example.com/v1',
        apiKey: 'test-key',
        authType: 'bearer',
        requestId: 'task-image-async-1',
        onSubmissionAttempt,
        binding: {
          id: 'binding',
          profileId: 'provider',
          modelId: 'gpt-image-1-vip',
          operation: 'image',
          protocol: 'openai.async.media',
          requestSchema: 'openai.async.image.form',
          responseSchema: 'openai.async.task',
          submitPath: '/videos',
          pollPathTemplate: '/videos/{taskId}',
          priority: 700,
          confidence: 'medium',
          source: 'discovered',
        },
      },
      {
        model: 'gpt-image-1-vip',
        modelRef: {
          profileId: 'provider',
          modelId: 'gpt-image-1-vip',
        },
        prompt: 'Draw async',
        size: '1:1',
        referenceImages: ['data:image/png;base64,abc123'],
        maskImage: 'data:image/png;base64,mask123',
      }
    );

    expect(mocks.generateWithPolling).toHaveBeenCalledWith(
      {
        model: 'gpt-image-1-vip',
        modelRef: {
          profileId: 'provider',
          modelId: 'gpt-image-1-vip',
        },
        prompt: 'Draw async',
        size: '1:1',
        referenceImages: ['data:image/png;base64,abc123'],
        maskImage: 'data:image/png;base64,mask123',
      },
      expect.objectContaining({
        interval: 5000,
        requestId: 'task-image-async-1',
        onSubmissionAttempt,
      })
    );
    expect(mocks.generateImage).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      url: 'https://example.com/async.png',
      format: 'png',
    });
  });
});
