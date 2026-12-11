export const SETTINGS_PROVIDER_NAV_EVENT = 'aitu:settings:provider-nav';
export const TUZI_GROUPS_ADDED_EVENT = 'opentu:tuzi-groups-added';

export type ProviderNavigationIntent =
  | { action: 'select'; profileId: string }
  | { action: 'create' }
  | { action: 'tuzi-account' }
  | { action: 'tuzi-groups'; returnTo?: string };

type ProviderNavigationWindow = Window & {
  __aituPendingProviderNavigationIntent?: ProviderNavigationIntent;
};

export function consumeProviderSettingsNavigation(): ProviderNavigationIntent | undefined {
  if (typeof window === 'undefined') return;
  const navigationWindow = window as ProviderNavigationWindow;
  const intent = navigationWindow.__aituPendingProviderNavigationIntent;
  delete navigationWindow.__aituPendingProviderNavigationIntent;
  return intent;
}

export function hasPendingProviderSelection(): boolean {
  return typeof window !== 'undefined' &&
    (window as ProviderNavigationWindow).__aituPendingProviderNavigationIntent?.action === 'select';
}

export function queueProviderSettingsNavigation(
  intent: ProviderNavigationIntent
): void {
  if (typeof window === 'undefined') {
    return;
  }

  (window as ProviderNavigationWindow).__aituPendingProviderNavigationIntent =
    intent;
  window.dispatchEvent(
    new CustomEvent<ProviderNavigationIntent>(SETTINGS_PROVIDER_NAV_EVENT, {
      detail: intent,
    })
  );
}
