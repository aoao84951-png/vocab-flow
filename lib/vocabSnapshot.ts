/** Lossless storage envelope; app folder/word data is never reshaped. */
export type VocabRow = { id: string | number; data: unknown[]; [key: string]: unknown };
export type SnapshotManifest = {
  format: 'vocab-flow-json-v1'; version: string; parts: number;
  sha256: string; bytes: number; rows: number; createdAt: string; location?: 'live';
};
export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
export function validateRows(value: unknown): asserts value is VocabRow[] {
  if (!Array.isArray(value) || !value.length || value.some(row => !row || !['string', 'number'].includes(typeof row.id) || !Array.isArray(row.data))) {
    throw new Error('단어장 데이터 형식이 올바르지 않습니다. 저장을 중단했습니다.');
  }
}
export async function encodeSnapshot(rows: VocabRow[], version = crypto.randomUUID()) {
  validateRows(rows);
  const payload = JSON.stringify(rows);
  const parts: string[] = [];
  for (let offset = 0; offset < payload.length;) {
    let end = Math.min(offset + 100000, payload.length);
    const last = payload.charCodeAt(end - 1);
    if (end < payload.length && last >= 0xd800 && last <= 0xdbff) end--;
    parts.push(payload.slice(offset, end));
    offset = end;
  }
  if (parts.length > 400) throw new Error('저장할 데이터가 너무 큽니다. 기존 데이터는 유지됩니다.');
  const manifest: SnapshotManifest = {
    format: 'vocab-flow-json-v1', version, parts: parts.length,
    sha256: await sha256(payload), bytes: new TextEncoder().encode(payload).length,
    rows: rows.length, createdAt: new Date().toISOString(),
  };
  return { manifest, parts };
}
export function validateManifest(value: unknown): asserts value is SnapshotManifest {
  const m = value as SnapshotManifest | null;
  if (!m || m.format !== 'vocab-flow-json-v1' || !/^[a-zA-Z0-9_-]{1,100}$/.test(m.version) || !Number.isInteger(m.parts) || m.parts < 1 || m.parts > 400 || !/^[a-f0-9]{64}$/.test(m.sha256) || !Number.isInteger(m.bytes) || m.bytes < 1 || !Number.isInteger(m.rows) || m.rows < 1 || (m.location !== undefined && m.location !== 'live')) throw new Error('저장된 단어장 정보를 확인할 수 없습니다.');
}
export async function decodeSnapshot(manifest: SnapshotManifest, parts: string[]): Promise<VocabRow[]> {
  validateManifest(manifest);
  if (parts.length !== manifest.parts || parts.some(part => typeof part !== 'string')) throw new Error('단어장 일부가 누락되어 불러오기를 중단했습니다.');
  const payload = parts.join('');
  if (new TextEncoder().encode(payload).length !== manifest.bytes || await sha256(payload) !== manifest.sha256) throw new Error('단어장 검증에 실패했습니다. 기존 데이터를 덮어쓰지 않습니다.');
  const rows: unknown = JSON.parse(payload);
  validateRows(rows);
  if (rows.length !== manifest.rows) throw new Error('단어장 행 수가 일치하지 않습니다.');
  return rows;
}
