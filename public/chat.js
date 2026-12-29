let session=localStorage.dulzorChat ||= crypto.randomUUID();
function bubble(text,mine=false){const n=node('p',text);n.className=mine?'bubble mine':'bubble';el('messages').append(n);n.scrollIntoView({block:'nearest'});}
let sending=false;
async function turn(body={}){
 if(sending)return;sending=true;el('status').textContent='Un momento…';
 const outgoing=body.message || (body.photo?'Foto de referencia adjunta':'');
 if(outgoing)bubble(outgoing,true);
 if(body.message)el('message').value='';
 try{
 const v=await post('chat',{...body,session});
 el('actions').replaceChildren();
 if(v.ready || (!Object.keys(body).length && Object.keys(v.fields).length))bubble(summary(v.fields));
 bubble(v.reply);el('composer').hidden=v.ready;el('status').textContent='';
 if(v.ready){
 const btn=node('button',v.done?'Nueva solicitud':'Enviar solicitud');
 btn.onclick=()=>{if(v.done){localStorage.removeItem('dulzorChat');location.reload();}else turn({confirm:true});};
 el('actions').append(btn);
 if(!v.done){const select=node('select','');select.ariaLabel='Corregir un dato';select.add(new Option('Corregir un dato',''));for(const [k,l] of Object.entries(labels))select.add(new Option(l,k));select.onchange=()=>turn({edit:select.value});el('actions').append(select);}
 }
 }catch(e){
 if(outgoing)el('messages').lastElementChild?.remove();
 if(body.message && !el('message').value)el('message').value=body.message;
 el('status').textContent=e.message;
 }finally{sending=false;}
}
el('composer').onsubmit=e=>{e.preventDefault();const message=el('message').value.trim();if(message)turn({message});};
el('photo').onchange=e=>{const f=e.target.files[0];if(!f)return;if(f.size>1700000){el('status').textContent='Selecciona una imagen de hasta 1,7 MB.';return;}const reader=new FileReader();reader.onload=()=>turn({photo:reader.result});reader.readAsDataURL(f);};
turn();
