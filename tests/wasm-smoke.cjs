// Smoke test the exact recognition worker with the source-built WASM and
// bundled models. Silence deliberately avoids external audio files; this is
// not a speech-accuracy or on-device microphone test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { gunzipSync } = require('node:zlib');
const { performance } = require('node:perf_hooks');
const root = path.resolve(__dirname, '..');
const bytes = (p) => fs.readFileSync(path.join(root, p));
const pack = (p) => gunzipSync(bytes(p));
const events = [];
const worker = vm.createContext({
  performance, self: {}, onmessage: null,
  postMessage: (event) => events.push(event),
  WebAssembly, Uint8Array, Float32Array, TextEncoder, TextDecoder,
  console
});
vm.runInContext(bytes('docs/engine.js').toString('utf8'), worker);
async function send(data) {
  const start = events.length;
  await worker.onmessage({ data });
  const result = events.slice(start);
  assert(!result.some((e) => e.type === 'error'), JSON.stringify(result));
  return result;
}
(async () => {
  const silence = new Float32Array(16000);
  assert((await send({ type: 'init', wasm: bytes('docs/tinyasr.wasm'),
    vad: pack('docs/silero_vad.onnx.pack'), para: pack('docs/tinypar.tpar.pack') }))
    .some((e) => e.type === 'ready'));
  for (const [file, langs] of [['fa', 'fa'], ['en-ru-uk', 'en']]) {
    assert((await send({type: 'model', file, buf: pack('docs/' + file + '.tzf.pack')}))
      .some((e) => e.type === 'loaded'));
    await send({type: 'start', file, langs, start: langs});
    await send({type: 'audio', x: silence});
    assert((await send({type: 'stop'})).some((e) => e.type === 'stopped'));
    assert((await send({type: 'file', file, langs, x: silence})).some((e) => e.type === 'filedone'));
  }
  const detection = await send({type: 'detect', x: silence,
    model: pack('android/assets/tinylid.bin.pack')});
  assert(detection.some((e) => e.type === 'detected' && e.lang === null));
  console.log('PASS: Persian/English model load, live/file session and Auto silence handling');
})().catch((e) => { console.error(e); process.exitCode = 1; });
