import AsyncStorage from "@react-native-async-storage/async-storage";
import { getApp, getApps, initializeApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  initializeAuth,
  type Persistence,
} from "firebase/auth";
import { initializeFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { Platform } from "react-native";

// getReactNativePersistence only exists in Firebase Auth's React Native
// entry point, which Metro resolves at runtime; the web type declarations
// that tsc sees do not export it, so read it through a typed cast instead
// of a static named import.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { getReactNativePersistence } = require("firebase/auth") as {
  getReactNativePersistence: (storage: typeof AsyncStorage) => Persistence;
};

const firebaseConfig = {
  apiKey: "AIzaSyB1Lq9lgogHkCIbl4dTdDxu2-0EA3nWnRI",
  authDomain: "solo-fitness-d36a7.firebaseapp.com",
  projectId: "solo-fitness-d36a7",
  storageBucket: "solo-fitness-d36a7.firebasestorage.app",
  messagingSenderId: "875478103137",
  appId: "1:875478103137:web:e877aeba0c767aecd2a620",
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

function createAuth() {
  if (Platform.OS === "web") return getAuth(app);

  try {
    return initializeAuth(app, {
      persistence: getReactNativePersistence(AsyncStorage),
    });
  } catch {
    return getAuth(app);
  }
}

export const auth = createAuth();
export const googleProvider = new GoogleAuthProvider();
export const db = initializeFirestore(app, {
  experimentalForceLongPolling: true,
});

export const storage = getStorage(app);
