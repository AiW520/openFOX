import { afterEach, describe, expect, it, vi } from 'vitest';
import { API_AUTH_ERROR_EVENT, classifyApiAccountError, classifyApiCredentialError } from '../api-auth-error-event';

vi.mock('../settings-manager', () => ({ geminiSettings: { get: () => ({ apiKey: '' }), update: vi.fn() } }));
import { initializeSettings, promptForApiKey, validateAndEnsureConfig } from '../gemini-api/auth';

afterEach(() => { vi.restoreAllMocks(); window.history.replaceState({}, '', '/'); });

describe('OpenFox token guidance', () => {
  it('opens configuration and cancels generation instead of waiting to auto-submit', async () => {
    const events: Event[] = [];
    const listener = (event: Event) => events.push(event);
    window.addEventListener(API_AUTH_ERROR_EVENT, listener);
    const fetch = vi.spyOn(window, 'fetch');
    try {
      expect(await promptForApiKey()).toBeNull();
      await expect(validateAndEnsureConfig({ baseUrl: 'https://api.openfox.vip/v1', apiKey: '', modelName: 'gpt-image-2' })).rejects.toThrow('操作已取消');
      expect(events).toHaveLength(2);
      expect((events[0] as CustomEvent).detail.reason).toBe('missing');
      expect(fetch).not.toHaveBeenCalled();
      expect(document.querySelector('.api-key-overlay')).toBeNull();
    } finally { window.removeEventListener(API_AUTH_ERROR_EVENT, listener); }
  });

  it('removes URL credentials without consuming them or changing the board', () => {
    window.history.replaceState({}, '', '/?board=kept&apiKey=test-secret&settings=legacy');
    initializeSettings();
    expect(window.location.search).toBe('?board=kept');
  });

  it.each(['无效的令牌', '令牌已过期', 'invalid_token', 'Token expired'])('recognizes New API credential rejection: %s', error => {
    expect(classifyApiAccountError({ error: { message: error } })).toBe('invalid');
  });

  it.each(['insufficient_user_quota', '令牌额度已用尽', '余额不足'])('keeps balance errors separate: %s', error => {
    expect(classifyApiCredentialError(error)).toBeNull();
    expect(classifyApiAccountError(error)).toBe('balance');
  });

  it.each(['HTTP 500', 'Upload token invalid', 'HTTP 429'])('does not open token configuration for unrelated failures: %s', error => {
    expect(classifyApiAccountError(error)).toBeNull();
  });
});
