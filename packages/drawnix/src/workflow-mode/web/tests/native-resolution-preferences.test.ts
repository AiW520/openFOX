import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { defaultConfig, type AiConfig } from '../src/stores/use-config-store';
import { getNativeParameterValues, setNativeParameterValue } from '../src/integration/native-parameters';
const config: AiConfig = { ...defaultConfig, size: '2048x2048', model: 'test::image', channels: [{ id: 'test', name: 'OpenFox', baseUrl: 'https://api.openfox.vip/v1', apiKey: '', apiFormat: 'openai', opentuProfileId: 'test', models: [{ name: 'image', capability: 'image', parameters: [
  { id: 'resolution', label: '分辨率', valueType: 'enum', defaultValue: '1k', options: ['1k','2k'].map(value => ({ value, label: value })) },
  { id: 'quality', label: '质量', valueType: 'enum', defaultValue: 'high', options: [{ value: 'high', label: '高' }] },
] }] }] };
describe('native default resolution', () => {
  it('applies supported resolution without changing quality', () => {
    expect(getNativeParameterValues(config, config.model, 'image')).toEqual({ resolution: '2k', quality: 'high' });
  });
  it('keeps an explicit per-model choice', () => {
    const nativeParams = setNativeParameterValue(config, config.model, 'image', 'resolution', '1k');
    expect(getNativeParameterValues({ ...config, nativeParams }, config.model, 'image').resolution).toBe('1k');
  });
  it('does not send a resolution the model does not support', () => {
    expect(getNativeParameterValues({ ...config, size: '3840x2160' }, config.model, 'image').resolution).toBe('1k');
  });
});
