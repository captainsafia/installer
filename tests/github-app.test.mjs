import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import worker from "../src/worker.ts";

test("configured Worker uses a scoped installation only for published public releases", async (t) => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const env = {
    GITHUB_APP_ID: "11", GITHUB_APP_INSTALLATION_ID: "22", GITHUB_APP_REPOSITORY_ID: "33",
    GITHUB_APP_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }),
    GH_TOKEN: "artifact-fixture",
  };
  let mode = "public", minted = 0, anonymous = 0, proof = 0, artifacts = 0;
  const asset = { name: "tool-linux-amd64.tar.gz", size: 100, browser_download_url: "https://github.com/example/tool/releases/download/v1/tool-linux-amd64.tar.gz" };
  const release = { tag_name: "v1", draft: false, assets: [asset] };
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const auth = new Headers(init.headers).get("Authorization");
    if (url.endsWith("/access_tokens")) {
      assert.deepEqual(JSON.parse(init.body), { repository_ids: [33], permissions: { contents: "read" } });
      assert.equal(init.redirect, "error");
      const [header, payload, signature] = auth.slice(7).split(".");
      assert.ok(verify("RSA-SHA256", Buffer.from(header+"."+payload), publicKey, Buffer.from(signature,"base64url")));
      assert.equal(JSON.parse(Buffer.from(payload,"base64url")).iss, "11");
      minted++;
      return Response.json({ token: "installation-fixture", expires_at: new Date(Date.now()+3600000).toISOString() }, { status: 201 });
    }
    if (url.includes("/pulls/")) {
      artifacts++;
      assert.equal(auth, "Bearer artifact-fixture");
      return new Response(null, {status:404});
    }
    if (auth) {
      assert.equal(auth, "Bearer installation-fixture");
      assert.equal(init.redirect, "manual");
      if (url.endsWith("/repos/example/tool")) {
        if (mode === "denied") return new Response(null, {status:404});
        return Response.json({id:33, full_name:"example/tool", private:mode==="private", visibility:mode==="private"?"private":"public"});
      }
      assert.match(url,/\/repositories\/33\/releases\/(latest|tags\/v1)$/);
      return Response.json({...release,draft:mode==="draft"});
    }
    if (url.startsWith("https://github.com/")) {
      proof++;
      assert.equal(init.method,"HEAD");
      return new Response(null,{status:mode==="unpublished"?404:200});
    }
    anonymous++;
    if (mode==="denied") return Response.json(release);
    return new Response(null,{status:404});
  });
  const request = path => worker.fetch(new Request("https://installer.test/example/tool/"+path),env);
  for (const path of ["latest.json","v1.sh"]) assert.ok((await (await request(path)).text()).includes(asset.browser_download_url));
  assert.equal(minted,1);
  assert.equal(proof,2);
  for (mode of ["private","draft","unpublished"]) {
    // Keep the repo public when testing draft and page checks.
    const response = await request("latest.json");
    assert.equal(response.status,502);
    assert.ok(!(await response.text()).includes(asset.browser_download_url));
  }
  mode="denied";
  assert.equal((await request("latest.json")).status,200);
  mode="public";
  await request("preview.json");
  await request("pr/1.json");
  assert.equal(artifacts,1);
  assert.equal(anonymous,5);
});
