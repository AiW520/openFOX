import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { nanoid } from 'nanoid';
import { classifyApiAccountError } from '../../utils/api-auth-error-event';
import {
  DEFAULT_MODEL_API_BASE_URL,
  isSavedOpenFoxBaseUrl,
  normalizeSavedProviderBaseUrl,
  OPENFOX_KEYS_URL,
  OPENFOX_WALLET_URL,
} from '../../utils/provider-base-url';
import {
  LEGACY_DEFAULT_PROVIDER_PROFILE_ID,
  createRouteConfig,
  geminiSettings,
  getActiveInvocationPreset,
  invocationPresetsSettings,
  providerCatalogsSettings,
  providerProfilesSettings,
  providerPricingCacheSettings,
  resolveInvocationRoute,
  settingsManager,
  updateActiveInvocationRouteModel,
  type ProviderProfile,
} from '../../utils/settings-manager';
import { isManagedProviderProfile } from './provider-toggle-utils';
import {
  consumeProviderSettingsNavigation,
  SETTINGS_PROVIDER_NAV_EVENT,
} from './provider-settings-navigation';
import { runtimeModelDiscovery } from '../../utils/runtime-model-discovery';
import {
  openFoxMediaEndpoints,
  openFoxModelEndpoint,
} from '../../constants/openfox-media-endpoints';
import './openfox-settings.scss';

export const OPENFOX_API_URL = DEFAULT_MODEL_API_BASE_URL;

const CAPABILITIES = {
  supportsModelsEndpoint: true,
  supportsText: true,
  supportsImage: true,
  supportsVideo: true,
  supportsAudio: true,
  supportsTools: true,
};

function createProfile(index: number): ProviderProfile {
  return {
    id: `provider-${nanoid(10)}`,
    name: `供应商 ${index}`,
    providerType: 'openai-compatible',
    baseUrl: OPENFOX_API_URL,
    apiKey: '',
    authType: 'bearer',
    enabled: true,
    capabilities: CAPABILITIES,
    mediaEndpoints: [],
    defaultModels: {},
  };
}

function isManagedProfile(profile: ProviderProfile): boolean {
  return (
    profile.id !== LEGACY_DEFAULT_PROVIDER_PROFILE_ID &&
    isManagedProviderProfile(profile.id)
  );
}

function getVisibleProfiles(): ProviderProfile[] {
  return providerProfilesSettings
    .get()
    .filter((profile) => !isManagedProfile(profile));
}

export function OpenFoxApiSettings() {
  const [profiles, setProfiles] = useState<ProviderProfile[]>(() =>
    providerProfilesSettings.get()
  );
  const [selectedId, setSelectedId] = useState(() => {
    const available = getVisibleProfiles();
    const activeId =
      resolveInvocationRoute('image').profileId ||
      resolveInvocationRoute('text').profileId;
    return available.some((profile) => profile.id === activeId)
      ? activeId!
      : available[0]?.id || LEGACY_DEFAULT_PROVIDER_PROFILE_ID;
  });
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState(OPENFOX_API_URL);
  const [endpointModelId, setEndpointModelId] = useState('');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [ready, setReady] = useState(false);
  const [, refreshSelection] = useState(0);
  const request = useRef<AbortController | null>(null);
  useSyncExternalStore(
    (listener) => runtimeModelDiscovery.subscribe(listener),
    () => runtimeModelDiscovery.getRevision()
  );

  useEffect(() => {
    const handleNavigation = () => {
      const intent = consumeProviderSettingsNavigation();
      if (intent?.action === 'select') setSelectedId(intent.profileId);
    };
    window.addEventListener(SETTINGS_PROVIDER_NAV_EVENT, handleNavigation);
    handleNavigation();
    return () =>
      window.removeEventListener(SETTINGS_PROVIDER_NAV_EVENT, handleNavigation);
  }, []);

  useEffect(() => {
    const sync = (next: ProviderProfile[] = providerProfilesSettings.get()) => {
      const available = next.filter((profile) => !isManagedProfile(profile));
      setProfiles(next);
      setSelectedId((current) => {
        if (available.some((profile) => profile.id === current)) return current;
        const routeProfileId =
          resolveInvocationRoute('image').profileId ||
          resolveInvocationRoute('text').profileId;
        return available.some((profile) => profile.id === routeProfileId)
          ? routeProfileId!
          : available[0]?.id || LEGACY_DEFAULT_PROVIDER_PROFILE_ID;
      });
    };
    const listener = (next: ProviderProfile[]) => sync(next);
    void settingsManager.waitForInitialization().then(() => {
      sync();
      setReady(true);
    });
    providerProfilesSettings.addListener(listener);
    return () => {
      providerProfilesSettings.removeListener(listener);
      request.current?.abort();
    };
  }, []);

  const visibleProfiles = profiles.filter(
    (profile) => !isManagedProfile(profile)
  );
  const selected =
    visibleProfiles.find((profile) => profile.id === selectedId) ||
    visibleProfiles[0] ||
    null;
  const activeProfileIds = new Set(
    (['image', 'text', 'video', 'audio'] as const)
      .map((type) => resolveInvocationRoute(type).profileId)
      .filter((profileId): profileId is string => Boolean(profileId))
  );
  const discoveryState = runtimeModelDiscovery.getState(
    selected?.id || LEGACY_DEFAULT_PROVIDER_PROFILE_ID
  );
  const models = discoveryState.models;
  const mediaModels = models.filter(
    (model) => model.type === 'image' || model.type === 'video'
  );
  const selectedMediaId = mediaModels.some(
    (model) => model.id === endpointModelId
  )
    ? endpointModelId
    : selected?.mediaEndpoints?.find((item) =>
        mediaModels.some((model) => model.id === item.modelId)
      )?.modelId || mediaModels[0]?.id;
  const selectedMedia = mediaModels.find(
    (model) => model.id === selectedMediaId
  );
  const isOpenFoxProvider = selected
    ? isSavedOpenFoxBaseUrl(selected.baseUrl)
    : false;
  const endpointChoices =
    selectedMedia?.type === 'video'
      ? openFoxMediaEndpoints.video
      : openFoxMediaEndpoints.image;
  const advertisedEndpoint =
    selectedMedia &&
    (selectedMedia.type === 'image' || selectedMedia.type === 'video')
      ? openFoxModelEndpoint(selectedMedia)?.path
      : undefined;

  useEffect(() => {
    let active = true;
    void settingsManager.waitForInitialization().then(() => {
      if (!active || !selected) return;
      const profile =
        providerProfilesSettings
          .get()
          .find((item) => item.id === selected.id) || selected;
      setName(profile.name);
      setBaseUrl(profile.baseUrl);
      setKey(profile.apiKey || '');
      setEndpointModelId(profile.mediaEndpoints?.[0]?.modelId || '');
    });
    return () => {
      active = false;
    };
  }, [selected?.id]);

  const saveProfile = async (discover: boolean) => {
    if (!selected) return;
    if (!name.trim() || !baseUrl.trim()) {
      setStatus('请填写配置名称和 API 地址。');
      return;
    }
    let normalizedUrl: string;
    let savedOrigin: string | undefined;
    let nextOrigin: string;
    try {
      const enteredUrl = new URL(baseUrl.trim());
      if (
        enteredUrl.protocol !== 'https:' ||
        enteredUrl.username ||
        enteredUrl.password ||
        enteredUrl.search ||
        enteredUrl.hash
      ) {
        throw new Error('Invalid API address');
      }
      normalizedUrl = normalizeSavedProviderBaseUrl(enteredUrl.href);
      nextOrigin = new URL(normalizedUrl).origin;
      savedOrigin = selected.baseUrl
        ? new URL(selected.baseUrl).origin
        : undefined;
    } catch {
      setStatus('请填写有效的 HTTPS API 地址。');
      return;
    }
    if (
      selected.apiKey &&
      selected.baseUrl &&
      key.trim() === selected.apiKey &&
      nextOrigin !== savedOrigin
    ) {
      setStatus('API 域名已变更，请填写新供应商的密钥或新增配置。');
      return;
    }
    setBusy(true);
    setStatus('');
    const controller = new AbortController();
    request.current = controller;
    let saved = false;
    try {
      const nextProfile = {
        ...selected,
        name: name.trim(),
        baseUrl: normalizedUrl,
        apiKey: key.trim(),
      };
      await settingsManager.updateSettings({
        ...(selected.id === LEGACY_DEFAULT_PROVIDER_PROFILE_ID
          ? { gemini: { ...geminiSettings.get(), baseUrl: nextProfile.baseUrl, apiKey: nextProfile.apiKey } }
          : {}),
        providerProfiles: providerProfilesSettings
          .get()
          .map((profile) =>
            profile.id === selected.id ? nextProfile : profile
          ),
      }, { requirePersistence: true });
      saved = true;
      setBaseUrl(nextProfile.baseUrl);
      if (discover) {
        const discovered = await runtimeModelDiscovery.discover(
          selected.id,
          nextProfile.baseUrl,
          nextProfile.apiKey,
          [],
          { selectAll: true, signal: controller.signal }
        );
        if (!controller.signal.aborted) {
          setStatus(
            `已连接「${nextProfile.name}」，获取到 ${discovered.length} 个模型。`
          );
        }
      } else if (!controller.signal.aborted) setStatus('配置已保存。');
    } catch (error) {
      const reason = classifyApiAccountError(error);
      if (!controller.signal.aborted)
        setStatus(
          !saved
            ? '保存失败，请检查浏览器存储空间。'
            : reason === 'invalid' || reason === 'missing'
            ? '令牌无效或已过期，请重新填写。'
            : '配置已保存，但获取模型失败，请检查地址、密钥和跨域设置。'
        );
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  const activateProfile = async (profileId: string) => {
    const profile = providerProfilesSettings
      .get()
      .find((item) => item.id === profileId);
    const activePreset = getActiveInvocationPreset();
    if (!profile || !activePreset) return;
    setBusy(true);
    try {
      let profileModels = runtimeModelDiscovery.getState(profileId).models;
      let discoveryFailed = false;
      if (
        !profileModels.length &&
        profile.apiKey.trim() &&
        profile.baseUrl.trim()
      ) {
        try {
          profileModels = await runtimeModelDiscovery.discover(
            profile.id,
            profile.baseUrl,
            profile.apiKey,
            [],
            { selectAll: true }
          );
        } catch {
          discoveryFailed = true;
        }
      }
      const defaultModels = { ...(profile.defaultModels || {}) };
      const nextPreset = { ...activePreset };
      for (const type of ['text', 'image', 'video', 'audio'] as const) {
        const current = resolveInvocationRoute(type);
        const available = profileModels.filter((model) => model.type === type);
        const savedModelIsAvailable =
          !defaultModels[type] ||
          !profileModels.length ||
          available.some((model) => model.id === defaultModels[type]);
        const modelId =
          (savedModelIsAvailable ? defaultModels[type] : undefined) ||
          available.find((model) => model.id === current.modelId)?.id ||
          available[0]?.id ||
          current.modelId;
        if (modelId) defaultModels[type] = modelId;
        nextPreset[type] = createRouteConfig({ profileId, modelId });
      }
      await settingsManager.updateSettings({
        providerProfiles: providerProfilesSettings
          .get()
          .map((item) =>
            item.id === profileId ? { ...profile, defaultModels } : item
          ),
        activePresetId: nextPreset.id,
        invocationPresets: invocationPresetsSettings
          .get()
          .map((preset) => (preset.id === nextPreset.id ? nextPreset : preset)),
      });
      setSelectedId(profileId);
      setStatus(
        discoveryFailed
          ? `已切换到「${profile.name}」，获取模型失败，请检查地址和密钥。`
          : `已切换到「${profile.name}」。`
      );
      refreshSelection((value) => value + 1);
    } finally {
      setBusy(false);
    }
  };

  const addProfile = async () => {
    const profile = createProfile(visibleProfiles.length + 1);
    const nextProfiles = [...providerProfilesSettings.get(), profile];
    await providerProfilesSettings.update(nextProfiles);
    setSelectedId(profile.id);
    setStatus('已预填 OpenFox API 地址，可按供应商修改。请填写 API Key。');
  };

  const removeProfile = async () => {
    if (
      !selected ||
      selected.id === LEGACY_DEFAULT_PROVIDER_PROFILE_ID ||
      !window.confirm(`确定删除「${selected.name}」吗？`)
    )
      return;
    if (activeProfileIds.has(selected.id)) {
      await activateProfile(LEGACY_DEFAULT_PROVIDER_PROFILE_ID);
    }
    const remaining = providerProfilesSettings
      .get()
      .filter((profile) => profile.id !== selected.id);
    await settingsManager.updateSettings({
      providerProfiles: remaining,
      providerCatalogs: providerCatalogsSettings
        .get()
        .filter((catalog) => catalog.profileId !== selected.id),
      providerPricingCache: providerPricingCacheSettings
        .get()
        .filter((cache) => cache.profileId !== selected.id),
      invocationPresets: invocationPresetsSettings.get().map((preset) => {
        const next = { ...preset };
        for (const type of ['text', 'image', 'video', 'audio'] as const) {
          if (next[type].defaultModelRef?.profileId === selected.id) {
            next[type] = { defaultModelRef: null };
          }
        }
        return next;
      }),
    });
    setStatus(`已删除「${selected.name}」。`);
  };
  const saveEndpoint = async (endpoint: string) => {
    if (!selected || !selectedMedia) return;
    const mediaEndpoints = (selected.mediaEndpoints || []).filter(
      (item) => item.modelId !== selectedMedia.id
    );
    const selectedEndpoint = endpointChoices.find((path) => path === endpoint);
    if (selectedEndpoint) {
      mediaEndpoints.push({
        modelId: selectedMedia.id,
        endpoint: selectedEndpoint,
      });
    }
    if (selected.id === LEGACY_DEFAULT_PROVIDER_PROFILE_ID) {
      await geminiSettings.update({ mediaEndpoints });
    } else {
      await providerProfilesSettings.update(
        profiles.map((profile) =>
          profile.id === selected.id ? { ...profile, mediaEndpoints } : profile
        )
      );
    }
    setStatus(`已保存 ${selectedMedia.id} 的接口设置。`);
  };
  const saveDefaultModel = async (
    type: 'image' | 'text' | 'video' | 'audio',
    modelId: string
  ) => {
    if (!selected) return;
    const defaultModels = {
      ...(selected.defaultModels || {}),
      [type]: modelId,
    };
    await providerProfilesSettings.update(
      profiles.map((profile) =>
        profile.id === selected.id ? { ...profile, defaultModels } : profile
      )
    );
    if (activeProfileIds.has(selected.id)) {
      await updateActiveInvocationRouteModel(type, {
        profileId: selected.id,
        modelId,
      });
    }
    refreshSelection((value) => value + 1);
  };
  const modelOptions = useMemo(
    () => ({
      image: models.filter((model) => model.type === 'image'),
      text: models.filter((model) => model.type === 'text'),
      video: models.filter((model) => model.type === 'video'),
      audio: models.filter((model) => model.type === 'audio'),
    }),
    [models]
  );

  return (
    <section className="openfox-api-settings" aria-label="OpenFox API 配置">
      <header className="openfox-api-settings__header">
        <div>
          <span className="openfox-api-settings__eyebrow">OpenAI 兼容接口</span>
          <h3>连接与模型配置</h3>
          <p>保存多家供应商的 API 地址和密钥，并切换当前使用的配置。</p>
        </div>
        <button
          type="button"
          className="openfox-secondary-action"
          onClick={() => void addProfile()}
          disabled={!ready || busy}
        >
          ＋ 新增配置
        </button>
      </header>
      <div className="openfox-api-settings__layout">
        <aside className="openfox-profile-list" aria-label="API 配置列表">
          {visibleProfiles.map((profile) => (
            <button
              key={profile.id}
              type="button"
              className={profile.id === selected?.id ? 'is-active' : ''}
              onClick={() => {
                setSelectedId(profile.id);
                setStatus('');
              }}
              disabled={busy}
            >
              <span className="openfox-profile-list__icon">
                {profile.name.slice(0, 1).toUpperCase()}
              </span>
              <span>
                <strong>{profile.name}</strong>
                <small>{profile.baseUrl || '未填写 API 地址'}</small>
              </span>
              {activeProfileIds.has(profile.id) && <em>当前</em>}
              {profile.id === selected?.id &&
                !activeProfileIds.has(profile.id) && <em>编辑</em>}
            </button>
          ))}
        </aside>
        {selected && (
          <div className="openfox-profile-editor">
            <div className="openfox-profile-editor__title">
              <div>
                <span>
                  {activeProfileIds.has(selected.id) ? '当前使用' : '配置详情'}
                </span>
                <h4>{selected.name}</h4>
              </div>
              <button
                type="button"
                className="openfox-danger-action"
                onClick={() => void removeProfile()}
                disabled={
                  busy || selected.id === LEGACY_DEFAULT_PROVIDER_PROFILE_ID
                }
              >
                删除配置
              </button>
            </div>
            <div className="openfox-api-settings__fields">
              <label>
                配置名称
                <input
                  aria-label="配置名称"
                  value={name}
                  disabled={!ready || busy}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="例如：主账号、备用账号"
                />
              </label>
              <label>
                API 地址
                <input
                  aria-label="API 地址"
                  value={baseUrl}
                  disabled={!ready || busy}
                  onChange={(event) => setBaseUrl(event.target.value)}
                  placeholder="https://api.example.com/v1"
                />
              </label>
              <label className="openfox-api-settings__wide">
                API Key
                <input
                  aria-label="API Key"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  value={key}
                  disabled={!ready || busy}
                  onChange={(event) => setKey(event.target.value)}
                  placeholder="填写该配置的 API Key"
                />
              </label>
            </div>
            <div className="openfox-api-settings__actions">
              <button
                type="button"
                onClick={() => void saveProfile(false)}
                disabled={!ready || busy}
              >
                保存配置
              </button>
              <button
                className="openfox-primary-action"
                type="button"
                onClick={() => void saveProfile(true)}
                disabled={!ready || busy || !key.trim()}
              >
                {busy ? '正在连接…' : '保存并获取模型'}
              </button>
              {!activeProfileIds.has(selected.id) && (
                <button
                  type="button"
                  disabled={busy || !selected.apiKey || !selected.baseUrl}
                  onClick={() =>
                    void activateProfile(selected.id).catch(() =>
                      setStatus('切换失败，请重试。')
                    )
                  }
                >
                  设为当前供应商
                </button>
              )}
            </div>
            <p
              className="openfox-api-settings__status"
              role="status"
              aria-live="polite"
            >
              {status || discoveryState.error}
            </p>
            <div className="openfox-api-settings__guide">
              <strong>
                {isOpenFoxProvider ? 'OpenFox 令牌与余额' : '供应商 API 凭据'}
              </strong>
              <p>API Key 只保存在当前浏览器，切换设备需要重新填写。</p>
              {isOpenFoxProvider && (
                <>
                  <a
                    href={OPENFOX_KEYS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    管理 API Key ↗
                  </a>
                  <a
                    href={OPENFOX_WALLET_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    查看余额 ↗
                  </a>
                </>
              )}
            </div>
            {models.length > 0 && (
              <div className="openfox-model-section">
                <div className="openfox-section-heading">
                  <div>
                    <span>默认模型</span>
                    <p>
                      每组配置独立保存模型选择，切换供应商时同步切换默认模型。
                    </p>
                  </div>
                  <span className="openfox-model-count">
                    {models.length} 个模型
                  </span>
                </div>
                <div className="openfox-model-grid">
                  {(['image', 'text', 'video', 'audio'] as const).map(
                    (type) => (
                      <label key={type}>
                        默认
                        {
                          {
                            image: '图片',
                            text: '文本',
                            video: '视频',
                            audio: '音频',
                          }[type]
                        }
                        模型
                        <select
                          aria-label={`默认${type}模型`}
                          value={
                            selected.defaultModels?.[type] ||
                            (resolveInvocationRoute(type).profileId ===
                            selected.id
                              ? resolveInvocationRoute(type).modelId
                              : '')
                          }
                          onChange={(event) =>
                            void saveDefaultModel(
                              type,
                              event.target.value
                            ).catch(() =>
                              setStatus('保存模型选择失败，请重试。')
                            )
                          }
                        >
                          <option value="">请选择</option>
                          {modelOptions[type].map((model) => (
                            <option key={model.id} value={model.id}>
                              {model.label || model.id}
                            </option>
                          ))}
                        </select>
                      </label>
                    )
                  )}
                </div>
              </div>
            )}
            {isOpenFoxProvider && selectedMedia && (
              <fieldset
                className="openfox-endpoint-section"
                disabled={!ready || busy}
              >
                <legend>模型生成接口</legend>
                <div className="openfox-model-grid">
                  <label>
                    模型
                    <select
                      value={selectedMedia.id}
                      aria-label="模型"
                      onChange={(event) =>
                        setEndpointModelId(event.target.value)
                      }
                    >
                      {mediaModels.map((model) => (
                        <option key={model.id} value={model.id}>
                          {model.label || model.id}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    生成接口
                    <select
                      aria-label="生成接口"
                      value={
                        selected?.mediaEndpoints?.find(
                          (item) => item.modelId === selectedMedia.id
                        )?.endpoint || ''
                      }
                      onChange={(event) =>
                        void saveEndpoint(event.target.value)
                      }
                    >
                      <option value="">
                        自动选择
                        {advertisedEndpoint ? `（${advertisedEndpoint}）` : ''}
                      </option>
                      {endpointChoices.map((path) => (
                        <option key={path} value={path}>
                          {path}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </fieldset>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
