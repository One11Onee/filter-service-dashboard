import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync, mkdtempSync, mkdirSync, cpSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

// Compile the same standalone bundle used by Apps Script without a live ID.
const dir = mkdtempSync(join(tmpdir(), "itsaso-split-"));
let src, mailSrc;
try {
  mkdirSync(join(dir,"GAS"));
  cpSync("GAS",join(dir,"GAS"),{recursive:true});
  execFileSync(process.execPath, [join(process.cwd(),"test-app.mjs"),"--split"], {
    cwd:dir, env:{...process.env, TEST_SPREADSHEET_ID:"synthetic_test_only_000000000000000000"}
  });
  cpSync("beta-src",join(dir,"beta-src"),{recursive:true});
  execFileSync(process.execPath, [join(process.cwd(),"test-app.mjs"),"--split","--it-mail"], {
    cwd:dir, env:{...process.env, TEST_SPREADSHEET_ID:"synthetic_test_only_000000000000000000"}
  });
  mailSrc=readFileSync(join(dir,".test-build/SplitIT.gs"),"utf8");
  src=readFileSync(join(dir,".test-build/SplitApi.gs"),"utf8");
} finally { rmSync(dir,{recursive:true,force:true}); }

export function fixture(mail=false){
  const props={SPLIT_IT_EMAIL:"it@example.invalid",SPLIT_BRIDGE_TOKEN:"token"};
  const sent=[];
  const email="it@example.invalid";
  const data={
    Customers:[["No.","Name","Remark"],[1,"Demo","Note"],[9,"Reserved",""]],
    Filters:[["Filter ID","Customer No.","Filter / Service Name","Machine Usage","Last Changed Date",
      "Change Cycle (Days)","Next Change Date","Notification Date","Status","Notification Status",
      "Approval Status","Contacted","Contacted By","Snooze Until","Revision"],
      [],[5,1,"A",true,"2026-01-01",180,"","","Normal",false],
      [2,1,"B",true,"2026-01-01",180,"","","Normal",false]],
    IT_Config:[["ROLE_IT",email],["ENVIRONMENT","TEST"],["MAIL_ENABLED",false]],
    _Audit_Log:[Array(15).fill("").concat("Operation")]
  };
  let calls=0;
  const keys=Object.keys(data);
  const doc={getName:()=>"Itsaso - TEST",getId:()=>"mock",getSheetByName:name=>{
    assert.ok(keys.includes(name));
    const rows=data[name];
    return {
      getSheetId:()=>keys.indexOf(name),getLastRow:()=>rows.length,getMaxRows:()=>500,
      getDataRange:()=>({getValues:()=>rows}),
      getRange:(r,c,n=1,w=1)=>({
        getValue:()=>rows[r-1][c-1],
        getValues:()=>rows.slice(r-1,r-1+n).map(a=>a.slice(c-1,c-1+w)),
        createTextFinder:value=>({matchEntireCell:()=>({findNext:()=>rows.some(a=>a[c-1]===value)})})
      })
    };
  }};
  const box={
    SpreadsheetApp:{openById:()=>doc},
    LockService:{getScriptLock:()=>({tryLock:()=>true,hasLock:()=>true,releaseLock:()=>{}})},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>props[k]=v})},
    ContentService:{MimeType:{},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},
    Utilities:{formatDate:()=>"2026-12-25"},
    Sheets:{Spreadsheets:{batchUpdate:({requests})=>{
      calls++;
      for(const {updateCells:u,appendCells:a} of requests){
        if(u){
          const {sheetId,rowIndex,columnIndex}=u.start;
          const row=(data[keys[sheetId]][rowIndex]??=[]);
          row[columnIndex]=Object.values(u.rows[0].values[0].userEnteredValue)[0];
        }
        if(a)for(const row of a.rows)data[keys[a.sheetId]].push(row.values.map(x=>x.userEnteredValue.stringValue));
      }
    }}}
  };
  box.MailApp={sendEmail:msg=>sent.push(msg)};
  box.Session={getEffectiveUser:()=>({getEmail:()=>email})};
  box.LockService.getScriptLock=()=>({tryLock:()=>true,waitLock(){},hasLock:()=>true,releaseLock(){}});
  vm.runInNewContext(mail?mailSrc:src,box);
  const run=(action,args={})=>box.doPost({postData:{contents:JSON.stringify({
    sheet:"TEST",email,token:"token",action,...args
  })}});
  let seq=0;
  return {run,data,props,sent,box,calls:()=>calls,save:ops=>run("save",{ops,batch:String(++seq).padStart(36,"0")})};
}
