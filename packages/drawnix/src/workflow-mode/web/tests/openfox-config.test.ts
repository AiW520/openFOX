import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DRAWNIX_SETTINGS_KEY } from '../../../constants/storage';
vi.mock('../../../utils/config-indexeddb-writer', () => ({ configIndexedDBWriter: { saveConfig: vi.fn(async () => undefined) } }));
vi.mock('../../../utils/crypto-utils', () => ({ CryptoUtils: { testCrypto: async () => false, isEncrypted: () => false, encrypt: async (s: string) => s, decrypt: async (s: string) => s } }));

describe('OpenFox configuration migration', () => {
  it('requires shared credentials before native canvas generation, without copying the token into a channel', async () => {
    const { settingsManager, geminiSettings } = await import('../../../utils/settings-manager');
    await settingsManager.waitForInitialization();
    const { useConfigStore, createModelChannel, encodeChannelModel } = await import('../src/stores/use-config-store');
    const channel = createModelChannel({ id: 'native', opentuProfileId: 'legacy-default', models: [{ name: 'gpt-image-2', capability: 'image' }] });
    const config = { ...useConfigStore.getState().config, channels: [channel] };
    const model = encodeChannelModel(channel.id, 'gpt-image-2');
    expect(useConfigStore.getState().isAiConfigReady(config, model)).toBe(false);
    await geminiSettings.update({ apiKey: 'openfox-test-key' });
    expect(useConfigStore.getState().isAiConfigReady(config, model)).toBe(true);
    expect(channel.apiKey).toBe('');
  });

  beforeEach(() => { vi.resetModules(); localStorage.clear(); });
  it('preserves a custom provider URL and keeps its key paired with that provider', async () => {
    const custom = { baseUrl: 'https://old.example/v1', apiKey: 'custom-test-key' };
    localStorage.setItem(DRAWNIX_SETTINGS_KEY, JSON.stringify({ gemini: custom, providerProfiles: [{ id: 'old', ...custom }] }));
    const { settingsManager, providerProfilesSettings, geminiSettings } = await import('../../../utils/settings-manager');
    await settingsManager.waitForInitialization();
    expect(geminiSettings.get()).toMatchObject(custom);
    const profiles = providerProfilesSettings.get();
    expect(profiles).toEqual(expect.arrayContaining([expect.objectContaining(custom)]));
    expect(profiles.filter(profile => profile.apiKey === custom.apiKey).every(profile => profile.baseUrl === custom.baseUrl)).toBe(true);
  });
  it('retains an existing OpenFox key across initialization', async () => {
    localStorage.setItem(DRAWNIX_SETTINGS_KEY, JSON.stringify({ gemini: { baseUrl: 'https://api.openfox.vip/v1', apiKey: 'openfox-test-key' } }));
    const { settingsManager, geminiSettings } = await import('../../../utils/settings-manager');
    await settingsManager.waitForInitialization();
    expect(geminiSettings.get()).toMatchObject({ baseUrl: 'https://api.aiw520.com/v1', apiKey: 'openfox-test-key' });
  });
  it('joins v1 once and ignores an old local forwarding proxy', async () => {
    const { buildApiUrl, useConfigStore, createModelChannel } = await import('../src/stores/use-config-store');
    useConfigStore.setState(s => ({ config: { ...s.config, proxyEnabled: true, proxyUrl: 'https://old.example' } }));
    expect(buildApiUrl('https://api.aiw520.com/v1/', '/v1/models')).toBe('https://api.aiw520.com/v1/models');
    expect(buildApiUrl('https://api.openfox.vip/v1', '/models')).toBe('https://api.aiw520.com/v1/models');
    expect(() => buildApiUrl('https://api.aiw520.com:9000/v1', '/models')).toThrow();
    expect(buildApiUrl('https://sub-fox.aiw520.com/v1', '/models')).toBe('https://sub-fox.aiw520.com/v1/models');
    expect(() => buildApiUrl('https://old.example/v1', '/models')).toThrow();
    const foreign = createModelChannel({ baseUrl: 'https://old.example', apiKey: 'old-secret',
      credentials: [{ id: 'old', label: 'old', apiKey: 'old-secret', createdAt: 1 }], activeCredentialId: 'old' });
    expect(foreign.apiKey).toBe('');
    expect(foreign.credentials).toBeUndefined();
    expect(foreign.activeCredentialId).toBeUndefined();
    const sub2 = createModelChannel({ baseUrl: 'https://sub-fox.aiw520.com/v1', apiKey: 'sub2-test-key', models: [{ name: 'muse-video', capability: 'video' }] });
    expect(sub2).toMatchObject({ baseUrl: 'https://sub-fox.aiw520.com/v1', apiKey: 'sub2-test-key' });
  });
  it('imports preferences without replacing the shared API identity', async () => {
    const { useConfigStore, createModelChannel } = await import('../src/stores/use-config-store');
    const { importAppConfig, sanitizeConfigForExport } = await import('../src/services/config-file');
    const channel = createModelChannel({ baseUrl: 'https://api.aiw520.com/v1', apiKey: 'openfox-test-key',
      credentials: [{ id: 'extra', label: 'extra', apiKey: 'extra-secret', createdAt: 1 }], activeCredentialId: 'extra' });
    expect(channel.credentials?.[0].apiKey).toBe('extra-secret');
    useConfigStore.setState(state => ({ config: { ...state.config, channels: [channel], apiKey: 'openfox-test-key', baseUrl: channel.baseUrl } }));
    const before = useConfigStore.getState();
    const data = { app: 'infinite-canvas', version: 1, config: { ...before.config, apiKey: 'foreign-key', baseUrl: 'https://old.example', channels: [], systemPrompt: 'Imported preference' }, webdav: before.webdav, promptSources: { sources: [], schedule: {} } };
    await importAppConfig({ text: async () => JSON.stringify(data) } as File);
    expect(useConfigStore.getState().config).toMatchObject({ apiKey: 'openfox-test-key', baseUrl: channel.baseUrl, channels: [channel], systemPrompt: 'Imported preference' });
    const exported = JSON.stringify(sanitizeConfigForExport(useConfigStore.getState().config));
    expect(exported).not.toContain('openfox-test-key');
    expect(exported).not.toContain('extra-secret');
  });

});
