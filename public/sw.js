const shell='dulzor-panel-v2';
const assets=['/admin.html','/admin.css','/common.js','/admin.js','/admin-push.js','/marca.svg','/dm-sans-regular.ttf','/manifest.webmanifest','/icon-192.png','/icon-512.png'];
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(shell);await cache.addAll(assets);await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('dulzor-panel-')&&key!==shell)await caches.delete(key);
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||url.origin!==location.origin||!assets.includes(url.pathname))return;
 event.respondWith((async()=>{
   try{const response=await fetch(event.request);if(response.ok)(await caches.open(shell)).put(url.pathname,response.clone()).catch(()=>{});return response;}
   catch(e){const cached=await (await caches.open(shell)).match(url.pathname);if(cached)return cached;throw e;}
 })());
});
self.addEventListener('push',event=>event.waitUntil((async()=>{
 const v=event.data?.json();
 if(v?.type==='device.test'){await self.registration.showNotification('Avisos de Dulzor activos',{body:'Este dispositivo puede recibir avisos de pedidos.',tag:'dulzor-test',icon:'/icon-192.png',badge:'/badge-96.png'});return;}
 if(v?.type==='orders.reminder'){
   const count=Number(v.count);if(!Number.isSafeInteger(count)||count<1)return;
   await self.registration.showNotification('Dulzor · Pedidos por aceptar',{body:count===1?'Tienes una solicitud pendiente de revisión.':('Tienes '+count+' solicitudes pendientes de revisión.'),icon:'/icon-192.png',badge:'/badge-96.png',tag:'dulzor-pendientes',renotify:true,data:{filter:'recibidos'}});
   return;
 }
 if(v?.type!=='request.created')return;
 await self.registration.showNotification('Dulzor · Nueva torta por cotizar',{body:v.request.date?'Evento: '+v.request.date+'. Toca para ver la solicitud.':'Toca para revisar el diseño y los detalles del pedido.',tag:v.request.id,icon:'/icon-192.png',badge:'/badge-96.png',data:{filter:'recibidos'}});
 for(const client of await clients.matchAll({type:'window'}))client.postMessage({type:'pedido'});
})()));
self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil((async()=>{
 const panels=await clients.matchAll({type:'window',includeUncontrolled:true});
 const panel=panels.find(c=>['/admin','/admin.html'].includes(new URL(c.url).pathname));
 const received=event.notification.data?.filter==='recibidos';
 if(panel){await panel.focus();panel.postMessage({type:received?'recibidos':'pedido'});}else await clients.openWindow('/admin.html'+(received?'#recibidos':''));
})());});
self.addEventListener('pushsubscriptionchange',event=>event.waitUntil((async()=>{
 const cache=await caches.open('dulzor-device');const stored=await cache.match('/device-config');if(!stored)return;
 const {device,token,key}=await stored.json();
 const sub=event.newSubscription||await self.registration.pushManager.getSubscription()||await self.registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))});
 const r=await fetch('/api/device/renew',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({device,token,subscription:sub.toJSON()})});
 if(!r.ok)throw Error('No se pudo renovar la suscripción.');
})()));
