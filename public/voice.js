const voiceButton=el('voice-start');
const voiceSwitch=el('switch-voice');
const recorderPanel=el('voice-recording');
const draftPanel=el('voice-draft');
let recording=false;
const clock=seconds=>Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');

function voiceBubble(voice,retry){
 const box=bubble('',true);
 box.classList.add('voice-note');
 const audio=new Audio(voice.url);
 audio.hidden=true;
 audio.preload='metadata';
 const play=node('button','▶');
 const wave=node('div','');
 wave.className='voice-wave';
 wave.setAttribute('aria-hidden','true');
 const bars=voice.peaks.map(peak=>{
   const bar=node('i','');bar.style.height=Math.max(3,peak*28)+'px';wave.append(bar);return bar;
 });
 const position=node('span',clock(voice.duration));
 const seek=node('input','');
 seek.type='range';seek.min=0;seek.max=voice.duration;seek.step=.01;seek.value=0;
 seek.setAttribute('aria-label','Posición de la nota de voz');
 const track=node('div','');track.className='voice-track';track.append(wave,seek,position);
 play.setAttribute('aria-label','Reproducir nota de voz');
 play.onclick=async()=>{
   if(!audio.paused){audio.pause();return;}
   try{await audio.play();}catch{el('status').textContent='No se pudo reproducir la nota.';}
 };
 audio.onplay=()=>{play.textContent='❚❚';play.setAttribute('aria-label','Pausar nota de voz');};
 audio.onpause=()=>{play.textContent='▶';play.setAttribute('aria-label','Reproducir nota de voz');};
 audio.ontimeupdate=()=>{
   seek.value=audio.currentTime;position.textContent=clock(audio.currentTime)+' / '+clock(voice.duration);
   bars.forEach((bar,i)=>bar.classList.toggle('played',i/bars.length<audio.currentTime/voice.duration));
 };
 seek.oninput=()=>{audio.currentTime=Number(seek.value);};
 const retryButton=node('button','Reintentar');retryButton.className='voice-retry';retryButton.hidden=true;
 retryButton.onclick=async()=>{if(sending)return;audio.pause();box.remove();await retry();};
 box.append(audio,play,track,retryButton);
 box.scrollIntoView({block:'nearest'});
 return box;
}

voiceButton.hidden=!(navigator.mediaDevices?.getUserMedia&&window.MediaRecorder);
voiceSwitch.hidden=voiceButton.hidden;
voiceSwitch.onclick=()=>voiceButton.click();

function showVoicePanel(panel=null){
 const active=!!panel;
 composer.hidden=active;
 recorderPanel.hidden=panel!==recorderPanel;
 draftPanel.hidden=panel!==draftPanel;
 welcome.inert=active;
 el('switch-chat').setAttribute('aria-pressed',String(!active));
 el('switch-chat').disabled=active;
 voiceSwitch.setAttribute('aria-pressed',String(active));
 voiceSwitch.disabled=active;
}

voiceButton.onclick=async()=>{
 if(recording||sending||composer.hidden)return;
 recording=true;voiceButton.disabled=true;voiceSwitch.disabled=true;
 let stream,context,frame,timer;
 try{
   stream=await navigator.mediaDevices.getUserMedia({audio:true});
   const mimeType=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(type=>MediaRecorder.isTypeSupported(type));
   const recorder=new MediaRecorder(stream,{...(mimeType?{mimeType}:{}),audioBitsPerSecond:48000});
   const parts=[],peaks=[];
   const canvas=el('voice-live'),draw=canvas.getContext('2d');
   let analyser,samples;
   try{
     const AudioEngine=window.AudioContext||window.webkitAudioContext;
     context=new AudioEngine();await context.resume();
     analyser=context.createAnalyser();samples=new Float32Array(analyser.fftSize);
     context.createMediaStreamSource(stream).connect(analyser);
   }catch{ /* Recording remains available if audio metering is unavailable. */ }
   if(sending||composer.hidden){release();return;}
   let review=false,lastSample=0,failed=false;
   const started=performance.now();
   function meter(now){
     const seconds=(now-started)/1000;
     if(now-lastSample>=70){
       lastSample=now;
       if(analyser){analyser.getFloatTimeDomainData(samples);peaks.push(Math.min(1,Math.sqrt(samples.reduce((sum,v)=>sum+v*v,0)/samples.length)*6));}
       el('voice-time').textContent=clock(seconds);
       draw.clearRect(0,0,canvas.width,canvas.height);draw.fillStyle='#874d3e';
       peaks.slice(-40).forEach((peak,i)=>{const h=Math.max(3,peak*32);draw.fillRect(i*5,(40-h)/2,3,h);});
     }
     frame=requestAnimationFrame(meter);
   }
   function stop(shouldReview){
     if(recorder.state==='inactive')return;
     review=shouldReview;recorder.stop();
   }
   recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};
   recorder.onerror=()=>{failed=true;el('status').textContent='No se pudo terminar la grabación.';stop(false);};
   recorder.onstop=()=>{
     release();
     if(!review||failed){showVoicePanel();return;}
     const duration=(performance.now()-started)/1000;
     const type=recorder.mimeType.split(';')[0];
     const data=new Blob(parts,{type});
     if(!data.size||duration<.4||data.size>1700000){showVoicePanel();el('status').textContent='Graba una nota de voz de hasta un minuto.';return;}
     const reader=new FileReader();
     reader.onload=()=>{
       const voice={url:reader.result,duration,peaks:Array.from({length:32},(_,i)=>peaks[Math.floor(i*peaks.length/32)]||0)};
       showVoiceDraft(voice);
     };
     reader.onerror=()=>{showVoicePanel();el('status').textContent='No se pudo leer la grabación.';};
     reader.readAsDataURL(data);
   };
   recorder.start();
   window.addEventListener('pagehide',stopOnLeave,{once:true});
   el('status').textContent='';el('voice-time').textContent='0:00';
   showVoicePanel(recorderPanel);
   el('voice-cancel').onclick=()=>stop(false);
   el('voice-stop').onclick=()=>stop(true);
   timer=setTimeout(()=>stop(true),60000);
   frame=requestAnimationFrame(meter);
   function stopOnLeave(){stop(false);stream.getTracks().forEach(track=>track.stop());}
   recorder.addEventListener('stop',()=>window.removeEventListener('pagehide',stopOnLeave),{once:true});
 }catch{
   release();
   if(!sending&&!composer.hidden)el('status').textContent='Permite el micrófono en el navegador para grabar una nota de voz.';
 }
 function release(){
   clearTimeout(timer);cancelAnimationFrame(frame);
   stream?.getTracks().forEach(track=>track.stop());context?.close().catch(()=>{});
   recording=false;voiceButton.disabled=sending;
   voiceSwitch.disabled=sending||composer.hidden;
 }
};

function showVoiceDraft(voice){
 const audio=draftPanel.querySelector('audio');
 audio.src=voice.url;
 showVoicePanel(draftPanel);
 function dismiss(){
   audio.pause();audio.removeAttribute('src');audio.load();
   showVoicePanel();
 }
 el('voice-discard').onclick=dismiss;
 el('voice-send').onclick=()=>{dismiss();turn({audio:voice.url},voice);};
}
