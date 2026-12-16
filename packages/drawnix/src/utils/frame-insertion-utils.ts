import type { PlaitBoard, PlaitElement, Point } from '@plait/core';
import { RectangleClient, Transforms, getSelectedElements } from '@plait/core';
import { DrawTransforms } from '@plait/draw';
import { isFrameElement, type PlaitFrame } from '../types/frame.types';
import { FrameTransforms } from '../plugins/with-frame';
export type FrameMediaInsertionResult =
  | {
      point: Point;
      size: { width: number; height: number };
      elementId?: string;
    }
  | undefined;

export interface FrameMediaInsertionOptions {
  fit?: 'contain' | 'stretch';
  boardGuard?: () => boolean;
  metadata?: Record<string, unknown>;
}

function assertFrameInsertionBoardCurrent(boardGuard?: () => boolean): void {
  if (boardGuard && !boardGuard()) {
    throw new Error('画板已切换，取消本次插入');
  }
}

function readMetadataString(
  metadata: Record<string, unknown> | undefined,
  key: string
): string | undefined {
  const value = metadata?.[key];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function buildGenerationMetadataPatch(
  metadata: Record<string, unknown> | undefined
): Record<string, unknown> {
  const prompt = readMetadataString(metadata, 'prompt');
  const explicitGenerationPrompt =
    readMetadataString(metadata, 'generationPrompt') ||
    readMetadataString(metadata, 'aiPrompt');
  const generationTaskId = readMetadataString(metadata, 'generationTaskId');
  const generationAnchorId = readMetadataString(metadata, 'generationAnchorId');
  const generationPrompt =
    explicitGenerationPrompt ||
    (generationTaskId || generationAnchorId ? prompt : undefined);
  const patch: Record<string, unknown> = {};

  if (prompt) {
    patch.prompt = prompt;
  }
  if (generationPrompt) {
    patch.aiPrompt = generationPrompt;
    patch.generationPrompt = generationPrompt;
  }
  if (generationTaskId) {
    patch.generationTaskId = generationTaskId;
    if (typeof metadata?.generationNodeId === 'string') patch.generationNodeId = metadata.generationNodeId;
  }
  if (generationAnchorId) {
    patch.generationAnchorId = generationAnchorId;
  }

  return patch;
}

function loadFrameImageElement(imageUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.referrerPolicy = 'no-referrer';
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = imageUrl;
  });
}

function insertFrameMediaElement(
  board: PlaitBoard,
  imageItem: {
    url: string;
    width: number;
    height: number;
    isVideo?: boolean;
    videoType?: 'video';
  },
  point: Point
): PlaitElement | undefined {
  // insertImage 同步追加节点；在同一调用边界内取回元素，避免异步加载使旧下标失效。
  const insertionIndex = board.children.length;
  DrawTransforms.insertImage(board, imageItem, point);
  return board.children[insertionIndex];
}

function fitMediaIntoRegion(
  mediaDimensions: { width: number; height: number },
  regionDimensions: { width: number; height: number }
): { width: number; height: number } {
  const mediaAspect = mediaDimensions.width / mediaDimensions.height;
  const regionAspect = regionDimensions.width / regionDimensions.height;

  if (mediaAspect > regionAspect) {
    return {
      width: regionDimensions.width,
      height: regionDimensions.width / mediaAspect,
    };
  }

  return {
    width: regionDimensions.height * mediaAspect,
    height: regionDimensions.height,
  };
}

export function getSelectedInsertionFrame(
  board: PlaitBoard
): PlaitFrame | null {
  const selectedElements = getSelectedElements(board);
  if (selectedElements.length > 0) {
    const selectedElement = selectedElements[0];
    return selectedElements.length === 1 && isFrameElement(selectedElement)
      ? selectedElement
      : null;
  }

  const savedElementIds = (board as any).appState?.lastSelectedElementIds;
  if (!Array.isArray(savedElementIds) || savedElementIds.length !== 1) {
    return null;
  }

  const savedElement = board.children.find(
    (element) => element.id === savedElementIds[0]
  );
  return savedElement && isFrameElement(savedElement) ? savedElement : null;
}

export async function insertMediaIntoSelectedFrame(
  board: PlaitBoard,
  mediaUrl: string,
  mediaType: 'image' | 'video',
  mediaDimensions?: { width: number; height: number },
  options?: FrameMediaInsertionOptions
): Promise<FrameMediaInsertionResult> {
  assertFrameInsertionBoardCurrent(options?.boardGuard);
  const frame = getSelectedInsertionFrame(board);
  if (!frame) return undefined;

  const frameRect = RectangleClient.getRectangleByPoints(frame.points);
  return insertMediaIntoFrame(
    board,
    mediaUrl,
    mediaType,
    frame.id,
    { width: frameRect.width, height: frameRect.height },
    mediaDimensions,
    undefined,
    options
  );
}

/**
 * 将图片/视频插入到指定 Frame 内部
 *
 * 行为：
 * 1. 查找目标 Frame，获取其矩形区域
 * 2. 计算媒体应该占据的尺寸（contain 模式等比缩放适配目标区域）
 * 3. 将媒体居中放置在目标区域内
 * 4. 插入后绑定到 Frame（设置 frameId）
 *
 * @param board - PlaitBoard 实例
 * @param mediaUrl - 媒体 URL
 * @param mediaType - 'image' | 'video'
 * @param frameId - 目标 Frame 的 ID
 * @param frameDimensions - Frame 的宽高（用于缩放媒体）
 * @param mediaDimensions - 实际媒体的宽高（用于等比缩放，缺省则填满目标区域）
 * @param targetRegion - 可选的目标插入区域（世界坐标），不指定则使用整个 Frame
 */
export async function insertMediaIntoFrame(
  board: PlaitBoard,
  mediaUrl: string,
  mediaType: 'image' | 'video',
  frameId: string,
  frameDimensions: { width: number; height: number },
  mediaDimensions?: { width: number; height: number },
  targetRegion?: { x: number; y: number; width: number; height: number },
  options?: FrameMediaInsertionOptions
): Promise<FrameMediaInsertionResult> {
  assertFrameInsertionBoardCurrent(options?.boardGuard);
  // 查找目标 Frame
  const frameElement = board.children.find(
    (el) => el.id === frameId && isFrameElement(el)
  ) as PlaitFrame | undefined;

  if (!frameElement) {
    console.warn(
      '[insertMediaIntoFrame] Frame not found, skip frame insertion:',
      frameId
    );
    return undefined;
  }

  const frameRect = RectangleClient.getRectangleByPoints(frameElement.points);

  // 确定目标区域：优先使用指定的 targetRegion，否则使用整个 Frame
  const region = targetRegion ?? {
    x: frameRect.x,
    y: frameRect.y,
    width: frameRect.width,
    height: frameRect.height,
  };
  const regionDimensions = { width: region.width, height: region.height };

  // 默认 contain 等比缩放；仅显式要求时才 stretch 铺满 Frame。
  const shouldStretch = options?.fit === 'stretch';
  const shouldLoadImageForContain =
    mediaType === 'image' && !shouldStretch && !mediaDimensions;
  let mediaWidth: number;
  let mediaHeight: number;

  if (shouldStretch) {
    mediaWidth = regionDimensions.width;
    mediaHeight = regionDimensions.height;
  } else if (
    mediaDimensions &&
    mediaDimensions.width > 0 &&
    mediaDimensions.height > 0
  ) {
    const mediaAspect = mediaDimensions.width / mediaDimensions.height;
    const regionAspect = regionDimensions.width / regionDimensions.height;

    if (mediaAspect > regionAspect) {
      mediaWidth = regionDimensions.width;
      mediaHeight = regionDimensions.width / mediaAspect;
    } else {
      mediaHeight = regionDimensions.height;
      mediaWidth = regionDimensions.height * mediaAspect;
    }
  } else if (mediaType === 'video') {
    const fitted = fitMediaIntoRegion(
      { width: 16, height: 9 },
      regionDimensions
    );
    mediaWidth = fitted.width;
    mediaHeight = fitted.height;
  } else {
    mediaWidth = regionDimensions.width;
    mediaHeight = regionDimensions.height;
  }

  // 居中放置在目标区域内
  const insertX = region.x + (region.width - mediaWidth) / 2;
  const insertY = region.y + (region.height - mediaHeight) / 2;
  const insertionPoint: Point = [insertX, insertY];

  let insertedElement: PlaitElement | undefined;

  if (mediaType === 'video') {
    assertFrameInsertionBoardCurrent(options?.boardGuard);
    const videoWithFragment = mediaUrl.includes('#')
      ? mediaUrl
      : `${mediaUrl}#video`;
    insertedElement = insertFrameMediaElement(
      board,
      {
        url: videoWithFragment,
        width: mediaWidth,
        height: mediaHeight,
        isVideo: true,
        videoType: 'video',
      },
      insertionPoint
    );
  } else {
    if (shouldLoadImageForContain) {
      try {
        const image = await loadFrameImageElement(mediaUrl);
        const fitted = fitMediaIntoRegion(
          { width: image.width, height: image.height },
          regionDimensions
        );
        mediaWidth = fitted.width;
        mediaHeight = fitted.height;
      } catch {
        // 图片尺寸不可读时沿用目标区域尺寸，保持插入不中断。
      }
    }

    assertFrameInsertionBoardCurrent(options?.boardGuard);
    insertedElement = insertFrameMediaElement(
      board,
      {
        url: mediaUrl,
        width: mediaWidth,
        height: mediaHeight,
      },
      insertionPoint
    );
  }
  let finalPoint = insertionPoint;
  let finalSize = {
    width: mediaWidth,
    height: mediaHeight,
  };

  // 查找新插入的元素并绑定到 Frame
  if (insertedElement) {
    const insertedElementIndex = board.children.findIndex(
      (element) => element.id === insertedElement?.id
    );
    if (
      mediaType === 'image' &&
      shouldLoadImageForContain &&
      (insertedElement as any).points?.length >= 2 &&
      insertedElementIndex !== -1
    ) {
      const insertedRect = RectangleClient.getRectangleByPoints(
        (insertedElement as any).points
      );
      const centeredRect = {
        x: region.x + (region.width - insertedRect.width) / 2,
        y: region.y + (region.height - insertedRect.height) / 2,
        width: insertedRect.width,
        height: insertedRect.height,
      };
      finalPoint = [centeredRect.x, centeredRect.y];
      finalSize = {
        width: centeredRect.width,
        height: centeredRect.height,
      };
      Transforms.setNode(
        board,
        {
          points: [
            [centeredRect.x, centeredRect.y],
            [
              centeredRect.x + centeredRect.width,
              centeredRect.y + centeredRect.height,
            ],
          ],
        } as any,
        [insertedElementIndex]
      );
    }
    const generationPatch = buildGenerationMetadataPatch(options?.metadata);
    if (Object.keys(generationPatch).length > 0 && insertedElementIndex >= 0) {
      Transforms.setNode(board, generationPatch as any, [insertedElementIndex]);
    }
    FrameTransforms.bindToFrame(board, insertedElement, frameElement);
  }

  return {
    point: finalPoint,
    elementId: insertedElement?.id,
    size: finalSize,
  };
}
