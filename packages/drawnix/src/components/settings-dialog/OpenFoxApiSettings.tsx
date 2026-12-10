import { classifyApiAccountError } from '../../utils/api-auth-error-event';
import { DEFAULT_MODEL_API_BASE_URL, OPENFOX_KEYS_URL, OPENFOX_WALLET_URL } from '../../utils/provider-base-url';
import './openfox-settings.scss';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { geminiSettings, settingsManager, LEGACY_DEFAULT_PROVIDER_PROFILE_ID, updateActiveInvocationRouteModel, resolveInvocationRoute } from '../../utils/settings-manager';
import { runtimeModelDiscovery } from '../../utils/runtime-model-discovery';
import { openFoxMediaEndpoints, resolveOpenFoxMediaEndpoint } from '../../constants/openfox-media-endpoints';

export const OPENFOX_API_URL = DEFAULT_MODEL_API_BASE_URL;

export function OpenFoxApiSettings() {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [ready, setReady] = useState(false);
  const [, refreshSelection] = useState(0);
  const [endpointModel, setEndpointModel] = useState('');
  const request = useRef<AbortController | null>(null);
  useSyncExternalStore(listener => runtimeModelDiscovery.subscribe(listener), () => runtimeModelDiscovery.getRevision());
  const discoveryState = runtimeModelDiscovery.getState();
  const models = discoveryState.models;
  const mediaModels = models.filter(model => model.type === 'image' || model.type === 'video');
  const selectedMedia = mediaModels.find(model => model.id === endpointModel) || mediaModels[0];
  const choices = selectedMedia?.type === 'video' ? openFoxMediaEndpoints.video : openFoxMediaEndpoints.image;
  const advertised = selectedMedia && (selectedMedia.type === 'image' || selectedMedia.type === 'video')
    ? resolveOpenFoxMediaEndpoint(selectedMedia.type, selectedMedia.supportedEndpointTypes) : undefined;
  const selectEndpoint = async (value: string) => {
    if (!selectedMedia) return;
    const endpoint = choices.find(path => path === value);
    const saved = (geminiSettings.get().mediaEndpoints || []).filter(item => item.modelId !== selectedMedia.id);
    if (endpoint) saved.push({ modelId: selectedMedia.id, endpoint });
    setBusy(true);
    try {
      await geminiSettings.update({ mediaEndpoints: saved });
      setStatus(`已保存 ${selectedMedia.id} 的接口设置。`);
    } catch {
      setStatus('保存接口设置失败，请重试。');
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    let active = true;
    void settingsManager.waitForInitialization().then(() => {
      if (!active) return;
      setKey(geminiSettings.get().apiKey || '');
      setReady(true);
    });
    return () => { active = false; request.current?.abort(); };
  }, []);
  const save = async (discover: boolean) => {
    setBusy(true); setStatus('');
    const controller = new AbortController(); request.current = controller;
    try {
      await geminiSettings.update({ baseUrl: OPENFOX_API_URL, apiKey: key.trim() });
      if (discover) {
        const models = await runtimeModelDiscovery.discover(LEGACY_DEFAULT_PROVIDER_PROFILE_ID, OPENFOX_API_URL, key.trim(), [], { selectAll: true, signal: controller.signal });
        if (!controller.signal.aborted) setStatus(`已连接 OpenFox，获取到 ${models.length} 个模型。关闭配置后，请再次点击生成。`);
      } else setStatus('已保存到当前浏览器。关闭配置后，请再次点击生成。');
    } catch (error) {
      const reason = classifyApiAccountError(error);
      if (!controller.signal.aborted) setStatus(reason === 'balance' ? '余额或令牌额度不足，请查看余额或管理令牌额度。' : reason === 'invalid' || reason === 'missing' ? '令牌无效或已过期，请前往令牌管理页面重新创建并粘贴。' : discover ? '获取模型失败，请确认 OpenFox API 已上线、密钥有效且已允许本站跨域访问。' : '保存失败，请检查浏览器存储空间。');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };
  return <section className="openfox-api-settings" style={{ padding: 24, display: 'grid', gap: 18, maxWidth: 720 }} aria-label="OpenFox API 配置">
    <div><h3 style={{ margin: '0 0 8px' }}>连接 OpenFox API</h3><p>两个画布共用同一份配置。粘贴 OpenFox 令牌后获取模型，再返回画布继续创作。</p></div>
    <div className="openfox-api-settings__guide">
      <strong>还没有令牌？</strong>
      <p>在 {new URL(OPENFOX_KEYS_URL).hostname} 的「API 密钥」页点击「创建 API 密钥」，复制后回到这里粘贴。</p>
      <a href={OPENFOX_KEYS_URL} target="_blank" rel="noopener noreferrer">创建 / 管理令牌 ↗</a>
      <a href={OPENFOX_WALLET_URL} target="_blank" rel="noopener noreferrer">查看余额 ↗</a>
    </div>
    <label>API 地址<input aria-label="API 地址" value={OPENFOX_API_URL} readOnly style={{ display: 'block', width: '100%', padding: 12, marginTop: 8 }} /></label>
    <label>API Key<input aria-label="API Key" type="password" autoComplete="off" spellCheck={false} value={key} disabled={!ready || busy} onChange={e => setKey(e.target.value)} placeholder="填写 OpenFox API Key" style={{ display: 'block', width: '100%', padding: 12, marginTop: 8 }} /></label>
    <p style={{ fontSize: 13, margin: 0 }}>密钥保存在当前浏览器。模型请求直接发送到 OpenFox API；更换设备后需重新填写。</p>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
      <button type="button" disabled={!ready || busy} onClick={() => void save(false)} style={{ padding: '10px 18px' }}>保存配置</button>
      <button className="openfox-primary-action" type="button" disabled={!ready || busy || !key.trim()} onClick={() => void save(true)} style={{ padding: '10px 18px' }}>{busy ? '正在处理…' : '保存并获取模型'}</button>
    </div>
    <p role="status" aria-live="polite">{status || discoveryState.error}</p>
    {models.length > 0 && <div style={{ display: 'grid', gap: 12 }}>
      {(['image', 'text', 'video', 'audio'] as const).map(type => <label key={type}>
        默认{{ image: '图片', text: '文本', video: '视频', audio: '音频' }[type]}模型
        <select aria-label={`默认${type}模型`} style={{ display: 'block', width: '100%', padding: 10, marginTop: 6 }} value={resolveInvocationRoute(type).modelId || ''} onChange={e => void updateActiveInvocationRouteModel(type, { profileId: LEGACY_DEFAULT_PROVIDER_PROFILE_ID, modelId: e.target.value }).then(() => refreshSelection(value => value + 1)).catch(() => setStatus('保存模型选择失败，请重试。'))}>
          <option value="">请选择</option>
          {models.filter(model => model.type === type).map(model => <option key={model.id} value={model.id}>{model.id}</option>)}
        </select>
      </label>)}
    </div>}
    {selectedMedia && <fieldset disabled={!ready || busy} style={{ display: 'grid', gap: 10 }}>
      <legend>模型生成接口</legend>
      <label>模型 <select value={selectedMedia.id} onChange={e => setEndpointModel(e.target.value)}>
        {mediaModels.map(model => <option key={model.id} value={model.id}>{model.label || model.id}{model.label && model.label !== model.id ? ` (${model.id})` : ''}</option>)}
      </select></label>
      <label>生成接口 <select value={geminiSettings.get().mediaEndpoints?.find(item => item.modelId === selectedMedia.id)?.endpoint || ''} onChange={e => void selectEndpoint(e.target.value)}>
        <option value="">{advertised ? `自动选择（${advertised}）` : '自动选择'}</option>
        {choices.map(path => <option key={path} value={path}>{path}</option>)}
      </select></label>
    </fieldset>}
  </section>;
}
