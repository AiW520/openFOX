import './settings-shell.scss';
import { AccentPicker } from './AccentPicker';
import { settingsManager } from '../../utils/settings-manager';
import { getModelVisibilitySettings } from '../../utils/runtime-model-discovery';
import { ImageToolbarSettings } from './image-toolbar-settings';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useDrawnix } from '../../hooks/use-drawnix';
import { Dialog, DialogContent, DialogHeading } from '../dialog/dialog';
import { OpenFoxApiSettings } from './OpenFoxApiSettings';
import {
  hasPendingProviderSelection,
  SETTINGS_PROVIDER_NAV_EVENT,
  type ProviderNavigationIntent,
} from './provider-settings-navigation';
import { LS_KEYS } from '../../constants/storage-keys';
const TtsSettingsPanel = lazy(() =>
  import('../project-drawer/TtsSettingsPanel').then((module) => ({
    default: module.TtsSettingsPanel,
  }))
);
export {
  IMAGE_MODEL_GROUPED_SELECT_OPTIONS as IMAGE_MODEL_GROUPED_OPTIONS,
  VIDEO_MODEL_SELECT_OPTIONS as VIDEO_MODEL_OPTIONS,
} from '../../constants/model-config';

export const SettingsDialog = ({
  container,
}: {
  container: HTMLElement | null;
  initialView?: string;
}) => {
  const { appState, setAppState } = useDrawnix();
  const [tab, setTab] = useState('api');
  const [hideModels, setHideModels] = useState(
    () => getModelVisibilitySettings().hideConfiguredModels
  );
  const [preferenceError, setPreferenceError] = useState('');
  const [cards, setCards] = useState(
    () => localStorage.getItem(LS_KEYS.WORKZONE_CARD_VISIBLE) !== 'false'
  );
  useEffect(() => {
    if (!appState.openSettings) return;
    if (hasPendingProviderSelection()) setTab('api');
    const openProviderTab = (event: Event) => {
      if (
        (event as CustomEvent<ProviderNavigationIntent>).detail?.action ===
        'select'
      ) {
        setTab('api');
      }
    };
    window.addEventListener(SETTINGS_PROVIDER_NAV_EVENT, openProviderTab);
    return () =>
      window.removeEventListener(SETTINGS_PROVIDER_NAV_EVENT, openProviderTab);
  }, [appState.openSettings]);
  const close = () => setAppState((s) => ({ ...s, openSettings: false }));
  return (
    <Dialog
      open={appState.openSettings}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="openfox-settings-dialog" container={container}>
        <header className="fox-settings-heading">
          <DialogHeading>OpenFox 设置</DialogHeading>
          <button type="button" onClick={close} aria-label="关闭设置">
            ×
          </button>
        </header>
        <nav aria-label="设置分类">
          {[
            ['api', 'API 与模型'],
            ['canvas', '画布显示'],
            ['speech', '语音播放'],
          ].map(([value, label]) => (
            <button
              type="button"
              key={value}
              aria-pressed={tab === value}
              onClick={() => setTab(value)}
            >
              {label}
            </button>
          ))}
        </nav>
        <div key={tab} className="fox-settings-body">
          {tab === 'api' && (
            <>
              <OpenFoxApiSettings />
              <label className="fox-setting-check fox-model-visibility">
                <input
                  type="checkbox"
                  checked={hideModels}
                  onChange={async (e) => {
                    const checked = e.target.checked;
                    try {
                      await settingsManager.updateSetting('modelVisibility', {
                        hideConfiguredModels: checked,
                      });
                      setHideModels(checked);
                      setPreferenceError('');
                    } catch {
                      setPreferenceError('模型显示设置保存失败，请重试');
                    }
                  }}
                />{' '}
                隐藏旧版模型（HappyHorse、Gemini Omni、Veo 2/3 等）
              </label>
              {preferenceError && <p role="alert">{preferenceError}</p>}
            </>
          )}
          {tab === 'speech' && (
            <Suspense fallback={<p role="status">正在加载语音设置…</p>}>
              <TtsSettingsPanel />
            </Suspense>
          )}
          {tab === 'canvas' && (
            <>
              <AccentPicker />
              <ImageToolbarSettings>
                <label className="fox-setting-check">
                  <input
                    type="checkbox"
                    checked={cards}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      localStorage.setItem(
                        LS_KEYS.WORKZONE_CARD_VISIBLE,
                        String(checked)
                      );
                      setCards(checked);
                      window.dispatchEvent(
                        new CustomEvent('workzone-visibility-changed')
                      );
                    }}
                  />{' '}
                  显示任务进度卡片
                </label>
              </ImageToolbarSettings>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
