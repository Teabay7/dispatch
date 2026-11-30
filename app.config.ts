// Adds the Firebase config file for Android push without committing it.
// EAS builds: set GOOGLE_SERVICES_JSON as a "file" environment variable on expo.dev.
// Local builds: put google-services.json in the project root (it is gitignored).
import { existsSync } from 'node:fs';

import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => {
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON ?? (existsSync('./google-services.json') ? './google-services.json' : undefined);
  return {
    ...config,
    name: config.name ?? 'Dispatch',
    slug: config.slug ?? 'dispatch',
    android: { ...config.android, ...(googleServicesFile ? { googleServicesFile } : {}) },
  };
};
