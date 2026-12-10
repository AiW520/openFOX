import { expect, test } from 'vitest';
import { imageExtension } from '../src/lib/image-utils';

test.each([
    ['blob:http://localhost/id', 'image/gif', 'gif'],
    ['https://example.test/wrong.png', 'image/gif', 'gif'],
    ['data:image/gif;base64,R0lGODlh', undefined, 'gif'],
    ['https://example.test/image.webp', undefined, 'webp'],
    ['blob:http://localhost/id', 'image/jpeg', 'jpg'],
    ['blob:http://localhost/id', undefined, 'png'],
])('downloads %s with its actual media extension', (url, mimeType, expected) => {
    expect(imageExtension(url, mimeType)).toBe(expected);
});
