import { useState, type ReactNode } from 'react';
import { MessagePlugin } from 'tdesign-react';
import {
  IMAGE_TOOLBAR_OPTIONS,
  readImageToolbarPreferences,
  writeImageToolbarPreferences,
  type ImageToolbarPreferences,
} from '../../utils/image-toolbar-preferences';

export function ImageToolbarSettings({ children }: { children?: ReactNode }) {
  const [imageToolbarPreferences, setImageToolbarPreferences] = useState(
    readImageToolbarPreferences
  );
  const updateImageToolbarPreferences = (next: ImageToolbarPreferences) => {
    try {
      writeImageToolbarPreferences(next);
      setImageToolbarPreferences(next);
    } catch (error) {
      console.error('Failed to persist image toolbar preferences:', error);
      MessagePlugin.error('图片工具栏配置保存失败，请重试');
    }
  };

  return (
    <>
      <section className="fox-settings-section">
        <h3>图片工具栏</h3>
        <p>勾选常用工具，将它们固定到工具栏。其他工具仍可在「更多」中找到。</p>
        <div className="settings-dialog__image-tool-grid">
          {IMAGE_TOOLBAR_OPTIONS.map((tool) => {
            const checked = !imageToolbarPreferences.hidden.includes(tool.id);
            return (
              <label className="fox-setting-check" key={tool.id}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={({ target: { checked } }) =>
                    updateImageToolbarPreferences({
                      ...imageToolbarPreferences,
                      hidden: checked
                        ? imageToolbarPreferences.hidden.filter(
                            (id) => id !== tool.id
                          )
                        : [...imageToolbarPreferences.hidden, tool.id],
                    })
                  }
                />
                {tool.label}
              </label>
            );
          })}
        </div>
      </section>
      <section className="fox-settings-section">
        <h3>显示偏好</h3>
        <div className="fox-display-options">
          <label className="fox-setting-check">
            <input
              type="checkbox"
              checked={imageToolbarPreferences.labels}
              onChange={({ target: { checked } }) =>
                updateImageToolbarPreferences({
                  ...imageToolbarPreferences,
                  labels: checked,
                })
              }
            />
            显示工具文字
          </label>
          <label className="fox-setting-check">
            <input
              type="checkbox"
              checked={imageToolbarPreferences.referenceLines}
              onChange={({ target: { checked } }) =>
                updateImageToolbarPreferences({
                  ...imageToolbarPreferences,
                  referenceLines: checked,
                })
              }
            />
            显示参考图连线
          </label>
          {children}
        </div>
      </section>
    </>
  );
}
