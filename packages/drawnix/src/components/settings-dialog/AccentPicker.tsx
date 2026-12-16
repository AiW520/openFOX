import { useState, useSyncExternalStore } from 'react';
import { accents, chooseAccent, currentAccent, subscribeAccent, type Accent } from '../../utils/ui-accent';
import './accent-picker.scss';

export function AccentPicker() {
  const selected = useSyncExternalStore(subscribeAccent, currentAccent, currentAccent);
  const [saved, setSaved] = useState(true);
  return (
    <fieldset className="fox-palette">
      <legend>界面主题色</legend>
      <p>两种画布的背景、网格、节点和工具栏一起换色。仅保存在本机，不改变作品配色。</p>
      <div>
        {(Object.keys(accents) as Accent[]).map(id => (
          <label key={id}>
            <input type="radio" name="openfox-accent" checked={selected === id}
              onChange={() => setSaved(chooseAccent(id))} />
            <span>
              <i aria-hidden="true" style={{ background: accents[id].light }}>
                {selected === id && '✓'}
              </i>
              {accents[id].name}
            </span>
          </label>
        ))}
      </div>
      {!saved && <p role="status">浏览器无法保存偏好，本次选择仅在当前页面生效。</p>}
    </fieldset>
  );
}
