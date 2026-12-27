// Separate builds. The legacy read-only artifact is never upgraded in place.
import { readFileSync as read, writeFileSync, mkdirSync } from "node:fs";

import vm from "node:vm";

const id = process.env.TEST_SPREADSHEET_ID;
const split = process.argv.includes("--split");
if (!/^[\w-]{30,90}$/.test(id || ""))
  throw Error("Specify TEST_SPREADSHEET_ID");
const txt = (p) => read(p, "utf8"),
  gas = (f) => txt("GAS/" + f + ".gs");
const fn = (src, name) => {
  const pos = src.indexOf("function " + name + "(");
  if (pos < 0) throw Error(name);
  return src.slice(pos, src.indexOf("\n}", pos) + 2);
};
const delivery = process.argv.includes("--it-mail");
if (delivery && !split) throw Error("Requires isolated split build");
let extras = [];
if (delivery) {
  const {daily,weekly}=await import("./app/mail-preview.js");
  extras=[
    "const TEST_DELIVERY = true;",
    gas("Code").slice(gas("Code").indexOf("const EMOJI"),gas("Code").indexOf("function checkSecretExpiration_")),
    fn(gas("Code"),"escapeHtml_"),fn(gas("Code"),"buildAppleAlignedReminderHtml_"),
    fn(gas("Schedule"),"syncHolidays_"),fn(gas("Schedule"),"health_"),
    fn(gas("Schedule"),"weeklyHtml_"),fn(gas("Delivery"),"sendViaMsGraph_"),
    txt("beta-src/TestDelivery.gs"),
    "function testSamples_(){return "+JSON.stringify({daily,weekly})+";}"
  ];
}
const server = [
  ...extras,
  ...(split ? ["const TEST_SPLIT_BUILD = true;", gas("Split")] : []),
  gas("Domain"),
  gas("Records"),
  gas("SettingsSchema"),
  gas("PanelHealth"),
  gas("Settings"),
  gas("webApp").split("function getTargetSpreadsheet_")[0],
  fn(gas("webApp"), "inCsv_"),
  fn(gas("Code"), "readConfigMap_"),
  fn(gas("Code"), "splitEmails_"),
  fn(gas("Api"), "dispatch_"),
  `
function getTargetSpreadsheet_(){throw Error("Production access disabled")}
function doPost(e){
 const started=Date.now();
 const out=value=>ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
 const lock=LockService.getScriptLock();
 try{
 const props=PropertiesService.getScriptProperties();
 const token=props.getProperty("${split ? 'SPLIT_BRIDGE_TOKEN' : 'TEST_BRIDGE_TOKEN'}");
 const b=JSON.parse(e.postData.contents);
 if(!token||token!==b.token||b.sheet!=="TEST"||!b.email||b.viewAs||b.source||
 ${split ? 'b.email!==props.getProperty("SPLIT_IT_EMAIL")||' : ''}
 !["session","read","history","audit","settings"${split ? ',"save","configure"' : ''}${delivery ? ',"report","mailView","mailCommit"' : ''}].includes(b.action))return out({error:"Access denied"});
 const waitStart=Date.now();
 if(!lock.tryLock(12000))return out({error:"Busy",retry:true});
 const lockMs=Date.now()-waitStart;
 const ss=SpreadsheetApp.openById("${id}");
 if(ss.getName()!=="Itsaso - TEST")throw Error("Incorrect TEST workbook");
 const result=dispatch_(b,ss);
 ${split ? '' : 'if(result.profile)result.profile.canEdit=false; if(b.action==="session")result.canEdit=false;'}
 if(b.measure===true && result && !result.error)
   result._timing={gas:Date.now()-started,lock:lockMs};
 return out(result);
 }catch(e){return out({error:"Check TEST configuration"})}finally{if(lock.hasLock())lock.releaseLock()}
}
`,
].join("\n");
if (
  (!delivery && /MailApp|UrlFetchApp/.test(server)) ||
  /GmailApp|ScriptApp|SpreadsheetApp\.getActive|HtmlService|sendDailyFilterEmails|dispatchEmailWithFallback_/.test(
    server,
  )
)
  throw Error("unexpected service");
new vm.Script(server);
mkdirSync(".test-build", { recursive: true });
writeFileSync(delivery ? ".test-build/SplitIT.gs" : split ? ".test-build/SplitApi.gs" : ".test-build/TestApi.gs", server);
console.log(split ? "Built isolated TEST split API" : "Built TEST read-only API");
