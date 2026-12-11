import { useEffect, useState } from 'react';
import {
  providerProfilesSettings,
  settingsManager,
  type ProviderProfile,
} from '../utils/settings-manager';

export function useProviderProfiles(): ProviderProfile[] {
  const [profiles, setProfiles] = useState<ProviderProfile[]>(() =>
    providerProfilesSettings.get()
  );

  useEffect(() => {
    let mounted = true;
    const handleChange = (nextProfiles: ProviderProfile[]) => {
      setProfiles(nextProfiles);
    };

    providerProfilesSettings.addListener(handleChange);
    void settingsManager.waitForInitialization().then(() => {
      if (mounted) setProfiles(providerProfilesSettings.get());
    });

    return () => {
      mounted = false;
      providerProfilesSettings.removeListener(handleChange);
    };
  }, []);

  return profiles;
}
