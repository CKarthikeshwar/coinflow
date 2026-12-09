import Constants from 'expo-constants';

/** The version this build reports (`app.json` → `expo.version`, baked in at build time). */
export function getInstalledVersion(): string {
  return Constants.expoConfig?.version ?? '0.0.0';
}
