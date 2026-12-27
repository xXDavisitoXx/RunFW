"""Regresión del editor en Chromium o Firefox, con API simulada y sin tocar el firewall."""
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
const errors=[];
window.addEventListener('error',event=>errors.push(event.message));
(async()=>{
 user={name:'Test',role:'admin',preferences:{}};
 let saved={version:1,sync:'editor',staged:{objects:[],rules:[]}};
 let rejectPreview=false;
 api=async(op,args={})=>{
  if(op==='state')return structuredClone(saved);
  if(op==='preview'){
   if(rejectPreview)throw Error('Origen: dirección inválida');
   return {};
  }
  if(op==='update'){saved.staged=structuredClone(args.policy);saved.version++;return {};}
  throw Error('Operación inesperada: '+op);
 };
 await reload();
 editRule();
 let form=ruleEditor;
 assert(typeof form.onsubmit==='function','Falta el manejador de guardado');
 assert(form.querySelector('.chain-toggle').textContent.includes('input'),'Cadena incorrecta');
 assert(form.querySelector('.ct-field .ct-toggle').textContent==='Any','Estado incorrecto');
 form.elements.name.value='SSH';form.elements.service.value='22';
 form.querySelector('[data-chain="forward"]').click();
 form.elements.ctAny.checked=false;
 const established=form.querySelector('[name="ct"][value="established"]');
 established.checked=true;established.dispatchEvent(new Event('change'));
 assert(form.elements.chain.value==='forward','El estado modificó la cadena');
 form.querySelector('[data-chain="input"]').click();
 const event=new Event('submit',{bubbles:true,cancelable:true});
 form.dispatchEvent(event);
 assert(event.defaultPrevented,'El formulario provoca una navegación');
 await new Promise(resolve=>setTimeout(resolve,0));
 assert(!ruleEditor&&dirty&&draft.rules.length===1,'La regla no llegó al borrador');
 assert(draft.rules[0].chain==='input'&&draft.rules[0].ct==='established','Selectores mezclados');
 assert(draft.rules[0].service.kind==='tcp'&&draft.rules[0].service.value==='22','Servicio incorrecto');
 await action('update');await reload();
 assert(!dirty&&draft.rules[0].name==='SSH','La política no se conservó tras recargar');
 editRule(0);form=ruleEditor;rejectPreview=true;
 form.elements.src.value='invalid';
 await form.onsubmit(new Event('submit',{cancelable:true}));
 assert(ruleEditor===form&&!form.querySelector('[role="alert"]').hidden,'Error de validación oculto');
 assert(form.querySelector('.problem-message').textContent==='Origen: dirección inválida','Mensaje incorrecto');
 assert(!form.querySelector('fieldset').disabled,'Editor bloqueado tras el error');
 form.querySelector('[data-fix-field="src"][data-fix-value="Any"]').click();
 assert(form.elements.src.value==='Any','La corrección rápida no funciona');
 rejectPreview=false;form.elements.name.value='SSH editada';
 await form.onsubmit(new Event('submit',{cancelable:true}));
 assert(!ruleEditor&&draft.rules.length===1&&draft.rules[0].name==='SSH editada','No se pudo editar');
 draft.objects=[
  {id:'host',name:'Equipo A',kind:'address',value:'192.0.2.10',comment:''},
  {id:'https',name:'HTTPS',kind:'tcp',value:'443',comment:''},
  {id:'dns',name:'DNS',kind:'udp',value:'53',comment:''}
 ];
 editObject();
 let objectForm=dlg.querySelector('form');
 objectForm.elements.name.value='Oficina';
 objectForm.elements.objectType.value='address-group';
 objectForm.elements.objectType.dispatchEvent(new Event('change'));
 assert(objectForm.elements.value.disabled,'El grupo exige un valor manual');
 assert(!objectForm.querySelector('[name=member][value=host]').disabled,'Miembro IP deshabilitado');
 assert(objectForm.querySelector('[name=member][value=https]').disabled,'Servicio permitido en grupo IP');
 objectForm.querySelector('[name=member][value=host]').checked=true;
 await objectForm.onsubmit({preventDefault(){},currentTarget:objectForm});
 const group=draft.objects.at(-1);
 assert(group.kind==='address-group'&&group.members.join(',')==='host','Grupo IP incorrecto');
 assert(objectSummary(group)==='Equipo A','No se muestran los miembros por nombre');
 assert(uses(draft.objects[0]).some(o=>o.id===group.id),'Falta referencia del grupo');
 let blocked=false;
 try{await action('deleteObject','0')}catch(error){blocked=error.message.includes('grupos')}
 assert(blocked&&draft.objects.some(o=>o.id==='host'),'Se eliminó un miembro en uso');
 editObject();objectForm=dlg.querySelector('form');
 objectForm.elements.name.value='Equipo nuevo';objectForm.elements.value.value='192.0.2.22';
 const groupSearch=objectForm.querySelector('[data-object-search=assignGroupList]');
 groupSearch.value='ofic';groupSearch.dispatchEvent(new Event('input',{bubbles:true}));
 let membership=objectForm.querySelector(`[name=parentGroup][value="${group.id}"]`);
 assert(!membership.closest('label').hidden,'El buscador no encuentra el grupo');
 membership.click();
 groupSearch.value='sin resultado';groupSearch.dispatchEvent(new Event('input',{bubbles:true}));
 assert(membership.closest('label').hidden&&membership.checked&&!membership.disabled,'El filtro pierde la asignación');
 await objectForm.onsubmit({preventDefault(){},currentTarget:objectForm});
 const newHost=draft.objects.at(-1);
 assert(draft.objects.find(o=>o.id===group.id).members.includes(newHost.id),'La asignación no se guarda');
 editObject(draft.objects.findIndex(o=>o.id===group.id));objectForm=dlg.querySelector('form');
 const memberSearch=objectForm.querySelector('[data-object-search=groupMembers]');
 memberSearch.value='192.0.2.22';memberSearch.dispatchEvent(new Event('input',{bubbles:true}));
 assert(!objectForm.querySelector(`[name=member][value="${newHost.id}"]`).closest('label').hidden,'No encuentra un miembro por IP');
 dlg.close();
 editObject();objectForm=dlg.querySelector('form');
 objectForm.elements.name.value='Servicios publicados';
 objectForm.elements.objectType.value='service-group';
 objectForm.elements.objectType.dispatchEvent(new Event('change'));
 for(const id of ['https','dns'])objectForm.querySelector(`[name=member][value=${id}]`).checked=true;
 await objectForm.onsubmit({preventDefault(){},currentTarget:objectForm});
 const services=draft.objects.at(-1);
 assert(services.kind==='service-group'&&services.members.length===2,'Grupo de servicios incorrecto');
 editRule(0);form=ruleEditor;
 const sourceGroup=form.querySelector('[data-operand=src]');
 sourceGroup.querySelector('[data-picker]').click();
 assert(!sourceGroup.querySelector(`[data-reference="${services.id}"]`),'Servicios en el selector IP');
 sourceGroup.querySelector(`[data-reference="${group.id}"]`).click();
 const serviceGroup=form.querySelector('[data-operand=service]');
 serviceGroup.querySelector('[data-picker]').click();
 assert(!serviceGroup.querySelector(`[data-reference="${group.id}"]`),'Grupo IP en el selector de servicios');
 serviceGroup.querySelector(`[data-reference="${services.id}"]`).click();
 assert(serviceGroup.querySelector('.protocol-toggle').textContent==='Según grupo','Protocolos del grupo incorrectos');
 await form.onsubmit(new Event('submit',{cancelable:true}));
 assert(!ruleEditor&&Array.isArray(draft.rules[0].src)&&draft.rules[0].src.includes(group.id)&&draft.rules[0].service===services.id,'Referencias perdidas al guardar');
 await action('update');await reload();
 assert(draft.objects.find(o=>o.id===services.id).members.length===2,'Miembros perdidos tras recargar');
 editObject(draft.objects.findIndex(o=>o.id===group.id));objectForm=dlg.querySelector('form');
 assert(objectForm.querySelector('[name=member][value=host]').checked,'No se restauran los miembros al editar');
 rejectPreview=true;objectForm.elements.name.value='Cambio rechazado';
 await objectForm.onsubmit({preventDefault(){},currentTarget:objectForm});
 assert(dlg.open&&draft.objects.find(o=>o.id===group.id).name==='Oficina','La validación modificó el borrador');
 rejectPreview=false;dlg.close();
 assert(!errors.length,errors.join('; '));
 document.getElementById('result').textContent='PASS: crear, selectores, guardar, recargar, validar, editar y grupos';
})().catch(error=>document.getElementById('result').textContent='FAIL: '+error.message+' '+error.stack);
"""
with tempfile.TemporaryDirectory(prefix="runfw-rule-editor-") as tmp:
    base = Path(tmp)
    (base / "app.js").write_text(app)
    (base / "checks.js").write_text(checks)
    html = base / "index.html"
    html.write_text('<!doctype html><main id="root"></main><dialog id="dialog"></dialog>'
                    '<div id="toast" hidden></div><pre id="result">PENDING</pre>'
                    '<script src="app.js"></script><script src="checks.js"></script>')
    if "firefox" in Path(browser).name:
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
        print("PASS: crear, selectores, guardar, recargar, validar, editar y grupos")
