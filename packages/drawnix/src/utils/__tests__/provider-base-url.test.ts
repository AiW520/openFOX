import { describe, expect, it } from 'vitest';
import { isOpenFoxImageApiBaseUrl, joinProviderUrl, normalizeModelApiBaseUrl, normalizeSavedProviderBaseUrl } from '../provider-base-url';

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

  it('将 Tuzi 的 HTTP 地址升级为 HTTPS，避免模型发现预检被重定向', () => {
    expect(normalizeModelApiBaseUrl('http://api.tu-zi.com')).toBe(
      'https://api.tu-zi.com/v1'
    );
    expect(normalizeModelApiBaseUrl('http://apius.tu-zi.com/v1/')).toBe(
      'https://apius.tu-zi.com/v1'
    );
  });

  it('保留本地及非 Tuzi 供应商的 HTTP 地址', () => {
    expect(normalizeModelApiBaseUrl('http://localhost:3100')).toBe(
      'http://localhost:3100/v1'
    );
    expect(normalizeModelApiBaseUrl('http://provider.example/v1')).toBe(
      'http://provider.example/v1'
    );
  });
});
