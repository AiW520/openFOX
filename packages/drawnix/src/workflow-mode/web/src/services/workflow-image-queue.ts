import { imageConcurrency, imageExecutionQueue, QueuedImageCancelled, type ImageDimensions } from '../../../../services/image-execution-queue';
import { taskStorageWriter } from '../../../../services/media-executor/task-storage-writer';
import { getDocumentBatchScope } from './document-batch-scope';

/** Keep the attempt pending until it can atomically claim a slot. Never replay a claimed request. */
export async function runPreparedImage<T>(
    id: string, scopeId: string, dimensions: ImageDimensions, signal: AbortSignal | undefined, submit: () => Promise<T>,
): Promise<T> {
    try {
        return await imageExecutionQueue.run(id, imageConcurrency(dimensions), () => {
            if (signal?.aborted || getDocumentBatchScope() !== scopeId) throw new QueuedImageCancelled();
            return submit();
        }, signal);
    } catch (error) {
        // Only the original attempt can be changed. A concurrent claim or completion wins.
        await taskStorageWriter.mutateWorkflowTask(id, scopeId, task => {
            if (task.status === 'pending' && (error instanceof QueuedImageCancelled || signal?.aborted)) {
                task.status = 'cancelled';
                task.completedAt = Date.now();
                return true;
            }
            if (task.status !== 'processing' || task.remoteId || task.params.localImageTask || task.error) return false;
            task.params.imageOutcomeUnknown = true;
            return true;
        }).catch(() => false);
        throw error;
    }
}
