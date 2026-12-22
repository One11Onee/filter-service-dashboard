import { test } from "node:test";
import assert from "node:assert/strict";
import { routeService } from "../functions/api.js";
const prod = "https://prod.example.invalid",
  preview = "https://dev.example.invalid";
const env = {
  PRODUCTION_ORIGIN: prod,
  GAS_URL: "live",
  BRIDGE_TOKEN: "live-key",
  TEST_GAS_URL: "mock",
  TEST_BRIDGE_TOKEN: "test-key",
};
test("Preview is TEST only and never obtains production keys", () => {
  for (const sheet of ["RED", "GREEN"])
    assert.throws(() => routeService(preview, env, { action: "read", sheet }));
  for (const action of ["save", "configure", "testMail", "link"])
    assert.throws(() => routeService(preview, env, { action, sheet: "TEST" }));
  assert.equal(
    routeService(preview, env, { action: "session" }).token,
    "test-key",
  );
  assert.equal(
    routeService(
      prod,
      { ...env, CF_PAGES_BRANCH: "phase2-review" },
      { action: "session" },
    ).url,
    "mock",
  );
  assert.equal(
    routeService(preview, { GAS_URL: "live" }, { action: "session" }).url,
    undefined,
  );
});
test("Only a matching release host uses production; TEST still read only", () => {
  for (const sheet of ["RED", "GREEN"])
    assert.equal(
      routeService(prod, env, { action: "read", sheet }).url,
      "live",
    );
  assert.throws(() =>
    routeService(prod, env, { action: "save", sheet: "TEST" }),
  );
  assert.equal(
    routeService(prod, env, { action: "read", sheet: "TEST" }).token,
    "test-key",
  );
});

import { readFileSync } from "node:fs";
test("Unbuilt Pages checkout has the same domain module as the built dashboard", () => {
  assert.equal(
    readFileSync("app/domain.js", "utf8").replace(/\r\n/g, "\n"),
    readFileSync("GAS/Domain.gs", "utf8").replace(/\r\n/g, "\n") +
      "\nexport default Domain;\n",
  );
});

test("Pages API rejects requests with missing setup or anonymous sessions",async()=>{
 const {onRequestPost}=await import("../functions/api.js");
 const request=new Request(preview+"/api",{method:"POST",headers:{"Content-Type":"application/json",Origin:preview},body:'{"action":"read"}'});
 assert.equal((await onRequestPost({request,env:{}})).status,503);
 assert.equal((await onRequestPost({request,env:{ACCESS_ISSUER:"https://access.example.invalid",ACCESS_AUD:"test"}})).status,401);
});
