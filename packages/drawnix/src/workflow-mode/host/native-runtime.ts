import { generateNative } from './native-generation';
import { imageConcurrency, imageExecutionQueue, QueuedImageCancelled } from '../../services/image-execution-queue';
import { isGenerationRequest, type GenerationRequest, type GenerationResult } from '../shared/generation-bridge';
import { safeTextError } from '../../services/media-executor/text-response';
import { classifyApiAccountError, dispatchApiAuthError } from '../../utils/api-auth-error-event';

const pendingRequests = new Set<() => void>();

export function cancelNativeRequests() {
  for (const abort of pendingRequests) abort();
}

/** In-process replacement for the iframe's validated, cancellable request bridge. */
export async function executeNative(request: GenerationRequest, signal?: AbortSignal, taskId?: string): Promise<GenerationResult> {
  if (!isGenerationRequest(request)) throw new Error('生成参数无效。');
  signal?.throwIfAborted();
  const controller = new AbortController();
  let rejectAbort: (reason: Error) => void = () => undefined;
  const cancelled = new Promise<never>((_, reject) => { rejectAbort = reject; });
  const abort = () => {
    controller.abort();
    rejectAbort(new DOMException('Aborted', 'AbortError'));
  };
  pendingRequests.add(abort);
  signal?.addEventListener('abort', abort, { once: true });
  try {
    if (taskId) {
      const { prepareNativeTask, runNativeTask } = await import("./native-task-recovery");
      await prepareNativeTask(taskId, request);
      return await Promise.race([runNativeTask(taskId, controller.signal), cancelled]);
    }
    const submit = () => generateNative(request, controller.signal);
    const work = request.capability === 'image'
      ? imageExecutionQueue.run(crypto.randomUUID(), imageConcurrency({ ...request, ...request.params }), submit, controller.signal)
      : submit();
    return await Promise.race([work, cancelled]);
  } catch (error) {
    if (error instanceof QueuedImageCancelled) throw error;
    if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const fallback = 'OpenFox 生成失败，请检查模型、额度和请求参数。';
    let message = fallback;
    try {
      const { settingsManager } = await import('../../utils/settings-manager');
      const settings = settingsManager.getSettings();
      const secrets = [settings.gemini.apiKey, ...settings.providerProfiles.flatMap((profile) => [
        profile.apiKey, ...Object.values(profile.extraHeaders || {}),
      ])];
      message = safeTextError(error, secrets).message;
    } catch {
      // Keep the generic message when credentials cannot be read for redaction.
    }
    const reason = message.includes('当前渠道未配置 API Key') ? 'missing' : classifyApiAccountError(error);
    if (typeof window !== 'undefined' && reason) {
      dispatchApiAuthError({ reason, message: 'OpenFox API request rejected', source: 'workflow-native' });
    }
    throw new Error(request.capability === 'text' || message === fallback ? message : `OpenFox 生成失败：${message}`);
  } finally {
    pendingRequests.delete(abort);
    signal?.removeEventListener('abort', abort);
  }
}
