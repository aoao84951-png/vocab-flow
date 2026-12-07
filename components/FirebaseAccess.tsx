'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { firebaseServices } from '@/lib/firebaseClient';
export default function FirebaseAccess({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const owner = process.env.NEXT_PUBLIC_FIREBASE_OWNER_EMAIL;
  useEffect(() => {
    try { return onAuthStateChanged(firebaseServices().auth, setUser, e => setError(e.message)); }
    catch (e) { setError(e instanceof Error ? e.message : '연결 설정을 확인해 주세요.'); }
  }, []);
  const allowed = Boolean(owner && user?.emailVerified && user.email === owner);
  if (allowed) return children;
  async function login() {
    setBusy(true); setError('');
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ login_hint: owner || '', prompt: 'select_account' });
      const result = await signInWithPopup(firebaseServices().auth, provider);
      if (!result.user.emailVerified || result.user.email !== owner) {
        await signOut(firebaseServices().auth);
        setError('이 단어장의 소유자 계정으로 로그인해 주세요.');
      }
    } catch { setError('로그인을 완료하지 못했습니다. 다시 시도해 주세요.'); }
    finally { setBusy(false); }
  }
  return <main className="flex min-h-[100svh] items-center justify-center bg-white p-6 text-[#4b5058]"><div className="w-full max-w-sm rounded-2xl border border-[#e7edf2] p-7 text-center"><h1 className="text-xl font-semibold">ᴠᴏᴄᴀ</h1><p className="mt-4 text-sm">내 단어장을 열려면 Google 계정으로 로그인해 주세요.</p>{error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}<button className="mt-6 rounded-xl bg-[#eaf3fa] px-5 py-3 text-sm" disabled={busy || (!error && user === undefined)} onClick={login}>{busy ? '로그인 중…' : user === undefined && !error ? '연결 중…' : 'Google로 로그인'}</button></div></main>;
}
