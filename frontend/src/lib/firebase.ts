import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, connectAuthEmulator, type Auth } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, type Firestore } from 'firebase/firestore';

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  measurementId?: string;
}

function readRuntimeConfig(): FirebaseWebConfig {
  const envConfig: FirebaseWebConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
    appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || '',
  };

  if (envConfig.apiKey && envConfig.authDomain && envConfig.projectId) {
    return envConfig;
  }

  // Optional local developer config bridge for previewing Firebase without rebuild
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem('civicgrid_firebase_override');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<FirebaseWebConfig>;
        if (parsed.apiKey && parsed.authDomain && parsed.projectId) {
          return {
            apiKey: parsed.apiKey,
            authDomain: parsed.authDomain,
            projectId: parsed.projectId,
            storageBucket: parsed.storageBucket || '',
            messagingSenderId: parsed.messagingSenderId || '',
            appId: parsed.appId || '',
            measurementId: parsed.measurementId || '',
          };
        }
      }
    } catch {
      // Ignore malformed override JSON
    }
  }

  return envConfig;
}

const config = readRuntimeConfig();

export const isFirebaseConfigured = Boolean(
  config.apiKey && config.authDomain && config.projectId
);

export const strictFirebaseAuth =
  String(import.meta.env.VITE_STRICT_FIREBASE_AUTH || 'false').toLowerCase() === 'true';

export const firebaseProjectId = config.projectId || '';

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let googleProvider: GoogleAuthProvider | null = null;

if (isFirebaseConfigured) {
  app = getApps().length > 0 ? getApp() : initializeApp(config);
  auth = getAuth(app);
  db = getFirestore(app);
  googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: 'select_account' });

  const useEmulators =
    String(import.meta.env.VITE_USE_FIREBASE_EMULATORS || 'false').toLowerCase() === 'true' &&
    typeof window !== 'undefined' &&
    window.location.hostname === 'localhost';

  if (useEmulators) {
    try {
      connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true });
      connectFirestoreEmulator(db, 'localhost', 8080);
    } catch {
      // Already connected across HMR reloads
    }
  }
}

export { app as firebaseApp, auth as firebaseAuth, db as firestoreDb, googleProvider };

export function saveLocalFirebaseOverride(cfg: FirebaseWebConfig | null) {
  if (typeof localStorage === 'undefined') return;
  if (!cfg) {
    localStorage.removeItem('civicgrid_firebase_override');
    return;
  }
  localStorage.setItem('civicgrid_firebase_override', JSON.stringify(cfg));
}
