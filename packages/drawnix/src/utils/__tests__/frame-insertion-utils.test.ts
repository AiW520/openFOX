import { createTestingBoard, Transforms } from '@plait/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  insertMediaIntoFrame,
  insertMediaIntoSelectedFrame,
} from '../frame-insertion-utils';

vi.mock('@plait/draw', () => ({
  DrawTransforms: {
    insertImage: (board: any, imageItem: any, point: [number, number]) => {
      Transforms.insertNode(
        board,
        {
          id: `mock-image-${board.children.length}`,
          type: 'image',
          ...imageItem,
          points: [
            point,
            [point[0] + imageItem.width, point[1] + imageItem.height],
          ],
          children: [],
        },
        [board.children.length]
      );
    },
  },
}));

function createBoard(children: any[] = []) {
  return createTestingBoard([], children) as any;
}

function createFrame(overrides: Record<string, unknown> = {}) {
  return {
    id: 'frame-1',
    type: 'frame',
    name: 'Slide 1',
    points: [
      [0, 0],
      [1920, 1080],
    ],
    children: [],
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('frame-insertion-utils', () => {
  it('inserts media into the saved selected frame and fits it to the Frame', async () => {
    const board = createBoard([createFrame()]);
    board.appState = { lastSelectedElementIds: ['frame-1'] };

    const result = await insertMediaIntoSelectedFrame(
      board,
      'https://example.com/video.mp4',
      'video',
      { width: 800, height: 600 }
    );

    expect(result).toMatchObject({
      point: [240, 0],
      size: { width: 1440, height: 1080 },
    });
    expect(board.children[1]).toMatchObject({
      type: 'image',
      frameId: 'frame-1',
      isVideo: true,
      points: [
        [240, 0],
        [1680, 1080],
      ],
    });
  });

  it('binds and returns the image inserted after an interleaved canvas update', async () => {
    let finishImageLoad: (() => void) | undefined;

    class PendingImage {
      width = 800;
      height = 400;
      crossOrigin = '';
      referrerPolicy = '';
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;

      set src(_value: string) {
        finishImageLoad = () => this.onload?.();
      }
    }

    vi.stubGlobal('Image', PendingImage);

    const board = createBoard([createFrame()]);
    const insertion = insertMediaIntoFrame(
      board,
      'https://example.com/image.png',
      'image',
      'frame-1',
      { width: 1920, height: 1080 }
    );

    await vi.waitFor(() => expect(finishImageLoad).toBeTypeOf('function'));

    const interleavedElement = {
      id: 'interleaved-element',
      type: 'shape',
      frameId: 'other-frame',
      points: [
        [20, 30],
        [120, 130],
      ],
      children: [],
    };
    board.children.push(interleavedElement);

    finishImageLoad?.();
    const result = await insertion;
    const insertedImage = board.children.find(
      (element: any) => element.url === 'https://example.com/image.png'
    );

    expect(result).toMatchObject({
      elementId: insertedImage.id,
      point: [0, 60],
      size: { width: 1920, height: 960 },
    });
    expect(insertedImage).toMatchObject({
      frameId: 'frame-1',
      points: [
        [0, 60],
        [1920, 1020],
      ],
    });
    expect(interleavedElement).toEqual({
      id: 'interleaved-element',
      type: 'shape',
      frameId: 'other-frame',
      points: [
        [20, 30],
        [120, 130],
      ],
      children: [],
    });
  });

  it('does not insert a delayed Frame image after the board guard changes', async () => {
    let finishImageLoad: (() => void) | undefined;
    let isCurrentBoard = true;

    class PendingImage {
      width = 800;
      height = 400;
      crossOrigin = '';
      referrerPolicy = '';
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;

      set src(_value: string) {
        finishImageLoad = () => this.onload?.();
      }
    }

    vi.stubGlobal('Image', PendingImage);

    const board = createBoard([createFrame()]);
    const insertion = insertMediaIntoFrame(
      board,
      'https://example.com/delayed.png',
      'image',
      'frame-1',
      { width: 1920, height: 1080 },
      undefined,
      undefined,
      { boardGuard: () => isCurrentBoard }
    );

    await vi.waitFor(() => expect(finishImageLoad).toBeTypeOf('function'));
    isCurrentBoard = false;
    finishImageLoad?.();

    await expect(insertion).rejects.toThrow('画板已切换');
    expect(board.children).toEqual([createFrame()]);
  });

  it('binds and returns each concurrent image when loads finish out of order', async () => {
    const pendingLoads = new Map<string, () => void>();

    class PendingImage {
      width = 800;
      height = 400;
      crossOrigin = '';
      referrerPolicy = '';
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;

      set src(value: string) {
        pendingLoads.set(value, () => this.onload?.());
      }
    }

    vi.stubGlobal('Image', PendingImage);

    const board = createBoard([createFrame()]);
    const firstUrl = 'https://example.com/first.png';
    const secondUrl = 'https://example.com/second.png';
    const firstInsertion = insertMediaIntoFrame(
      board,
      firstUrl,
      'image',
      'frame-1'
    );
    const secondInsertion = insertMediaIntoFrame(
      board,
      secondUrl,
      'image',
      'frame-1'
    );

    await vi.waitFor(() => expect(pendingLoads.size).toBe(2));

    pendingLoads.get(secondUrl)?.();
    const secondResult = await secondInsertion;
    pendingLoads.get(firstUrl)?.();
    const firstResult = await firstInsertion;
    const firstImage = board.children.find(
      (element: any) => element.url === firstUrl
    );
    const secondImage = board.children.find(
      (element: any) => element.url === secondUrl
    );

    expect(firstResult.elementId).toBe(firstImage.id);
    expect(secondResult.elementId).toBe(secondImage.id);
    expect(firstResult.elementId).not.toBe(secondResult.elementId);
    expect(firstImage.frameId).toBe('frame-1');
    expect(secondImage.frameId).toBe('frame-1');
  });
});
