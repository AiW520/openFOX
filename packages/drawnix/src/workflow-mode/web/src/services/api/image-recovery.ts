import { ImageGenerationFailed, lookupOriginalImage } from '../../../../../services/image-result-lookup';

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
    let urls: string[];
    try {
        urls = await lookupOriginalImage({ baseUrl, apiKey: apiKey.trim() }, requestId);
    } catch (error) {
        if (error instanceof ImageGenerationFailed) return { status: 'failed', data: [], message: error.message };
        throw error;
    }
    return urls.length
        ? { status: 'succeeded', data: urls.map(url => ({ url })) }
        : { status: 'processing_or_not_found', data: [] };
}
