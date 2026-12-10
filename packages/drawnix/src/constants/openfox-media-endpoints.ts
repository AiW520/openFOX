export const openFoxMediaEndpoints = {
  image: ['/v1/images/generations', '/v1beta/models/{model}:generateContent'],
  video: ['/v1/videos', '/v1/video/generations'],
} as const;

export type OpenFoxMediaEndpoint = (typeof openFoxMediaEndpoints)[keyof typeof openFoxMediaEndpoints][number];
export type ModelEndpointChoice = { modelId: string; endpoint: OpenFoxMediaEndpoint };
