'use client';
import { doc, getDocFromServer, runTransaction } from 'firebase/firestore';
import { firebaseServices, usesFirestore } from './firebaseClient';
import { decodeSnapshot, encodeSnapshot, validateManifest, type SnapshotManifest, type VocabRow } from './vocabSnapshot';
let loadedRows: VocabRow[] | null = null;
let loadedVersion: string | null = null;
let saveQueue: Promise<void> = Promise.resolve();
let blocked = false;
let pendingSaves = 0;
if (typeof window !== 'undefined') window.addEventListener('beforeunload', event => {
  if (pendingSaves > 0 || blocked) { event.preventDefault(); event.returnValue = ''; }
});
async function readFirebase(attempt = 0): Promise<{ manifest: SnapshotManifest; rows: VocabRow[] }> {
  const { db } = firebaseServices();
  const state = await getDocFromServer(doc(db, 'vocab', 'state'));
  if (!state.exists()) throw new Error('이전된 단어장을 찾을 수 없습니다. 빈 데이터로 시작하지 않습니다.');
  const manifest = state.data() as SnapshotManifest;
  validateManifest(manifest);
  const parts = await Promise.all(Array.from({ length: manifest.parts }, async (_, i) => {
    const part = await getDocFromServer(manifest.location === 'live' ? doc(db, 'vocab_live', String(i).padStart(4, '0')) : doc(db, 'vocab_versions', manifest.version, 'parts', String(i).padStart(4, '0')));
    if (!part.exists()) throw new Error('단어장 일부를 불러오지 못했습니다. 다시 시도해 주세요.');
    return part.data().payload as string;
  }));
  const latest = await getDocFromServer(doc(db, 'vocab', 'state'));
  if (latest.data()?.version !== manifest.version) {
    if (attempt >= 2) throw new Error('다른 기기에서 편집 중입니다. 잠시 후 다시 열어 주세요.');
    return readFirebase(attempt + 1);
  }
  return { manifest, rows: await decodeSnapshot(manifest, parts) };
}
export async function loadVocabBooks<T>(): Promise<T[]> {
  if (!usesFirestore) {
    const { supabase } = await import('@/app/lib/supabase');
    const { data, error } = await supabase.from('vocab_data').select('*').limit(1).maybeSingle();
    if (error) throw error;
    return data?.data ?? [];
  }
  await saveQueue;
  const result = await readFirebase();
  loadedRows = result.rows;
  loadedVersion = result.manifest.version;
  blocked = false;
  return result.rows[0].data as T[];
}
export function saveVocabBooks(books: unknown[]): Promise<void> {
  // Capture the edit now; later React renders cannot mutate queued data.
  const captured = JSON.parse(JSON.stringify(books)) as unknown[];
  pendingSaves++;
  const job = saveQueue.then(async () => {
    if (!usesFirestore) {
      const { supabase } = await import('@/app/lib/supabase');
      const { data: existing, error: selectError } = await supabase.from('vocab_data').select('id').limit(1).maybeSingle();
      if (selectError) throw selectError;
      const { error } = existing?.id
        ? await supabase.from('vocab_data').update({ data: captured }).eq('id', existing.id)
        : await supabase.from('vocab_data').insert({ data: captured });
      if (error) throw error;
      return;
    }
    if (!loadedRows || !loadedVersion || blocked) throw new Error('저장을 중단했습니다. 백업을 내려받고 새로고침해 주세요.');
    const { db } = firebaseServices();
    const rows = loadedRows.map((row, i) => i === 0 ? { ...row, data: captured } : row);
    const { manifest, parts } = await encodeSnapshot(rows);
    if (manifest.bytes > 4 * 1024 * 1024) throw new Error('단어장이 현재 저장 한도를 넘었습니다. 백업을 내려받아 주세요.');
    manifest.location = 'live';
    const stateRef = doc(db, 'vocab', 'state');
    await runTransaction(db, async transaction => {
      const current = await transaction.get(stateRef);
      if (!current.exists() || current.data().version !== loadedVersion) throw new Error('다른 기기에서 단어장이 변경되었습니다. 백업을 내려받고 새로고침해 주세요.');
      parts.forEach((payload, i) => transaction.set(doc(db, 'vocab_live', String(i).padStart(4, '0')), { payload }));
      transaction.set(stateRef, manifest);
    });
    // Verify committed bytes from the server, not an offline cache.
    const verified = await Promise.all(parts.map(async (_, i) => {
      const result = await getDocFromServer(manifest.location === 'live' ? doc(db, 'vocab_live', String(i).padStart(4, '0')) : doc(db, 'vocab_versions', manifest.version, 'parts', String(i).padStart(4, '0')));
      return result.data()?.payload as string;
    }));
    await decodeSnapshot(manifest, verified);
    loadedRows = rows;
    loadedVersion = manifest.version;
  });
  saveQueue = job.catch(() => { if (usesFirestore) blocked = true; });
  return job.finally(() => { pendingSaves--; });
}
