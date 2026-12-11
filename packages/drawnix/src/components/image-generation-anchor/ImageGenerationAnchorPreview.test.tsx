import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { unifiedCacheService } from '../../services/unified-cache-service';
import { ImageGenerationAnchorPreview } from './ImageGenerationAnchorPreview';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('shows a resized 8K preview when loading the original fails', async () => {
  const original = new Blob(['image'], { type: 'image/png' });
  const webp = new Blob(['preview'], { type: 'image/webp' });
  const bitmap = { width: 8192, height: 4608, close: vi.fn() };
  const drawImage = vi.fn();
  const createObjectURL = vi.fn().mockReturnValue('blob:http://localhost/preview');
  const revokeObjectURL = vi.fn();
  vi.spyOn(unifiedCacheService, 'getCachedBlob').mockResolvedValue(original);
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    { drawImage } as unknown as CanvasRenderingContext2D
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
    (callback, type) => {
      expect(type).toBe('image/webp');
      callback(webp);
    }
  );
  const url = globalThis.URL;
  vi.stubGlobal('URL', class extends url {
    static createObjectURL = createObjectURL;
    static revokeObjectURL = revokeObjectURL;
  });
  render(
    <ImageGenerationAnchorPreview
      alt="生成预览"
      className="preview"
      src="data:image/png;base64,aW1hZ2U="
    />
  );
  fireEvent.error(screen.getByAltText('生成预览'));
  await waitFor(() => {
    expect(screen.getByAltText('生成预览').getAttribute('src')).toBe('blob:http://localhost/preview');
  });
  expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 768, 432);
  expect(createObjectURL).toHaveBeenCalledWith(webp);
  cleanup();
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/preview');
});
