import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CanvasNode } from '../src/components/canvas/canvas-node';
import { hydrateNodeGenerationContext, yieldGenerationPreparation, type NodeGenerationContext } from '../src/components/canvas/canvas-node-generation';
import { CanvasNodeType } from '../src/types/canvas';

const state = vi.hoisted(() => ({ image: vi.fn(() => ({ source: 'https://example.test/image.png', onError: () => undefined })), convert: vi.fn(async () => 'data:image/png;base64,AA==') }));
vi.mock('../src/hooks/use-stored-media', () => ({ useStoredImage: state.image, useStoredMedia: () => undefined }));
vi.mock('../src/services/image-storage', () => ({ imageToDataUrl: state.convert, subscribeImagePreviews: () => () => undefined, getImagePreviewRevision: () => 0 }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../src/i18n', () => ({ default: { t: (key: string) => key, language: 'zh-CN' } }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('deterministic canvas interaction workload (not browser FPS)', () => {
  it('does not render the image body for 20 zoom steps within the same preview tier', () => {
    const handler = () => undefined;
    const props = { data: { id: 'image', type: CanvasNodeType.Image, title: 'Image', position: { x: 0, y: 0 }, width: 300, height: 200, metadata: { content: 'https://example.test/image.png' } },
      isSelected: false, isRelated: false, isFocusRelated: false, isConnectionTarget: false, isConnecting: false, showPanel: false, showImageInfo: false,
      onMouseDown: handler, onHoverStart: handler, onHoverEnd: handler, onConnectStart: handler, onResizeStart: handler, onResize: handler, onResizeEnd: handler, onContentChange: handler, onTitleChange: handler };
    const view = render(<CanvasNode {...props} scale={0.5} />);
    const initial = state.image.mock.calls.length;
    for (let step = 1; step <= 20; step++) view.rerender(<CanvasNode {...props} scale={0.5 + step / 100} />);
    console.info('image body updates for 20 zoom steps:', state.image.mock.calls.length - initial);
    expect(state.image.mock.calls.length - initial).toBe(0);
    view.rerender(<CanvasNode {...props} scale={4} />);
    expect(state.image.mock.calls.length).toBeGreaterThan(initial);
    const download = vi.fn();
    const updated = { ...props.data, title: 'Updated', metadata: { content: 'https://example.test/new.png', images: [{ id: 'result', status: 'success' as const, content: 'https://example.test/new.png', naturalWidth: 300, naturalHeight: 200, bytes: 1, mimeType: 'image/png' }] } };
    view.rerender(<CanvasNode {...props} data={updated} scale={4} onDownloadBatchImage={download} />);
    expect(view.getByAltText('Updated')).toBeTruthy();
    fireEvent.click(view.getByRole('button', { name: 'common.download' }));
    expect(download).toHaveBeenCalledWith(updated, 'result');
    const replacementDownload = vi.fn();
    view.rerender(<CanvasNode {...props} data={updated} scale={4} onDownloadBatchImage={replacementDownload} />);
    fireEvent.click(view.getByRole('button', { name: 'common.download' }));
    expect(replacementDownload).toHaveBeenCalledWith(updated, 'result');
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('converts one repeated image source once while preserving reference order', async () => {
    const context: NodeGenerationContext = { prompt: '', referenceImages: Array.from({ length: 8 }, (_, index) => ({ id: String(index), name: 'ref', type: 'image/png', storageKey: 'same-image', dataUrl: 'blob:reference' })), referenceVideos: [], referenceAudios: [], textCount: 0, imageCount: 8, videoCount: 0, audioCount: 0 };
    const result = await hydrateNodeGenerationContext(context);
    console.info('conversions for 8 references sharing a source:', state.convert.mock.calls.length);
    expect(result.referenceImages.map(image => image.id)).toEqual(context.referenceImages.map(image => image.id));
    expect(state.convert).toHaveBeenCalledTimes(1);
  });
});


describe('reference preparation failures and cancellation', () => {
  const context: NodeGenerationContext = { prompt: '', referenceImages: [{ id: 'ref', name: 'ref', type: 'image/png', dataUrl: 'blob:ref' }], referenceVideos: [], referenceAudios: [], textCount: 0, imageCount: 1, videoCount: 0, audioCount: 0 };
  it('does no conversion when already canceled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(hydrateNodeGenerationContext(context, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(state.convert).not.toHaveBeenCalled();
  });
  it('rejects results arriving after cancellation', async () => {
    const controller = new AbortController();
    state.convert.mockImplementationOnce(async () => { controller.abort(); return 'data:image/png;base64,AA=='; });
    await expect(hydrateNodeGenerationContext(context, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('can retry a failed conversion on the next submission', async () => {
    state.convert.mockRejectedValueOnce(new Error('read failed'));
    await expect(hydrateNodeGenerationContext(context)).rejects.toThrow('read failed');
    expect((await hydrateNodeGenerationContext(context)).referenceImages[0].dataUrl).toContain('base64');
    expect(state.convert).toHaveBeenCalledTimes(2);
  });
  it('cancels the preparation yield and removes pending work', async () => {
    vi.useFakeTimers();
    try {
      const controller = new AbortController();
      const pending = yieldGenerationPreparation(controller.signal);
      const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
      controller.abort();
      await rejected;
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });
});
