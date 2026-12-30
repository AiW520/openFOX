import { LS_KEYS } from '../constants/storage-keys';
import { NANO_BANANA_3_MODEL_ID, NANO_BANANA_3_MAX_REQUESTED_IMAGES } from '../constants/nano-banana';

export const IMAGE_REQUEST_MODE_CHANGED = 'aitu:image-request-mode-changed';
let sessionFallback: boolean | undefined;

export function readNativeMultiImageEnabled(): boolean {
  if (sessionFallback !== undefined) return sessionFallback;
  try {
    return localStorage.getItem(LS_KEYS.AI_NATIVE_MULTI_IMAGE_ENABLED) !== 'false';
  } catch {
    return true;
  }
}

export function persistNativeMultiImageEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(LS_KEYS.AI_NATIVE_MULTI_IMAGE_ENABLED, String(enabled));
    sessionFallback = undefined;
  } catch {
    sessionFallback = enabled;
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(IMAGE_REQUEST_MODE_CHANGED));
}

export function nativeImageRequestLimit(model: string | undefined) {
  if (model === NANO_BANANA_3_MODEL_ID) return NANO_BANANA_3_MAX_REQUESTED_IMAGES;
  return /^(?:gpt-image-?(?:1(?:\.5)?|2(?:\.5)?)(?:-|$)|chatgpt-image-latest$)/i.test(model || '') ? 10 : 1;
}

// One entry per provider call. Keep the prompt and number of tasks separate
// from the provider's image count so the queue never multiplies them.
export function planImageRequests(
  model: string | undefined,
  count: number,
  prompt: string,
  native = readNativeMultiImageEnabled()
) {
  const nb3 = model === NANO_BANANA_3_MODEL_ID;
  const limit = native ? nativeImageRequestLimit(model) : 1;
  const total = Number.isSafeInteger(count) && count > 0 ? count : 1;
  return Array.from({ length: Math.ceil(total / limit) }, (_, index) => {
    const n = Math.min(limit, total - index * limit);
    return {
      n,
      prompt: nb3 && n > 1
        ? `${prompt}\n\n请一次生成并分别返回 ${n} 张独立图片，不要拼成一张图。`
        : prompt,
    };
  });
}
