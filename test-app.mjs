// Build only the read-only TEST API, outside the Pages output.
import { readFileSync as read, writeFileSync, mkdirSync } from "node:fs";

import vm from "node:vm";

const id = process.env.TEST_SPREADSHEET_ID;
if (!/^[\w-]{30,90}$/.test(id || ""))
  throw Error("Specify TEST_SPREADSHEET_ID");
const txt = (p) => read(p, "utf8"),
  gas = (f) => txt("GAS/" + f + ".gs");
const fn = (src, name) => {
  const pos = src.indexOf("function " + name + "(");
  if (pos < 0) throw Error(name);
  return src.slice(pos, src.indexOf("\n}", pos) + 2);
};
const server = [
  gas("Domain"),
  gas("Records"),
  gas("Settings"),
  gas("webApp").split("function getTargetSpreadsheet_")[0],
  fn(gas("webApp"), "inCsv_"),
  fn(gas("Code"), "readConfigMap_"),
  fn(gas("Code"), "splitEmails_"),
  fn(gas("Api"), "dispatch_"),
  `
function getTargetSpreadsheet_(){throw Error("Production access disabled")}
function doPost(e){
 const out=value=>ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
 const lock=LockService.getScriptLock();
 try{
 const token=PropertiesService.getScriptProperties().getProperty("TEST_BRIDGE_TOKEN");
 const b=JSON.parse(e.postData.contents);
 if(!token||token!==b.token||b.sheet!=="TEST"||!b.email||!["session","read","history","audit","settings"].includes(b.action))return out({error:"TEST read only"});
 if(!lock.tryLock(12000))return out({error:"Busy",retry:true});
 const ss=SpreadsheetApp.openById("${id}");
 if(ss.getName()!=="Itsaso - TEST")throw Error("Incorrect TEST workbook");
 const result=dispatch_(b,ss);
 if(result.profile)result.profile.canEdit=false;
 if(b.action==="session")result.canEdit=false;
 return out(result);
 }catch(e){return out({error:"Check TEST configuration"})}finally{if(lock.hasLock())lock.releaseLock()}
}
`,
].join("\n");
if (
  /MailApp|GmailApp|UrlFetchApp|ScriptApp|SpreadsheetApp\.getActive|HtmlService/.test(
    server,
  )
)
  throw Error("unexpected service");
new vm.Script(server);
mkdirSync(".test-build", { recursive: true });
writeFileSync(".test-build/TestApi.gs", server);
console.log("Built TEST read-only API");
