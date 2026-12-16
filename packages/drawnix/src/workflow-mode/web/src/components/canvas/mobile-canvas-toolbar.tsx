import { useSyncExternalStore } from "react";
import { useEffect, useState } from "react";
import { Drawer, Segmented, Switch } from "antd";
import { Focus, Group, Image, MoreHorizontal, Music2, Palette, Plus, Redo2, Settings2, Trash2, Type, Undo2, Upload, Video } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { canvasThemes } from "@/lib/canvas-theme";
import { useThemeStore } from "@/stores/use-theme-store";
import { getNodePluginId, listNodeDefinitions } from "@/lib/canvas/node-registry";
import type { CanvasToolbarProps } from "./canvas-toolbar";
import { workflowRoot } from "@/integration/workflow-dom";
import { accents, chooseAccent, currentAccent, subscribeAccent, type Accent } from "../../../../../utils/ui-accent";

export function MobileCanvasToolbar(props: CanvasToolbarProps) {
    const selectedAccent = useSyncExternalStore(subscribeAccent, currentAccent, currentAccent);
    const { t } = useTranslation();
    const [panel, setPanel] = useState<"add" | "more">('add');
    const [open, setOpen] = useState(false);
    const colorTheme = useThemeStore(state => state.theme);
    const setTheme = useThemeStore(state => state.setTheme);
    const theme = canvasThemes[colorTheme];
    const closeOverlays = () => window.dispatchEvent(new CustomEvent("opentu:workflow:close-overlays"));
    useEffect(() => {
        const close = () => setOpen(false);
        window.addEventListener('opentu:workflow:close-overlays', close);
        return () => window.removeEventListener('opentu:workflow:close-overlays', close);
    }, []);
    const tools: { key: string; icon: LucideIcon; label: string; action: () => void; disabled?: boolean }[] = [
        { key: "add", icon: Plus, label: '创建', action: () => { closeOverlays(); setPanel("add"); setOpen(true); } },
        { key: "undo", icon: Undo2, label: t("canvas.undo"), action: props.onUndo, disabled: !props.canUndo },
        { key: "redo", icon: Redo2, label: t("canvas.redo"), action: props.onRedo, disabled: !props.canRedo },
        { key: "upload", icon: Upload, label: '上传', action: () => { closeOverlays(); props.onUpload(); } },
        { key: "more", icon: MoreHorizontal, label: t("canvas.imageTools.more"), action: () => { closeOverlays(); setPanel("more"); setOpen(true); } },
    ];
    const addTools = [
        { icon: Image, label: t("canvas.toolbar.image"), action: props.onAddImage },
        { icon: Type, label: t("canvas.toolbar.text"), action: props.onAddText },
        { icon: Video, label: t("canvas.toolbar.video"), action: props.onAddVideo },
        { icon: Music2, label: t("canvas.toolbar.audio"), action: props.onAddAudio },
        { icon: Settings2, label: t("canvas.toolbar.config"), action: props.onAddConfig },
        { icon: Group, label: t("canvas.toolbar.group"), action: props.onAddGroup },
    ];
    const run = (action: () => void) => { setOpen(false); action(); };
    return <>
        <div data-canvas-bottom-toolbar className="workflow-mobile-dock" role="toolbar" aria-label="画布工具" style={{ background: theme.toolbar.panel, borderColor: theme.toolbar.border, color: theme.toolbar.item }}>
            {tools.map(({ key, icon: Icon, label, action, disabled }) => <button key={key} type="button" aria-label={label} disabled={disabled} onClick={action}><Icon size={21} /><span>{label}</span></button>)}
        </div>
        <Drawer getContainer={workflowRoot} rootClassName="workflow-mobile-drawer" title={panel === "add" ? '添加内容' : t("canvas.imageTools.more")} placement="bottom" height="auto" open={open} onClose={() => setOpen(false)}>
            {panel === "add" ? <div className="workflow-mobile-tool-grid">
                {addTools.map(({ icon: Icon, label, action }) => <button key={label} type="button" onClick={() => run(action)}><Icon size={23} /><span>{label}</span></button>)}
                {listNodeDefinitions().filter(def => def.showInCreateMenu !== false && getNodePluginId(def.type) !== "builtin").map(def => <button key={def.type} type="button" onClick={() => run(() => props.onAddExtensionNode(def.type))}>{def.icon}<span>{def.title}</span></button>)}
            </div> : <div className="workflow-mobile-more">
                <p>拖动空白处移动画布，双指在空白处缩放。轻点节点选中，再点“编辑”；拖动节点可调整位置。</p>
                <button type="button" disabled={!props.selectedCount} onClick={() => run(props.onFocusSelected)}><Focus size={18} />{t("canvas.toolbar.focus")}</button>
                <label><Palette size={18} /><span>{t("canvas.toolbar.themeMode")}</span><Switch checked={colorTheme === "dark"} onChange={dark => setTheme(dark ? "dark" : "light")} /></label>
                <fieldset className="grid grid-cols-2 gap-2 rounded-lg border p-3">
                    <legend className="px-1 text-xs">{t("canvas.toolbar.themeMode")} · 配色</legend>
                    {(Object.keys(accents) as Accent[]).map(accent => <button key={accent} type="button" aria-pressed={selectedAccent === accent} className="flex min-h-10 items-center gap-2 rounded-lg border px-2 text-xs" style={selectedAccent === accent ? { borderColor: theme.toolbar.activeText, background: theme.toolbar.activeBg } : undefined} onClick={() => chooseAccent(accent)}>
                        <span aria-hidden="true" className="size-4 shrink-0 rounded-full" style={{ background: accents[accent][colorTheme] }} />
                        {accents[accent].name}{selectedAccent === accent ? " ✓" : ""}
                    </button>)}
                </fieldset>
                <Segmented block value={props.backgroundMode} onChange={value => props.onBackgroundModeChange(value as CanvasToolbarProps["backgroundMode"])} options={[{ value: "dots", label: t("canvas.toolbar.dots") }, { value: "lines", label: t("canvas.toolbar.lines") }, { value: "blank", label: t("canvas.toolbar.blank") }]} />
                <label><span>{t("canvas.toolbar.imageInfo")}</span><Switch checked={props.showImageInfo} onChange={props.onShowImageInfoChange} /></label>
                <button type="button" disabled={!props.selectedCount} onClick={() => run(props.onDelete)}><Trash2 size={18} />{t("canvas.deleteSelected")}</button>
                <button type="button" onClick={() => run(props.onClear)}><Trash2 size={18} />{t("canvas.toolbar.clear")}</button>
            </div>}
        </Drawer>
    </>;
}
