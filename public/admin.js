let token=sessionStorage.dulzorAdmin,publicKey;
const call=(p,b={})=>post('admin/'+p,b,token);
async function refresh(){
 const v=await call('list');publicKey=v.key;el('login').hidden=true;el('toolbar').hidden=false;el('orders').replaceChildren();
 if(!v.orders.length)el('orders').append(node('p','Aún no hay solicitudes.'));
 for(const o of v.orders){
 const a=node('article','');a.append(node('small',o.id+' · '+new Date(o.creado).toLocaleString('es-CO')),node('h2',o.name),node('p',summary(o)));
 if(o.photo){const img=document.createElement('img');img.src=o.photo;img.alt='Diseño de referencia';a.append(img);}
 if(o.foto?.startsWith('https://drive.google.com/')){const link=node('a','Abrir foto en Drive');link.href=o.foto;link.target='_blank';a.append(link);}
 const s=node('select','');s.ariaLabel='Estado del pedido';for(const k of ['Pendiente','Cotizada','Reservada','Cancelada'])s.add(new Option(k,k,false,k===o.estado));
 s.onchange=()=>call('state',{id:o.id,estado:s.value}).then(refresh).catch(e=>{s.value=o.estado;error(e);});a.append(s);el('orders').append(a);
 }
}
function error(e){el('notice').textContent=e.message;}
el('login').onsubmit=async e=>{e.preventDefault();token=el('password').value;try{await refresh();sessionStorage.dulzorAdmin=token;el('password').value='';el('notice').textContent='';}catch(e){error(e);}};
el('logout').onclick=()=>{delete sessionStorage.dulzorAdmin;location.reload();};
el('refresh').onclick=()=>refresh().catch(error);
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(error);
el('alerts').onclick=async()=>{try{
 if(!('PushManager' in window))throw Error('Abre el panel instalado desde la pantalla de inicio en un navegador compatible.');
 if(await Notification.requestPermission()!=='granted')throw Error('El navegador requiere permiso para los avisos.');
 const reg=await navigator.serviceWorker.ready;
 const sub=await reg.pushManager.getSubscription()||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))});
 await call('subscribe',{device:localStorage.dulzorDevice ||= crypto.randomUUID(),subscription:sub.toJSON()});el('notice').textContent='Avisos activados en este dispositivo.';
 }catch(e){error(e);}};
if(token)refresh().catch(error);
setInterval(()=>{if(token&&!document.hidden&&!el('toolbar').hidden)refresh().catch(error);},30000);
