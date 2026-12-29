const el=id=>document.getElementById(id);
const labels={design:'Diseño',date:'Fecha',flavor:'Sabor',people:'Personas',name:'Nombre',contact:'Contacto'};
async function post(route,body,token){
 const r=await fetch('/api/'+route,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
 const v=await r.json();if(!r.ok)throw Error(v.error);return v;
}
function node(tag,text){const n=document.createElement(tag);n.textContent=text;return n;}
function summary(fields){return Object.entries(labels).filter(([k])=>fields[k]).map(([k,l])=>l+' · '+fields[k]).join('\n');}
