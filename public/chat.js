const savedSession=localStorage.dulzorChat;
const session=savedSession || crypto.randomUUID();
function bubble(text,mine=false){const n=node('div',text);n.className=mine?'bubble mine':'bubble';el('messages').append(n);n.scrollIntoView({block:'nearest'});return n;}
async function writeReply(text){
 const n=bubble('');
 const log=el('messages');
 log.setAttribute('aria-busy','true');
 try {
   if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
     const words=text.match(/\S+\s*/gu)||[];
     for(let i=0;i<words.length;i+=2){
       const follow=log.scrollHeight-log.scrollTop-log.clientHeight<40;
       n.append(words.slice(i,i+2).join(''));
       if(follow)log.scrollTop=log.scrollHeight;
       await new Promise(resolve=>setTimeout(resolve,28));
     }
   }
   const lines=text.split('\n');
   const first=lines.findIndex(line=>line.startsWith('• '));
   if(first>=0 && lines.slice(first).every(line=>line.startsWith('• '))){
     const list=document.createElement('ul');
     for(const line of lines.slice(first))list.append(node('li',line.slice(2)));
     n.replaceChildren(lines.slice(0,first).join('\n'),list);
   }else n.textContent=text;
 }finally{log.setAttribute('aria-busy','false');}
}
let sending=false;
async function turn(body={},voice){
 if(sending)return false;sending=true;el('status').textContent=body.audio?'Escuchando tu nota…':'Dulzor está escribiendo…';
 el('composer').querySelector('[type=submit]').disabled=true;
 const outgoing=body.message || (body.photo?'Foto de referencia adjunta':'');
 const sent=voice?voiceBubble(voice,()=>turn(body,voice)):outgoing?bubble(outgoing,true):null;
 function preview(parent,src){
   const img=document.createElement('img');img.className='chat-photo';img.src=src;img.alt='Foto de referencia de la torta';parent.append(img);
 }
 if(body.photo)preview(sent,body.photo);
 if(body.message)el('message').value='';
 try{
 localStorage.dulzorChat=session;
 const v=await post('chat',{...body,session});
 sent?.querySelector('.voice-retry')?.remove();
 if(!Object.keys(body).length)el('welcome')?.remove();
 if(v.photo)preview(bubble('Foto de referencia adjunta',true),v.photo);
 el('actions').replaceChildren();
 if(v.done && body.confirm){
   const scene=document.createElement('img');
   scene.className='kitchen-scene';scene.src='/cocina.svg';
   scene.alt='Una pastelera lleva tu torta a la cocina.';scene.width=400;scene.height=112;
   el('messages').append(scene);
 }else if(v.ready || (!Object.keys(body).length && Object.keys(v.fields).length))bubble(summary(v.fields));
 el('status').textContent='';await writeReply(v.reply);el('composer').hidden=v.ready;
 if(v.ready){
 const btn=node('button',v.done?'Nueva solicitud':'Enviar solicitud');
 btn.onclick=()=>{if(v.done){localStorage.removeItem('dulzorChat');location.reload();}else turn({confirm:true});};
 el('actions').append(btn);
 if(!v.done){const select=node('select','');select.ariaLabel='Corregir un dato';select.add(new Option('Corregir un dato',''));for(const [k,l] of Object.entries(labels))select.add(new Option(l,k));select.onchange=()=>turn({edit:select.value});el('actions').append(select);}
 }
 return true;
 }catch(e){
 if(voice)sent.querySelector('.voice-retry').hidden=false;
 else sent?.remove();
 if(body.message && !el('message').value)el('message').value=body.message;
 el('status').textContent=e.message;
 return false;
 }finally{sending=false;el('composer').querySelector('[type=submit]').disabled=false;}
}
el('composer').onsubmit=e=>{e.preventDefault();const message=el('message').value.trim();if(message)turn({message});};
el('photo').onchange=e=>{const f=e.target.files[0];e.target.value='';if(!f)return;if(!/^image\/(jpeg|png|webp)$/.test(f.type)||!f.size||f.size>1700000){el('status').textContent='Selecciona una imagen JPG, PNG o WebP de hasta 1,7 MB.';return;}const reader=new FileReader();reader.onload=()=>turn({photo:reader.result});reader.readAsDataURL(f);};
if(savedSession)turn();
