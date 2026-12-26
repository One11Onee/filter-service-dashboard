// IT-only beta mounted alongside the existing homepage. Production reads use an independent, read-only service.
import { createRemoteJWKSet, jwtVerify } from "../../beta/access.mjs";
const host = "https://itsaso.sqrtone.com";
const keysets = new Map();
const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
};
const reply = (body, status = 200) => Response.json(body, { status, headers });
const deny = () => reply({ error: "IT access required" }, 403);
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
  if (!email) return deny();
  if (url.pathname === "/beta")
    return Response.redirect(host + "/beta/" + url.search, 302);
  if (url.pathname === "/beta/" && request.method === "GET") {
    return new Response(html, {
      headers: { ...headers, "Content-Type": "text/html;charset=utf-8" },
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
    const raw = await request.text();
    if (raw.length > 150000) return deny();
    const b = JSON.parse(raw);
    if (b.viewAs || b.email || b.token || b.source) return deny();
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
    return reply(data);
  } catch {
    return failure(stage);
  }
}
