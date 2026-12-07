const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ts=require('typescript');
function setup(initial={}) {
  const storage=new Map(Object.entries(initial));
  const context={exports:{},window:{localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)}}};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/englishVoices.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,context);
  return {...context.exports,context};
}
test('existing accents preserve their original voices',()=>{
  for(const [accent,voice] of Object.entries({US:'en-US-Wavenet-D',UK:'en-GB-Wavenet-B',AU:'en-AU-Wavenet-B'})) {
    const api=setup({'vocab-flow-english-accent':accent});
    assert.equal(api.getSelectedEnglishVoice(),voice);
  }
});
test('each accent remembers its own selection and ignores invalid voices',()=>{
  const api=setup();
  api.saveEnglishVoice('US','en-US-Wavenet-F');
  api.saveEnglishVoice('UK','en-GB-Wavenet-C');
  api.saveEnglishAccent('UK');
  assert.equal(api.getSelectedEnglishVoice(),'en-GB-Wavenet-C');
  api.saveEnglishVoice('UK','en-US-Wavenet-F');
  assert.equal(api.getSelectedEnglishVoice(),'en-GB-Wavenet-C');
  api.saveEnglishAccent('US');
  assert.equal(api.getSelectedEnglishVoice(),'en-US-Wavenet-F');
});
test('unavailable browser storage still permits session choices',()=>{
  const api=setup();
  api.context.window.localStorage={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}};
  api.saveEnglishAccent('AU');
  api.saveEnglishVoice('AU','en-AU-Wavenet-C');
  assert.equal(api.getSelectedEnglishVoice(),'en-AU-Wavenet-C');
});
