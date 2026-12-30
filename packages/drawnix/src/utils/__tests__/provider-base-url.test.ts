import { describe, expect, it } from 'vitest';
import { geminiApiBaseUrl, isOpenFoxImageApiBaseUrl, isSub2ApiBaseUrl, isSub2GeminiModel, joinProviderUrl, normalizeModelApiBaseUrl, normalizeSavedProviderBaseUrl, sub2RequestUrl } from '../provider-base-url';

it('uses the IPv4 gateway only on the public site for known Sub2 endpoints', () => {
  const origin = 'https://openfox.vip';
  const sub2 = 'https://sub-fox.aiw520.com';
  const path = '/v1beta/models/gemini-nano-banana-3:streamGenerateContent?alt=sse';
  const gateway = origin + '/api/publisher/sub2' + path;
  expect(sub2RequestUrl(sub2 + path, origin)).toBe(gateway);
  expect(sub2RequestUrl(sub2 + path, 'http://localhost')).toBe(sub2 + path);
  for (const url of [gateway, 'https://api.aiw520.com/v1/models', sub2 + '.test/v1/models',
    sub2 + '/v1/models?key=test', sub2 + '/v1/../admin', sub2 + '/v1/custom']) {
    expect(sub2RequestUrl(url, origin)).toBe(url);
  }
});

it.each([
  ['https://api.aiw520.com/', 'https://api.aiw520.com'],
  ['https://api.aiw520.com/v1/models/', 'https://api.aiw520.com/v1'],
  ['https://api.openfox.vip/v1', 'https://api.aiw520.com/v1'],
  ['https://api.openfox.vip/proxy/', 'https://api.openfox.vip/proxy'],
  ['https://example.com/proxy/models/', 'https://example.com/proxy/v1'],
  ['https://example.com/proxy/v1beta/models', 'https://example.com/proxy/v1beta'],
  ['https://example.com/proxy/v1beta/', 'https://example.com/proxy/v1beta'],
])('keeps saved addresses separate from model discovery for %s', (input, expected) => {
  expect(normalizeSavedProviderBaseUrl(input)).toBe(expected);
});

it('does not treat a hostname as an API path segment', () => {
  expect(joinProviderUrl('https://v1', '/v1beta/models')).toBe('https://v1/v1beta/models');
  expect(normalizeModelApiBaseUrl('https://models')).toBe('https://models/v1');
  expect(normalizeModelApiBaseUrl('https://v1')).toBe('https://v1/v1');
});

it('recognizes only the OpenFox API hosts for image result recovery', () => {
  expect(isOpenFoxImageApiBaseUrl('https://api.aiw520.com/proxy/v1')).toBe(true);
  expect(isOpenFoxImageApiBaseUrl('https://api.openfox.vip/v1')).toBe(true);
  expect(isOpenFoxImageApiBaseUrl('http://api.aiw520.com/v1')).toBe(false);
  expect(isOpenFoxImageApiBaseUrl('https://api.aiw520.com.example/v1')).toBe(false);
});

it('accepts only the documented Sub2 API address forms', () => {
  expect(isSub2ApiBaseUrl('https://sub-fox.aiw520.com/v1')).toBe(true);
  expect(isSub2ApiBaseUrl('https://sub-fox.aiw520.com/v1/models/')).toBe(true);
  expect(isSub2ApiBaseUrl('https://sub-fox.aiw520.com/v1beta')).toBe(true);
  expect(isSub2ApiBaseUrl('https://sub-fox.aiw520.com/v1beta/models/')).toBe(true);
  expect(isSub2GeminiModel('https://sub-fox.aiw520.com/v1', 'gemini-nano-banana-3')).toBe(true);
  expect(isSub2GeminiModel('https://sub-fox.aiw520.com/v1', 'gpt-image-2')).toBe(false);
  expect(geminiApiBaseUrl('https://sub-fox.aiw520.com/v1')).toBe('https://sub-fox.aiw520.com/v1beta');
  expect(normalizeModelApiBaseUrl('https://sub-fox.aiw520.com/v1beta')).toBe('https://sub-fox.aiw520.com/v1');
  for (const value of [
    'http://sub-fox.aiw520.com/v1',
    'https://sub-fox.aiw520.com:443/v1',
    'https://user:pass@sub-fox.aiw520.com/v1',
    'https://sub-fox.aiw520.com/v1?key=leak',
    'https://sub-fox.aiw520.com/proxy/v1',
    'https://sub-fox.aiw520.com.example/v1',
  ]) expect(isSub2ApiBaseUrl(value)).toBe(false);
  expect(normalizeModelApiBaseUrl('https://sub-fox.aiw520.com')).toBe('https://sub-fox.aiw520.com/v1');
  expect(normalizeModelApiBaseUrl('https://sub-fox.aiw520.com/v1/models/')).toBe('https://sub-fox.aiw520.com/v1');
});

describe('normalizeModelApiBaseUrl', () => {
  it('does not append /v1 to an explicit API version', () => {
    expect(normalizeModelApiBaseUrl('https://example.com/proxy/v1beta/')).toBe(
      'https://example.com/proxy/v1beta'
    );
  });
  it('routes saved OpenFox model-list URLs to the current API', () => {
    for (const saved of ['https://api.openfox.vip', 'https://api.openfox.vip/v1/', ' https://api.openfox.vip/v1/models/ ']) {
      expect(normalizeModelApiBaseUrl(saved)).toBe('https://api.aiw520.com/v1');
    }
    expect(normalizeModelApiBaseUrl('https://api.openfox.vip.example/v1')).toBe('https://api.openfox.vip.example/v1');
  });

  it('保留本地及自定义供应商的 HTTP 地址', () => {
    expect(normalizeModelApiBaseUrl('http://localhost:3100')).toBe(
      'http://localhost:3100/v1'
    );
    expect(normalizeModelApiBaseUrl('http://provider.example/v1')).toBe(
      'http://provider.example/v1'
    );
  });
});
