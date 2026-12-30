import { expect, test } from "vitest";

import { pickImageSource, createImageThumbnail, canvasImagePreviewEdge } from "../src/lib/image-thumbnail";

test('selects physical pixel tiers without upscaling small originals', () => {
    expect([150, 256, 257, 768, 769, 2048, 2049].map(edge => canvasImagePreviewEdge(edge, 8192)))
        .toEqual([256, 256, 768, 768, 2048, 2048, false]);
    expect(canvasImagePreviewEdge(850, 1024)).toBe(false);
});

test('GIF previews retain the original animation instead of rasterizing a frame', async () => {
    await expect(createImageThumbnail(new Blob(['GIF89a'], { type: 'image/gif' }))).resolves.toBeUndefined();
});

const base = {
    previewUrl: "data:image/webp;base64,preview",
    originalUrl: "data:image/png;base64,original",
    naturalWidth: 4000,
    naturalHeight: 3000,
    renderedWidth: 420,
    renderedHeight: 315,
};

test("uses the preview while it has enough pixels for the rendered size", () => {
    expect(pickImageSource({ ...base, scale: 1, devicePixelRatio: 1 })).toBe(base.previewUrl);
});

test("falls back to the original once the rendered size outgrows the preview", () => {
    expect(pickImageSource({ ...base, scale: 3, devicePixelRatio: 2 })).toBe(base.originalUrl);
});

test("uses the original when no preview exists", () => {
    expect(pickImageSource({ ...base, previewUrl: undefined, scale: 1, devicePixelRatio: 1 })).toBe(base.originalUrl);
});
