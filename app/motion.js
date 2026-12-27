export const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const ease = "cubic-bezier(.22,.8,.2,1)";
export function motion(node, frames, ms = 220) {
  if (!node || reduced.matches) return;
  return node.animate(frames, { duration: ms, easing: ease });
}

// One response per surface. Rapid filter changes replace rather than queue motion.
const feedback=new WeakMap();
function playLatest(node,frames,ms){
  if(!node)return;
  feedback.get(node)?.cancel();
  const animation=motion(node,frames,ms);
  if(animation)feedback.set(node,animation);
}
export function filterFeedback(control,grid,count){
  playLatest(control,[{scale:".97"},{scale:"1.012",offset:.62},{scale:"1"}],230);
  playLatest(grid,[{opacity:.65,translate:"0 4px"},{opacity:1,translate:"0 0"}],185);
  playLatest(count,[{opacity:.35,translate:"0 3px"},{opacity:1,translate:"0 0"}],205);
}
const flights = new WeakMap();
export function reveal(node, open, kind="section", finish=()=>{}) {
  const prior=flights.get(node);
  const rect=node.getBoundingClientRect();
  const opacity=prior?getComputedStyle(node).opacity:open?0:1;
  const transform=prior?getComputedStyle(node).transform:null;
  prior?.cancel();
  const inline=kind==="section";
  const collapsed=inline?{height:"0px",opacity:0}:{opacity:0,transform:"translateY(-5px) scale(.96)"};
  const full=inline?{height:node.scrollHeight+"px",opacity:1}:{opacity:1,transform:"none"};
  const from=prior?(inline?{height:rect.height+"px",opacity}:{opacity,transform}):open?collapsed:full;
  const anim=motion(node,[from,open?full:collapsed],open?220:170);
  if(!anim){finish();return}
  flights.set(node,anim);
  anim.onfinish=()=>{
    if(flights.get(node)!==anim)return;
    flights.delete(node);
    finish();
  };
}
export function pageMotion(node,back){
  node.getAnimations().forEach(a=>a.cancel());
  motion(node,[{opacity:.3,transform:"translateX("+(back?-7:10)+"%)"},{opacity:1,transform:"none"}],230);
}
// Native summary retains its keyboard behavior. Keep content mounted through exit.
const controllers=new WeakMap();
export function disclosure(details,popover=false){
  const summary=details.querySelector("summary");
  const body=summary.nextElementSibling;
  let expanded=details.open;
  const toggle=next=>{
    if(next===expanded)return;
    expanded=next;
    if(!next && body.contains(document.activeElement))summary.focus({preventScroll:true});
    if(next)details.open=true;
    details.dataset.expanded=String(next);
    body.inert=!next;
    reveal(body,next,popover?"menu":"section",()=>{details.open=next});
  };
  summary.addEventListener("click",ev=>{ev.preventDefault();toggle(!expanded)});
  controllers.set(details,toggle);
}
export function setExpanded(el,value){
  if(controllers.has(el))controllers.get(el)(value);
  else el.open=value;
}
