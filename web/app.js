
'use strict';
const $=s=>document.querySelector(s), root=$('#root'), dlg=$('#dialog');
const paths={monitor:'M3 4h18v13H3zM12 17v4M8 21h8M6 11h3l2-4 3 6 2-2h2',
 shield:'M12 2 3 6v6q0 6 9 10 9-4 9-10V6L12 2ZM7 12h3l2-4 2 8 2-4h2',
 policy:'M4 3h16v18H4zM8 8h8M8 12h8M8 16h4',objects:'m12 2 9 5-9 5-9-5 9-5ZM3 7v10l9 5 9-5V7M12 12v10',
 logs:'M3 19V5m0 14h18M6 13l4-4 4 5 7-8',history:'M3 11a9 9 0 1 1 2 7M3 4v7h6m3-4v5l3 2',
 settings:'M3 6h5m4 0h9M3 18h9m4 0h5M8 4h4v4H8zM12 16h4v4h-4zM3 12h18',
 plus:'M12 5v14M5 12h14',edit:'M15 5l4 4M4 20l5-1L21 7l-4-4L5 15z',close:'M6 6l12 12M6 18 18 6',
 back:'M4 10h10a6 6 0 0 1 0 12h-2M4 10l6-6m-6 6 6 6',apply:'m4 12 5 5L20 6',
 moon:'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z',sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
 exit:'M10 4H4v16h6M9 12h12m-5-5 5 5-5 5',network:'M8 3h8v6H8zM3 16h7v5H3zM14 16h7v5h-7zM12 9v4H6v3m6-3h6v3',
 service:'M3 4h18v6H3zM3 14h18v6H3zM7 7h1m-1 10h1',panel:'M3 4h18v16H3zM14 4v16',
 up:'m5 15 7-7 7 7',down:'m5 9 7 7 7-7',trash:'M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15M10 10v7m4-7v7',
 save:'M4 3h13l4 4v14H4zM8 3v6h8V3M8 21v-8h8v8',refresh:'M20 10a8 8 0 1 0-1 7m1-14v7h-7'
};
const icon=k=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
const objectIcons=[['','Automático'],['monitor','Equipo'],['network','Red'],['service','Servidor'],['objects','Grupo'],['shield','Escudo']];
const objectColors=[['','Predeterminado'],['blue','Azul'],['green','Verde'],['amber','Naranja'],['red','Rojo'],['purple','Morado']];
function objectIcon(o){
 const shape=objectIcons.some(([key])=>key&&key===o.icon)?o.icon:o.kind==='address'?'network':'service';
 const color=objectColors.some(([key])=>key&&key===o.color)?' object-color-'+o.color:'';
 return `<span class="object-icon${color}">${icon(shape)}</span>`;
}
const esc=v=>String(v??'').replace(/[<>"'&]/g,c=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[c]));
const button=(id,label,k='',cls='',disabled=false,title=label)=>`<button type="button" class="${cls}" data-op="${id}" title="${esc(title)}" aria-label="${esc(title)}" ${disabled?'disabled':''}>${k?icon(k):''}${label?`<span>${esc(label)}</span>`:''}</button>`;
const mini=(id,k,title,off=false)=>button(id,'',k,'bare',off,title);
const input=(name,label,value='',type='text',attrs='required')=>`<label>${label}<input type="${type}" name="${name}" value="${esc(value)}" ${attrs}></label>`;
const select=(key,label,values,current)=>`<label>${label}<select name="${key}">${values.map(v=>{const [key,label]=Array.isArray(v)?v:[v,v];return `<option value="${esc(key)}" ${current===key?'selected':''}>${esc(label)}</option>`}).join('')}</select></label>`;
const empty=(title,text,k='policy')=>`<div class="empty">${icon(k)}<h3>${esc(title)}</h3><p class="muted">${esc(text)}</p></div>`;
const brand=`<div class="brand">${icon('shield')}<span>RunFW</span></div>`;
const theme=()=>mini('theme',document.documentElement.classList.contains('dark')?'sun':'moon','Cambiar tema');
const pages={monitor:'Monitor',policy:'Políticas',objects:'Objetos',logs:'Logs',history:'Historial',settings:'Ajustes'};
const search=(id,ph)=>`<input type="search" data-filter="${id}" placeholder="${ph}" aria-label="${ph}">`;
const date=t=>new Date(t*1000).toLocaleString('es-ES');
const table=(fields,rows,id='')=>`<div class="scroll"><table><thead><tr>${fields.map(f=>`<th>${f}</th>`).join('')}</tr></thead><tbody id="${id}">${rows}</tbody></table></div>`;
const blank=()=>({objects:[],rules:[]});
let user,state,draft,page='policy',tab='filter',explorer=true,timer,selected='',logRule='',dirty=false;
document.documentElement.classList.toggle('dark',localStorage.runfwTheme==='dark'||(!localStorage.runfwTheme&&matchMedia('(prefers-color-scheme: dark)').matches));
function notice(message){
 const box=$('#toast');
 if(dlg.open){$('#problem').textContent=message;return}
 box.textContent=message;box.hidden=false;clearTimeout(timer);timer=setTimeout(()=>box.hidden=true,5500);
}
async function api(op,args={}){
 const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json','X-RunFW':'1','X-CSRF-Token':user?.csrf||''},body:JSON.stringify({op,...args})});
 const data=await r.json().catch(()=>({error:`Error HTTP ${r.status}`}));
 if(r.status===401){user=null;dlg.close();gate(false)}
 if(!r.ok)throw Error(data.error||'No se pudo completar la operación');
 return data;
}
function gate(setup){
 root.innerHTML=`<div class="gate"><section class="intro">${brand}<div><h1>Tu firewall,<br>regla a regla.</h1><p>Administra las políticas de nftables y revisa el tráfico desde una única consola.</p></div>
 <svg class="art" viewBox="0 0 400 150"><path d="M10 30h80l50 45h120l50-45h80M10 120h80l50-45m120 0 50 45h80M10 75h380" opacity=".55"/>
 ${[10,390].map(x=>[30,75,120].map(y=>`<circle cx="${x}" cy="${y}" r="5"/>`).join('')).join('')}
 <circle cx="200" cy="75" r="65" fill="#16395f" stroke-opacity=".35"/><circle cx="200" cy="75" r="51" stroke-opacity=".5"/><path transform="translate(164 39) scale(3)" d="${paths.shield}"/></svg>
 <small>LINUX &nbsp; / &nbsp; NFTABLES</small></section>
 <section class="gateform"><div class="theme">${theme()}</div><form id="auth" class="stack"><div class="eyebrow">RunFW · HTTPS</div><h1>${setup?'Configura tu consola':'Iniciar sesión'}</h1>
 ${setup?`<p class="muted">Comprueba la huella SHA-256 en la consola local antes de introducir el código de activación.</p>${input('code','Código de activación','','password','required autocomplete="off"')}`:''}
 ${input('name','Usuario','','text','required maxlength="40" autocomplete="username"')}${input('password','Contraseña','','password',`required autocomplete="${setup?'new':'current'}-password"`)}
 ${setup?input('repeat','Repetir contraseña','','password','required autocomplete="new-password"')+'<small>Al menos 12 caracteres, una mayúscula, una minúscula y un símbolo.</small>':''}
 <button class="primary">${setup?'Crear administrador':'Entrar'}</button></form></section></div>`;
 $('#auth').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget;const b=f.querySelector('button');b.disabled=true;try{await api(setup?'setup':'login',Object.fromEntries(new FormData(f)));await start()}catch(e){notice(e.message)}finally{b.disabled=false}};
}
async function start(){
 const me=await api('me');user=me.user;
 if(!user)return gate(me.setup);
 page='policy';selected='';logRule='';dirty=false;state=null;draft=blank();
 try{await reload()}catch(e){render();notice(e.message)}
}
async function reload(){
 state=await api('state');draft=structuredClone((state.pending?state.pending.next:(state.staged||state.active))||blank());dirty=false;render();
}
function edit(){return state&&!state.pending&&['admin','operator','editor'].includes(user.role)}
function canApply(){return ['admin','operator'].includes(user.role)}
function changed(){dirty=JSON.stringify(draft)!==JSON.stringify(state.staged||state.active||blank());render()}
const objectName=id=>draft.objects.find(o=>o.id===id)?.name||'Any';
const uses=o=>draft.rules.filter(r=>[r.src,r.dst,r.service].includes(o.id));
function render(){
 const sync=state?.sync||'error';
 const status={editor:'Editor local · sin aplicar',ok:'Sincronizado',drift:'Cambios externos',error:'Motor no disponible'}[sync];
 const waiting=state?.pending;
 root.innerHTML=`<div class="shell"><aside>${brand}<small>ADMINISTRACIÓN</small>${Object.entries(pages).filter(([id])=>id==='monitor'?user.role==='admin'&&state?.sync!=='editor':id==='settings'?user.role==='admin':!['logs','history'].includes(id)||user.role!=='viewer').map(([id,label])=>button('page:'+id,label,id,page===id?'active':'')).join('')}
 <div class="profile flex"><div class="avatar">${esc(user.name[0].toUpperCase())}</div><div><strong>${esc(user.name)}</strong>${esc(user.role)}</div>${mini('logout','exit','Cerrar sesión')}</div></aside>
 <section><header class="row"><div class="flex">${icon('service')}<strong>${esc(location.hostname)}</strong></div><div class="flex"><span class="status ${sync==='ok'?'green':sync==='editor'?'amber':'red'}">${status}</span>${mini('refresh','refresh','Recargar')}${theme()}</div></header>
 <div class="content">
 ${waiting?`<div class="banner row"><strong>Política temporal hasta ${date(waiting.until)}. Confirma desde una conexión HTTPS nueva.</strong><div>${button('cancel','Revertir ahora','','',!canApply())}${button('confirm','Confirmar','','primary',!canApply())}</div></div>`:''}
 ${!state?'<div class="banner">No se pudo consultar el motor. Comprueba el servicio y el socket de RunFW.</div>':''}
 <div class="row"><div><h1>${pages[page]}</h1><small>${dirty?'Borrador sin guardar':state?.staged?'Actualización pendiente':waiting?'Esperando confirmación':'Sin cambios pendientes'}</small></div>
 ${['policy','objects'].includes(page)?`<div class="actions">${button('discard','Discard','trash','',!edit()||(!dirty&&!state.staged))}${button('revert','Revert','back','',!canApply()||!state?.can_revert||!!state?.staged||dirty||!!waiting||sync!=='ok')}${button('update','Update','save','',!edit()||!dirty)}${button('apply','Apply','apply','primary',!canApply()||!state?.staged||dirty||!!waiting||sync!=='ok')}</div>`:''}</div>
 <div id="view" class="stack"></div></div></section></div>`;
 if(page==='policy')policy();
 else if(page==='objects')objects();
 else loadPage(page).catch(e=>notice(e.message));
}
function explorerPanel(){
 return `<section class="panel"><div class="row bar"><h3>Object Explorer</h3>${mini('object','plus','Crear objeto',!edit())}</div><div class="bar">${search('explorer','Buscar objetos…')}</div><div id="explorer" class="scroll">${draft.objects.map((o,i)=>`<button class="object" data-op="object:${i}">${objectIcon(o)}<span>${esc(o.name)}<small>${esc(o.kind==='address'?'':o.kind.toUpperCase()+' ')}${esc(o.value)}</small></span></button>`).join('')||empty('Sin objetos','Crea una red o un servicio con +','objects')}</div></section>`;
}
function policy(){
 const hooks=tab==='filter'?['input','forward','output']:['prerouting','postrouting'];
 const list=draft.rules.map((r,i)=>({...r,i}));
 const rows=hooks.map(h=>{
  const rules=list.filter(r=>r.chain===h);
  return rules.length?`<tr class="group"><td colspan="9">${h.toUpperCase()} · ${rules.length}</td></tr>`+rules.map((r,n)=>`<tr class="${r.enabled?'':'off'} ${selected===r.id?'selected':''}" data-row="${r.i}"><td>${n+1}</td><td><strong>${esc(r.name)}</strong>${!r.enabled?' · Off':''}</td><td>${r.negate?.includes('saddr')?'≠ ':''}${esc(objectName(r.src))}</td><td>${r.negate?.includes('daddr')?'≠ ':''}${esc(objectName(r.dst))}</td><td>${r.negate?.includes('dport')?'≠ ':''}${esc(objectName(r.service))}</td><td>${esc(r.ct||'Any')}</td><td><span class="pill ${r.action==='accept'?'green':r.action==='drop'||r.action==='reject'?'red':''}">${esc(r.action)}</span></td><td>${r.log?'✓':'—'}</td><td>${mini('up:'+r.i,'up','Subir',!edit()||n===0)}${mini('down:'+r.i,'down','Bajar',!edit()||n===rules.length-1)}${mini('rule:'+r.i,'edit','Editar regla')}${mini('deleteRule:'+r.i,'trash','Eliminar',!edit())}</td></tr>`).join(''):'';
 }).join('');
 const r=list.find(r=>r.id===selected&&hooks.includes(r.chain));
 $('#view').innerHTML=`<div class="work ${explorer?'':'closed'}"><div class="stack"><section class="panel">
 <div class="tabs">${button('tab:filter','Access Control','',tab==='filter'?'active':'')}${button('tab:nat','NAT','',tab==='nat'?'active':'')}${button('preview','JSON')}${button('compare','Comparar')}${button('defaults','Cadenas')}</div>
 <div class="row bar">${button('rule','Nueva regla','plus','primary',!edit())}<div class="flex">${search('rules','Buscar reglas…')}${mini('explorer','panel','Object Explorer')}</div></div>
 ${table(['Nº','Nombre','Origen','Destino','Servicio','Estado','Acción','Log',''],rows,'rules')}
 ${rows?'':empty('Sin reglas en esta vista','Crea objetos y añade la primera regla de la política.')}
 <div class="bar muted">inet runfw · Base · ${['input','forward','output'].map(c=>c+' '+(draft.drop_by_default?.includes(c)?'drop':'accept')).join(' / ')} · Las demás tablas siguen activas</div></section>
 <section class="panel"><div class="bar"><h3>Detalles de la regla</h3></div><div class="pad info">${r?`<strong>${esc(r.name)}</strong><p>${esc(r.comment)}</p><p class="muted">Entrada: ${esc(r.input||'Any')} · Salida: ${esc(r.output||'Any')} · Traducción: ${esc(r.target||'—')}</p><div class="row"><code>${esc(r.id)}</code>${user.role!=='viewer'?button('ruleLogs','Consultar logs','logs'):''}</div>`:'Selecciona una regla para consultar sus interfaces, comentario e identificador.'}</div></section></div>${explorer?explorerPanel():''}</div>`;
}
function objects(){
 const rows=draft.objects.map((o,i)=>`<tr><td><span class="flex">${objectIcon(o)}<strong>${esc(o.name)}</strong></span></td><td>${esc(o.kind)}</td><td>${esc(o.value)}</td><td>${button('uses:'+i,String(uses(o).length),'','bare')}</td><td>${esc(o.comment)}</td><td>${mini('object:'+i,'edit','Editar')}${mini('deleteObject:'+i,'trash','Eliminar',!edit())}</td></tr>`).join('');
 $('#view').innerHTML=`<div class="panel"><div class="bar row"><h2>Object Explorer</h2><div class="actions">${search('objs','Buscar objetos…')}${button('object','Nuevo objeto','plus','primary',!edit())}</div></div>${table(['Objeto','Tipo','Valor','Referencias','Comentario',''],rows,'objs')}${rows?'':empty('Sin objetos','Define una red, un equipo o un servicio para reutilizarlo en la política.','objects')}</div>`;
}

function modal(title,body,save,submit,extraAction=''){
 dlg.innerHTML=`<form class="stack"><div class="row"><h2>${esc(title)}</h2>${mini('close','close','Cerrar')}</div>${body}<p id="problem" role="alert" class="red"></p><div class="actions">${extraAction}${button('close',save?'Cancelar':'Cerrar')}${save?`<button class="primary">${esc(save)}</button>`:''}</div></form>`;
 dlg.showModal();
 dlg.querySelector('form').onsubmit=async e=>{
  e.preventDefault();if(!submit)return;
  const f=e.currentTarget,buttons=f.querySelectorAll('.actions button:not(:disabled)');
  for(const b of buttons)b.disabled=true;
  try{await submit(Object.fromEntries(new FormData(f)));dlg.close()}catch(e){notice(e.message)}finally{for(const b of buttons)b.disabled=false}
 };
}
function editItem(kind,i){
 const rule=kind==='rule',key=rule?'rules':'objects',item=draft[key][i]||{id:Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''),enabled:true,chain:tab==='nat'?'prerouting':'input'};
 const options=service=>[['','Any'],...draft.objects.filter(o=>(o.kind!=='address')===service).map(o=>[o.id,o.name])];
 const fields=rule?
 select('chain','Cadena',['input','forward','output','prerouting','postrouting'],item.chain)+
 select('src','Origen',options(false),item.src)+select('dst','Destino',options(false),item.dst)+
 select('service','Servicio',options(true),item.service)+
 select('ct','Estado de conexión',[['','Any'],'new','established,related','established','related','invalid','untracked'],item.ct)+
 '<div class="flex wide">'+['saddr','daddr','dport'].map((f,j)=>`<label class="flex"><input type="checkbox" name="${f}" ${item.negate?.includes(f)?'checked':''}>Negar ${['origen','destino','servicio'][j]}</label>`).join('')+'</div>'+select('action','Acción',['accept','drop','reject','dnat','snat','masquerade'],item.action)+
 input('input','Interfaz de entrada',item.input,'text','placeholder="Any"')+input('output','Interfaz de salida',item.output,'text','placeholder="Any"')+
 `<div id="natTarget" class="wide">${input('target','Dirección de traducción',item.target,'text','')}</div>`+
 ['enabled','log'].map((key,j)=>`<label class="flex"><input type="checkbox" name="${key}" ${item[key]?'checked':''}>${j?'Registrar en el journal':'Habilitada'}</label>`).join(''):
 select('objectType','Tipo de objeto',[['address','Equipo, red o grupo IP'],['service','Servicio (puerto)']],item.kind==='tcp'||item.kind==='udp'?'service':'address')+
 `<div id="objectProtocol">${select('protocol','Protocolo',['tcp','udp'],item.kind==='udp'?'udp':'tcp')}</div>`+
 `<div class="wide"><label id="objectValueLabel">Dirección IP o red<input name="value" value="${esc(item.value)}" required aria-describedby="objectHelp"></label><small id="objectHelp" class="field-help"></small></div>`+
 `<div class="flex"><span id="objectIconPreview" class="object-icon-preview"></span>${select('icon','Icono',objectIcons,item.icon||'')}</div>`+
 select('color','Color del icono',objectColors,item.color||'');
 const deleteAction=!rule&&i!==undefined&&edit()?button('deleteObject:'+i,'Eliminar objeto','trash','danger'):'';
 modal((i===undefined?'Crear ':'Editar ')+(rule?'regla':'objeto'),`<div class="formgrid">${input('name','Nombre',item.name)}${fields}<label class="wide">Comentario<textarea name="comment" maxlength="256">${esc(item.comment)}</textarea></label></div>`,edit()?'Guardar':null,async data=>{
  const copy=structuredClone(draft);
  if(rule){
   data.enabled=!!data.enabled;data.log=!!data.log;
   data.negate=['saddr','daddr','dport'].filter(f=>data[f]);
   for(const f of data.negate)delete data[f];
  }else{
   data.kind=data.objectType==='service'?data.protocol:'address';
   delete data.objectType;delete data.protocol;
   if(!data.icon)delete data.icon;
   if(!data.color)delete data.color;
   if(copy.objects.some(o=>o.id!==item.id&&o.name.toLocaleLowerCase()===data.name.toLocaleLowerCase()))throw Error('Ya existe un objeto con ese nombre. Escribe otro nombre.');
  }
  const record={...data,id:item.id};
  if(i===undefined)copy[key].push(record);else copy[key][i]=record;
  await api('preview',{policy:copy});draft=copy;
  if(rule){selected=item.id;tab=['prerouting','postrouting'].includes(record.chain)?'nat':'filter'}
  changed()
 },deleteAction);
 if(rule){
  const chain=$('[name=chain]'),act=$('[name=action]');
  function updateAction(){
   const allowed=chain.value==='prerouting'?['dnat']:chain.value==='postrouting'?['snat','masquerade']:['accept','drop','reject'];
   for(const opt of act.options)opt.disabled=!allowed.includes(opt.value);
   if(!allowed.includes(act.value))act.value=allowed[0];
   $('#natTarget').hidden=!['snat','dnat'].includes(act.value);
   if($('#natTarget').hidden)$('[name=target]').value='';
  }
  chain.onchange=act.onchange=updateAction;updateAction()
 }else{
  const type=$('[name=objectType]'),protocol=$('#objectProtocol'),value=$('[name=value]');
  const shape=$('[name=icon]'),color=$('[name=color]');
  function updateIcon(){
   $('#objectIconPreview').innerHTML=objectIcon({kind:type.value,icon:shape.value,color:color.value});
  }
  function updateObjectType(){
   const service=type.value==='service';protocol.hidden=!service;
   $('#objectValueLabel').firstChild.textContent=service?'Puerto o rango de puertos':'Dirección IP o red';
   $('#objectHelp').textContent=service?'Escribe un puerto (80) o un rango (8000-8080). Elige TCP o UDP arriba.':'Para un equipo, escribe una IP como 192.168.100.20. Para una red, usa 192.168.100.0/24. Para varias IP, sepáralas con comas. No escribas http:// ni el puerto aquí.';
   value.placeholder=service?'Ejemplo: 80 o 8000-8080':'Ejemplo: 192.168.100.20';
   updateIcon();
  }
  shape.onchange=color.onchange=updateIcon;
  type.onchange=updateObjectType;updateObjectType()
 }
}
async function loadPage(id){
 const data=await api(id);if(page!==id)return;
 if(id==='monitor'){
  const tables=data.tables.filter(v=>v.table).map(v=>`<tr><td>${esc(v.table.family)}</td><td>${esc(v.table.name)}</td><td>${v.table.family==='inet'&&v.table.name==='runfw'?'RunFW':'Externa'}</td></tr>`).join('');
  const counts=(data.table||[]).filter(v=>v.rule).map(v=>{
   const counter=v.rule.expr.find(e=>e.counter)?.counter;
   if(!counter)return '';
   const name=(state.pending?state.pending.next:state.active)?.rules.find(r=>'runfw-'+r.id===v.rule.comment)?.name;
   return `<tr><td>${esc(v.rule.chain)}</td><td>${esc(name||v.rule.comment)}</td><td>${esc(counter.packets)}</td><td>${esc(counter.bytes)}</td></tr>`
  }).join('');
  $('#view').innerHTML=`<section class="panel"><div class="bar"><h2>Contadores de la tabla gestionada</h2></div>${table(['Cadena','Regla','Paquetes','Bytes'],counts)}${counts?'':empty('Sin contadores','Se muestran al aplicar reglas.')}</section>
  <section class="panel"><div class="bar"><h2>Tablas del kernel</h2></div>${table(['Familia','Tabla','Gestión'],tables)}</section>
  <details class="panel pad"><summary>JSON activo de inet runfw</summary><pre>${esc(JSON.stringify(data.table,null,2))}</pre></details>`;return
 }
 if(id==='logs'){
  const rules=[...(state?.previous?.rules||[]),...(state?.active?.rules||[]),...(state?.pending?.next?.rules||[])];
  const names=new Map(rules.map(r=>[r.id,r.name]));
  const rows=data.map(([ts,msg])=>{
   const [prefix,...parts]=msg.split(/\s+/);
   const [,rule,action]=prefix.split(':');
   if(logRule&&rule!==logRule)return '';
   const fields=Object.fromEntries(parts.filter(part=>part.includes('=')).map(part=>part.split('=')));
   const service=[fields.PROTO,fields.DPT].filter(Boolean).join(' / ');
   const cells=[date(ts/1e6),fields.IN||'—',fields.OUT||'—',fields.SRC,fields.DST,service,action,names.get(rule)||rule];
   return `<tr>${cells.map(value=>`<td>${esc(value)}</td>`).join('')}<td><details><summary>Evento</summary><code>${esc(msg)}</code></details></td></tr>`
  }).join('');
  $('#view').innerHTML=`<section class="panel"><div class="bar row"><h3>Journal · 24 horas · últimos 200 eventos</h3>
   <div class="actions">${logRule?button('page:logs','Todas las reglas','close'):''}${search('events','IP, puerto, regla…')}</div></div>
   ${table(['Hora','Entrada','Salida','Origen','Destino','Servicio','Acción','Regla','Detalles'],rows,'events')}
   ${rows?'':empty('Sin eventos','Comprueba el permiso de lectura y el registro en las reglas.','logs')}</section>`;return
 }
 if(id==='history'){
  const rows=data.map(([ts,actor,event])=>`<tr><td>${date(ts)}</td><td>${esc(actor)}</td><td>${esc(event)}</td></tr>`).join('');
  $('#view').innerHTML=`<section class="panel"><div class="bar row"><h3>Últimos cambios de política</h3>${search('events','Filtrar eventos…')}</div>
  ${table(['Hora','Usuario','Operación'],rows,'events')}${rows?'':empty('Sin eventos','Aquí se muestran los cambios de las políticas.','history')}</section>`;return
 }
 const l=data.listen;
 $('#view').innerHTML=`<div class="split">
 <section class="panel pad stack"><h2>Acceso HTTPS</h2>${data.trial?`<div class="banner">Confirma antes de ${date(data.trial)} ${button('confirm_listen','Confirmar','','primary')}</div>`:''}
 <form id="listenForm" class="stack">${input('ip','Dirección IPv4 o IPv6 (* para todas las interfaces)',l.ip)}${input('port','Puerto',l.port,'number','min="1024" max="65535" required')}
 <small>Se restaurará la dirección anterior si no confirmas en Ajustes desde la nueva URL antes de 120 segundos.</small><button>Cambiar escucha</button></form></section>
 <section class="panel pad stack"><h2>Certificado TLS</h2><p class="muted">Huella SHA-256</p><code>${esc(data.fingerprint)}</code>
 <p>Selecciona la cadena PEM, empezando por el certificado de servidor, y su clave privada sin cifrar.</p>
 <form id="certForm" class="stack">${input('cert','Certificado PEM','','file')}${input('key','Clave privada PEM','','file')}<button>Importar y recargar</button></form></section></div>
 <section class="panel"><div class="row bar"><h2>Usuarios y roles</h2>${button('newUser','Nuevo usuario','plus')}</div>${table(['Usuario','Rol',''],data.users.map(([name,role])=>`<tr><td>${esc(name)}</td><td>${esc(role)}</td><td>${mini('remove:'+esc(name),'trash','Eliminar',name.toLowerCase()===user.name.toLowerCase())}</td></tr>`).join(''))}</section>`;
 $('#listenForm').onsubmit=e=>{
  e.preventDefault();const o=Object.fromEntries(new FormData(e.target));o.port=Number(o.port);
  modal('Cambiar acceso HTTPS',`<p>Abre la nueva dirección y confirma el cambio en Ajustes. Si la dirección está ocupada se conservará la anterior. Al elegir * se escuchará en todas las redes.</p>`,'Cambiar',async()=>{
   await api('listen',{listen:o});
   const host=['*','0.0.0.0','::'].includes(o.ip)?location.hostname:o.ip.includes(':')?`[${o.ip}]`:o.ip;
   $('#view').innerHTML=`<div class="banner">Abre <strong>https://${esc(host)}:${o.port}</strong> y confirma en Ajustes antes de 120 segundos.</div>`
  })
 };
 $('#certForm').onsubmit=async e=>{
  e.preventDefault();const f=new FormData(e.target);
  try{
   if(f.get('cert').size+f.get('key').size>65534)throw Error('Archivos demasiado grandes');
   await api('certificate',{cert:await f.get('cert').text(),key:await f.get('key').text()});render();notice('Certificado actualizado para conexiones nuevas')
  }catch(e){notice(e.message)}
 };
}
async function action(op,arg){
 const i=arg===undefined?undefined:Number(arg);
 if(op==='theme'){
  localStorage.runfwTheme=document.documentElement.classList.toggle('dark')?'dark':'light';
  $('[data-op=theme]').outerHTML=theme();return
 }
 if(op==='close'){dlg.close();return}
 if(op==='logout'){if(dirty&&!confirm('Se perderá el borrador local. ¿Cerrar sesión?'))return;await api(op);dirty=false;location.reload();return}
 if(op==='refresh'){if(['logs','history','monitor','settings'].includes(page)){await loadPage(page);return}if(!dirty||confirm('¿Descartar el borrador local y recargar?'))await reload();return}
 if(op==='page'){logRule='';page=arg;render();return}
 if(op==='ruleLogs'){logRule=selected;page='logs';render();return}
 if(op==='tab'){tab=arg;policy();return}
 if(op==='defaults'){
  modal('Políticas de cadena','<p>Decisión para los paquetes que no coinciden con ninguna regla. Un drop en input puede bloquear la consola. Asegura antes el tráfico de gestión, retorno y loopback.</p>'+['input','forward','output'].map(c=>select(c,c,['accept','drop'],draft.drop_by_default?.includes(c)?'drop':'accept')).join(''),edit()?'Guardar':null,async o=>{
   draft.drop_by_default=Object.keys(o).filter(k=>o[k]==='drop');changed()
  });return
 }
 if(op==='explorer'){explorer=!explorer;policy();return}
 if(op==='object'||op==='rule'){editItem(op,i);return}
 if(op==='uses'){
  const o=draft.objects[i];modal('Referencias de '+o.name,`<p>${uses(o).map(r=>esc(r.name)).join(', ')||'Sin referencias'}</p>`);return
 }
 if(op==='deleteObject'||op==='deleteRule'){
  if(!edit())return;
  const list=op==='deleteObject'?draft.objects:draft.rules;
  if(list===draft.objects&&uses(list[i]).length)throw Error('Quita el objeto de las reglas que lo usan antes de eliminarlo.');
  if(confirm('¿Eliminar «'+list[i].name+'» del borrador?')){
   list.splice(i,1);
   if(dlg.open)dlg.close();
   changed();
  }
  return;
 }
 if(op==='up'||op==='down'){
  const list=draft.rules,dir=op==='up'?-1:1;let j=i+dir;
  while(list[j]&&list[j].chain!==list[i].chain)j+=dir;
  if(list[j]){[list[i],list[j]]=[list[j],list[i]];changed()}return
 }
 if(op==='preview'){modal('Lote JSON previsto',`<pre>${esc(JSON.stringify(await api('preview',{policy:draft}),null,2))}</pre>`);return}
 if(op==='compare'){
  modal('Comparar configuración',`<div class="split">${[state.active||blank(),draft].map((p,i)=>`<div><h3>${i?'Borrador':'Activa'}</h3><pre>${esc(JSON.stringify(p,null,2))}</pre></div>`).join('')}</div>`);return
 }
 if(op==='newUser'){
  modal('Crear usuario',input('name','Usuario')+select('role','Rol',['viewer','auditor','editor','operator','admin'])+input('password','Contraseña','','password')+input('repeat','Repetir contraseña','','password'),'Crear',async o=>{await api('add_user',o);render()});return
 }
 if(op==='remove'){if(confirm('¿Eliminar el usuario '+arg+'?')){await api('remove_user',{name:arg});render()}return}
 if(op==='confirm_listen'){await api(op);render();return}
 if(op==='discard'&&!confirm('¿Descartar el borrador local y la actualización pendiente de todos los usuarios?'))return;
 if(op==='apply'||op==='revert'){
  const p=op==='apply'?state.staged:state.previous;
  modal(op==='apply'?'Aplicar política':'Restaurar política anterior',`<p>${p?`Se instalarán ${p.rules.filter(r=>r.enabled).length} reglas activas en inet runfw.`:'Se retirará la tabla inet runfw.'} Podrías perder acceso a la consola. Abre otra conexión HTTPS y confirma en menos de 120 segundos o se restaurará la política anterior.</p><pre>${esc(JSON.stringify(p,null,2))}</pre>`,'Continuar',async()=>{await api(op,{version:state.version});await reload()});return
 }
 if(op==='cancel'&&!confirm('¿Cancelar esta instalación y restaurar la política confirmada?'))return;
 if(op!=='discard'||state.staged)await api(op,{version:state.version,policy:op==='update'?draft:undefined});
 await reload()
}
document.addEventListener('click',e=>{
 const btn=e.target.closest('button[data-op]');
 if(btn){action(...btn.dataset.op.split(':')).catch(e=>notice(e.message));return}
 const row=e.target.closest('[data-row]');
 if(row){
  selected=draft.rules[row.dataset.row].id;
  const filter=$('[data-filter=rules]').value;
  const scroll=$('#rules').closest('.scroll');
  const top=scroll.scrollTop,left=scroll.scrollLeft;
  policy();
  const search=$('[data-filter=rules]');search.value=filter;search.dispatchEvent(new Event('input',{bubbles:true}));
  $('#rules').closest('.scroll').scrollTo(left,top)
 }
});
document.addEventListener('input',e=>{
 const id=e.target.dataset.filter;if(!id)return;
 const list=document.getElementById(id);if(!list)return;
 for(const el of list.children)el.hidden=!el.classList.contains('group')&&!el.textContent.toLowerCase().includes(e.target.value.toLowerCase())
});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=true}});
start().catch(e=>notice(e.message));

