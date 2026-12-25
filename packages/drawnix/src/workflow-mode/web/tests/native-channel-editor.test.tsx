import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigProvider } from 'antd';
import { ChannelEditorDrawer } from '../src/components/layout/channel-editor-drawer';
import { readNativeProviderCredentials } from '../../host/native-models';
import { defaultConfig, resolveModelRequestConfig } from '../src/stores/use-config-store';
import i18n from '../src/i18n';

vi.mock('../../host/native-models', () => ({ readNativeProviderCredentials: vi.fn() }));
// These editors load CodeMirror and media APIs, outside the credential form boundary.
vi.mock('../src/components/layout/model-script-editor', () => ({ ModelScriptEditor: () => null }));
vi.mock('../src/components/layout/model-select-modal', () => ({ ModelSelectModal: () => null }));

const channel = { ...defaultConfig.channels[0], models: [] };
const input = (name: string) => screen.getByLabelText(name) as HTMLInputElement;
function editor(props: Partial<React.ComponentProps<typeof ChannelEditorDrawer>> = {}) {
    return <ConfigProvider theme={{ token: { motion: false } }}><ChannelEditorDrawer open channel={channel} onSave={vi.fn()} onClose={vi.fn()} {...props} /></ConfigProvider>;
}

beforeEach(async () => {
    vi.resetAllMocks();
    await i18n.changeLanguage('zh-CN');
    // This is a form-logic test. JSDOM cannot parse Ant Design's :has(:focus-visible)
    // styles combined with Tailwind's escaped class names, or measure drawer layout.
    const computedStyle = window.getComputedStyle(document.createElement('div'));
    vi.spyOn(window, 'getComputedStyle').mockReturnValue(computedStyle);
    vi.stubGlobal('ResizeObserver', class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
    });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('OpenFox channel credentials', () => {
    it('opens with an empty masked key and saves the selected compatible endpoint', () => {
        const onSave = vi.fn();
        render(editor({ onSave }));
        expect(input('API Key').type).toBe('password');
        expect(input('API Key').value).toBe('');
        const endpoint = screen.getByDisplayValue(defaultConfig.baseUrl) as HTMLInputElement;
        expect(endpoint.readOnly).toBe(false);
        fireEvent.change(endpoint, { target: { value: 'https://sub-fox.aiw520.com/v1' } });
        fireEvent.change(input('API Key'), { target: { value: 'manual-key' } });
        expect(onSave).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
        const saved = onSave.mock.calls[0][0];
        expect(resolveModelRequestConfig({ ...defaultConfig, channels: [saved] }, defaultConfig.imageModel))
            .toMatchObject({ baseUrl: 'https://sub-fox.aiw520.com/v1', apiKey: 'manual-key', apiFormat: 'openai' });
        expect(channel.apiKey).toBe('');
        expect(readNativeProviderCredentials).not.toHaveBeenCalled();
    });

    it('keeps a configured key and discards an unsaved replacement on cancel', () => {
        const configured = { ...channel, apiKey: 'saved-key' };
        const onClose = vi.fn();
        const onSave = vi.fn();
        const view = render(editor({ channel: configured, onClose, onSave }));
        expect(input('API Key').value).toBe('saved-key');
        fireEvent.change(input('API Key'), { target: { value: 'unsaved-key' } });
        fireEvent.click(screen.getByRole('button', { name: /取\s*消/ }));
        expect(onClose).toHaveBeenCalledOnce();
        view.rerender(editor({ open: false, channel: null, onSave, onClose }));
        expect(screen.queryByLabelText('API Key')).toBeNull();
        view.rerender(editor({ channel: configured, onClose, onSave }));
        expect(input('API Key').value).toBe('saved-key');
        expect(onSave).not.toHaveBeenCalled();
        expect(readNativeProviderCredentials).not.toHaveBeenCalled();
    });

    it.each([false, true])('clears existing credentials when switching to Sub2 (clear first: %s)', (clearFirst) => {
        const configured = { ...channel, apiKey: 'openfox-key',
            credentials: [{ id: 'old', label: 'old', createdAt: 1, apiKey: 'old-key' }], activeCredentialId: 'old' };
        const onSave = vi.fn();
        render(editor({ channel: configured, onSave }));
        const endpoint = screen.getByDisplayValue(defaultConfig.baseUrl) as HTMLInputElement;
        if (clearFirst) {
            fireEvent.change(endpoint, { target: { value: '' } });
            fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
            expect(onSave).not.toHaveBeenCalled();
        }
        fireEvent.change(endpoint, { target: { value: 'https://sub-fox.aiw520.com/v1' } });
        expect(input('API Key').value).toBe('');
        fireEvent.change(input('API Key'), { target: { value: 'sub2-key' } });
        fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
        expect(onSave.mock.calls[0][0]).toMatchObject({
            baseUrl: 'https://sub-fox.aiw520.com/v1',
            apiKey: 'sub2-key',
        });
        expect(onSave.mock.calls[0][0].credentials).toBeUndefined();
        expect(onSave.mock.calls[0][0].activeCredentialId).toBeUndefined();
        expect(configured.apiKey).toBe('openfox-key');
    });
});
