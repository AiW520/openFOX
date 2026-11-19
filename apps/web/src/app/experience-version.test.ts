import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EXPERIENCE_VERSION_STORAGE_KEY,
  parseExperienceVersion,
  readExperienceVersion,
  writeExperienceVersion,
  shouldShowWorkbenchHome,
  markWorkbenchHomeSeen,
  WORKBENCH_HOME_SEEN_KEY,
} from './experience-version';

describe('first-visit workbench home', () => {
  const url = (path = '/') => new URL(path, 'https://openfox.vip');
  beforeEach(() => localStorage.clear());

  it('shows home once, then skips it for subsequent entry and history navigation', () => {
    expect(shouldShowWorkbenchHome(url())).toBe(true);
    markWorkbenchHomeSeen();
    expect(shouldShowWorkbenchHome(url())).toBe(false);
    expect(shouldShowWorkbenchHome(url('/?experience=new'))).toBe(false);
    expect(localStorage.getItem(WORKBENCH_HOME_SEEN_KEY)).toBe('1');
  });

  it('keeps the remembered canvas preference when skipping home', () => {
    markWorkbenchHomeSeen();
    for (const version of ['legacy', 'new'] as const) {
      writeExperienceVersion(version);
      expect(shouldShowWorkbenchHome(url())).toBe(false);
      expect(readExperienceVersion()).toBe(version);
    }
  });

  it('honors direct canvas and board links on the first visit', () => {
    for (const path of ['/workflow/canvas/project-a', '/workflow', '/?view=canvas', '/?experience=legacy', '/?board=board-a']) {
      expect(shouldShowWorkbenchHome(url(path))).toBe(false);
    }
  });

  it('allows an explicit home visit without resetting the preference', () => {
    markWorkbenchHomeSeen();
    expect(shouldShowWorkbenchHome(url('/?view=home&board=a'))).toBe(true);
    expect(shouldShowWorkbenchHome(url())).toBe(false);
  });

  it('keeps first-use navigation usable when storage access is denied', () => {
    const blocked = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    try {
      expect(shouldShowWorkbenchHome(url())).toBe(true);
      expect(() => markWorkbenchHomeSeen()).not.toThrow();
      expect(shouldShowWorkbenchHome(url('/?view=canvas'))).toBe(false);
    } finally { blocked.mockRestore(); }
  });
});

describe('experience version preference', () => {
  it('defaults mobile to new while preserving an explicit legacy preference', () => {
    expect(readExperienceVersion({ getItem: () => null }, 'new')).toBe('new');
    expect(readExperienceVersion({ getItem: () => 'legacy' }, 'new')).toBe('legacy');
  });
  it('defaults invalid and missing values to the legacy experience', () => {
    expect(parseExperienceVersion(null)).toBe('legacy');
    expect(parseExperienceVersion('future')).toBe('legacy');
    expect(readExperienceVersion({ getItem: () => null })).toBe('legacy');
  });

  it('restores and persists an explicit new experience choice', () => {
    expect(readExperienceVersion({ getItem: () => 'new' })).toBe('new');

    const setItem = vi.fn();
    writeExperienceVersion('new', { setItem });
    expect(setItem).toHaveBeenCalledWith(EXPERIENCE_VERSION_STORAGE_KEY, 'new');
  });

  it('falls back safely when storage is unavailable', () => {
    expect(
      readExperienceVersion({
        getItem: () => {
          throw new Error('blocked');
        },
      })
    ).toBe('legacy');

    expect(() =>
      writeExperienceVersion('new', {
        setItem: () => {
          throw new Error('blocked');
        },
      })
    ).not.toThrow();
  });

  it('handles an embedding host denying access to the storage property itself', () => {
    const blockedStorage = vi
      .spyOn(window, 'localStorage', 'get')
      .mockImplementation(() => {
        throw new DOMException('Blocked by host', 'SecurityError');
      });
    try {
      expect(readExperienceVersion()).toBe('legacy');
      expect(() => writeExperienceVersion('new')).not.toThrow();
    } finally {
      blockedStorage.mockRestore();
    }
  });
});
