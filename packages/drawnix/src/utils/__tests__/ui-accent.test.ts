import { afterEach, expect, it, vi } from 'vitest';
import { accents, chooseAccent, currentAccent, restoreAccent, subscribeAccent } from '../ui-accent';

const key = 'openfox:ui-accent';

afterEach(() => {
  vi.restoreAllMocks();
  chooseAccent('original');
});

it('restores only the selected preset and keeps unrelated data unchanged', () => {
  const before = { ...localStorage };
  const listener = vi.fn();
  const unsubscribe = subscribeAccent(listener);
  for (const id of Object.keys(accents) as Array<keyof typeof accents>) {
    expect(chooseAccent(id)).toBe(true);
    delete document.documentElement.dataset.openfoxAccent;
    restoreAccent();
    expect(currentAccent()).toBe(id);
    if (id !== 'original') {
      expect(document.documentElement.style.getPropertyValue('--fox-dark')).toBe(accents[id].dark);
      expect({ ...localStorage }).toEqual({ ...before, [key]: id });
    }
  }
  unsubscribe();
  expect(listener).toHaveBeenCalledTimes(12);
  chooseAccent('original');
  expect(localStorage.getItem(key)).toBeNull();
  expect(document.documentElement.style.getPropertyValue('--fox-light')).toBe('');
});

it.each(['__proto__', 'constructor', 'invalid'])('rejects %s', value => {
  localStorage.setItem(key, value);
  restoreAccent();
  expect(currentAccent()).toBe('original');
});

it('keeps the selection in memory when storage is blocked', () => {
  const blocked = () => { throw new Error('blocked'); };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
  restoreAccent();
  expect(currentAccent()).toBe('original');
  expect(chooseAccent('jade')).toBe(false);
  expect(currentAccent()).toBe('jade');
});
