import type { ModelConfig } from './model-config';

export const openFoxMediaEndpoints = {
  image: ['/v1/images/generations', '/v1beta/models/{model}:generateContent', '/v1/chat/completions'],
  video: ['/v1/videos', '/v1/video/generations'],
} as const;

export type OpenFoxMediaEndpoint = (typeof openFoxMediaEndpoints)[keyof typeof openFoxMediaEndpoints][number];
export type ModelEndpointChoice = { modelId: string; endpoint: OpenFoxMediaEndpoint };

const endpointByType: Record<string, OpenFoxMediaEndpoint | undefined> = {
  'image-generation': '/v1/images/generations',
  gemini: '/v1beta/models/{model}:generateContent',
  openai: '/v1/chat/completions',
  'openai-video': '/v1/videos',
};

export function resolveOpenFoxMediaEndpoint(
  type: 'image' | 'video', declared: readonly string[] | undefined,
): OpenFoxMediaEndpoint | undefined {
  const paths: readonly OpenFoxMediaEndpoint[] = openFoxMediaEndpoints[type];
  const supported = new Set(Array.isArray(declared) ? declared.map(key => endpointByType[key] ?? key) : []);
  return paths.find(path => supported.has(path));
}
export function openFoxModelEndpoint(
  model: Pick<ModelConfig, 'id' | 'type' | 'supportedEndpointTypes'>, choices?: readonly ModelEndpointChoice[],
) {
  if (model.type !== 'image' && model.type !== 'video') return undefined;
  const selected = choices?.find(choice => choice.modelId === model.id)?.endpoint;
  if (selected && openFoxMediaEndpoints[model.type].some(path => path === selected)) {
    return { path: selected, source: 'manual' as const };
  }
  const advertised = resolveOpenFoxMediaEndpoint(model.type, model.supportedEndpointTypes);
  if (advertised) return { path: advertised, source: 'discovered' as const };
  // Video plugins can expose the shared task API even if /models lists only chat.
  if (model.type === 'video') return { path: '/v1/videos' as const, source: 'template' as const };
  return undefined;
}
