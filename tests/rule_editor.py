"""Regresión del editor en Chromium, con API simulada y sin tocar el firewall."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

browser = os.environ.get("RUNFW_TEST_BROWSER") or next(
    (path for name in ("chromium", "chromium-browser", "brave-browser", "google-chrome")
     if (path := shutil.which(name))), None)
if not browser:
    raise SystemExit("Indica RUNFW_TEST_BROWSER con la ruta de un navegador Chromium")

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
 assert(!errors.length,errors.join('; '));
 document.getElementById('result').textContent='PASS: crear, selectores, guardar, recargar, validar y editar';
})().catch(error=>document.getElementById('result').textContent='FAIL: '+error.stack);
"""
with tempfile.TemporaryDirectory(prefix="runfw-rule-editor-") as tmp:
    base = Path(tmp)
    (base / "app.js").write_text(app)
    (base / "checks.js").write_text(checks)
    html = base / "index.html"
    html.write_text('<!doctype html><main id="root"></main><dialog id="dialog"></dialog>'
                    '<div id="toast" hidden></div><pre id="result">PENDING</pre>'
                    '<script src="app.js"></script><script src="checks.js"></script>')
    result = subprocess.run(
        [browser, "--headless", "--no-sandbox", "--no-first-run", "--no-default-browser-check",
         "--disable-background-networking", "--disable-gpu", "--disable-dev-shm-usage",
         f"--user-data-dir={base / 'profile'}", "--allow-file-access-from-files",
         "--virtual-time-budget=3000", "--dump-dom", html.as_uri()],
        capture_output=True, text=True, timeout=30)
    if result.returncode or '<pre id="result">PASS:' not in result.stdout:
        raise SystemExit(result.stdout + result.stderr)
    print("PASS: crear, selectores, guardar, recargar, validar y editar")
