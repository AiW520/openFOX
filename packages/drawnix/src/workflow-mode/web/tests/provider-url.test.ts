import 'fake-indexeddb/auto';
import axios from 'axios';
import { afterEach, expect, it, vi } from 'vitest';
import { buildApiUrl, defaultConfig } from '../src/stores/use-config-store';
import { getPluginTemplates, runModelPlugin } from '../src/services/api/model-plugin';
import { fetchImageModels } from '../src/services/api/image';
import { localModelContext } from '../src/services/api/local-model';
import { pollVideoGenerationTask } from '../src/services/api/video';

const origin = 'https://api.aiw520.com';
const config = { ...defaultConfig, baseUrl: origin + '/v1', apiKey: 'mock-key', model: 'sample' };

afterEach(() => { vi.restoreAllMocks(); });

it('does not stack the OpenAI version under a Gemini base when switching protocols', () => {
  const channel = { ...config.channels[0], baseUrl: origin + '/proxy/v1beta/', apiKey: 'mock-key' };
  expect(localModelContext({ ...config, channels: [channel] }, 'image').baseUrl)
    .toBe(origin + '/proxy/v1');
});

it.each([
  ['image', 0, '/v1/images/generations'],
  ['image', 1, '/v1beta/models/sample:generateContent'],
  ['text', 0, '/v1/responses'],
  ['text', 1, '/v1beta/models/sample:generateContent'],
  ['audio', 0, '/v1/audio/speech'],
  ['audio', 1, '/v1beta/models/sample:generateContent'],
  ['video', 0, '/v1/videos'],
  ['video', 1, '/v1beta/models/sample:predictLongRunning'],
] as const)('joins the %s template %i with the configured provider exactly once', async (capability, index, path) => {
  const request = vi.spyOn(axios, 'request').mockRejectedValue(new Error('stop after URL capture'));
  const script = getPluginTemplates()[capability][index].script;
  await expect(runModelPlugin({ capability, config, script, params: { count: 1, size: 'auto', mode: 'frames' } }))
    .rejects.toThrow('stop after URL capture');
  expect(request.mock.calls[0][0].url).toBe(origin + path);
});

it('uses the native Gemini API for model lists, relative script URLs and operations', async () => {
  const get = vi.spyOn(axios, 'get').mockResolvedValueOnce({ data: { models: [] } }).mockResolvedValueOnce({ data: { done: false } });
  await fetchImageModels({ ...config, apiFormat: 'gemini' });
  expect(get.mock.calls[0][0]).toBe(origin + '/v1beta/models');
  expect(buildApiUrl(config.baseUrl, '/v1beta/models/demo:generateContent')).toBe(origin + '/v1beta/models/demo:generateContent');
  const channel = { ...config.channels[0], apiFormat: 'gemini' as const, apiKey: 'mock-key' };
  await pollVideoGenerationTask({ ...config, channels: [channel] }, { id: 'operations/123', model: 'sample', provider: 'gemini' });
  expect(get.mock.calls[1][0]).toBe(origin + '/v1beta/operations/123');
});

it('keeps provider prefixes and leaves external absolute paths unchanged', async () => {
  const urls = await runModelPlugin({
    capability: 'image', config: { ...config, baseUrl: 'https://gateway.example/service/v1/' },
    script: "return [http.url(baseUrl + '/v1/images/edits'), http.url('https://cdn.example/v1/v1/test')];",
  });
  expect(urls).toEqual(['https://gateway.example/service/v1/images/edits', 'https://cdn.example/v1/v1/test']);
});

it('does not add a provider key to a video URL on another origin', async () => {
  const uri = 'https://cdn.example/video.mp4?signature=example';
  const get = vi.spyOn(axios, 'get')
    .mockResolvedValueOnce({ data: { done: true, response: { generateVideoResponse: { generatedSamples: [{ video: { uri } }] } } } })
    .mockRejectedValueOnce(new Error('cannot fetch the CDN blob'));
  const channel = { ...config.channels[0], apiFormat: 'gemini' as const, apiKey: 'mock-key' };
  const result = await pollVideoGenerationTask({ ...config, channels: [channel] }, { id: 'operations/123', model: 'sample', provider: 'gemini' });
  expect(get.mock.calls[1][0]).toBe(uri);
  expect(get.mock.calls[1][1]?.headers).toBeUndefined();
  expect(result).toMatchObject({ status: 'completed', result: { url: uri } });
});

it('uses a header for same-origin video downloads and never stores the key in the URL', async () => {
  const uri = origin + '/v1beta/files/sample:download';
  const get = vi.spyOn(axios, 'get')
    .mockResolvedValueOnce({ data: { done: true, response: { generateVideoResponse: { generatedSamples: [{ video: { uri } }] } } } })
    .mockRejectedValueOnce(new Error('download unavailable'));
  const channel = { ...config.channels[0], apiFormat: 'gemini' as const, apiKey: 'mock-key' };
  const result = await pollVideoGenerationTask({ ...config, channels: [channel] }, { id: 'operations/123', model: 'sample', provider: 'gemini' });
  expect(get.mock.calls[1][1]?.headers).toHaveProperty('x-goog-api-key', 'mock-key');
  expect(result).toMatchObject({ status: 'completed', result: { url: uri } });
});

it('does not send the provider bearer token on cross-origin plugin downloads', async () => {
  const request = vi.spyOn(axios, 'request').mockResolvedValue({ data: {} });
  await runModelPlugin({
    capability: 'video', config,
    script: "await http.get('/videos/id'); return http.get('https://cdn.example/video');",
  });
  expect(request.mock.calls[0][0].headers).toHaveProperty('Authorization');
  expect(request.mock.calls[1][0].headers).not.toHaveProperty('Authorization');
});

it('polls the Gemini video template on its native path and keeps signed CDN URLs intact', async () => {
  const uri = 'https://cdn.example/video.mp4?signature=test';
  const request = vi.spyOn(axios, 'request')
    .mockResolvedValueOnce({ data: { name: 'operations/job' } })
    .mockResolvedValueOnce({ data: { done: true, response: { generateVideoResponse: { generatedSamples: [{ video: { uri } }] } } } });
  const result = await runModelPlugin({ capability: 'video', config, script: getPluginTemplates().video[1].script });
  expect(result).toEqual({ url: uri });
  expect(request.mock.calls[1][0].url).toBe(origin + '/v1beta/operations/job');
});
