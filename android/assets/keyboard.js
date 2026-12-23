'use strict'

let chunks = []

function appendPcm(encoded) {
  const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0))
  const data = new DataView(bytes.buffer)
  const samples = new Float32Array(bytes.length / 2)
  for (let i = 0; i < samples.length; i++) samples[i] = data.getInt16(i * 2, true) / 32768
  chunks.push(samples)
}

async function keyboardAsset(path) {
  const response = await fetch(path)
  if (!response.ok) throw Error('Missing keyboard asset: ' + path)
  if (!path.endsWith('.pack')) return response.arrayBuffer()
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}

async function transcribe(mode) {
  const pcm = new Float32Array(chunks.reduce((length, chunk) => length + chunk.length, 0))
  let offset = 0
  for (const chunk of chunks) {
    pcm.set(chunk, offset)
    offset += chunk.length
  }
  chunks = []
  const worker = new Worker('engine.js')
  const words = []
  let language = mode
  let file
  let ended = false

  function finish(text) {
    if (ended) return
    ended = true
    worker.terminate()
    if (text === null) KeyboardResult.failed()
    else KeyboardResult.complete(text)
  }

  async function loadModel() {
    file = language === 'fa' ? 'fa.tzf' : 'en-ru-uk.tzf'
    const buf = await keyboardAsset(file + '.pack')
    worker.postMessage({type: 'model', file, buf}, [buf])
  }

  worker.onerror = () => finish(null)
  worker.onmessage = async ({data: message}) => {
    try {
      switch (message.type) {
        case 'ready':
          if (mode === 'auto') {
            const model = await keyboardAsset('tinylid.bin.pack')
            worker.postMessage({type: 'detect', model, x: pcm}, [model])
          } else {
            await loadModel()
          }
          break
        case 'detected':
          if (!message.lang) {
            finish('')
          } else {
            language = message.lang
            await loadModel()
          }
          break
        case 'loaded':
          worker.postMessage({type: 'file', file, langs: language, x: pcm}, [pcm.buffer])
          break
        case 'events':
          for (const event of message.ev) {
            if (event.type === 'commit') words.push(...event.words)
          }
          break
        case 'filedone':
          finish(words.map((word, i) =>
            (i && !word.join && !word.text.startsWith('\n') ? ' ' : '') + word.text).join('').trim())
          break
        case 'error':
          finish(null)
          break
      }
    } catch {
      finish(null)
    }
  }

  try {
    const [wasm, vad, para] = await Promise.all(
      ['tinyasr.wasm', 'silero_vad.onnx.pack', 'tinypar.tpar.pack'].map(keyboardAsset))
    worker.postMessage({type: 'init', wasm, vad, para, threads: 1}, [wasm, vad, para])
  } catch {
    finish(null)
  }
}
