import { $,esc } from "./store.js";
import { dialog,toast } from "./ui.js";
import { closeAnimated } from "./transitions.js";

// An edit to a customer and its filters is one operation group. Independent
// bulk actions can be removed by row, provided the remaining batch replays.
export function reviewDrafts(queue,ops,validate,invalidate){
  if(!queue?.beginReview())return toast("Only unsent changes can be reviewed");
  const groups=new Map();
  for(const op of ops){
    const key=["create","update"].includes(op.type)&&op.group?op.group:op;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(op);
  }
  const items=[...groups.values()];
  const labels={create:"Add",update:"Edit",confirm:"Confirm",request:"Request deletion",archive:"Archive",notify:"Notify",snooze:"Snooze",approve:"Approve",reject:"Reject",restore:"Restore"};
  const list=items.map((group,i)=>{
    const op=group[0],r={...op.base,...op.values};
    return '<li><span><b>'+esc(r.name||"Customer")+'</b><small>'+
      esc([labels[op.type]||op.type,op.id?"#"+op.id:"",r.item,group.length>1?"Group of "+group.length:""].filter(Boolean).join(" · "))+
      '</small></span><button type="button" data-undo="'+i+'">Undo</button></li>';
  }).join("");
  dialog("Review changes",'<p class="draft-note">Autosave paused while you review.</p><ul class="draft-list">'+list+
    '</ul><div class="end"><button type="button" id="dropDrafts" class="danger">Discard all…</button><button type="button" id="resumeDrafts" class="primary">Done</button></div>');
  const d=$("modal");
  d.addEventListener("close",()=>queue.endReview(),{once:true});
  $("resumeDrafts").onclick=()=>closeAnimated(d);
  let writing=false;
  async function remove(group,li){
    if(writing)return;
    writing=true;
    const alert=d.querySelector("[role=alert]");
    alert.textContent="";
    try{
      await queue.removeDrafts(new Set(group),validate);
      invalidate();
      li?.remove();
      if(!queue.pending && d.open)closeAnimated(d);
    }catch(e){
      alert.textContent=e.message;
    }finally{writing=false}
  }
  d.querySelectorAll("[data-undo]").forEach(b=>b.onclick=()=>remove(items[Number(b.dataset.undo)],b.closest("li")));
  $("dropDrafts").onclick=()=>{
    if(confirm("Discard all unsent changes? Saved records will stay unchanged."))remove(ops);
  };
}
