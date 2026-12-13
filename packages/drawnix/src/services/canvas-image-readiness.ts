import type { PlaitBoard } from '@plait/core';

interface ImageRender {
  url: string;
  ready: boolean;
  error?: string;
  retry?: () => void;
}

interface BoardImageReadiness {
  images: Map<string, ImageRender>;
  hosts: Map<string, (url: string) => boolean>;
  listeners: Set<() => void>;
}

const boards = new WeakMap<PlaitBoard, BoardImageReadiness>();

function getState(board: PlaitBoard): BoardImageReadiness {
  let state = boards.get(board);
  if (!state) {
    state = { images: new Map(), hosts: new Map(), listeners: new Set() };
    boards.set(board, state);
  }
  return state;
}

// Plait creates the host before React mounts. Keep a way to restart a lost mount.
export function registerCanvasImageHost(
  board: PlaitBoard,
  elementId: string,
  remount: (url: string) => boolean
) {
  const { hosts } = getState(board);
  hosts.set(elementId, remount);
  return () => {
    if (hosts.get(elementId) === remount) hosts.delete(elementId);
  };
}

// Only the actual canvas renderer can acknowledge readiness, not task previews.
export function registerCanvasImage(
  board: PlaitBoard,
  elementId: string,
  url: string,
  retry?: () => void
) {
  const state = getState(board);
  const render: ImageRender = { url, ready: false, retry };
  const notify = () => state.listeners.forEach((listener) => listener());
  state.images.set(elementId, render);
  notify();

  return {
    setReady(ready: boolean) {
      if (state.images.get(elementId) !== render || render.ready === ready) {
        return;
      }
      render.ready = ready;
      if (ready) render.error = undefined;
      notify();
    },
    setError(error: string) {
      if (state.images.get(elementId) !== render) return;
      render.ready = false;
      render.error = error;
      notify();
    },
    dispose() {
      if (state.images.get(elementId) === render) {
        state.images.delete(elementId);
        notify();
      }
    },
  };
}

export function getCanvasImageError(
  board: PlaitBoard,
  elementId: string,
  url: string
): string | undefined {
  const render = boards.get(board)?.images.get(elementId);
  return render?.url === url ? render.error : undefined;
}

// Reload the mounted result rather than inserting another copy or regenerating.
export function retryCanvasImage(
  board: PlaitBoard,
  elementId: string,
  url: string,
  includePending = false
): boolean {
  const state = boards.get(board);
  const render = state?.images.get(elementId);
  if (render?.url !== url || !render.retry) {
    return includePending && !isCanvasImageReady(board, elementId, url)
      ? state?.hosts.get(elementId)?.(url) ?? false
      : false;
  }
  if (render.ready || (!includePending && !render.error)) return false;
  render.error = undefined;
  render.retry();
  state?.listeners.forEach((listener) => listener());
  return true;
}

export function isCanvasImageReady(
  board: PlaitBoard,
  elementId: string,
  url: string
): boolean {
  const render = boards.get(board)?.images.get(elementId);
  return render?.url === url && render.ready;
}

export function subscribeCanvasImageReadiness(
  board: PlaitBoard,
  listener: () => void
): () => void {
  const { listeners } = getState(board);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
