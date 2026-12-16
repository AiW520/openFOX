export type CanvasColorTheme = "light" | "dark";
export type CanvasBackgroundMode = "dots" | "lines" | "blank";

export const canvasThemes = {
    light: {
        canvas: {
            background: "var(--fox-paper, #f4f2ed)",
            dot: "var(--fox-dot, rgba(68,64,60,.28))",
            line: "var(--fox-line, rgba(68,64,60,.12))",
            selectionStroke: "var(--fox-accent, #1c1917)",
            selectionFill: "var(--fox-soft, rgba(28,25,23,.06))",
        },
        node: {
            label: "#57534e",
            fill: "var(--fox-node, #e7e5df)",
            panel: "var(--fox-panel, #fbfaf7)",
            stroke: "var(--fox-edge, #d6d3ca)",
            activeStroke: "var(--fox-light, #1c1917)",
            placeholder: "#8a8479",
            text: "#292524",
            muted: "#78716c",
            faint: "#a8a29e",
        },
        toolbar: {
            panel: "var(--fox-panel, rgba(251,250,247,.96))",
            border: "var(--fox-edge, #d6d3ca)",
            item: "#57534e",
            itemHover: "var(--fox-node, #e7e5df)",
            activeBg: "var(--fox-soft, #e7e5df)",
            activeText: "var(--fox-accent, #292524)",
        },
    },
    dark: {
        canvas: {
            background: "var(--fox-night-paper, #181715)",
            dot: "var(--fox-night-dot, rgba(245,245,244,.24))",
            line: "var(--fox-night-line, rgba(245,245,244,.10))",
            selectionStroke: "var(--fox-accent, #fafaf9)",
            selectionFill: "var(--fox-soft, rgba(250,250,249,.10))",
        },
        node: {
            label: "#d6d3d1",
            fill: "var(--fox-night-node, #292524)",
            panel: "var(--fox-night-panel, #1f1d1a)",
            stroke: "var(--fox-night-edge, #44403c)",
            activeStroke: "var(--fox-dark, #fafaf9)",
            placeholder: "#a8a29e",
            text: "#f5f5f4",
            muted: "#d6d3d1",
            faint: "#78716c",
        },
        toolbar: {
            panel: "var(--fox-night-panel, rgba(31,29,26,.96))",
            border: "var(--fox-night-edge, #44403c)",
            item: "#d6d3d1",
            itemHover: "var(--fox-night-node, #292524)",
            activeBg: "var(--fox-soft, #3a3631)",
            activeText: "var(--fox-accent, #f5f5f4)",
        },
    },
} as const;

export type CanvasTheme = (typeof canvasThemes)[CanvasColorTheme];
