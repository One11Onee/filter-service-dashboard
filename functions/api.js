import { createRemoteJWKSet, jwtVerify } from "../vendor/access.mjs";
const keys = new Map();
const reply = (body, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private,no-store" },
  });
// Preview never inherits production credentials. Only the configured release host can use RED/GREEN.
export function routeService(origin, env, body) {
  const production =
    !!env.PRODUCTION_ORIGIN &&
    origin === env.PRODUCTION_ORIGIN &&
    (!env.CF_PAGES_BRANCH || env.CF_PAGES_BRANCH === "main");
  if (!production) {
    if (
      !["session", "read", "settings", "audit", "history"].includes(body.action)
    )
      throw Error("Preview is read only");
    if (body.sheet && body.sheet !== "TEST") throw Error("TEST only");
    body.sheet = "TEST";
  } else {
    if (!body.sheet && body.action === "session") body.sheet = "RED";
    if (!["RED", "GREEN", "TEST"].includes(body.sheet))
      throw Error("Invalid service");
    if (
      body.sheet === "TEST" &&
      !["session", "read", "settings", "audit", "history"].includes(body.action)
    )
      throw Error("TEST is read only");
  }
  const test = body.sheet === "TEST";
  return {
    url: test ? env.TEST_GAS_URL : env.GAS_URL,
    token: test ? env.TEST_BRIDGE_TOKEN : env.BRIDGE_TOKEN,
    production,
  };
}
export async function onRequestPost({ request, env }) {
  const { ACCESS_ISSUER: issuer, ACCESS_AUD: audience } = env;
  if (!issuer || !audience) return reply({ error: "API not configured" }, 503);
  if (
    request.headers.get("Origin") !== new URL(request.url).origin ||
    request.headers.get("content-type") !== "application/json"
  )
    return reply({ error: "Invalid origin" }, 403);
  let email;
  try {
    if (!keys.has(issuer))
      keys.set(
        issuer,
        createRemoteJWKSet(new URL(issuer + "/cdn-cgi/access/certs")),
      );
    const { payload } = await jwtVerify(
      request.headers.get("Cf-Access-Jwt-Assertion"),
      keys.get(issuer),
      {
        issuer,
        audience,
        algorithms: ["RS256"],
        requiredClaims: ["exp", "email"],
      },
    );
    email = payload.email.trim().toLowerCase();
    if (!email) throw Error();
  } catch {
    return reply({ error: "Sign in again" }, 401);
  }
  try {
    const raw = await request.text();
    if (raw.length > 150000) return reply({ error: "Reduce batch size" }, 413);
    const body = JSON.parse(raw);
    if(!body || typeof body!=="object" || Array.isArray(body) || ["email","token"].some(k=>Object.hasOwn(body,k)))return reply({error:"Invalid request"},400);
    if (body.action === "identity") return reply({ email });
    let route;
    try {
      route = routeService(new URL(request.url).origin, env, body);
    } catch (e) {
      return reply({ error: e.message }, 403);
    }
    const { url: GAS_URL, token: BRIDGE_TOKEN } = route;
    if (
      !GAS_URL ||
      !BRIDGE_TOKEN ||
      !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(GAS_URL)
    )
      return reply({ error: "API not configured" }, 503);
    const started=Date.now();
    let result = await fetch(GAS_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, email, token: BRIDGE_TOKEN }),
      redirect: "manual",
    });
    if ([302,303].includes(result.status)){
      const next=new URL(result.headers.get("Location"));
      if(next.origin!=="https://script.googleusercontent.com")throw Error();
      result=await fetch(next.href,{redirect:"manual"});
    }
    if (!result.ok) throw Error();
    const payload = await result.json();
    if (!payload.error && ["session", "read"].includes(body.action)) {
      const profile = body.action === "session" ? payload : payload.profile;
      if (body.sheet === "TEST") {
        if (!profile?.admin || profile.sheets.join() !== "TEST")
          return reply({ error: "TEST access denied" }, 403);
        profile.canEdit = false;
        profile.previewReadOnly = true;
      }
      if (
        route.production &&
        profile?.admin &&
        env.TEST_GAS_URL &&
        env.TEST_BRIDGE_TOKEN
      )
        profile.sheets = ["RED", "GREEN", "TEST"];
    }
    const response=reply(payload);
    response.headers.set("Server-Timing","google;dur="+(Date.now()-started));
    return response;
  } catch {
    return reply({ error: "Service unavailable. Retry shortly." }, 502);
  }
}
