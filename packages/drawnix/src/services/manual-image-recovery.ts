import type { Task } from '../types/task.types';
import { taskStorageWriter, type SWTask } from './media-executor/task-storage-writer';
import { resolveInvocationPlanFromRoute } from './provider-routing';
import { resolveTaskInvocationRouteModel, assertTaskInvocationRouteAvailable } from './task-invocation-route';
import { getDocumentBatchScope } from '../workflow-mode/web/src/services/document-batch-scope';
import { createImageRecovery, lookupOriginalImage, type ImageLookupRoute } from './image-result-lookup';
import { cacheRemoteUrls } from './media-executor/fallback-utils';

const pending = new Map<string, Promise<string[]>>();

/** Manual, query-only recovery: preserve the original attempt even after its waiting window expires. */
export function recoverOriginalImage(id: string, resolveRoute?: (task: SWTask) => Promise<ImageLookupRoute>, lookupOnly = false): Promise<string[]> {
  const scope = getDocumentBatchScope();
  const key = `${scope}:${id}:${lookupOnly}`;
  const existing = pending.get(key);
  if (existing) return existing;
  const run = async () => {
    const task = await taskStorageWriter.getTask(id);
    if (!task || task.type !== 'image' || ['pending', 'cancelled'].includes(task.status)) throw new Error('此任务暂无可找回的图片');
    const owner = task.params.workflow as { scopeId?: string } | undefined;
    if (owner && owner.scopeId !== scope) throw new Error('账号已切换');
    const requestId = String(task.params.submissionRequestId || '');
    if (!requestId) throw new Error('原任务没有保存请求 ID，无法安全找回');
    const resolve = async (): Promise<ImageLookupRoute> => {
      if (getDocumentBatchScope() !== scope) throw new Error('账号已切换，停止找回');
      if (resolveRoute) return resolveRoute(task);
      if (owner) throw new Error('请在原画布节点中找回图片');
      const typed = task as unknown as Task;
      if (!typed.invocationRoute?.providerProfileId) throw new Error('原任务没有保存渠道信息，无法安全找回');
      assertTaskInvocationRouteAvailable('image', typed);
      const plan = resolveInvocationPlanFromRoute('image', resolveTaskInvocationRouteModel(typed), { bindingId: typed.invocationRoute?.binding?.id });
      if (!plan) throw new Error('原渠道不可用，请恢复原配置后重试');
      return plan.provider;
    };
    const route = await resolve();
    const upstreamId = task.imageRecovery?.requestId;
    const recoveredUrls = await lookupOriginalImage(route, requestId, upstreamId);
    const urls = lookupOnly ? recoveredUrls : await cacheRemoteUrls(recoveredUrls, id, 'image', 'png', {
      forceRemoteCache: true,
      returnLocalCacheUrl: true,
      cacheKey: requestId,
      recoverImageUrl: createImageRecovery(route, requestId, recoveredUrls.length, upstreamId),
    });
    if (!urls.length) return [];
    const current = await resolve();
    if (current.baseUrl !== route.baseUrl || current.apiKey !== route.apiKey) throw new Error('渠道已变化，未回填图片');
    if (lookupOnly) return urls;
    const written = await taskStorageWriter.completeRecoveredImage(task, urls, () => getDocumentBatchScope() === scope);
    if (!written) throw new Error('任务已删除或变化，未回填图片');
    const stored = await taskStorageWriter.getTask(id);
    if (stored && getDocumentBatchScope() === scope) {
      const { taskQueueService } = await import('./task-queue-service');
      taskQueueService.syncTaskFromStorage(id, stored as unknown as Task);
    }
    return urls;
  };
  const work = run().finally(() => pending.delete(key));
  pending.set(key, work);
  return work;
}
