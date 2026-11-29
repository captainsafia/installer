import assert from "node:assert/strict";
import test from "node:test";
import worker from "../src/worker.ts";

test("Worker keeps public releases anonymous and PR lookups authenticated", async (t) => {
  const env = { GITHUB_TOKEN: "test-worker-token" };
  const request = (path) => worker.fetch(new Request("https://installer.test/demo/tool/" + path), env);
  const name = "tool-linux-amd64.tar.gz";
  const browser = "https://github.com/demo/tool/releases/download/v1/";
  const hash = "a".repeat(64);
  const asset = (name) => ({ name, size: 100, browser_download_url: browser + name, url: "https://api.github.com/assets/1" });
  const release = { tag_name: "v1", assets: [asset(name), asset("tool-windows-amd64.exe"), asset("checksums.txt")] };
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, { headers }) => {
    calls.push({ url, auth: new Headers(headers).get("Authorization") });
    if (url.endsWith("/pulls/7")) return new Response("private upstream details", { status: 401 });
    if (url.includes("/tags/error")) return new Response("private upstream details", { status: Number(url.slice(-3)) });
    if (url === browser + "checksums.txt") return new Response(hash + "  " + name);
    if (url.endsWith("/releases")) return Response.json([{ ...release, tag_name: "v2-beta", prerelease: true, published_at: "2026-01-01" }]);
    return Response.json(release);
  });
  for (const [route, tag] of [["latest", "v1"], ["preview", "v2-beta"], ["v1", "v1"]]) {
    const result = await (await request(route + ".json")).json();
    assert.equal(result.resolvedRelease, tag);
    assert.equal(result.assets[0].url, browser + name);
    assert.equal(result.assets[0].sha256, hash);
    const count = calls.filter(c => c.url.startsWith("https://api.")).length;
    for (const ext of [".sh", ".ps1"]) {
      assert.ok((await (await request(route + ext)).text()).includes(browser + (ext === ".ps1" ? "tool-windows-amd64.exe" : name)));
    }
    assert.equal(calls.filter(c => c.url.startsWith("https://api.")).length, count);
  }
  for (const status of [404, 401, 403, 429, 500]) {
    for (let i = 0; i < 2; i++) {
      const body = await (await request("error" + status + ".sh")).text();
      assert.match(body, status === 404 ? /tag .* not found/ : new RegExp("HTTP " + status));
      assert.doesNotMatch(body, /private upstream details/);
    }
    assert.equal(calls.filter(c => c.url.endsWith("/tags/error" + status)).length, 2);
  }
  assert.ok(calls.every(c => c.auth === null));
  await request("pr/7");
  assert.equal(calls.at(-1).auth, "Bearer test-worker-token");
});

test("missing public repository reports not found for latest and preview", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("private upstream details", { status: 404 }));
  for (const route of ["missing", "missing/preview"]) {
    const request = new Request("https://installer.test/demo/" + route, {
      headers: { Accept: "application/json" },
    });
    const response = await worker.fetch(request, {});
    assert.equal(response.status, 502);
    assert.equal(await response.text(), "Repository or release not found");
  }
});

test("public lookup reads shared metadata without a GitHub request", async (t) => {
  const asset = { name: "edge-linux-amd64.tar.gz", size: 100, browser_download_url: "https://github.com/demo/edge/releases/download/v3/edge-linux-amd64.tar.gz" };
  const cache = { match: async (key) => {
    assert.ok(key.startsWith("https://installer.test/.internal/public-release-v1?lookup="));
    return Response.json({ tag_name: "v3", assets: [asset] });
  }};
  const original = Object.getOwnPropertyDescriptor(globalThis, "caches");
  Object.defineProperty(globalThis, "caches", { configurable: true, value: { open: async () => cache } });
  t.after(() => original ? Object.defineProperty(globalThis, "caches", original) : delete globalThis.caches);
  const upstream = t.mock.method(globalThis, "fetch");
  const response = await worker.fetch(new Request("https://installer.test/demo/edge.json"), {});
  assert.equal((await response.json()).resolvedRelease, "v3");
  assert.equal(upstream.mock.callCount(), 0);
});
