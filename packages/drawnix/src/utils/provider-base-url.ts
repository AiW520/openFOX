export const DEFAULT_MODEL_API_BASE_URL = 'https://api.aiw520.com/v1';

// Used only when reading saved settings. Requests always use the current origin.
export function isSavedOpenFoxBaseUrl(value: string = ''): boolean {
  return /^https:\/\/api\.(?:aiw520\.com|openfox\.vip)(?:\/v1)?\/?$/i.test(value);
}

export function normalizeModelApiBaseUrl(baseUrl: string): string {
  const trimmed = (baseUrl || '').trim();
  if (!trimmed) return DEFAULT_MODEL_API_BASE_URL;

  let normalized = trimmed.replace(/\/+$/, '');
  normalized = normalized.replace(/\/models$/i, '');
  if (!/\/v1$/i.test(normalized)) {
    normalized = `${normalized}/v1`;
  }
  return normalized;
}
