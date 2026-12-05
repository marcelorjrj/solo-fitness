import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyB1Lq9lgogHkCIbl4dTdDxu2-0EA3nWnRI',
  authDomain: 'solo-fitness-d36a7.firebaseapp.com',
  projectId: 'solo-fitness-d36a7',
  storageBucket: 'solo-fitness-d36a7.firebasestorage.app',
  messagingSenderId: '875478103137',
  appId: '1:875478103137:web:e877aeba0c767aecd2a620',
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const db = getFirestore(app);
