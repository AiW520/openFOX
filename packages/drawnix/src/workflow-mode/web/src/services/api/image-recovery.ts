import { lookupOriginalImage } from '../../../../../services/image-result-lookup';

/** Query the configured OpenFox API without submitting another generation. */
export async function queryWorkflowImageResult(baseUrl: string, apiKey: string, requestId: string): Promise<{
    status: string;
    request_id?: string;
    requestId?: string;
    data: Array<{ url: string }>;
    error?: { message?: string };
    message?: string;
}> {
    if (!apiKey.trim() || !requestId.trim()) throw new Error('缺少图片恢复所需的 API Key 或请求 ID');
    const urls = await lookupOriginalImage({ baseUrl, apiKey: apiKey.trim() }, requestId);
    return urls.length
        ? { status: 'succeeded', data: urls.map(url => ({ url })) }
        : { status: 'processing_or_not_found', data: [] };
}
