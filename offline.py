"""Build a self-contained HTML edition for modern desktop browsers."""
from pathlib import Path
from base64 import b64encode
import json
web = Path('docs')
page = (web/'index.html').read_text()
font = b64encode((web/'Vazirmatn.woff2').read_bytes()).decode()
page = page.replace("url(Vazirmatn.woff2)", "url(data:font/woff2;base64,"+font+")")
page += "\n<!-- "+(web/'OFL.txt').read_text()+" -->"
scripts = {name:(web/name).read_text() for name in ('engine.js','mic.js')}
assets = {p.name:b64encode(p.read_bytes()).decode() for p in web.iterdir() if p.suffix in ('.pack','.wasm')}
code = (web/'app.js').read_text().replace('const modulePath=name=>name', '''
const modules = %s
const modulePath=name=>URL.createObjectURL(new Blob([modules[name]],{type:"text/javascript"}))
const embedded = %s
''' % (json.dumps(scripts),json.dumps(assets))).replace("await fetch(path)", "await fetch('data:application/octet-stream;base64,'+embedded[path])")
Path('build').mkdir(exist_ok=True)
Path('build/EchoScribe.html').write_text(page.replace('<script src="app.js"></script>', '<script>'+code+'</script>'))
