const prefCache='dulzor-device';
let synchronizing=false, installation;
const registration='serviceWorker' in navigator?navigator.serviceWorker.register('/sw.js').catch(()=>null):null;
function describe(text,disabled,active=false){
 const b=el('alerts');b.textContent=text;b.disabled=disabled;b.dataset.active=String(active);
 el('test-alert').hidden=!active;
}
function keyBytes(value){return Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));}
async function syncAlerts(ask=false){
 if(!publicKey||synchronizing)return;
 if(!registration||!('PushManager' in window)||!('Notification' in window)){
   describe('Cómo recibir avisos',false);if(ask)el('notice').textContent='En iPhone o iPad, añade este panel a la pantalla de inicio y ábrelo desde su icono. En otros dispositivos, usa un navegador compatible con notificaciones.';return;
 }
 synchronizing=true;
 try{
   let permission=Notification.permission;
   if(permission==='default'&&ask)permission=await Notification.requestPermission();
   if(permission==='denied'){
     describe('Avisos bloqueados',false);
     if(ask)el('notice').textContent='Permite las notificaciones de Dulzor en los ajustes del dispositivo o del navegador.';
     return;
   }
   if(permission!=='granted'){describe('Activar avisos',false);return;}
   describe('Conectando avisos…',true);
   if(!await registration)throw Error('No se pudo iniciar el servicio de avisos.');
   const reg=await navigator.serviceWorker.ready;
   const key=keyBytes(publicKey);
   let sub=await reg.pushManager.getSubscription();
   if(sub?.options.applicationServerKey && String(new Uint8Array(sub.options.applicationServerKey))!==String(key)){await sub.unsubscribe();sub=null;}
   sub ||= await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
   const device=localStorage.dulzorDevice ||= crypto.randomUUID();
   const {deviceToken}=await call('subscribe',{device,subscription:sub.toJSON()});
   const cache=await caches.open(prefCache);
   await cache.put('/device-config',new Response(JSON.stringify({device,token:deviceToken,key:publicKey})));
   describe('✓ Avisos activos',true,true);
   if(ask)el('notice').textContent='Este dispositivo recibirá los avisos de pedidos.';
 }catch(e){
   describe('Reconectar avisos',false);
   if(ask)showError(e);
 }finally{synchronizing=false;}
}
el('alerts').onclick=()=>syncAlerts(true);
el('test-alert').onclick=async()=>{
 const button=el('test-alert');button.disabled=true;
 try{
   const result=await call('test-push',{device:localStorage.dulzorDevice});
   el('notice').textContent=result.accepted?'Prueba enviada. Comprueba el centro de notificaciones del dispositivo.':'El servicio no aceptó el aviso. Vuelve a conectar este dispositivo.';
   if(!result.accepted)describe('Reconectar avisos',false);
 }catch(e){showError(e);}finally{button.disabled=false;}
};
window.addEventListener('dulzor-login',()=>syncAlerts());
window.addEventListener('online',()=>syncAlerts());
document.addEventListener('visibilitychange',()=>{if(!document.hidden && token)syncAlerts();});
setInterval(()=>{if(token&&!document.hidden && el('alerts').textContent==='Reconectar avisos')syncAlerts();},60000);
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installation=e;el('install').hidden=false;});
el('install').onclick=async()=>{if(installation){await installation.prompt();installation=null;el('install').hidden=true;}};
window.addEventListener('appinstalled',()=>{el('install').hidden=true;});
