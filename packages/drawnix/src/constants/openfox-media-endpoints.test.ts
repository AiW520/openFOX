import { describe, expect, it } from 'vitest';
import { openFoxModelEndpoint } from './openfox-media-endpoints';

describe('OpenFox media endpoint selection', () => {
  it.each([
    'gemini-3.1-flash-image-preview',
    'gemini-3.1-flash-image-preview-2k',
    'gemini-3.1-flash-image-preview-4k',
    'gemini-3.1-flash-image',
    'gemini-3-pro-image',
    'gemini-3-pro-image-preview',
    'gemini-2.5-flash-image',
    'gemini-nano-banana-2.1',
    'gemini-nano-banana-3',
    'nano-banana-2',
    'nano-banana-pro',
    'nano-banana2',
  ])('routes %s using advertised capabilities and legacy fallback', (id) => {
    const model = { id, type: 'image' as const };
    expect(openFoxModelEndpoint(model)).toEqual({
      path: '/v1beta/models/{model}:generateContent', source: 'template',
    });
    expect(openFoxModelEndpoint({ ...model, supportedEndpointTypes: [] })?.source).toBe('template');
    expect(openFoxModelEndpoint({
      ...model, supportedEndpointTypes: ['image-generation', 'openai', 'gemini'],
    })).toEqual({ path: '/v1beta/models/{model}:generateContent', source: 'discovered' });
    expect(openFoxModelEndpoint({
      ...model, supportedEndpointTypes: ['/v1/images/generations', '/v1beta/models/{model}:generateContent'],
    })?.path).toBe('/v1beta/models/{model}:generateContent');
    expect(openFoxModelEndpoint({
      ...model, supportedEndpointTypes: ['openai'],
    })?.path).toBe('/v1/chat/completions');
    expect(openFoxModelEndpoint({
      ...model, supportedEndpointTypes: ['image-generation'],
    })?.path).toBe('/v1/images/generations');
    expect(openFoxModelEndpoint(model, [{ modelId: id, endpoint: '/v1/images/generations' }]))
      .toEqual({ path: '/v1/images/generations', source: 'manual' });
  });

  it('preserves Imagen, GPT, async, unknown alias, text and video contracts', () => {
    for (const id of ['imagen-4.0-generate-001', 'gpt-image-2', 'custom-image']) {
      expect(openFoxModelEndpoint({
        id, type: 'image', supportedEndpointTypes: ['image-generation', 'gemini'],
      })?.path).toBe('/v1/images/generations');
    }
    expect(openFoxModelEndpoint({ id: 'gemini-3-pro-image-preview-async', type: 'image' })).toBeUndefined();
    expect(openFoxModelEndpoint({ id: 'custom-image', type: 'image' })).toBeUndefined();
    expect(openFoxModelEndpoint({ id: 'gemini-3.1-pro', type: 'text', supportedEndpointTypes: ['gemini'] })).toBeUndefined();
    expect(openFoxModelEndpoint({ id: 'custom-video', type: 'video' })?.path).toBe('/v1/videos');
  });
});
