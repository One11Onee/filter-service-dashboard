// Run from the RED-bound project editor. Never sends mail or edits business data.
function verifyRC1() {
  const red=SpreadsheetApp.getActiveSpreadsheet();
  Domain.check(red && readConfigMap_(red).SHEET_CODE==="RED","Run from the RED project");
  const props=PropertiesService.getScriptProperties();
  const bound=props.getProperty("RC1_RED_ID");
  Domain.check(!bound || bound===red.getId(),"Unexpected RED binding");
  Domain.check(typeof Sheets!=="undefined","Enable advanced Google Sheets service");
  const summary=[];
  for(const code of ["RED","GREEN"]){
    const ss=getTargetSpreadsheet_(code), cfg=readConfigMap_(ss);
    Domain.check(cfg.SHEET_CODE===code,"Check "+code+" binding");
    const meta=Sheets.Spreadsheets.get(ss.getId(),{fields:"spreadsheetId"});
    Domain.check(meta.spreadsheetId===ss.getId(),"Sheets read failed");
    const data=dataset_(ss,code);
    const old=ss.getSheetByName("Sheet 1").getDataRange().getValues().slice(1).filter(r=>text_(r[1]));
    const byId=new Map(data.rows.map(r=>[r.id,r]));
    Domain.check(old.length===byId.size,code+" count changed");
    const norm=v=>text_(v).toLowerCase();
    for(const row of old){
      const r=byId.get(text_(row[0])),k=code==="RED"?9:8;
      Domain.check(r && norm(row[1])===norm(r.name) && text_(row[2])===r.remark &&
        text_(row[3])===r.item && asDay_(row[k-4])===r.last && Number(row[k-3])===r.days &&
        (code==="GREEN" || (mark_(row[4])===r.usage && text_(row[11])===r.approval)) &&
        mark_(row[k+1])===r.notified && (norm(row[k])==="archived")===r.archived,code+" source changed");
      byId.delete(r.id);
    }
    Domain.check(ss.getSheetByName("_Audit_Log").getRange(1,16).getValue()==="Operation","Audit header");
    summary.push(code+" "+data.layout.people.size+" customers / "+data.rows.length+" filters");
  }
  const timers=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==="sendDailyFilterEmails");
  Domain.check(timers.length===1 && timers[0].getEventType()===ScriptApp.EventType.CLOCK,"Check daily trigger");
  console.log(summary.join(" | ")+" | One daily trigger | No mail sent");
  Domain.check(!!props.getProperty("BRIDGE_TOKEN"),"Missing BRIDGE_TOKEN");
  console.log("RC1 preflight OK");
}
function bindRC1(){
  verifyRC1();
  PropertiesService.getScriptProperties().setProperty("RC1_RED_ID",SpreadsheetApp.getActiveSpreadsheet().getId());
  console.log("RED binding ready");
}
