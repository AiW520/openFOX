import { describe, expect, it } from 'vitest';
import {
  normalizeEndpointApiBaseUrl,
  normalizeEndpointUrl,
  resolveEndpointSelectionUrl,
} from '../provider-endpoint-utils';

describe('provider endpoint utils', () => {
  it('keeps endpoint cards on origins while storing versioned API bases', () => {
    expect(normalizeEndpointUrl('https://apius.example.test/')).toBe(
      'https://apius.example.test'
    );
    expect(normalizeEndpointApiBaseUrl('https://apius.example.test')).toBe(
      'https://apius.example.test/v1'
    );
    expect(normalizeEndpointApiBaseUrl('https://apius.example.test/v1')).toBe(
      'https://apius.example.test/v1'
    );
  });

  it('maps a saved /v1 base URL back to the matching endpoint card', () => {
    expect(
      resolveEndpointSelectionUrl('https://apicdn.example.test/v1', [
        'https://api.aiw520.com',
        'https://apius.example.test',
        'https://apicdn.example.test',
      ])
    ).toBe('https://apicdn.example.test');
  });

  it('preserves custom path prefixes when normalizing endpoint bases', () => {
    expect(
      normalizeEndpointApiBaseUrl('https://gateway.example.com/openai')
    ).toBe('https://gateway.example.com/openai/v1');
    expect(
      resolveEndpointSelectionUrl('https://gateway.example.com/openai/v1', [
        'https://gateway.example.com/openai',
      ])
    ).toBe('https://gateway.example.com/openai');
  });
});
