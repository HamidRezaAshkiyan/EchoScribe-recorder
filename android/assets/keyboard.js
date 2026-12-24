'use strict'

// A single streaming session per keyboard WebView. Buffer only while loading the
// model or while an inference is in flight. Audio continues arriving during both.
let session = null
const RATE = 16000
const CHUNK = RATE / 2
const DETECT = RATE * 2

async function keyboardAsset(path) {
  const response = await fetch(path)
  if (!response.ok) throw Error('Missing keyboard asset: ' + path)
  if (!path.endsWith('.pack')) return response.arrayBuffer()
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}

function decodePcm(encoded) {
  const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0))
  const data = new DataView(bytes.buffer)
  const samples = new Float32Array(bytes.length / 2)
  for (let i = 0; i < samples.length; i++) samples[i] = data.getInt16(i * 2, true) / 32768
  return samples
}

function appendPcm(encoded) {
  if (!session || session.ended || session.stopping) return
  const samples = decodePcm(encoded)
  session.chunks.push(samples)
  session.count += samples.length
  pump(session)
}

function take(s, count) {
  const pcm = new Float32Array(count)
  let offset = 0
  while (offset < count) {
    const chunk = s.chunks[0]
    const length = Math.min(chunk.length, count - offset)
    pcm.set(chunk.subarray(0, length), offset)
    if (length === chunk.length) s.chunks.shift()
    else s.chunks[0] = chunk.subarray(length)
    offset += length
  }
  s.count -= count
  return pcm
}

function peek(s) {
  const pcm = new Float32Array(s.count)
  let offset = 0
  for (const chunk of s.chunks) {
    pcm.set(chunk, offset)
    offset += chunk.length
  }
  return pcm
}

function finish(s, error) {
  if (s.ended) return
  s.ended = true
  s.worker.terminate()
  s.chunks = []
  s.count = 0
  if (error) KeyboardResult.failed()
  else KeyboardResult.complete(s.text)
}

function render(s, events) {
  for (const event of events) {
    if (event.type === 'commit') {
      s.words.push(...event.words)
      s.draft = []
    } else if (event.type === 'replace') {
      s.words = event.words
      s.draft = []
    } else if (event.type === 'partial') {
      s.draft = [...event.open, ...event.tail]
    }
  }
  const text = s.words.concat(s.draft).map((word, i) =>
    (i && !word.join && !word.text.startsWith('\n') ? ' ' : '') + word.text).join('').trim()
  if (text !== s.text) {
    s.text = text
    KeyboardResult.partial(text)
  }
}

function pump(s) {
  if (s.ended || s.inFlight) return
  if (s.state === 'detect') {
    if (!s.count && s.stopping) return finish(s, false)
    if (!s.stopping && s.count < s.nextDetect) return
    const audio = peek(s)
    s.lastDetectedCount = s.count
    s.inFlight = true
    // Keep the original buffered audio for replay into the selected ASR model.
    const model = s.lid.slice(0)
    s.worker.postMessage({type: 'detect', model, x: audio}, [model, audio.buffer])
  } else if (s.state === 'stream') {
    if (s.count >= CHUNK || s.stopping && s.count) {
      const pcm = take(s, Math.min(s.count, CHUNK))
      s.inFlight = true
      s.worker.postMessage({type: 'audio', x: pcm}, [pcm.buffer])
    } else if (s.stopping) {
      s.state = 'flush'
      s.worker.postMessage({type: 'stop'})
    }
  }
}

function stopListening() {
  if (!session || session.ended) return
  session.stopping = true
  pump(session)
}

async function startListening(mode) {
  if (session) return
  const worker = new Worker('engine.js')
  const s = session = {
    worker, language: mode, state: 'loading', inFlight: false, chunks: [],
    count: 0, nextDetect: DETECT, words: [], draft: [], text: '',
    ended: false, stopping: false
  }
  async function loadModel() {
    s.state = 'loading'
    s.file = s.language === 'fa' ? 'fa.tzf' : 'en-ru-uk.tzf'
    const buf = await keyboardAsset(s.file + '.pack')
    if (!s.ended) worker.postMessage({type: 'model', file: s.file, buf}, [buf])
  }

  worker.onerror = () => finish(s, true)
  worker.onmessageerror = () => finish(s, true)
  worker.onmessage = async ({data: message}) => {
    if (s.ended) return
    try {
      switch (message.type) {
        case 'ready':
          if (s.language === 'auto') {
            s.lid = await keyboardAsset('tinylid.bin.pack')
            s.state = 'detect'
            pump(s)
          } else await loadModel()
          break
        case 'detected':
          s.inFlight = false
          if (message.lang) {
            s.language = message.lang
            s.lid = null
            await loadModel()
          } else if (s.stopping) {
            // If more audio arrived during detection, try it once before ending.
            if (s.count > s.lastDetectedCount) {
              pump(s)
            } else finish(s, false)
          } else {
            s.nextDetect = s.count + DETECT
          }
          break
        case 'loaded':
          s.state = 'stream'
          worker.postMessage({type: 'start', file: s.file, langs: s.language, start: s.language})
          pump(s)
          break
        case 'events':
          render(s, message.ev)
          if (s.state === 'stream') {
            s.inFlight = false
            pump(s)
          }
          break
        case 'stopped':
          finish(s, false)
          break
        case 'error':
          finish(s, true)
          break
      }
    } catch {
      finish(s, true)
    }
  }

  try {
    const [wasm, vad, para] = await Promise.all(
      ['tinyasr.wasm', 'silero_vad.onnx.pack', 'tinypar.tpar.pack'].map(keyboardAsset))
    worker.postMessage({type: 'init', wasm, vad, para, threads: 1}, [wasm, vad, para])
  } catch {
    finish(s, true)
  }
}
