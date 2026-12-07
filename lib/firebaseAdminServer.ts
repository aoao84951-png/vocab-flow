import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
export function firebaseAdminDatabase() {
  const existing = getApps().find(app => app.name === 'vocab-flow-server');
  if (existing) return getFirestore(existing);
  const serialized = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serialized) throw new Error('Firebase server credentials missing');
  const credentials = JSON.parse(serialized);
  if (credentials.project_id !== 'voca-c01dc') throw new Error('Wrong Firebase project');
  return getFirestore(initializeApp({ credential: cert(credentials) }, 'vocab-flow-server'));
}
