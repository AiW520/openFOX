import {
  GPT_IMAGE_26_1K_MODEL_ID,
  isGPTImage26ModelId,
  supportsGPTImage26Resolution,
} from '../../constants/model-config';
import type {
  ImageGenerationRequest,
  ImageGenerationResult,
} from './types';
import { buildImageRequestPrompt } from './image-request-prompt';
import { normalizeImageResolutionTier, resolveGPTImage26Size } from './image-size-quality-resolver';

const rasterFormats = ['png', 'jpeg', 'webp'];
const imageOptions = ['quality', 'background', 'moderation', 'user'];
const rasterOptions = ['output_format', 'output_compression', 'input_fidelity'];
const gifAspectRatios: Record<string, string> = {
  '1024x1024': '1:1',
  '1024x1536': '2:3',
  '1536x1024': '3:2',
  '16x9': '16:9',
  '9x16': '9:16',
};

/** Keep saved prompt-GIF choices aligned with the single GIF control. */
export function resolveGPTImage26OutputMode(modelId: string, output: string): string {
  return output === 'gif' && modelId.trim().toLowerCase() !== GPT_IMAGE_26_1K_MODEL_ID
    ? 'gif_official'
    : output;
}

/** Keep image controls in GIF modes without exposing conflicting static encodings. */
export function isGPTImage26ParamVisible(
  paramId: string,
  params: Record<string, string>
): boolean {
  const output = params.gpt_image_26_output || 'auto';
  if (paramId === 'resolution') return output === 'auto';
  if (paramId === 'frame_count') return output === 'gif_official';
  if (paramId === 'svg_model') return output === 'svg';
  if (imageOptions.includes(paramId) && output === 'svg') return false;
  if (rasterOptions.includes(paramId) && output !== 'auto') return false;
  if (paramId === 'output_compression') {
    return params.output_format === 'jpeg' || params.output_format === 'webp';
  }
  return true;
}

function allowedString(value: unknown, allowed: readonly string[]): string | undefined {
  return typeof value === 'string' && allowed.includes(value.trim())
    ? value.trim()
    : undefined;
}

export function isGPTImage26GifEditRequest(
  request: ImageGenerationRequest,
  modelId = request.model
): boolean {
  if (!isGPTImage26ModelId(modelId) || !request.referenceImages?.length) return false;
  const output = request.params?.gpt_image_26_output || request.params?.output_format;
  if (output === 'svg') return false;
  return output === 'gif' || output === 'gif_official' ||
    request.params?.output_format === 'gif' ||
    /\bgif\b|动图|循环播放/i.test(request.prompt);
}

export function normalizeGPTImage26Request(
  request: ImageGenerationRequest,
  modelId = request.model
): ImageGenerationRequest {
  if (!modelId || !isGPTImage26ModelId(modelId)) return request;
  const params = request.params || {};
  const output = params.gpt_image_26_output || request.outputFormat || params.output_format;
  if (output && !['auto', 'png', 'jpeg', 'webp'].includes(String(output))) {
    throw new Error('当前 OpenFox 渠道尚未验证参数 GIF/SVG；生成动图请直接在提示词中描述');
  }
  if (params.svg !== undefined || params.markup !== undefined || params.complexity !== undefined) {
    throw new Error('当前 OpenFox 渠道尚未验证 SVG、圈画编辑或规划强度');
  }
  // Keep the verified OpenFox 2.6 contract. Raster bytes (including prompt GIF)
  // determine the result format; never reuse defaults from an older model.
  return { ...request, model: modelId, size: undefined, outputFormat: undefined,
    ...(request.modelRef && { modelRef: { ...request.modelRef, modelId } }),
    outputCompression: undefined, background: undefined, inputFidelity: undefined,
    params: {
      response_format: params.response_format === 'url' ? 'url' : 'b64_json',
      ...(params.n !== undefined ? { n: params.n } : {}),
      ...(params.count !== undefined ? { count: params.count } : {}),
      ...(params.maskImage ? { maskImage: params.maskImage } : {}),
      ...(params.mask_image ? { mask_image: params.mask_image } : {}),
    },
  };
}

/** Share static image formats and channel-specific GIF/SVG fields across adapters. */
export function getGPTImage26OutputFields(
  request: ImageGenerationRequest
): Record<string, unknown> {
  if (!isGPTImage26ModelId(request.model)) return {};
  const params = normalizeGPTImage26Request(request).params;
  return {
    ...(params?.output_format ? { output_format: params.output_format } : {}),
    ...(params?.frame_count !== undefined ? { frame_count: params.frame_count } : {}),
    ...(params?.svg ? { svg: params.svg, stream: false } : {}),
  };
}

export function validateGPTImage26Output(
  request: ImageGenerationRequest,
  result: ImageGenerationResult
): ImageGenerationResult {
  if (!isGPTImage26ModelId(request.model)) return result;
  const normalized = normalizeGPTImage26Request(request);
  const output = normalized.params?.gpt_image_26_output;
  const expected = output === 'svg' ? 'svg' : output === 'gif' || output === 'gif_official' ? 'gif' : normalized.outputFormat;
  if (expected && result.format !== expected) {
    throw Object.assign(
      new Error(`已请求 ${expected.toUpperCase()}，但上游返回 ${result.format?.toUpperCase() || '未知格式'}。请核对令牌分组和输出方式；未自动重新生成。`),
      { code: 'IMAGE_OUTPUT_FORMAT_MISMATCH', accepted: true, retryable: false }
    );
  }
  return result;
}
