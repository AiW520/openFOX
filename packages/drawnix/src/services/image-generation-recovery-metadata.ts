import { joinProviderUrl } from '../utils/provider-base-url';

export const IMAGE_RECOVERY_REQUEST_ID_HEADER = 'X-Oneapi-Request-Id';

export function buildImageRecoveryUrl(
  baseUrl: string | undefined,
  requestId: string | undefined
): string | undefined {
  const normalizedRequestId = requestId?.trim();
  const normalizedBaseUrl = baseUrl?.trim();
  if (!normalizedRequestId || !normalizedBaseUrl) {
    return undefined;
  }

  try {
    const absoluteBaseUrl = /^[a-z][a-z\d+\-.]*:\/\//i.test(normalizedBaseUrl)
      ? normalizedBaseUrl
      : `https://${normalizedBaseUrl}`;
    const url = new URL(joinProviderUrl(absoluteBaseUrl, '/v1/images/generations/result'));
    url.searchParams.set('request_id', normalizedRequestId);
    return url.toString();
  } catch {
    return undefined;
  }
}

export function readImageRecoveryRequestId(
  response: Pick<Response, 'headers'>
): string | undefined {
  const value = response.headers.get('X-Request-Id')?.trim() ||
    response.headers.get(IMAGE_RECOVERY_REQUEST_ID_HEADER)?.trim();
  return value || undefined;
}

export function attachImageRecoveryRequestId(
  error: unknown,
  requestId?: string
): void {
  if (!requestId || !error || typeof error !== 'object') {
    return;
  }
  (error as { imageRecoveryRequestId?: string }).imageRecoveryRequestId =
    requestId;
}

export function getImageRecoveryRequestId(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }
  const value = (error as { imageRecoveryRequestId?: unknown })
    .imageRecoveryRequestId;
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}
