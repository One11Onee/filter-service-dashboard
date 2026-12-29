// IT-only beta mounted alongside the existing homepage. Production reads use an independent, read-only service.
import { createRemoteJWKSet, jwtVerify } from "../../beta/access.mjs";
const host = "https://itsaso.sqrtone.com";
const keysets = new Map();
const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};
const reply = (body, status = 200) => Response.json(body, { status, headers });
const deny = () => reply({ error: "IT access required" }, 403);
// A denied navigation must never embed the authenticated dashboard or any identity.
function lockedPage() {
  return new Response(`<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>IT access required · Itsaso</title><link rel="icon" type="image/png" href="/logo.png"><style>
header img{vertical-align:middle;margin-right:6px}
:root{color-scheme:light dark;--bg:#edf2fa;--card:#ffffffeb;--ink:#142139;--sub:#54647b;--line:#14264415;--blue:#0865da;--tint:#2678ee12}
@media(prefers-color-scheme:dark){:root{--bg:#090f1b;--card:#141d2bef;--ink:#f4f7ff;--sub:#a9b9d0;--line:#ffffff17;--blue:#236cdb;--tint:#5093ff20}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;min-height:100svh;display:grid;place-items:center;padding:20px;background:radial-gradient(ellipse at 50% 25%,var(--tint),transparent 65%),var(--bg);font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:var(--ink)}
main{width:min(100%,396px);padding:30px;text-align:center;background:var(--card);border:1px solid var(--line);border-radius:28px;box-shadow:0 20px 70px #091e4914}
header{font-weight:600;font-size:14px;letter-spacing:-.2px}small{margin-left:6px;background:var(--tint);color:var(--sub);padding:3px 8px;border-radius:12px}
svg{fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.lock{display:grid;place-items:center;margin:28px auto 18px;width:68px;height:68px;border-radius:21px;color:white;background:linear-gradient(145deg,#57adff,#1059dc);box-shadow:0 8px 20px #2179f32b}
h1{font-size:clamp(22px,6vw,26px);line-height:1.2;letter-spacing:-.8px;margin:0}
p{color:var(--sub);margin:10px auto 25px;max-width:30ch}
a{display:flex;align-items:center;gap:8px;justify-content:center;min-height:46px;border-radius:14px;font-weight:600;text-decoration:none;color:white;background:var(--blue);transition:transform .16s,filter .16s}
a+a{margin-top:9px;color:var(--ink);background:var(--tint)}a:hover{filter:brightness(1.09)}a:active{transform:scale(.98)}a:focus-visible{outline:3px solid #5fa8ff;outline-offset:3px}
@media(prefers-reduced-motion:no-preference){main{animation:enter .28s ease-out}@keyframes enter{from{opacity:0;transform:translateY(8px)}}}
</style></head><body><main><header><img src="/logo.png" alt="" width="24" height="24">Itsaso <small>Beta</small></header>
<div class="lock"><svg width="34" height="34" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10" width="16" height="12" rx="4"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 5v2"/></svg></div>
<h1>IT access required</h1><p>Sign in with your IT account to open the Beta dashboard.</p>
<a href="/cdn-cgi/access/logout"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>Log out</a>
<a href="/beta/">Try again</a></main></body></html>`, {status:403,headers:{...headers,
    "Content-Type":"text/html;charset=utf-8",
    "Content-Security-Policy":"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"}});
}
async function identity(request, env) {
  const jwt = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!jwt) return null;
  try {
    const { issuer, audience, admin } = JSON.parse(env.BETA_ACCESS_CONFIG);
    if (
      !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer) ||
      !/^[a-f0-9]{64}$/.test(audience) ||
      typeof admin !== "string"
    )
      return null;
    if (!keysets.has(issuer))
      keysets.set(
        issuer,
        createRemoteJWKSet(new URL(issuer + "/cdn-cgi/access/certs")),
      );
    const keys = keysets.get(issuer);
    const { payload } = await jwtVerify(jwt, keys, {
      issuer,
      audience,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "email", "sub"],
    });
    const email = payload.email.trim().toLowerCase();
    return email && email === admin.trim().toLowerCase() ? email : null;
  } catch {
    return null;
  }
}
export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  if (url.origin !== host) return deny();
  const email = await identity(request, env);
  if (!email) return request.method==="GET" && ["/beta","/beta/"].includes(url.pathname)
    ? lockedPage() : deny();
  if (url.pathname === "/beta")
    return Response.redirect(host + "/beta/" + url.search, 302);
  if (url.pathname === "/beta/" && request.method === "GET") {
    const nonce=crypto.randomUUID().replaceAll("-","");
    const csp="default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; "+
      "script-src 'nonce-"+nonce+"' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; "+
      "img-src 'self' data:; font-src 'self' data:; connect-src 'self'; frame-src 'self'; form-action 'none'";
    const verified=html.replace("<head>",()=>'<head><meta name="verified-it" content="'+encodeURIComponent(email)+'">');
    return new Response(verified.replaceAll("<script ", '<script nonce="'+nonce+'" '), {
      headers: { ...headers, "Content-Security-Policy":csp, "Content-Type": "text/html;charset=utf-8" },
    });
  }
  if (
    url.pathname !== "/beta/api" ||
    request.method !== "POST" ||
    request.headers.get("Origin") !== host ||
    request.headers.get("Content-Type") !== "application/json"
  )
    return deny();
  let stage = "request";
  const failure = reason => reply({error: "Beta - " + reason, retry: true}, 424);
  try {
    if(Number(request.headers.get("Content-Length"))>600000)return deny();
    const raw = await request.text();
    if (raw.length > 150000) return deny();
    const b = JSON.parse(raw);
    if (!b || typeof b!=="object" || Array.isArray(b) || b.viewAs ||
        ["email","token","source"].some(k=>Object.hasOwn(b,k)))return deny();
    const sheet = b.sheet ?? (b.action === "session" ? "TEST" : "");
    const test = sheet === "TEST";
    if (!test && !["RED", "GREEN"].includes(sheet)) return deny();
    const allowed = test ? ["session","read","history","audit","settings","save","configure","report","mailView","mailCommit"] : ["session","read"];
    if (!allowed.includes(b.action)) return deny();
    const payload = {email,sheet,action:b.action};
    if (b.action === "report") {
      if (!["daily","weekly"].includes(b.kind) || !/^[a-f0-9-]{36}$/.test(b.requestId)) return deny();
      Object.assign(payload,{kind:b.kind,requestId:b.requestId});
    }
    if (["mailView","mailCommit"].includes(b.action)) {
      if (!/^\d+$/.test(b.id) || !["notify","confirm"].includes(b.type) ||
          !/^[\w-]{1,90}$/.test(b.rev)) return deny();
      Object.assign(payload,{id:b.id,type:b.type,rev:b.rev});
      if (b.action === "mailCommit") {
        if (!/^[a-f0-9-]{36}$/.test(b.batch)) return deny();
        Object.assign(payload,{batch:b.batch,date:b.date});
      }
    }
    if (b.action === "history") {
      if (!/^\d+$/.test(b.cid)) return deny();
      payload.cid = b.cid;
    }
    if (b.action === "save") {
      if (!Array.isArray(b.ops) || !b.ops.length || b.ops.length>200 || !/^[a-f0-9-]{36}$/.test(b.batch)) return deny();
      Object.assign(payload,{ops:b.ops,batch:b.batch});
    }
    if (b.action === "configure") Object.assign(payload,{base:b.base,patch:b.patch});
    const endpoint = test ? env.BETA_SPLIT_URL : env.BETA_VIEW_URL;
    const token = test ? env.BETA_SPLIT_TOKEN : env.BETA_VIEW_TOKEN;
    if (!token || !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(endpoint))
      return failure("Service not configured");
    stage = "Google connection failed";
    if(test)payload.measure=true;
    const started=Date.now();
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({...payload,token}),
      redirect: "manual",
    });
    let result = upstream;
    if ([302, 303].includes(upstream.status)) {
      stage = "Google redirect rejected";
      const next = new URL(upstream.headers.get("Location"));
      if (next.origin !== "https://script.googleusercontent.com") throw Error();
      stage = "Google response connection failed";
      result = await fetch(next.href, { redirect: "manual" });
    }
    if (!result.ok) return failure("Google HTTP " + result.status);
    stage = "Unexpected Google response";
    const data = await result.json();
    if (data.error) return data.retry ? failure("Busy") :
      reply({error: b.action==="save" ? "Save rejected. Review changes and sync again." : "Service rejected request"},409);
    if (["session","read"].includes(b.action)) {
      const p=b.action==="session"?data:data.profile;
      if (!p || p.email!==email || !p.it || !p.admin || p.role!=="IT" ||
          (test ? p.sheets.join()!=="TEST" : p.service!==sheet || p.canEdit!==false)) return deny();
      p.sheets=["TEST","RED","GREEN"];
      p.beta=true;
      p.service=sheet;
      p.previewReadOnly=!test;
      if (!test) p.dataWarning=sheet+" · Read only";
    }
    const durations={google:Date.now()-started};
    const timing=["google;dur="+durations.google];
    if(test && data._timing){
      for(const metric of ["gas","lock"]){
        const ms=data._timing[metric];
        if(Number.isSafeInteger(ms)&&ms>=0){durations[metric]=ms;timing.push(metric+";dur="+ms)}
      }
      delete data._timing;
    }
    // A second transport keeps timing available when a proxy rewrites headers.
    if(test && ["read","save","session"].includes(b.action))data._betaTiming=durations;
    return Response.json(data,{headers:{...headers,"Server-Timing":timing.join(", ")}});
  } catch {
    return failure(stage);
  }
}
