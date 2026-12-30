import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ImagePreviewEdge } from '@/lib/image-thumbnail';
import { getImageBlob, getImagePreviewBlob } from '@/services/image-storage';
import { getMediaBlob } from '@/services/file-storage';
import { imageLeaseCache, mediaLeaseCache, type MediaLease } from '@/services/media-leases';

export function useStoredImage(key: string | undefined, fallback: string | undefined, preview: boolean | ImagePreviewEdge = true) {
    const identity = key || fallback || '';
    const [failedPreview, setFailedPreview] = useState<string>();
    const source = useStoredMedia(key, fallback, 'image', failedPreview !== identity && preview);
    return { source, onError: () => { if (preview) setFailedPreview(identity); } };
}

export function useStoredMedia(key: string | undefined, fallback: string | undefined, kind: 'image' | 'video' | 'audio', preview: boolean | ImagePreviewEdge = false) {
    const cache = kind === 'image' ? imageLeaseCache : mediaLeaseCache;
    const revision = useSyncExternalStore(cache.subscribe, () => key ? cache.revision(`${key}:`) : 0);
    const identity = `${kind}:${key || ''}:${revision}`;
    const edge = preview === true ? 768 : preview;
    const held = useRef<MediaLease | undefined>(undefined);
    const [loaded, setLoaded] = useState<{ identity: string; url?: string; lease?: MediaLease }>();
    // Changing only the zoom tier keeps the current URL alive while the next one is decoded.
    useEffect(() => () => {
        held.current?.release();
        held.current = undefined;
    }, [identity]);
    useEffect(() => {
        if (!key) return;
        let active = true;
        const read = async () => {
            if (edge && kind === 'image') {
                const result = await imageLeaseCache.acquire(`${key}:preview:${edge}`, () => edge === 768
                    ? getImagePreviewBlob(key) : getImagePreviewBlob(key, edge)).catch(() => undefined);
                if (result) return result;
            }
            if (!active) return;
            return cache.acquire(`${key}:original`, () => kind === 'image' ? getImageBlob(key) : getMediaBlob(key));
        };
        void read().catch(() => undefined).then(result => {
            if (!active) { result?.release(); return; }
            held.current?.release();
            held.current = result;
            setLoaded({ identity, url: result?.url || (fallback?.startsWith('blob:') ? undefined : fallback), lease: result });
        });
        return () => { active = false; };
    }, [key, fallback, kind, edge, identity, cache]);
    return key ? loaded?.identity === identity && loaded.lease === held.current ? loaded.url : undefined : fallback;
}
