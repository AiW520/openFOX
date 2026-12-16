import type { PlaitElement } from '@plait/core';
import type { GenerationNodeElement } from './generation-node';
import { isGenerationNode } from './generation-node';

/** Canvas-only input snapshot, never interpreted as a new task on load. */
export interface GenerationOrigin {
  version: 1;
  draft: GenerationNodeElement;
}

export function readGenerationOrigin(
  element: PlaitElement | undefined
): GenerationOrigin | undefined {
  const origin = element?.generationOrigin;
  return origin?.version === 1 && isGenerationNode(origin.draft)
    ? origin
    : undefined;
}
