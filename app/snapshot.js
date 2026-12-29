import {cache,localDay} from "./store.js";
import D from "./domain.js";
import {cacheResult} from "./performance.js";

export function verifiedAccount(){
  const value=document.querySelector('meta[name="verified-it"]')?.content;
  return value?decodeURIComponent(value):"";
}

// Prepare derived rows in memory. No customer data is painted until the
// authorized read returns and matches the account, date and entire dataset.
export async function prepareSnapshot(active){
  const who=verifiedAccount();
  const age=Date.now()-Number(localStorage.getItem("beta-has:TEST"));
  if(!who || !Number.isFinite(age) || age<0 || age>300000){
    cacheResult("Fresh read");return;
  }
  const start=performance.now();
  const data=await cache("snapshot:"+who+":IT:TEST");
  if(!active())return;
  if(!Array.isArray(data)||!data.length){cacheResult("Miss",start);return}
  cacheResult("Hit",start);
  const day=localDay(), fingerprint=JSON.stringify(data);
  const rows=data.map(r=>D.view(r,day));
  return (profile,records)=>profile.email===who && profile.it && profile.service==="TEST" &&
    day===profile.today && JSON.stringify(records)===fingerprint ? rows : null;
}
