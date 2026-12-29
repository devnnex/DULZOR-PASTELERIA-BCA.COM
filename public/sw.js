self.addEventListener('push',e=>{const v=e.data?.json();if(v?.type==='request.created')e.waitUntil(self.registration.showNotification('Nueva solicitud en Dulzor',{body:'Abre el panel para revisar el pedido.',tag:v.request.id,icon:'/icon-192.png'}));});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.openWindow('/admin.html'));});
