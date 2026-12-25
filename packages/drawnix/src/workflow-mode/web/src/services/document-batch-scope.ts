const KEY='opentu-document-workspace-id';
function localScope(){let value=localStorage.getItem(KEY);if(!value){value=crypto.randomUUID();localStorage.setItem(KEY,value);}return value;}
export function getDocumentBatchScope(): string|null {
    if (window.parent !== window) return null;
    return `standalone:${localScope()}`;
}
export const isDocumentBatchScope=(scopeId:string)=>scopeId===getDocumentBatchScope();
export const documentBatchScopeLabel = (_scopeId: string) => '本地工作区批次';
export function subscribeDocumentBatchScope(listener: () => void): () => void {
    window.addEventListener('storage', listener);
    return () => window.removeEventListener('storage', listener);
}
