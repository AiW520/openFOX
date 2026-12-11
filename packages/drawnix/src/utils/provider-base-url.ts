export const OPENFOX_API_ORIGIN = 'https://api.aiw520.com';
export const DEFAULT_MODEL_API_BASE_URL = OPENFOX_API_ORIGIN + '/v1';
export const OPENFOX_KEYS_URL = OPENFOX_API_ORIGIN + '/keys';
export const OPENFOX_WALLET_URL = OPENFOX_API_ORIGIN + '/wallet';

// Recognize only the two OpenFox hosts when migrating saved credentials.
export function isSavedOpenFoxBaseUrl(value: string = ''): boolean {
  return typeof value === 'string' && /^https:\/\/api\.(?:aiw520\.com|openfox\.vip)(?:\/v1(?:\/models)?)?\/*$/i.test(value.trim());
}

export function normalizeModelApiBaseUrl(baseUrl: string): string {
  const trimmed = (baseUrl || '').trim();
  if (!trimmed || isSavedOpenFoxBaseUrl(trimmed)) return DEFAULT_MODEL_API_BASE_URL;

  let normalized = trimmed
    .replace(/^http:\/\/(?=api(?:us)?\.tu-zi\.com(?:[/:]|$))/i, 'https://')
    .replace(/\/+$/, '');
  normalized = normalized.replace(/\/models$/i, '');
  if (!/\/v1$/i.test(normalized)) {
    normalized = `${normalized}/v1`;
  }
  return normalized;
}
