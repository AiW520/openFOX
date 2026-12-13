import 'fake-indexeddb/auto';
import { webcrypto } from 'node:crypto';

const testCrypto = webcrypto as unknown as Crypto;

if (!globalThis.crypto?.subtle) {
  Object.defineProperty(globalThis, 'crypto', {
    configurable: true,
    value: testCrypto,
  });
}

if (typeof window !== 'undefined') {
  if (!window.crypto?.subtle) {
    Object.defineProperty(window, 'crypto', {
      configurable: true,
      value: testCrypto,
    });
  }

  if (typeof window.indexedDB === 'undefined' && globalThis.indexedDB) {
    Object.defineProperty(window, 'indexedDB', {
      configurable: true,
      value: globalThis.indexedDB,
    });
  }
}
