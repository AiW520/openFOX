// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useProviderProfiles } from './use-provider-profiles';

const state = vi.hoisted(() => ({
  profiles: [] as Array<{ id: string; name: string; apiKey: string }>,
  listener: undefined as
    | ((profiles: Array<{ id: string; name: string; apiKey: string }>) => void)
    | undefined,
  initialization: Promise<void>,
  completeInitialization: () => undefined,
}));

vi.mock('../utils/settings-manager', () => ({
  settingsManager: {
    waitForInitialization: () => state.initialization,
  },
  providerProfilesSettings: {
    get: () => state.profiles,
    addListener: (listener: typeof state.listener) => {
      state.listener = listener;
    },
    removeListener: () => {
      state.listener = undefined;
    },
  },
}));

describe('useProviderProfiles', () => {
  beforeEach(() => {
    state.profiles = [{ id: 'supplier-a', name: 'Supplier A', apiKey: 'encrypted' }];
    state.listener = undefined;
    state.initialization = new Promise<void>((resolve) => {
      state.completeInitialization = resolve;
    });
  });

  it('refreshes profiles after stored API keys finish decrypting', async () => {
    const { result } = renderHook(() => useProviderProfiles());

    expect(result.current[0]?.apiKey).toBe('encrypted');

    state.profiles = [{ id: 'supplier-a', name: 'Supplier A', apiKey: 'ready' }];
    await act(async () => state.completeInitialization());

    await waitFor(() => expect(result.current[0]?.apiKey).toBe('ready'));
  });
});
