const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {stripTypeScriptTypes} = require('node:module');
const codec = import('../lib/vocabSnapshot.ts');
const rows = [{id:'original-id',created_at:'2026-09-21T00:00:00Z',data:[{id:'folder',title:'한글📚',folders:[],days:[{id:'day',words:[{id:'w',word:'vocabulary',notes:null,examples:[],html:'<b>뜻</b>'}]}]}]}];
test('large Unicode data, nulls, empty arrays and original metadata survive chunked migration',async()=>{
 const {encodeSnapshot,decodeSnapshot}=await codec;
 const large=structuredClone(rows);large[0].data[0].description='한글📚\n'.repeat(210000);
 const snapshot=await encodeSnapshot(large);
 assert.ok(snapshot.manifest.bytes>1048576);
 for(const part of snapshot.parts)assert.ok(Buffer.byteLength(part)<1000000);
 assert.deepEqual(await decodeSnapshot(snapshot.manifest,snapshot.parts),large);
});
test('missing, reordered or corrupted chunks cannot be loaded',async()=>{
 const {encodeSnapshot,decodeSnapshot}=await codec;
 const snapshot=await encodeSnapshot(rows);
 await assert.rejects(decodeSnapshot(snapshot.manifest,[]));
 await assert.rejects(decodeSnapshot(snapshot.manifest,[snapshot.parts[0]+' ']));
 await assert.rejects(decodeSnapshot({...snapshot.manifest,sha256:'0'.repeat(64)},snapshot.parts));
 await assert.rejects(decodeSnapshot({...snapshot.manifest,parts:10000},snapshot.parts));
});
async function storage(){
 const c=await codec;const initial=await c.encodeSnapshot(rows);
 const docs=new Map([['vocab/state',initial.manifest],['vocab_versions/'+initial.manifest.version,initial.manifest],...initial.parts.map((payload,i)=>[`vocab_versions/${initial.manifest.version}/parts/${String(i).padStart(4,'0')}`,{payload}])]);
 const read = async key=>({exists:()=>docs.has(key),data:()=>structuredClone(docs.get(key))});
 const context=vm.createContext({console,crypto,JSON,Promise,usesFirestore:true,firebaseServices:()=>({db:{}}),doc:(_, ...parts)=>parts.join('/'),getDocFromServer:read,
 writeBatch:()=>{const updates=[];return{set:(key,value)=>updates.push([key,value]),commit:async()=>updates.forEach(([k,v])=>docs.set(k,structuredClone(v)))}} ,
 runTransaction:async(_,callback)=>{const writes=[];await callback({get:read,set:(k,v)=>writes.push([k,v])});writes.forEach(([k,v])=>docs.set(k,structuredClone(v)));},...c});
 let code=stripTypeScriptTypes(fs.readFileSync('lib/vocabStorage.ts','utf8')).replace(/^import .*;\n/gm,'').replaceAll('export ','');vm.runInContext(code,context);
 return{context,docs,c};
}
test('failed initial load cannot overwrite Firebase and queued saves retain original row identity',async()=>{
 const{context:s,docs,c}=await storage();await assert.rejects(s.saveVocabBooks([]));
 await s.loadVocabBooks();
 const a=[{id:'folder',title:'first',folders:[],days:[]}],b=[{id:'folder',title:'second',folders:[],days:[]}];
 await Promise.all([s.saveVocabBooks(a),s.saveVocabBooks(b)]);
 const m=docs.get('vocab/state');const parts=Array.from({length:m.parts},(_,i)=>docs.get(m.location === 'live' ? `vocab_live/${String(i).padStart(4,'0')}` : `vocab_versions/${m.version}/parts/${String(i).padStart(4,'0')}`).payload);
 const result=await c.decodeSnapshot(m,parts);assert.equal(result[0].id,'original-id');assert.equal(result[0].created_at,rows[0].created_at);assert.deepEqual(result[0].data,b);
});
test('another device update blocks stale saves instead of overwriting its pointer',async()=>{
 const{context:s,docs}=await storage();await s.loadVocabBooks();
 docs.set('vocab/state',{...docs.get('vocab/state'),version:'other-device'});
 await assert.rejects(s.saveVocabBooks([{title:'stale'}]),/다른 기기/);
 assert.equal(docs.get('vocab/state').version,'other-device');
 await assert.rejects(s.saveVocabBooks([]),/저장을 중단/);
});
