export const OPENFOX_API_ORIGIN = 'https://api.aiw520.com';
export const DEFAULT_MODEL_API_BASE_URL = OPENFOX_API_ORIGIN + '/v1';
const SUB2_ORIGIN = 'https://sub-fox.aiw520.com';
export const DEFAULT_SUB2_API_BASE_URL = SUB2_ORIGIN + '/v1';
export const OPENFOX_KEYS_URL = OPENFOX_API_ORIGIN + '/keys';
export const OPENFOX_WALLET_URL = OPENFOX_API_ORIGIN + '/wallet';

// Keep stored URLs and credential checks on the provider origin. Rewrite only known
// endpoints at send time, and never put a key from a query string in gateway logs.
export function sub2RequestUrl(url: string, origin = globalThis.location?.origin): string {
  if (origin !== 'https://openfox.vip' || !url.startsWith(SUB2_ORIGIN + '/')) return url;
  const path = url.slice(SUB2_ORIGIN.length);
  const openai = /^\/v1\/(?:models|images\/(?:generations|edits)|chat\/completions|responses(?:\/[\w-]+)?|videos(?:\/[\w-]+(?:\/content)?)?|video\/generations|audio\/speech)$/;
  const gemini = /^\/v1beta\/models(?:\/[\w.-]+:(?:generateContent|streamGenerateContent|countTokens)(?:\?alt=sse)?)?$/;
  return openai.test(path) || gemini.test(path) ? origin + '/api/publisher/sub2' + path : url;
}

// Never match the second slash of https:// for a single-label host.
const MODEL_LIST_SUFFIX = /(^|[^/])\/models$/i;
const API_VERSION_SUFFIX = /(?:^|[^/])\/(v\d+(?:beta\d*)?)$/i;

// Recognize only the two OpenFox hosts when migrating saved credentials.
export function isSavedOpenFoxBaseUrl(value = ''): boolean {
  return typeof value === 'string' && /^https:\/\/api\.(?:aiw520\.com|openfox\.vip)(?:\/v1(?:\/models)?)?\/*$/i.test(value.trim());
}

export function isSub2ApiBaseUrl(value = ''): boolean {
  return typeof value === 'string' && /^https:\/\/sub-fox\.aiw520\.com(?:\/v1(?:beta)?(?:\/models)?)?\/*$/i.test(value.trim());
}

export function isSub2GeminiModel(baseUrl: string, modelId: string): boolean {
  return isSub2ApiBaseUrl(baseUrl) && /^(?:models\/)?(?:gemini-|nano-banana)/i.test(modelId);
}

export function isSupportedOpenAiBaseUrl(value = ''): boolean {
  return isSavedOpenFoxBaseUrl(value) || isSub2ApiBaseUrl(value);
}

export function isOpenFoxImageApiBaseUrl(value = ''): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && ['api.aiw520.com', 'api.openfox.vip'].includes(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

// Persist the configured prefix, but accept pasted model-list URLs as before.
export function normalizeSavedProviderBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (MODEL_LIST_SUFFIX.test(trimmed)) return normalizeModelApiBaseUrl(trimmed);
  if (isSavedOpenFoxBaseUrl(trimmed) && trimmed.toLowerCase() !== OPENFOX_API_ORIGIN) {
    return DEFAULT_MODEL_API_BASE_URL;
  }
  return trimmed;
}

export function normalizeModelApiBaseUrl(baseUrl: string): string {
  const trimmed = (baseUrl || '').trim().replace(/\/+$/, '').replace(MODEL_LIST_SUFFIX, '$1');
  if (!trimmed || isSavedOpenFoxBaseUrl(trimmed)) return DEFAULT_MODEL_API_BASE_URL;
  if (isSub2ApiBaseUrl(trimmed)) return DEFAULT_SUB2_API_BASE_URL;

  let normalized = trimmed;
  if (!API_VERSION_SUFFIX.test(normalized)) {
    normalized = `${normalized}/v1`;
  }
  return normalized;
}

/** Join versioned endpoints without dropping a reverse proxy's path prefix. */
export function joinProviderUrl(baseUrl: string, path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const base = baseUrl.replace(/\/+$/, '');
  const endpoint = path.startsWith('/') ? path : '/' + path;
  const version = endpoint.match(/^\/(v\d+(?:beta\d*)?)(?=\/|[?#]|$)/i)?.[1];
  const current = base.match(API_VERSION_SUFFIX)?.[1];
  if (current && version && (
    current.toLowerCase() === version.toLowerCase() ||
    (/^v1(?:beta\d*)?$/i.test(current) && /^v1(?:beta\d*)?$/i.test(version))
  )) {
    return base.slice(0, -current.length - 1) + endpoint;
  }
  return base + endpoint;
}

export function geminiApiBaseUrl(baseUrl: string): string {
  if (isSavedOpenFoxBaseUrl(baseUrl)) return OPENFOX_API_ORIGIN + '/v1beta';
  if (isSub2ApiBaseUrl(baseUrl)) return 'https://sub-fox.aiw520.com/v1beta';
  const base = baseUrl.trim().replace(/\/+$/, '');
  return /(?:^|[^/])\/v1(?:beta)?$/i.test(base) ? base : base + '/v1beta';
}
