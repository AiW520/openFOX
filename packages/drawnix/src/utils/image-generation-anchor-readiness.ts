import type { PlaitBoard } from '@plait/core';
import {
  getCanvasImageError,
  isCanvasImageReady,
  retryCanvasImage,
} from '../services/canvas-image-readiness';
import { workflowCompletionService } from '../services/workflow-completion-service';
import type { PlaitImageGenerationAnchor } from '../types/image-generation-anchor.types';
import type { Task } from '../types/task.types';

function getImageGenerationResultImages(
  board: PlaitBoard,
  anchor: PlaitImageGenerationAnchor,
  tasks: Task[]
) {
  const taskIds = new Set(tasks.map((task) => task.id));
  const resultIds = new Set(
    tasks
      .map(
        (task) =>
          workflowCompletionService.getPostProcessingStatus(task.id)
            ?.firstElementId
      )
      .filter(Boolean)
  );
  if (anchor.resultElementId) {
    resultIds.add(anchor.resultElementId);
  }

  const candidates = board.children.filter(
    (element) =>
      element.type === 'image' &&
      typeof element.url === 'string' &&
      (resultIds.has(element.id) ||
        taskIds.has(element.generationTaskId) ||
        element.generationAnchorId === anchor.id)
  );

  // A history result can be inserted more than once. Old copies (including
  // copies bound to another anchor) must not block this handoff.
  const images = candidates.filter((image) => {
    if (image.generationAnchorId === anchor.id || resultIds.has(image.id)) {
      return true;
    }
    if (image.generationAnchorId) return false;
    const hasSpecificResult = candidates.some(
      (candidate) =>
        candidate.generationTaskId === image.generationTaskId &&
        (candidate.generationAnchorId === anchor.id ||
          resultIds.has(candidate.id))
    );
    return !hasSpecificResult;
  });

  return images;
}

export function getImageGenerationResultLoadError(
  board: PlaitBoard,
  anchor: PlaitImageGenerationAnchor,
  tasks: Task[]
): string | undefined {
  for (const image of getImageGenerationResultImages(board, anchor, tasks)) {
    const error = getCanvasImageError(board, image.id, image.url);
    if (error) return error;
  }
  return undefined;
}

export function retryImageGenerationResultLoads(
  board: PlaitBoard,
  anchor: PlaitImageGenerationAnchor,
  tasks: Task[],
  includePending = false
): boolean {
  let retried = false;
  for (const image of getImageGenerationResultImages(board, anchor, tasks)) {
    if (retryCanvasImage(board, image.id, image.url, includePending)) retried = true;
  }
  return retried;
}

function getResultCoverage(
  board: PlaitBoard,
  anchor: PlaitImageGenerationAnchor,
  tasks: Task[]
) {
  const images = getImageGenerationResultImages(board, anchor, tasks);
  const renderedTaskIds = new Set<string>();
  const untaggedIds = new Set<string>();
  for (const image of images) {
    if (image.generationTaskId) renderedTaskIds.add(image.generationTaskId);
    else untaggedIds.add(image.id);
  }

  // Older canvases may identify a result only by its saved element ID.
  if (untaggedIds.size > 0) {
    const taskIds = new Set([...(anchor.taskIds ?? []), ...tasks.map((task) => task.id)]);
    const owners = new Map<string, string | null>();
    for (const id of taskIds) {
      if (taskIds.size === 1) {
        renderedTaskIds.add(id);
        untaggedIds.clear();
        break;
      }
      const resultId = workflowCompletionService.getPostProcessingStatus(id)?.firstElementId;
      if (resultId) owners.set(resultId, owners.has(resultId) ? null : id);
    }
    for (const imageId of untaggedIds) {
      const owner = owners.get(imageId);
      if (!owner) continue;
      renderedTaskIds.add(owner);
      untaggedIds.delete(imageId);
    }
  }
  return {
    images,
    missingTasks: tasks.filter((task) => !renderedTaskIds.has(task.id)),
    hasUnassignedImages: untaggedIds.size > 0,
  };
}

export function getRecoverableMissingImageTasks(
  board: PlaitBoard,
  anchor: PlaitImageGenerationAnchor,
  tasks: Task[]
): Task[] {
  const { missingTasks, hasUnassignedImages } = getResultCoverage(board, anchor, tasks);
  // An untagged sibling could already be the requested image.
  return hasUnassignedImages ? [] : missingTasks;
}

export function areImageGenerationResultsReady(
  board: PlaitBoard,
  anchor: PlaitImageGenerationAnchor,
  tasks: Task[]
): boolean {
  const { images, missingTasks } = getResultCoverage(board, anchor, tasks);
  if (images.length === 0 || missingTasks.length > 0) {
    return false;
  }

  return images.every((image) =>
    isCanvasImageReady(board, image.id, image.url)
  );
}
