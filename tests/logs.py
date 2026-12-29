"""Regresión de logs en Chromium o Firefox, con API simulada y sin tocar el firewall."""
import os
import http.server
import threading
import urllib.parse
from pathlib import Path
import shutil
import subprocess
import tempfile

browser = os.environ.get("RUNFW_TEST_BROWSER") or next(
    (path for name in ("chromium", "chromium-browser", "brave-browser", "google-chrome", "firefox-esr", "firefox")
     if (path := shutil.which(name))), None)
if not browser:
    raise SystemExit("Indica RUNFW_TEST_BROWSER con la ruta de Chromium o Firefox")

app = (Path(__file__).resolve().parents[1] / "web/app.js").read_text()
app = app.replace("start().catch(e=>notice(e.message));", "")
checks = r"""
const assert=(condition,message)=>{if(!condition)throw Error(message)};
const errors=[];window.addEventListener('error',e=>errors.push(e.message));
(async()=>{
 setLocale('es');
 user={name:'Test',role:'admin',preferences:{}};
 draft={objects:[
  {id:'host',name:'Servidor web',kind:'address',value:'192.0.2.10',icon:'service',color:'green'},
  {id:'net',name:'Red oficina',kind:'address',value:'192.0.2.0/24'},
  {id:'v6',name:'Red IPv6',kind:'address',value:'2001:db8::/32'},
  {id:'web',name:'HTTPS',kind:'tcp',value:'443'},
  {id:'dns',name:'DNS',kind:'tcp-udp',value:'53'},
  {id:'group',name:'Servidores',kind:'address-group',members:['host']},
  {id:'nested',name:'Grupo anidado',kind:'address-group',members:['group','v6']},
  {id:'services',name:'Servicios',kind:'service-group',members:['web','dns']}
 ],rules:[{id:'r1',name:'Navegación'}]};
 state={sync:'editor',active:structuredClone(draft)};page='logs';
 const now=Math.floor(Date.now()/1000),rows=[
  [String((now-10)*1e6),'RunFW:r1:accept IN=eth0 OUT= SRC=192.0.2.10 DST=203.0.113.8 PROTO=TCP SPT=52000 DPT=443'],
  [String((now-20)*1e6),'RunFW:r2:drop IN=eth0 OUT= SRC=192.0.2.20 DST=203.0.113.8 PROTO=UDP SPT=52001 DPT=53'],
  [String((now-30)*1e6),'RunFW:r1:accept IN=eth1 OUT= SRC=2001:db8::1 DST=2001:db8:1::2 PROTO=TCP SPT=52002 DPT=443'],
 ];
 let queries=[],fail=false,deferred=null;
 api=async(op,args)=>{assert(op==='logs','Operación inesperada');queries.push(args.query);if(deferred)return await deferred;if(fail)throw Error('Journal no disponible');return structuredClone(rows)};
 render();await new Promise(r=>setTimeout(r,0));
 assert($('#events').children.length===3,'Faltan eventos');
 assert($('#events').textContent.includes('Servidor web')&&$('#events .object-color-green'),'No resuelve nombres o apariencia');
 assert(logView.period==='24h'&&logView.query===''&&queries[0].since>=now-86401&&queries[0].limit===200,'Vista inicial de las últimas 24 horas incorrecta');
 assert($('#events').textContent.includes('drop'),'La vista inicial omite reglas registradas por su acción');
 const search=value=>{const el=$('#log-query');el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}))};
 search('src:"Servidor web" service:HTTPS action:accept');assert($('#events').children.length===1,'Consulta por objetos y acción');
 search('src:192.0.2.0/24');assert($('#events').children.length===2,'Filtro CIDR');
 assert($('.log-help').contains($('#log-export')),'Exportar no está en la fila de Limpiar consulta');
 const nativeCreate=URL.createObjectURL,nativeClick=HTMLAnchorElement.prototype.click;
 let download,downloadName;
 URL.createObjectURL=blob=>{download=blob;return 'blob:test'};
 HTMLAnchorElement.prototype.click=function(){downloadName=this.download};
 user.preferences.eventsColumnOrder=[1,0,2,3,4,5,6,7,8];
 logView.sortColumn=1;logView.sortDirection='asc';logResults();
 await action('logExport','json');
 const exported=JSON.parse(await download.text());
 assert(downloadName.endsWith('.json')&&exported.length===2&&Object.keys(exported[0])[0]==='Acción','JSON no respeta filtro o columnas');
 assert(exported[0]['Acción']==='accept'&&exported[0]['Origen']==='Servidor web (192.0.2.10)'&&exported[1]['Acción']==='drop','JSON no respeta orden o valores visibles');
 await action('logExport','csv');
 const csv=await download.text();
 assert(downloadName.endsWith('.csv')&&csv.startsWith('\ufeff"Acción","Hora","Origen"')&&csv.includes('"Servidor web (192.0.2.10)"')&&csv.split('\r\n').length===4,'CSV no respeta filtro o columnas');
 URL.createObjectURL=nativeCreate;HTMLAnchorElement.prototype.click=nativeClick;
 user.preferences.eventsColumnOrder=undefined;logView.sortColumn=null;logResults();
 search('src:2001:db8::/32');assert($('#events').children.length===1,'Filtro IPv6');
 assert(logAddressMatch('::ffff:192.0.2.10','::ffff:c000:200/120'),'IPv4 embebido en IPv6');
 assert(!logAddressMatch('2001:db9::1','2001:db8::/32'),'Coincidencia IPv6 incorrecta');
 search('src:"sin cerrar');assert($('#log-query-error').textContent&&$('#events').children.length===0,'Falta error de consulta');
 await action('logClear');
 assert($('.log-query-box').contains($('[data-op=logPicker]')),'El selector no está dentro de la consulta');
 await action('logPicker');assert(!$('#log-object-picker').hidden&&$('#log-objects .object').length===5,'No aparecen los objetos de dirección');
 $('#log-object-search').value='192.0.2.10';$('#log-object-search').dispatchEvent(new Event('input'));
 assert([...$('#log-objects').children].filter(row=>!row.hidden).length===1,'La búsqueda de objetos no filtra');
 await action('logObject','0');assert($('#log-query').value==='"Servidor web"','El objeto debe insertarse sin campo');
 assert($('#log-chips').children.length===0&&$('#events').children.length===1,'El objeto creó un filtro separado');
 await action('logClear');await action('logField','dst');assert($('#log-query').value==='dst:','El atajo Destino no inserta el campo');
 await action('logPicker');
 await action('logObject','1');assert($('#log-query').value==='dst:"Red oficina"','No completa el campo elegido');
 await action('logClear');await action('logField','src');await action('logPicker');await action('logObject','6');assert($('#log-query').value==='src:"Servidores"','No inserta el grupo');
 assert($('.log-help').textContent.includes('Atajos:'),'La sección de atajos conserva el nombre anterior');
 assert($('#events').children.length===1,'El grupo no filtra sus miembros');
 await action('logClear');
 logRule='r1';logResults();assert($('#events').children.length===2,'Filtro desde regla');await action('logRuleClear');
 $('#events tr').click();assert($('#log-detail pre').textContent.includes('RunFW:r1:accept'),'Detalle no muestra mensaje');
 await action('logFrom','src');assert($('#events').children.length===1,'Filtro desde detalle');
 await action('logClear');
 const period=$('#log-period');period.value='custom';period.dispatchEvent(new Event('change'));
 $('[name=logSince]').value='2026-12-01T10:00';$('[name=logUntil]').value='2026-12-01T11:00';
 await action('logRefresh');assert(queries.at(-1).since===new Date('2026-12-01T10:00').getTime()/1000,'Consulta no envía inicio');
 assert(queries.at(-1).until===new Date('2026-12-01T11:00').getTime()/1000+59,'Consulta no envía fin');
 $('[name=logUntil]').value='2026-11-01T11:00';const count=queries.length;await action('logRefresh');assert(queries.length===count&&logView.error,'Intervalo inválido llega al servidor');
 logView.period='all';await fetchLogs();assert(queries.at(-1).since===null&&queries.at(-1).until===null,'Todo el tiempo está limitado');
 search('action:drop');$('#log-query').focus();$('#log-query').setSelectionRange(3,3);
 await action('logRefresh');assert($('#events').children.length===1&&$('#log-query').value==='action:drop','Filtro se pierde al actualizar');
 assert(document.activeElement.id==='log-query'&&$('#log-query').selectionStart===3,'Se pierde el foco al actualizar');
 await action('logAuto');assert(logView.auto&&logView.timer&&$('[data-op=logAuto]').getAttribute('aria-pressed')==='true','Auto no activa');
 await action('logAuto');assert(!logView.auto,'No pausa');
 fail=true;await action('logRefresh');assert(logView.error==='Journal no disponible'&&!logView.busy,'Error bloquea refresco');fail=false;await action('logRefresh');assert(!logView.error,'No recupera tras error');
 assert(!$('.log-explorer'),'Explorer lateral visible en Logs');
 let resolve;deferred=new Promise(r=>resolve=r);const pending=fetchLogs();page='policy';render();resolve(rows);await pending;assert(!$('.log-work')&&$('#rules'),'Respuesta antigua sobrescribe otra página');
 assert(!errors.length,errors.join('; '));
 document.getElementById('result').textContent='PASS: intervalos, consultas, objetos, grupos, detalles, actualización y navegación';
})().catch(error=>document.getElementById('result').textContent='FAIL: '+error.message+' '+error.stack);
"""
with tempfile.TemporaryDirectory(prefix="runfw-logs-") as tmp:
    base = Path(tmp)
    (base / "app.js").write_text(app)
    (base / "i18n.js").write_text((Path(__file__).resolve().parents[1] / "web/i18n.js").read_text())
    (base / "checks.js").write_text(checks)
    (base / "app.css").write_text((Path(__file__).resolve().parents[1] / "web/app.css").read_text())
    html = base / "index.html"
    html.write_text('<!doctype html><link rel="stylesheet" href="app.css"><main id="root"></main><dialog id="dialog"></dialog>'
                    '<div id="toast" hidden></div><pre id="result">PENDING</pre>'
                    '<script src="i18n.js"></script><script src="app.js"></script><script src="checks.js"></script>')
    if "webkit" in Path(browser).name:
        result = subprocess.run([browser, html.as_uri()], capture_output=True, text=True, timeout=30)
        if result.returncode or '<pre id="result">PASS:' not in result.stdout:
            raise SystemExit(result.stdout + result.stderr)
        print("PASS: intervalos, consultas, objetos, grupos, detalles, actualización y navegación")
    elif "firefox" in Path(browser).name:
        report = []
        finished = threading.Event()
        class Handler(http.server.SimpleHTTPRequestHandler):
            def __init__(self, *args, **kwargs):
                super().__init__(*args, directory=tmp, **kwargs)

            def log_message(self, *_):
                pass

            def do_GET(self):
                if self.path.startswith("/result?"):
                    report.append(urllib.parse.unquote(self.path.split("?", 1)[1]))
                    self.send_response(204)
                    self.end_headers()
                    finished.set()
                else:
                    super().do_GET()

        callback = """
new MutationObserver(()=>{
 const result=document.getElementById('result').textContent;
 if(/^(PASS|FAIL):/.test(result))fetch('/result?'+encodeURIComponent(result));
}).observe(document.getElementById('result'),{childList:true});
"""
        html.write_text(html.read_text().replace('<script src="app.js">',
                        '<script>'+callback+'</script><script src="app.js">'))
        with http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
            worker = threading.Thread(target=server.serve_forever, daemon=True)
            worker.start()
            (base / "profile").mkdir()
            process = subprocess.Popen(
                [browser, "--headless", "--no-remote", "--profile", str(base / "profile"),
                 f"http://127.0.0.1:{server.server_port}/index.html"],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            try:
                if not finished.wait(30):
                    raise SystemExit("Tiempo agotado esperando el resultado de Firefox")
                if not report[0].startswith("PASS:"):
                    raise SystemExit(report[0])
                print(report[0])
            finally:
                process.terminate()
                process.wait(timeout=10)
                server.shutdown()
    else:
        result = subprocess.run(
            [browser, "--headless", "--no-sandbox", "--no-first-run", "--no-default-browser-check",
             "--disable-background-networking", "--disable-gpu", "--disable-dev-shm-usage",
             f"--user-data-dir={base / 'profile'}", "--allow-file-access-from-files",
             "--virtual-time-budget=3000", "--dump-dom", html.as_uri()],
            capture_output=True, text=True, timeout=30)
        if result.returncode or '<pre id="result">PASS:' not in result.stdout:
            raise SystemExit(result.stdout + result.stderr)
        print("PASS: intervalos, consultas, objetos, grupos, detalles, actualización y navegación")
