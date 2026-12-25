import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CanvasResourcesButton } from './canvas-resources-button';

vi.mock('@plait-board/react-board', () => ({ useBoard: () => ({}) }));
vi.mock('@plait/core', () => ({
  PlaitBoard: { getBoardContainer: () => document.body },
}));
vi.mock('../../i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('lucide-react', () => ({
  ArrowUpRight: () => null,
  Download: () => null,
  ExternalLink: () => null,
  X: () => null,
}));
vi.mock('../tool-button', () => ({
  ToolButton: React.forwardRef<HTMLButtonElement, {
    onClick: () => void;
    'data-testid': string;
    'aria-label': string;
  }>((props, ref) => (
    <button ref={ref} data-testid={props['data-testid']} aria-label={props['aria-label']} onClick={props.onClick} />
  )),
}));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe('CanvasResourcesButton', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  async function render() {
    await act(async () => root.render(<CanvasResourcesButton />));
  }

  function panel() {
    return document.querySelector('[role="dialog"]');
  }

  async function click(selector: string) {
    await act(async () => (document.querySelector(selector) as HTMLButtonElement).click());
  }

  it('never opens automatically, including after remounting without an acknowledgement', async () => {
    await render();
    expect(panel()).toBeNull();
    expect(localStorage.length).toBe(0);
    await act(async () => root.unmount());
    root = createRoot(container);
    await render();
    expect(panel()).toBeNull();
  });

  it('opens a confirmation and visits the official page only after confirmation', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await render();
    await click('[data-testid="toolbar-resources"]');
    expect(panel()?.textContent).toContain('resources.downloadConfirmation');
    expect(panel()?.querySelector('a')).toBeNull();
    expect(open).not.toHaveBeenCalled();
    const confirm = Array.from(panel()?.querySelectorAll('button') ?? []).find(
      (button) => button.textContent === 'resources.confirmDownload'
    );
    await act(async () => confirm?.click());
    expect(open).toHaveBeenCalledExactlyOnceWith(
      'https://openfox.vip',
      '_blank',
      'noopener,noreferrer'
    );
    expect(panel()).toBeNull();
  });

  it('cancels without navigation and can be reopened and dismissed with Escape', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await render();
    await click('[data-testid="toolbar-resources"]');
    const cancel = Array.from(panel()?.querySelectorAll('button') ?? []).find(
      (button) => button.textContent === 'resources.cancel'
    );
    await act(async () => cancel?.click());
    expect(panel()).toBeNull();
    await click('[data-testid="toolbar-resources"]');
    expect(panel()).not.toBeNull();
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(panel()).toBeNull();
    expect(open).not.toHaveBeenCalled();
  });

  it('remains usable when browser storage is blocked', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    await render();
    expect(panel()).toBeNull();
    await click('[data-testid="toolbar-resources"]');
    expect(panel()).not.toBeNull();
  });
});
