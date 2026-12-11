import { useEffect, useRef, useState } from 'react';
import { normalizeImageDataUrl } from '@aitu/utils';
import { RetryImage } from '../retry-image';
import { unifiedCacheService } from '../../services/unified-cache-service';
import { createImageThumbnail } from '../../workflow-mode/web/src/lib/image-thumbnail';

export function ImageGenerationAnchorPreview({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className: string;
}) {
  const [preview, setPreview] = useState<{ source: string; url: string }>();
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [src]);

  useEffect(() => {
    if (!preview) return undefined;
    return () => URL.revokeObjectURL(preview.url);
  }, [preview]);

  const createCompressedPreview = async () => {
    if (request.current || preview?.source === src) return;
    const controller = new AbortController();
    request.current = controller;
    const source = normalizeImageDataUrl(src);
    try {
      let blob = await unifiedCacheService.getCachedBlob(source, {
        allowNetwork: false,
      });
      if (controller.signal.aborted) return;
      if (!blob?.size) {
        const response = await fetch(source, {
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: controller.signal,
        });
        if (!response.ok) return;
        blob = await response.blob();
      }
      const thumbnail = await createImageThumbnail(blob);
      if (thumbnail && !controller.signal.aborted) {
        setPreview({ source: src, url: URL.createObjectURL(thumbnail) });
      }
    } catch {
      // Keep the supplier image URL when cross origin access or decoding fails.
    }
  };

  const displaySource = preview?.source === src ? preview.url : src;
  return (
    <RetryImage
      key={displaySource}
      className={className}
      src={displaySource}
      alt={alt}
      showSkeleton={false}
      eager
      onFirstLoadError={() => void createCompressedPreview()}
    />
  );
}
