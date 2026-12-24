'use strict'
const assert = require('node:assert/strict')
const test = require('node:test')
const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')
const {gzipSync} = require('node:zlib')

const src = fs.readFileSync(path.join(__dirname, '../android/assets/keyboard.js'), 'utf8')
const tick = () => new Promise(resolve => setImmediate(resolve))
const block = Buffer.alloc(16000).toString('base64')

function setup(workerFactory) {
  const calls = []
  let worker
  class MockWorker {
    constructor() { worker = this; this.messages = []; this.terminated = false }
    postMessage(message) { this.messages.push(message); workerFactory?.(this, message) }
    terminate() { this.terminated = true }
    emit(message) { return this.onmessage({data: message}) }
  }
  const context = vm.createContext({
    Worker: MockWorker, atob, Uint8Array, Float32Array, DataView, ArrayBuffer,
    fetch: async name => new Response(name.endsWith('.pack') ? gzipSync(Buffer.from('dummy')) : new Uint8Array(8)),
    Response, DecompressionStream,
    KeyboardResult: {partial: text => calls.push(['partial', text]),
      complete: text => calls.push(['complete', text]), failed: () => calls.push(['failed'])}
  })
  // Use real async flow but tiny dummy assets for protocol tests.
  vm.runInContext(src, context)
  return {context, calls, get worker() { return worker }}
}

test('explicit language streams before stop, replaces drafts and flushes remainder', async () => {
  const s = setup()
  await s.context.startListening('fa')
  s.context.appendPcm(block)
  await s.worker.emit({type:'ready'})
  await s.worker.emit({type:'loaded'})
  assert.deepEqual(s.worker.messages.map(m=>m.type), ['init','model','start','audio'])
  s.context.appendPcm(block)
  assert.equal(s.worker.messages.filter(m=>m.type==='audio').length,1)
  await s.worker.emit({type:'events',ev:[{type:'partial',open:[{text:'سلام'}],tail:[]}]})
  assert.deepEqual(s.calls, [['partial','سلام']])
  assert.equal(s.worker.messages.filter(m=>m.type==='audio').length,2)
  await s.worker.emit({type:'events',ev:[{type:'replace',words:[{text:'سلام'},{text:'دنیا'}]}]})
  assert.deepEqual(s.calls.at(-1),['partial','سلام دنیا'])
  s.context.stopListening()
  assert.equal(s.worker.messages.at(-1).type,'stop')
  await s.worker.emit({type:'events',ev:[{type:'replace',words:[{text:'سلام'},{text:'دنیا'},{text:'!',join:true}]}]})
  await s.worker.emit({type:'stopped'})
  assert.deepEqual(s.calls.at(-1),['complete','سلام دنیا!'])
  assert.equal(s.worker.terminated,true)
})

test('Auto buffers initial speech and replays all samples once language resolved', async () => {
  const s=setup()
  await s.context.startListening('auto')
  await s.worker.emit({type:'ready'})
  for(let i=0;i<3;i++) s.context.appendPcm(block)
  assert.equal(s.worker.messages.at(-1).type,'init')
  s.context.appendPcm(block)
  assert.equal(s.worker.messages.at(-1).type,'detect')
  assert.equal(s.worker.messages.at(-1).x.length,32000)
  s.context.appendPcm(block)
  await s.worker.emit({type:'detected',lang:'en'})
  await s.worker.emit({type:'loaded'})
  assert.equal(s.worker.messages.find(m=>m.type==='start').langs,'en')
  for(let i=0;i<5;i++) await s.worker.emit({type:'events',ev:[]})
  assert.equal(s.worker.messages.filter(m=>m.type==='audio').reduce((n,m)=>n+m.x.length,0),40000)
  s.context.stopListening()
  await s.worker.emit({type:'stopped'})
  assert.deepEqual(s.calls,[['complete','']])
})

test('stop before initial Auto detection still analyzes short speech; silence completes cleanly', async () => {
  const s=setup()
  await s.context.startListening('auto')
  s.context.appendPcm(block)
  s.context.stopListening()
  await s.worker.emit({type:'ready'})
  assert.equal(s.worker.messages.at(-1).type,'detect')
  await s.worker.emit({type:'detected',lang:null})
  assert.deepEqual(s.calls,[['complete','']])
  assert.equal(s.worker.terminated,true)
})

test('Auto retries if more audio arrived after the last silent detection', async () => {
  const s=setup()
  await s.context.startListening('auto')
  await s.worker.emit({type:'ready'})
  for(let i=0;i<4;i++) s.context.appendPcm(block)
  s.context.appendPcm(block)
  s.context.stopListening()
  await s.worker.emit({type:'detected',lang:null})
  assert.equal(s.worker.messages.at(-1).type,'detect')
  assert.equal(s.worker.messages.at(-1).x.length,40000)
  await s.worker.emit({type:'detected',lang:null})
  assert.deepEqual(s.calls,[['complete','']])
})

test('worker failure terminates and does not report stale results',async()=>{
  const s=setup()
  await s.context.startListening('en')
  await s.worker.emit({type:'error'})
  await s.worker.emit({type:'stopped'})
  assert.deepEqual(s.calls,[['failed']])
  assert.equal(s.worker.terminated,true)
})
