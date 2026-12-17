import { describe, expect, it } from 'vitest';
import {
  attachImageRecoveryRequestId,
  buildImageRecoveryUrl,
  getImageRecoveryRequestId,
  readImageRecoveryRequestId,
} from '../image-generation-recovery-metadata';

describe('image generation recovery metadata', () => {
  it('captures X-Oneapi-Request-Id case-insensitively', () => {
    const response = new Response(null, {
      headers: { 'x-oneapi-request-id': ' upstream-123 ' },
    });

    expect(readImageRecoveryRequestId(response)).toBe('upstream-123');
  });

  it('captures the OpenFox API server request ID', () => {
    const response = new Response(null, { headers: { 'x-request-id': ' server-123 ' } });
    expect(readImageRecoveryRequestId(response)).toBe('server-123');
  });

  it('preserves the captured request id across wrapped failures', () => {
    const error = new Error('Load failed');
    attachImageRecoveryRequestId(error, 'upstream-456');

    expect(getImageRecoveryRequestId(error)).toBe('upstream-456');
  });

  it('builds the OpenFox result lookup URL from a versioned API base', () => {
    expect(
      buildImageRecoveryUrl(
        'https://api.aiw520.com/v1',
        'request id/with symbols'
      )
    ).toBe(
      'https://api.aiw520.com/v1/images/generations/result?request_id=request+id%2Fwith+symbols'
    );
  });
});
