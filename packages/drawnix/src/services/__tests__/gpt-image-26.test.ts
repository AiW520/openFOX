import { describe, expect, it } from 'vitest';
import { GPT_IMAGE_26_MODEL_IDS, getCompatibleParams, getModelConfig, isGPTImage2ModelId } from '../../constants/model-config';
import { buildGPTImageEditFormData, buildGPTImageGenerationBody, parseGPTImageResponse } from '../model-adapters/gpt-image-adapter';
import { inferBindingsForProviderModel } from '../provider-routing/binding-inference';
import { describeNativeModel, extendAdapterParameters } from '../../workflow-mode/host/native-parameters';
import { localModelContract } from '../../workflow-mode/host/local-model-contract';
import { normalizeImageDataUrl, getFileExtension } from '@aitu/utils';
import { adaptRuntimeModel } from '../../utils/runtime-model-discovery';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const staleParams = { size: '16x9', resolution: '4k', quality: 'max', input_fidelity: 'high', output_format: 'png', background: 'opaque' };

describe.each(GPT_IMAGE_26_MODEL_IDS)('%s integration', model => {
  it('keeps the ID, image type and minimal parameters in both canvases', () => {
    const config = getModelConfig(model)!;
    expect(config.type).toBe('image');
    expect(adaptRuntimeModel({ id: model, category: 'text' })?.type).toBe('image');
    expect(isGPTImage2ModelId(model)).toBe(false);
    expect(getCompatibleParams(model).map(p => p.id)).toEqual(['response_format']);
    const native = describeNativeModel(model, 'image');
    expect(extendAdapterParameters(native.parameters!, 'gpt-image-adapter', model).map(p => p.id)).toEqual(['response_format', 'n']);
    const bindings = inferBindingsForProviderModel({ id: 'legacy-default', name: 'OpenFox', baseUrl: 'https://api.openfox.vip/v1', apiKey: '', providerType: 'openai-compatible', authType: 'bearer', imageApiCompatibility: 'openai-gpt-image' }, config);
    expect(bindings.map(b => b.submitPath)).toEqual(expect.arrayContaining(['/images/generations', '/images/edits']));
    expect(bindings.every(b => b.modelId === model)).toBe(true);
    expect(localModelContract(model, 'image', 'openai', 'https://api.openfox.vip/v1', 'edit')).toMatchObject({ adapterId: 'gpt-image-adapter', requestSchema: 'openai.image.gpt-edit-form' });
  });

  it('does not send stale size, fidelity or format defaults when generating GIF or editing', async () => {
    expect(buildGPTImageGenerationBody({ model, prompt: '生成 GIF 图：小狐狸眨眼', params: { ...staleParams, n: 1 } })).toEqual({ model, prompt: '生成 GIF 图：小狐狸眨眼', response_format: 'b64_json', n: 1 });
    const form = await buildGPTImageEditFormData({ model, prompt: '把左边圆形改成橙色', referenceImages: [png], params: staleParams, inputFidelity: 'high' });
    expect(form.get('model')).toBe(model);
    expect(form.get('response_format')).toBe('b64_json');
    expect(form.getAll('image[]')).toHaveLength(1);
    for (const field of Object.keys(staleParams)) expect(form.has(field)).toBe(false);
  });

  it('rejects unverified controls before sending a request', () => {
    for (const params of [{ output_format: 'gif' }, { output_format: 'svg' }, { svg: { model: 'x' } }, { markup: 'x' }, { complexity: 'high' }]) {
      expect(() => buildGPTImageGenerationBody({ model, prompt: 'test', params })).toThrow();
    }
  });
});

it('keeps GIF bytes and extension even when the response incorrectly hints PNG', () => {
  const base64 = 'R0lGODlhAQABAIAAAAAAAP///yH5BAAAAAAALAAAAAABAAEAAAIBRAA7';
  const result = parseGPTImageResponse({ output_format: 'png', data: [{ b64_json: base64 }] });
  expect(result.url).toBe(`data:image/gif;base64,${base64}`);
  expect(result.format).toBe('gif');
  expect(getFileExtension(normalizeImageDataUrl(base64))).toBe('gif');
});
