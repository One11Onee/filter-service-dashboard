// Optional TEST-only build. No triggers, no recipient fields, no production ID.
function testProviders_() {
  return [
    { name:"Graph", send:(to,subject,html)=>sendViaMsGraph_([to],[],subject,html) },
    { name:"Google", send:(to,subject,html)=>MailApp.sendEmail({
      to, subject, body:"[TEST] Filter Service Operations", htmlBody:html
    }) }
  ];
}
function testDeliver_(kind, requestId, subject, html) {
  const props = PropertiesService.getScriptProperties();
  const to = props.getProperty("SPLIT_IT_EMAIL");
  Domain.check(/^[^@,;<>\s]+@[^@,;<>\s]+\.[^@,;<>\s]+$/.test(to || "") &&
    ["daily","weekly","sample_daily","sample_weekly"].includes(kind) &&
    /^[a-f0-9-]{36}$/.test(requestId), "Invalid test destination or request");
  // Reserve before sending, including on an ambiguous provider response.
  const key = "TEST_OUTBOX_" + kind;
  const previous = JSON.parse(props.getProperty(key) || "[]");
  const prior = previous.find(x=>x.id===requestId);
  if (prior) {
    Domain.check(prior.provider,"Verify previous attempt");
    return { provider:prior.provider,duplicate:true };
  }
  const receipt = {id:requestId};
  const recent = [receipt,...previous].slice(0,32);
  props.setProperty(key,JSON.stringify(recent));
  for (const provider of testProviders_()) {
    try { provider.send(to,"[TEST] " + subject,html); }
    catch (error) {
      // If Graph lost the response after submitting, an automatic resend could duplicate it.
      if (error.uncertain) break;
      continue;
    }
    receipt.provider=provider.name;
    try {
      props.setProperty(key,JSON.stringify(recent));
      props.setProperty("TEST_MAIL_LAST",new Date().toISOString()+" · "+kind+" accepted by "+provider.name);
    } catch (_) {}
    return {provider:provider.name};
  }
  props.setProperty("TEST_MAIL_LAST",new Date().toISOString()+" · Check delivery before retry");
  throw Error("Check test delivery");
}
function testReport_(ss,b,ctx) {
  Domain.check(ss.getName()==="Itsaso - TEST" && ctx.role==="IT" &&
    ctx.email===PropertiesService.getScriptProperties().getProperty("SPLIT_IT_EMAIL") &&
    ["daily","weekly"].includes(b.kind),"TEST only");
  const today=ctx.today;
  const rows=dataset_(ss,"TEST").rows.filter(r=>!r.archived && r.usage).map(r=>Domain.view(r,today));
  if (b.kind==="weekly") {
    const end=Domain.add(today,-(new Date(today).getUTCDay()||7)),start=Domain.add(end,-6);
    const events=events_(ss,"TEST").filter(e=>e.time.slice(0,10)>=start && e.time.slice(0,10)<=end)
      .map(e=>({...e,sheet:"Trial",source:e.source==="Email"?"Email":"Dashboard"}));
    const open=[["TEST",rows.filter(r=>r.status===1).length,rows.filter(r=>r.late>0).length,
      rows.filter(r=>r.late>30).length,rows.filter(r=>r.notified && r.contact &&
        !(r.snooze>today) && r.contact<Domain.add(today,-7)).length]];
    return testDeliver_("weekly",b.requestId,"Weekly service update · "+end,weeklyHtml_(start,end,today,events,open));
  }
  const pendingItems=rows.filter(r=>r.status<2 && !r.notified && !(r.snooze>today))
    .sort((a,b)=>a.next.localeCompare(b.next)).map(r=>({
      id:r.id, name:r.name, extraInfo:r.item, dueStr:r.next, isUrgent:r.status===0,
      overdueDays:r.late, revision:r.revision||"initial"
    }));
  const overdueCount=pendingItems.filter(x=>x.isUrgent).length;
  const url="https://itsaso.sqrtone.com/beta/";
  const html=buildAppleAlignedReminderHtml_({
    sheetCode:"TEST", sheetLabel:"TEST · Filter Service", titleEmoji:"",dateStamp:today,
    pendingItems,overdueCount,dueSoonCount:pendingItems.length-overdueCount,
    maxOverdueDays:Math.max(0,...pendingItems.map(i=>i.overdueDays)),
    dashboardUrl:url,webAppUrl:url,maxItemsPerCol:25,
    truncatedNote:pendingItems.length>25?"Up to 25 per column. Open TEST for all items.":""
  });
  return testDeliver_("daily",b.requestId,"TEST daily · "+today,html);
}
function sendFictionalSamplesOnce() {
  // Editor only. No API route. Fixed request IDs ensure re-running cannot send either twice.
  const props=PropertiesService.getScriptProperties();
  Domain.check(Session.getEffectiveUser().getEmail()===props.getProperty("SPLIT_IT_EMAIL"),"IT only");
  const lock=LockService.getScriptLock();
  lock.waitLock(12000);
  try {
    const samples = testSamples_();
    for(const kind of ["daily","weekly"]) {
      Domain.check(!/href=|src=|<script/i.test(samples[kind]),"Unexpected sample link");
      testDeliver_("sample_"+kind,(kind==="daily"?"a":"b").repeat(36),
        kind==="daily"?"Daily service reminder · Fictional sample":"Weekly service update · Fictional sample",
        "<p>Fictional example · No action required</p>"+samples[kind]);
    }
  } finally {lock.releaseLock()}
}
