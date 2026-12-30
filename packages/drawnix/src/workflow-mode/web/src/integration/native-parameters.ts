import { inferMediaScale, inferMediaRatio, parseVideoResolution } from "@/lib/media-size";
import { localModelContract } from "../../../host/local-model-contract";
import { effectiveNativeParameters, resolveNativeParameters } from "../../../shared/native-parameters";
import { decodeChannelModel, modelOptionName, type AiConfig, type ModelCapability } from "@/stores/use-config-store";

type Values = Record<string, string | number | boolean>;
type SavedParameters = Record<string, Values>;

export function nativeModel(config: AiConfig, capability: ModelCapability, model = config.model || config[`${capability}Model`]) {
    const decoded = decodeChannelModel(model);
    const channel = decoded ? config.channels.find((item) => item.id === decoded.channelId) : config.channels.find((item) => item.models.some((entry) => entry.name === model && entry.capability === capability));
    const entry = channel?.models.find((item) => item.name === modelOptionName(model) && item.capability === capability);
    if (!entry || entry.script) return undefined;
    // The workflow chooses how many requests to submit for the requested image count.
    if (channel?.opentuProfileId !== undefined) return {
        ...entry,
        parameters: entry.parameters?.map(parameter => capability === 'image' && ['n', 'count'].includes(parameter.id)
            ? { ...parameter, max: Math.max(parameter.max || 1, 20) } : parameter),
    };
    const contract = localModelContract(entry.name, capability, channel?.apiFormat || "openai", channel?.baseUrl);
    return contract ? { ...entry, ...contract } : undefined;
}

function readSaved(config: AiConfig): SavedParameters {
    if (!config.nativeParams) return {};
    try {
        const value: unknown = JSON.parse(config.nativeParams);
        if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
        for (const params of Object.values(value)) {
            if (!params || typeof params !== "object" || Array.isArray(params) || Object.values(params).some((item) => !["string", "number", "boolean"].includes(typeof item))) throw new Error();
        }
        return value as SavedParameters;
    } catch {
        throw new Error("模型参数记录无效，请恢复默认参数后重试。");
    }
}

function scopeKey(model: string, capability: ModelCapability) {
    return `${capability}::${model}`;
}

// Apply canvas defaults only where the selected model explicitly supports them.
// Saved per-model choices always win and unrelated quality fields stay independent.
function preferenceValues(config: AiConfig, model: string, capability: ModelCapability): Values {
    const parameters = nativeModel(config, capability, model)?.parameters || [];
    const result: Values = {};
    const scale = inferMediaScale(config.size);
    const ratio = inferMediaRatio(config.size);
    for (const parameter of parameters) {
        if (parameter.disabledReason || !parameter.options?.length) continue;
        const candidates = capability === "image" && scale !== "auto"
            ? parameter.id === "resolution" ? [scale] : parameter.id === "size" ? [config.size, ratio, ratio.replace(":", "x")] : []
            : capability === "video" && ["resolution", "size"].includes(parameter.id)
                ? [parseVideoResolution(config.vquality), `${parseVideoResolution(config.vquality)}p`] : [];
        const option = parameter.options.find(option => candidates.some(value => String(value).toLowerCase() === option.value.toLowerCase()));
        if (option) result[parameter.id] = option.value;
    }
    return result;
}

export function getNativeParameterDraft(config: AiConfig, model: string, capability: ModelCapability): Values {
    const entry = nativeModel(config, capability, model);
    const saved = { ...preferenceValues(config, model, capability), ...readSaved(config)[scopeKey(model, capability)] };
    const parameters = effectiveNativeParameters(entry?.parameters || [], saved);
    const defaults = Object.fromEntries(parameters.filter((param) => param.defaultValue !== undefined && !param.disabledReason).map((param) => [param.id, param.defaultValue!]));
    return { ...defaults, ...saved };
}

export function getNativeParameterValues(config: AiConfig, model: string, capability: ModelCapability): Values {
    const entry = nativeModel(config, capability, model);
    if (!entry) throw new Error("当前原生模型或渠道已不可用，请重新选择模型。");
    if (entry.unavailableReason) throw new Error(entry.unavailableReason);
    if (!entry.parameters) throw new Error("模型参数尚未同步，请重新进入工作流。");
    return resolveNativeParameters(entry.parameters, { ...preferenceValues(config, model, capability), ...readSaved(config)[scopeKey(model, capability)] });
}

export function setNativeParameterValue(config: AiConfig, model: string, capability: ModelCapability, id: string, value: string | number | boolean): string {
    const saved = readSaved(config);
    const key = scopeKey(model, capability);
    const parameter = nativeModel(config, capability, model)?.parameters?.find((param) => param.id === id);
    const typed = parameter?.valueType === "number" && typeof value === "string" && value.trim() && Number.isFinite(Number(value)) ? Number(value) : value;
    return JSON.stringify({ ...saved, [key]: { ...saved[key], [id]: typed } });
}

export function resetNativeParameterValues(config: AiConfig, model: string, capability: ModelCapability): string {
    let saved: SavedParameters;
    try { saved = readSaved(config); } catch { saved = {}; }
    delete saved[scopeKey(model, capability)];
    return JSON.stringify(saved);
}

export function nativeParameterSummary(config: AiConfig, capability: ModelCapability): string | undefined {
    const model = config.model || config[`${capability}Model`];
    const entry = nativeModel(config, capability, model);
    if (!entry) return undefined;
    try {
        const values = getNativeParameterValues(config, model, capability);
        return effectiveNativeParameters(entry.parameters || [], values).filter((param) => !param.disabledReason && values[param.id] !== undefined && values[param.id] !== "")
            .map((param) => `${param.label} ${param.options?.find((option) => option.value === String(values[param.id]))?.label || values[param.id]}`).join(" · ") || "默认参数";
    } catch { return "参数待修正"; }
}

export function nativeImageCount(config: AiConfig): number | undefined {
    if (!nativeModel(config, "image")) return undefined;
    const values = getNativeParameterValues(config, config.model || config.imageModel, "image");
    return Number(values.n ?? values.count ?? config.count ?? 1);
}

export function singleImageConfig(config: AiConfig): AiConfig {
    return imageRequestConfig(config, 1);
}

export function imageRequestConfig(config: AiConfig, count: number): AiConfig {
    let next = { ...config, count: String(count) };
    for (const param of nativeModel(config, "image")?.parameters || []) {
        if (param.id === "n" || param.id === "count") next = { ...next, nativeParams: setNativeParameterValue(next, config.model || config.imageModel, "image", param.id, count) };
    }
    return next;
}
