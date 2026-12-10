import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkbenchActions } from './workbench-actions';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function renderActions(compact: boolean) {
  vi.stubGlobal('matchMedia', () => ({ matches: compact, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const action = vi.fn();
  const view = render(<WorkbenchActions><nav><button onClick={action}>任务</button></nav><input aria-label="面板状态" defaultValue="保留" /></WorkbenchActions>);
  return { action, ...view };
}

describe('responsive workbench actions', () => {
  it('keeps desktop actions directly available', () => {
    renderActions(false);
    expect(screen.queryByRole('button', { name: '更多操作' })).toBeNull();
    expect(screen.getByRole('button', { name: '任务' })).toBeTruthy();
  });

  it('reveals phone actions, closes after use and preserves mounted state', () => {
    const { action } = renderActions(true);
    expect(screen.queryByRole('button', { name: '任务' })).toBeNull();
    const trigger = screen.getByRole('button', { name: '更多操作' });
    fireEvent.click(trigger);
    fireEvent.change(screen.getByRole('textbox', { name: '面板状态' }), { target: { value: '已更新' } });
    fireEvent.click(screen.getByRole('button', { name: '任务' }));
    expect(action).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: '任务' })).toBeNull();
    fireEvent.click(trigger);
    expect((screen.getByRole('textbox', { name: '面板状态' }) as HTMLInputElement).value).toBe('已更新');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });
});
