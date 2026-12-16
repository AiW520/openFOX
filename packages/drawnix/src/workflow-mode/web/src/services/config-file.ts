import { saveAs } from "file-saver";

import i18n from "@/i18n";
import { useConfigStore, type AiConfig, type WebdavSyncConfig } from "@/stores/use-config-store";
import { usePromptSourceStore, type PromptSourceSchedule } from "@/stores/use-prompt-source-store";
import type { PromptSource } from "@/services/api/prompt-source-presets";

type AppConfigFile = {
    app: "infinite-canvas";
    version: 1;
    exportedAt: string;
    config: AiConfig;
    webdav: WebdavSyncConfig;
    promptSources: {
        sources: PromptSource[];
        schedule: PromptSourceSchedule;
    };
};

export function sanitizeConfigForExport(config: AiConfig): AiConfig {
    return {
        ...config,
        apiKey: '',
        channels: config.channels.map(c => ({ ...c, apiKey: '', credentials: undefined, activeCredentialId: undefined })),
    };
}

export function exportAppConfig() {
    const { config, webdav } = useConfigStore.getState();
    const { sources, schedule } = usePromptSourceStore.getState();
    const safeConfig = sanitizeConfigForExport(config);
    const data: AppConfigFile = { app: "infinite-canvas", version: 1, exportedAt: new Date().toISOString(), config:safeConfig, webdav, promptSources: { sources, schedule } };
    saveAs(new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" }), "infinite-canvas-config.json");
}

export async function importAppConfig(file: File) {
    let data: AppConfigFile;
    try {
        data = JSON.parse(await file.text()) as AppConfigFile;
    } catch {
        throw new Error(i18n.t("config.invalidFile"));
    }
    if (data.app !== "infinite-canvas" || data.version !== 1 || !data.config || !data.webdav || !data.promptSources) throw new Error(i18n.t("config.invalidFile"));
    // Imported files configure preferences, never replace the shared API identity.
    const current = useConfigStore.getState().config;
    useConfigStore.setState({ config: {
        ...data.config,
        channels: current.channels, models: current.models,
        baseUrl: current.baseUrl, apiKey: current.apiKey, apiFormat: current.apiFormat,
        imageModel: current.imageModel, videoModel: current.videoModel,
        textModel: current.textModel, audioModel: current.audioModel,
        proxyEnabled: false, proxyUrl: '',
    }, webdav: data.webdav });
    usePromptSourceStore.setState(data.promptSources);
}
