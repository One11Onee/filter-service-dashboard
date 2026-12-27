import { test } from "node:test";
import { readFileSync } from "node:fs";

// Exercise row markup and the state changes without a live browser or user data.
test("M3 long names, single rows, print and repeated group toggles", () => {
  const read = path => readFileSync(path, "utf8");
  const gridSource = read('app/grid.js').replace(/^import .*$/gm,'').replaceAll('export ','');
  const esc = value=>String(value).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
  const {groupHTML,defaults} = Function("D","e","ICONS","GROUP_CHEVRON_SVG",gridSource+"\nreturn {groupHTML,defaults}")({statuses:["Late","Due","Normal","Archived"],date:()=>false},esc,{},"<svg></svg>");
  const row = {id:"19",cid:"8",name:'A "Long" Community <Management>',remark:"Office",item:"Carbon",usage:true,status:2};
  const rows = [row,{...row,id:"20"}];
  const profile = {canEdit:true,senior:true,today:"2026-12-26"};
  const f=defaults();
  const render=(items=rows,p=profile,paper=false)=>groupHTML(items,f,p,paper);
  const check = (value,msg)=>{if(!value)throw Error(msg)};
  check(!render([row]).includes("group-toggle-icon"),"single");
  for(const p of [profile,{...profile,canEdit:false,previewReadOnly:true},{...profile,green:true}]) {
    const html = render(rows,p);
    check(html.includes('class="group-toggle-icon" data-act="toggle"') && html.includes('aria-expanded="true"'),"open");
    check(html.includes('</button><span class="group-label"><b>A &quot;Long&quot; Community &lt;Management>'),"escaped name");
    check((html.match(/class="group-toggle-icon"/g)||[]).length===1,"one control");
    check(!render(rows,p,true).includes("<button"),"paper");
  }
  f.collapsed.add("8");
  check(render().includes('aria-expanded="false"'),"collapsed");
  f.select=true;
  check(render().includes('data-act="group"') && render().includes('data-act="note"'),"separate actions");
  const css=read("app/style.css");
  check(css.includes("grid-template-columns: 20px minmax(0, 1fr)")&&css.includes('.group-toggle-icon[aria-expanded="false"] svg'),"fixed column and rotation");
  const interaction=read("app/interaction.js");
  const source = (read("app/motion.js")+"\n"+interaction.slice(interaction.indexOf("let ghost;"),interaction.indexOf("export function filters"))).replaceAll("export ","");
  const expand = Function("$","matchMedia","document",source+"\nreturn expand")(()=>({getBoundingClientRect:()=>({}),querySelectorAll:()=>[]}),()=>({matches:true}),{addEventListener(){}});
  const states = Array.from({length:2},()=>({classList:{toggle(key,val){this.closed=val}},querySelector(selector){check(selector===".group-toggle-icon","selector");return {setAttribute:(key,val)=>this.expanded=val}}}));
  for (const closed of [true,false,true,false]) {
    expand(states,closed);
    for(const body of states) check(body.expanded===String(!closed)&&body.classList.closed===closed,"sync");
  }
});
