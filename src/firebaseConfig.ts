import { initializeApp, gettApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

Const firebaseConfig = {
  apiKey: 'SUA_API_KEY',
  authDomain: 'EU_PROJETO .firebaseapp.com',
  projectId: 'SEU_PROJETO_ID',
  storageBucket: 'SEU_PROJETO.APPSPOT.COM',
  messagingSenderId: 'SEU_SENDER_ID',
  appId: 'SEU_APP_ID',
};
Const app = getApps().length === 0 ? initializeApp(firebaseConfig)
export const auth =getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const db = getFirestore(app);
