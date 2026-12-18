import { initializeApp, getApps } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyDJ_jC6R4BwboWbGEQSDeb2kkgZois6BsI',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'ycrm-v2o.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'ycrm-v2o',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'ycrm-v2o.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '233630699246',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:233630699246:web:bad3efd7e68693223aadff',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-6KZK8N53J8',
};

export const app = getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

/**
 * Secondary Auth instance used by HR to create employee Auth accounts
 * on the Spark plan without signing out the current HR session.
 */
export function getSecondaryAuth() {
  const existing = getApps().find((a) => a.name === 'secondary-hr-worker');
  const secondaryApp = existing || initializeApp(firebaseConfig, 'secondary-hr-worker');
  return getAuth(secondaryApp);
}
