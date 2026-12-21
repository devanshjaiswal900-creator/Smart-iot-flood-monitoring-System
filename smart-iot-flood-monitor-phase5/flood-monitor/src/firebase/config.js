/**
 * Firebase configuration, read from Vite environment variables (see .env.example).
 * Nothing secret lives in the source code. NOTE: a Firebase *web* config (apiKey, appId...)
 * is not a secret - it only identifies your project. Access is protected by Firestore
 * Security Rules + Authentication, not by hiding these values.
 */
export const CONFIG_KEYS = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'];

/** Vite replaces these literal expressions at build time. Only called in the browser. */
export function readViteEnv() {
  return {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
    authMode: import.meta.env.VITE_FIREBASE_AUTH_MODE,
    stationId: import.meta.env.VITE_FIREBASE_STATION_ID,
  };
}

const isPlaceholder = (v) => !v || /^your[_-]/i.test(String(v).trim()) || /your[_-]project|xxxx|changeme|placeholder/i.test(String(v));

/**
 * Validates the environment values.
 * Returns { configured, config, missing, authMode, stationId }.
 * `configured` is true only when the REQUIRED values are real (not empty / placeholders).
 */
export function getFirebaseConfig(env = readViteEnv()) {
  const config = {};
  CONFIG_KEYS.forEach((k) => { config[k] = env[k] ? String(env[k]).trim() : ''; });
  const required = ['apiKey', 'projectId', 'appId'];
  const missing = required.filter((k) => isPlaceholder(config[k]));
  const authMode = env.authMode === 'password' ? 'password' : 'anonymous';
  return {
    configured: missing.length === 0,
    config,
    missing,
    authMode,
    stationId: (env.stationId || 'RS-01').trim(),
  };
}
