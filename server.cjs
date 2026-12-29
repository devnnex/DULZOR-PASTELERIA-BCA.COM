const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');
const { createPushService } = require('./push-service.cjs');
const { ADMIN_PASSWORD, SHEET_SECRET, SHEET_URL, OPENAI_API_KEY, MODEL_WEBHOOK } = process.env;
if (!ADMIN_PASSWORD || !SHEET_SECRET) throw Error('Inicia con npm start');
const prompts = {
 design:'¿Qué diseño tienes en mente? Puedes describirlo o adjuntar una foto.',
 date:'¿Para qué fecha es el evento?', flavor:'¿Qué sabor te gustaría?',
 people:'¿Para cuántas personas? Si aún no lo sabes, escribe «por definir».',
 name:'¿A qué nombre dejamos la solicitud?', contact:'¿A qué teléfono o correo podemos enviarte la cotización?'
};
const items = {
 design:'Diseño de la torta o foto de referencia',
 date:'Fecha del evento', flavor:'Sabor de la torta',
 people:'Cantidad de personas, si ya la sabes',
 name:'Nombre del cliente', contact:'Teléfono o correo para enviarte la cotización'
};
function pedirDatos(fields) {
 const pendientes = Object.keys(items).filter(k=>!fields[k]);
 if (!pendientes.length) return 'Revisa los datos antes de enviar tu solicitud.';
 const torta = pendientes.filter(k=>k!=='name' && k!=='contact');
 const grupo = torta.length ? torta : pendientes;
 if (grupo.length===1 || (!MODEL_WEBHOOK && !OPENAI_API_KEY)) return prompts[grupo[0]];
 const intro = torta.length ? 'Para cotizar tu torta, cuéntame estos detalles' : 'Para enviarte la cotización, compárteme estos datos';
 return intro+':\n'+grupo.map(k=>'• '+items[k]).join('\n');
}
const file = 'private/data.json';
const data = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {orders:[],subs:[],sent:{},drafts:{}};
function save(){fs.writeFileSync(file+'.tmp',JSON.stringify(data));fs.renameSync(file+'.tmp',file);}
data.pendingPush ||= {};
data.deviceTokens ||= {};
data.paid ||= {};
const reminderInterval=3*60*60*1000;
if(!data.reminder){data.reminder={slot:Date.now()+reminderInterval,retry:0};save();}
const push = createPushService({keysPath:'private/vapid.json',subject:process.env.VAPID_SUBJECT || 'https://localhost/',store:{
 listSubscriptions:()=>data.subs, saveSubscription:r=>{data.subs=data.subs.filter(s=>s.endpoint!==r.endpoint).concat(r);save();},
 removeSubscription:e=>{data.subs=data.subs.filter(s=>s.endpoint!==e);save();},pushWasSent:k=>data.sent[k],markPushSent:k=>{data.sent[k]=true;save();}
}});
let delivering=false;
async function deliverPending(){
 if(delivering)return;
 delivering=true;
 try{
   for(const [id,job] of Object.entries(data.pendingPush)){
     if(Date.now()-job.created>86400000){delete data.pendingPush[id];save();continue;}
     if(job.next>Date.now())continue;
     try {
       const result=await push.sendRequest({source:'backend',committed:true,request:{id,date:job.date}});
       if(result.recipients && !result.failed && (result.sent || result.duplicates)){
         delete data.pendingPush[id];save();continue;
       }
     }catch{console.error('Aviso pendiente de reintento');}
     job.attempts++;
     job.next=Date.now()+Math.min(300000,10000*2**Math.min(job.attempts,5));
     save();
   }
 }finally{delivering=false;}
}
setInterval(()=>deliverPending().catch(()=>console.error('No se pudo guardar la cola de avisos')),10000).unref();
async function sheet(action,values={}){
 const r=await fetch(SHEET_URL,{method:'POST',body:JSON.stringify({secret:SHEET_SECRET,action,...values}),signal:AbortSignal.timeout(40000)});
 const body=await r.json();if(!r.ok||body.error)throw Object.assign(Error('Sheets no disponible'),{sheetError:body.error});return body;
}
async function listOrders(){
 const rows=SHEET_URL?(await sheet('list')).orders:[...data.orders].reverse();
 return rows.map(({photo,foto,...o})=>({...o,
   estado:data.paid[o.id]&&o.estado==='Reservada'?'Pagada':o.estado,
   hasPhoto:!!(photo||foto||fs.existsSync(photoPath(o.id)))
 }));
}
function photoPath(id){
 if(typeof id!=='string'||!/^DZ-[\da-f-]{1,40}$/i.test(id))throw Error('Pedido desconocido');
 return path.join('private','photo-'+id+'.txt');
}
async function orderPhoto(id){
 const filename=photoPath(id);
 if(fs.existsSync(filename))return {photo:fs.readFileSync(filename,'utf8')};
 if(!SHEET_URL)return {photo:data.orders.find(o=>o.id===id)?.photo||null};
 return sheet('photo',{id});
}
const photoData=/^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/]+={0,2}$/;
async function changeState(id,estado){
 if(SHEET_URL){
   try{await sheet('state',{id,estado});}
   catch(e){
     if(estado!=='Pagada'||e.sheetError!=='Operación inválida')throw e;
     // Older sheet deployments only support the reservation state.
     await sheet('state',{id,estado:'Reservada'});
     data.paid[id]=true;save();return {ok:true};
   }
   delete data.paid[id];
 }else{
   const order=data.orders.find(o=>o.id===id);if(!order)throw Error('Pedido desconocido');
   order.estado=estado;
 }
 save();return {ok:true};
}
const stateWrites=new Map();
function serializeState(id,operation){
 const previous=stateWrites.get(id)||Promise.resolve();
 const pending=previous.catch(()=>{}).then(operation);
 stateWrites.set(id,pending);
 return pending.finally(()=>{if(stateWrites.get(id)===pending)stateWrites.delete(id);});
}
async function syncPaid(){
 if(!SHEET_URL||!Object.keys(data.paid).length)return;
 const {orders}=await sheet('list');
 for(const id of Object.keys(data.paid)){
   await serializeState(id,async()=>{
     if(!data.paid[id])return;
     if(orders.find(o=>o.id===id)?.estado==='Reservada'){
       try{await sheet('state',{id,estado:'Pagada'});}
       catch(e){if(e.sheetError==='Operación inválida')return;throw e;}
     }
     delete data.paid[id];save();
   });
 }
}
setInterval(()=>syncPaid().catch(()=>console.error('Sincronización de pagos pendiente')),15*60000).unref();
let checkingReminders=false;
async function remind(){
 const schedule=data.reminder,now=Date.now();
 if(checkingReminders||now<Math.max(schedule.slot,schedule.retry))return;
 checkingReminders=true;
 try{
   const orders=await listOrders();
   const count=orders.filter(o=>['Pendiente','Cotizada'].includes(o.estado)).length;
   if(count){
     const result=await push.sendReminder(schedule.slot,count);
     if(result.failed)throw Error('Entrega pendiente');
   }
   schedule.slot=now+reminderInterval;schedule.retry=0;save();
 }catch{schedule.retry=now+5*60000;save();}
 finally{checkingReminders=false;}
}
setInterval(()=>remind().catch(()=>console.error('Recordatorio pendiente')),30000).unref();
async function interpret(d,message,key){
 if(!MODEL_WEBHOOK && !OPENAI_API_KEY)return {fields:{[key]:message}};
 const messages=[{role:'system',content:fs.readFileSync('prompt.txt','utf8')},{role:'user',content:JSON.stringify({datos:d.fields,pregunta:pedirDatos(d.fields),mensaje:message})}];
 const r=await fetch(MODEL_WEBHOOK || 'https://api.openai.com/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(MODEL_WEBHOOK?SHEET_SECRET:OPENAI_API_KEY)},body:JSON.stringify(MODEL_WEBHOOK?{messages}:{model:'gpt-4o-mini',response_format:{type:'json_object'},temperature:0.35,messages}),signal:AbortSignal.timeout(30000)});
 if(!r.ok)throw Error('Modelo no disponible');const v=await r.json();return JSON.parse(MODEL_WEBHOOK?v.output:v.choices[0].message.content);
}
async function transcribeVoice(audio){
 const match=typeof audio==='string'&&/^data:audio\/(webm|mp4|ogg)(?:;codecs=[\w.-]+)?;base64,([\w+/]+={0,2})$/.exec(audio);
 if(!match||!OPENAI_API_KEY)throw Object.assign(Error('No se pudo recibir la nota de voz.'),{status:422});
 const bytes=Buffer.from(match[2],'base64');
 if(!bytes.length||bytes.length>1700000)throw Object.assign(Error('La nota de voz supera el tamaño permitido.'),{status:422});
 const form=new FormData();
 form.set('model','gpt-transcribe');
 form.set('prompt','Conversación en español colombiano para una pastelería. Transcribe fielmente los teléfonos, correos y fechas que diga el cliente. Conserva todos los dígitos aunque se dicten separados.');
 form.set('file',new Blob([bytes],{type:'audio/'+match[1]}),'voz.'+(match[1]==='mp4'?'m4a':match[1]));
 const response=await fetch('https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:{Authorization:'Bearer '+OPENAI_API_KEY},body:form,signal:AbortSignal.timeout(35000)});
 if(!response.ok)throw Error('Transcripción no disponible');
 const {text}=await response.json();
 if(!text?.trim())throw Object.assign(Error('No se entendió la grabación. Intenta hablar más cerca del micrófono.'),{status:422});
 return text.trim();
}
function normalizeContact(value){
 if(typeof value!=='string')return '';
 const direct=value.trim().toLowerCase();
 const email=direct.match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/i);
 if(email)return email[0];
 const spoken=direct.replace(/\s+arroba\s+/g,'@').replace(/\s+punto\s+/g,'.');
 const spokenEmail=spoken.match(/[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/i);
 if(spokenEmail)return spokenEmail[0];
 const digits=['cero','uno','dos','tres','cuatro','cinco','seis','siete','ocho','nueve'];
 const numeral=direct.replace(/\b(cero|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)\b/g,word=>digits.indexOf(word)).replace(/\bm[aá]s\s+(?=\d)/g,'+');
 for(const match of numeral.matchAll(/\+?\(?\d(?:[\d\t ,().-]*\d)?/g)){
   const candidate=match[0].replace(/[^+\d]/g,'').replace(/^00/,'+');
   if(/^\+?[1-9]\d{9,14}$/.test(candidate))return candidate;
 }
 return '';
}
const busy=new Set();
const chatLifetime=24*60*60*1000;
data.chatReceipts ||= {};

function pruneChat(){
 const now=Date.now();
 let changed=false;
 for(const [session,draft] of Object.entries(data.drafts)){
   if(busy.has(session))continue;
   if(draft.done){
     data.chatReceipts[session]={orderId:draft.id,expiresAt:now+chatLifetime};
     delete data.drafts[session];
   }else if(!draft.lastActive){
     draft.lastActive=now;
   }else if(draft.lastActive+chatLifetime<=now){
     delete data.drafts[session];
   }else continue;
   changed=true;
 }
 for(const [session,receipt] of Object.entries(data.chatReceipts)){
   if(receipt.expiresAt<=now){delete data.chatReceipts[session];changed=true;}
 }
 if(changed)save();
}
pruneChat();
setInterval(pruneChat,10*60*1000).unref();

function chatReceipt(orderId){
 return {fields:{},done:true,ready:true,reply:'Recibimos tu solicitud '+orderId+'. El equipo te contactará entre semana con la cotización.'};
}

const limits = new Map();
function withinLimit(id, maximum) {
 const now = Date.now();
 let entry = limits.get(id);
 if (!entry || entry.until < now) {
   entry = {until:now + 60000,count:0};
   limits.set(id,entry);
 }
 return ++entry.count <= maximum;
}
setInterval(()=>{for(const [id,entry] of limits)if(entry.until<Date.now())limits.delete(id);},60000).unref();
async function api(p,b,req){
 const ip = req.headers['x-real-ip'] || req.socket.remoteAddress;
 if(p==='/api/device/renew'){
   if(!withinLimit('renew:'+ip,20)||typeof b.device!=='string'||!Object.hasOwn(data.deviceTokens,b.device)||data.deviceTokens[b.device]!==b.token)throw Object.assign(Error('Dispositivo desconocido'),{status:401});
   return push.subscribe({owner_id:'dulzor',device_id:b.device,subscription:b.subscription});
 }
 if(p.startsWith('/api/admin/')){
   if(req.headers.authorization!=='Bearer '+ADMIN_PASSWORD){
     if(!withinLimit('login:'+ip,8))throw Object.assign(Error('Espera un minuto antes de volver a intentar.'),{status:429});
     throw Object.assign(Error('Clave incorrecta'),{status:401});
   }
   if(p.endsWith('/list'))return {orders:await listOrders(),key:push.publicKey};
   if(p.endsWith('/photo')){
     if(b.photo!==undefined){
       const filename=photoPath(b.id);
       if(typeof b.photo!=='string'||!photoData.test(b.photo)||!(await listOrders()).some(o=>o.id===b.id))
         throw Error('Foto o pedido inválido');
       fs.writeFileSync(filename,b.photo);
       return {photo:b.photo};
     }
     const result=await orderPhoto(b.id);
     return {photo:photoData.test(result.photo||'')?result.photo:null};
   }
   if(p.endsWith('/test-push'))return {accepted:await push.testDevice('dulzor',b.device)};
   if(p.endsWith('/subscribe')){
     await push.subscribe({owner_id:'dulzor',device_id:b.device,subscription:b.subscription});
     const deviceToken=data.deviceTokens[b.device] ||= crypto.randomBytes(32).toString('base64url');
     save();
     return {deviceToken};
   }
   if(p.endsWith('/state') && ['Pendiente','Cotizada','Reservada','Pagada','Cancelada'].includes(b.estado))
     return serializeState(b.id,()=>changeState(b.id,b.estado));
 }
 if(p!=='/api/chat'||typeof b.session!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(b.session))throw Error('Solicitud inválida');
 if(!withinLimit('chat:'+ip,45))throw Object.assign(Error('Espera un minuto antes de continuar.'),{status:429});
 if(busy.has(b.session))throw Error('Espera un momento');busy.add(b.session);
 try{
 const receipt=data.chatReceipts[b.session];
 if(receipt?.expiresAt>Date.now())return chatReceipt(receipt.orderId);
 const d=data.drafts[b.session] ||= {id:'DZ-'+crypto.randomUUID().slice(0,12),fields:{}};
 d.lastActive=Date.now();
 const next=()=>Object.keys(prompts).find(k=>!d.fields[k]);
 let reply='';
 if(b.confirm && !next()){
   const order={...d.fields,id:d.id,creado:new Date().toISOString(),estado:'Pendiente',photo:d.photo};
   if(SHEET_URL)await sheet('create',{id:d.id,order});else if(!data.orders.some(o=>o.id===d.id))data.orders.push(order);
   if(d.photo)fs.writeFileSync(photoPath(d.id),d.photo);
   data.chatReceipts[b.session]={orderId:d.id,expiresAt:Date.now()+chatLifetime};
   delete data.drafts[b.session];
   data.pendingPush[d.id]={created:Date.now(),next:0,attempts:0,date:d.fields.date};save();
   void deliverPending().catch(()=>console.error('Aviso pendiente de reintento'));
   return chatReceipt(d.id);
 }else if(b.edit && Object.hasOwn(prompts,b.edit)){delete d.fields[b.edit];if(b.edit==='design')delete d.photo;}
 else if(typeof b.photo==='string' && photoData.test(b.photo)){d.photo=b.photo;d.fields.design ||= 'Foto de referencia adjunta';}
 else if((b.message || b.audio) && next()){
 const message=b.audio?await transcribeVoice(b.audio):String(b.message);
 const key=next();
 const directContact=key==='contact'?normalizeContact(message):'';
 const v=directContact?{fields:{contact:directContact}}:await interpret(d,message.slice(0,1500),key);
 for(const [k,s] of Object.entries(v.fields||{})){
   if(!Object.hasOwn(prompts,k)||typeof s!=='string'||!s.trim())continue;
   const value=k==='contact'?normalizeContact(s):s.trim().slice(0,1500);
   if(value)d.fields[k]=value;
 }
 reply=String(v.reply||'').slice(0,500);
 if(key==='contact'&&!d.fields.contact&&!reply)reply='Puedes dictar el número dígito por dígito o escribirlo como 3001234567. También puedes compartir un correo.';
 }
 if (!Object.keys(d.fields).length && !b.message && !b.photo) reply='¡Hola! Gracias por pensar en Dulzor para tu celebración. 🤎';
 save();return {fields:d.fields,done:false,ready:!next(),...(!Object.keys(b).some(k=>k!=='session')?{photo:d.photo||null}:{}),reply:[reply,pedirDatos(d.fields)].filter(Boolean).join('\n\n')};
 }finally{busy.delete(b.session);}
}
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.webmanifest':'application/manifest+json','.png':'image/png','.ttf':'font/ttf','.svg':'image/svg+xml'};
http.createServer(async(req,res)=>{
 try{
 let p=new URL(req.url,'http://localhost').pathname;
 if(req.method==='POST' && p.startsWith('/api/')){
 let size=0,parts=[];for await(const part of req){size+=part.length;if(size>2400000)throw Error('Imagen demasiado grande');parts.push(part);}
 const v=await api(p,JSON.parse(Buffer.concat(parts)),req);res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(v));return;
 }
 if(p==='/')p='/index.html';if(p==='/admin')p='/admin.html';
 if(!/^\/[a-zA-Z0-9._-]+$/.test(p)||!mime[path.extname(p)]||!fs.existsSync('public'+p)){res.writeHead(404).end();return;}
 const filename='public'+p;
 const stat=fs.statSync(filename);
 const etag='W/"'+stat.size+'-'+stat.mtimeMs+'"';
 res.setHeader('Content-Type',mime[path.extname(p)]);
 res.setHeader('ETag',etag);
 res.setHeader('Cache-Control',/\.(?:png|svg|ttf)$/.test(p)?'public, max-age=86400':'no-cache');
 if(req.headers['if-none-match']===etag){res.writeHead(304).end();return;}
 fs.createReadStream(filename).pipe(res);
 }catch(e){res.writeHead(e.status||400,{'Content-Type':'application/json'}).end(JSON.stringify({error:[401,422,429].includes(e.status)?e.message:'No se pudo completar. Revisa los datos e intenta de nuevo.'}));}
}).listen(Number(process.env.PORT||4187),process.env.HOST||'127.0.0.1');
