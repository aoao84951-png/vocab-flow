/** Copy-only by default. Supabase is NEVER mutated.
 * node --env-file=.env.local scripts/migrate-vocab-firebase.mjs --copy
 * node --env-file=.env.local scripts/migrate-vocab-firebase.mjs --activate VERSION
 */
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { JWT } from 'google-auth-library';
import { encodeSnapshot, decodeSnapshot, validateManifest } from '../lib/vocabSnapshot.ts';
const project = 'voca-c01dc';
const database = `projects/${project}/databases/(default)`;
const base = `https://firestore.googleapis.com/v1/${database}/documents`;
async function source() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) throw Error('Supabase configuration missing');
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    const url = new URL('/rest/v1/vocab_data', process.env.NEXT_PUBLIC_SUPABASE_URL);
    url.search = new URLSearchParams({ select: '*', order: 'id', offset: String(offset), limit: '500' });
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const response = await fetch(url, { headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw Error(`Supabase read failed: ${response.status}`);
    const page = await response.json();
    if (!Array.isArray(page)) throw Error('Unexpected source response');
    rows.push(...page);
    if (page.length < 500) break;
  }
  return rows;
}
const rows = await source();
const snapshot = await encodeSnapshot(rows);
const directory = join(homedir(), 'vocab-flow-backups', `firestore-${snapshot.manifest.version}`);
await mkdir(directory, { recursive: true, mode: 0o700 });
await writeFile(join(directory, 'vocab_data.json'), JSON.stringify(rows), { mode: 0o600 });
await writeFile(join(directory, 'manifest.json'), JSON.stringify(snapshot.manifest, null, 2), { mode: 0o600 });
if (!isDeepStrictEqual(JSON.parse(await readFile(join(directory, 'vocab_data.json'), 'utf8')), rows)) throw Error('Local backup verification failed');
console.log(JSON.stringify({ state: 'backup-verified', directory, ...snapshot.manifest }, null, 2));
if (!process.argv.includes('--copy') && !process.argv.includes('--activate')) process.exit(0);
const credentials = JSON.parse(await readFile(process.env.FIREBASE_SERVICE_ACCOUNT_FILE ?? join(homedir(), '.config/vocab-flow/firebase-service-account.json'), 'utf8'));
if (credentials.project_id !== project) throw Error('Wrong Firebase project; refusing migration');
const client = new JWT({ email: credentials.client_email, key: credentials.private_key, scopes: ['https://www.googleapis.com/auth/cloud-platform'] });
const fields = object => Object.fromEntries(Object.entries(object).map(([key, value]) => [key, typeof value === 'number' ? { integerValue: String(value) } : { stringValue: value }]));
const unpack = doc => Object.fromEntries(Object.entries(doc.fields ?? {}).map(([key,value]) => [key, value.stringValue ?? Number(value.integerValue)]));
async function request(url, data) {
  try { return (await client.request({ url, method: data ? 'POST' : 'GET', ...(data ? { data } : {}), timeout: 60000 })).data; }
  catch (error) { throw new Error(`Firestore request failed (${error.response?.status ?? error.code ?? 'network'}); credentials omitted`); }
}
async function readVersion(version) {
  const manifest = unpack(await request(`${base}/vocab_versions/${version}`));
  validateManifest(manifest);
  const parts = await Promise.all(Array.from({ length: manifest.parts }, async (_, i) => unpack(await request(`${base}/vocab_versions/${version}/parts/${String(i).padStart(4, '0')}`)).payload));
  return { manifest, rows: await decodeSnapshot(manifest, parts) };
}
let version = snapshot.manifest.version;
if (process.argv.includes('--copy')) {
  const writes = [{ update: { name: `${database}/documents/vocab_versions/${version}`, fields: fields(snapshot.manifest) }, currentDocument: { exists: false } }, ...snapshot.parts.map((payload, i) => ({ update: { name: `${database}/documents/vocab_versions/${version}/parts/${String(i).padStart(4, '0')}`, fields: fields({ payload }) }, currentDocument: { exists: false } }))];
  await request(`${base}:commit`, { writes });
}
const activateAt = process.argv.indexOf('--activate');
if (activateAt !== -1) {
  version = process.argv[activateAt + 1];
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(version ?? '')) throw Error('Supply a verified version after --activate');
}
const verified = await readVersion(version);
if (!isDeepStrictEqual(verified.rows, rows)) throw Error('Copied snapshot differs from current Supabase; activation refused');
if (!isDeepStrictEqual(await source(), rows)) throw Error('Source changed during migration; repeat before activation');
if (activateAt !== -1) {
  // Activation only creates an absent pointer; never overwrites live Firebase data.
  await request(`${base}:commit`, { writes: [{ update: { name: `${database}/documents/vocab/state`, fields: fields(verified.manifest) }, currentDocument: { exists: false } }] });
  const pointer = unpack(await request(`${base}/vocab/state`));
  if (!isDeepStrictEqual(pointer, verified.manifest)) throw Error('Activation pointer verification failed');
}
const report = { state: activateAt === -1 ? 'firebase-copy-verified' : 'firebase-pointer-activated', project, location: 'asia-northeast3', version, sha256: verified.manifest.sha256, bytes: verified.manifest.bytes, rows: rows.length, sourceUnchanged: true, appSwitched: false };
await writeFile(join(directory, 'firebase-verification.json'), JSON.stringify(report, null, 2), { mode: 0o600 });
console.log(JSON.stringify(report, null, 2));
