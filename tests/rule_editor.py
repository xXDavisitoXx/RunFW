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
 setLocale('es');
 user={name:'Test',role:'admin',preferences:{}};
 let saved={version:1,sync:'editor',staged:{objects:[],rules:[]}};
 let rejectPreview=false,liveInventory,externalFailure=false,previewedPolicy;
 let interfaceNames=['lo','enp3s0'],interfaceRequests=0,dashboardRequests=0;
 api=async(op,args={})=>{
  if(op==='me')return {user};
  if(op==='interfaces'){interfaceRequests++;return {interfaces:[...interfaceNames]};}
  if(op==='state')return structuredClone(saved);
  if(op==='dashboard'){
   dashboardRequests++;
   return {status:'ok',now:1,counts:{
    filter:{input:{accept:'35',drop:'10'},forward:{drop:'5',reject:'0'}},nat:{output:{dnat:'4'},postrouting:{snat:'8'}},
    policies:[{id:'filter-rule',name:'Acceso web',kind:'filter',packets:'50'},
     {id:'nat-rule',name:'Salida NAT',kind:'nat',packets:'12'}]
   }};
  }
  if(op==='external_policy'){
   if(externalFailure)throw Error('Error de prueba al consultar nftables');
   return structuredClone(liveInventory);
  }
  if(op==='preview'){
   if(rejectPreview)throw Error('Origen: dirección inválida');
   previewedPolicy=structuredClone(args.policy);
   return {};
  }
  if(op==='update'){saved.staged=structuredClone(args.policy);saved.initial_import=false;saved.version++;return {};}
  throw Error('Operación inesperada: '+op);
 };
 await reload();
 assert($('[data-op=previousPreview]').disabled,'JSON Anterior disponible sin historial');
 editRule();
 let form=ruleEditor;
 assert(form.elements.viewGroup.value===''&&form.querySelectorAll('.policy-group-trigger').length===1,'El grupo opcional debe mostrarse en un solo selector');
 form.querySelector('.policy-group-trigger').click();
 assert(!form.querySelector('.policy-group-menu').hidden&&form.querySelector('[data-rule-group-search]'),'Falta el buscador dentro del selector de grupo');
 form.querySelector('[data-view-group=""]').click();
 await new Promise(resolve=>setTimeout(resolve,0));
 assert(form.elements.input.value===''&&form.elements.output.value==='','Las interfaces deben empezar en Any');
 const interfaceOption=value=>[...form.querySelectorAll('[data-interface="input"] input[type=checkbox]')].find(option=>option.value===value);
 assert(interfaceOption('enp3s0'),'Faltan las interfaces detectadas');
 interfaceOption('lo').click();interfaceOption('enp3s0').click();
 assert(form.elements.input.value==='lo,enp3s0','No se pueden seleccionar varias interfaces');
 interfaceNames.push('usb0');
 const interfaceMenu=form.querySelector('[data-interface="input"] details');
 interfaceMenu.open=true;
 await new Promise(resolve=>setTimeout(resolve,30));
 assert(interfaceOption('usb0'),'No se detectó la interfaz al abrir el selector');
 interfaceOption('usb0').click();
 interfaceMenu.open=false;
 await new Promise(resolve=>setTimeout(resolve,0));
 interfaceNames=['lo','enp3s0'];
 interfaceMenu.open=true;
 await new Promise(resolve=>setTimeout(resolve,30));
 assert(interfaceOption('usb0').checked&&interfaceOption('usb0').closest('label').textContent.includes('no disponible'),'Se perdió la interfaz desconectada');
 interfaceOption('None').click();
 assert(typeof form.onsubmit==='function','Falta el manejador de guardado');
 assert(form.querySelector('.chain-toggle').textContent.includes('input'),'Cadena incorrecta');
 assert(form.querySelector('.ct-field .ct-toggle').textContent==='Any','Estado incorrecto');
 assert(!form.querySelector('.tcp-flags-field').hidden,'Flags no está disponible para TCP');
 const selectFlag=value=>{const option=form.querySelector(`[name=tcpFlag][value=${value}]`);option.checked=true;option.dispatchEvent(new Event('change'));};
 selectFlag('syn');selectFlag('ack');
 assert(form.querySelector('.tcp-flags-select summary').textContent==='SYN, ACK','Resumen de flags incorrecto');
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
 assert(draft.rules[0].input===''&&draft.rules[0].output==='','None y Any deben omitir el filtro de interfaz');
 assert(draft.rules[0].chain==='input'&&draft.rules[0].ct==='established','Selectores mezclados');
 assert(draft.rules[0].service.kind==='tcp'&&draft.rules[0].service.value==='22','Servicio incorrecto');
 await action('update');await reload();
 assert(!dirty&&draft.rules[0].name==='SSH','La política no se conservó tras recargar');
 assert(draft.rules[0].tcp_flags.join(',')==='syn,ack','Flags perdidas al guardar y recargar');
 editRule(0);form=ruleEditor;rejectPreview=true;
 assert(form.querySelector('[name=tcpFlag][value=syn]').checked&&form.querySelector('[name=tcpFlag][value=ack]').checked,'No se restauran las flags al editar');
 const udp=form.querySelector('[name=protocol][value=udp]');
 udp.checked=true;udp.dispatchEvent(new Event('change'));
 assert(form.querySelector('.tcp-flags-field').hidden&&!form.querySelector('[name=tcpFlag]:checked'),'TCP/UDP conserva flags incompatibles');
 udp.checked=false;udp.dispatchEvent(new Event('change'));
 assert(!form.querySelector('.tcp-flags-field').hidden,'Flags no reaparece al volver a TCP');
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
 objectForm.elements.tags.value=' Sede central, oficinas, SEDE CENTRAL, , ';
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
 assert(group.tags.join('|')==='Sede central|oficinas','No se limpian o deduplican las Tags');
 assert(uses(draft.objects[0]).some(o=>o.id===group.id),'Falta referencia del grupo');
 let blocked=false;
 try{await action('deleteObject','0')}catch(error){blocked=error.message.includes('grupos')}
 assert(blocked&&draft.objects.some(o=>o.id==='host'),'Se eliminó un miembro en uso');
 editObject();objectForm=dlg.querySelector('form');
 objectForm.elements.name.value='Equipo nuevo';objectForm.elements.value.value='192.0.2.22';
 objectForm.elements.tags.value='producción, <img src=x onerror=alert(1)>';
 const groupSearch=objectForm.querySelector('[data-object-search=assignGroupList]');
 groupSearch.value='SEDE CENTRAL';groupSearch.dispatchEvent(new Event('input',{bubbles:true}));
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
 memberSearch.value='PRODUCCIÓN';memberSearch.dispatchEvent(new Event('input',{bubbles:true}));
 assert(!objectForm.querySelector(`[name=member][value="${newHost.id}"]`).closest('label').hidden,'No encuentra un miembro por Tag');
 assert(!objectForm.querySelector('.object-tags img'),'Las Tags se interpretan como HTML');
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
 const pickerSearch=sourceGroup.querySelector('.object-picker input');
 pickerSearch.value='SEDE CENTRAL';pickerSearch.dispatchEvent(new Event('input'));
 assert(!sourceGroup.querySelector(`[data-reference="${group.id}"]`).hidden&&sourceGroup.querySelector('[data-reference=host]').hidden,'No filtra las Tags en el selector de reglas');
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
 assert(objectForm.elements.tags.value==='Sede central, oficinas','Las Tags se pierden al guardar y recargar');
 objectForm.elements.tags.value='a'.repeat(41);
 await objectForm.onsubmit({preventDefault(){},currentTarget:objectForm});
 assert(dlg.open&&draft.objects.find(o=>o.id===group.id).tags.length===2,'Una Tag inválida modifica el borrador');
 objectForm.elements.tags.value='oficinas';
 rejectPreview=true;objectForm.elements.name.value='Cambio rechazado';
 await objectForm.onsubmit({preventDefault(){},currentTarget:objectForm});
 assert(dlg.open&&draft.objects.find(o=>o.id===group.id).name==='Oficina','La validación modificó el borrador');
 rejectPreview=false;dlg.close();
 const template={...draft.rules[0],id:'default-input-drop',name:'Regla de plantilla'};
 const imported={...template,id:'import-22',name:'SSH existente',family:'ip',service:{kind:'tcp',value:'22'}};
 const unwanted={...imported,id:'import-80',name:'HTTP existente',service:{kind:'tcp',value:'80'}};
 saved={version:2,sync:'ok',initial_import:true,staged:{objects:draft.objects,rules:[template]},
  default_policy:{rules:[template]},external:{nftables:[
   {table:{family:'ip',name:'legacy'}},
   {chain:{family:'ip',table:'legacy',name:'input',hook:'input',policy:'accept',prio:0}},
   {rule:{family:'ip',table:'legacy',chain:'input',comment:'SSH existente',expr:[{accept:null}]}},
   {rule:{family:'ip',table:'legacy',chain:'input',expr:[{jump:{target:'custom'}}]}},
   {table:{family:'inet',name:'runfw'}},
   {chain:{family:'inet',table:'runfw',name:'input',hook:'input',policy:'drop',prio:0}},
   {rule:{family:'inet',table:'runfw',chain:'input',comment:'runfw-default-input-drop',expr:[{drop:null}]}},
   {rule:{family:'ip',table:'legacy',chain:'input',comment:'HTTP existente',expr:[{accept:null}]}}
  ],candidates:{2:imported,6:{...template,id:'import-template'},7:unwanted},runfw_tables:['runfw']}};
 liveInventory={nftables:saved.external.nftables,runfw_tables:saved.external.runfw_tables};
 tab='nat';await start();
 assert(page==='dashboard'&&$('h1').textContent===t("Dashboard"),'Dashboard debe abrirse al iniciar sesión');
 assert(dashboardRequests===1,'Al iniciar sesión debe haber una sola lectura');
 render();
 assert(dashboardRequests===1,'Redibujar el Dashboard no debe consultar contadores');
 await action('refresh');
 assert(dashboardRequests===2,'Recargar debe consultar contadores');
 const totals=[...document.querySelectorAll('.dashboard-total strong')].map(el=>el.textContent);
 assert(totals.join(',')==='35,15,0,12','El Dashboard debe sumar por acción sin mezclar Filter y NAT');
 assert($('#dashboard-filter').closest('section').querySelector('progress.drop').value===10,'Faltan los aciertos por hook');
 assert($('#dashboard-nat').closest('section').querySelector('progress.dnat').value===4,'Faltan los aciertos de NAT');
 const filterSectors=$('#policy-sectors-filter'),natSectors=$('#policy-sectors-nat');
 assert(filterSectors&&natSectors,'Deben aparecer los dos gráficos circulares');
 assert(filterSectors.closest('section').textContent.includes('Acceso web')&&!filterSectors.closest('section').textContent.includes('Salida NAT'),'Access Control debe mostrar solo sus políticas');
 assert(natSectors.closest('section').textContent.includes('Salida NAT')&&!natSectors.closest('section').textContent.includes('Acceso web'),'NAT debe mostrar solo sus políticas');
 assert(natSectors.closest('section').textContent.includes('100%'),'Los porcentajes de NAT deben usar su propio total');
 const grouped=dashboardSectors({policies:Array.from({length:9},(_,i)=>({id:String(i),kind:'nat',packets:String(i+1)})).concat({id:'filter',kind:'filter',packets:'1000'})},'nat');
 assert(grouped.length===8&&grouped[7].name===t("Otras políticas")&&grouped[7].packets===3n,'NAT debe agrupar sus políticas restantes sin incluir Access Control');
 const emptyNat=document.createElement('div');
 emptyNat.innerHTML=['filter','nat'].map(kind=>dashboardDistribution({policies:[{id:'filter',kind:'filter',packets:'5'},{id:'nat',kind:'nat',packets:'0'}]},kind)).join('');
 assert(emptyNat.querySelector('#policy-sectors-filter')&&!emptyNat.querySelector('#policy-sectors-nat')&&emptyNat.textContent.includes(t("Sin aciertos")),'NAT sin aciertos debe mostrar su estado vacío');
 await action('page','policy');
 await action('page','dashboard');
 assert(dashboardRequests===3,'Volver al Dashboard debe consultar contadores');
 await action('page','policy');
 assert(tab==='filter'&&$('.status').classList.contains('amber'),'Políticas debe abrir en Access Control');
 assert($('#explorer')&&$('[data-op="tab:external"]')&&!$('.external-table'),'Debe conservar el Explorer y abrir Access Control');
 await action('tab','external');
 assert($('#explorer')&&$('.external-rule.origin-external')&&$('.external-rule.origin-template'),'El inventario debe estar disponible en su pestaña');
 assert(getComputedStyle($('.external-chain')).backgroundColor!==getComputedStyle($('.external-rule.origin-external')).backgroundColor,'El naranja debe limitarse a las reglas');
 await action('tab','filter');
 assert($('#explorer')&&$('#rules .origin-external'),'Cambiar de pestaña debe conservar el borrador y el Explorer');
 assert(dirty&&draft.rules.map(rule=>rule.id).join(',')==='import-22,import-80,default-input-drop','La importación debe ser local y conservar el orden');
 assert(document.querySelectorAll('#rules .origin-external').length===3,'Faltan reglas detectadas en naranja');
 assert(document.querySelectorAll('#rules .origin-template').length===1,'La plantilla se duplicó o perdió el color verde');
 assert($('#rules .group td')&&getComputedStyle($('#rules .group td')).backgroundColor!==getComputedStyle($('#rules .origin-external')).backgroundColor,'La cadena no debe estar resaltada');
 await action('nativeRule','3');
 assert(dlg.open&&dlg.textContent.includes('custom'),'Faltan los detalles de la regla nativa');
 dlg.close();
 const savedConfirm=window.confirm;window.confirm=()=>true;
 await action('deleteRule','1');
 window.confirm=savedConfirm;
 editRule(0);form=ruleEditor;
 form.elements.name.value='SSH revisado';
 await form.onsubmit(new Event('submit',{cancelable:true}));
 assert(draft.rules[0].family==='ip','La edición perdió la familia IP');
 await action('update');
 assert(!dirty&&!draft.rules.some(rule=>rule.id===unwanted.id),'La regla descartada reapareció después de guardar');
 assert($('#rules .origin-external')&&$('#rules .origin-template'),'El color debe mantenerse hasta confirmar');
 assert($('#rules [data-op="deleteRule:0"]'),'La regla importada debe mostrar el icono para quitarla');
 saved.active=saved.staged;saved.staged=null;saved.external=null;
 liveInventory.nftables=liveInventory.nftables.filter(row=>row.table?.name==='runfw'||row.chain?.table==='runfw'||row.rule?.table==='runfw');
 await reload();
 assert(!$('#rules .origin-external, #rules .origin-template'),'El color persiste después de confirmar');
 await action('tab','external');
 assert($('.external-table')&&!$('.external-rule.origin-external, .external-rule.origin-template'),'El inventario vuelve al color normal tras confirmar');
 assert($('.external-table').textContent.includes('inet runfw')&&$('.external-rule'),'Faltan las reglas de la tabla gestionada');
 await action('tab','filter');
 liveInventory.nftables.find(row=>row.rule).rule.comment='Regla activa actualizada';
 await action('tab','external');
 assert($('.external-rule').textContent.includes('Regla activa actualizada'),'El inventario conserva reglas antiguas al volver a abrir la pestaña');
 externalFailure=true;
 await reload();
 assert(tab==='external'&&$('#view').textContent.includes('Error de prueba al consultar nftables'),'El fallo de consulta se debe mostrar en el inventario');
 externalFailure=false;
 saved.sync='drift';
 await reload();
 assert($('.status').classList.contains('amber')&&$('.banner.warning'),'La deriva se muestra como fallo');
 // Five filter hooks remain separate from NAT through editing and persistence.
 saved={version:1,sync:'editor',staged:{objects:[],rules:[]}};
 tab='filter';await reload();
 assert([...document.querySelectorAll('#rules .chain-name')].map(el=>el.textContent.split(' · ')[0]).join(',')==='PREROUTING,INPUT,FORWARD,OUTPUT,POSTROUTING','Orden de hooks incorrecto');
 const inputToggle=$('#rules .group[data-chain="input"] .chain-toggle');
 assert(inputToggle?.getAttribute('aria-expanded')==='true','La cadena debe empezar desplegada');
 await action('chain','input');
 assert(inputToggle.getAttribute('aria-expanded')==='false','La cadena no se contrajo');
 await action('chain','input');
 assert(inputToggle.getAttribute('aria-expanded')==='true','La cadena no se desplegó');
 for(const hook of ['prerouting','postrouting']){
  editRule();form=ruleEditor;
  form.elements.name.value=hook+' filtro';
  form.querySelector(`[data-chain="${hook}"]`).click();
  assert(form.elements.action.value==='accept','Filtrado convertido a NAT');
  assert([...form.elements.action.options].map(o=>o.value).join(',')==='accept,drop','Acciones incompatibles con routing en Access Control');
  const unavailable=hook==='prerouting'?'output':'input';
  assert(form.elements[unavailable].readOnly,'Interfaz incompatible editable');
  await form.onsubmit(new Event('submit',{cancelable:true}));
  assert(!ruleEditor&&tab==='filter','La regla de filtrado cambia a NAT');
 }
 await action('tab','nat');
 assert(!document.querySelector('#rules [data-row]'),'El filtrado aparece en NAT');
 editRule();form=ruleEditor;
 form.elements.name.value='Traducción';
 assert(form.elements.action.value==='dnat','NAT no selecciona DNAT');
 assert([...form.querySelectorAll('.chain-option')].map(option=>option.dataset.chain).join(',')==='prerouting,input,output,postrouting','Cadenas incorrectas en NAT');
 for(const [hook,allowed] of [
  ['input','snat'],
  ['output','dnat,redirect'],
  ['postrouting','snat,masquerade'],
  ['prerouting','dnat,redirect']
 ]){
  form.querySelector(`[data-chain="${hook}"]`).click();
  assert([...form.elements.action.options].map(option=>option.value).join(',')===allowed,'Acciones incorrectas en NAT '+hook);
  assert(form.elements.action.value===allowed.split(',')[0],'Acción NAT incompatible al cambiar de cadena');
 }
 form.elements.target.value='192.0.2.10';
 await form.onsubmit(new Event('submit',{cancelable:true}));
 assert(tab==='nat'&&document.querySelectorAll('#rules [data-row]').length===1,'NAT mezcla reglas de filtrado');
 await action('tab','filter');
 editRule();form=ruleEditor;
 form.elements.name.value='Otro filtro';form.querySelector('[data-chain="prerouting"]').click();
 await form.onsubmit(new Event('submit',{cancelable:true}));
 await action('up','3');
 assert(draft.rules[0].name==='Otro filtro'&&draft.rules[2].name==='Traducción','Reordenar mezcla filtrado y NAT');
 await action('defaults');
 const defaults=dlg.querySelector('form');
 assert(defaults.elements.prerouting&&defaults.elements.postrouting,'Faltan políticas por defecto');
 defaults.elements.prerouting.value='drop';defaults.elements.postrouting.value='drop';
 await defaults.onsubmit({preventDefault(){},currentTarget:defaults});
 await action('update');await reload();
 assert(draft.drop_by_default.join(',')==='prerouting,postrouting','Se pierden las políticas por defecto');
 assert(document.querySelectorAll('#rules [data-row]').length===3,'Faltan reglas de filtrado tras recargar');
 editRule(0);form=ruleEditor;
 assert(form.elements.action.value==='accept'&&form.elements.chain.value==='prerouting','La edición cambia la acción');
 assert([...form.elements.action.options].map(option=>option.value).join(',')==='accept,drop','La edición de filtrado ofrece acciones incompatibles');
 await form.onsubmit(new Event('submit',{cancelable:true}));
 assert(tab==='filter','Editar routing abre NAT');
 editRule();form=ruleEditor;
 for(const hook of ['input','forward','output']){
  form.querySelector(`[data-chain="${hook}"]`).click();
  assert([...form.elements.action.options].map(option=>option.value).join(',')==='accept,drop,reject','Acciones incorrectas en Access Control '+hook);
 }
 form.elements.action.value='reject';
 form.querySelector('[data-chain="postrouting"]').click();
 assert(form.elements.action.value==='accept','Reject se conserva en una cadena incompatible');
 await action('tab','nat');
 assert(!form.isConnected,'El editor de Access Control aparece en NAT');
 await action('tab','filter');
 assert(form.isConnected,'El editor de Access Control se pierde al volver');
 closeRule();
 await action('tab','nat');
 editRule();form=ruleEditor;
 form.querySelector('[data-chain="output"]').click();
 form.elements.target.value='192.0.2.10';
 form.elements.action.value='redirect';
 form.elements.action.dispatchEvent(new Event('change'));
 const targetGroup=form.elements.target.closest('[data-nat-target]');
 assert(!targetGroup.hidden&&targetGroup.textContent.includes('Puerto local')&&form.elements.target.value==='','Redirect conserva la dirección de DNAT');
 form.elements.name.value='Servicio local';
 form.elements.service.value='80';
 form.elements.target.value='8080';
 await form.onsubmit(new Event('submit',{cancelable:true}));
 assert(!ruleEditor&&tab==='nat'&&$('#rules [data-row][data-chain="output"]'),'Redirect creado en NAT no aparece en OUTPUT');
 await action('update');await reload();
 const redirectIndex=draft.rules.findIndex(rule=>rule.action==='redirect');
 editRule(redirectIndex);form=ruleEditor;
 assert(form.elements.chain.value==='output'&&form.elements.action.value==='redirect'&&form.elements.target.value==='8080','Redirect se pierde al recargar o editar');
 form.querySelector('[data-chain="prerouting"]').click();
 assert(form.elements.action.value==='redirect'&&form.elements.target.value==='8080','Se pierde Redirect al pasar a otra cadena compatible');
 form.querySelector('[data-chain="postrouting"]').click();
 assert(form.elements.action.value==='snat'&&form.elements.target.value==='','SNAT conserva el puerto local de Redirect');
 form.elements.action.value='masquerade';
 form.elements.action.dispatchEvent(new Event('change'));
 await form.onsubmit(new Event('submit',{cancelable:true}));
 assert(tab==='nat'&&draft.rules[redirectIndex].action==='masquerade'&&draft.rules[redirectIndex].target==='','La edición debe guardar Masquerade en NAT sin destino');
 saved.previous={objects:[],rules:[{...draft.rules[0],name:'Revisión anterior'}]};
 await reload();
 draft.rules[0].name='Cambio local pendiente';
 await action('preview');
 assert(dlg.querySelector('h2').textContent==='JSON Actual'&&previewedPolicy.rules[0].name==='Cambio local pendiente','JSON Actual debe compilar el borrador local');
 dlg.close();
 assert(!$('[data-op=previousPreview]').disabled,'Falta JSON Anterior con una revisión guardada');
 await action('previousPreview');
 assert(dlg.querySelector('h2').textContent==='JSON Anterior'&&previewedPolicy.rules[0].name==='Revisión anterior','JSON Anterior debe compilar la revisión guardada');
 dlg.close();
 assert(!errors.length,errors.join('; '));
 page='objects';render();
 const taggedIndex=draft.objects.findIndex(o=>o.tags?.length);
 assert(taggedIndex>=0,'Falta objeto con Tags para probar su borrado');
 editObject(taggedIndex);objectForm=dlg.querySelector('form');
 objectForm.elements.tags.value='';
 await objectForm.onsubmit({preventDefault(){},currentTarget:objectForm});
 assert(!dlg.open&&!draft.objects[taggedIndex].tags,'No se pueden eliminar todas las Tags');
 // Intercambio de objetos: importar de otro RunFW sin alterar reglas ni referencias existentes.
 page='objects';
 const host={id:'host',name:'Servidor',kind:'address',value:'192.0.2.10',comment:'Equipo',icon:'database',color:'orange',tags:['producción','sede central']};
 const group={id:'group',name:'Servidores',kind:'address-group',value:'',members:['host'],comment:'Grupo'};
 draft={objects:[structuredClone(host)],rules:[{id:'kept-rule',src:'host'}]};render();
 const toolbar=$('[data-filter=objs]').closest('.bar');
 filterTableRows('objs','PRODUCCIÓN');assert(!$('#objs tr').hidden,'La lista de objetos no busca Tags');
 filterTableRows('objs','inexistente');assert($('#objs tr').hidden,'La lista muestra objetos ajenos a la Tag');
 const explorerFixture=document.createElement('div');explorerFixture.innerHTML=explorerPanel();document.body.append(explorerFixture);
 filterTableRows('explorer','SEDE CENTRAL');assert(!$('#explorer button').hidden,'Explorer no busca Tags');
 explorerFixture.remove();
 assert(toolbar.firstElementChild.contains($('[data-filter=objs]')),'El buscador debe estar a la izquierda');
 $('[data-filter=objs]').value='inexistente';
 const exported=objectExport();
 assert(exported.format==='runfw-objects'&&exported.version===1&&exported.objects.length===1,'La exportación depende del filtro');
 assert(exported.objects[0].tags.join('|')==='producción|sede central','La exportación pierde las Tags');
 exported.objects[0].name='Cambiado';
 assert(draft.objects[0].name==='Servidor','La exportación modifica el borrador');
 for(const source of [[group,host],{objects:[group,host],rules:[]},{staged:{objects:[group,host]},active:{objects:[]}},{staged:null,active:{objects:[group,host]}},{format:'runfw-objects',version:1,objects:[group,host]}]){
  const result=prepareObjectImport(source),added=result.policy.objects.slice(1);
  assert(result.count===1&&result.reused===1&&!result.conflicts.length,'Conteo incorrecto de importación');
  assert(added[0].id==='group'&&added[0].members[0]==='host','La importación no conserva las IDs');
  assert(result.policy.objects[0].tags.join('|')===host.tags.join('|'),'La importación pierde las Tags');
  assert(result.policy.objects[0].name==='Servidor'&&result.policy.objects[0].icon==='database'&&result.policy.objects[0].color==='orange','Se pierden nombres o apariencia');
  assert(result.policy.rules[0].src==='host'&&draft.objects.length===1,'La importación altera objetos o reglas existentes');
 }
 // Resolución de conflictos sin mutar el borrador y conservando referencias.
 const missingGroup=prepareObjectImport({objects:[{...group,members:['missing']}]});
 assert(missingGroup.conflicts.length===1,'Un grupo incompleto no permite revisar sus miembros');
 const originalDraft=JSON.stringify(draft);
 const collision={objects:[{...host,value:'192.0.2.99'}]};
 let review=objectImportReview(collision),result=prepareObjectImport(collision,review);
 assert(result.conflicts.length===1&&JSON.stringify(draft)===originalDraft,'El conflicto sobrescribe el objeto existente');
 review.entries[0].decision='replace';result=prepareObjectImport(collision,review);
 assert(!result.conflicts.length&&result.policy.objects[0].id==='host'&&result.policy.objects[0].value==='192.0.2.99'&&result.policy.rules[0].src==='host','Sustituir rompe las referencias');
 review.entries[0].decision='discard';review.existing[0].comment='Edición local';result=prepareObjectImport(collision,review);
 assert(!result.conflicts.length&&result.discarded===1&&result.policy.objects[0].value===host.value&&result.policy.objects[0].comment==='Edición local','Descartar el nuevo pierde la edición del existente');
 const homonym={objects:[{...host,id:'remote'}]};
 review=objectImportReview(homonym);assert(prepareObjectImport(homonym,review).conflicts.length===1,'Un nombre repetido no se revisa');
 review.existing[0].name='Servidor local';result=prepareObjectImport(homonym,review);
 assert(!result.conflicts.length&&result.policy.objects[0].id==='host'&&result.policy.objects[1].id==='remote','Editar el existente no permite conservar ambos');
 review=objectImportReview(homonym);review.entries[0].object.name='Servidor remoto';result=prepareObjectImport(homonym,review);
 assert(!result.conflicts.length&&result.policy.objects[1].name==='Servidor remoto','No se puede editar el importado');
 assert(JSON.stringify(draft)===originalDraft,'La revisión modifica el borrador antes de confirmar');
 for(const source of [{objects:[host,host]},{format:'runfw-objects',version:2,objects:[host]},{objects:[]},{objects:[{...host,members:'host'}]},{objects:[{...host,tags:'oficina'}]},{objects:[{...host,tags:[42]}]}]){
  let failed=false;try{prepareObjectImport(source)}catch{failed=true}
  assert(failed&&draft.objects.length===1,'Debe rechazar archivos incompletos sin cambiar el borrador');
 }
 await action('importObjects');
 let importForm=dlg.querySelector('form');
 const chooseFile=async text=>{
  const transfer=new DataTransfer();transfer.items.add(new File([text],'objetos.json',{type:'application/json'}));
  importForm.elements.file.files=transfer.files;await importForm.elements.file.onchange();
 };
 await chooseFile('{');
 assert(dlg.querySelector('button.primary').disabled&&$('#problem').textContent.includes('JSON'),'JSON inválido habilita importar');
 await chooseFile(JSON.stringify({objects:[group,{...host,value:'192.0.2.20'}]}));
 assert(dlg.querySelector('button.primary').disabled&&$('#objectImportSummary').textContent.includes(t("Conflictos pendientes: {0}",1)),'Un conflicto permite importar sin revisión');
 assert(dlg.querySelectorAll('.import-object').length===2,'El conflicto no muestra ambos objetos');
 const conflictValue=dlg.querySelector('[data-import-side="incoming"] [name=value]');
 conflictValue.value='192.0.2.30';conflictValue.dispatchEvent(new Event('change',{bubbles:true}));
 const decision=dlg.querySelector('[data-import-decision] select');
 decision.value='replace';decision.dispatchEvent(new Event('change',{bubbles:true}));
 assert(!dlg.querySelector('button.primary').disabled&&$('#objectImportSummary').textContent.includes(t("Objetos para importar: {0}",2)),'Falta resumen tras resolver el conflicto');
 rejectPreview=true;
 await importForm.onsubmit(new Event('submit',{cancelable:true}));
 assert(dlg.open&&draft.objects.length===1,'La validación fallida modifica el borrador');
 rejectPreview=false;
 await importForm.onsubmit(new Event('submit',{cancelable:true}));
 assert(!dlg.open&&draft.objects.length===2&&draft.objects[0].value==='192.0.2.30'&&dirty,'La importación no aplica la decisión revisada');
 assert(draft.objects[1].members[0]==='host'&&draft.rules[0].src==='host','Referencias dañadas tras importar');
 await action('update');await reload();
 assert(draft.objects.length===2&&!dirty,'Los objetos importados no se conservan al guardar y recargar');
 const nativeCreate=URL.createObjectURL,nativeClick=HTMLAnchorElement.prototype.click;
 let download,downloadName;
 URL.createObjectURL=blob=>{download=blob;return 'blob:test'};
 HTMLAnchorElement.prototype.click=function(){downloadName=this.download};
 await action('exportObjects');
 URL.createObjectURL=nativeCreate;HTMLAnchorElement.prototype.click=nativeClick;
 assert(JSON.parse(await download.text()).objects.length===2&&downloadName.startsWith('runfw-objetos-'),'El botón no descarga todos los objetos');
 user.role='viewer';render();
 assert($('[data-op=importObjects]').disabled&&!$('[data-op=exportObjects]').disabled,'Permisos incorrectos de importación/exportación');
 await action('importObjects');assert(!dlg.open,'Un lector puede importar objetos');
 user.role='admin';state.pending={};render();
 assert($('[data-op=importObjects]').disabled,'Se puede importar durante una aplicación pendiente');
 state.pending=null;
 // Any se representa con una cadena vacía; no es una referencia de objeto.
 const anyRule={id:'any',name:'Establecidas',chain:'input',action:'accept',src:'',dst:'',service:'',ct:'established,related'};
 const natRule={...anyRule,id:'nat',name:'NAT',chain:'postrouting',action:'masquerade'};
 const referenceRule={...anyRule,id:'reference',src:['host',{kind:'address',value:'192.0.2.11'}]};
 draft={objects:[structuredClone(host)],rules:[anyRule,natRule,referenceRule],drop_by_default:['forward']};
 user.preferences.policyGroups={filter:[{id:'a'.repeat(32),name:'Entrada',hook:'input',ruleIds:['any']},{id:'b'.repeat(32),name:'Vacío',hook:'postrouting',ruleIds:[]}],nat:[{id:'c'.repeat(32),name:'NAT',hook:'postrouting',ruleIds:['nat']}]};
 const beforeTransfer=JSON.stringify(draft);
 const filterExport=policyExport('filter'),natExport=policyExport('nat');
 assert(filterExport.rules.length===2&&natExport.rules.length===1,'La exportación mezcla Access Control y NAT');
 assert(!('objects' in filterExport)&&!('objects' in natExport),'La exportación de políticas incluye objetos');
 assert(filterExport.rules[0].src===''&&filterExport.rules[0].dst===''&&filterExport.rules[0].service==='','Exportar Any cambia sus valores');
 assert(filterExport.version===3&&filterExport.rules[1].src[0]==='host','La política no conserva la ID del objeto referenciado');
 assert(filterExport.groups.length===2&&filterExport.groups[1].ruleIds.length===0&&natExport.groups.length===1,'La exportación pierde grupos de vista vacíos o mezcla pestañas');
 for(const [source,scope,count] of [[filterExport,'filter',2],[natExport,'nat',1],[structuredClone(draft),'filter',2]]){
  const result=preparePolicyImport(source,scope),added=result.policy.rules.slice(draft.rules.length);
  assert(result.count===count&&added[0].src===''&&added[0].service==='','No se puede reimportar Any');
  assert(JSON.stringify(result.policy.objects)===JSON.stringify(draft.objects)&&result.policy.drop_by_default.join(',')==='forward','Importar políticas modifica objetos o cadenas');
  assert(added.every(rule=>isNatRule(rule)===(scope==='nat')),'La importación mezcla pestañas');
  if(source.version===3)assert(result.groups.length===source.groups.length&&result.groups.every(group=>group.ruleIds.every(id=>added.some(rule=>rule.id===id))),'La importación no reasigna los grupos a las nuevas reglas');
 }
 assert(JSON.stringify(draft)===beforeTransfer,'Preparar la transferencia modifica el borrador');
 draft.objects[0].name='Nombre cambiado en destino';
 const renamedImport=preparePolicyImport(filterExport,'filter');
 assert(renamedImport.policy.rules.at(-1).src[0]==='host','Renombrar el objeto rompe la importación por ID');
 const legacy={format:'runfw-policies',version:1,scope:'filter',rules:[{...anyRule,src:{object:'Nombre cambiado en destino'}}]};
 assert(preparePolicyImport(legacy,'filter').policy.rules.at(-1).src==='host','Se pierde la compatibilidad con exportaciones anteriores');
 draft.objects[0].id='other-id';
 let wrongId=false;try{preparePolicyImport(filterExport,'filter')}catch{wrongId=true}
 assert(wrongId,'Una política se enlaza por nombre a una ID diferente');
 draft.objects[0].id='host';

 draft.rules.push({...anyRule,id:'missing',src:'missing-object'});
 let missingFailed=false;try{policyExport('filter')}catch{missingFailed=true}
 assert(missingFailed,'La exportación oculta referencias realmente inexistentes');
 user=null;
 gate(true);
 const setup=$('#auth');
 assert(setup.elements.language.options.length===4,'Faltan idiomas en el asistente');
 setup.elements.name.value='Usuario de prueba';
 setup.elements.language.value='fr';
 setup.elements.language.dispatchEvent(new Event('change'));
 assert(document.documentElement.lang==='fr'&&$('h1').textContent==='Configurez votre console','El asistente no cambia de idioma');
 assert($('#auth').elements.name.value==='Usuario de prueba','Cambiar el idioma borra el formulario');
 user={name:'Lector',role:'viewer',preferences:{},language:'fr'};
 api=async(op,args)=>{
  assert(op==='language'&&args.language==='de','Ajustes personales invoca una operación incorrecta');
 };
 await action('page','settings');
 assert($('h1').textContent==='Paramètres'&&!$('#listenForm'),'Ajustes debe estar disponible para un lector sin acceso de administración');
 const preferences=$('#languageForm');
 preferences.elements.language.value='de';
 await preferences.onsubmit(new Event('submit'));
 assert(document.documentElement.lang==='de'&&$('h1').textContent==='Einstellungen','Ajustes no aplica el idioma guardado');
 assert($('#languageForm').elements.language.value==='de','Ajustes no refleja el idioma guardado');
 document.getElementById('result').textContent='PASS: editor, grupos, revisión inicial e importación/exportación de objetos';
})().catch(error=>document.getElementById('result').textContent='FAIL: '+error.message+' '+error.stack);
"""
with tempfile.TemporaryDirectory(prefix="runfw-rule-editor-") as tmp:
    base = Path(tmp)
    (base / "app.js").write_text(app)
    (base / "i18n.js").write_text((Path(__file__).resolve().parents[1] / "web/i18n.js").read_text())
    (base / "checks.js").write_text(checks)
    (base / "app.css").write_text((Path(__file__).resolve().parents[1] / "web/app.css").read_text())
    html = base / "index.html"
    html.write_text('<!doctype html><link rel="stylesheet" href="app.css"><main id="root"></main><dialog id="dialog"></dialog>'
                    '<div id="toast" hidden></div><pre id="result">PENDING</pre>'
                    '<script src="i18n.js"></script><script src="app.js"></script><script src="checks.js"></script>')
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
        print("PASS: crear, selectores, guardar, recargar, validar, editar, grupos y revisión inicial")
