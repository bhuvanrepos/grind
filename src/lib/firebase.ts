import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';

const BUILTIN_WHITELIST_EMAILS = [
  'bhuvanamd17@gmail.com',
  'bhuvanarcade@gmail.com',
  'deerajkakarla2405@gmail.com',
  'ashrafmd9848@gmail.com',
  'asif.dev1209@gmail.com',
  'shivakiran097@gmail.com',
];

const firebaseConfig = {
  apiKey:
    import.meta.env.VITE_FIREBASE_API_KEY ||
    'AIzaSyC3Q4UehhWg6kcE6YcaEPkROxXOkVcD6CY',
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ||
    'grind-command-os.firebaseapp.com',
  projectId:
    import.meta.env.VITE_FIREBASE_PROJECT_ID || 'grind-command-os',
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ||
    'grind-command-os.firebasestorage.app',
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '676179279727',
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID ||
    '1:676179279727:web:2bec3f69d122c912a7b29a',
  measurementId:
    import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-JY8CRP8CEB',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    !firebaseConfig.apiKey.includes('your_api_key')
);

export const DEFAULT_ADMIN_WORKSPACE_ID =
  (import.meta.env.VITE_ADMIN_WORKSPACE_ID as string | undefined)?.trim() ||
  'obsidian-admin-master';

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let storage: FirebaseStorage | null = null;

if (isFirebaseConfigured) {
  app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  storage = getStorage(app);
  storage.maxUploadRetryTime = 12000;
  storage.maxOperationRetryTime = 12000;
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function getEnvWhitelist(): string[] {
  const raw = (import.meta.env.VITE_WHITELIST_EMAILS as string | undefined) || '';
  const parsed = raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return (parsed.length > 0 ? parsed : BUILTIN_WHITELIST_EMAILS).slice(0, 7);
}

export { app, auth, db, storage };
