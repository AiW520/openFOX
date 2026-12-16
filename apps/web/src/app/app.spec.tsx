// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createExperienceNavigation } from './experience-navigation';

it('restores the last workflow canvas after reload only for the same board', () => {
  const current = new URL('/workflow/canvas/demo?board=a', window.location.origin);
  const legacy = createExperienceNavigation()(current, 'legacy', 'new');
  const restored = createExperienceNavigation()(legacy, 'new', 'legacy');
  expect(restored.pathname).toBe('/workflow/canvas/demo');
  legacy.searchParams.set('board', 'b');
  expect(createExperienceNavigation()(legacy, 'new', 'legacy').pathname).toBe('/');
});
