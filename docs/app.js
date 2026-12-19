'use strict'
const $=id=>document.getElementById(id)
const audio=document.querySelector('audio'), out=$('out'), record=$('record'), lang=$('lang')
let worker,ctx,source,node,stream,clip,words=[],chunks=[],samples=0,busy=false,live=false
const levels=Array(120).fill(0)
function draw(){
 const canvas=$('wave'), c=canvas.getContext('2d')
 canvas.width=canvas.clientWidth*2;canvas.height=canvas.clientHeight*2
 const dx=canvas.width/levels.length
 c.lineWidth=dx*.53;c.lineCap='round'
 levels.forEach((v,i)=>{
   const x=(i+.5)*dx,y=canvas.height/2
   const h=live?v*y*.93: y*(.05+.72*Math.sin(i*.091)**4)*(.33+.65*Math.cos(i*13.9)**2)
   c.strokeStyle=live?'#cbff95':'rgba(190,252,159,'+(.28+.7*Math.sin(Math.PI*i/120))+')'
   c.beginPath();c.moveTo(x,y-h);c.lineTo(x,y+h+.1);c.stroke()
 })
}
window.onresize=draw;draw()
function timer(s){$('clock').textContent=[Math.floor(s/3600),Math.floor(s/60)%60,Math.floor(s)%60].map(n=>String(n).padStart(2,'0')).join(':')}
function controls(){
 let n=out.value.trim().split(/\s+/).filter(Boolean).length
 $('count').textContent=n+(n===1?' word':' words')
 $('copy').disabled=!n;$('clear').disabled=busy||(!clip&&!n)
 $('choose').disabled=lang.disabled=out.readOnly=busy
 record.disabled=busy&&!live;record.classList.toggle('live',live)
 record.querySelector('span').textContent=live?'Stop':'Record'
}
out.oninput=controls
function status(s){$('state').textContent=s}
function message(s=''){$('msg').hidden=!s;$('msg').textContent=s}
function reset(){
 audio.pause();if(clip)URL.revokeObjectURL(audio.src)
 audio.removeAttribute('src');clip=null;$('media').hidden=true
 words=[];chunks=[];samples=0;levels.fill(0);out.value='';timer(0);message();status('Ready to record');controls();draw()
}
function allowReset(){return !(clip||out.value)||confirm('Replace this session? Unsaved audio and text will be lost.')}
$('clear').onclick=()=>{if(allowReset())reset()}
$('copy').onclick=async()=>{
 try{if(window.Device)Device.copy(out.value);else await navigator.clipboard.writeText(out.value)}
 catch{out.select();if(!document.execCommand('copy'))return message('Select the transcript and copy it manually.')}
 $('copy').querySelector('span').textContent='Copied!'
 setTimeout(()=>$('copy').querySelector('span').textContent='Copy text',1600)
}
function playback(blob,recorded){
 clip=blob;audio.src=URL.createObjectURL(blob);$('media').hidden=false;$('save').hidden=!recorded
}
$('save').onclick=async()=>{
 if(window.Device){
  const blob=clip
  try{
   Device.begin()
   for(let i=0;i<blob.size;i+=32768){
    const data=new Uint8Array(await blob.slice(i,i+32768).arrayBuffer())
    Device.append(btoa(String.fromCharCode(...data)))
   }
   Device.finish()
  }catch{message('Could not save audio. Check free space.')}
 }else{
  const a=document.createElement('a');a.href=audio.src;a.download='EchoScribe-'+Date.now()+'.wav';a.click()
 }
}
function wav(){
 const header=new ArrayBuffer(44), data=new DataView(header)
 function tag(i,s){for(const ch of s)data.setUint8(i++,ch.charCodeAt(0))}
 tag(0,'RIFF');tag(8,'WAVEfmt ');tag(36,'data')
 for(const [i,n] of [[4,36+samples*2],[16,16],[24,16000],[28,32000],[40,samples*2]])data.setUint32(i,n,true)
 for(const [i,n] of [[20,1],[22,1],[32,2],[34,16]])data.setUint16(i,n,true)
 return new Blob([header,...chunks],{type:'audio/wav'})
}
const modulePath=name=>name
async function asset(path){
 const r=await fetch(path)
 if(!r.ok)throw Error('Could not load '+path+'. Check your connection.')
 const buf=await r.arrayBuffer(),b=new Uint8Array(buf)
 if(b[0]===31&&b[1]===139)return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
 return buf
}
function release(){
 if(stream)stream.getTracks().forEach(t=>t.stop())
 if(ctx)ctx.close()
 ctx=stream=node=source=null
}
function finish(error){
 release();worker?.terminate();worker=null
 if(samples){playback(wav(),true);chunks=[];samples=0}
 live=busy=false;controls();draw()
 status(error?'Session interrupted':out.value?'Complete':'No speech detected')
 if(error)message(error)
}
function render(events){
 let draft=[]
 for(const e of events){
  if(e.type==='commit'){words.push(...e.words);draft=[]}
  if(e.type==='replace'){words=e.words;draft=[]}
  if(e.type==='partial')draft=[...e.open,...e.tail]
 }
 if(!events.length)return
 out.value=words.concat(draft).map((w,i)=>(i&&!w.join&&!w.text.startsWith('\n')?' ':'')+w.text).join('')
 out.scrollTop=out.scrollHeight;controls()
}
async function start(file){
 if(busy||!allowReset())return
 reset();busy=true;controls();status('Loading language pack…')
 const model=lang.value==='fa'?'fa.tzf':'en-ru-uk.tzf'
 const config={file:model,langs:lang.value,start:lang.value}
 try{
  if(!file){
   ctx=new AudioContext({sampleRate:16000});await ctx.resume()
   if(!ctx.audioWorklet)throw Error('Use an updated browser over HTTPS or localhost.')
  }
  const [wasm,vad,para,buf]=await Promise.all(['tinyasr.wasm','silero_vad.onnx.pack','tinypar.tpar.pack',model+'.pack'].map(asset))
  worker=new Worker(modulePath('engine.js'))
  worker.onerror=e=>finish(e.message||'Update your browser or Android System WebView.')
  worker.onmessage=async({data:m})=>{
   try{
    if(m.type==='error')throw Error(m.text.split('\n')[0])
    if(m.type==='ready')worker.postMessage({type:'model',file:model,buf},[buf])
    if(m.type==='loaded'){
     if(file){
      status('Decoding audio…')
      const decoded=await new OfflineAudioContext(1,1,16000).decodeAudioData(await file.arrayBuffer())
      const x=new Float32Array(decoded.length)
      for(let j=0;j<decoded.numberOfChannels;j++){
       const channel=decoded.getChannelData(j)
       for(let i=0;i<x.length;i++)x[i]+=channel[i]/decoded.numberOfChannels
      }
      playback(file,false);timer(decoded.duration);status('Transcribing…')
      worker.postMessage({type:'file',...config,x},[x.buffer])
     }else{
      status('Waiting for microphone…')
      await ctx.audioWorklet.addModule(modulePath('mic.js'))
      stream=await navigator.mediaDevices.getUserMedia({audio:true})
      await ctx.resume()
      source=ctx.createMediaStreamSource(stream)
      node=new AudioWorkletNode(ctx,'capture',{channelCount:1,channelCountMode:'explicit'})
      worker.postMessage({type:'start',...config})
      node.port.onmessage=({data:x})=>{
       if(!worker)return
       if(x===null){release();worker.postMessage({type:'stop'});return}
       if(!x.length)return
       chunks.push(Int16Array.from(x,v=>Math.max(-1,Math.min(1,v))*32767))
       samples+=x.length;timer(samples/16000)
       levels.shift();levels.push(Math.min(1,Math.max(...x.map(Math.abs))*4));draw()
       worker.postMessage({type:'audio',x},[x.buffer])
      }
      source.connect(node).connect(ctx.destination)
      live=true;controls();status('Recording')
      stream.getAudioTracks()[0].onended=stop
     }
    }
    if(m.type==='events')render(m.ev)
    if(m.type==='progress')status('Transcribing '+Math.round(100*m.done)+'%')
    if(['filedone','stopped'].includes(m.type))finish()
   }catch(e){finish(e.name==='NotAllowedError'?'Allow microphone access in Settings and try again.':e.message)}
  }
  worker.postMessage({type:'init',wasm,vad,para,threads:1},[wasm,vad,para])
 }catch(e){finish(e.message)}
}
function stop(){
 if(!live)return
 live=false;controls();status('Finishing…');node.port.postMessage('flush')
}
record.onclick=()=>live?stop():start()
$('choose').onclick=()=>$('file').click()
$('file').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)start(f)}
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
