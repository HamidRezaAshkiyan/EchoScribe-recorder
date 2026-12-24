// Run with Node and jsdom installed on the test classpath; no app dependency.
const {JSDOM}=require('jsdom')
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const html=fs.readFileSync(path.join(__dirname,'../docs/index.html'),'utf8')
const js=fs.readFileSync(path.join(__dirname,'../docs/app.js'),'utf8')
function load(native){
 const dom=new JSDOM(html,{url:'https://appassets.androidplatform.net/index.html?ui=en',runScripts:'outside-only'})
 const w=dom.window
 w.matchMedia=()=>({matches:true,addEventListener:()=>{}})
 w.cancelAnimationFrame=()=>{};w.requestAnimationFrame=()=>1
 w.HTMLCanvasElement.prototype.getContext=()=>({clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}})
 if(native){
  w.calls=[]
  w.Device={version:()=>'1.3.0',checkUpdates:()=>w.calls.push('check'),viewRelease:()=>w.calls.push('view'),keyboard:()=>{}}
 }
 w.eval(js)
 return w
}
const w=load(true),$=id=>w.document.getElementById(id)
assert.equal($('updates').hidden,false)
assert.equal($('updateVersion').textContent,'1.3.0')
assert.deepEqual(w.calls,[])
$('checkUpdates').click()
assert.equal($('checkUpdates').disabled,true)
assert.match($('updateStatus').textContent,/Checking GitHub/)
$('checkUpdates').click()
assert.deepEqual(w.calls,['check'])
w.updateCheckResult('current','1.3.0')
assert.match($('updateStatus').textContent,/up to date/)
assert.equal($('viewRelease').hidden,true)
$('checkUpdates').click()
w.updateCheckResult('update','1.10.0')
assert.match($('updateStatus').textContent,/1.10.0 is available/)
$('viewRelease').click()
assert.deepEqual(w.calls,['check','check','view'])
$('locale').click()
assert.match($('checkUpdates').textContent,/بررسی به‌روزرسانی/)
assert.equal(w.document.documentElement.dir,'rtl')
assert.match($('updateStatus').textContent,/1.10.0/)
$('checkUpdates').click()
w.updateCheckResult('error','')
assert.match($('updateStatus').textContent,/بررسی ممکن نشد/)
assert.equal($('checkUpdates').disabled,false)
assert.equal($('viewRelease').hidden,false)
w.updateCheckResult('browser-error','')
assert.match($('updateStatus').textContent,/مرورگری/)
w.close()
const web=load(false)
assert.equal(web.document.getElementById('updates').hidden,true)
web.close()
console.log('Update-check UI smoke passed')
