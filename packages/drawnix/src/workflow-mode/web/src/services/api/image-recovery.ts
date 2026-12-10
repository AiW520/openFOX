import axios from 'axios';
import { OPENFOX_API_BASE_URL } from '@/stores/use-config-store';

// Enable only after the deployed New API extension is verified. Standard New API has no such contract.
export const OPENFOX_IMAGE_RECOVERY_ENABLED = false;

/** Query OpenFox directly from the browser so recovered image bytes never pass through this site. */
export async function queryWorkflowImageResult(baseUrl: string, apiKey: string, requestId: string) {
    const normalized = baseUrl.trim().replace(/\/+$/, '');
    if (normalized !== OPENFOX_API_BASE_URL) {
        throw new Error('当前渠道不支持按请求 ID 恢复图片');
    }
    if (!apiKey.trim() || !requestId.trim()) throw new Error('缺少图片恢复所需的 API Key 或请求 ID');
    const response = await axios.get(`${OPENFOX_API_BASE_URL}/images/generations/result`, {
        params: { request_id: requestId },
        headers: { Authorization: `Bearer ${apiKey.trim()}` },
        timeout: 20_000,
        responseType: 'json',
    });
    const payload = response.data;
    if (payload && ['succeeded', 'failed', 'processing_or_not_found'].includes(payload.status)) return payload;
    throw new Error('结果查询返回无效响应，结果待确认');
}
