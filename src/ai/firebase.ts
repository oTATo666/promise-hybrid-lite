import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAI, GoogleAIBackend, type AI } from 'firebase/ai';
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from 'firebase/app-check';

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export const CLOUD_MODEL_NAME =
  import.meta.env.VITE_CLOUD_MODEL?.trim() || 'gemini-3.5-flash-lite';

export const CLOUD_MODEL_DISPLAY_LABEL = 'Gemini 3.5 Flash Lite';

export function getFirebaseConfig(): FirebaseWebConfig {
  return {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim() || '',
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || '',
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() || '',
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || '',
    messagingSenderId:
      import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || '',
    appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() || '',
  };
}

export function getRecaptchaSiteKey(): string {
  return import.meta.env.VITE_RECAPTCHA_SITE_KEY?.trim() || '';
}

function isPlaceholder(value: string): boolean {
  if (!value) return true;
  const upper = value.toUpperCase();
  return (
    upper.startsWith('REPLACE_WITH_') ||
    upper.startsWith('YOUR_') ||
    upper.includes('PLACEHOLDER')
  );
}

export function isFirebaseConfigured(): boolean {
  const cfg = getFirebaseConfig();
  return (
    !isPlaceholder(cfg.apiKey) &&
    !isPlaceholder(cfg.projectId) &&
    !isPlaceholder(cfg.appId)
  );
}

export function isAppCheckEnabled(): boolean {
  return import.meta.env.VITE_ENABLE_APP_CHECK?.trim().toLowerCase() === 'true';
}

export function isAppCheckConfigured(): boolean {
  return isAppCheckEnabled() && !isPlaceholder(getRecaptchaSiteKey());
}

let cachedApp: FirebaseApp | null = null;
let cachedAI: AI | null = null;
let cachedAppCheck: AppCheck | null = null;

function ensureAppCheck(app: FirebaseApp): AppCheck | null {
  if (cachedAppCheck) return cachedAppCheck;
  if (typeof window === 'undefined') return null;

  // Only attach App Check tokens when explicitly opted in via VITE_ENABLE_APP_CHECK=true.
  if (!isAppCheckEnabled()) {
    return null;
  }

  const siteKey = getRecaptchaSiteKey();
  if (!isFirebaseConfigured() || isPlaceholder(siteKey)) {
    return null;
  }

  // Enable Firebase App Check debug token automatically in local development.
  if (import.meta.env.DEV) {
    (
      self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean | string }
    ).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  }

  cachedAppCheck = initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(siteKey),
    isTokenAutoRefreshEnabled: true,
  });

  return cachedAppCheck;
}

export function getFirebaseApp(): FirebaseApp {
  if (cachedApp) return cachedApp;

  const existing = getApps();
  if (existing.length > 0) {
    cachedApp = existing[0];
    ensureAppCheck(cachedApp);
    return cachedApp;
  }

  const cfg = getFirebaseConfig();
  // Even before cloud keys are filled in, initializeApp accepts fallback dummy strings
  // so that ONLY_ON_DEVICE (Gemini Nano) can still be tested locally with zero network calls.
  cachedApp = initializeApp({
    apiKey: cfg.apiKey || 'local-only-placeholder-key',
    authDomain: cfg.authDomain || 'localhost',
    projectId: cfg.projectId || 'promise-hybrid-lite-local',
    storageBucket: cfg.storageBucket || undefined,
    messagingSenderId: cfg.messagingSenderId || undefined,
    appId: cfg.appId || '1:000000000000:web:localonly',
  });

  ensureAppCheck(cachedApp);
  return cachedApp;
}

export function getFirebaseAI(): AI {
  if (cachedAI) return cachedAI;
  const app = getFirebaseApp();
  cachedAI = getAI(app, { backend: new GoogleAIBackend() });
  return cachedAI;
}
