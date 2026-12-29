import 'fake-indexeddb/auto';
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { OPENFOX_API_URL, OpenFoxApiSettings } from './OpenFoxApiSettings';
import { geminiSettings, providerProfilesSettings, resolveInvocationRoute, settingsManager } from '../../utils/settings-manager';
import { runtimeModelDiscovery } from '../../utils/runtime-model-discovery';
import { getModelConfig } from '../../constants/model-config';
import { resolveInvocationPlanFromRoute } from '../../services/provider-routing';
import { generateVideo } from '../../services/media-api/video-api';
import { DRAWNIX_SETTINGS_KEY } from '../../constants/storage';
import { queueProviderSettingsNavigation } from './provider-settings-navigation';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('saves independent media routes and uses the video route for submission and polling', async () => {
  await settingsManager.waitForInitialization();
  const image = getModelConfig('gemini-nano-banana-2.1')!;
  const video = getModelConfig('MiniMax-H3')!;
  const state = runtimeModelDiscovery.getState();
  vi.spyOn(runtimeModelDiscovery, 'getState').mockReturnValue({ ...state, models: [image, video] });
  await geminiSettings.update({ apiKey: 'test-key', mediaEndpoints: [] });
  render(<OpenFoxApiSettings />);
  expect(screen.getByRole('button', { name: /Sub2 API/ })).toBeTruthy();
  const panel = within(screen.getByRole('group', { name: '模型生成接口' }));
  const select = panel.getByLabelText('生成接口') as HTMLSelectElement;
  await waitFor(() => expect(select.closest('fieldset')?.disabled).toBe(false));
  const imagePath = () => resolveInvocationPlanFromRoute('image', image.id)?.binding.submitPath;
  expect(imagePath()).toContain(':generateContent');
  const choose = async (path: string) => {
    fireEvent.change(select, { target: { value: path } });
    await waitFor(() => {
      expect(select.value).toBe(path);
      expect(select.closest('fieldset')?.disabled).toBe(false);
    });
  };
  await choose('/v1/images/generations');
  await waitFor(() => expect(imagePath()).toBe('/v1/images/generations'));
  fireEvent.change(panel.getByLabelText('模型'), { target: { value: video.id } });
  expect(select.value).toBe('');
  for (const path of ['/v1/videos', '/v1/video/generations']) {
    await choose(path);
    const plan = resolveInvocationPlanFromRoute('video', video.id)!;
    const standard = path === '/v1/videos';
    const fetchImpl = vi.fn().mockResolvedValueOnce(Response.json(standard ? { id: 'remote' } : { task_id: 'remote' }))
      .mockResolvedValueOnce(Response.json(standard ? { id: 'remote', status: 'completed', video_url: 'https://cdn.example/movie.mp4' }
        : { code: 'success', data: { task_id: 'remote', status: 'SUCCESS', result_url: 'https://cdn.example/movie.mp4' } }));
    const result = await generateVideo({ model: video.id, prompt: 'test', duration: 5 }, { ...plan.provider, binding: plan.binding, fetchImpl });
    expect(result.url).toBe('https://cdn.example/movie.mp4');
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([`https://api.aiw520.com${path}`, `https://api.aiw520.com${path}/remote`]);
    const { body } = fetchImpl.mock.calls[0][1];
    if (standard) expect(body.get('model')).toBe(video.id);
    else expect(JSON.parse(body)).toMatchObject({ model: video.id, prompt: 'test', duration: 5 });
  }
  fireEvent.change(panel.getByLabelText('模型'), { target: { value: image.id } });
  expect(select.value).toBe('/v1/images/generations');
  await choose('');
  await waitFor(() => expect(imagePath()).toContain(':generateContent'));
  expect(geminiSettings.get().mediaEndpoints).toEqual([{ modelId: video.id, endpoint: '/v1/video/generations' }]);
  expect(JSON.parse(localStorage.getItem(DRAWNIX_SETTINGS_KEY)!).gemini.mediaEndpoints).toEqual(geminiSettings.get().mediaEndpoints);
  const binding = resolveInvocationPlanFromRoute('video', video.id)!.binding;
  const fetchImpl = vi.fn().mockResolvedValueOnce(Response.json({ task_id: 'failed-task' }))
    .mockResolvedValueOnce(Response.json({ code: 'success', data: { status: 'FAILURE', fail_reason: 'provider rejected video' } }));
  await expect(generateVideo({ model: video.id, prompt: 'test' }, {
    baseUrl: 'https://api.aiw520.com/v1', apiKey: 'test-key', binding, fetchImpl,
  })).rejects.toThrow('provider rejected video');
  expect(fetchImpl).toHaveBeenCalledTimes(2);
});

it.each([
  ['保存配置', 'https://api.aiw520.com'],
  ['保存并获取模型', 'https://api.aiw520.com/gateway'],
])('keeps the entered base URL after %s and reopening settings', async (action, url) => {
  await settingsManager.waitForInitialization();
  const previous = settingsManager.getSettings();
  const discover = vi.spyOn(runtimeModelDiscovery, 'discover').mockResolvedValue([]);
  try {
    await geminiSettings.update({ baseUrl: OPENFOX_API_URL, apiKey: 'test-key' });
    const panel = render(<OpenFoxApiSettings />);
    const address = () => screen.getByLabelText('API 地址') as HTMLInputElement;
    await waitFor(() => expect(address().disabled).toBe(false));
    fireEvent.change(address(), { target: { value: url + '/' } });
    fireEvent.click(screen.getByRole('button', { name: action }));
    await screen.findByText(/配置已保存|已连接「/);
    expect(JSON.parse(localStorage.getItem(DRAWNIX_SETTINGS_KEY)!).gemini.baseUrl).toBe(url);
    expect(resolveInvocationRoute('image').baseUrl).toBe(url);
    expect(geminiSettings.get().apiKey).toBe('test-key');
    if (action === '保存并获取模型') expect(discover.mock.calls[0][1]).toBe(url);
    panel.unmount();
    render(<OpenFoxApiSettings />);
    await waitFor(() => expect(address().value).toBe(url));
  } finally {
    cleanup();
    await settingsManager.updateSettings(previous);
  }
});

it('requires a new key on origin changes and saves the new provider without forcing /v1', async () => {
  await settingsManager.waitForInitialization();
  const previous = settingsManager.getSettings();
  const discover = vi.spyOn(runtimeModelDiscovery, 'discover').mockResolvedValue([]);
  try {
    await geminiSettings.update({ baseUrl: OPENFOX_API_URL, apiKey: 'old-test-key' });
    render(<OpenFoxApiSettings />);
    const input = screen.getByLabelText('API 地址') as HTMLInputElement;
    const save = screen.getByRole('button', { name: '保存并获取模型' });
    await waitFor(() => expect((save as HTMLButtonElement).disabled).toBe(false));
    const url = 'https://provider.example.com/api';
    fireEvent.change(input, { target: { value: url } });
    fireEvent.click(save);
    await screen.findByText(/API 域名已变更/);
    expect(discover).not.toHaveBeenCalled();
    expect(geminiSettings.get().baseUrl).toBe(OPENFOX_API_URL);
    fireEvent.change(screen.getByLabelText('API Key'), { target: { value: 'new-test-key' } });
    fireEvent.click(save);
    await screen.findByText(/已连接「/);
    expect(resolveInvocationRoute('image')).toMatchObject({ baseUrl: url, apiKey: 'new-test-key' });
    expect(discover).toHaveBeenCalledTimes(1);
  } finally {
    cleanup();
    await settingsManager.updateSettings(previous);
  }
});

it.each(['保存配置', '保存并获取模型'])('does not report success or use unsaved credentials after a storage failure on %s', async (action) => {
  await settingsManager.waitForInitialization();
  const previous = settingsManager.getSettings();
  const discover = vi.spyOn(runtimeModelDiscovery, 'discover').mockResolvedValue([]);
  try {
    await geminiSettings.update({ baseUrl: OPENFOX_API_URL, apiKey: 'stored-key' });
    render(<OpenFoxApiSettings />);
    const save = screen.getByRole('button', { name: action }) as HTMLButtonElement;
    await waitFor(() => expect(save.disabled).toBe(false));
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('Storage full', 'QuotaExceededError');
    });
    fireEvent.change(screen.getByLabelText('API 地址'), { target: { value: 'https://other.example/v1' } });
    fireEvent.change(screen.getByLabelText('API Key'), { target: { value: 'different-key' } });
    fireEvent.click(save);
    await waitFor(() => expect(write).toHaveBeenCalled());
    await waitFor(() => expect(save.disabled).toBe(false));
    expect(screen.getByRole('status').textContent).toMatch(/保存失败/);
    expect(resolveInvocationRoute('image')).toMatchObject({ baseUrl: OPENFOX_API_URL, apiKey: 'stored-key' });
    expect(discover).not.toHaveBeenCalled();
  } finally {
    cleanup();
    vi.restoreAllMocks();
    await settingsManager.updateSettings(previous);
  }
});

it('persists independent suppliers and switches requests to the selected credentials', async () => {
  const previous = settingsManager.getSettings();
  const initialProfileCount = providerProfilesSettings.get().length;
  vi.spyOn(runtimeModelDiscovery, 'discover').mockResolvedValue([
    getModelConfig('gemini-nano-banana-2.1')!,
  ]);
  render(<OpenFoxApiSettings />);
  const suppliers = [
    { suffix: 'one', baseUrl: OPENFOX_API_URL },
    { suffix: 'two', baseUrl: 'https://two.example.com/v1' },
  ];
  try {
    for (const [index, { suffix, baseUrl }] of suppliers.entries()) {
      await waitFor(() => {
        expect((screen.getByRole('button', { name: /新增配置/ }) as HTMLButtonElement).disabled).toBe(false);
      });
      fireEvent.click(screen.getByRole('button', { name: /新增配置/ }));
      await waitFor(() => {
        expect((screen.getByLabelText('配置名称') as HTMLInputElement).value).toBe(`供应商 ${initialProfileCount + index + 1}`);
        expect((screen.getByLabelText('API 地址') as HTMLInputElement).value).toBe(OPENFOX_API_URL);
        expect((screen.getByLabelText('API Key') as HTMLInputElement).value).toBe('');
      });
      fireEvent.change(screen.getByLabelText('配置名称'), { target: { value: `Supplier ${suffix}` } });
      if (baseUrl !== OPENFOX_API_URL) {
        fireEvent.change(screen.getByLabelText('API 地址'), { target: { value: baseUrl } });
      }
      fireEvent.change(screen.getByLabelText('API Key'), { target: { value: `test-${suffix}` } });
      fireEvent.click(screen.getByRole('button', { name: '保存配置' }));
      await screen.findByText('配置已保存。');
    }
    const profiles = providerProfilesSettings.get();
    const secondProfile = profiles.find(({ name }) => name === 'Supplier two')!;
    fireEvent.click(screen.getByRole('button', { name: /Supplier one/ }));
    const currentPanel = screen.getByLabelText('配置名称') as HTMLInputElement;
    await waitFor(() => expect(currentPanel.value).toBe('Supplier one'));
    act(() =>
      queueProviderSettingsNavigation({ action: 'select', profileId: secondProfile.id })
    );
    await waitFor(() => expect(currentPanel.value).toBe('Supplier two'));
    for (const { suffix, baseUrl } of suppliers) {
      const profile = profiles.find(({ name }) => name === `Supplier ${suffix}`)!;
      expect(profile).toMatchObject({ baseUrl, apiKey: `test-${suffix}` });
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`Supplier ${suffix}`) }));
      fireEvent.click(screen.getByRole('button', { name: '设为当前供应商' }));
      await screen.findByText(`已切换到「Supplier ${suffix}」。`);
      expect(resolveInvocationRoute('image')).toMatchObject({
        profileId: profile.id,
        modelId: 'gemini-nano-banana-2.1',
        baseUrl: profile.baseUrl,
        apiKey: profile.apiKey,
      });
    }
    expect(resolveInvocationRoute('image', { profileId: 'missing', modelId: 'gemini-nano-banana-2.1' })).toMatchObject({
      apiKey: '',
      baseUrl: '',
    });
  } finally {
    await settingsManager.updateSettings(previous);
  }
}, 15_000);
