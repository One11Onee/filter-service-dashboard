// Runs exclusively in an isolated preview origin. No Google or Cloudflare data.
import {fixtures, testProfile} from "dashboard/store.js";
import D from "dashboard/domain.js";
if(!location.hostname.endsWith('.pages.dev')) throw Error("Preview only");
const rows={TEST:fixtures(),RED:fixtures().slice(0,10),GREEN:fixtures().slice(0,4)};
const receipts=new Map();
const state=document.createElement('p');
state.style.cssText="margin:0;text-align:center;background:#143763;color:white;padding:6px";
state.textContent='Isolated sample · No connection';
document.body.prepend(state);
let writes=0, reads=0, offline=false, delayed=false;
for(const name of ["Simulate save failure","Delay next read"]){
  const b=document.createElement("button");
  b.textContent=name;
  b.onclick=()=>{
    if(name.startsWith("Simulate"))offline=!offline;
    else delayed=!delayed;
    b.textContent=(name.startsWith("Simulate")?offline:delayed)?name+" (on)":name;
  };
  state.after(b);
}
window.fetch=async (url,init)=>{
  if(url!=='/beta/api') throw Error('Unexpected route');
  const {action,sheet,ops,batch}=JSON.parse(init.body);
  const profile={...testProfile,actor:'Sample',beta:true,mode:'Normal',service:sheet,
    sheets:Object.keys(rows),canEdit:sheet==='TEST',autosave:10,
    dataWarning:sheet==='TEST'?'':sheet+' · Read only'};
  if(action==='session')return Response.json(profile);
  if(action==='read'){
    state.textContent='Isolated sample · Reads '+(++reads)+' · Writes '+writes;
    const reply=Response.json({profile,rows:rows[sheet]});
    if(delayed){
      delayed=false;
      await new Promise(resolve=>setTimeout(resolve,5000));
    }
    return reply;
  }
  if(action==='save'&&sheet==='TEST'){
    if(offline)throw Error("Simulated offline");
    if(receipts.has(batch))return Response.json({reload:true});
    const prior=rows.TEST;
    if(ops[0].type==='reverse'){
      if(!receipts.has(ops[0].target))return Response.json({error:'Missing receipt'},{status:409});
      rows.TEST=receipts.get(ops[0].target).map((old,i)=>
        ops[0].group===old.group?old.value:prior[i]).filter(Boolean);
    }else{
      rows.TEST=D.apply(prior,ops,profile).rows;
    }
    receipts.set(batch,rows.TEST.map((r,i)=>({value:prior[i],group:ops.find(x=>x.id===r.id||(!prior[i]&&x.type==='create'))?.group})));
    state.textContent='Isolated sample · Reads '+reads+' · Writes '+(++writes)+' · Operations '+ops.length;
    return Response.json({reload:true});
  }
  return Response.json({error:'Sample action unavailable'},{status:403});
};
await import("dashboard/main.js");
