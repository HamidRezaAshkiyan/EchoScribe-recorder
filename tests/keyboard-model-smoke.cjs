// Optional real-model smoke: node tests/keyboard-model-smoke.cjs /path/to/16kHz-mono-PCM16.wav [en|fa|auto]
'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')
const {performance} = require('node:perf_hooks')
const root = path.join(__dirname, '..')
const wave = fs.readFileSync(process.argv[2])
assert.equal(wave.toString('ascii',0,4),'RIFF')
assert.equal(wave.toString('ascii',8,12),'WAVE')
let pcm
for(let pos=12;pos+8<=wave.length;){
  const size=wave.readUInt32LE(pos+4), type=wave.toString('ascii',pos,pos+4)
  if(type==='fmt '){
    assert.equal(wave.readUInt16LE(pos+8),1)
    assert.equal(wave.readUInt16LE(pos+10),1)
    assert.equal(wave.readUInt32LE(pos+12),16000)
    assert.equal(wave.readUInt16LE(pos+22),16)
  }
  if(type==='data') pcm=wave.subarray(pos+8,pos+8+size)
  pos+=8+size+(size%2)
}
assert.ok(pcm?.length)
const language=process.argv[3]||'en'
let stopped=false, beforeStop=[], result
const engine=fs.readFileSync(path.join(root,'docs/engine.js'),'utf8')
class Worker {
  constructor(){
    this.queue=Promise.resolve()
    const ctx={performance,WebAssembly,TextDecoder,TextEncoder,console,
      self:{crossOriginIsolated:false},postMessage:data=>setImmediate(()=>!this.ended&&this.onmessage({data}))}
    this.context=vm.createContext(ctx)
    vm.runInContext(engine,this.context)
  }
  postMessage(data){this.queue=this.queue.then(()=>this.ended||this.context.onmessage({data})).catch(e=>this.onerror(e))}
  terminate(){this.ended=true}
}
const context=vm.createContext({Worker,atob,Uint8Array,Float32Array,DataView,ArrayBuffer,Response,DecompressionStream,
  fetch: async name=>{
    const filename=path.join(root, name==='tinylid.bin.pack'?'android/assets':'docs',name)
    return new Response(fs.readFileSync(filename))
  },
  KeyboardResult:{
    partial:text=>{ if(!stopped&&text) beforeStop.push(text); console.log('partial:',text) },
    complete:text=>{result=text;console.log('final:',text)},
    failed:()=>{result=null}
  }})
vm.runInContext(fs.readFileSync(path.join(root,'android/assets/keyboard.js'),'utf8'),context)
const delay=ms=>new Promise(r=>setTimeout(r,ms))
;(async()=>{
  await context.startListening(language)
  for(let i=0;i<pcm.length;i+=16000){
    context.appendPcm(pcm.subarray(i,i+16000).toString('base64'))
    await delay(500)
  }
  // Verify genuine streaming results while capture is still active.
  assert.ok(beforeStop.length>0,'no text was emitted during capture')
  stopped=true
  context.stopListening()
  for(let i=0;i<120&&result===undefined;i++)await delay(250)
  assert.ok(result,'expected nonempty final transcription')
  console.log('Real model emitted text before Stop:', beforeStop.length,'updates')
})().catch(e=>{console.error(e);process.exitCode=1})
