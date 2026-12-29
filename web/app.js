
'use strict';
const $=s=>document.querySelector(s), root=$('#root'), dlg=$('#dialog');
const paths={dashboard:'M3 3h7v8H3zM14 3h7v5h-7zM3 15h7v6H3zM14 12h7v9h-7z',monitor:'M3 4h18v13H3zM12 17v4M8 21h8M6 11h3l2-4 3 6 2-2h2',
 shield:'M12 2 3 6v6q0 6 9 10 9-4 9-10V6L12 2ZM7 12h3l2-4 2 8 2-4h2',
 policy:'M4 3h16v18H4zM8 8h8M8 12h8M8 16h4',objects:'m12 2 9 5-9 5-9-5 9-5ZM3 7v10l9 5 9-5V7M12 12v10',
 logs:'M3 19V5m0 14h18M6 13l4-4 4 5 7-8',history:'M3 11a9 9 0 1 1 2 7M3 4v7h6m3-4v5l3 2',
 settings:'M3 6h5m4 0h9M3 18h9m4 0h5M8 4h4v4H8zM12 16h4v4h-4zM3 12h18',
 plus:'M12 5v14M5 12h14',edit:'M15 5l4 4M4 20l5-1L21 7l-4-4L5 15z',close:'M6 6l12 12M6 18 18 6',
 back:'M4 10h10a6 6 0 0 1 0 12h-2M4 10l6-6m-6 6 6 6',apply:'m4 12 5 5L20 6',
 moon:'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z',sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
 exit:'M10 4H4v16h6M9 12h12m-5-5 5 5-5 5',network:'M8 3h8v6H8zM3 16h7v5H3zM14 16h7v5h-7zM12 9v4H6v3m6-3h6v3',
 service:'M3 4h18v6H3zM3 14h18v6H3zM7 7h1m-1 10h1',panel:'M3 4h18v16H3zM14 4v16',
 router:'M3 10h18v10H3zM7 10V5m10 5V5M5 15h.01M9 15h.01M13 15h.01M17 15h.01M6 5h2m8 0h2',
 printer:'M6 8V3h12v5M6 17H4V9h16v8h-2M6 14h12v7H6zM17 11h.01',
 mobile:'M7 2h10v20H7zM10 5h4M11 19h2',laptop:'M4 4h16v12H4zM2 19h20l-2-3H4z',
 wifi:'M2 9a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0m-11 3a5 5 0 0 1 8 0m-4 3h.01',
 camera:'M3 7h4l2-3h6l2 3h4v13H3zM12 10a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
 database:'M12 3c5 0 8 1.3 8 3s-3 3-8 3-8-1.3-8-3 3-3 8-3ZM4 6v12c0 1.7 3 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3 3 8 3s8-1.3 8-3',
 cloud:'M7 18h10a4 4 0 0 0 .4-8A6 6 0 0 0 6 8a5 5 0 0 0 1 10',
 up:'m5 15 7-7 7 7',down:'m5 9 7 7 7-7',trash:'M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15M10 10v7m4-7v7',
 save:'M4 3h13l4 4v14H4zM8 3v6h8V3M8 21v-8h8v8',refresh:'M20 10a8 8 0 1 0-1 7m1-14v7h-7'
};
const icon=k=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
const objectIcons=[['','Automático'],['monitor','Equipo / PC'],['laptop','Portátil'],['mobile','Móvil / tablet'],['printer','Impresora'],['router','Router / switch'],['wifi','Punto de acceso Wi-Fi'],['camera','Cámara'],['network','Red'],['service','Servidor'],['database','Base de datos'],['cloud','Cloud'],['objects','Grupo'],['shield','Seguridad']];
const objectColors=[['','Predeterminado'],['blue','Azul'],['cyan','Cian'],['teal','Turquesa'],['green','Verde'],['lime','Lima'],['amber','Ámbar'],['orange','Naranja'],['red','Rojo'],['pink','Rosa'],['purple','Morado'],['indigo','Índigo'],['slate','Gris']];
function objectIcon(o){
 const shape=objectIcons.some(([key])=>key&&key===o.icon)?o.icon:isGroup(o)?'objects':isAddress(o)?'network':'service';
 const color=objectColors.some(([key])=>key&&key===o.color)?' object-color-'+o.color:'';
 return `<span class="object-icon${color}">${icon(shape)}</span>`;
}
const esc=v=>String(v??'').replace(/[<>"'&]/g,c=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[c]));
const button=(id,label,k='',cls='',disabled=false,title=label)=>`<button type="button" class="${cls}" data-op="${id}" title="${esc(title)}" aria-label="${esc(title)}" ${disabled?'disabled':''}>${k?icon(k):''}${label?`<span>${esc(label)}</span>`:''}</button>`;
const mini=(id,k,title,off=false)=>button(id,'',k,'bare',off,title);
const input=(name,label,value='',type='text',attrs='required')=>`<label>${label}<input type="${type}" name="${name}" value="${esc(value)}" ${attrs}></label>`;
const select=(key,label,values,current)=>`<label>${label}<select name="${key}">${values.map(v=>{const [key,label]=Array.isArray(v)?v:[v,v];return `<option value="${esc(key)}" ${current===key?'selected':''}>${esc(label)}</option>`}).join('')}</select></label>`;
const localizedOptions=options=>options.map(([key,label])=>[key,t(label)]);
const languageSelect=()=>select('language',t("Idioma"),Object.entries(languageNames),locale);
const chainInfo={prerouting:'Antes de decidir el destino del tráfico',input:'Tráfico dirigido al equipo',forward:'Tráfico que atraviesa el equipo',output:'Tráfico enviado por el equipo',postrouting:'Después de decidir la ruta, justo antes de salir del equipo'};
const portProtocols=[['tcp','TCP'],['udp','UDP'],['sctp','SCTP · señalización telefónica'],['dccp','DCCP · multimedia']];
const networkProtocols=[['icmp','ICMP · ping, traceroute y errores'],['igmp','IGMP · multicast'],['esp','ESP · IPsec'],['ah','AH · IPsec'],['gre','GRE · túneles'],['ipip','IPIP · túneles']];
const tcpFlags=[['fin','Fin de transmisión'],['syn','Inicia conexión'],['rst','Reinicia conexión'],['psh','Entrega datos a la aplicación'],['ack','Confirma recepción'],['urg','Datos urgentes'],['ece','Notificación de congestión'],['cwr','Ventana de congestión reducida']];
const protocolLabels=Object.fromEntries([...portProtocols,...networkProtocols].map(([key,label])=>[key,label.split(' · ')[0]]));
const empty=(title,text,k='policy')=>`<div class="empty">${icon(k)}<h3>${esc(title)}</h3><p class="muted">${esc(text)}</p></div>`;
const brand=`<div class="brand">${icon('shield')}<span>RunFW</span></div>`;
const theme=()=>mini('theme',document.documentElement.classList.contains('dark')?'sun':'moon',t("Cambiar tema"));
const pages={dashboard:'Dashboard',policy:'Políticas',objects:'Objetos',logs:'Logs',history:'Historial',settings:'Ajustes'};
const search=(id,ph)=>`<input type="search" data-filter="${id}" placeholder="${esc(ph)}" aria-label="${esc(ph)}">`;
const date=ts=>new Date(ts*1000).toLocaleString(locale);
const table=(fields,rows,id='')=>{
 const key=`runfwTableWidths:${id||fields.join('|')}`;
 let widths=user?.preferences?.columnWidths?.[id]||{};
 if(!Object.keys(widths).length)try{widths=JSON.parse(localStorage.getItem(key)||'{}')}catch{}
 if(id==='rules'&&widths[10]===undefined&&Object.keys(widths).length){widths=Object.fromEntries(Object.entries(widths).map(([i,w])=>[String(Number(i)>=3?Number(i)+1:Number(i)),w]))}
 const defaults=id==='rules'?[42,170,190,72,100,100,130,120,75,48,124]:fields.map(()=>130);
 let order=fields.map((_,i)=>i);
 if(id==='rules'||id==='events'){const preference=id==='rules'?'columnOrder':'eventsColumnOrder',storage=id==='rules'?'runfwPolicyColumnOrder':'runfwEventsColumnOrder';const saved=user?.preferences?.[preference]||(()=>{try{return JSON.parse(localStorage.getItem(storage)||'null')}catch{return null}})();if(Array.isArray(saved)&&saved.length===fields.length&&new Set(saved).size===fields.length&&saved.every(i=>Number.isInteger(i)&&i>=0&&i<fields.length))order=saved}
 const reorder=id==='rules'||id==='events';
 const reorderRows=rows.replace(/(<tr[^>]*>)([\s\S]*?)(<\/tr>)/g,(whole,start,cells,end)=>{
  if(!start.includes('data-row=')&&!start.includes('data-log='))return whole;
  const found=[...cells.matchAll(/<td data-col="(\d+)"[^>]*>[\s\S]*?<\/td>/g)],byIndex=new Map(found.map(m=>[Number(m[1]),m[0]]));
  return found.length===fields.length?start+order.map(i=>byIndex.get(i)).join('')+end:whole;
 });
 return `<div class="scroll"><table class="resizable-table" data-table-id="${esc(id)}" data-width-key="${esc(key)}" ${reorder?'data-reorderable="true"':''}><colgroup>${order.map(i=>`<col data-column="${i}" style="width:${Number(widths[i])||defaults[i]||130}px">`).join('')}</colgroup><thead><tr>${order.map(i=>`<th ${reorder?`draggable="true" data-column="${i}"`:''} ${id==='events'&&logView.sortColumn===i?`aria-sort="${logView.sortDirection==='asc'?'ascending':'descending'}"`:''}>${id==='events'?`<button type="button" class="log-sort ${logView.sortColumn===i?'active':''}" data-op="logSort:${i}" aria-label="${esc(t("Ordenar {0} {1}",fields[i],t(logView.sortColumn===i&&logView.sortDirection==='asc'?"descendente":"ascendente")))}" title="${esc(t("Ordenar {0} {1}",fields[i],t(logView.sortColumn===i&&logView.sortDirection==='asc'?"descendente":"ascendente")))}"><span>${fields[i]}</span><span class="log-sort-arrow ${logView.sortColumn===i&&logView.sortDirection==='asc'?'ascending':''}" aria-hidden="true">▾</span></button>`:fields[i]}<span class="col-resizer" data-column="${i}" role="separator" aria-orientation="vertical" aria-label="${esc(t("Cambiar ancho de columna"))}" tabindex="0"></span></th>`).join('')}</tr></thead><tbody id="${id}">${reorderRows}</tbody></table></div>`
};
const blank=()=>({objects:[],rules:[]});
const managedWebRule=r=>r?.id==='runfw-web-access';
let user,state,draft,page='dashboard',tab='filter',explorer=false,sidebarCollapsed=localStorage.runfwSidebarCollapsed==='true',timer,selected='',logRule='',dirty=false,ruleEditor,externalInventory,importReview=false,draggedRuleId='',stateError='',hostname=location.hostname;
let externalRequest,externalError='';
let dashboardRequest,dashboardData,dashboardError;
const collapsedChains={filter:new Set(),nat:new Set()};
const collapsedPolicyGroups=new Set();
const policyGroups=scope=>Array.isArray(user?.preferences?.policyGroups?.[scope])?user.preferences.policyGroups[scope].filter(group=>group&&/^[0-9a-f]{32}$/.test(group.id)&&typeof group.name==='string'&&typeof group.hook==='string'&&Array.isArray(group.ruleIds)):[];
function savePolicyGroups(scope,groups){
 user.preferences={...user.preferences,policyGroups:{...user.preferences.policyGroups,[scope]:groups}};
 savePreferences();policy();
}
function policyGroupHeader(group,hook,count,collapsed){
 return `<tr class="policy-group" data-chain="${hook}" data-group-header="${group.id}" ${collapsed?'hidden':''}><td colspan="11"><button type="button" class="policy-group-toggle" data-op="groupToggle:${group.id}" aria-expanded="${!collapsedPolicyGroups.has(group.id)}" aria-label="${esc((collapsedPolicyGroups.has(group.id)?t('Desplegar'):t('Contraer'))+' '+group.name)}">${icon(collapsedPolicyGroups.has(group.id)?'down':'up')}<span>${esc(group.name)}</span><small>${count}</small></button><span class="policy-group-actions">${mini('groupEdit:'+group.id,'edit',t('Editar grupo'))}${mini('groupRemove:'+group.id,'trash',t('Eliminar grupo'))}</span></td></tr>`;
}
function policyChoices(rules,checked=[]){
 return `<div class="policy-choices"><label>${t('Políticas')}</label><input type="search" data-policy-search placeholder="${esc(t('Buscar políticas…'))}" aria-label="${esc(t('Buscar políticas…'))}"><small data-policy-status role="status"></small><div class="group-members">${rules.map(rule=>`<label class="flex" data-policy-hook="${esc(rule.chain)}"><input type="checkbox" name="policy" value="${esc(rule.id)}" ${checked.includes(rule.id)?'checked':''}><span>${esc(rule.name)}<small>${esc(rule.chain.toUpperCase())}</small></span></label>`).join('')}</div></div>`;
}
function bindPolicyChoices(hook){
 const input=dlg.querySelector('[data-policy-search]'),status=dlg.querySelector('[data-policy-status]');
 const update=()=>{
  const query=input.value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
  let visible=0;
  for(const row of dlg.querySelectorAll('[data-policy-hook]')){
   row.hidden=row.dataset.policyHook!==hook()||!row.textContent.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes(query);
   if(!row.hidden)visible++;
  }
  status.textContent=visible?'':t('Sin coincidencias.');
 };
 input.addEventListener('input',update);update();
 return update;
}
let preferenceTimer;
function savePreferences(){if(!user)return;clearTimeout(preferenceTimer);preferenceTimer=setTimeout(()=>api('preferences',{preferences:user.preferences||{}}).catch(e=>notice(t("No se guardaron las preferencias: {0}",e.message))),250)}
document.documentElement.classList.toggle('dark',localStorage.runfwTheme==='dark'||(!localStorage.runfwTheme&&matchMedia('(prefers-color-scheme: dark)').matches));
function notice(message){
 const box=$('#toast');
 if(dlg.open){$('#problem').textContent=message;return}
 box.textContent=message;box.hidden=false;clearTimeout(timer);timer=setTimeout(()=>box.hidden=true,5500);
}
async function api(op,args={}){
 const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json','X-RunFW':'1','X-CSRF-Token':user?.csrf||''},body:JSON.stringify({op,...args})});
 const data=await r.json().catch(()=>({error:t("Error HTTP {0}",r.status)}));
 if(r.status===401){user=null;ruleEditor=null;dlg.close();gate(false)}
 if(!r.ok)throw Error(t(data.error||"No se pudo completar la operación"));
 return data;
}
function gate(setup){
 root.innerHTML=`<div class="gate"><section class="intro">${brand}<div><h1>${t("Tu firewall,")}<br>${t("regla a regla.")}</h1><p>${t("Administra las políticas de nftables y revisa el tráfico desde una única consola.")}</p></div>
 <svg class="art" viewBox="0 0 400 150"><path d="M10 30h80l50 45h120l50-45h80M10 120h80l50-45m120 0 50 45h80M10 75h380" opacity=".55"/>
 ${[10,390].map(x=>[30,75,120].map(y=>`<circle cx="${x}" cy="${y}" r="5"/>`).join('')).join('')}
 <circle cx="200" cy="75" r="65" fill="#16395f" stroke-opacity=".35"/><circle cx="200" cy="75" r="51" stroke-opacity=".5"/><path transform="translate(164 39) scale(3)" d="${paths.shield}"/></svg>
 <small>LINUX &nbsp; / &nbsp; NFTABLES</small></section>
 <section class="gateform"><div class="theme">${theme()}</div><form id="auth" class="stack"><div class="eyebrow">RunFW · HTTPS</div><h1>${setup?t("Configura tu consola"):t("Iniciar sesión")}</h1>
 ${setup?`${languageSelect()}<p class="muted">${t("Comprueba la huella SHA-256 en la consola local antes de introducir el código de activación.")}</p>${input('code',t("Código de activación"),'','password','required autocomplete="off"')}`:''}
 ${input('name',t("Usuario"),'','text','required maxlength="40" autocomplete="username"')}${input('password',t("Contraseña"),'','password',`required autocomplete="${setup?'new':'current'}-password"`)}
 ${setup?input('repeat',t("Repetir contraseña"),'','password','required autocomplete="new-password"')+`<small>${t("Al menos 12 caracteres, una mayúscula, una minúscula y un símbolo.")}</small>`:''}
 <button class="primary">${setup?t("Crear administrador"):t("Entrar")}</button><p class="auth-error" role="alert" hidden></p></form></section></div>`;
 const form=$('#auth'),language=form.elements.namedItem('language');
 if(language)language.onchange=()=>{
  const {language:next,...values}=Object.fromEntries(new FormData(form));
  setLocale(next);
  gate(true);
  const updated=$('#auth');
  for(const [name,value] of Object.entries(values))updated.elements.namedItem(name).value=value;
  updated.elements.namedItem('language').focus();
 };
 form.onsubmit=async e=>{
  e.preventDefault();
  const data=Object.fromEntries(new FormData(form)),submit=form.querySelector('button');
  submit.disabled=true;
  if(language)language.disabled=true;
  try{await api(setup?'setup':'login',data);await start()}catch(e){
   const error=$('#auth .auth-error');
   if(error){error.textContent=e.message;error.hidden=false}
   else notice(e.message);
  }
  finally{submit.disabled=false;if(language)language.disabled=false}
 };
}
async function start(){
 const me=await api('me');user=me.user;
 if(!user)return gate(me.setup);
 hostname=me.hostname||location.hostname;
 setLocale(user.language);
 user.preferences=user.preferences||{};
 if(user.preferences.theme)document.documentElement.classList.toggle('dark',user.preferences.theme==='dark');
 page='dashboard';tab='filter';selected='';logRule='';dirty=false;ruleEditor=null;state=null;draft=blank();
 dashboardRequest=dashboardData=dashboardError=null;
 clearTimeout(logView.timer);Object.assign(logView,{rows:[],query:'',auto:false,updated:0,error:'',selected:''});
 try{await reload()}catch(e){stateError=e.message;render()}
 if(user&&page==='dashboard')await loadDashboard();
}
async function reload(keepRuleEditor=false){
 state=await api('state');stateError='';draft=structuredClone((state.pending?state.pending.next:(state.staged||state.active))||blank());
 if(!keepRuleEditor||!edit())ruleEditor=null;
 importReview=state.initial_import&&importRules();
 dirty=!!importReview&&edit();
 render();
 if(page==='policy'&&tab==='external')await loadExternalInventory();
}
async function loadExternalInventory(){
 const request=externalRequest=api('external_policy');
 externalInventory=null;
 externalError='';
 policy();
 try{
  const inventory=await request;
  if(externalRequest!==request)return;
  if(!Array.isArray(inventory?.nftables))throw Error(t("Respuesta nft inválida"));
  externalInventory=inventory;
 }catch(error){
  if(externalRequest!==request)return;
  externalError=error.message;
 }
 if(user&&page==='policy'&&tab==='external')policy();
}
function edit(){return state&&!state.pending&&['admin','operator','editor'].includes(user.role)}
function canApply(){return ['admin','operator'].includes(user.role)}
function changed(){dirty=!!importReview||JSON.stringify(draft)!==JSON.stringify(state.staged||state.active||blank());render()}
function importRules(){
 const perChain=new Map();
 for(const {candidate,template} of existingRules()){
  if(!candidate||template)continue;
  if(!perChain.has(candidate.chain))perChain.set(candidate.chain,[]);
  perChain.get(candidate.chain).push(structuredClone(candidate));
 }
 for(const [chain,rules] of perChain){
  const end=draft.rules.findIndex(rule=>rule.chain===chain&&['default-input-drop','output-default-allow'].includes(rule.id));
  draft.rules.splice(end===-1?draft.rules.length:end,0,...rules);
 }
 return perChain.size>0;
}
const newId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
function operandText(operand){
 if(Array.isArray(operand))return operand.map(operandText).join(', ');
 if(typeof operand==='string')return draft.objects.find(o=>o.id===operand)?.name||'';
 if(!operand)return '';
 if(operand.kind==='protocol')return protocolLabels[operand.value]||operand.value.toUpperCase();
 return operand.kind==='address'||['tcp','udp','tcp-udp','sctp','dccp'].includes(operand.kind)?operand.value:`${operand.kind.toUpperCase()} ${operand.value}`;
}
const matchText=operand=>operandText(operand)||'Any';
const isGroup=o=>['address-group','service-group'].includes(o.kind);
const isAddress=o=>['address','address-group'].includes(o.kind);
const isPortService=o=>['tcp','udp','tcp-udp','sctp','dccp','service-group'].includes(o.kind);
const objectSummary=o=>isGroup(o)?(o.members||[]).map(id=>draft.objects.find(member=>member.id===id)?.name||id).join(', '):isAddress(o)?o.value:o.kind.toUpperCase()+' '+o.value;
const objectTags=o=>o.tags?.length?`<small class="object-tags">${t("Tags:")} ${esc(o.tags.join(', '))}</small>`:'';
function parseObjectTags(value){
 const seen=new Set(),tags=value.split(',').map(tag=>tag.trim()).filter(Boolean).filter(tag=>{const key=tag.toLowerCase();if(seen.has(key))return false;seen.add(key);return true});
 if(tags.length>32||tags.some(tag=>Array.from(tag).length>40||/[\u0000-\u001f\u007f-\u009f]/.test(tag)))throw Error(t("Tags inválidas: máximo 32 por objeto y 40 caracteres por Tag, sin caracteres de control."));
 return tags;
}
const objectType=o=>({'address-group':t("Grupo IP"),'service-group':t("Grupo de servicios"),address:t("Equipo / red")}[o.kind]||o.kind.toUpperCase());
function uses(o){
 const related=new Set([o.id]);
 let count;
 do{
  count=related.size;
  for(const group of draft.objects)if(group.members?.some(id=>related.has(id)))related.add(group.id);
 }while(related.size!==count);
 return [...draft.objects.filter(group=>group.id!==o.id&&group.members?.includes(o.id)),
  ...draft.rules.filter(rule=>[rule.src,rule.dst,rule.service].flat().some(id=>related.has(id)))];
}
const hasExternalPolicy=()=>!!state?.external?.nftables.some(row=>row.table);
const reviewTemplate=()=>state&&!state.active&&['ok','drift'].includes(state.sync);
function ruleOrigin(rule){
 if(!reviewTemplate())return '';
 if(rule.id.startsWith('import-'))return 'external';
 return state.default_policy?.rules.some(template=>template.id===rule.id)?'template':'';
}
function render(){
 clearTimeout(logView.timer);if(page!=='logs'){logView.request++;logView.busy=false}
 const sync=state?.sync||'error';
 const status=!state?t("Sin conexión con el motor"):{editor:t("Editor local · sin aplicar"),ok:hasExternalPolicy()?t("Conectado · políticas existentes detectadas"):t("Conectado · firewall sincronizado"),drift:t("Conectado · cambios externos detectados"),error:t("Motor conectado · nftables no disponible")}[sync];
 const reviewing=hasExternalPolicy();
 const detail=state?.sync_detail||stateError;
 const statusStyle=sync==='error'?'red':sync==='ok'&&!reviewing?'green':'amber';
 const waiting=state?.pending;
 root.innerHTML=`<div class="shell${sidebarCollapsed?' sidebar-collapsed':''}"><aside><div class="sidebar-top">${brand}${button('sidebar','', 'panel','','',sidebarCollapsed?t("Expandir barra lateral"):t("Reducir barra lateral"))}</div><small>${t("ADMINISTRACIÓN")}</small>${Object.entries(pages).filter(([id])=>!['logs','history'].includes(id)||user.role!=='viewer').map(([id,label])=>button('page:'+id,t(label),id,page===id?'active':'')).join('')}
 <div class="profile flex"><div class="avatar">${esc(user.name[0].toUpperCase())}</div><div><strong>${esc(user.name)}</strong>${esc(user.role)}</div>${mini('logout','exit',t("Cerrar sesión"))}</div></aside>
 <section><header class="row"><div class="flex">${icon('service')}<strong>${esc(hostname)}</strong></div><div class="flex"><span class="status ${statusStyle}" title="${esc(detail||status)}">${status}</span>${mini('refresh','refresh',t("Recargar"))}${theme()}</div></header>
 <div class="content">
 ${!state?`<div class="banner"><strong>${t("No hay conexión con el motor de RunFW.")}</strong> ${t("Comprueba que runfw-engine.service esté activo y que el socket de control exista y tenga permisos.")}${detail?`<p class="muted">${t("Detalle:")} ${esc(detail)}</p>`:''}</div>`:''}
 ${state&&sync==='error'?`<div class="banner"><strong>${t("La consola está conectada, pero nftables no responde.")}</strong> ${t("Comprueba que nft esté instalado y que el servicio del motor tenga permisos para consultar el firewall.")}${detail?`<p class="muted">${t("Detalle:")} ${esc(detail)}</p>`:''}</div>`:''}
 ${state&&sync==='drift'?`<div class="banner warning"><strong>${t("La consola está conectada.")}</strong> ${t("La tabla inet {0} tiene cambios externos. Revisa el firewall antes de aplicar cambios.",esc(state.managed_table||'runfw'))}</div>`:''}
 ${page==='policy'&&reviewing?`<div class="banner"><strong>${t("Políticas existentes de nftables.")}</strong> ${t("Las reglas detectadas están en naranja y las de la plantilla en verde. Las reglas que no se pueden importar se marcan «Encontrada existente».")}</div>`:''}
 ${page==='policy'&&state?.discovery_detail?`<div class="banner warning"><strong>${t("No se pudo consultar la política existente.")}</strong> ${esc(state.discovery_detail)}</div>`:''}
 <div class="row"><div><h1>${t(pages[page])}</h1><small>${page==='dashboard'?t("Aciertos acumulados de las reglas activas"):dirty?t("Borrador sin guardar"):state?.staged?t("Actualización pendiente"):waiting?t("Esperando confirmación"):t("Sin cambios pendientes")}</small></div>
 ${['policy','objects'].includes(page)?`<div class="actions">${page==='policy'?button('defaultPolicy',t("Defecto"),'refresh','',!edit()||!state?.default_policy):''}${button('discard',t("Descartar"),'trash','',!edit()||!dirty)}${button('revert',t("Revert"),'back','',!canApply()||!state?.can_revert||dirty||!!waiting||sync!=='ok')}${button('update',t("Guardar política"),'save','',!edit()||!dirty)}${button('apply',t("Apply"),'apply','primary',!canApply()||!state?.staged||dirty||!!waiting||sync!=='ok')}</div>`:''}</div>
 <div id="view" class="stack"></div></div></section></div>`;
 if(page==='policy')policy();
 else if(page==='objects')objects();
 else if(page==='dashboard')renderDashboard();
 else loadPage(page).catch(e=>notice(e.message));
 showPendingPolicy(waiting);
}
function showPendingPolicy(waiting){
 if(!waiting){if(dlg.dataset.pendingPolicy){dlg.close();delete dlg.dataset.pendingPolicy;dlg.classList.remove('pending-policy-dialog')}return}
 if(dlg.dataset.pendingPolicy===String(waiting.until))return;
 if(dlg.open)dlg.close();
 dlg.dataset.pendingPolicy=String(waiting.until);
 dlg.classList.add('pending-policy-dialog');
 dlg.innerHTML=`<div class="stack"><h2>${t("Política pendiente de confirmación")}</h2><p>${t("Si no se confirma en 30 segundos desde el navegador, se restaurará al estado previo.")}</p><p>${t("Abre una conexión HTTPS nueva para confirmar la política.")}</p><strong class="pending-policy-time" role="timer"></strong><div class="actions">${button('cancel',t("Revertir ahora"),'','',!canApply())}${button('confirm',t("Confirmar"),'','primary',!canApply())}</div><p id="problem" role="alert" class="red"></p></div>`;
 dlg.showModal();
 updatePendingPolicyTime();
}
let pendingPolicyReloading=false;
function updatePendingPolicyTime(){
 if(!dlg.dataset.pendingPolicy)return;
 const seconds=Math.max(0,Math.ceil(Number(dlg.dataset.pendingPolicy)-Date.now()/1000));
 const time=dlg.querySelector('.pending-policy-time');
 if(time)time.textContent=t("Tiempo restante: {0} s",seconds);
 if(seconds===0&&!pendingPolicyReloading){
  pendingPolicyReloading=true;
  reload().catch(e=>notice(e.message)).finally(()=>{pendingPolicyReloading=false});
 }
}
setInterval(updatePendingPolicyTime,1000);
dlg.addEventListener('cancel',e=>{if(dlg.dataset.pendingPolicy)e.preventDefault()});
function explorerPanel(){
 return `<section class="panel"><div class="row bar"><h3>${t("Explorer")}</h3>${mini('object','plus',t("Crear objeto"),!edit())}</div><div class="bar">${search('explorer',t("Buscar por nombre, valor o Tags…"))}</div><div id="explorer" class="scroll">${draft.objects.map((o,i)=>`<button class="object" data-op="object:${i}">${objectIcon(o)}<span>${esc(o.name)}<small>${esc(objectSummary(o))}</small>${objectTags(o)}</span></button>`).join('')||empty(t("Sin objetos"),t("Crea un objeto o un grupo con +"),'objects')}</div></section>`;
}
const natActions={
 prerouting:['dnat','redirect'],
 input:['snat'],
 output:['dnat','redirect'],
 postrouting:['snat','masquerade']
};
const isNatRule=rule=>(natActions[rule.chain]||[]).includes(rule.action);
const filterActions=chain=>['prerouting','postrouting'].includes(chain)?['accept','drop']:['accept','drop','reject'];

function policy(){
 const tabs=`<div class="tabs">${button('tab:filter',t("Access Control"),'',tab==='filter'?'active':'')}${button('tab:nat','NAT','',tab==='nat'?'active':'')}${state&&state.sync!=='editor'?button('tab:external',t("nftables existente"),'',tab==='external'?'active':''):''}${button('preview',t("JSON Actual"))}${button('previousPreview',t("JSON Anterior"),'','',!state?.previous,state?.previous?t("JSON Anterior"):t("Aún no hay una revisión anterior guardada"))}${button('compare',t("Comparar"))}${button('defaults',t("Cadenas"))}</div>`;
 if(tab==='external'){
  $('#view').innerHTML=`<div class="work ${explorer?'':'closed'}"><section class="panel">${tabs}<div class="row bar"><h3>${t("Reglas activas de nftables")}</h3>${mini('explorer','panel',t("Explorer"))}</div>${externalPolicy()}</section>${explorer?explorerPanel():''}</div>`;
  return;
 }
 const hooks=tab==='filter'?Object.keys(chainInfo):Object.keys(natActions);
 const list=draft.rules.map((r,i)=>({...r,i,origin:ruleOrigin(r)})).filter(r=>isNatRule(r)===(tab==='nat'));
 const discovered=tab==='filter'?existingRules():[];
 const sources=new Map(discovered.filter(entry=>entry.candidate).map(({rule,candidate})=>[candidate.id,`${rule.family} ${rule.table} / ${rule.chain}`]));
 const unsupported=new Map();
 for(const entry of discovered){
  if(entry.template||entry.candidate||!hooks.includes(entry.filterHook))continue;
  if(!unsupported.has(entry.filterHook))unsupported.set(entry.filterHook,[]);
  unsupported.get(entry.filterHook).push(entry);
 }
 const groups=policyGroups(tab).filter(group=>hooks.includes(group.hook));
 const groupsByRule=new Map(groups.flatMap(group=>(group.ruleIds||[]).map(id=>[id,group])));
 const rows=hooks.map(h=>{
  const rules=list.filter(r=>r.chain===h);
  const native=unsupported.get(h)||[];
  const count=rules.length+native.length;
  const collapsed=collapsedChains[tab].has(h);
  let previousGroup='';
  return `<tr class="group" data-chain="${h}"><td colspan="11"><button type="button" class="chain-toggle" data-op="chain:${h}" aria-expanded="${!collapsed}" aria-label="${collapsed?t("Desplegar"):t("Contraer")} ${h.toUpperCase()}" title="${collapsed?t("Desplegar"):t("Contraer")} ${h.toUpperCase()}">${icon(collapsed?'down':'up')}<span class="chain-name">${h.toUpperCase()} · ${count}</span><small>${t(chainInfo[h])}</small></button></td></tr>`+rules.map((r,n)=>{
   const group=groupsByRule.get(r.id)?.hook===h?groupsByRule.get(r.id):null;
   const groupHeader=group&&previousGroup!==group.id?policyGroupHeader(group,h,(group.ruleIds||[]).filter(id=>rules.some(rule=>rule.id===id)).length,collapsed):'';
   previousGroup=group?.id||'';
   return groupHeader+`<tr class="${r.enabled?'':'off'} ${selected===r.id?'selected':''} ${edit()?'draggable':''} ${r.origin?'origin-'+r.origin:''}" data-row="${r.i}" data-chain="${r.chain}" ${group?`data-group="${group.id}"`:''} ${collapsed||group&&collapsedPolicyGroups.has(group.id)?'hidden':''} ${edit()?'draggable="true"':''}><td data-col="0">${n+1}</td><td data-col="1"><strong>${esc(r.name)}</strong>${!r.enabled?" "+t("· Off"):''}${r.origin?`<small class="rule-origin">${r.origin==='template'?t("Plantilla"):esc(sources.get(r.id)||t("De nftables"))}</small>`:''}</td><td data-col="2" class="rule-comment">${esc(r.comment||'—')}</td><td data-col="3">${r.counter===false?'—':state?.counters?.['runfw-'+r.id]??'—'}</td><td data-col="4">${r.negate?.includes('saddr')?'≠ ':''}${esc(matchText(r.src))}</td><td data-col="5">${r.negate?.includes('daddr')?'≠ ':''}${esc(matchText(r.dst))}</td><td data-col="6">${r.negate?.includes('dport')?'≠ ':''}${esc(matchText(r.service))}${r.tcp_flags?.length?`<small>${t("TCP flags:")} ${esc(r.tcp_flags.join(', ').toUpperCase())}</small>`:''}</td><td data-col="7">${esc(r.ct||'Any')}</td><td data-col="8"><span class="pill ${r.action==='accept'?'green':r.action==='drop'||r.action==='reject'?'red':''}">${esc(r.action)}</span></td><td data-col="9">${r.log?'✓':'—'}</td><td data-col="10">${mini('up:'+r.i,'up',t("Subir"),!edit()||n===0||managedWebRule(rules[n-1]))}${mini('down:'+r.i,'down',t("Bajar"),!edit()||n===rules.length-1||managedWebRule(r))}${mini('rule:'+r.i,managedWebRule(r)?'policy':'edit',managedWebRule(r)?t("Ver regla"):t("Editar regla"))}${mini('deleteRule:'+r.i,'trash',t("Eliminar"),!edit()||managedWebRule(r))}</td></tr>`}).join('')+groups.filter(group=>group.hook===h&&!group.ruleIds.some(id=>rules.some(rule=>rule.id===id))).map(group=>policyGroupHeader(group,h,0,collapsed)).join('')+native.map(({rule,index},order)=>`<tr class="origin-external" data-chain="${h}" ${collapsed?'hidden':''}><td>${rules.length+order+1}</td><td colspan="9"><strong>${esc(rule.comment||nativeExpressions(rule))}</strong><small class="rule-origin">${t("Encontrada existente")}</small></td><td>${mini('nativeRule:'+index,'policy',t("Ver regla de nftables"))}${mini('removeNative:'+index,'trash',t("Quitar del borrador"),!edit())}</td></tr>`).join('');
 }).join('');
 const r=list.find(r=>r.id===selected&&hooks.includes(r.chain));
 $('#view').innerHTML=`<div class="work ${explorer?'':'closed'}"><div class="stack"><section class="panel">
 ${tabs}
 <div class="row bar"><div class="actions">${search('rules',t("Buscar reglas…"))}${button('rule',t("Añadir regla"),'plus','primary',!edit())}${button('groupCreate',t("Nuevo grupo"),'plus')}${button('groupAssign',t("Agrupar regla"),'objects','',!list.some(r=>r.id===selected))}${button('resetView',t("Restablecer vista"),'refresh')}${button('importPolicies',t("Importar Políticas"),'down','',!edit())}${button('exportPolicies',t("Exportar Políticas"),'up','',!list.some(r=>!managedWebRule(r))&&!policyGroups(tab).length)}</div><div class="flex">${mini('explorer','panel',t("Explorer"))}</div></div>
 ${table(['Nº',t("Nombre"),t("Comentario"),t("Aciertos"),t("Origen"),t("Destino"),t("Servicio"),t("Estado"),t("Acción"),t("Log"),''],rows,'rules')}
 ${rows?'':empty(t("Sin reglas en esta vista"),t("Añade la primera regla de la política."))}
 <div class="bar muted">${t("Default Rule")} · ${hooks.map(c=>c+' '+(tab==='filter'&&draft.drop_by_default?.includes(c)?'drop':'accept')).join(' / ')}</div></section>
 <div id="rule-editor-slot"></div>
 <section class="panel rule-details"><div class="bar"><h3>${t("Detalles de la regla")}</h3></div><div class="pad info">${r?`<strong>${esc(r.name)}</strong><p>${esc(r.comment)}</p><p class="muted">${r.family?`${t("Familia:")} ${r.family==='ip'?'IPv4':'IPv6'} · `: ''}${t("Entrada:")} ${esc(r.input||'Any')} · ${t("Salida:")} ${esc(r.output||'Any')} · ${t("Traducción:")} ${esc(r.target||'—')}</p><div class="row"><code>${esc(r.id)}</code>${user.role!=='viewer'?button('ruleLogs',t("Consultar logs"),'logs'):''}</div>`:t("Selecciona una regla para consultar sus interfaces, comentario e identificador.")}</div></section></div>${explorer?explorerPanel():''}</div>`;
 if(ruleEditor?.dataset.policyTab===tab)$('#rule-editor-slot').append(ruleEditor);
}
function existingRules(external=state?.external){
 if(!external)return [];
 const templates=new Map((state.default_policy?.rules||[]).map(rule=>['runfw-'+rule.id,rule]));
 const chains=new Map(external.nftables.flatMap(({chain})=>chain?[[JSON.stringify([chain.family,chain.table,chain.name]),chain]]:[]));
 return external.nftables.flatMap(({rule},index)=>{
  if(!rule)return [];
  const known=rule.family==='inet'&&external.runfw_tables?.includes(rule.table)&&templates.get(rule.comment);
  const template=known?.chain===rule.chain?known:null;
  const chain=chains.get(JSON.stringify([rule.family,rule.table,rule.chain]));
  const filterHook=chain?.type==='nat'?null:chain?.hook||rule.chain;
  return [{rule,index,template,filterHook,candidate:external.candidates?.[index]}];
 });
}
function externalPolicy(){
 if(externalError)return empty(t("No se pudo consultar nftables"),externalError);
 if(!externalInventory)return `<p class="pad muted" role="status">${t("Consultando nftables…")}</p>`;
 const rows=externalInventory.nftables;
 const tables=rows.flatMap(row=>row.table?[row.table]:[]);
 if(!tables.length)return empty(t("Sin tablas activas"),t("nftables no tiene tablas cargadas."));
 const key=(family,table,chain)=>JSON.stringify([family,table,chain]);
 const byChain=new Map(),byTable=new Map(),objects=new Map();
 for(const entry of existingRules(externalInventory)){
  const {family,table,chain}=entry.rule,id=key(family,table,chain);
  if(!byChain.has(id))byChain.set(id,[]);
  byChain.get(id).push(entry);
 }
 for(const row of rows){
  const [kind,data]=Object.entries(row)[0]||[];
  if(!data?.table||kind==='rule')continue;
  const id=key(data.family,data.table),group=kind==='chain'?byTable:objects;
  if(!group.has(id))group.set(id,[]);
  group.get(id).push(data);
 }
 const highlight=reviewTemplate();
 return `<div class="pad stack">${tables.map((table,index)=>`<details class="external-table" ${index===0?'open':''}>
  <summary><strong>${esc(table.family)} ${esc(table.name)}</strong></summary>
  ${(byTable.get(key(table.family,table.name))||[]).map(chain=>{
   const rules=byChain.get(key(chain.family,chain.table,chain.name))||[];
   return `<details class="external-chain" ${rules.length?'open':''}>
    <summary><strong>${esc(chain.name)}</strong>${chain.hook?` · ${esc(chain.hook)} · ${t("prioridad")} ${esc(chain.prio)}`:''}${chain.policy?` · ${t("política")} ${esc(chain.policy)}`:''}</summary>
    ${rules.length?`<ol>${rules.map(({index,rule,template})=>`<li class="external-rule ${highlight?(template?'origin-template':'origin-external'):''}"><div class="row"><strong>${esc(template?.name||rule.comment||nativeExpressions(rule))}</strong>${mini('nativeRule:'+index,'policy',t("Ver regla de nftables"))}</div></li>`).join('')}</ol>`:''}
   </details>`;
  }).join('')}
  ${objects.has(key(table.family,table.name))?`<details class="external-chain"><summary>${t("Objetos de la tabla")}</summary><pre>${esc(JSON.stringify(objects.get(key(table.family,table.name)),null,2))}</pre></details>`:''}
 </details>`).join('')}</div>`;
}
const nativeExpressions=rule=>(rule.expr||[]).map(expr=>Object.keys(expr).join(', ')).join(' · ');
function objects(){
 const rows=draft.objects.map((o,i)=>`<tr><td><span class="flex">${objectIcon(o)}<span><strong>${esc(o.name)}</strong>${objectTags(o)}</span></span></td><td>${esc(objectType(o))}</td><td>${esc(objectSummary(o))}</td><td>${button('uses:'+i,String(uses(o).length),'','bare')}</td><td>${esc(o.comment)}</td><td>${mini('object:'+i,'edit',t("Editar"))}${mini('deleteObject:'+i,'trash',t("Eliminar"),!edit())}</td></tr>`).join('');
 $('#view').innerHTML=`<div class="panel"><div class="bar row"><div class="actions"><h2>${t("Explorer")}</h2>${search('objs',t("Buscar por nombre, valor o Tags…"))}</div><div class="actions">${button('importObjects',t("Importar Objetos"),'down','',!edit())}${button('exportObjects',t("Exportar Objetos"),'up','',!draft.objects.length)}${button('object',t("Nuevo objeto"),'plus','primary',!edit())}</div></div>${table([t("Objeto"),t("Tipo"),t("Valor"),t("Referencias"),t("Comentario"),''],rows,'objs')}${rows?'':empty(t("Sin objetos"),t("Define equipos, redes, servicios y grupos para reutilizarlos en las reglas."),'objects')}</div>`;
}

function objectExport(){
 return {format:'runfw-objects',version:1,objects:structuredClone(draft.objects)};
}
function downloadJson(data,name){
 const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
 const link=document.createElement('a');link.href=url;link.download=`runfw-${name}-${new Date().toISOString().slice(0,10)}.json`;
 document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const policyScope=scope=>scope==='nat'?'NAT':t("Access Control");
function mapRuleOperands(rule,map){
 const walk=value=>Array.isArray(value)?value.map(walk):map(value);
 const copy=structuredClone(rule);
 for(const field of ['src','dst','service'])copy[field]=walk(copy[field]);
 return copy;
}
function policyExport(scope){
 if(!['filter','nat'].includes(scope))throw Error(t("Selecciona Access Control o NAT."));
 const rules=draft.rules.filter(r=>!managedWebRule(r)&&isNatRule(r)===(scope==='nat')).map(rule=>mapRuleOperands(rule,value=>{
  if(typeof value!=='string'||value==='')return value;
  const object=draft.objects.find(o=>o.id===value);
  if(!object)throw Error(t("La regla hace referencia a un objeto que no existe."));
  return value;
 }));
 const ruleIds=new Set(rules.map(rule=>rule.id));
 const groups=policyGroups(scope).map(group=>({...group,ruleIds:group.ruleIds.filter(id=>ruleIds.has(id))}));
 return {format:'runfw-policies',version:3,scope,rules,groups};
}
function preparePolicyImport(data,scope){
 if(!['filter','nat'].includes(scope))throw Error(t("Selecciona Access Control o NAT."));
 if(data?.format!==undefined&&(data.format!=='runfw-policies'||![1,2,3].includes(data.version)||data.scope!==scope))throw Error(t("El archivo no corresponde a {0}. Cada panel importa solo sus políticas.",policyScope(scope)));
 const source=Array.isArray(data)?{rules:data}:data?.rules?data:data?.staged??data?.active;
 if(!Array.isArray(source?.rules))throw Error(t("El archivo no contiene políticas de RunFW."));
 const ids=new Set(),usedIds=new Set([...draft.objects,...draft.rules].map(o=>o.id));
 const importedIds=new Map();
 const rules=source.rules.filter(r=>{
  if(!r||typeof r!=='object'||Array.isArray(r)||typeof r.id!=='string'||!r.id||ids.has(r.id)||typeof r.chain!=='string'||typeof r.action!=='string')throw Error(t("Archivo de políticas inválido: revisa las reglas y sus identificadores."));
  ids.add(r.id);
  return !managedWebRule(r)&&isNatRule(r)===(scope==='nat');
 }).map(rule=>{
  const copy=mapRuleOperands(rule,value=>{
   if(value==='')return value;
   let name;
   if(typeof value==='string'){
    if(!draft.objects.some(o=>o.id===value))throw Error(t("Falta el objeto con ID «{0}». Impórtalo primero desde Objetos.",value));
    return value;
   }else if(value&&typeof value==='object'&&Object.hasOwn(value,'object')){
    if(data?.version>=2)throw Error(t("Las políticas de versión 2 deben referenciar objetos por ID."));
    if(Object.keys(value).length!==1||typeof value.object!=='string')throw Error(t("Referencia de objeto inválida."));
    name=value.object;
   }else return value;
   const object=draft.objects.find(o=>o.name.toLocaleLowerCase()===name.toLocaleLowerCase());
   if(!object)throw Error(t("Falta el objeto «{0}». Impórtalo primero desde Objetos. No se han importado políticas.",name));
   return object.id;
  });
  do{copy.id=newId()}while(usedIds.has(copy.id));usedIds.add(copy.id);importedIds.set(rule.id,copy.id);
  return copy;
 });
 let groups=[];
 if(data?.version===3){
  if(!Array.isArray(data.groups)||data.groups.length>40||policyGroups(scope).length+data.groups.length>40)throw Error(t('Grupos de políticas inválidos.'));
  const hooks=Object.keys(scope==='nat'?natActions:chainInfo),assigned=new Set();
  groups=data.groups.map(group=>{
   if(!group||typeof group.name!=='string'||!group.name.trim()||group.name.length>60||!hooks.includes(group.hook)||!Array.isArray(group.ruleIds))throw Error(t('Grupos de políticas inválidos.'));
   const ruleIds=group.ruleIds.map(id=>{
    const mapped=importedIds.get(id),rule=rules.find(item=>item.id===mapped);
    if(!rule||rule.chain!==group.hook||assigned.has(id))throw Error(t('Grupos de políticas inválidos.'));
    assigned.add(id);return mapped;
   });
   return {id:newId(),name:group.name.trim(),hook:group.hook,ruleIds};
  });
 }
 if(!rules.length&&!groups.length)throw Error(t("El archivo no contiene reglas para {0}.",policyScope(scope)));
 if(draft.rules.length+rules.length>1000)throw Error(t("Máximo 1000 reglas en total."));
 const policy=structuredClone(draft);
 for(const rule of rules){
  const end=scope==='filter'?policy.rules.findIndex(r=>r.chain===rule.chain&&['default-input-drop','output-default-allow'].includes(r.id)):-1;
  policy.rules.splice(end===-1?policy.rules.length:end,0,rule);
 }
 return {policy,count:rules.length,groups,groupScope:scope};
}
function importPolicies(){
 if(!edit()||!['filter','nat'].includes(tab))return;
 const scope=tab;
 jsonImport(`${t("Importar Políticas")} · ${policyScope(scope)}`,`<p>${t("Se añadirán únicamente las reglas de {0} al borrador. Los objetos, las otras pestañas y las decisiones por defecto de las cadenas se conservarán.",policyScope(scope))} ${t('Los grupos del archivo se añadirán a tu vista personal.')}</p><p>${t("Los objetos referenciados deben existir con la misma ID: impórtalos primero desde Objetos. La regla de acceso web de RunFW se conserva y no se transfiere.")}</p>`,data=>preparePolicyImport(data,scope),'reglas');
}
function readObjectImport(data){
 if(data?.format!==undefined&&(data.format!=='runfw-objects'||data.version!==1))throw Error(t("Formato o versión de objetos no compatible."));
 const source=Array.isArray(data)?data:data?.objects??data?.staged?.objects??data?.active?.objects;
 if(!Array.isArray(source)||!source.length)throw Error(t("El archivo no contiene objetos de RunFW."));
 if(source.length>2000)throw Error(t("Máximo 2000 objetos por archivo."));
 const ids=new Set();
 for(const o of source){
  if(!o||typeof o!=='object'||Array.isArray(o)||typeof o.id!=='string'||!/^[a-zA-Z0-9-]{1,36}$/.test(o.id)||ids.has(o.id)||typeof o.name!=='string'||!o.name.trim()||typeof o.kind!=='string'||(o.tags!==undefined&&(!Array.isArray(o.tags)||!o.tags.every(tag=>typeof tag==='string')))||(o.members!==undefined&&(!Array.isArray(o.members)||!o.members.every(id=>typeof id==='string'))))throw Error(t("Archivo de objetos inválido: revisa los identificadores, nombres y miembros."));
  ids.add(o.id);
 }
 return structuredClone(source);
}
function sameImportedObject(a,b){
 const values=o=>[o.id,o.name,o.kind,o.value||'',o.comment||'',o.icon||'',o.color||'',o.members||[],o.tags||[]];
 return JSON.stringify(values(a))===JSON.stringify(values(b));
}
function objectImportReview(data){
 return {baseline:JSON.stringify(draft),existing:structuredClone(draft.objects),entries:readObjectImport(data).map(object=>({object,decision:''})),shown:new Set()};
}
function prepareObjectImport(data,review=objectImportReview(data)){
 if(review.baseline!==JSON.stringify(draft))throw Error(t("El borrador ha cambiado. Selecciona de nuevo el archivo para revisar los conflictos."));
 const policy=structuredClone(draft);policy.objects=structuredClone(review.existing);
 const conflicts=[];let count=0,reused=0,discarded=0;
 for(const [index,entry] of review.entries.entries()){
  const o=structuredClone(entry.object);
  if(entry.decision==='discard'){discarded++;continue;}
  const at=policy.objects.findIndex(other=>other.id===o.id);
  if(at!==-1){
   if(sameImportedObject(policy.objects[at],o)){reused++;continue;}
   if(entry.decision!=='replace'){
    conflicts.push({index,other:policy.objects[at],reason:t("Misma ID con contenido diferente. Elige cuál conservar.")});continue;
   }
  }else if(draft.rules.some(rule=>rule.id===o.id))throw Error(t("La ID «{0}» ya pertenece a una regla.",o.id));
  const duplicate=policy.objects.find(other=>other.id!==o.id&&other.name.toLowerCase()===o.name.toLowerCase());
  if(duplicate){conflicts.push({index,other:duplicate,reason:t("Mismo nombre con IDs distintas. Cambia uno de los nombres o descarta el nuevo.")});continue;}
  if(at===-1)policy.objects.push(o);else policy.objects[at]=o;
  count++;
 }
 const names=new Set();
 for(const o of policy.objects){
  if(names.has(o.name.toLowerCase()))throw Error(t("Hay nombres repetidos entre los objetos existentes. Corrige los nombres antes de importar."));
  names.add(o.name.toLowerCase());
 }
 if(policy.objects.length>2000)throw Error(t("Máximo 2000 objetos en total."));
 if(!conflicts.length){
  const ids=new Set(policy.objects.map(o=>o.id));
  for(const o of policy.objects)for(const id of o.members||[])if(!ids.has(id)){
   const index=review.entries.findIndex(entry=>entry.object.id===o.id);
   const reason=t("Al grupo «{0}» le falta el miembro con ID «{1}». Edita los miembros o descarta el grupo.",o.name,id);
   if(index===-1)throw Error(reason);
   if(!conflicts.some(conflict=>conflict.index===index))conflicts.push({index,reason});
  }
 }
 return {policy,count,reused,discarded,conflicts};
}
function objectConflictFields(o,side,index){
 const kinds=[['address',t("Equipo o red")],...localizedOptions(portProtocols),['tcp-udp',t("TCP y UDP")],['protocol',t("Protocolo de red")],['icmpv6',t("Descubrimiento IPv6")],['address-group',t("Grupo IP")],['service-group',t("Grupo de servicios")]];
 return `<section class="stack import-object" data-import-side="${side}" data-import-index="${index}"><h3>${side==='existing'?t("Objeto existente"):t("Objeto del archivo")}</h3><label>ID<input value="${esc(o.id)}" readonly></label>${input('name',t("Nombre"),o.name,'text','required maxlength="80"')}${select('kind',t("Tipo"),kinds,o.kind)}${input('value',t("Valor"),o.value,'text','')}<label>${t("Miembros del grupo (IDs separadas por comas)")}<input name="members" value="${esc((o.members||[]).join(', '))}"></label>${input('tags',t("Tags"),(o.tags||[]).join(', '),'text','')}${select('icon',t("Icono"),localizedOptions(objectIcons),o.icon||'')}${select('color',t("Color"),localizedOptions(objectColors),o.color||'')}<label>${t("Comentario")}<textarea name="comment" maxlength="256">${esc(o.comment)}</textarea></label></section>`;
}
function renderObjectImportReview(review,result,refresh){
 const area=$('#objectImportReview');
 for(const conflict of result.conflicts)review.shown.add(conflict.index);
 area.innerHTML=[...review.shown].map(index=>{
  const entry=review.entries[index],o=entry.object;
  const conflict=result.conflicts.find(c=>c.index===index);
  const other=conflict?.other||review.existing.find(other=>other.id===o.id||other.name.toLowerCase()===o.name.toLowerCase());
  const existingIndex=other?review.existing.findIndex(item=>item.id===other.id):-1;
  const incomingIndex=other?review.entries.findIndex(item=>item!==entry&&item.object.id===other.id):-1;
  const sameId=review.existing.some(item=>item.id===o.id);
  const options=[['',sameId?t("Selecciona cuál conservar"):t("Conservar ambos (resuelve los nombres repetidos)")],['discard',t("Descartar el nuevo")]];
  if(sameId)options.push(['replace',t("Usar el importado para esta ID")]);
  return `<article class="stack import-conflict"><strong>${esc(conflict?.reason||t("Conflicto revisado"))}</strong><div class="split">${other?objectConflictFields(other,existingIndex!==-1?'existing':'incoming',existingIndex!==-1?existingIndex:incomingIndex):`<p>${t("Ya no hay un objeto en conflicto.")}</p>`}${objectConflictFields(o,'incoming',index)}</div><div data-import-decision="${index}">${select('decision',t("Decisión"),options,entry.decision)}</div>${sameId?`<small>${t("Al usar el importado, los grupos y las reglas que referencian esta ID pasarán a utilizar sus nuevos valores.")}</small>`:''}</article>`;
 }).join('');
 dlg.classList.toggle('import-review',review.shown.size>0);
 area.onchange=event=>{
  const decision=event.target.closest('[data-import-decision]');
  const card=event.target.closest('[data-import-side]');
  try{
   if(decision)review.entries[Number(decision.dataset.importDecision)].decision=event.target.value;
   else if(card){
    const o=card.dataset.importSide==='existing'?review.existing[Number(card.dataset.importIndex)]:review.entries[Number(card.dataset.importIndex)].object;
    const field=event.target.name;
    if(field==='members')o.members=event.target.value.split(',').map(id=>id.trim()).filter(Boolean);
    else if(field==='tags')o.tags=parseObjectTags(event.target.value);
    else if(['name','kind','value','icon','color','comment'].includes(field))o[field]=event.target.value;
   }
   refresh();
  }catch(error){$('#problem').textContent=error.message;dlg.querySelector('button.primary').disabled=true;}
 };
}
function importObjects(){
 if(!edit())return;
 let review;
 jsonImport(t("Importar Objetos"),`<p>${t("Solo se importarán objetos. Sus IDs y las referencias de los grupos se conservarán. Los objetos idénticos se reutilizarán.")}</p><p>${t("Si hay conflictos, compara y edita ambos objetos, elige cuál conservar o descarta el nuevo. Nada cambiará hasta confirmar la importación.")}</p>`,data=>prepareObjectImport(data,review),'objetos',{
  read(data){review=objectImportReview(data)},
  render(result,refresh){renderObjectImportReview(review,result,refresh)}
 });
}
function jsonImport(title,description,prepare,noun,review={}){
 let data;
 modal(title,`${description}${input('file',t("Archivo JSON"),'','file','required accept=".json,application/json"')}<p id="objectImportSummary" role="status"></p><div id="objectImportReview" class="stack"></div>`,t("Importar"),async()=>{
  if(!edit())throw Error(t("La política ya no se puede editar."));
  if(!data)throw Error(t("Selecciona un archivo JSON válido."));
  const {policy,count,conflicts,groups,groupScope}=prepare(data);
  if(conflicts?.length)throw Error(t("Resuelve los conflictos antes de importar."));
  const baseline=JSON.stringify(draft),form=dlg.querySelector('form');
  const controls=[...form.querySelectorAll('input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')];
  controls.forEach(control=>control.disabled=true);
  try{await api('preview',{policy})}finally{controls.forEach(control=>control.disabled=false)}
  if(!dlg.open||!form.isConnected)return;
  if(!edit())throw Error(t("La política ya no se puede editar."));
  if(JSON.stringify(draft)!==baseline)throw Error(t("El borrador ha cambiado durante la validación. Revisa la importación de nuevo."));
  draft=policy;changed();
  if(groups?.length)savePolicyGroups(groupScope,[...policyGroups(groupScope),...groups]);
  dlg.close();notice(groups?.length&&!count?t('Grupos importados: {0}.',groups.length):t(noun==='reglas'?"Reglas importadas: {0}. Pulsa «Guardar política» para conservar los cambios.":"Objetos importados: {0}. Pulsa «Guardar política» para conservar los cambios.",count));
 });
 const fileInput=dlg.querySelector('[name=file]'),submit=dlg.querySelector('button.primary');
 submit.disabled=true;
 const refresh=()=>{
  const result=prepare(data),pending=result.conflicts?.length||0;
  $('#problem').textContent='';
  $('#objectImportSummary').textContent=[
   t(noun==='reglas'?"Reglas para importar: {0}":"Objetos para importar: {0}",result.count),
   result.reused&&t("Ya existentes: {0}",result.reused),
   result.discarded&&t("Descartados: {0}",result.discarded),
   pending&&t("Conflictos pendientes: {0}",pending)
  ].filter(Boolean).join(' · ');
  review.render?.(result,()=>{try{refresh()}catch(error){notice(error.message);submit.disabled=true}});
  submit.disabled=pending>0;
 };
 fileInput.onchange=async()=>{
  data=undefined;submit.disabled=true;$('#problem').textContent='';$('#objectImportSummary').textContent='';$('#objectImportReview').innerHTML='';dlg.classList.remove('import-review');
  const file=fileInput.files[0];if(!file)return;
  try{
   if(file.size>5*1024*1024)throw Error(t("El archivo supera el límite de 5 MB."));
   let parsed;try{parsed=JSON.parse(await file.text())}catch{throw Error(t("No se pudo leer el archivo JSON."));}
   if(fileInput.files[0]!==file||!fileInput.isConnected)return;
   review.read?.(parsed);data=parsed;refresh();
  }catch(error){if(fileInput.files[0]===file&&fileInput.isConnected)notice(error.message)}
 };
}

function modal(title,body,save,submit,extraAction=''){
 dlg.classList.remove('import-review','pending-policy-dialog');
 dlg.innerHTML=`<form class="stack"><div class="row"><h2>${esc(title)}</h2>${mini('close','close',t("Cerrar"))}</div>${body}<p id="problem" role="alert" class="red"></p><div class="actions">${extraAction}${button('close',save?t("Cancelar"):t("Cerrar"))}${save?`<button class="primary">${esc(save)}</button>`:''}</div></form>`;
 dlg.showModal();
 dlg.querySelector('form').onsubmit=async e=>{
  e.preventDefault();if(!submit)return;
  const f=e.currentTarget,buttons=f.querySelectorAll('.actions button:not(:disabled)');
  for(const b of buttons)b.disabled=true;
  try{await submit(Object.fromEntries(new FormData(f)));if(f.isConnected)dlg.close()}catch(e){notice(e.message)}finally{for(const b of buttons)b.disabled=false}
 };
}
function editObject(i){
 const item=draft.objects[i]||{id:newId()};
 const fields=
 select('objectType',t("Tipo de objeto"),[
  ['address',t("Equipo o red")],['service','Servicio (puerto)'],
  ['address-group',t("Grupo IP")],['service-group',t("Grupo de servicios")]
 ],isGroup(item)?item.kind:isPortService(item)?'service':'address')+
 `<div id="objectProtocol">${select('protocol',t("Protocolo"),[...localizedOptions(portProtocols),['tcp-udp',t("TCP y UDP")]],item.kind||'tcp')}</div>`+
 `<div class="wide" id="objectValue"><label id="objectValueLabel">${t("Dirección IP o red")}<input name="value" value="${esc(item.value)}" required aria-describedby="objectHelp"></label><small id="objectHelp" class="field-help"></small></div>`+
 `<div class="wide" id="objectMembers"><label>${t("Miembros del grupo")}</label>${search('groupMembers',t("Buscar por nombre, dirección o Tags…"))}<small id=memberSearchStatus role=status></small><div id="groupMembers" class="group-members">${draft.objects.filter(o=>o.id!==item.id&&(isAddress(o)||isPortService(o))).map(o=>`<label class="flex" data-member-kind="${isAddress(o)?'address-group':'service-group'}"><input type="checkbox" name="member" value="${esc(o.id)}" ${item.members?.includes(o.id)?'checked':''}>${objectIcon(o)}<span>${esc(o.name)}<small>${esc(objectType(o))} · ${esc(objectSummary(o))}</small>${objectTags(o)}${objectTags(o)}</span></label>`).join('')}</div><small>${t("Puedes dejar el grupo vacío y añadir miembros después (máximo 128). Los grupos IP deben usar la misma familia (IPv4 o IPv6). Los grupos de servicios admiten puertos TCP, UDP, SCTP y DCCP.")}</small></div>`+
 `<div class="wide" id="assignGroups"><details><summary>${t("Asignar a grupos")}</summary>${search('assignGroupList',t("Buscar grupos por nombre o Tags…"))}<small id=parentSearchStatus role=status></small><div id="assignGroupList" class="group-members">${draft.objects.filter(o=>isGroup(o)&&o.id!==item.id).map(o=>`<label class="flex" data-parent-kind="${o.kind}"><input type="checkbox" name="parentGroup" value="${esc(o.id)}" ${o.members?.includes(item.id)?'checked':''}><span>${esc(o.name)}<small>${esc(objectSummary(o))}</small>${objectTags(o)}</span></label>`).join('')||`<small>${t("No hay grupos creados. Puedes crearlos después.")}</small>`}</div></details></div>`+
 `<div class="flex"><span id="objectIconPreview" class="object-icon-preview"></span>${select('icon',t("Icono"),localizedOptions(objectIcons),item.icon||'')}</div>`+
 select('color',t("Color del icono"),localizedOptions(objectColors),item.color||'');
 const deleteAction=i!==undefined&&edit()?button('deleteObject:'+i,t("Eliminar objeto"),'trash','danger'):'';
 modal(i===undefined?t("Crear objeto"):t("Editar objeto"),`<div class="formgrid">${input('name',t("Nombre"),item.name)}${fields}<div class="wide">${input('tags',t("Tags"),(item.tags||[]).join(', '),'text',`aria-describedby="objectTagsHelp" placeholder="${esc(t("Ejemplo: producción, oficina, servidores"))}"`)}<small id="objectTagsHelp" class="field-help">${t("Separa las Tags con comas. Máximo 32 Tags de 40 caracteres cada una.")}</small></div><label class="wide">${t("Comentario")}<textarea name="comment" maxlength="256">${esc(item.comment)}</textarea></label></div>`,edit()?t("Guardar"):null,async data=>{
  if(!edit())return;
  const copy=structuredClone(draft);
  data.tags=parseObjectTags(data.tags);
  if(!data.tags.length)delete data.tags;
  data.kind=data.objectType==='service'?data.protocol:data.objectType;
  if(isGroup(data)){
   data.members=[...dlg.querySelectorAll('[name=member]:checked:not(:disabled)')].map(input=>input.value);
   data.value='';
  }
  delete data.objectType;delete data.protocol;delete data.member;delete data.parentGroup;
  if(!data.icon)delete data.icon;
  if(!data.color)delete data.color;
  if(copy.objects.some(o=>o.id!==item.id&&o.name.toLocaleLowerCase()===data.name.toLocaleLowerCase()))throw Error(t("Ya existe un objeto con ese nombre. Escribe otro nombre."));
  const record={...data,id:item.id};
  if(i===undefined)copy.objects.push(record);else copy.objects[i]=record;
  for(const checkbox of dlg.querySelectorAll('[name=parentGroup]:not(:disabled)')){
   const group=copy.objects.find(o=>o.id===checkbox.value);
   group.members=(group.members||[]).filter(id=>id!==item.id);
   if(checkbox.checked)group.members.push(item.id);
  }
  await api('preview',{policy:copy});draft=copy;changed()
 },deleteAction);
 const type=dlg.querySelector('[name=objectType]'),protocol=$('#objectProtocol'),value=dlg.querySelector('[name=value]');
 const shape=dlg.querySelector('[name=icon]'),color=dlg.querySelector('[name=color]');
 function updateIcon(){
  $('#objectIconPreview').innerHTML=objectIcon({kind:type.value,icon:shape.value,color:color.value});
 }
 const normalizeSearch=text=>String(text).normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
 function filterChoices(selector,input,status,compatible){
  const query=normalizeSearch(input.value);
  let available=0,visible=0;
  for(const row of dlg.querySelectorAll(selector)){
   const allowed=compatible(row);
   const checkbox=row.querySelector('input');
   checkbox.disabled=!allowed||!edit();
   row.hidden=!allowed||!normalizeSearch(row.textContent).includes(query);
   if(allowed)available++;
   if(!row.hidden)visible++;
  }
  status.textContent=!available?t("No hay elementos compatibles. Puedes crearlos después."):!visible?t("Sin coincidencias."):'';
 }
 function filterMembers(){
  filterChoices('[data-member-kind]',dlg.querySelector('[data-filter=groupMembers], [data-object-search=groupMembers]'),$('#memberSearchStatus'),row=>row.dataset.memberKind===type.value);
 }
 function filterParents(){
  const kind=type.value==='service'||type.value==='service-group'?'service-group':'address-group';
  filterChoices('[data-parent-kind]',dlg.querySelector('[data-filter=assignGroupList], [data-object-search=assignGroupList]'),$('#parentSearchStatus'),row=>row.dataset.parentKind===kind);
 }
 function updateObjectType(){
  const service=type.value==='service',group=type.value.endsWith('-group');protocol.hidden=!service;
  $('#objectValue').hidden=group;value.disabled=group||!edit();value.required=!group;
  $('#objectMembers').hidden=!group;
  $('#objectValueLabel').firstChild.textContent=service?t("Puerto o rango de puertos"):t("Dirección IP o red");
  $('#objectHelp').textContent=service?t("Escribe un puerto (80) o un rango (8000-8080)."):t("Para un equipo, escribe una IP como 192.168.100.20. Para una red, usa 192.168.100.0/24. Para varias IP, sepáralas con comas. No escribas http:// ni el puerto aquí.");
  value.placeholder=service?t("Ejemplo: 80 o 8000-8080"):t("Ejemplo: 192.168.100.20");
  filterParents();
  filterMembers();updateIcon();
 }
 shape.onchange=color.onchange=updateIcon;
 for(const [key,filter] of [['groupMembers',filterMembers],['assignGroupList',filterParents]]){
  const searchInput=dlg.querySelector(`[data-filter=${key}]`);
  searchInput.removeAttribute('data-filter');
  searchInput.addEventListener('input',filter);
  searchInput.addEventListener('search',filter);
  searchInput.addEventListener('keydown',event=>{if(event.key==='Enter')event.preventDefault()});
  searchInput.dataset.objectSearch=key;
 }
 type.onchange=updateObjectType;updateObjectType();
 if(!edit())dlg.querySelectorAll('input,select,textarea').forEach(field=>field.disabled=true);
}
function operandField(name,label,operand,editable){
 const service=name==='service';
 const reference=typeof operand==='string'?operand:'';
 const examples=service?t("Ejemplo: 443 o 5000-5010"):t("Ejemplo: 192.0.2.10 o 192.0.2.0/24");
 const field=`<div class="operand-field${service?' service-port':''}" ${service?'':'data-operand="'+name+'"'}>
  <label for="rule-${name}">${service?t("Puerto"):label}</label>
  <div class="operand-control">
   <input id="rule-${name}" name="${name}" value="${esc(service&&typeof operand==='object'&&operand?.kind==='protocol'?'':operandText(operand))}" data-reference="${esc(reference)}"
   placeholder="${esc(t("Any o None"))}" maxlength="2048" autocomplete="off" aria-describedby="hint-${name}">
   ${service?'':`<button type="button" class="bare" data-picker aria-controls="picker-${name}" aria-expanded="false"
    aria-label="${esc(t("Elegir {0} en Explorer",label.toLocaleLowerCase(locale)))}" title="${esc(t("Elegir en Explorer"))}">${icon('plus')}</button>`}
  </div>
  ${!service?`<div class="operand-selections" data-selections="${name}"></div>`:''}
  <small id="hint-${name}" ${editable?'':'hidden'}>${examples}</small>
  <div class="object-picker panel" id="picker-${name}" hidden>
   <div class="picker-heading"><strong>${t("Explorer")}</strong><input type="search" placeholder="${esc(t("Buscar por nombre, valor o Tags…"))}" aria-label="${esc(t("Buscar objetos para {0}",label.toLocaleLowerCase(locale)))}"></div>
   <div class="picker-results"></div>
   <p class="muted picker-empty" role="status" hidden></p>
  </div>
 </div>`;
 if(service)return `<div class="service-field" data-operand="service">
  <div class="service-port">${field}</div>
  <div class="service-protocols"><label>${t("Protocolos")}</label><details class="protocol-select"><summary class="protocol-toggle">TCP</summary><div class="protocol-menu"><small class="protocol-heading">${t("Con puerto")}</small>${portProtocols.map(([proto,label])=>`<label class="ct-option"><input type="checkbox" name="protocol" value="${proto}"><span>${t(label)}</span></label>`).join('')}<small class="protocol-heading">${t("Sin puerto")}</small>${networkProtocols.map(([proto,label])=>`<label class="ct-option"><input type="checkbox" name="protocol" value="${proto}"><span>${t(label)}</span></label>`).join('')}</div></details></div>
  <button type="button" class="bare service-picker" data-picker aria-controls="picker-service" aria-expanded="false" aria-label="${esc(t("Elegir {0} en Explorer",t("Puerto").toLocaleLowerCase(locale)))}" title="${esc(t("Elegir en Explorer"))}">${icon('plus')}</button>
 </div>`;
 return field;
}
function readOperand(field){
 if(field.dataset.multiple)return JSON.parse(field.dataset.multiple);
 if(field.dataset.reference)return field.dataset.reference;
 const value=field.value.trim();
 if(!value||['any','none'].includes(value.toLowerCase()))return '';
 if(field.name!=='service')return {kind:'address',value};
 if(value.toLowerCase()==='icmpv6 neighbor-discovery')return {kind:'icmpv6',value:'neighbor-discovery'};
 const service=value.match(/^(tcp|udp|sctp|dccp)\s+(.+)$/i);
 if(service)return {kind:service[1].toLowerCase(),value:service[2]};
 return {kind:'multi',value};
}
function closePicker(form,focus=false){
 const toggle=form.querySelector('[data-picker][aria-expanded="true"]');
 if(!toggle)return;
 document.getElementById(toggle.getAttribute('aria-controls')).hidden=true;
 toggle.setAttribute('aria-expanded','false');
 if(focus)toggle.focus();
}
function editRule(i){
 if(ruleEditor){
  if(ruleEditor.dataset.policyTab!==tab){
   tab=ruleEditor.dataset.policyTab;
   policy();
  }
  ruleEditor.querySelector(edit()?'[name=name]':'[data-op=closeRule]').focus();
  return;
 }
 const natEditor=tab==='nat';
 const item=draft.rules[i]||{id:newId(),enabled:true,counter:true,chain:natEditor?'prerouting':'input'};
 const editorHooks=Object.keys(natEditor?natActions:chainInfo);
 const actionsForChain=natEditor?chain=>natActions[chain]:filterActions;
 const editorActions=actionsForChain(item.chain);
 const editable=edit()&&!managedWebRule(item);
 const existingGroup=policyGroups(tab).find(group=>group.hook===item.chain&&group.ruleIds.includes(item.id));
 if(i===undefined&&!editable)return;
 const form=document.createElement('form');
 form.className='panel rule-editor';
 form.dataset.ruleId=i===undefined?'':item.id;
 form.dataset.policyTab=tab;
 form.setAttribute('aria-labelledby','rule-editor-title');
 form.innerHTML=`<div class="row bar"><h3 id="rule-editor-title">${i===undefined?t("Nueva regla"):editable?t("Editar regla"):t("Detalles de la regla")}</h3>
 ${mini('closeRule','close',t("Cerrar editor"))}</div>
 <fieldset class="rule-fields pad" ${editable?'':'disabled'}>
  <div class="rule-grid">
   ${input('name',t("Nombre"),item.name,'text','required maxlength="80"')}
   <label>${t("Cadena")}<div class="ct-control chain-control"><select name="chain" class="chain-value" tabindex="-1" aria-hidden="true">${editorHooks.map(key=>`<option value="${key}" ${item.chain===key?'selected':''}>${key}</option>`).join('')}</select><button type="button" class="ct-toggle chain-toggle" aria-expanded="false"></button><div class="ct-menu chain-menu" hidden>${editorHooks.map(key=>[key,chainInfo[key]]).map(([key,description])=>`<button type="button" class="chain-option ct-option" data-chain="${key}"><span class="ct-option-name">${key}</span><small class="ct-option-description">${t(description)}</small></button>`).join('')}</div></div></label>
   <div class="policy-group-field"><label id="rule-group-label">${t('Grupo')}</label><input type="hidden" name="viewGroup" value="${esc(existingGroup?.id||'')}"><button type="button" class="policy-group-trigger" aria-haspopup="listbox" aria-expanded="false">${esc(existingGroup?.name||t('Sin grupo'))}</button><div class="policy-group-menu" hidden><input type="search" data-rule-group-search placeholder="${esc(t('Buscar grupos…'))}" aria-label="${esc(t('Buscar grupos…'))}"><div class="policy-group-options" role="listbox" aria-labelledby="rule-group-label"></div></div></div>
   ${item.family?`<label>${t("Familia IP")}<input value="${item.family==='ip'?'IPv4':'IPv6'}" readonly></label>`:''}
   ${select('action',t("Acción"),editorActions,item.action??editorActions[0])}
   ${operandField('src',t("Origen"),item.src,editable)}
   ${operandField('dst',t("Destino"),item.dst,editable)}
   ${operandField('service',t("Puerto"),item.service,editable)}
   <div class="tcp-flags-field" hidden><label>${t("Flags")}</label><details class="protocol-select tcp-flags-select"><summary class="protocol-toggle">None</summary><div class="protocol-menu">${tcpFlags.map(([flag,description])=>`<label class="ct-option"><input type="checkbox" name="tcpFlag" value="${flag}" ${item.tcp_flags?.includes(flag)?'checked':''}><span>${flag.toUpperCase()} · ${t(description)}</span></label>`).join('')}</div></details><small>${t("Combinación exacta; sin selección no se filtran flags.")}</small></div>
   ${['input','output'].map(name=>`<div class="interface-field" data-interface="${name}"><label>${name==='input'?t("Interfaz de entrada"):t("Interfaz de salida")}</label><input type="hidden" name="${name}" value="${esc(item[name]||'')}"><details class="protocol-select"><summary class="protocol-toggle">Any</summary><div class="protocol-menu"></div></details></div>`).join('')}
   <label class="ct-field">${t("Estado de conexión")}<div class="ct-control"><button type="button" class="ct-toggle" aria-expanded="false">Any</button><div class="ct-menu" hidden>${[['Any',t("Sin filtrar por estado")],['None',t("Sin estado de seguimiento")],['new',t("Conexión nueva")],['established,related',t("Conexión establecida o relacionada")],['established',t("Conexión ya establecida")],['related',t("Tráfico relacionado con otra conexión")],['invalid',t("Paquete no válido")],['untracked',t("Sin seguimiento de conexión")]].map(([ct,description])=>`<label class="ct-option"><input type="checkbox" name="${ct==='Any'?'ctAny':ct==='None'?'ctNone':'ct'}" ${ct!=='Any'&&ct!=='None'?`value="${ct}"`:''} ${ct==='Any'&&!item.ct?'checked':''} ${ct!=='Any'&&ct!=='None'&&item.ct?.split(',').includes(ct)?'checked':''}><span class="ct-option-name">${ct}</span><small class="ct-option-description">${t(description)}</small></label>`).join('')}</div></div></label>
   <div class="wide" data-nat-target><label><span></span><input type="text" name="target" value="${esc(item.target||'')}"></label><small hidden>${t("Déjalo vacío para conservar el puerto original. Para cambiarlo, selecciona un servicio de un solo protocolo de transporte o usa flags TCP.")}</small></div>
   <div class="wide flex rule-flags">${['saddr','daddr','dport'].map((f,j)=>`<label class="flex"><input type="checkbox" name="${f}" ${item.negate?.includes(f)?'checked':''}>${t("Negar")} ${['origen','destino','servicio'][j]}</label>`).join('')}
   ${['enabled','log','counter'].map((key,j)=>`<label class="flex"><input type="checkbox" name="${key}" ${item[key]?'checked':''}>${['Habilitada',t("Registrar en el journal"),t("Aciertos")][j]}</label>`).join('')}</div>
   <label class="wide">${t("Comentario")}<textarea name="comment" maxlength="256">${esc(item.comment)}</textarea></label>
  </div>
  ${editable?`<div class="rule-problem red" role="alert" hidden><span class="problem-message"></span></div><div class="rule-fixes"><span>${t("Rellenar rápidamente:")}</span><div class="problem-fixes">${['src','dst'].map(field=>`<span class="problem-fix-group"><span>${field==='src'?t("Origen"):t("Destino")}</span><button type="button" class="problem-fix problem-fix-any" data-fix-field="${field}" data-fix-value="Any">${t("Usar Any")}</button><button type="button" class="problem-fix" data-fix-field="${field}" data-fix-value="None">${t("Usar None")}</button></span>`).join('')}</div></div><div class="actions">${button('closeRule',t("Cancelar"))}<button class="primary">${t("Guardar")}</button></div>`:''}
 </fieldset>`;
 ruleEditor=form;
 $('#rule-editor-slot').append(form);
 const interfaceStatus=document.createElement('small');
 interfaceStatus.setAttribute('role','status');
 form.querySelector('[data-interface]').append(interfaceStatus);
 let interfacesLoading=false,interfaceNames=[];
 function renderInterfaces(){
  for(const name of ['input','output']){
   const field=form.elements[name],group=form.querySelector(`[data-interface="${name}"]`);
   const selected=field.value.split(',').filter(Boolean),menu=group.querySelector('.protocol-menu');
   group.querySelector('summary').textContent=selected.join(', ')||'Any';
   const names=[...new Set([...interfaceNames,...selected])];
   menu.innerHTML=[['','Any'],['None','None'],...names.map(value=>[value,value+(interfaceNames.includes(value)?'':" "+t("(no disponible)"))])].map(([value,label])=>`<label class="ct-option"><input type="checkbox" value="${esc(value)}" ${value===''?!selected.length?'checked':'':selected.includes(value)?'checked':''} ${field.readOnly?'disabled':''}><span>${esc(label)}</span></label>`).join('');
   group.querySelector('summary').setAttribute('aria-disabled',String(field.readOnly));
  }
 }
 async function refreshInterfaces(){
  if(interfacesLoading||ruleEditor!==form||!form.isConnected)return;
  interfacesLoading=true;
  try{
   const result=await api('interfaces');
   if(ruleEditor!==form)return;
   if(!Array.isArray(result.interfaces))throw Error(t("Respuesta inválida"));
   interfaceNames=result.interfaces;
   renderInterfaces();
   interfaceStatus.textContent='';
  }catch(error){
   if(ruleEditor===form)interfaceStatus.textContent=t("No se pudo actualizar la lista de interfaces. Vuelve a abrir el selector para reintentar.");
  }finally{interfacesLoading=false}
 }
 for(const name of ['input','output']){
  const field=form.elements[name],group=form.querySelector(`[data-interface="${name}"]`),details=group.querySelector('details');
  details.addEventListener('toggle',()=>{if(details.open)refreshInterfaces()});
  group.addEventListener('change',event=>{
   const option=event.target;
   if(option.type!=='checkbox'||field.readOnly)return;
   if(!option.value||option.value==='None')field.value='';
   else{
    const values=new Set(field.value.split(',').filter(Boolean));
    if(option.checked)values.add(option.value);else values.delete(option.value);
    field.value=[...values].join(',');
   }
   renderInterfaces();
  });
 }
 renderInterfaces();
 refreshInterfaces();
 const {chain,action:act,target}=form.elements;
 const groupValue=form.elements.viewGroup,groupField=form.querySelector('.policy-group-field');
 const groupTrigger=groupField.querySelector('.policy-group-trigger'),groupMenu=groupField.querySelector('.policy-group-menu');
 const groupSearch=groupField.querySelector('[data-rule-group-search]'),groupOptions=groupField.querySelector('.policy-group-options');
 let selectedGroupId=existingGroup?.id||'';
 function updateRuleGroups(){
  const query=groupSearch.value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
  const available=policyGroups(tab).filter(group=>group.hook===chain.value);
  if(!available.some(group=>group.id===selectedGroupId))selectedGroupId='';
  const chosen=available.find(group=>group.id===selectedGroupId);
  groupValue.value=selectedGroupId;
  groupTrigger.textContent=chosen?.name||t('Sin grupo');
  groupTrigger.setAttribute('aria-label',`${t('Grupo')}: ${groupTrigger.textContent}`);
  groupOptions.innerHTML=`<button type="button" class="policy-group-option ${selectedGroupId?'':'selected'}" role="option" aria-selected="${!selectedGroupId}" data-view-group="">${t('Sin grupo')}</button>`+available.filter(group=>!query||group.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes(query)).map(group=>`<button type="button" class="policy-group-option ${group.id===selectedGroupId?'selected':''}" role="option" aria-selected="${group.id===selectedGroupId}" data-view-group="${group.id}">${esc(group.name)}</button>`).join('');
 }
 function closeRuleGroup(){groupMenu.hidden=true;groupTrigger.setAttribute('aria-expanded','false')}
 groupTrigger.onclick=()=>{groupMenu.hidden=!groupMenu.hidden;groupTrigger.setAttribute('aria-expanded',String(!groupMenu.hidden));if(!groupMenu.hidden){groupSearch.value='';updateRuleGroups();groupSearch.focus()}};
 groupSearch.oninput=updateRuleGroups;
 groupOptions.onclick=e=>{const option=e.target.closest('[data-view-group]');if(!option)return;selectedGroupId=option.dataset.viewGroup;updateRuleGroups();closeRuleGroup();groupTrigger.focus()};
 const closeGroupOutside=e=>{if(!form.isConnected){document.removeEventListener('click',closeGroupOutside);return}if(!groupField.contains(e.target))closeRuleGroup()};
 document.addEventListener('click',closeGroupOutside);
 updateRuleGroups();
 const targetGroup=target.closest('[data-nat-target]');
 const targetKind=action=>action==='redirect'?'port':['dnat','snat'].includes(action)?'address':'';
 let previousTargetKind=targetKind(act.value);
 const flagsField=form.querySelector('.tcp-flags-field'),flagsSelect=flagsField.querySelector('details'),flagOptions=[...flagsField.querySelectorAll('input')];
 function updateFlagSummary(){
  flagsField.querySelector('summary').textContent=flagOptions.filter(input=>input.checked).map(input=>input.value.toUpperCase()).join(', ')||'None';
  flagOptions.forEach(input=>input.closest('label').classList.toggle('selected',input.checked));
 }
 function tcpOnly(object,seen=new Set()){
  if(!object||seen.has(object.id))return false;
  if(object.kind==='tcp')return true;
  if(object.kind!=='service-group'||!object.members?.length)return false;
  const next=new Set(seen);next.add(object.id);
  return object.members.every(id=>tcpOnly(draft.objects.find(o=>o.id===id),next));
 }
 function updateFlags(){
  const field=form.elements.service,reference=draft.objects.find(o=>o.id===field.dataset.reference);
  const protocols=[...form.querySelectorAll('.protocol-menu [name="protocol"]:checked')];
  const available=reference?tcpOnly(reference):protocols.length===1&&protocols[0].value==='tcp';
  flagsField.hidden=!available;
  flagOptions.forEach(input=>{input.disabled=!available;if(!available)input.checked=false;});
  if(!available)flagsSelect.open=false;
  updateFlagSummary();
 }
 flagOptions.forEach(input=>input.onchange=updateFlagSummary);
 form.addEventListener('click',e=>{if(!flagsField.contains(e.target))flagsSelect.open=false;});
 const chainToggle=form.querySelector('.chain-toggle'),chainMenu=form.querySelector('.chain-menu');
 function updateChain(){chainToggle.innerHTML=`<span>${chain.value}</span><small class="ct-option-description">${t(chainInfo[chain.value])}</small>`;chainMenu.querySelectorAll('.chain-option').forEach(option=>option.classList.toggle('selected',option.dataset.chain===chain.value));}
 chainToggle.onclick=()=>{chainMenu.hidden=!chainMenu.hidden;chainToggle.setAttribute('aria-expanded',String(!chainMenu.hidden));};
 chainMenu.onclick=e=>{const option=e.target.closest('[data-chain]');if(!option)return;chain.value=option.dataset.chain;chain.dispatchEvent(new Event('change',{bubbles:true}));updateChain();chainMenu.hidden=true;chainToggle.setAttribute('aria-expanded','false');};
 updateChain();
 const ctField=form.querySelector('.ct-field');
 const ctAny=form.elements.ctAny,ctNone=form.elements.ctNone,ctOptions=[...ctField.querySelectorAll('[name="ct"]')],ctToggle=ctField.querySelector('.ct-toggle'),ctMenu=ctField.querySelector('.ct-menu');
 function updateCt(event){const changed=event?.target;if(changed===ctAny&&ctAny.checked){ctNone.checked=false;ctOptions.forEach(option=>option.checked=false);}else if(changed===ctNone&&ctNone.checked){ctAny.checked=false;ctOptions.forEach(option=>option.checked=false);}else if(changed&&ctOptions.includes(changed)&&changed.checked){ctAny.checked=false;ctNone.checked=false;}else if(!ctAny.checked&&!ctNone.checked&&!ctOptions.some(option=>option.checked)){ctNone.checked=true;}ctToggle.textContent=ctAny.checked?'Any':ctNone.checked?'None':ctOptions.filter(o=>o.checked).map(o=>o.value).join(', ')||'None';ctMenu.querySelectorAll('.ct-option').forEach(label=>label.classList.toggle('selected',label.querySelector('input').checked));}
 ctToggle.onclick=()=>{ctMenu.hidden=!ctMenu.hidden;ctToggle.setAttribute('aria-expanded',String(!ctMenu.hidden));};
 ctMenu.onclick=e=>e.stopPropagation();
 const closeCtMenu=e=>{if(!form.contains(e.target)){ctMenu.hidden=true;ctToggle.setAttribute('aria-expanded','false');document.removeEventListener('click',closeCtMenu);}};
 document.addEventListener('click',closeCtMenu);
 [ctAny,ctNone,...ctOptions].forEach(option=>option.onchange=updateCt);updateCt();
 function updateAction(){
  const kind=targetKind(act.value);
  if(kind!==previousTargetKind)target.value='';
  previousTargetKind=kind;
  targetGroup.hidden=!kind;
  targetGroup.querySelector('span').textContent=kind==='port'?t("Puerto local (opcional)"):t("Dirección de traducción");
  targetGroup.querySelector('small').hidden=kind!=='port';
  target.placeholder=kind==='port'?t("Ejemplo: 8080"):'';
  for(const [field,unavailable] of [[form.elements.input,['output','postrouting'].includes(chain.value)],[form.elements.output,['input','prerouting'].includes(chain.value)]]){field.readOnly=unavailable;if(unavailable){field.value='';form.querySelector(`[data-interface="${field.name}"] details`).open=false;}}
  renderInterfaces();
 }
 chain.onchange=()=>{
  const current=act.value;
  const actions=actionsForChain(chain.value);
  act.replaceChildren(...actions.map(action=>new Option(action,action)));
  act.value=actions.includes(current)?current:actions[0];
  updateAction();
  updateRuleGroups();
 };
 act.onchange=updateAction;
 updateAction();

 for(const group of form.querySelectorAll('[data-operand]')){
  const field=form.elements[group.dataset.operand],toggle=group.querySelector('[data-picker]');
  const picker=group.querySelector('.object-picker'),search=picker.querySelector('input');
  const results=picker.querySelector('.picker-results'),message=picker.querySelector('.picker-empty');
  let selections=field.name!=='service'?(Array.isArray(item[field.name])?[...item[field.name]]:item[field.name]?[item[field.name]]:[]):[];
  const chips=group.querySelector('[data-selections]');
  function showSelections(){
   if(!chips)return;
   field.dataset.multiple=selections.length?JSON.stringify(selections):'';
   field.dataset.reference='';field.value='';
   chips.innerHTML=selections.map((value,index)=>`<button type="button" data-remove-selection="${index}" aria-label="${esc(t("Quitar {0}",operandText(value)))}">${esc(operandText(value))} ×</button>`).join('');
  }
  if(Array.isArray(item[field.name]))showSelections();
  if(chips)chips.onclick=e=>{
   const button=e.target.closest('[data-remove-selection]');
   if(button&&editable){selections.splice(Number(button.dataset.removeSelection),1);showSelections();}
  };
  field.oninput=()=>{field.dataset.reference='';if(field.name==='service')updateFlags();if(chips){selections=[];field.dataset.multiple='';chips.innerHTML='';}};
  function filterObjects(){
   const query=search.value.trim().toLowerCase();
   for(const option of results.children)option.hidden=!option.textContent.toLowerCase().includes(query);
   message.textContent=results.children.length?t("Sin coincidencias."):t("Sin objetos compatibles.");
   message.hidden=!!results.querySelector('button:not([hidden])');
  }
  search.oninput=filterObjects;
  toggle.onclick=()=>{
   const wasOpen=!picker.hidden;
   closePicker(form);
   if(wasOpen)return;
   const objects=draft.objects.filter(o=>(!isAddress(o))===(field.name==='service'));
   results.innerHTML=objects.map(o=>`<button type="button" class="object" data-reference="${esc(o.id)}" title="${esc(o.name+' · '+objectSummary(o))}">${objectIcon(o)}<span>${esc(o.name)}<small>${esc(objectSummary(o))}</small>${objectTags(o)}</span></button>`).join('');
   search.value='';
   filterObjects();
   picker.hidden=false;
   toggle.setAttribute('aria-expanded','true');
   search.focus();
  };
  results.onclick=e=>{
   const option=e.target.closest('button');
   if(!option)return;
   if(chips){
    if(!selections.includes(option.dataset.reference))selections.push(option.dataset.reference);
    showSelections();search.focus();return;
   }
   field.dataset.reference=option.dataset.reference;
   field.value=operandText(field.dataset.reference);
   if(field.name==='service'){
    const kind=draft.objects.find(object=>object.id===field.dataset.reference)?.kind;
    group.querySelectorAll('.protocol-menu input').forEach(input=>input.checked=kind==='tcp-udp'?['tcp','udp'].includes(input.value):input.value===kind);
    if(kind!=='service-group')group.querySelector('.protocol-menu input')?.dispatchEvent(new Event('change'));
    else{group.querySelector('.protocol-toggle').textContent=t("Según grupo");field.disabled=false;toggle.disabled=false;}
   }
   updateFlags();
   closePicker(form);
   field.focus();
  };
  if(field.name==='service'){
   const protocols=[...group.querySelectorAll('.protocol-menu input')],protocolSelect=group.querySelector('.protocol-select'),protocolToggle=group.querySelector('.protocol-toggle'),protocolMenu=group.querySelector('.protocol-menu');
   const current=typeof item.service==='string'?draft.objects.find(object=>object.id===item.service)?.kind: item.service?.kind==='protocol'?item.service.value:item.service?.kind;
   protocols.forEach(input=>input.checked=current==='tcp-udp'?['tcp','udp'].includes(input.value):input.value===(current||'tcp'));
   const updateProtocols=()=>{
    const selected=protocols.filter(input=>input.checked).map(input=>input.value);
    protocolToggle.textContent=draft.objects.find(o=>o.id===field.dataset.reference)?.kind==='service-group'?t("Según grupo"):selected.map(value=>protocolLabels[value]).join(', ')||t("Protocolo");
    protocolMenu.querySelectorAll('.ct-option').forEach(label=>label.classList.toggle('selected',label.querySelector('input').checked));
    const withoutPort=selected.some(value=>networkProtocols.some(([key])=>key===value));
    if(withoutPort){field.value='';field.dataset.reference='';}
    field.disabled=withoutPort;
    toggle.disabled=withoutPort;
    field.placeholder=withoutPort?t("No usa puertos"):t("Any o None");
    updateFlags();
   };
   protocols.forEach(input=>input.onchange=()=>{
    const reference=draft.objects.find(o=>o.id===field.dataset.reference);
    if(reference){field.dataset.reference='';field.value=reference.kind==='service-group'?'':reference.value;}
    if(input.checked){
     const pair=['tcp','udp'].includes(input.value);
     protocols.forEach(other=>{if(other!==input&&(!pair||!['tcp','udp'].includes(other.value)))other.checked=false;});
    }
    updateProtocols();
   });
   updateProtocols();
   const closeProtocols=e=>{if(!group.contains(e.target))protocolSelect.open=false;};
   document.addEventListener('click',closeProtocols);
  }
 }
 form.querySelector(editable?'[name=name]':'[data-op=closeRule]').focus();
 if(!editable)return;
 const fields=form.querySelector('fieldset'),problem=form.querySelector('[role=alert]'),problemMessage=problem.querySelector('.problem-message'),problemFixes=form.querySelector('.problem-fixes');
 form.onclick=e=>{
  const fix=e.target.closest('[data-fix-field]');
  if(!fix)return;
  const field=form.elements[fix.dataset.fixField];
  field.value=fix.dataset.fixValue;
  field.dataset.reference='';
  if(problemMessage.textContent)problem.hidden=true;
  field.focus();
 };
 form.onsubmit=async e=>{
  e.preventDefault();
  if(fields.disabled||!edit())return;
  closePicker(form);
  problem.hidden=true;
  const snapshot=JSON.stringify(draft);
  try{
   const data=Object.fromEntries(new FormData(form));
   const groupChoice=data.viewGroup;delete data.viewGroup;
   for(const key of ['input','output']){const value=data[key].trim();data[key]=['any','none'].includes(value.toLowerCase())?'':value;}
   data.ct=ctAny.checked||ctNone.checked?'':ctOptions.filter(option=>option.checked).map(option=>option.value).join(',');
   delete data.ctAny;delete data.ctNone;delete data.protocol;delete data.tcpFlag;
   data.tcp_flags=flagsField.hidden?[]:flagOptions.filter(input=>input.checked).map(input=>input.value);
   for(const key of ['src','dst'])data[key]=readOperand(form.elements[key]);
   const serviceField=form.elements.service,serviceGroup=serviceField.closest('[data-operand]');
   const serviceProtocols=[...serviceGroup.querySelectorAll('.protocol-menu input:checked')].map(input=>input.value);
   let service;
   if(serviceProtocols.some(value=>networkProtocols.some(([key])=>key===value))){
    service={kind:'protocol',value:serviceProtocols[0]};
   }else{
    service=readOperand(serviceField);
    if(service&&typeof service==='object'&&['multi','tcp','udp','tcp-udp','sctp','dccp'].includes(service.kind)){
     if(!serviceProtocols.length)throw Error(t("Selecciona un protocolo para el puerto."));
     service={kind:serviceProtocols.length===2?'tcp-udp':serviceProtocols[0],value:service.value};
    }
   }
   data.service=service;
   data.target=targetGroup.hidden?'':data.target.trim();
   data.enabled=!!data.enabled;data.log=!!data.log;data.counter=!!data.counter;
   data.negate=['saddr','daddr','dport'].filter(f=>data[f]);
   for(const f of data.negate)delete data[f];
   const copy=structuredClone(draft),record={...data,id:item.id};
   if(item.family)record.family=item.family;
   if(i===undefined){copy.rules.push(record);}
   else{
    const index=copy.rules.findIndex(r=>r.id===item.id);
    if(index===-1)throw Error(t("La regla se ha eliminado del borrador."));
    copy.rules[index]=record;
   }
   fields.disabled=true;
   await api('preview',{policy:copy});
   if(ruleEditor!==form)return;
   if(snapshot!==JSON.stringify(draft))throw Error(t("El borrador ha cambiado. Vuelve a guardar la regla."));
   ruleEditor=null;
   draft=copy;
   selected=item.id;
   tab=isNatRule(record)?'nat':'filter';
   if((existingGroup?.id||'')!==groupChoice||existingGroup&&existingGroup.hook!==record.chain){
    const viewGroups={...user.preferences.policyGroups};
    for(const scope of ['filter','nat'])viewGroups[scope]=policyGroups(scope).map(group=>({...group,ruleIds:group.ruleIds.filter(id=>id!==item.id)}));
    const targetViewGroup=viewGroups[tab].find(group=>group.id===groupChoice&&group.hook===record.chain);
    if(targetViewGroup)targetViewGroup.ruleIds.push(item.id);
    user.preferences={...user.preferences,policyGroups:viewGroups};savePreferences();
   }
   changed();
   const index=draft.rules.findIndex(r=>r.id===item.id);
   $(`[data-op="rule:${index}"]`)?.focus();
   notice(i===undefined?t("Regla añadida al borrador. Pulsa «Guardar política» para conservarla."):t("Regla actualizada en el borrador. Pulsa «Guardar política» para conservarla."));
  }catch(e){
   const message=e.message||String(e),direction=message.match(/^(Origen|Destino):/),fieldName=direction?.[1]==='Origen'?'src':direction?.[1]==='Destino'?'dst':'';
   problemMessage.textContent=message;
   problemFixes.innerHTML=fieldName?`<button type="button" class="problem-fix problem-fix-any" data-fix-field="${fieldName}" data-fix-value="Any">${t("Usar Any")}</button><button type="button" class="problem-fix" data-fix-field="${fieldName}" data-fix-value="None">${t("Usar None")}</button>`:'';
   problem.hidden=false;
  }
  finally{fields.disabled=false}
 };
 form.onkeydown=e=>{
  if(e.key==='Escape'&&!groupMenu.hidden){e.preventDefault();e.stopPropagation();closeRuleGroup();groupTrigger.focus();return}
  if(e.key==='Enter'&&e.target.type==='search'&&e.target.closest('.object-picker,.policy-group-field'))e.preventDefault();
 };
}
function closeRule(){
 if(!ruleEditor)return;
 const index=draft.rules.findIndex(r=>r.id===ruleEditor.dataset.ruleId);
 ruleEditor.remove();
 ruleEditor=null;
 ($(`[data-op="rule:${index}"]`)||$('[data-op=rule]'))?.focus();
}
const logView={period:'24h',since:'',until:'',limit:200,query:'',auto:false,interval:10,rows:[],updated:0,error:'',busy:false,request:0,timer:null,selected:'',sortColumn:null,sortDirection:'desc'};
const logSortValue=(e,column,names)=>[e.ts,e.action,e.SRC,e.DST,[e.PROTO,e.DPT].filter(Boolean).join(' / '),e.SPT,names.get(e.rule)||e.rule,e.IN,e.OUT][column]??'';
function sortLogEvents(events,names){
 if(logView.sortColumn===null)return events;
 const column=logView.sortColumn,direction=logView.sortDirection==='asc'?1:-1;
 const collator=new Intl.Collator(locale,{numeric:true,sensitivity:'base'});
 return events.map((event,index)=>({event,index})).sort((a,b)=>{
  const left=logSortValue(a.event,column,names),right=logSortValue(b.event,column,names);
  const order=column===0?left-right:collator.compare(String(left),String(right));
  return direction*order||a.index-b.index;
 }).map(({event})=>event);
}
const logPeriods=[['1h','Última hora'],['today','Hoy'],['24h','Últimas 24 horas'],['yesterday','Ayer'],['week','Esta semana'],['7d','Últimos 7 días'],['month','Este mes'],['30d','Últimos 30 días'],['all','Todo el tiempo'],['custom','Personalizado']];
function logQuery(){
 const now=new Date(),start=new Date(now);let since=null,until=null;
 switch(logView.period){
  case '1h':since=+now/1000-3600;break;
  case 'today':start.setHours(0,0,0,0);since=+start/1000;break;
  case 'yesterday':start.setHours(0,0,0,0);until=+start/1000-1;start.setDate(start.getDate()-1);since=+start/1000;break;
  case 'week':start.setHours(0,0,0,0);start.setDate(start.getDate()-(start.getDay()+6)%7);since=+start/1000;break;
  case 'month':start.setDate(1);start.setHours(0,0,0,0);since=+start/1000;break;
  case '24h':case '7d':case '30d':since=+now/1000-({'24h':1,'7d':7,'30d':30}[logView.period])*86400;break;
  case 'custom':
   if(!logView.since||!logView.until)throw Error(t("Indica el inicio y el final del intervalo."));
   since=+new Date(logView.since)/1000;until=+new Date(logView.until)/1000+59;
   if(!Number.isFinite(since)||!Number.isFinite(until)||since<0||since>until)throw Error(t("El intervalo de tiempo no es válido."));
 }
 return {since:since===null?null:Math.floor(since),until:until===null?null:Math.floor(until),limit:logView.limit};
}
function parseLog([ts,msg]){
 const [prefix,...parts]=msg.split(/\s+/),[,rule,action]=prefix.split(':');
 return {ts:Number(ts)/1e6,msg,rule,action,...Object.fromEntries(parts.filter(p=>p.includes('=')).map(p=>{const i=p.indexOf('=');return [p.slice(0,i),p.slice(i+1)]}))};
}
function logIP(value){
 let text=String(value).toLowerCase();
 if(text.includes(':')){
  if(text.includes('.')){const i=text.lastIndexOf(':'),v4=logIP(text.slice(i+1));if(!v4||v4.bits!==32)return null;text=text.slice(0,i+1)+(v4.n>>16n).toString(16)+':'+(v4.n&65535n).toString(16)}
  const halves=text.split('::');if(halves.length>2)return null;
  const left=halves[0]?halves[0].split(':'):[],right=halves[1]?halves[1].split(':'):[];
  const missing=8-left.length-right.length;
  if((halves.length===1&&missing!==0)||(halves.length===2&&missing<1))return null;
  const words=[...left,...Array(halves.length===2?missing:0).fill('0'),...right];
  if(words.some(p=>! /^[0-9a-f]{1,4}$/.test(p)))return null;
  return {bits:128,n:words.reduce((n,p)=>(n<<16n)+BigInt(parseInt(p,16)),0n)};
 }
 const parts=text.split('.');if(parts.length!==4||parts.some(p=>! /^\d{1,3}$/.test(p)||Number(p)>255))return null;
 return {bits:32,n:parts.reduce((n,p)=>(n<<8n)+BigInt(p),0n)};
}
function logAddressMatch(address,network){
 const [ip,prefix]=String(network).split('/'),a=logIP(address),b=logIP(ip);
 if(!a||!b||a.bits!==b.bits)return false;
 const bits=prefix===undefined?b.bits:Number(prefix);if(!Number.isInteger(bits)||bits<0||bits>b.bits)return false;
 const shift=BigInt(b.bits-bits);return a.n>>shift===b.n>>shift;
}
function logObjectMatch(o,event,field,seen=new Set()){
 if(!o||seen.has(o.id))return false;
 seen=new Set(seen).add(o.id);
 if(isGroup(o))return (o.members||[]).some(id=>logObjectMatch(draft.objects.find(x=>x.id===id),event,field,seen));
 if(isAddress(o))return (field==='src'?[event.SRC]:field==='dst'?[event.DST]:[event.SRC,event.DST]).some(ip=>logAddressMatch(ip,o.value));
 if(field!=='service')return false;
 const normalize=p=>({'1':'icmp','6':'tcp','17':'udp','33':'dccp','58':'icmpv6','132':'sctp','ipv6-icmp':'icmpv6'}[String(p).toLowerCase()]||String(p).toLowerCase());
 const proto=normalize(event.PROTO||'');
 if(o.kind==='protocol'){const value=normalize(o.value);return value==='icmp'?['icmp','icmpv6'].includes(proto):value===proto}
 if(o.kind==='icmpv6')return ['icmpv6','ipv6-icmp','58'].includes(proto);
 if(!['tcp','udp','tcp-udp','sctp','dccp'].includes(o.kind))return o.kind===proto;
 if(!(o.kind==='tcp-udp'?['tcp','udp'].includes(proto):o.kind===proto))return false;
 return String(o.value).split(',').some(range=>{const [a,b=a]=range.split('-').map(Number);return !!event.DPT&&Number(event.DPT)>=a&&Number(event.DPT)<=b});
}
function logNames(){return new Map([...(state?.previous?.rules||[]),...(state?.active?.rules||[]),...(state?.pending?.next?.rules||[])].map(r=>[r.id,r.name]))}
function logEntity(event,field){
 const value=field==='src'?event.SRC:field==='dst'?event.DST:[event.PROTO,event.DPT].filter(Boolean).join(' / ');
 const matches=draft.objects.filter(o=>!isGroup(o)&&(field==='service'?!isAddress(o):isAddress(o))&&logObjectMatch(o,event,field));
 // Prefer a host object over its containing network.
 matches.sort((a,b)=>Number(String(a.value).includes('/'))-Number(String(b.value).includes('/')));
 const o=matches[0];
 return o?`<span class="log-entity" title="${esc(value)}">${objectIcon(o)}<span>${esc(o.name)}<small>${esc(value)}</small></span></span>`:esc(value||'—');
}
function logTerms(query){
 const result=[];const re=/\s*(?:(src|dst|service|action|rule|in|out|spt|dpt):)?("[^"]*"|[^\s"]+)/gy;let pos=0;
 while(pos<query.trimEnd().length){re.lastIndex=pos;const match=re.exec(query);if(!match)throw Error(t("Consulta inválida. Usa, por ejemplo, src:\"Servidor web\" action:drop."));result.push({field:match[1]||'',value:match[2].replace(/^"|"$/g,'')});pos=re.lastIndex}
 return result;
}
function logMatches(e,term,names){
 const value=term.value.toLowerCase(),o=draft.objects.find(o=>o.name.toLowerCase()===value);
 if(['src','dst','service'].includes(term.field)){
  if(o)return (term.field==='service'?!isAddress(o):isAddress(o))&&logObjectMatch(o,e,term.field);
  if(term.field!=='service')return logAddressMatch(term.field==='src'?e.SRC:e.DST,value);
  return [e.PROTO,e.DPT,[e.PROTO,e.DPT].join('/')].some(v=>String(v||'').toLowerCase()===value);
 }
 const field={action:e.action,rule:[e.rule,names.get(e.rule)].join(' '),in:e.IN,out:e.OUT,spt:e.SPT,dpt:e.DPT}[term.field];
 if(term.field)return String(field||'').toLowerCase().includes(value);
 return [e.msg,names.get(e.rule),...draft.objects.filter(o=>logObjectMatch(o,e,isAddress(o)?'any':'service')).map(o=>o.name)].join(' ').toLowerCase().includes(value);
}
const logColumns=["Hora","Acción","Origen","Destino","Servicio","Puerto origen","Regla","Entrada","Salida"];
function logResults(){
 const names=logNames();let terms;
 try{terms=logTerms(logView.query);$('#log-query-error').textContent=''}catch(error){$('#log-query-error').textContent=error.message;terms=null}
 const grouped=terms?terms.reduce((groups,t)=>{const key=t.field||Symbol();if(!groups.has(key))groups.set(key,[]);groups.get(key).push(t);return groups},new Map()):null;
 const events=sortLogEvents(grouped?logView.rows.filter(e=>(!logRule||e.rule===logRule)&&[...grouped.values()].every(group=>group.some(t=>logMatches(e,t,names)))):[],names);
 $('#log-count').textContent=t("{0} de {1} eventos recibidos",events.length,logView.rows.length);
 $('#log-chips').innerHTML=logRule?button('logRuleClear',t("Regla: {0} ×",names.get(logRule)||logRule),'policy'):'';
 const rows=events.map(e=>`<tr data-log="${esc(e.ts+'|'+e.msg)}" class="${logView.selected===e.ts+'|'+e.msg?'selected':''}" tabindex="0" aria-label="${esc(t("Ver evento de {0}",date(e.ts)))}"><td data-col="0">${esc(date(e.ts))}</td><td data-col="1"><span class="pill ${e.action==='accept'?'green':['drop','reject'].includes(e.action)?'red':''}">${esc(e.action||'—')}</span></td><td data-col="2">${logEntity(e,'src')}</td><td data-col="3">${logEntity(e,'dst')}</td><td data-col="4">${logEntity(e,'service')}</td><td data-col="5">${esc(e.SPT||'—')}</td><td data-col="6">${esc(names.get(e.rule)||e.rule)}</td><td data-col="7">${esc(e.IN||'—')}</td><td data-col="8">${esc(e.OUT||'—')}</td></tr>`).join('');
 const scroll=$('#log-table .scroll'),top=scroll?.scrollTop||0,left=scroll?.scrollLeft||0;
 $('#log-table').innerHTML=table(logColumns.map(label=>t(label)),rows,'events')+(rows?'':empty(t("Sin coincidencias"),logView.rows.length?t("Ajusta los filtros o amplía el intervalo de tiempo."):t("No hay eventos de reglas con «Registrar en el journal» en este intervalo."),'logs'));
 $('#log-table .scroll').scrollTo(left,top);
 const event=events.find(e=>e.ts+'|'+e.msg===logView.selected);
 $('#log-detail').innerHTML=event?`<div class="row"><h3>${t("Detalles del evento")}</h3>${mini('logDetailClear','close',t("Cerrar detalles"))}</div><div class="actions">${button('logFrom:src',t("Filtrar por origen"),'plus')}${button('logFrom:dst',t("Filtrar por destino"),'plus')}${button('logFrom:rule',t("Filtrar por regla"),'plus')}</div><pre>${esc(event.msg)}</pre>`:t("Selecciona un evento para ver el mensaje completo y filtrar por sus campos.");
}
function logExportData(){
 const table=$('#log-table table');
 const columns=[...table.querySelectorAll('thead th')].map(th=>logColumns[Number(th.dataset.column)]);
 const value=cell=>{
  const entity=cell.querySelector('.log-entity > span:last-child');
  if(!entity)return cell.textContent.trim();
  const name=entity.firstChild?.textContent.trim()||'';
  const raw=entity.querySelector('small')?.textContent.trim()||'';
  return raw?`${name} (${raw})`:name;
 };
 const rows=[...table.querySelectorAll('tbody tr')].map(tr=>[...tr.cells].map(value));
 return {columns,rows};
}
function exportLogs(format){
 const {columns,rows}=logExportData();
 const csvCell=value=>`"${String(value).replace(/^[\s]*[=+\-@]/,match=>"'"+match).replaceAll('"','""')}"`;
 const content=format==='csv'?'\ufeff'+[columns,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n':JSON.stringify(rows.map(row=>Object.fromEntries(columns.map((name,i)=>[name,row[i]]))),null,2);
 const type=format==='csv'?'text/csv;charset=utf-8':'application/json;charset=utf-8';
 const url=URL.createObjectURL(new Blob([content],{type}));
 const link=document.createElement('a');link.href=url;link.download=`runfw-logs-${new Date().toISOString().replace(/[:.]/g,'-')}.${format}`;
 document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 $('#log-export').open=false;
}
function logsPanel(){
 if(page!=='logs')return;
 const focused=document.activeElement,focusId=focused?.id,focusName=focused?.name,selection=focused?.selectionStart,selectionEnd=focused?.selectionEnd,objectSearch=$('#log-object-search')?.value||'',pickerOpen=!!$('#log-object-picker')&&!$('#log-object-picker').hidden;
 $('#view').innerHTML=`<div class="log-work"><section class="panel log-panel"><form id="log-form"><div class="bar row"><h2>${t("Tráfico del firewall")}</h2><div class="actions">${button('logRefresh',t("Actualizar"),'refresh','',logView.busy)}<button type="button" data-op="logAuto" aria-pressed="${logView.auto}" class="${logView.auto?'log-live':''}">${icon('refresh')}${logView.auto?t("Pausar"):t("Autoactualizar")}</button><label class="log-inline">${t("Cada")} <select id="log-interval" aria-label="${esc(t("Intervalo de actualización"))}">${[5,10,30,60].map(n=>`<option value="${n}" ${logView.interval===n?'selected':''}>${n} s</option>`).join('')}</select></label></div></div>
 <div class="bar log-toolbar"><label class="log-inline">${icon('history')}<select id="log-period" aria-label="${esc(t("Intervalo de tiempo"))}">${logPeriods.map(([k,v])=>`<option value="${k}" ${logView.period===k?'selected':''}>${t(v)}</option>`).join('')}</select></label><div class="log-search-wrap"><div class="log-query-box"><input id="log-query" type="search" value="${esc(logView.query)}" placeholder='${esc(t("Buscar: src:192.168.1.0/24 action:drop o nombre de objeto"))}' aria-label="${esc(t("Consulta de logs"))}"><button type="button" class="bare log-picker-toggle" data-op="logPicker" title="${esc(t("Elegir objeto para la consulta"))}" aria-label="${esc(t("Elegir objeto para la consulta"))}" aria-expanded="${pickerOpen}" aria-controls="log-object-picker">${icon('plus')}</button></div><div id="log-object-picker" class="log-object-picker panel" ${pickerOpen?'':'hidden'}><div class="log-picker-fields"><input id="log-object-search" type="search" placeholder="${esc(t("Buscar por nombre, valor o Tags…"))}" aria-label="${esc(t("Buscar objetos"))}"></div><div class="log-object-list scroll" id="log-objects">${draft.objects.filter(isAddress).map(o=>`<button type="button" class="object" data-op="logObject:${draft.objects.indexOf(o)}" title="${esc(t("Insertar {0} en la consulta",o.name))}">${objectIcon(o)}<span>${esc(o.name)}<small>${esc(objectSummary(o))}</small>${objectTags(o)}</span></button>`).join('')||empty(t("Sin objetos de red"),t("Crea equipos o redes desde Objetos."),'objects')}</div></div></div><button class="primary" type="submit">${icon('logs')}${t("Buscar")}</button><select id="log-limit" aria-label="${esc(t("Límite de eventos"))}">${[100,200,500].map(n=>`<option value="${n}" ${logView.limit===n?'selected':''}>${t("Últimos {0}",n)}</option>`).join('')}</select></div>
 ${logView.period==='custom'?`<div class="bar actions">${input('logSince',t("Desde"),logView.since,'datetime-local')}${input('logUntil',t("Hasta"),logView.until,'datetime-local')}<small>${t("Hora local del navegador")}</small></div>`:''}
 <div class="bar log-help"><span>${t("Atajos:")}</span>${['src','dst','service','action','rule','in','out','spt','dpt'].map(f=>button('logField:'+f,{src:t("Origen"),dst:t("Destino"),service:t("Servicio"),action:t("Acción"),rule:t("Regla"),in:t("Entrada"),out:t("Salida"),spt:t("Puerto origen"),dpt:t("Puerto destino")}[f])).join('')}<small>${t("Usa comillas para nombres con espacios.")}</small>${button('logClear',t("Limpiar consulta"),'close')}<details id="log-export" class="log-export"><summary>${t("Exportar")} <span aria-hidden="true">▾</span></summary><div class="log-export-menu"><button type="button" data-op="logExport:csv">CSV</button><button type="button" data-op="logExport:json">JSON</button></div></details></div></form>
 <div id="log-query-error" class="red log-message" role="alert"></div><div id="log-chips" class="actions log-chips"></div><div class="bar row log-status"><span id="log-count"></span><span>${logView.busy?t("Consultando journal…"):logView.error?`<span class="red" role="alert">${esc(logView.error)}</span>`:logView.updated?t("Actualizado {0}",new Date(logView.updated).toLocaleTimeString(locale)):t("Sin consultar")}</span><small>${t("Reglas con registro activado · límite antes de filtrar · retención de journald")}</small></div><div id="log-table"></div><div id="log-detail" class="pad stack muted"></div></section>
 </div>`;
 $('#log-form').onsubmit=e=>{e.preventDefault();readLogControls();fetchLogs()};
 $('#log-period').onchange=e=>{readLogControls();logView.period=e.target.value;logsPanel();if(logView.period!=='custom')fetchLogs()};
 $('#log-query').oninput=e=>{logView.query=e.target.value;logResults()};
 $('#log-limit').onchange=()=>{readLogControls();fetchLogs()};
 $('#log-interval').onchange=e=>{logView.interval=Number(e.target.value);scheduleLogs()};
 $('#log-object-search').oninput=e=>filterLogObjects(e.target.value);
 for(const field of document.querySelectorAll('[name=logSince],[name=logUntil]'))field.onchange=readLogControls;
 logResults();
 const objectInput=$('#log-object-search');if(objectInput){objectInput.value=objectSearch;filterLogObjects(objectSearch)}
 const restore=focusId?document.getElementById(focusId):focusName?document.getElementsByName(focusName)[0]:null;
 if(restore){restore.focus({preventScroll:true});if(selection!==null&&selection!==undefined&&restore.setSelectionRange)try{restore.setSelectionRange(selection,selectionEnd)}catch{}}
}
function filterLogObjects(value){
 for(const row of $('#log-objects')?.querySelectorAll('button.object')||[])row.hidden=!row.textContent.toLocaleLowerCase().includes(value.toLocaleLowerCase());
}
function readLogControls(){
 logView.query=$('#log-query')?.value??logView.query;logView.limit=Number($('#log-limit')?.value||logView.limit);
 logView.since=$('[name=logSince]')?.value??logView.since;logView.until=$('[name=logUntil]')?.value??logView.until;
}
function scheduleLogs(){
 clearTimeout(logView.timer);
 if(logView.auto&&page==='logs'&&user)logView.timer=setTimeout(()=>{if(!document.hidden&&!dlg.open)fetchLogs();else scheduleLogs()},logView.interval*1000);
}
async function fetchLogs(){
 clearTimeout(logView.timer);const request=++logView.request;let query;
 try{query=logQuery()}catch(error){logView.error=error.message;logView.busy=false;logsPanel();scheduleLogs();return}
 logView.busy=true;logView.error='';
 const refresh=$('[data-op=logRefresh]');if(refresh)refresh.disabled=true;
 try{
  const data=await api('logs',{query});if(request!==logView.request||page!=='logs'||!user)return;
  logView.rows=data.map(parseLog).sort((a,b)=>b.ts-a.ts);logView.updated=Date.now();
 }catch(error){if(request===logView.request)logView.error=error.message}
 finally{if(request===logView.request){logView.busy=false;if(page==='logs'&&user){logsPanel();scheduleLogs()}}}
}

const dashboardActions={
 filter:{accept:'Accept',drop:'Drop',reject:'Reject'},
 nat:{dnat:'DNAT',snat:'SNAT',masquerade:'Masquerade',redirect:'Redirect'}
};
const formatPackets=value=>new Intl.NumberFormat(locale).format(value);
function dashboardChart(kind,counts){
 const title=kind==='filter'?t("Filter por hook"):t("NAT por hook");
 const actions=Object.entries(dashboardActions[kind]);
 const hooks=Object.keys(chainInfo);
 const max=Math.max(1,...Object.values(counts).flatMap(Object.values).map(Number));
 return `<section class="panel dashboard-chart" aria-labelledby="dashboard-${kind}">
 <div class="bar"><h2 id="dashboard-${kind}">${title}</h2></div>
 <div class="dashboard-scroll"><table aria-labelledby="dashboard-${kind}"><thead><tr><th scope="col">Hook</th>${actions.map(([key,label])=>`<th scope="col"><span class="dashboard-action ${key}">${label}</span></th>`).join('')}</tr></thead>
 <tbody>${hooks.map(hook=>`<tr><th scope="row" title="${esc(t(chainInfo[hook]))}">${hook.toUpperCase()}</th>${actions.map(([key])=>{
  const count=counts[hook]?.[key];
  if(count===undefined)return `<td><span class="muted" aria-label="${esc(t("Sin contador"))}">—</span></td>`;
  const total=formatPackets(BigInt(count));
  return `<td><span class="dashboard-count" title="${total}">${total}</span><progress aria-hidden="true" class="${key}" value="${Number(count)}" max="${max}"></progress></td>`;
 }).join('')}</tr>`).join('')}</tbody></table></div></section>`;
}
const dashboardColors=['#3274d9','#159579','#d45b65','#ad7c26','#8860c4','#189cba','#bc6197','#738342'];
function dashboardSectors(counts,kind){
 const policies=(counts.policies||[]).filter(rule=>rule.kind===kind&&BigInt(rule.packets)>0n).sort((a,b)=>BigInt(a.packets)>BigInt(b.packets)?-1:BigInt(a.packets)<BigInt(b.packets)?1:0);
 const sectors=policies.slice(0,7).map(rule=>({name:rule.name||rule.id,packets:BigInt(rule.packets)}));
 if(policies.length>7)sectors.push({name:t("Otras políticas"),packets:policies.slice(7).reduce((sum,rule)=>sum+BigInt(rule.packets),0n)});
 return sectors;
}
function dashboardDistribution(counts,kind){
 const title=kind==='filter'?t("Access Control por aciertos"):t("NAT por aciertos");
 const sectors=dashboardSectors(counts,kind);
 const total=sectors.reduce((sum,rule)=>sum+rule.packets,0n);
 const share=value=>total?Number(value*10000n/total)/100:0;
 const legend=sectors.map((rule,i)=>`<li><span class="sector-color sector-${i}"></span><span class="sector-name" title="${esc(rule.name)}">${esc(rule.name)}</span><strong>${formatPackets(rule.packets)}</strong><small>${new Intl.NumberFormat(locale,{maximumFractionDigits:2}).format(share(rule.packets))}%</small></li>`).join('');
 return `<section class="panel"><div class="bar"><h2>${title}</h2></div>
 ${total?`<div class="dashboard-sectors pad"><canvas id="policy-sectors-${kind}" width="480" height="480" role="img" aria-label="${esc(title)}"></canvas><ul class="sector-legend">${legend}</ul></div>`:empty(t("Sin aciertos"),t("Los gráficos aparecerán cuando las reglas registren paquetes."),'dashboard')}</section>`;
}
function drawPolicySectors(){
 for(const kind of ['filter','nat']){
  const canvas=$(`#policy-sectors-${kind}`);
  if(!canvas)continue;
  const values=dashboardSectors(dashboardData?.counts||{},kind).map(rule=>rule.packets);
  const total=values.reduce((sum,value)=>sum+value,0n);
  const ctx=canvas.getContext('2d');
  let start=-Math.PI/2;
  values.forEach((value,i)=>{
   const end=i===values.length-1?Math.PI*1.5:start+Number(value)/Number(total)*Math.PI*2;
   ctx.beginPath();ctx.moveTo(240,240);ctx.arc(240,240,225,start,end);ctx.closePath();
   ctx.fillStyle=dashboardColors[i];ctx.fill();
   start=end;
  });
 }
}
function dashboardContent({status,counts,now}){
 const openPolicy=button('page:policy',t("Abrir Políticas"),'policy');
 if(status==='editor'||status==='unapplied'){
  return `<section class="panel dashboard-empty">${status==='editor'
   ?empty(t("Editor local"),t("Los contadores están disponibles con el motor de RunFW conectado."),'dashboard')
   :empty(t("Sin política aplicada"),t("Aplica una política para ver los aciertos por hook."),'dashboard')}${openPolicy}</section>`;
 }
 const {filter,nat}=counts;
 const totals={accept:null,drop:null,reject:null,nat:null};
 for(const actions of Object.values(filter)){
  for(const [action,count] of Object.entries(actions))totals[action]=(totals[action]??0n)+BigInt(count);
 }
 for(const actions of Object.values(nat)){
  for(const count of Object.values(actions))totals.nat=(totals.nat??0n)+BigInt(count);
 }
 const hasCounters=Object.keys(filter).length||Object.keys(nat).length;
 return `<div class="dashboard-totals">${Object.entries({...dashboardActions.filter,nat:'NAT'}).map(([key,label])=>
  `<section class="panel dashboard-total"><h2 class="dashboard-action ${key}">${label}</h2><strong>${totals[key]===null?'—':formatPackets(totals[key])}</strong><small>${t("paquetes")}</small></section>`
 ).join('')}</div>
 ${hasCounters?'':`<p class="banner">${t("La política activa no tiene reglas con contador de aciertos.")}</p>`}
 <div class="dashboard-charts">${dashboardChart('filter',filter)}${dashboardDistribution(counts,'filter')}</div>
 <div class="dashboard-charts">${dashboardChart('nat',nat)}${dashboardDistribution(counts,'nat')}</div>
 <div class="row"><small>${t("— indica que no hay contador. En NAT se cuenta el paquete que establece la traducción.")}</small><small>${t("Última lectura {0}",esc(date(now)))}</small></div>`;
}
function renderDashboard(){
 const view=$('#view');
 if(dashboardError){
  view.innerHTML=`<section class="panel pad" role="status"><h2>${t("No se pudieron consultar los contadores")}</h2><p class="muted">${esc(dashboardError)}</p></section>`;
 }else if(dashboardData){
  view.innerHTML=dashboardContent(dashboardData);
  drawPolicySectors();

 }else{
  view.innerHTML=`<div class="panel pad muted" role="status">${t("Consultando contadores…")}</div>`;
 }
}
async function loadDashboard(){
 const request=dashboardRequest=api('dashboard');
 dashboardData=dashboardError=null;
 renderDashboard();
 try{
  const data=await request;
  if(request===dashboardRequest){dashboardData=data;}
 }catch(error){
  if(request===dashboardRequest)dashboardError=error.message;
 }
 if(request===dashboardRequest&&user&&page==='dashboard')renderDashboard();
}
async function loadPage(id){
 if(id==='logs'){logsPanel();await fetchLogs();return}
 if(id==='dashboard'){await loadDashboard();return}
 if(id==='settings'){
  const view=$('#view');
  view.innerHTML=`<section class="panel pad stack"><h2>${t("Preferencias")}</h2><form id="languageForm" class="stack">${languageSelect()}<div><button class="primary">${t("Guardar")}</button></div></form></section><div id="adminSettings" class="stack"></div>`;
  const form=$('#languageForm');
  form.onsubmit=async e=>{
   e.preventDefault();
   const language=form.elements.namedItem('language');
   const next=language.value,account=user,button=form.querySelector('button');
   if(next===locale)return;
   language.disabled=button.disabled=true;
   try{
    await api('language',{language:next});
    if(user!==account)return;
    user.language=next;
    setLocale(next);
    render();
    $('#languageForm select')?.focus();
    notice(t("Idioma guardado"));
   }catch(error){notice(error.message)}
   finally{language.disabled=button.disabled=false}
  };
  if(user.role!=='admin')return;
 }
 const view=$('#view');
 const data=await api(id);if(page!==id||!view.isConnected)return;
 if(id==='history'){
  const rows=data.map(([ts,actor,event])=>`<tr><td>${date(ts)}</td><td>${esc(actor)}</td><td>${esc(event)}</td></tr>`).join('');
  $('#view').innerHTML=`<section class="panel"><div class="bar row"><h3>${t("Últimos cambios de política")}</h3>${search('events',t("Filtrar eventos…"))}</div>
  ${table([t("Hora"),t("Usuario"),t("Operación")],rows,'events')}${rows?'':empty(t("Sin eventos"),t("Aquí se muestran los cambios de las políticas."),'history')}</section>`;return
 }
 const l=data.listen;
 $('#adminSettings').innerHTML=`<div class="split">
 <section class="panel pad stack"><h2>${t("Acceso HTTPS")}</h2>${data.trial?`<div class="banner">${t("Confirma antes de {0}",date(data.trial))} ${button('confirm_listen',t("Confirmar"),'','primary')}</div>`:''}
 <form id="listenForm" class="stack">${input('ip',t("Dirección IPv4 o IPv6 (* para todas las interfaces)"),l.ip)}${input('port',t("Puerto"),l.port,'number','min="1024" max="65535" required')}
 <small>${t("Se restaurará la dirección anterior si no confirmas en Ajustes desde la nueva URL antes de 30 segundos.")}</small><button>${t("Cambiar escucha")}</button></form></section>
 <section class="panel pad stack"><h2>${t("Certificado TLS")}</h2><p class="muted">${t("Huella SHA-256")}</p><code>${esc(data.fingerprint)}</code>
 <p>${t("Selecciona la cadena PEM, empezando por el certificado de servidor, y su clave privada sin cifrar.")}</p>
 <form id="certForm" class="stack">${input('cert',t("Certificado PEM"),'','file')}${input('key',t("Clave privada PEM"),'','file')}<button>${t("Importar y recargar")}</button></form></section></div>
 <section class="panel"><div class="row bar"><h2>${t("Usuarios y roles")}</h2>${button('newUser',t("Nuevo usuario"),'plus')}</div>${table([t("Usuario"),t("Rol"),''],data.users.map(([name,role])=>`<tr><td>${esc(name)}</td><td>${esc(role)}</td><td>${mini('remove:'+esc(name),'trash',t("Eliminar"),name.toLowerCase()===user.name.toLowerCase())}</td></tr>`).join(''))}</section>`;
 $('#listenForm').onsubmit=e=>{
  e.preventDefault();const o=Object.fromEntries(new FormData(e.target));o.port=Number(o.port);
  modal(t("Cambiar acceso HTTPS"),`<p>${t("Abre la nueva dirección y confirma el cambio en Ajustes. Si la dirección está ocupada se conservará la anterior. Al elegir * se escuchará en todas las redes.")}</p>`,t("Cambiar"),async()=>{
   const {until}=await api('listen',{listen:o});
   const host=['*','0.0.0.0','::'].includes(o.ip)?location.hostname:o.ip.includes(':')?`[${o.ip}]`:o.ip;
   const address=`<strong>https://${esc(host)}:${o.port}</strong>`;
   $('#adminSettings').innerHTML=`<div class="banner">${t("Abre {0} y confirma en Ajustes antes de {1}.",address,date(until))}</div>`
  })
 };
 $('#certForm').onsubmit=async e=>{
  e.preventDefault();const f=new FormData(e.target);
  try{
   if(f.get('cert').size+f.get('key').size>65534)throw Error(t("Archivos demasiado grandes"));
   await api('certificate',{cert:await f.get('cert').text(),key:await f.get('key').text()});render();notice(t("Certificado actualizado para conexiones nuevas"))
  }catch(e){notice(e.message)}
 };
}
async function action(op,arg){
 const i=arg===undefined?undefined:Number(arg);
 if(op==='groupToggle'){
  if(collapsedPolicyGroups.has(arg))collapsedPolicyGroups.delete(arg);else collapsedPolicyGroups.add(arg);
  policy();return;
 }
 if(op==='groupCreate'){
  if(!['filter','nat'].includes(tab))return;
  const rules=draft.rules.filter(rule=>isNatRule(rule)===(tab==='nat'));
  const hooks=Object.keys(tab==='nat'?natActions:chainInfo);
  const initial=rules.find(rule=>rule.id===selected),initialHook=initial?.chain||hooks[0];
  modal(t('Nuevo grupo'),input('name',t('Nombre'),'','text','required maxlength="60"')+select('hook',t('Cadena'),hooks,initialHook)+policyChoices(rules,initial?[initial.id]:[]),t('Crear'),({name,hook})=>{
   const ids=[...dlg.querySelectorAll('input[name=policy]:checked')].map(input=>input.value).filter(id=>rules.some(rule=>rule.id===id&&rule.chain===hook));
   const groups=policyGroups(tab).map(group=>({...group,ruleIds:[...group.ruleIds]}));
   if(!name.trim()||!hooks.includes(hook)||groups.length>=40)throw Error(t('No se pudo crear el grupo.'));
   for(const group of groups)group.ruleIds=group.ruleIds.filter(id=>!ids.includes(id));
   groups.push({id:newId(),name:name.trim(),hook,ruleIds:ids});
   savePolicyGroups(tab,groups);
  });
  const hookSelect=dlg.querySelector('[name=hook]'),update=bindPolicyChoices(()=>hookSelect.value);
  hookSelect.addEventListener('change',()=>{
   dlg.querySelectorAll('[data-policy-hook] input:checked').forEach(input=>{if(input.closest('[data-policy-hook]').dataset.policyHook!==hookSelect.value)input.checked=false});
   update();
  });
  return;
 }
 if(op==='groupAssign'){
  const rule=draft.rules.find(item=>item.id===selected&&isNatRule(item)===(tab==='nat'));
  if(!rule)return;
  const rules=draft.rules.filter(item=>item.chain===rule.chain&&isNatRule(item)===(tab==='nat'));
  const groups=policyGroups(tab),current=groups.find(group=>group.ruleIds.includes(rule.id));
  const initial=current?.id||groups.find(group=>group.hook===rule.chain)?.id||'';
  const selectedIds=[...(groups.find(group=>group.id===initial)?.ruleIds||[]),rule.id];
  modal(t('Agrupar regla'),select('group',t('Grupo'),[['',t('Sin grupo')],...groups.filter(group=>group.hook===rule.chain).map(group=>[group.id,group.name])],initial)+policyChoices(rules,selectedIds),t('Guardar'),({group})=>{
   const ids=[...dlg.querySelectorAll('input[name=policy]:checked')].map(input=>input.value);
   if(!ids.length)throw Error(t('Selecciona al menos una política.'));
   const updated=groups.map(item=>({...item,ruleIds:[...item.ruleIds]}));
   const target=updated.find(item=>item.id===group&&item.hook===rule.chain);
   if(group&&!target)throw Error(t('Grupo no disponible.'));
   if(target)target.ruleIds=[];
   for(const item of updated)item.ruleIds=item.ruleIds.filter(id=>!ids.includes(id));
   if(target)target.ruleIds=ids;
   savePolicyGroups(tab,updated);
  });
  bindPolicyChoices(()=>rule.chain);
  dlg.querySelector('[name=group]').addEventListener('change',event=>{
   const ids=new Set([...(groups.find(group=>group.id===event.target.value)?.ruleIds||[]),rule.id]);
   dlg.querySelectorAll('input[name=policy]').forEach(input=>input.checked=ids.has(input.value));
  });
  return;
 }
 if(op==='groupEdit'||op==='groupRemove'){
  const groups=policyGroups(tab),group=groups.find(item=>item.id===arg);
  if(!group)return;
  if(op==='groupRemove'){
   if(confirm(t('¿Eliminar el grupo «{0}» de tu vista?',group.name)))savePolicyGroups(tab,groups.filter(item=>item.id!==arg));
  }else{
   const hooks=Object.keys(tab==='nat'?natActions:chainInfo),rules=draft.rules.filter(rule=>isNatRule(rule)===(tab==='nat'));
   modal(t('Editar grupo'),input('name',t('Nombre'),group.name,'text','required maxlength="60"')+select('hook',t('Cadena'),hooks,group.hook)+policyChoices(rules,group.ruleIds),t('Guardar'),({name,hook})=>{
    if(!name.trim()||!hooks.includes(hook))throw Error(t('No se pudo crear el grupo.'));
    const ids=[...dlg.querySelectorAll('input[name=policy]:checked')].map(input=>input.value).filter(id=>rules.some(rule=>rule.id===id&&rule.chain===hook));
    const updated=groups.map(item=>({...item,ruleIds:item.ruleIds.filter(id=>!ids.includes(id))}));
    const target=updated.find(item=>item.id===arg);
    Object.assign(target,{name:name.trim(),hook,ruleIds:ids});
    savePolicyGroups(tab,updated);
   });
   const hookSelect=dlg.querySelector('[name=hook]'),update=bindPolicyChoices(()=>hookSelect.value);
   hookSelect.addEventListener('change',()=>{
    dlg.querySelectorAll('[data-policy-hook] input:checked').forEach(input=>{if(input.closest('[data-policy-hook]').dataset.policyHook!==hookSelect.value)input.checked=false});
    update();
   });
  }
  return;
 }
 if(op==='chain'){
  if(!collapsedChains[tab]?.has(arg))collapsedChains[tab]?.add(arg);
  else collapsedChains[tab].delete(arg);
  const toggle=document.querySelector(`#rules .group[data-chain="${arg}"] .chain-toggle`);
  if(toggle){
   const collapsed=collapsedChains[tab].has(arg);
   toggle.setAttribute('aria-expanded',String(!collapsed));
   toggle.setAttribute('aria-label',`${collapsed?t("Desplegar"):t("Contraer")} ${arg.toUpperCase()}`);
   toggle.title=toggle.getAttribute('aria-label');
   toggle.querySelector('svg path').setAttribute('d',paths[collapsed?'down':'up']);
   filterTableRows('rules',$('[data-filter=rules]')?.value||'');
  }
  return;
 }
 if(op==='theme'){
  user.preferences={...(user.preferences||{}),theme:document.documentElement.classList.toggle('dark')?'dark':'light'};
  localStorage.runfwTheme=user.preferences.theme;savePreferences();
  $('[data-op=theme]').outerHTML=theme();if(page==='dashboard')renderDashboard();return
 }
 if(op==='resetView'){
  user.preferences={...(user.preferences||{})};
  delete user.preferences.columnOrder;delete user.preferences.eventsColumnOrder;delete user.preferences.columnWidths;delete user.preferences.theme;delete user.preferences.policyGroups;
  collapsedPolicyGroups.clear();
  try{localStorage.removeItem('runfwPolicyColumnOrder');localStorage.removeItem('runfwEventsColumnOrder');for(const key of Object.keys(localStorage))if(key.startsWith('runfwTableWidths:'))localStorage.removeItem(key);localStorage.removeItem('runfwTheme')}catch{}
  document.documentElement.classList.toggle('dark',matchMedia('(prefers-color-scheme: dark)').matches);
  savePreferences();policy();return
 }
 if(op==='defaultPolicy'){
  if(!edit()||!state.default_policy)return;
  if(!confirm(t("¿Restablecer la plantilla por defecto en la vista de Políticas? Se perderán los cambios locales sin guardar. La política guardada y la aplicada seguirán igual.")))return;
  draft=structuredClone(state.default_policy);selected='';ruleEditor=null;changed();
  notice(t("Plantilla por defecto cargada en la vista. Pulsa «Guardar política» para conservarla."));return
 }
 if(op==='close'){dlg.close();return}
 if(op==='closeRule'){closeRule();return}
 if(op==='logClear'){logRule='';logView.query='';$('#log-query').value='';logResults();return}
 if(op==='logSort'){const column=Number(arg);if(!Number.isInteger(column)||column<0||column>8)return;logView.sortDirection=logView.sortColumn===column&&logView.sortDirection==='asc'?'desc':'asc';logView.sortColumn=column;logResults();$(`[data-op="logSort:${column}"]`)?.focus({preventScroll:true});return}
 if(op==='logExport'){if(['csv','json'].includes(arg))exportLogs(arg);return}
 if(op==='logPicker'){const picker=$('#log-object-picker');picker.hidden=!picker.hidden;const toggle=$('[data-op=logPicker]');toggle?.setAttribute('aria-expanded',String(!picker.hidden));if(!picker.hidden){$('#log-object-search').value='';filterLogObjects('');$('#log-object-search').focus()}return}
 if(op==='logRefresh'){readLogControls();await fetchLogs();return}
 if(op==='logAuto'){readLogControls();logView.auto=!logView.auto;logsPanel();scheduleLogs();return}
 if(op==='logRuleClear'){logRule='';logResults();return}
  if(op==='logDetailClear'){logView.selected='';logResults();return}
 if(op==='logObject'){
  const o=draft.objects[Number(arg)];if(!o||!isAddress(o))return;
  const input=$('#log-query'),query=input.value;
  const quoted='"'+o.name.replaceAll('"','')+'"';
  // The field shortcut, if any, is already part of the query.
  const next=query+(query&&!/(?:^|\s)[a-z]+:\s*$/i.test(query)?' ':'')+quoted;
  input.value=next;logView.query=next;
  $('#log-object-picker').hidden=true;$('[data-op=logPicker]').setAttribute('aria-expanded','false');
  input.focus();input.setSelectionRange(next.length,next.length);
  logResults();return;
 }
 if(op==='logField'){const input=$('#log-query');input.value+=(input.value?' ':'')+arg+':';input.focus();logView.query=input.value;return}
 if(op==='logFrom'){
  const event=logView.rows.find(e=>e.ts+'|'+e.msg===logView.selected);if(!event)return;
  if(arg==='rule')logRule=event.rule;
  else {const value=arg==='src'?event.SRC:event.DST;if(value){logView.query+=(logView.query?' ':'')+arg+':'+value;$('#log-query').value=logView.query}}
  logResults();return;
 }
 if(op==='logout'){if((dirty||ruleEditor&&edit())&&!confirm(t("Se perderá el borrador local. ¿Cerrar sesión?")))return;await api(op);dirty=false;ruleEditor=null;location.reload();return}
 if(op==='refresh'){if(['logs','history','dashboard','settings'].includes(page)){await loadPage(page);return}if(!(dirty||ruleEditor&&edit())||confirm(t("¿Descartar el borrador local y recargar?")))await reload();return}
 if(op==='page'){logRule='';page=arg;render();if(page==='dashboard')await loadDashboard();return}
 if(op==='sidebar'){sidebarCollapsed=!sidebarCollapsed;localStorage.runfwSidebarCollapsed=String(sidebarCollapsed);render();return}
 if(op==='ruleLogs'){logRule=selected;page='logs';render();return}
 if(op==='tab'){
  tab=arg;
  if(tab==='external')await loadExternalInventory();
  else policy();
  return;
 }
 if(op==='nativeRule'){
  const source=tab==='external'?externalInventory:state.external;
  const rule=source?.nftables[i]?.rule;
  if(rule)modal(t("Regla de nftables"),`<p>${esc(rule.family+' '+rule.table+' / '+rule.chain)}</p><pre>${esc(JSON.stringify(rule.expr,null,2))}</pre>`);
  return;
 }
 if(op==='removeNative'){
  if(!edit())return;
  const entry=existingRules().find(({index})=>index===i);
  if(!entry||entry.template)return;
  if(entry.candidate){
   const ruleIndex=draft.rules.findIndex(rule=>rule.id===entry.candidate.id);
   if(ruleIndex!==-1)draft.rules.splice(ruleIndex,1);
  }else{
   state.external.nftables.splice(i,1);
   state.external.candidates?.[i]&&delete state.external.candidates[i];
  }
  changed();
  notice(t("Regla quitada del borrador. Pulsa «Guardar política» para conservar el cambio."));
  return;
 }
 if(op==='defaults'){
  modal(t("Default Rule"),`<p>${t("Decisión para los paquetes que no coinciden con ninguna regla de la cadena.")}</p>`+Object.keys(chainInfo).map(c=>select(c,c,['accept','drop'],draft.drop_by_default?.includes(c)?'drop':'accept')).join(''),edit()?t("Guardar"):null,async o=>{
   draft.drop_by_default=Object.keys(o).filter(k=>o[k]==='drop');changed()
  });return
 }
 if(op==='explorer'){explorer=!explorer;policy();return}
 if(op==='importObjects'){importObjects();return}
 if(op==='importPolicies'){importPolicies();return}
 if(op==='exportPolicies'){
  const data=policyExport(tab);if(data.rules.length||data.groups.length)downloadJson(data,tab==='nat'?'nat':'access-control');return;
 }
 if(op==='exportObjects'){
  if(!draft.objects.length)return;
  downloadJson(objectExport(),'objetos');return;
 }
 if(op==='object'){editObject(i);return}
 if(op==='rule'){editRule(i);return}
 if(op==='uses'){
  const o=draft.objects[i];modal(t("Referencias de {0}",o.name),`<p>${uses(o).map(r=>esc(r.name)).join(', ')||t("Sin referencias")}</p>`);return
 }
 if(op==='deleteObject'||op==='deleteRule'){
  if(!edit())return;
  const list=op==='deleteObject'?draft.objects:draft.rules;
  if(list===draft.rules&&managedWebRule(list[i]))return;
  if(list===draft.objects&&uses(list[i]).length)throw Error(t("Quita el objeto de los grupos y las reglas que lo usan antes de eliminarlo."));
  if(confirm(t("¿Eliminar «{0}» del borrador?",list[i].name))){
   list.splice(i,1);
   if(dlg.open)dlg.close();
   changed();
  }
  return;
 }
 if(op==='up'||op==='down'){
  const list=draft.rules,dir=op==='up'?-1:1;let j=i+dir;
  while(list[j]&&(list[j].chain!==list[i].chain||isNatRule(list[j])!==isNatRule(list[i])))j+=dir;
  if(list[j]){[list[i],list[j]]=[list[j],list[i]];changed()}return
 }
 if(op==='preview'||op==='previousPreview'){
  const previous=op==='previousPreview';
  const policy=previous?state?.previous:draft;
  if(!policy)return;
  const batch=await api('preview',{policy});
  const description=previous?t("Lote de nftables generado a partir de la revisión anterior guardada."):t("Lote de nftables generado a partir del borrador de esta sesión.");
  modal(previous?t("JSON Anterior"):t("JSON Actual"),`<p class="muted">${description}</p><pre>${esc(JSON.stringify(batch,null,2))}</pre>`);
  return;
 }
 if(op==='compare'){
  modal(t("Comparar configuración"),`<div class="split">${[state.active||blank(),draft].map((p,i)=>`<div><h3>${i?t("Borrador"):t("Activa")}</h3><pre>${esc(JSON.stringify(p,null,2))}</pre></div>`).join('')}</div>`);return
 }
 if(op==='newUser'){
  modal(t("Crear usuario"),input('name',t("Usuario"))+select('role',t("Rol"),['viewer','auditor','editor','operator','admin'])+input('password',t("Contraseña"),'','password')+input('repeat',t("Repetir contraseña"),'','password'),t("Crear"),async o=>{await api('add_user',o);render()});return
 }
 if(op==='remove'){if(confirm(t("¿Eliminar el usuario {0}?",arg))){await api('remove_user',{name:arg});render()}return}
 if(op==='confirm_listen'){await api(op);await reload();return}
 if(op==='discard'){
  if(!dirty||!confirm(t("¿Descartar tus cambios sin guardar? Se conservará la última revisión guardada.")))return;
  draft=structuredClone((state.staged||state.active)||blank());
  importReview=false;dirty=false;ruleEditor=null;
  render();
  return
 }
 if(op==='apply'||op==='revert'){
  const p=op==='apply'?state.staged:state.previous;
  const replacing=op==='apply'&&state.external?.nftables.some(row=>row.table?.family==='inet'&&row.table.name===state.managed_table);
  const otherTables=op==='apply'&&state.external?.nftables.some(row=>row.table&&(row.table.family!=='inet'||row.table.name!==state.managed_table));
  modal(op==='apply'?t("Aplicar política"):t("Restaurar política anterior"),`<p>${p?t("Se instalarán {0} reglas activas en inet {1}.",p.rules.filter(r=>r.enabled).length,esc(state.managed_table)):t("Se retirará la tabla inet {0}.",esc(state.managed_table))}${op==='revert'&&state.staged?" "+t("La revisión guardada pendiente se descartará al confirmar."):''}${replacing?" "+t("La tabla existente se sustituirá al aplicar; si se cancela o caduca, se restaurará."):''}${otherTables?" "+t("Las demás tablas existentes seguirán activas y sus políticas pueden afectar al tráfico."):''} ${t("Podrías perder acceso a la consola. Abre otra conexión HTTPS y confirma en menos de 30 segundos o se restaurará la política anterior.")}</p><pre>${esc(JSON.stringify(p,null,2))}</pre>`,t("Continuar"),async()=>{await api(op,{version:state.version});await reload()});return
 }
 if(op==='cancel'&&!confirm(t("¿Cancelar esta instalación y restaurar la política confirmada?")))return;
 await api(op,{version:state.version,policy:op==='update'?draft:undefined});
 await reload()
}
document.addEventListener('click',e=>{
 const openPicker=ruleEditor?.querySelector('[data-picker][aria-expanded="true"]');
 if(openPicker&&!openPicker.closest('[data-operand]').contains(e.target))closePicker(ruleEditor);
 const logPicker=$('#log-object-picker');
 if(logPicker&&!logPicker.hidden&&!e.target.closest('#log-object-picker,[data-op=logPicker]')){logPicker.hidden=true;$('[data-op=logPicker]')?.setAttribute('aria-expanded','false')}
 const btn=e.target.closest('button[data-op]');
 if(btn){action(...btn.dataset.op.split(':')).catch(e=>notice(e.message));return}
 const eventRow=e.target.closest('[data-log]');if(eventRow){logView.selected=eventRow.dataset.log;logResults();return}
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
let columnResize=null;
let draggedColumn=null;
document.addEventListener('pointerdown',e=>{
 const handle=e.target.closest('.col-resizer');
 if(!handle)return;
 if(e.detail>1)return;
 const header=handle.closest('th'),table=header?.closest('table'),col=table?.querySelectorAll('col')[header.cellIndex];
 if(!col)return;
 const width=col.getBoundingClientRect().width;
 if(!table.dataset.widthsInitialized){
  const cols=[...table.querySelectorAll('col')],tableWidth=table.getBoundingClientRect().width;
  cols.forEach(c=>c.style.width=`${c.getBoundingClientRect().width}px`);
  table.style.width=`${tableWidth}px`;table.dataset.widthsInitialized='true';
 }
 columnResize={handle,col,table,startX:e.clientX,startWidth:width};
 table.classList.add('resizing');handle.setPointerCapture(e.pointerId);e.preventDefault();
});
document.addEventListener('dblclick',e=>{
 const handle=e.target.closest('.col-resizer');
 if(!handle)return;
 const header=handle.closest('th'),table=header?.closest('table'),index=header?.cellIndex,col=table?.querySelectorAll('col')[index];
 if(!col)return;
 const cells=[...table.querySelectorAll(`tr > :nth-child(${index+1})`)];
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
 if(!ctx)return;
 let width=54;
 for(const cell of cells){
  const style=getComputedStyle(cell);
  ctx.font=style.font;
  const text=cell.innerText||cell.textContent||'';
  width=Math.max(width,ctx.measureText(text).width+parseFloat(style.paddingLeft)+parseFloat(style.paddingRight)+12);
 }
 width=Math.ceil(Math.min(width,700));col.style.width=`${width}px`;
 const widths=Object.fromEntries([...table.querySelectorAll('col')].map((c,i)=>[c.dataset.column??i,Math.round(c.getBoundingClientRect().width)]));const id=table.querySelector('tbody')?.id||'';user.preferences={...(user.preferences||{}),columnWidths:{...(user.preferences?.columnWidths||{}),[id]:widths}};try{localStorage.setItem(table.dataset.widthKey,JSON.stringify(widths))}catch{}savePreferences();
});
document.addEventListener('pointermove',e=>{
 if(!columnResize)return;
 const width=Math.max(54,columnResize.startWidth+e.clientX-columnResize.startX);
 columnResize.col.style.width=`${width}px`;
});
document.addEventListener('pointerup',()=>{
 if(!columnResize)return;
 const {table,handle}=columnResize;table.classList.remove('resizing');
 const widths=Object.fromEntries([...table.querySelectorAll('col')].map((col,i)=>[col.dataset.column??i,Math.round(col.getBoundingClientRect().width)]));const id=table.querySelector('tbody')?.id||'';user.preferences={...(user.preferences||{}),columnWidths:{...(user.preferences?.columnWidths||{}),[id]:widths}};try{localStorage.setItem(table.dataset.widthKey,JSON.stringify(widths))}catch{}savePreferences();
 columnResize=null;
});
document.addEventListener('pointercancel',()=>{if(columnResize){columnResize.table.classList.remove('resizing');columnResize=null}});
document.addEventListener('dragstart',e=>{
 const header=e.target.closest('table[data-reorderable="true"] th[draggable="true"]');
 if(header&&!e.target.closest('.col-resizer')){
  draggedColumn={table:header.closest('table'),index:Number(header.dataset.column)};
  header.classList.add('column-dragging');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',`column:${draggedColumn.index}`);return;
 }
 const row=e.target.closest('tr[draggable="true"][data-row]');
 if(!row||!edit())return;
 draggedRuleId=draft.rules[Number(row.dataset.row)]?.id||'';
 if(!draggedRuleId){e.preventDefault();return}
 e.dataTransfer.effectAllowed='move';
 e.dataTransfer.setData('text/plain',draggedRuleId);
 row.classList.add('dragging');
});
document.addEventListener('dragover',e=>{
 const header=e.target.closest('table[data-reorderable="true"] th[draggable="true"]');
 if(draggedColumn&&header&&header.closest('table')===draggedColumn.table){e.preventDefault();e.dataTransfer.dropEffect='move';draggedColumn.table.querySelectorAll('th.column-drop-target').forEach(th=>th.classList.remove('column-drop-target'));header.classList.add('column-drop-target');return}
 const row=e.target.closest('tr[draggable="true"][data-row]');
 if(!draggedRuleId||!row||row.dataset.chain!==draft.rules.find(r=>r.id===draggedRuleId)?.chain)return;
 e.preventDefault();
 e.dataTransfer.dropEffect='move';
 document.querySelectorAll('tr.drag-over').forEach(el=>el.classList.remove('drag-over'));
 row.classList.add('drag-over');
});
document.addEventListener('drop',e=>{
 const header=e.target.closest('table[data-reorderable="true"] th[draggable="true"]');
 if(draggedColumn&&header&&header.closest('table')===draggedColumn.table){
  e.preventDefault();const table=draggedColumn.table,from=draggedColumn.index,to=Number(header.dataset.column);
  if(from!==to){
   const move=(parent,selector)=>{const items=[...parent.querySelectorAll(selector)],source=items.find(el=>Number(el.dataset.column)===from),target=items.find(el=>Number(el.dataset.column)===to);if(source&&target)parent.insertBefore(source,from<to?target.nextSibling:target)};
   move(table.querySelector('colgroup'),'col[data-column]');move(table.querySelector('thead tr'),'th[data-column]');
   table.querySelectorAll('tbody tr[data-row],tbody tr[data-log]').forEach(row=>move(row,'td[data-col]'));
   const order=[...table.querySelectorAll('colgroup col')].map(col=>Number(col.dataset.column));
   const events=table.querySelector('tbody')?.id==='events',preference=events?'eventsColumnOrder':'columnOrder',storage=events?'runfwEventsColumnOrder':'runfwPolicyColumnOrder';
   user.preferences={...(user.preferences||{}),[preference]:order};try{localStorage.setItem(storage,JSON.stringify(order))}catch{}savePreferences();
  }
  table.querySelectorAll('th.column-drop-target,th.column-dragging').forEach(th=>th.classList.remove('column-drop-target','column-dragging'));draggedColumn=null;return;
 }
 const row=e.target.closest('tr[draggable="true"][data-row]');
 if(!draggedRuleId||!row||row.dataset.chain!==draft.rules.find(r=>r.id===draggedRuleId)?.chain)return;
 e.preventDefault();
 const targetId=draft.rules[Number(row.dataset.row)]?.id;
 if(!targetId||targetId===draggedRuleId)return;
 const from=draft.rules.findIndex(r=>r.id===draggedRuleId);
 const [moved]=draft.rules.splice(from,1);
 let to=draft.rules.findIndex(r=>r.id===targetId);
 if(e.clientY>row.getBoundingClientRect().top+row.offsetHeight/2)to++;
 draft.rules.splice(to,0,moved);
 changed();
});
document.addEventListener('dragend',()=>{
 document.querySelectorAll('th.column-dragging,th.column-drop-target').forEach(el=>el.classList.remove('column-dragging','column-drop-target'));draggedColumn=null;
 draggedRuleId='';
 document.querySelectorAll('tr.dragging,tr.drag-over').forEach(el=>el.classList.remove('dragging','drag-over'));
});
document.addEventListener('keydown',e=>{
 if(page==='logs'&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'){e.preventDefault();$('#log-query')?.focus();return}
 if(e.target.matches('[data-log]')&&['Enter',' '].includes(e.key)){e.preventDefault();logView.selected=e.target.dataset.log;logResults();return}
 if(e.key==='Escape'&&ruleEditor?.isConnected&&!dlg.open){
  e.preventDefault();
  if(ruleEditor.querySelector('[aria-expanded="true"]'))closePicker(ruleEditor,true);
  else closeRule();
 }
});
function filterTableRows(id,query){
 const list=document.getElementById(id);if(!list)return;
 for(const el of list.children){
  if(el.classList.contains('group'))continue;
  if(el.classList.contains('policy-group')){el.hidden=collapsedChains[tab]?.has(el.dataset.chain)||false;continue}
  el.hidden=(id==='rules'&&(collapsedChains[tab]?.has(el.dataset.chain)||collapsedPolicyGroups.has(el.dataset.group)))||!el.textContent.toLowerCase().includes(query.toLowerCase());
 }
}
document.addEventListener('input',e=>{
 const id=e.target.dataset.filter;if(!id)return;
 filterTableRows(id,e.target.value);
});
window.addEventListener('beforeunload',e=>{if(dirty||ruleEditor&&edit()){e.preventDefault();e.returnValue=true}});
start().catch(e=>notice(e.message));

