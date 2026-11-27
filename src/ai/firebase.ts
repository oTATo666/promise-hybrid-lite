import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAI, GoogleAIBackend, type AI } from 'firebase/ai';

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export const CLOUD_MODEL_NAME =
  import.meta.env.VITE_CLOUD_MODEL?.trim() || 'gemini-2.5-flash';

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

let cachedApp: FirebaseApp | null = null;
let cachedAI: AI | null = null;

export function getFirebaseApp(): FirebaseApp {
  if (cachedApp) return cachedApp;

  const existing = getApps();
  if (existing.length > 0) {
    cachedApp = existing[0];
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

  return cachedApp;
}

export function getFirebaseAI(): AI {
  if (cachedAI) return cachedAI;
  const app = getFirebaseApp();
  cachedAI = getAI(app, { backend: new GoogleAIBackend() });
  return cachedAI;
}
