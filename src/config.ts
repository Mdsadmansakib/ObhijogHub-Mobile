import Constants from 'expo-constants';

// Resolve the API base URL in priority order:
// 1. EXPO_PUBLIC_API_URL baked in at build/start time (recommended for device/emulator testing).
// 2. app.json -> expo.extra.apiUrl (useful for EAS profiles later, e.g. the Render-hosted backend).
// 3. Fallback to localhost, which only works in a web/simulator context that shares the host network.
const extra = (Constants.expoConfig?.extra ?? {}) as { apiUrl?: string };

export const API_URL =
  process.env.EXPO_PUBLIC_API_URL || extra.apiUrl || 'http://localhost:8000';

export const API_PREFIX = '/api/v1';
