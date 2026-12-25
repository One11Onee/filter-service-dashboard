// Standalone project. Manifest permits spreadsheets.readonly only.
function readLegacy_(code, file) {
  const [h,...data] = Sheets.Spreadsheets.Values.get(file,
    code === 'GREEN' ? "'Sheet 1'!A:J" : "'Sheet 1'!A:L",
    {valueRenderOption:'UNFORMATTED_VALUE',dateTimeRenderOption:'SERIAL_NUMBER'}).values;
  const green = code === "GREEN";
  const keys = ["Name","Remark",green?"Phone Number":"Filter / Service Name",
    "Last Changed Date","Change Cycle (Days)","Status","Notification Status"];
  if(keys.some(k=>!h.includes(k)) || (!green && !h.includes("Machine Usage"))) throw Error("Schema");
  const str=v=>String(v??"").trim(), truth=v=>str(v).toUpperCase()==="TRUE";
  const groups=new Map(), ids=new Set(), rows=[];
  for(const cells of data) {
    const get=k=>cells[h.indexOf(k)], name=str(get("Name"));
    if(!name) {
      if(cells.slice(1).some(x=>str(x))) throw Error("Unnamed row");
      continue;
    }
    const id=str(cells[0]), d=get("Last Changed Date");
    if(!/^[1-9]\d*$/.test(id)||ids.has(id))throw Error("Number");
    ids.add(id);
    // Display grouping only. Never use the changing legacy numbers as write keys.
    const remark=str(get("Remark"));
    const group=green?id:JSON.stringify([name.toLowerCase(),remark]);
    groups.set(group,Math.min(groups.get(group)??Infinity,Number(id)));
    const last=typeof d==="number"&&d>0&&d<2958466
      ?new Date((Math.floor(d)-25569)*86400000).toISOString().slice(0,10):str(d);
    const days=Number(get("Change Cycle (Days)"));
    if(!/^\d{4}-\d\d-\d\d$/.test(last)||!Number.isInteger(days)||days<=0)throw Error("Date");
    rows.push({id,group,name,remark,item:str(get(keys[2])),last,days,
      usage:green||truth(get("Machine Usage")),archived:str(get("Status")).toUpperCase()==="ARCHIVED",
      notified:truth(get("Notification Status")),approval:str(get("Approval Status")),
      contact:"",by:"",snooze:"",revision:""});
  }
  return rows.map(({group,...r})=>({...r,cid:String(groups.get(group))}));
}
function doPost(e) {
  const send=v=>ContentService.createTextOutput(JSON.stringify(v)).setMimeType(ContentService.MimeType.JSON);
  try {
    const b=JSON.parse(e.postData.contents), p=PropertiesService.getScriptProperties();
    const token=p.getProperty("VIEW_TOKEN"), email=p.getProperty("VIEW_IT");
    if(!email||!token||b.token!==token||b.email!==email||
       !["RED","GREEN"].includes(b.sheet)||!["session","read"].includes(b.action)||
       Object.keys(b).some(k=>!["email","token","sheet","action"].includes(k)))throw Error();
    const profile={email,actor:"IT Admin",role:"IT",admin:true,it:true,senior:true,service:b.sheet,
      sheets:["RED","GREEN"],today:Utilities.formatDate(new Date(),"Asia/Kuala_Lumpur","yyyy-MM-dd"),
      canEdit:false,mode:"Read Only",print:"0,1",highlight:0,options:{},previewReadOnly:true};
    return send(b.action==="session"?profile:{profile,rows:readLegacy_(b.sheet,p.getProperty(b.sheet+"_FILE"))});
  }catch(_){return send({error:"View unavailable"});}
}
function verifyViews(){
  for(const code of ["RED","GREEN"]){
    const rows=readLegacy_(code,PropertiesService.getScriptProperties().getProperty(code+"_FILE"));
    console.log(code+" counts "+JSON.stringify([rows.length,rows.filter(r=>r.archived).length]));
  }
}
