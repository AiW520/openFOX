import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MobileCanvasToolbar } from '../src/components/canvas/mobile-canvas-toolbar';
import type { CanvasToolbarProps } from '../src/components/canvas/canvas-toolbar';
import type { DrawerProps } from 'antd';

vi.mock('antd', () => ({
    Drawer: ({ open, title, children, onClose }: DrawerProps) => open ? <section role="dialog" aria-label={typeof title === 'string' ? title : undefined}>{children}<button onClick={onClose}>关闭</button></section> : null,
    Segmented: () => null,
    Switch: () => null,
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => {
    const labels: Record<string, string> = { 'canvas.imageTools.more': '更多', 'canvas.toolbar.image': '图片' };
    return labels[key] || key;
} }) }));
vi.mock('../src/lib/canvas/node-registry', () => ({ listNodeDefinitions: () => [], getNodePluginId: () => 'builtin' }));
vi.mock('../src/integration/workflow-dom', () => ({ workflowRoot: () => document.body }));
afterEach(cleanup);

function setup() {
    const action = () => vi.fn();
    const props: CanvasToolbarProps = {
        selectedCount: 0, canvasTool: 'select', canUndo: false, canRedo: false, backgroundMode: 'dots', showImageInfo: false,
        onFocusSelected: action(), onAddImage: action(), onAddVideo: action(), onAddAudio: action(), onAddText: action(), onAddConfig: action(), onAddGroup: action(), onAddExtensionNode: action(),
        onUndo: action(), onRedo: action(), onUpload: action(), onDelete: action(), onClear: action(), onCanvasToolChange: action(), onBackgroundModeChange: action(), onShowImageInfoChange: action(),
    };
    render(<MobileCanvasToolbar {...props} />);
    return props;
}

describe('mobile canvas surfaces', () => {
    it('creates only the chosen node and dismisses its tool surface', () => {
        const props = setup();
        fireEvent.click(screen.getByRole('button', { name: '创建' }));
        expect(props.onAddImage).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: '图片' }));
        expect(props.onAddImage).toHaveBeenCalledOnce();
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('closes tool surfaces when another workbench overlay opens', () => {
        const props = setup();
        fireEvent.click(screen.getByRole('button', { name: '更多', exact: true }));
        expect(screen.getByRole('dialog', { name: '更多' })).toBeTruthy();
        fireEvent(window, new CustomEvent('opentu:workflow:close-overlays'));
        expect(screen.queryByRole('dialog')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: '上传', exact: true }));
        expect(props.onUpload).toHaveBeenCalledOnce();
        expect(props.onClear).not.toHaveBeenCalled();
    });
});
