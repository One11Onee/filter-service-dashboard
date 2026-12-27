// Per-browser preferences only. Never include these in IT_Config or the audit log.
const defaults = { ADD_KEY:"N", PANEL_KEY:"", ADD_ENTER:"TRUE" };
const letters = Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
const storageKey = (identity,beta) => "itsaso-phase2:shortcuts:"+(beta?"beta:":"live:")+identity;
export const keyNames = { ADD_KEY:"Add New", PANEL_KEY:"IT Panel", ADD_ENTER:"Enter to add" };
export const shortcutLabel = v => v ? "Shift+"+v : "Off";
export function readKeys(identity,beta){
  try {
    const keys=JSON.parse(localStorage.getItem(storageKey(identity,beta)));
    if(keys && [keys.ADD_KEY,keys.PANEL_KEY].every(k=>k===""||letters.includes(k)) &&
      ["TRUE","FALSE"].includes(keys.ADD_ENTER) && (!keys.ADD_KEY||keys.ADD_KEY!==keys.PANEL_KEY))
      return keys;
  } catch {}
  return {...defaults};
}
export function keyControls(keys){
  const pick=k=>`<label class="ip-line"><span>${keyNames[k]}</span><select name="${k}">${["",...letters].map(v=>
    `<option value="${v}" ${keys[k]===v?"selected":""}>${shortcutLabel(v)}</option>`).join("")}</select></label>`;
  return pick("ADD_KEY")+pick("PANEL_KEY")+
    `<label class="ip-line"><span>Enter to add</span><input type="checkbox" name="ADD_ENTER" role="switch" ${keys.ADD_ENTER==="TRUE"?"checked":""}></label>
    <button type="button" id="restoreKeys" class="ip-line">Restore defaults</button>`;
}
export function resetKeys(form){
  for(const [k,v] of Object.entries(defaults)){
    const el=form.elements[k];
    if(el.type==="checkbox")el.checked=v==="TRUE";
    else el.value=v;
  }
}
let active=defaults;
export function showKeys(identity,beta,keys=readKeys(identity,beta)){
  active=keys;
  const add=document.getElementById("add"), panel=document.getElementById("panel");
  const labels=[keys.ADD_KEY && shortcutLabel(keys.ADD_KEY),keys.ADD_ENTER==="TRUE" && "Enter"].filter(Boolean);
  add.title=labels.length?"Add New ("+labels.join(" or ")+")":"Add New";
  add.setAttribute("aria-keyshortcuts",labels.join(" "));
  panel.title=keys.PANEL_KEY?"IT Panel ("+shortcutLabel(keys.PANEL_KEY)+")":"IT Panel";
  panel.setAttribute("aria-keyshortcuts",keys.PANEL_KEY?shortcutLabel(keys.PANEL_KEY):"");
  document.getElementById("addHint").textContent=labels.length&&!add.hidden?labels.join(" or ")+" to add · ":"";
}
export function saveKeys(identity,beta,keys){
  localStorage.setItem(storageKey(identity,beta),JSON.stringify(keys));
  showKeys(identity,beta,keys);
}
export function shortcut(e){
  if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing||e.defaultPrevented||
    e.target.isContentEditable||e.target.closest?.('input,textarea,select,[role="textbox"],[role="combobox"]'))return;
  if(!e.shiftKey)return e.key==="Enter"&&active.ADD_ENTER==="TRUE"&&e.target===document.body?"add":null;
  const key=e.key.toUpperCase();
  if(key && key===active.ADD_KEY)return "add";
  if(key && key===active.PANEL_KEY)return "panel";
}
