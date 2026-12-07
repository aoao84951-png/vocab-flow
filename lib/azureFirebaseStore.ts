import { createHash } from 'node:crypto';
import { firebaseAdminDatabase } from './firebaseAdminServer';
import { AZURE_MONTHLY_LIMIT } from './azureVoices';
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
export function createFirebaseAzureDatabase() {
  const db = firebaseAdminDatabase();
  const safe = async <T>(operation: () => Promise<T>): Promise<{ data: T | null; error: Error | null }> => {
    try { return { data: await operation(), error: null }; }
    catch { return { data: null, error: new Error('Firebase audio storage unavailable') }; }
  };
  return {
    from(table: string) {
      if (!['azure_tts_usage', 'azure_tts_audio'].includes(table)) throw new Error('Unsupported audio table');
      return {
        select(_columns: string) {
          return {
            limit: (_count: number) => safe(async () => { await db.collection(table).limit(1).get(); return []; }),
            eq(_field: string, value: string) {
              return { maybeSingle: () => safe(async (): Promise<{ used?: number; audio_base64?: string } | null> => {
                const ref = db.collection(table).doc(value);
                const record = await ref.get();
                if (!record.exists) return null;
                if (table === 'azure_tts_usage') return { used: record.data()!.used };
                const manifest = record.data()!;
                if (!Number.isInteger(manifest.parts) || manifest.parts < 1 || manifest.parts > 100) throw new Error('Invalid audio record');
                const chunks = await Promise.all(Array.from({ length: manifest.parts }, (_, i) => ref.collection('parts').doc(String(i).padStart(4, '0')).get()));
                const audio = chunks.map(chunk => { if (typeof chunk.data()?.payload !== 'string') throw new Error('Missing audio chunk'); return chunk.data()!.payload as string; }).join('');
                if (hash(audio) !== manifest.sha256) throw new Error('Audio checksum mismatch');
                return { audio_base64: audio };
              }) };
            },
          };
        },
        upsert(row: { cache_key: string; audio_base64: string; created_at?: string }) {
          return safe(async () => {
            const ref = db.collection(table).doc(row.cache_key);
            const chunks = row.audio_base64.match(/.{1,200000}/g) ?? [];
            if (!chunks.length || chunks.length > 40) throw new Error('Audio cache exceeds safe write size');
            const batch = db.batch();
            batch.set(ref, { cache_key: row.cache_key, created_at: row.created_at ?? new Date().toISOString(), parts: chunks.length, sha256: hash(row.audio_base64) });
            chunks.forEach((payload, i) => batch.set(ref.collection('parts').doc(String(i).padStart(4, '0')), { payload }));
            await batch.commit();
            return null;
          });
        },
      };
    },
    rpc(_name: string, { p_characters }: { p_characters: number }) {
      return safe(async () => {
        if (!Number.isInteger(p_characters) || p_characters < 1 || p_characters > AZURE_MONTHLY_LIMIT) return false;
        const month = new Date().toISOString().slice(0, 7) + '-01';
        const ref = db.collection('azure_tts_usage').doc(month);
        return db.runTransaction(async transaction => {
          const current = await transaction.get(ref);
          const used = current.exists ? current.data()!.used : 0;
          if (!Number.isInteger(used) || used < 0 || used + p_characters > AZURE_MONTHLY_LIMIT) return false;
          transaction.set(ref, { month, used: used + p_characters });
          return true;
        });
      });
    },
  };
}
