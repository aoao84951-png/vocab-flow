const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function setup() {
  const spoken = [];
  let cancellations = 0;
  const context = {
    exports: {}, console: { warn() {} }, Date, DOMException,
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
    window: { speechSynthesis: {
      getVoices: () => [{ lang: 'ko-KR' }, { lang: 'en-GB' }, { lang: 'en-US' }],
      speak: (utterance) => spoken.push(utterance),
      cancel: () => { cancellations++; },
    } },
  };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/browserSpeech.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, context);
  return { ...context.exports, spoken, context, cancellations: () => cancellations };
}

test('successful cloud playback does not use device speech', async () => {
  const api = setup();
  let calls = 0;
  await api.withSpeechFallback('hello', 'en-US-Wavenet-D', async () => { calls++; });
  assert.equal(calls, 1);
  assert.equal(api.spoken.length, 0);
});

test('billing failure falls back with selected accent and backs off cloud requests', async () => {
  const api = setup();
  let calls = 0;
  const fail = async () => { calls++; throw new Error('PERMISSION_DENIED: billing disabled'); };
  const first = api.withSpeechFallback('hello', 'en-GB-Wavenet-B', fail);
  await new Promise(setImmediate);
  assert.equal(api.spoken[0].lang, 'en-GB');
  assert.equal(api.spoken[0].voice.lang, 'en-GB');
  api.spoken[0].onend();
  await first;
  const second = api.withSpeechFallback('안녕', 'ko-KR-Wavenet-A', fail);
  assert.equal(api.spoken[1].lang, 'ko-KR');
  api.spoken[1].onend();
  await second;
  assert.equal(calls, 1);
});

test('stopping mobile playback cancels device speech and settles its promise', async () => {
  const api = setup();
  const controller = new AbortController();
  const result = api.speakWithDevice('hello', 'en-US-Wavenet-D', controller.signal);
  const rejection = assert.rejects(result, { name: 'AbortError' });
  controller.abort();
  await rejection;
  assert.equal(api.cancellations(), 1);
});

test('stopping a pending cloud request never starts fallback speech', async () => {
  const api = setup();
  const controller = new AbortController();
  let fail;
  const result = api.withSpeechFallback('hello', 'en-US-Wavenet-D', () => new Promise((_, reject) => { fail = reject; }), controller.signal);
  const rejection = assert.rejects(result);
  controller.abort();
  fail(new Error('fetch failed'));
  await rejection;
  assert.equal(api.spoken.length, 0);
});

test('unsupported browsers and blocked playback report an actionable error', async () => {
  const api = setup();
  const result = api.speakWithDevice('hello', 'en-US-Wavenet-D');
  const rejection = assert.rejects(result, /다시 눌러/);
  api.spoken[0].onerror({ error: 'not-allowed' });
  await rejection;
  delete api.context.window.speechSynthesis;
  await assert.rejects(api.speakWithDevice('hello', 'en-US-Wavenet-D'), /지원하지/);
});
