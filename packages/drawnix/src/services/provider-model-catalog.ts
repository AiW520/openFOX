import type { ModelConfig } from '../constants/model-config';
import {
  runtimeModelDiscovery,
  type RuntimeModelDiscoveryOptions,
} from '../utils/runtime-model-discovery';
import { DEFAULT_MODEL_API_BASE_URL, normalizeModelApiBaseUrl } from '../utils/provider-base-url';
import type { ProviderProfile } from '../utils/settings-manager';

type DiscoverProviderModelsOptions = Pick<
  RuntimeModelDiscoveryOptions,
  'selectAll' | 'signal' | 'refreshForVersion' | 'shouldApply'
>;

export async function discoverProviderModels(
  profile: ProviderProfile,
  fallbackBaseUrls: string[] = [],
  options: DiscoverProviderModelsOptions = {}
): Promise<ModelConfig[]> {
  const baseUrl = normalizeModelApiBaseUrl(
    profile.baseUrl || DEFAULT_MODEL_API_BASE_URL
  );
  return runtimeModelDiscovery.discover(
    profile.id,
    baseUrl,
    profile.apiKey.trim(),
    fallbackBaseUrls,
    {
      selectAll: options.selectAll,
      refreshForVersion: options.refreshForVersion,
      shouldApply: options.shouldApply,
      signal: options.signal,
    }
  );
}
