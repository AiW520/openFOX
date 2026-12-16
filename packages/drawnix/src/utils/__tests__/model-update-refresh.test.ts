import { beforeEach, describe, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({
  config: { baseUrl: 'https://api.aiw520.com/v1', apiKey: 'test-only-key' },
  catalogs: [] as any[],
  listeners: new Set<() => void>(),
  fetch: vi.fn(),
  save: vi.fn(),
  defaults: vi.fn(),
}));
vi.mock('../../services/publisher-transport', () => ({ publisherAwareFetch: mock.fetch }));
vi.mock('../settings-manager', () => ({
  LEGACY_DEFAULT_PROVIDER_PROFILE_ID: 'legacy-default',
  settingsManager: { waitForInitialization: async () => undefined, addListener: () => undefined },
  geminiSettings: {
    get: () => mock.config,
    addListener: (fn: () => void) => mock.listeners.add(fn),
    removeListener: (fn: () => void) => mock.listeners.delete(fn),
  },
  providerProfilesSettings: { get: () => [{ id: 'legacy-default', enabled: true, ...mock.config }], addListener: () => undefined },
  invocationPresetsSettings: { addListener: () => undefined, update: mock.defaults },
  providerCatalogsSettings: {
    get: () => mock.catalogs,
    addListener: () => undefined,
    update: mock.save,
  },
}));

const marker = 'openfox-model-catalog-version';
const response = (...ids: string[]) => new Response(JSON.stringify({ data: ids.map(id => ({ id, category: 'image' })) }));
const load = async () => (await import('../runtime-model-discovery')).runtimeModelDiscovery;
const refresh = async (version = '1.1.37') => (await load()).refreshAfterAppUpdate(version);

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ success: true, data: [] })));
  localStorage.clear();
  mock.config = { baseUrl: 'https://api.aiw520.com/v1', apiKey: 'test-only-key' };
  mock.catalogs = [];
  mock.listeners.clear();
  mock.defaults.mockClear();
  mock.save.mockReset().mockImplementation(async (catalogs: any[]) => { mock.catalogs = catalogs; });
  mock.fetch.mockReset().mockImplementation(async () => response('gpt-image-2.6-flare'));
});

describe('model refresh after application update', () => {
  it('coalesces startup calls and skips the successfully saved version across reloads', async () => {
    await Promise.all([refresh(), refresh()]);
    expect(mock.fetch).toHaveBeenCalledTimes(1);
    expect(mock.catalogs[0].selectedModelIds).toEqual(['gpt-image-2.6-flare']);
    expect(localStorage.getItem(marker)).toContain('1.1.37');
    expect(localStorage.getItem(marker)).not.toContain(mock.config.apiKey);
    vi.resetModules();
    await refresh();
    expect(mock.fetch).toHaveBeenCalledTimes(1);
    await refresh('1.1.38');
    expect(mock.fetch).toHaveBeenCalledTimes(2);
  });

  it('skips missing credentials and non-OpenFox endpoints', async () => {
    mock.config.apiKey = '';
    await refresh();
    mock.config = { apiKey: 'test-only-key', baseUrl: 'https://example.org/v1' };
    await refresh();
    expect(mock.fetch).not.toHaveBeenCalled();
    expect(localStorage.getItem(marker)).toBeNull();
  });

  it('refreshes a catalog saved before endpoint discovery once on the same version', async () => {
    await refresh();
    const oldMarker = JSON.parse(localStorage.getItem(marker)!);
    delete oldMarker.mediaEndpoints;
    localStorage.setItem(marker, JSON.stringify(oldMarker));
    vi.resetModules();
    await refresh();
    await refresh();
    expect(mock.fetch).toHaveBeenCalledTimes(2);
  });

  it.each(['network', 'invalid-json', 'empty'])('retains cached models after %s failure and retries at the next startup', async failure => {
    await refresh('1.1.36');
    const before = (await load()).getState().models.map(m => m.id);
    mock.fetch.mockImplementationOnce(async () => {
      if (failure === 'network') throw new Error('unavailable');
      return failure === 'empty' ? response() : new Response('not-json');
    });
    await refresh();
    expect((await load()).getState().models.map(m => m.id)).toEqual(before);
    expect((await load()).getState().status).toBe('error');
    expect(localStorage.getItem(marker)).toContain('1.1.36');
    vi.resetModules();
    await refresh();
    expect(localStorage.getItem(marker)).toContain('1.1.37');
  });

  it('adds new models without reselecting intentionally hidden models or changing defaults', async () => {
    mock.fetch.mockResolvedValueOnce(response('gpt-image-2.6-flare', 'gpt-image-2.6-sunburst'));
    await refresh('1.1.36');
    const store = await load();
    store.applySelection('legacy-default', ['gpt-image-2.6-flare']);
    mock.fetch.mockResolvedValueOnce(response('gpt-image-2.6-flare', 'gpt-image-2.6-sunburst', 'gpt-image-2.6-1k'));
    await refresh();
    expect(store.getState().selectedModelIds).toEqual(['gpt-image-2.6-flare', 'gpt-image-2.6-1k']);
    expect(mock.defaults).not.toHaveBeenCalled();
  });

  it.each([true, false])('discards a changed-credential response (listener notified: %s)', async notify => {
    let finish!: (value: Response) => void;
    mock.fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = refresh();
    await vi.waitFor(() => expect(mock.fetch).toHaveBeenCalledTimes(1));
    mock.config.apiKey = 'replacement-test-key';
    if (notify) mock.listeners.forEach(fn => fn());
    finish(response('gpt-image-2.6-flare'));
    await pending;
    expect((await load()).getState().models).toEqual([]);
    expect(localStorage.getItem(marker)).toBeNull();
    await refresh();
    expect(mock.fetch).toHaveBeenCalledTimes(2);
  });

  it('refreshes changed credentials even on the same version', async () => {
    await refresh();
    mock.config.apiKey = 'replacement-test-key';
    await refresh();
    expect(mock.fetch).toHaveBeenCalledTimes(2);
  });

  it('does not skip a refresh when the saved catalog no longer matches its marker', async () => {
    await refresh();
    mock.catalogs[0].discoveredAt = 1;
    vi.resetModules();
    await refresh();
    expect(mock.fetch).toHaveBeenCalledTimes(2);
  });

  it('does not mark a failed catalog save successful', async () => {
    await refresh('1.1.36');
    mock.save.mockRejectedValueOnce(new Error('storage unavailable'));
    await refresh();
    expect(localStorage.getItem(marker)).toContain('1.1.36');
    expect((await load()).getState().status).toBe('error');
    await refresh();
    expect(localStorage.getItem(marker)).toContain('1.1.37');
  });

  it('preserves selections edited while the refresh is in flight', async () => {
    mock.fetch.mockResolvedValueOnce(response('gpt-image-2.6-flare', 'gpt-image-2.6-sunburst'));
    await refresh('1.1.36');
    let finish!: (value: Response) => void;
    mock.fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = refresh();
    await vi.waitFor(() => expect(mock.fetch).toHaveBeenCalledTimes(2));
    const store = await load();
    store.applySelection('legacy-default', ['gpt-image-2.6-flare']);
    finish(response('gpt-image-2.6-flare', 'gpt-image-2.6-sunburst', 'gpt-image-2.6-1k'));
    await pending;
    expect(store.getState().selectedModelIds).toEqual(['gpt-image-2.6-flare', 'gpt-image-2.6-1k']);
  });

  it('does not overwrite a later manual discovery or mark stale work successful', async () => {
    let finish!: (value: Response) => void;
    mock.fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = refresh();
    await vi.waitFor(() => expect(mock.fetch).toHaveBeenCalledTimes(1));
    const store = await load();
    mock.fetch.mockResolvedValueOnce(response('gpt-image-2.6-1k'));
    await store.discover('legacy-default', mock.config.baseUrl, mock.config.apiKey, [], { selectAll: true });
    finish(response('gpt-image-2.6-flare'));
    await pending;
    expect(store.getState().selectedModelIds).toEqual(['gpt-image-2.6-1k']);
    expect(localStorage.getItem(marker)).toBeNull();
  });
});
