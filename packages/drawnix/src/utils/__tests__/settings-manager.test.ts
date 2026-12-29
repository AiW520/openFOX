import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DRAWNIX_SETTINGS_KEY } from '../../constants/storage';

function createStorageMock(): Storage {
  const store = new Map<string, string>();

  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  } as Storage;
}

function mockSettingsManagerDeps() {
  vi.doMock('../crypto-utils', () => ({
    CryptoUtils: {
      testCrypto: async () => false,
      isEncrypted: () => false,
      decrypt: async (value: string) => value,
      encrypt: async (value: string) => value,
    },
  }));

  vi.doMock('../config-indexeddb-writer', () => ({
    configIndexedDBWriter: {
      saveConfig: async () => undefined,
    },
  }));
}

describe('settings-manager', () => {
  beforeEach(() => {
    vi.resetModules();

    if (typeof globalThis.localStorage?.clear !== 'function') {
      Object.defineProperty(globalThis, 'localStorage', {
        value: createStorageMock(),
        configurable: true,
      });
    }

    if (typeof window === 'undefined') {
      vi.stubGlobal('window', {
        location: {
          search: '',
          href: 'https://example.com/app',
        },
        history: {
          replaceState: () => undefined,
        },
        dispatchEvent: () => true,
      });
    } else {
      Object.assign(window, {
        location: {
          search: '',
          href: 'https://example.com/app',
        },
        history: {
          replaceState: () => undefined,
        },
        dispatchEvent: () => true,
      });
    }

    localStorage.clear();
  });

  it('uses newer compatible defaults for fresh settings and matching model types', async () => {
    mockSettingsManagerDeps();
    const { settingsManager } = await import('../settings-manager');
    const { getStaticModelConfig } = await import('../../constants/model-config');
    const expected = {
      image: 'gpt-image-2.5-sunburst',
      video: 'doubao-seedance-2-5-260628',
      text: 'gpt-6-sol',
      audio: 'suno_music',
    } as const;
    expect(settingsManager.getSettings().gemini).toMatchObject({
      imageModelName: expected.image, videoModelName: expected.video,
      textModelName: expected.text, audioModelName: expected.audio,
    });
    for (const [type, id] of Object.entries(expected)) {
      expect(getStaticModelConfig(id)?.type).toBe(type);
    }
    expect(settingsManager.getSettings().providerProfiles).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'sub2-default',
          name: 'Sub2 API',
          baseUrl: 'https://sub-fox.aiw520.com/v1',
          apiKey: '',
          providerType: 'openai-compatible',
        }),
      ])
    );
    expect(settingsManager.getSettings().providerProfiles).toHaveLength(2);
    expect(settingsManager.getSettings().providerProfiles).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'legacy-default', name: 'OpenFox API', baseUrl: 'https://api.aiw520.com/v1' }),
      ])
    );
  });

  it('keeps the optional default Sub2 profile deleted after user removal', async () => {
    mockSettingsManagerDeps();
    const module = await import('../settings-manager');
    await module.settingsManager.waitForInitialization();
    const profiles = module.providerProfilesSettings.get();
    expect(profiles.some(profile => profile.id === 'sub2-default')).toBe(true);
    await module.providerProfilesSettings.update(profiles.filter(profile => profile.id !== 'sub2-default'));
    vi.resetModules();
    mockSettingsManagerDeps();
    const reloaded = await import('../settings-manager');
    await reloaded.settingsManager.waitForInitialization();
    expect(reloaded.providerProfilesSettings.get().some(profile => profile.id === 'sub2-default')).toBe(false);
  });

  it.each(['https://sub-fox.aiw520.com', 'https://sub-fox.aiw520.com/v1', 'https://sub-fox.aiw520.com/v1beta'])(
    'reuses an existing Sub2 profile at %s without changing its key, name or model selection',
    async baseUrl => {
      mockSettingsManagerDeps();
      const saved = {
        id: 'my-sub2', name: 'My Sub2', baseUrl, apiKey: 'my-sub2-key',
        providerType: 'openai-compatible', authType: 'bearer', enabled: true,
        capabilities: {}, defaultModels: { image: 'gemini-nano-banana-3' },
      };
      const preset = {
        id: 'user-preset', name: 'User preset',
        image: { defaultModelRef: { profileId: saved.id, modelId: 'gemini-nano-banana-3' } },
      };
      localStorage.setItem(DRAWNIX_SETTINGS_KEY, JSON.stringify({
        gemini: { baseUrl: 'https://api.aiw520.com/v1', apiKey: 'openfox-key' },
        providerProfiles: [saved], invocationPresets: [preset], activePresetId: preset.id,
      }));
      const { settingsManager, providerProfilesSettings, resolveInvocationRoute } = await import('../settings-manager');
      await settingsManager.waitForInitialization();
      const profiles = providerProfilesSettings.get();
      expect(profiles).toHaveLength(2);
      expect(profiles.find(profile => profile.id === saved.id)).toMatchObject({
        name: saved.name, baseUrl, apiKey: saved.apiKey, defaultModels: saved.defaultModels,
      });
      expect(profiles.find(profile => profile.id === 'legacy-default')?.apiKey).toBe('openfox-key');
      expect(resolveInvocationRoute('image')).toMatchObject({
        profileId: saved.id, modelId: 'gemini-nano-banana-3', apiKey: saved.apiKey, baseUrl,
      });
      vi.resetModules();
      mockSettingsManagerDeps();
      const reloaded = await import('../settings-manager');
      await reloaded.settingsManager.waitForInitialization();
      expect(reloaded.providerProfilesSettings.get()).toHaveLength(2);
    }
  );

  it('adds both built-in provider entries without replacing a custom legacy provider', async () => {
    mockSettingsManagerDeps();
    localStorage.setItem(DRAWNIX_SETTINGS_KEY, JSON.stringify({
      gemini: { baseUrl: 'https://custom.example/v1', apiKey: 'custom-key' },
    }));
    const { settingsManager } = await import('../settings-manager');
    await settingsManager.waitForInitialization();
    const profiles = settingsManager.getSettings().providerProfiles;
    expect(profiles).toHaveLength(3);
    expect(profiles.find(profile => profile.id === 'legacy-default')).toMatchObject({
      baseUrl: 'https://custom.example/v1', apiKey: 'custom-key',
    });
    expect(profiles.filter(profile => profile.id !== 'legacy-default').every(profile => !profile.apiKey)).toBe(true);
  });

  it.each([
    ['https://api.aiw520.com/v1', 'custom-image', 'veo3.1', 'custom-text'],
    ['https://gateway.example.com/v1', 'gpt-image-2', 'seedance-1.5-pro', 'gpt-5.5'],
  ])('preserves explicit models for %s', async (baseUrl, imageModelName, videoModelName, textModelName) => {
    mockSettingsManagerDeps();
    const gemini = { baseUrl, imageModelName, videoModelName, textModelName };
    localStorage.setItem(DRAWNIX_SETTINGS_KEY, JSON.stringify({ gemini }));
    const { settingsManager } = await import('../settings-manager');
    expect(settingsManager.getSettings().gemini).toMatchObject(gemini);
  });

  it('round-trips the automatic refresh version through settings restore and reload', async () => {
    mockSettingsManagerDeps();
    const { settingsManager, providerCatalogsSettings } = await import('../settings-manager');
    await settingsManager.waitForInitialization();
    // Environment restore uses updateSettings, including provider catalogs.
    await settingsManager.updateSettings({
      providerProfiles: ['versioned', 'legacy', 'invalid'].map((id) => ({
        ...settingsManager.getSettings().providerProfiles[0], id, name: id,
      })),
      providerCatalogs: [
        { profileId: 'versioned', discoveredAt: 1, discoveredModels: [], selectedModelIds: [], lastAutoRefreshVersion: ' 1.2.7 ', discoverySource: 'models-endpoint' },
        { profileId: 'legacy', discoveredAt: 1, discoveredModels: [], selectedModelIds: [] },
        { profileId: 'invalid', discoveredAt: 1, discoveredModels: [], selectedModelIds: [], lastAutoRefreshVersion: 123 as unknown as string },
      ],
    });
    expect(providerCatalogsSettings.get().find((c) => c.profileId === 'versioned')).toMatchObject({ lastAutoRefreshVersion: '1.2.7', discoverySource: 'models-endpoint' });
    expect(providerCatalogsSettings.get().find((c) => c.profileId === 'legacy')?.lastAutoRefreshVersion).toBeUndefined();
    expect(providerCatalogsSettings.get().find((c) => c.profileId === 'invalid')?.lastAutoRefreshVersion).toBeUndefined();
    vi.resetModules();
    mockSettingsManagerDeps();
    const reloaded = await import('../settings-manager');
    await reloaded.settingsManager.waitForInitialization();
    expect(reloaded.providerCatalogsSettings.get().find((c) => c.profileId === 'versioned')).toMatchObject({ lastAutoRefreshVersion: '1.2.7', discoverySource: 'models-endpoint' });
    const { runtimeModelDiscovery } = await import('../runtime-model-discovery');
    expect(runtimeModelDiscovery.getState('versioned').lastAutoRefreshVersion).toBe('1.2.7');
  });

  it.each(['marketplace', 'models-endpoint'] as const)(
    'preserves the %s catalog source across saving and reload', async (discoverySource) => {
      mockSettingsManagerDeps();
      const module = await import('../settings-manager');
      await module.settingsManager.waitForInitialization();
      const profileId = module.providerProfilesSettings.get()[0].id;
      await module.providerCatalogsSettings.update([{
        profileId, discoverySource, discoveredAt: Date.now(),
        discoveredModels: [], selectedModelIds: [],
      }]);
      expect(module.providerCatalogsSettings.get().find((catalog) => catalog.profileId === profileId)?.discoverySource)
        .toBe(discoverySource);
      vi.resetModules();
      mockSettingsManagerDeps();
      const reloaded = await import('../settings-manager');
      await reloaded.settingsManager.waitForInitialization();
      expect(reloaded.providerCatalogsSettings.get().find((catalog) => catalog.profileId === profileId)?.discoverySource)
        .toBe(discoverySource);
    }
  );

  it('preserves provider catalog manual bindings after reload', async () => {
    mockSettingsManagerDeps();

    localStorage.setItem(
      DRAWNIX_SETTINGS_KEY,
      JSON.stringify({
        gemini: {
          apiKey: 'legacy-key',
          baseUrl: 'https://api.aiw520.com/v1',
        },
        providerProfiles: [
          {
            id: 'custom-provider',
            name: 'Custom Provider',
            providerType: 'openai-compatible',
            baseUrl: 'https://api.example.com/v1',
            apiKey: 'custom-key',
            authType: 'bearer',
            enabled: true,
            capabilities: {},
          },
        ],
        providerCatalogs: [
          {
            profileId: 'custom-provider',
            discoveredAt: 1700000000000,
            discoveredModels: [
              {
                id: 'custom-gpt-image',
                label: 'Custom GPT Image',
                shortLabel: 'Custom GPT Image',
                type: 'image',
                vendor: 'GPT',
                tags: ['runtime', 'manual'],
              },
            ],
            selectedModelIds: ['custom-gpt-image'],
            manualBindings: [
              {
                id: 'custom-provider:custom-gpt-image:image:manual:custom-http',
                modelId: 'custom-gpt-image',
                operation: 'image',
                protocol: 'custom-http',
                requestSchema: 'custom-http',
                responseSchema: 'custom-http.image',
                submitPath: '/render',
                priority: 900,
                confidence: 'high',
                source: 'manual',
                metadata: {
                  manualHttp: {
                    method: 'POST',
                    headers: {
                      'X-Custom-Header': '{{params.traceId}}',
                    },
                    bodyType: 'json',
                    bodyTemplate:
                      '{"model":"{{model}}","prompt":"{{prompt}}","images":"{{images}}"}',
                    responseKind: 'image',
                    responsePaths: {
                      imageUrls: 'result.images.*.url',
                      error: 'error.message',
                    },
                  },
                },
              },
            ],
          },
        ],
      })
    );

    const { providerCatalogsSettings } = await import('../settings-manager');
    const catalogs = providerCatalogsSettings.get();
    const customCatalog = providerCatalogsSettings
      .get()
      .find((catalog) => catalog.profileId === 'custom-provider');

    expect(customCatalog).toMatchObject({
      manualBindings: [
        {
          id: 'custom-provider:custom-gpt-image:image:manual:custom-http',
          modelId: 'custom-gpt-image',
          operation: 'image',
          protocol: 'custom-http',
          requestSchema: 'custom-http',
          responseSchema: 'custom-http.image',
          submitPath: '/render',
          priority: 900,
          confidence: 'high',
          source: 'manual',
          metadata: {
            manualHttp: {
              method: 'POST',
              bodyType: 'json',
              responsePaths: {
                imageUrls: 'result.images.*.url',
                error: 'error.message',
              },
            },
          },
        },
      ],
    });

    await providerCatalogsSettings.update(
      catalogs.map((catalog) =>
        catalog.profileId === 'custom-provider'
          ? { ...catalog, signature: 'persisted-after-update' }
          : catalog
      )
    );

    vi.resetModules();
    mockSettingsManagerDeps();

    const reloaded = await import('../settings-manager');
    const reloadedCatalog = reloaded.providerCatalogsSettings
      .get()
      .find((catalog) => catalog.profileId === 'custom-provider');

    expect(reloadedCatalog).toMatchObject({
      signature: 'persisted-after-update',
      manualBindings: [
        {
          id: 'custom-provider:custom-gpt-image:image:manual:custom-http',
          protocol: 'custom-http',
          requestSchema: 'custom-http',
          responseSchema: 'custom-http.image',
          submitPath: '/render',
          metadata: {
            manualHttp: {
              method: 'POST',
              headers: {
                'X-Custom-Header': '{{params.traceId}}',
              },
              bodyType: 'json',
              bodyTemplate:
                '{"model":"{{model}}","prompt":"{{prompt}}","images":"{{images}}"}',
              responseKind: 'image',
              responsePaths: {
                imageUrls: 'result.images.*.url',
                error: 'error.message',
              },
            },
          },
        },
      ],
    });
  });

  it('routes unscoped model ids to a unique reusable custom HTTP provider binding', async () => {
    mockSettingsManagerDeps();

    localStorage.setItem(
      DRAWNIX_SETTINGS_KEY,
      JSON.stringify({
        gemini: {
          apiKey: 'legacy-key',
          baseUrl: 'https://api.aiw520.com/v1',
          imageModelName: 'image-2',
        },
        providerProfiles: [
          {
            id: 'custom-provider',
            name: 'Custom Provider',
            providerType: 'custom',
            baseUrl: 'https://custom.example.com',
            apiKey: 'custom-key',
            authType: 'bearer',
            enabled: true,
            capabilities: {},
          },
        ],
        providerCatalogs: [
          {
            profileId: 'custom-provider',
            discoveredAt: 1700000000000,
            discoveredModels: [
              {
                id: 'image2',
                label: 'image2',
                shortLabel: 'image2',
                type: 'image',
                vendor: 'OTHER',
                tags: ['runtime', 'manual'],
              },
              {
                id: 'image-2',
                label: 'image-2',
                shortLabel: 'image-2',
                type: 'image',
                vendor: 'OTHER',
                tags: ['runtime', 'manual'],
              },
              {
                id: 'gemini',
                label: 'gemini',
                shortLabel: 'gemini',
                type: 'image',
                vendor: 'GEMINI',
                tags: ['runtime', 'manual'],
              },
            ],
            selectedModelIds: ['image2', 'image-2', 'gemini'],
            manualBindings: [
              {
                id: 'custom-provider:image2:image:manual:custom-http',
                modelId: 'image2',
                operation: 'image',
                protocol: 'custom-http',
                requestSchema: 'custom-http',
                responseSchema: 'custom-http.image',
                submitPath: '/render',
                priority: 900,
                confidence: 'high',
                source: 'manual',
                metadata: {
                  manualHttp: {
                    method: 'POST',
                    bodyType: 'json',
                    bodyTemplate: '{"model":"{{model}}","prompt":"{{prompt}}"}',
                    responseKind: 'image',
                    responsePaths: { imageUrls: 'data.*.url' },
                  },
                },
              },
            ],
          },
        ],
      })
    );

    const { settingsManager } = await import('../settings-manager');

    expect(
      settingsManager.resolveInvocationRoute('image', 'image-2')
    ).toMatchObject({
      modelId: 'image-2',
      profileId: 'custom-provider',
      baseUrl: 'https://custom.example.com',
      apiKey: 'custom-key',
      source: 'preset',
    });
    expect(
      settingsManager.resolveInvocationRoute('image', 'gemini')
    ).toMatchObject({
      modelId: 'gemini',
      profileId: 'custom-provider',
      baseUrl: 'https://custom.example.com',
      apiKey: 'custom-key',
      source: 'preset',
    });
  });
});
