import { importXlsxBytes, type ImportOptions } from "./document-xlsx-import";
globalThis.onmessage = async (event: MessageEvent<{ buffer: ArrayBuffer; name: string; options: ImportOptions }>) => {
    try { globalThis.postMessage({ result: await importXlsxBytes(event.data.buffer, event.data.name, event.data.options) }); }
    catch (error) { globalThis.postMessage({ error: error instanceof Error ? error.message : "文档解析失败" }); }
};
