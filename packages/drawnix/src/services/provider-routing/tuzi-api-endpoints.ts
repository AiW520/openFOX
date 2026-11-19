/** Compatibility exports for stored legacy tasks. Legacy providers are disabled. */
export interface TuziApiEndpointSource { name?: string; url: string; description?: string }
export const TUZI_API_SOURCE_URL = 'https://api.openfox.vip';
export const TUZI_API_STATUS_URL = '';
export const TUZI_API_REQUEST_ID_CORS_ENDPOINTS: TuziApiEndpointSource[] = [];
export const TUZI_API_FALLBACK_ENDPOINTS: TuziApiEndpointSource[] = [];
export function normalizeTuziApiEndpointUrl(url?: string | null): string {
  try { return new URL(url || '').origin; } catch { return ''; }
}
export const isTrustedTuziApiBaseUrl = (_url?: string | null): boolean => false;
export const isConfiguredTuziApiBaseUrl = isTrustedTuziApiBaseUrl;
export const isTuziRequestRecoveryBaseUrl = isTrustedTuziApiBaseUrl;
export const isTuziRequestIdCorsBaseUrl = isTrustedTuziApiBaseUrl;
export const isTuziCompatibleBaseUrl = isTrustedTuziApiBaseUrl;
export const parseTuziApiAddressList = (_value: unknown): TuziApiEndpointSource[] => [];
export async function loadTuziApiEndpointSources(): Promise<TuziApiEndpointSource[]> { return []; }
export async function loadTuziApiEndpointBaseUrls(): Promise<string[]> { return []; }
