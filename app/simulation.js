import {fixtures,localDay} from "./store.js";
import D from "./domain.js";
// Keep V1's display names separate from the role identifiers sent by the UI.
const defaults={IT:"IT Admin",BOSS:"Boss",ADMIN_H:"Hafila",ADMIN_A:"Atira",ADMIN_L:"Ms. Lai"};
export function displayName(role,fields={},actor=""){
  const value=role==="IT"?fields.NAME_IT:fields["SIM_NAME_"+role];
  for(const candidate of [value,role==="IT"?actor:""]){
    const name=String(candidate||"").trim();
    if(name && !name.includes("@") && !Object.hasOwn(defaults,name))return name;
  }
  return defaults[role]||"User";
}
// No network, no persistence and no access to the real save queue.
export function simulation(role,fields){
  const label=displayName(role,fields);
  const senior=["BOSS","ADMIN_H"].includes(role);
  const access=code=>fields["SIM_ACCESS_"+role+"_"+code]||"—";
  const state={role,label,senior,summary:"RED · "+access("RED")+"   /   GREEN · "+access("GREEN"),
    service:"",events:[],rows:[],level:"None"};
  state.select=code=>{
    state.service=code;
    state.level=access(code);
    state.events=[];
    state.rows=["Edit","View"].includes(state.level)?fixtures().map((r,i)=>({
      ...r,...(code==="GREEN"?{item:"Sample phone "+r.id,usage:true}:{}),
      approval:i===1?"PENDING_DELETE":r.approval
    })):[];
  };
  state.apply=(ops,profile)=>{
    if(!state.service||state.level!=="Edit"||!profile.canEdit)throw Error("Read only");
    const old=state.rows,history=state.events;
    const result=D.apply(old,ops,{...profile,actor:label,role,senior,today:localDay()});
    state.rows=result.rows;
    state.events=result.changes.map(x=>({actor:label,role,type:x.type,reason:x.reason,
      id:x.after.id,cid:x.after.cid,name:x.after.name,source:"Simulation",time:localDay()})).concat(history);
    return ()=>{if(state.rows!==result.rows)return false;state.rows=old;state.events=history;return true};
  };
  return state;
}
