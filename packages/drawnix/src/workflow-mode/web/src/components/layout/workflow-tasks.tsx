import { useEffect, useState, useSyncExternalStore } from 'react';
import { ArrowUpToLine, ExternalLink, LocateFixed, Pause, Play, X } from 'lucide-react';
import { imageExecutionQueue } from '../../../../../services/image-execution-queue';
import { taskStorageReader } from '../../../../../services/task-storage-reader';
import type { Task } from '../../../../../types/task.types';
import { getDocumentBatchScope } from '../../services/document-batch-scope';
import { navigateWorkflow } from '../../../../host/workflow-navigation';
import './workflow-tasks.scss';

const statusLabels: Record<string, string> = { pending: '等待中', processing: '生成中', completed: '已完成', failed: '失败', cancelled: '已取消' };

export function WorkflowTasks({ projectId, onClose }: { projectId?: string; onClose: () => void }) {
    const [tasks, setTasks] = useState<Task[]>([]);
    const queue = useSyncExternalStore(imageExecutionQueue.subscribe, imageExecutionQueue.snapshot);
    const [error, setError] = useState('');
    useEffect(() => {
        let active = true;
        const read = async () => {
            try {
                const values = await taskStorageReader.getAllTasks({ limit: 200 });
                const scope = getDocumentBatchScope();
                if (active) setTasks(values.filter(task => {
                    const owner = task.params.workflow as { scopeId?: string; projectId?: string } | undefined;
                    return owner ? owner.scopeId === scope && (!projectId || owner.projectId === projectId) : task.params.documentBatch?.scopeId === scope;
                }));
            } catch { if (active) setError('任务读取失败'); }
        };
        void read();
        const timer = window.setInterval(() => void read(), 1500);
        return () => { active = false; window.clearInterval(timer); };
    }, [projectId]);
    return <aside className="workflow-tasks" aria-label="任务" role="dialog" aria-modal="false">
        <header><strong>任务</strong><button type="button" title="关闭任务" aria-label="关闭任务" onClick={onClose}><X size={18} /></button></header>
        <div className="workflow-tasks__queue">
            <span aria-live="polite">{!queue.online ? '离线，等待联网' : queue.paused ? '已暂停派发' : '本页生图'} · {queue.running} 进行中 · {queue.waiting.length} 排队</span>
            <button type="button" title="仅影响本页等待中的生图任务" onClick={() => imageExecutionQueue.setPaused(!queue.paused)}>
                {queue.paused ? <><Play size={14} />继续排队</> : <><Pause size={14} />暂停排队</>}
            </button>
        </div>
        <div className="workflow-tasks__list">
            {!tasks.length && <p>{error || '暂无任务'}</p>}
            {tasks.map(task => {
                const owner = task.params.workflow as { projectId?: string; nodeId?: string } | undefined;
                const nativeResult = task.params.nativeResult as { urls?: string[]; text?: string } | undefined;
                const url = task.result?.url || nativeResult?.urls?.[0];
                const position = queue.waiting.indexOf(task.id);
                const label = position >= 0 ? `排队第 ${position + 1} 位`
                    : task.status === 'processing' && task.params.imageOutcomeUnknown ? '结果待确认'
                    : task.status === 'pending' && task.type === 'image' && owner ? '尚未提交'
                    : statusLabels[task.status] || task.status;
                return <article key={task.id}>
                    <div><span>{label}</span><time>{new Date(task.createdAt).toLocaleString('zh-CN')}</time></div>
                    <p>{task.params.prompt || String(task.params.model || '生成任务')}</p>
                    {task.error?.message && <p className="workflow-tasks__error">{task.error.message}</p>}
                    {nativeResult?.text && <p>{nativeResult.text.slice(0, 160)}</p>}
                    <footer>
                        {position > 0 && <button type="button" onClick={() => imageExecutionQueue.prioritize(task.id)}><ArrowUpToLine size={14} />优先</button>}
                        {position >= 0 && <button type="button" onClick={() => imageExecutionQueue.cancel(task.id)}><X size={14} />取消排队</button>}
                        {owner?.projectId && <button type="button" onClick={() => {
                            navigateWorkflow(`/workflow/canvas/${owner.projectId}?focus=${encodeURIComponent(owner.nodeId || '')}`);
                            window.dispatchEvent(new CustomEvent('opentu:workflow:focus-node', { detail: owner.nodeId }));
                            onClose();
                        }}><LocateFixed size={14} />定位节点</button>}
                        {url && /^(https?:|data:|blob:|\/)/.test(url) && <a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} />查看结果</a>}
                    </footer>
                </article>;
            })}
        </div>
    </aside>;
}
