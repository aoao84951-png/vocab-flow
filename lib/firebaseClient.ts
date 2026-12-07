'use client';
import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
export const usesFirestore = process.env.NEXT_PUBLIC_VOCAB_STORAGE === 'firestore';
export function firebaseServices() {
  const options = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  };
  if (!options.apiKey || !options.projectId || !options.authDomain || !options.appId) throw new Error('Firebase 연결 설정을 확인해 주세요.');
  const app = getApps().length ? getApp() : initializeApp(options);
  return { auth: getAuth(app), db: getFirestore(app) };
}
