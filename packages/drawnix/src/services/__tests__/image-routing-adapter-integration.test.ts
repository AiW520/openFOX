import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModelVendor, type ModelConfig } from '../../constants/model-config';
import { fluxImageAdapter } from '../model-adapters/flux-adapter';
import { gptImageAdapter } from '../model-adapters/gpt-image-adapter';
import { mjImageAdapter } from '../model-adapters/mj-image-adapter';
import {
  clearModelAdapters,
  registerModelAdapter,
  resolveAdapterForBinding,
  resolveAdapterForInvocation,
} from '../model-adapters/registry';
import { seedreamImageAdapter } from '../model-adapters/seedream-adapter';
import type { ImageModelAdapter } from '../model-adapters/types';
import {
  IMAGE_SUBMISSION_OUTCOME_UNKNOWN_CODE,
  inferBindingsForProviderModel,
} from '../provider-routing';
import type { ProviderProfileSnapshot } from '../provider-routing';

const defaultBasicImageAdapter: ImageModelAdapter = {
  id: 'gemini-image-adapter',
  label: 'Default Image',
  kind: 'image',
  matchProtocols: ['openai.images.generations', 'openai.async.media'],
  matchRequestSchemas: ['openai.image.basic-json', 'openai.async.image.form'],
  async generateImage() {
    throw new Error('not implemented');
  },
};

const openaiProfile: ProviderProfileSnapshot = {
  id: 'openai',
  name: 'OpenAI',
  providerType: 'openai-compatible',
  baseUrl: 'https://api.openai.com/v1',
  apiKey: 'openai-key',
  authType: 'bearer',
  imageApiCompatibility: 'auto',
};

const compatibleProfile: ProviderProfileSnapshot = {
  id: 'compatible',
  name: 'Compatible',
  providerType: 'openai-compatible',
  baseUrl: 'https://api.aiw520.com/v1',
  apiKey: 'compatible-key',
  authType: 'bearer',
  imageApiCompatibility: 'auto',
};

function firstImageBinding(
  profile: ProviderProfileSnapshot,
  model: ModelConfig
) {
  const binding = inferBindingsForProviderModel(profile, model).find(
    (entry) => entry.operation === 'image'
  );
  if (!binding) {
    throw new Error(`No image binding for ${model.id}`);
  }
  return binding;
}

function imageBindingBySchema(
  profile: ProviderProfileSnapshot,
  model: ModelConfig,
  requestSchema: string
) {
  const binding = inferBindingsForProviderModel(profile, model).find(
    (entry) =>
      entry.operation === 'image' && entry.requestSchema === requestSchema
  );
  if (!binding) {
    throw new Error(`No ${requestSchema} image binding for ${model.id}`);
  }
  return binding;
}

describe('image routing to default registered adapters', () => {
  beforeEach(() => {
    clearModelAdapters();
    registerModelAdapter(gptImageAdapter);
    registerModelAdapter(defaultBasicImageAdapter);
    registerModelAdapter(mjImageAdapter);
    registerModelAdapter(fluxImageAdapter);
    registerModelAdapter(seedreamImageAdapter);
  });

  afterEach(() => {
    clearModelAdapters();
  });

  it('routes official GPT Image schema to the dedicated adapter', () => {
    const binding = firstImageBinding(openaiProfile, {
      id: 'gpt-image-2',
      label: 'GPT Image 2',
      type: 'image',
      vendor: ModelVendor.GPT,
    });

    expect(binding.requestSchema).toBe('openai.image.gpt-generation-json');
    expect(resolveAdapterForBinding(binding, 'image')?.id).toBe(
      'gpt-image-adapter'
    );
  });

  it('routes official GPT Image edit schema to the dedicated adapter', () => {
    const binding = imageBindingBySchema(
      openaiProfile,
      {
        id: 'gpt-image-2',
        label: 'GPT Image 2',
        type: 'image',
        vendor: ModelVendor.GPT,
      },
      'openai.image.gpt-edit-form'
    );

    expect(binding.protocol).toBe('openai.images.edits');
    expect(binding.submitPath).toBe('/images/edits');
    expect(resolveAdapterForBinding(binding, 'image')?.id).toBe(
      'gpt-image-adapter'
    );
  });

  it('does not apply the image-2.5 alias to another provider', () => {
    const binding = firstImageBinding(openaiProfile, {
      id: 'image-2.5', label: 'image-2.5', type: 'image', vendor: ModelVendor.GPT,
    });
    expect(binding.requestSchema).toBe('openai.image.basic-json');
  });

  it('keeps generic non-GPT OpenAI-compatible image models on the default adapter', () => {
    const binding = firstImageBinding(compatibleProfile, {
      id: 'qwen-image-2.0',
      label: 'Qwen Image 2.0',
      type: 'image',
      vendor: ModelVendor.QWEN,
    });

    expect(binding.requestSchema).toBe('openai.image.basic-json');
    expect(resolveAdapterForBinding(binding, 'image')?.id).toBe(
      'gemini-image-adapter'
    );
  });

  it('routes pricing async-image bindings to the default image adapter', () => {
    const asyncProfile = {
      ...compatibleProfile,
      preferAsyncImageEndpoint: true,
    };
    const binding = inferBindingsForProviderModel(
      asyncProfile,
      {
        id: 'gemini-3-pro-image-preview-async',
        label: 'Gemini Async Image',
        type: 'image',
        vendor: ModelVendor.GEMINI,
      },
      {
        'openai-video': {
          path: '/v1/videos',
          method: 'POST',
          scenario: 'async-image',
        },
      }
    ).find((entry) => entry.requestSchema === 'openai.async.image.form');

    expect(binding?.protocol).toBe('openai.async.media');
    expect(binding?.submitPath).toBe('/videos');
    expect(resolveAdapterForBinding(binding!, 'image')?.id).toBe(
      'gemini-image-adapter'
    );
  });

  it('keeps MJ, Flux, and Seedream on their dedicated adapters', () => {
    const cases: Array<{
      model: ModelConfig;
      adapterId: string;
    }> = [
      {
        model: {
          id: 'mj-imagine',
          label: 'Midjourney',
          type: 'image',
          vendor: ModelVendor.MIDJOURNEY,
          tags: ['mj'],
        },
        adapterId: 'mj-image-adapter',
      },
      {
        model: {
          id: 'bfl-flux-2-pro',
          label: 'Flux 2 Pro',
          type: 'image',
          vendor: ModelVendor.FLUX,
        },
        adapterId: 'flux-image-adapter',
      },
      {
        model: {
          id: 'doubao-seedream-5-0-260128',
          label: 'Seedream 5',
          type: 'image',
          vendor: ModelVendor.DOUBAO,
          tags: ['seedream'],
        },
        adapterId: 'seedream-image-adapter',
      },
    ];

    cases.forEach(({ model, adapterId }) => {
      const binding = firstImageBinding(compatibleProfile, model);
      expect(resolveAdapterForBinding(binding, 'image')?.id).toBe(adapterId);
    });
  });

  it.each([
    ['GPT Image', gptImageAdapter],
  ])(
    'propagates an interrupted %s response as an unknown submission outcome',
    async (_label, adapter) => {
      let emittedPartialBody = false;
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
        new Response(
          new ReadableStream<Uint8Array>({
            pull(controller) {
              if (!emittedPartialBody) {
                emittedPartialBody = true;
                controller.enqueue(new TextEncoder().encode('{"data":['));
                return;
              }
              controller.error(new Error('response stream disconnected'));
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

      await expect(
        adapter.generateImage(
          {
            baseUrl: 'https://api.aiw520.com/v1',
            apiKey: 'test-key',
            authType: 'bearer',
            operation: 'image',
            requestId: `interrupted-${adapter.id}`,
            fetcher,
            binding: null,
          },
          {
            model: 'gpt-image-2',
            prompt: 'Draw a clean product photo',
          }
        )
      ).rejects.toMatchObject({
        code: IMAGE_SUBMISSION_OUTCOME_UNKNOWN_CODE,
      });

      expect(fetcher).toHaveBeenCalledTimes(1);
    }
  );

  it('propagates an interrupted Seedream response as an unknown submission outcome', async () => {
    let emittedPartialBody = false;
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            if (!emittedPartialBody) {
              emittedPartialBody = true;
              controller.enqueue(new TextEncoder().encode('{"data":['));
              return;
            }
            controller.error(new Error('response stream disconnected'));
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    await expect(
      seedreamImageAdapter.generateImage(
        {
          baseUrl: 'https://api.aiw520.com/v1',
          apiKey: 'test-key',
          authType: 'bearer',
          operation: 'image',
          requestId: 'seedream-interrupted-response',
          fetcher,
          binding: null,
        },
        {
          model: 'doubao-seedream-5-0-260128',
          prompt: 'Draw a clean product photo',
        }
      )
    ).rejects.toMatchObject({
      code: IMAGE_SUBMISSION_OUTCOME_UNKNOWN_CODE,
    });

    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
