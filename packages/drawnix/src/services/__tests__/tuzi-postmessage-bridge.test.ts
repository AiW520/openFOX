// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createTuziSystemToken,
  ensureTuziProviders,
  getTuziBridgeContext,
  getTuziBridgeError,
  getTuziBridgeMode,
  getTuziTokenManagementUrl,
  isTuziBridgeConnected,
  requestTuziParentAuthentication,
  requestTuziParentContext,
  resetTuziBridgeForTests,
  verifyTuziProviders,
} from '../tuzi-postmessage-bridge';
import { getTuziSystemToken } from '../tuzi-token-auth';

afterEach(() => {
  vi.restoreAllMocks();
  resetTuziBridgeForTests();
});

describe('OpenFox standalone account handling', () => {
  it.each(['https://api.tu-zi.com', 'http://192.168.50.207:3200', 'https://frame.example.test'])(
    'keeps the embedded page independent of the parent at %s',
    async origin => {
      const parent = { postMessage: vi.fn() };
      vi.spyOn(window, 'parent', 'get').mockReturnValue(parent as unknown as Window);
      vi.spyOn(document, 'referrer', 'get').mockReturnValue(origin + '/console');

      await expect(requestTuziParentContext()).resolves.toBeNull();
      window.dispatchEvent(new MessageEvent('message', {
        origin,
        source: parent as unknown as Window,
        data: { version: 1, type: 'TUZI_OPENTU_CONTEXT',
          payload: { environment: 'tuzi-api', status: 'ready', userId: '42', systemToken: 'synthetic-token' } },
      }));
      await expect(requestTuziParentContext({ refresh: true })).resolves.toBeNull();
      expect(getTuziBridgeContext()).toBeNull();
      expect(getTuziBridgeMode()).toBe('standalone');
      expect(isTuziBridgeConnected()).toBe(false);
      expect(getTuziBridgeError()).toBeNull();
      expect(getTuziSystemToken()).toBe('');
      expect(window.localStorage.getItem('opentu.tuzi.systemToken.v1')).toBeNull();
      expect(window.localStorage.getItem('opentu.tuzi.systemUserId.v1')).toBeNull();
      await expect(requestTuziParentAuthentication()).resolves.toBe(false);
      await expect(createTuziSystemToken()).rejects.toThrow('可创建系统令牌');
      await expect(ensureTuziProviders(['default'])).rejects.toThrow('请先关联');
      await expect(verifyTuziProviders([{ id: 'provider', fingerprint: 'a'.repeat(64) }])).rejects.toThrow('请先关联');
      expect(parent.postMessage).not.toHaveBeenCalled();
      expect(getTuziTokenManagementUrl()).toBe('https://api.aiw520.com/keys');
    }
  );
});
