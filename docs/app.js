'use strict'
const $=id=>document.getElementById(id)
const audio=document.querySelector('audio'), out=$('out'), record=$('record'), lang=$('lang')
let worker,ctx,source,node,stream,clip,words=[],chunks=[],samples=0,busy=false,live=false
const faText={
 'Ready to record':'آمادهٔ ضبط','Record':'ضبط','Stop':'توقف','Recording':'در حال ضبط',
 'Copy text':'کپی متن','Copied!':'کپی شد','Complete':'پایان تبدیل',
 'Session interrupted':'عملیات متوقف شد','No speech detected':'گفتاری تشخیص داده نشد',
 'Loading language pack…':'در حال بارگذاری مدل زبان…','Decoding audio…':'در حال آماده‌سازی صدا…',
 'Transcribing…':'در حال تبدیل گفتار به متن…','Waiting for microphone…':'در انتظار دسترسی به میکروفون…',
 'Finishing…':'در حال تکمیل متن…',
 'Replace this session? Unsaved audio and text will be lost.':'صدا و متن ذخیره‌نشده از دست می‌روند. ادامه می‌دهید؟',
 'Select the transcript and copy it manually.':'متن را انتخاب و کپی کنید.',
 'Could not save audio. Check free space.':'ذخیرهٔ صدا ممکن نشد. فضای خالی دستگاه را بررسی کنید.',
 'Allow microphone access in Settings and try again.':'در تنظیمات، دسترسی به میکروفون را فعال کنید و دوباره تلاش کنید.',
 'Use an updated browser over HTTPS or localhost.':'از مرورگر به‌روز با HTTPS یا localhost استفاده کنید.',
 'Update your browser or Android System WebView.':'مرورگر یا Android System WebView را به‌روز کنید.'
}
let fa=false, currentStatus='Ready to record', currentMessage=''
function tr(text){
 if(!fa)return text
 if(text.startsWith('Transcribing '))return 'در حال تبدیل گفتار به متن '+text.slice(13)
 return faText[text]||text
}
function locale(persian){
 fa=persian
 const root=document.documentElement
 root.lang=fa?'fa':'en';root.dir=fa?'rtl':'ltr'
 document.title=fa?'اکواسکرایب | ضبط صدا و تبدیل گفتار به متن':'EchoScribe · Voice recorder'
 $('locale').textContent=fa?'English':'فارسی'
 $('locale').lang=fa?'en':'fa'
 $('brand').textContent=fa?'پردازش روی دستگاه · TinyASR':'On-device · TinyASR'
 $('choose').querySelector('span').textContent=fa?'انتخاب فایل صوتی':'Import audio'
 $('save').textContent=fa?'ذخیرهٔ صدا':'Save audio'
 $('clear').textContent=fa?'پاک کردن':'Clear'
 $('copy').querySelector('span').textContent=tr('Copy text')
 document.querySelector('h2').textContent=fa?'متن گفتار':'Transcript'
 lang.setAttribute('aria-label',fa?'زبان گفتار':'Spoken language')
 out.setAttribute('aria-label',fa?'متن گفتار':'Transcript')
 out.placeholder=fa?'برای نمایش متن، ضبط را شروع کنید یا یک فایل صوتی انتخاب کنید.':'Start recording or import audio to see your transcript here.'
 $('notice').textContent=label('Save audio separately before leaving.','پیش از خروج، صدا را جداگانه ذخیره کنید.')
 $('share').textContent=shareLabel()
 $('keyboard').textContent=label('Set up voice keyboard','راه‌اندازی صفحه‌کلید صوتی')
 $('historyTitle').textContent=label('History','تاریخچه')
 $('privacy').textContent=label('Transcripts are saved on this device. Audio is excluded.','متن‌ها بدون فایل صوتی روی همین دستگاه ذخیره می‌شوند.')
 $('empty').textContent=label('Your completed transcripts will appear here.','متن‌های تکمیل‌شده اینجا نمایش داده می‌شوند.')
 if(!$('storageError').hidden)historyError()
 showHistory()
 $('apk').textContent=fa?'دانلود نسخهٔ اندروید':'Android APK'
 $('guide').textContent=fa?'راهنما و کد منبع':'Guide & source'
 $('guide').href='https://github.com/HamidRezaAshkiyan/EchoScribe-recorder'+(fa?'/blob/main/README.fa.md':'')
 status(currentStatus);message(currentMessage);controls();renderUpdateStatus()
}
const motion=matchMedia('(prefers-reduced-motion: reduce)')
let frame=0,energy=0,peak=0
function draw(){
 cancelAnimationFrame(frame)
 const canvas=$('wave'), c=canvas.getContext('2d')
 const w=canvas.clientWidth*2,h=canvas.clientHeight*2
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 c.clearRect(0,0,w,h)
 const animated=busy&&!motion.matches
 const t=animated?performance.now()/1000:0
 energy+=(peak-energy)*(peak > energy ? .24 : .065)
 const count=Math.max(50,Math.round(w/11)), dx=w/count
 c.lineWidth=dx*.53;c.lineCap='round'
 for(let i=0;i<count;i++){
  const u=(i+.5)/count, taper=Math.sin(Math.PI*u)
  const ripple=.5+.3*Math.sin(19*u-3*t)+.2*Math.sin(32*u+2*t)
  const amplitude=live ? .14+.82*energy : .44+.15*Math.sin(2*t)
  const height=busy ? .035+taper*amplitude*ripple*(.77+.22*Math.sin(5*i+2*t)):
   (.05+.72*Math.sin(u*11)**4)*(.33+.65*Math.cos(i*13.9)**2)
  const x=u*w,y=h/2
  c.strokeStyle='rgba(190,252,159,'+(.28+.7*taper)+')'
  c.beginPath();c.moveTo(x,y*(1-height));c.lineTo(x,y*(1+height));c.stroke()
 }
 if(animated)frame=requestAnimationFrame(draw)
}
motion.addEventListener('change',draw)
window.onresize=draw;draw()
function timer(s){$('clock').textContent=[Math.floor(s/3600),Math.floor(s/60)%60,Math.floor(s)%60].map(n=>String(n).padStart(2,'0')).join(':')}
function controls(){
 let n=out.value.trim().split(/\s+/).filter(Boolean).length
 $('count').textContent=fa?n.toLocaleString('fa-IR')+' واژه':n+(n===1?' word':' words')
 $('share').disabled=busy||!n;$('copy').disabled=!n;$('clear').disabled=busy||(!clip&&!n)
 $('choose').disabled=lang.disabled=out.readOnly=busy
 record.disabled=busy&&!live;record.classList.toggle('live',live)
 record.querySelector('span').textContent=tr(live?'Stop':'Record')
}
out.oninput=()=>{controls();saveEntry()}
function status(s){currentStatus=s;$('state').textContent=tr(s)}
function message(s=''){$('msg').hidden=!s;currentMessage=s;$('msg').textContent=tr(s)}
function reset(){
 audio.pause();if(clip)URL.revokeObjectURL(audio.src)
 audio.removeAttribute('src');clip=null;$('media').hidden=true
 words=[];chunks=[];samples=0;entry=null;energy=peak=0;out.value='';timer(0);message();status('Ready to record');controls();draw()
}
function allowReset(){return !(clip||out.value)||confirm(label('Clear the current session? Saved history stays. Unsaved audio and text will be lost.','جلسهٔ فعلی پاک شود؟ تاریخچه باقی می‌ماند اما صدا و متن ذخیره‌نشده از دست می‌روند.'))}
$('clear').onclick=()=>{if(allowReset())reset()}
const prefix='echoscribe:transcript:'
let entry=null
const label=(en,ir)=>fa?ir:en
function historyError(){
 $('storageError').hidden=false
 $('storageError').textContent=label('History storage unavailable or full. Copy your text before leaving.','فضای ذخیره‌سازی در دسترس نیست یا پر شده است. پیش از خروج متن را کپی کنید.')
}
function saveEntry(){
 if(!entry||!out.value.trim())return
 try{
  localStorage.setItem(entry.id,JSON.stringify({...entry,text:out.value}))
  $('storageError').hidden=true
  showHistory()
 }catch{historyError()}
}
function showHistory(){
 const list=$('entries')
 const opened=new Set([...list.querySelectorAll('details[open]')].map(d=>d.id))
 const items=[]
 try{
  for(const key of Object.keys(localStorage)){
   if(!key.startsWith(prefix))continue
   const item=JSON.parse(localStorage.getItem(key))
   if(item?.id===key&&typeof item.text==='string')items.push(item)
  }
 }catch{historyError()}
 list.replaceChildren()
 $('empty').hidden=items.length>0
 $('total').textContent=items.length.toLocaleString(fa?'fa-IR':'en')
 for(const item of items.sort((a,b)=>b.date-a.date)){
  const details=document.createElement('details')
  details.id=item.id;details.open=opened.has(item.id)
  const summary=document.createElement('summary')
  const date=document.createElement('small')
  date.textContent=new Date(item.date).toLocaleString(fa?'fa-IR':'en',{dateStyle:'medium',timeStyle:'short'})+' · '+item.lang.toUpperCase()
  const preview=document.createElement('div')
  preview.dir='auto';preview.textContent=item.text.slice(0,160)
  summary.append(date,preview)
  const text=document.createElement('p')
  text.dir='auto';text.textContent=item.text
  const actions=document.createElement('div')
  actions.className='tools'
  function action(title,fn){
   const b=document.createElement('button')
   b.textContent=title;b.onclick=()=>fn(b);actions.append(b)
  }
  action(tr('Copy text'),b=>copyText(item.text,b))
  action(shareLabel(),()=>shareText(item.text))
  action(label('Delete','حذف'),()=>{
   if(!confirm(label('Delete this transcript from history?','این متن از تاریخچه حذف شود؟')))return
   try{
    localStorage.removeItem(item.id)
    if(entry?.id===item.id)entry=null
    showHistory()
   }catch{historyError()}
  })
  details.append(summary,text,actions);list.append(details)
 }
}
async function copyText(text,target){
 try{
  if(window.Device)Device.copy(text)
  else await navigator.clipboard.writeText(text)
 }catch{
  const area=document.createElement('textarea')
  area.value=text;area.style.position='fixed';area.style.top='0';document.body.append(area)
  area.select()
  let ok=false
  try{ok=document.execCommand('copy')}finally{area.remove()}
  if(!ok)return alert(tr('Select the transcript and copy it manually.'))
 }
 target.textContent=tr('Copied!')
 setTimeout(()=>target.textContent=tr('Copy text'),1600)
}
function shareLabel(){
 return window.Device||navigator.share?label('Share','اشتراک‌گذاری'):label('Save TXT','ذخیرهٔ متن')
}
async function shareText(text){
 try{
  if(window.Device)return Device.share(text)
  if(navigator.share)return await navigator.share({text})
  const link=document.createElement('a')
  link.download='EchoScribe-'+Date.now()+'.txt'
  link.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}))
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000)
 }catch(e){
  if(e.name!=='AbortError')alert(label('Unable to share. Try copying the text.','اشتراک‌گذاری ممکن نشد. متن را کپی کنید.'))
 }
}
$('copy').onclick=()=>copyText(out.value,$('copy').querySelector('span'))
$('share').onclick=()=>shareText(out.value)
window.addEventListener('storage',e=>{
 if(e.key===null||e.key===entry?.id&&e.newValue===null)entry=null
 showHistory()
})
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
 if(out.value.trim()){
  entry={id:prefix+(crypto.randomUUID?.() || Date.now()+"-"+Math.random()),date:Date.now(),lang:lang.value}
  saveEntry()
 }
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
 reset();busy=true;controls();draw();status('Loading language pack…')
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
       peak=Math.min(1,Math.max(...x.map(Math.abs))*4)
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

let updateState='idle', latestVersion=''
function renderUpdateStatus(){
 $('versionLabel').textContent=label('Version','نسخه')
 $('checkUpdates').textContent=label('Check for updates','بررسی به‌روزرسانی')
 $('viewRelease').textContent=label('View release in browser','مشاهدهٔ نسخه در مرورگر')
 $('checkUpdates').disabled=updateState==='checking'
 $('viewRelease').hidden=!['update','error','browser-error'].includes(updateState)
 let text=''
 if(updateState==='checking')text=label('Checking GitHub…','در حال بررسی گیت‌هاب…')
 if(updateState==='current')text=label('You’re up to date.','نسخهٔ شما به‌روز است.')
 if(updateState==='update')text=label('Version '+latestVersion+' is available.','نسخهٔ '+latestVersion+' در دسترس است.')
 if(updateState==='error')text=label('Could not check. Try again or view the release in your browser.','بررسی ممکن نشد. دوباره تلاش کنید یا نسخه را در مرورگر ببینید.')
 if(updateState==='browser-error')text=label('No browser is available.','مرورگری در دسترس نیست.')
 $('updateStatus').textContent=text
}
window.updateCheckResult=(result,version)=>{
 if(!['update','current','error','browser-error'].includes(result))return
 updateState=result;latestVersion=version;renderUpdateStatus()
}
if(typeof window.Device?.checkUpdates==='function'){
 $('updates').hidden=false
 $('updateVersion').textContent=Device.version()
 $('checkUpdates').onclick=()=>{
  if(updateState==='checking')return
  updateState='checking';renderUpdateStatus()
  try{Device.checkUpdates()}catch{window.updateCheckResult('error','')}
 }
 $('viewRelease').onclick=()=>Device.viewRelease()
}

const requested=new URLSearchParams(location.search).get('ui')
locale(requested?requested==='fa':navigator.language.startsWith('fa'))
if(fa)lang.value='fa'
$('locale').onclick=()=>locale(!fa)
if(window.Device){
 $('guide').hidden=$('apk').hidden=true
 $('privacyPolicy').hidden=false
}

if(typeof window.Device?.keyboard==='function'){
 $('keyboard').hidden=false
 $('keyboard').onclick=()=>Device.keyboard()
}
