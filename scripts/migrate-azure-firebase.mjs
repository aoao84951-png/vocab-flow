import fs from 'node:fs/promises';
import os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
const root = os.homedir() + '/.config/vocab-flow/';
const credentials = JSON.parse(await fs.readFile(root + 'firebase-service-account.json', 'utf8'));
if (credentials.project_id !== 'voca-c01dc') throw Error('Wrong destination');
const sourceKey = (await fs.readFile(root + 'supabase-service-role.txt', 'utf8')).trim();
const headers = { apikey: sourceKey, Authorization: `Bearer ${sourceKey}` };
const db = getFirestore(initializeApp({ credential: cert(credentials) }));
const digest = value => createHash('sha256').update(value).digest('hex');
async function source(table) {
  const rows=[];
  for(let offset=0;;offset+=500){
    const url=new URL('/rest/v1/'+table,process.env.NEXT_PUBLIC_SUPABASE_URL);
    url.search=new URLSearchParams({select:'*',limit:'500',offset:String(offset),order:table==='azure_tts_usage'?'month':'cache_key'});
    const response=await fetch(url,{headers,signal:AbortSignal.timeout(30000)});
    if(!response.ok)throw Error(`Source read failed: ${table} ${response.status}`);
    const page=await response.json();rows.push(...page);if(page.length<500)break;
  }
  return rows;
}
const usage=await source('azure_tts_usage');const audio=await source('azure_tts_audio');
const migrationId='azure-'+randomUUID();const backupDirectory=os.homedir()+'/vocab-flow-backups/'+migrationId;
await fs.mkdir(backupDirectory,{recursive:true,mode:0o700});
for(const [name,rows]of Object.entries({azure_tts_usage:usage,azure_tts_audio:audio}))await fs.writeFile(backupDirectory+'/'+name+'.json',JSON.stringify(rows),{mode:0o600});
for(const row of usage){
  if(!Number.isInteger(row.used)||row.used<0||row.used>500000)throw Error('Invalid source budget');
  const ref=db.collection('azure_tts_usage').doc(row.month);
  await db.runTransaction(async transaction=>{
    const current=await transaction.get(ref);const used=current.exists?current.data().used:0;
    if(!Number.isInteger(used)||used<0)throw Error('Invalid destination budget');
    transaction.set(ref,{...row,used:Math.max(used,row.used)});
  });
  if((await ref.get()).data().used<row.used)throw Error('Budget verification failed');
}
for(const row of audio){
  const ref=db.collection('azure_tts_audio').doc(row.cache_key);const existing=await ref.get();
  if(!existing.exists){
    const chunks=row.audio_base64.match(/.{1,200000}/g)??[];
    if(!chunks.length||chunks.length>40)throw Error('Audio exceeds safe batch size');
    const batch=db.batch();batch.create(ref,{cache_key:row.cache_key,created_at:row.created_at,parts:chunks.length,sha256:digest(row.audio_base64)});
    chunks.forEach((payload,i)=>batch.create(ref.collection('parts').doc(String(i).padStart(4,'0')),{payload}));await batch.commit();
  }
  const manifest=(await ref.get()).data();
  const parts=await Promise.all(Array.from({length:manifest.parts},(_,i)=>ref.collection('parts').doc(String(i).padStart(4,'0')).get()));
  const actual=parts.map(doc=>doc.data()?.payload).join('');
  if(actual!==row.audio_base64||digest(actual)!==manifest.sha256)throw Error('Audio content verification failed');
}
const finalUsage=await source('azure_tts_usage');const finalAudio=await source('azure_tts_audio');
const sourceUnchanged=JSON.stringify(usage)===JSON.stringify(finalUsage)&&JSON.stringify(audio)===JSON.stringify(finalAudio);
const report={migrationId,createdAt:new Date().toISOString(),usageRows:usage.length,audioRows:audio.length,usageSha256:digest(JSON.stringify(usage)),audioSha256:digest(JSON.stringify(audio)),sourceUnchanged,verified:true};
await fs.writeFile(backupDirectory+'/verification.json',JSON.stringify(report,null,2),{mode:0o600});
await db.collection('migration_reports').doc(migrationId).create(report);
console.log(JSON.stringify({...report,backupDirectory},null,2));
if(!sourceUnchanged)process.exitCode=2;
await db.terminate();
