let token=sessionStorage.dulzorAdmin;
let publicKey='', orders=[], filter=location.hash==='#recibidos'?'Recibidos':'Todos', revision=0;
const stateNames={Pendiente:'Recibido',Cotizada:'Cotizado',Reservada:'Confirmado',Pagada:'Pagado',Cancelada:'Cancelado'};
const groups={Todos:Object.keys(stateNames),Recibidos:['Pendiente','Cotizada'],Confirmados:['Reservada'],Pagados:['Pagada'],Cancelados:['Cancelada']};
const call=(p,b={})=>post('admin/'+p,b,token);
const showError=e=>{el('notice').textContent=e.message;};
function item(tag,cls,text=''){const n=node(tag,text);n.className=cls;return n;}
const previews=new Map();
function photoPreview(id){
 const box=item('div','reference'),open=item('button','photo-open','Ver foto de referencia');
 const dialog=item('dialog','photo-dialog'),title=node('h2','Foto de referencia');
 const close=node('button','Cerrar'),status=node('p',''),image=node('img',''),download=item('a','photo-download','Descargar foto');
 const replace=node('button','Adjuntar una copia'),picker=node('input','');
 picker.type='file';picker.accept='image/jpeg,image/png,image/webp';picker.hidden=true;replace.hidden=true;
 dialog.setAttribute('aria-label','Foto de referencia');status.setAttribute('role','status');
 image.alt='Diseño de referencia';image.hidden=true;download.hidden=true;
 close.onclick=()=>dialog.close();
 dialog.append(title,close,status,image,download,replace,picker);box.append(open,dialog);
 async function show(photo){
   const match=/^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/]+={0,2}$/.exec(photo||'');
   if(!match)throw Error('Foto vacía');
   image.src=photo;await image.decode();image.hidden=false;
   download.href=photo;download.download=id+'-referencia.'+(match[1]==='jpeg'?'jpg':match[1]);
   download.hidden=false;replace.hidden=true;status.textContent='';
 }
 function load(){
   if(!previews.has(id))previews.set(id,call('photo',{id}).then(v=>v.photo).catch(e=>{previews.delete(id);throw e;}));
   return previews.get(id);
 }
 function preload(){load().catch(()=>{});}
 open.addEventListener('pointerenter',preload,{once:true});
 open.addEventListener('focus',preload,{once:true});
 open.onclick=async()=>{
   dialog.showModal();status.textContent='Cargando foto…';
   try{
     const photo=await load();
     if(!photo){status.textContent='La foto guardada no tiene datos. Adjunta una copia para recuperarla.';replace.hidden=false;return;}
     await show(photo);
   }catch{status.textContent='No se pudo abrir la foto. Puedes volver a intentar o adjuntar una copia.';replace.hidden=false;}
 };
 replace.onclick=()=>picker.click();
 picker.onchange=()=>{
   const file=picker.files[0];picker.value='';if(!file)return;
   if(!file.size||file.size>1700000||!/^image\/(jpeg|png|webp)$/.test(file.type)){
     status.textContent='Selecciona una foto JPG, PNG o WebP de hasta 1,7 MB.';return;
   }
   const reader=new FileReader();
   reader.onload=async()=>{
     replace.disabled=true;
     try{
       const check=new Image();check.src=reader.result;await check.decode();
       const {photo}=await call('photo',{id,photo:reader.result});
       previews.set(id,Promise.resolve(photo));await show(photo);
     }catch{status.textContent='No se pudo guardar la copia. Revisa el archivo e intenta de nuevo.';}
     finally{replace.disabled=false;}
   };
   reader.readAsDataURL(file);
 };
 return box;
}
function contactLink(value){
 const text=String(value).trim();
 if(text.includes('@')){
   const link=item('a','contact',text);link.href='mailto:'+encodeURIComponent(text);return link;
 }
 const compact=text.replace(/[\s().-]/g,'');
 let number=compact.replace(/^(?:\+|00)/,'');
 if(compact===number && /^[36]\d{9}$/.test(number))number='57'+number;
 if(!/^[1-9]\d{7,14}$/.test(number))return item('span','contact',text);
 const link=item('a','contact','WhatsApp · '+text+' ↗');
 link.href='https://wa.me/'+number;link.target='_blank';link.rel='noopener noreferrer';return link;
}
function card(o){
 const a=item('article','order'),head=item('div','order-head'),body=item('div','order-body'),foot=item('div','order-foot');
 const badge=item('span','badge',stateNames[o.estado]||o.estado);badge.dataset.state=o.estado;
 head.append(item('span','code',o.id),badge);
 body.append(node('h2',o.name),item('div','meta-label','Diseño'),item('p','design',o.design));
 const dl=item('dl','details');
 for(const [label,value] of [['Fecha del evento',o.date],['Sabor',o.flavor],['Personas',o.people]]){
   const field=node('div','');field.append(node('dt',label),node('dd',value||'Por definir'));dl.append(field);
 }
 body.append(dl);
 if(o.contact)body.append(contactLink(o.contact));
 if(o.hasPhoto)body.append(photoPreview(o.id));
 const date=new Date(o.creado);const label=Number.isNaN(+date)?o.creado:date.toLocaleString('es-CO',{dateStyle:'short',timeStyle:'short',timeZone:'America/Bogota'});
 const select=node('select','');select.setAttribute('aria-label','Estado del pedido de '+o.name);
 for(const [value,label] of Object.entries(stateNames))select.add(new Option(label,value,false,value===o.estado));
 select.onchange=async()=>{select.disabled=true;try{await call('state',{id:o.id,estado:select.value});await refresh();}catch(e){select.value=o.estado;showError(e);}finally{select.disabled=false;}};
 foot.append(node('time','Recibido · '+label),select);a.append(head,body,foot);return a;
}
function render(){
 for(const button of el('filters').children){
   const k=button.dataset.filter;button.setAttribute('aria-pressed',String(k===filter));
   button.lastElementChild.textContent=k==='Todos'?orders.length:orders.filter(o=>groups[k].includes(o.estado)).length;
 }
 const shown=filter==='Todos'?orders:orders.filter(o=>groups[filter].includes(o.estado));
 el('orders').replaceChildren(...(shown.length?shown.map(card):[item('p','empty',orders.length?'No hay pedidos con este estado.':'Aún no hay solicitudes.')]));
}
for(const k of Object.keys(groups)){
 const button=node('button',k);button.dataset.filter=k;button.append(item('span','count'));button.onclick=()=>{filter=k;render();};el('filters').append(button);
}
async function refresh(){
 const current=++revision;
 const v=await call('list');if(current!==revision)return;
 const first=el('toolbar').hidden;
 publicKey=v.key;el('login').hidden=true;
 for(const id of ['toolbar','workspace','logout'])el(id).hidden=false;
 if(first||JSON.stringify(orders)!==JSON.stringify(v.orders)){orders=v.orders;render();}
 if(first)window.dispatchEvent(new Event('dulzor-login'));
}
el('login').onsubmit=async e=>{e.preventDefault();token=el('password').value;try{await refresh();sessionStorage.dulzorAdmin=token;el('password').value='';}catch(e){showError(e);}};
el('logout').onclick=()=>{delete sessionStorage.dulzorAdmin;location.reload();};
el('refresh').onclick=async()=>{el('refresh').disabled=true;el('refresh').textContent='Actualizando…';try{await refresh();}catch(e){showError(e);}finally{el('refresh').textContent='Actualizar';el('refresh').disabled=false;}};
function refreshVisible(){if(token&&!document.hidden&&!el('toolbar').hidden)refresh().catch(showError);}
setInterval(refreshVisible,30000);
document.addEventListener('visibilitychange',refreshVisible);
navigator.serviceWorker?.addEventListener('message',e=>{if(e.data?.type==='pedido')refreshVisible();});
navigator.serviceWorker?.addEventListener('message',e=>{if(e.data?.type==='recibidos'){filter='Recibidos';render();refreshVisible();}});
if(token)refresh().catch(showError);
