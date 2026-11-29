// Loaded only by the loopback CI integration server. Give live GitHub REST
// fixtures the job's read-only quota. Worker authentication is tested separately.
const upstream = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.origin === "https://api.github.com" && request.method === "GET" &&
      /^\/repos\/[^/]+\/[^/]+\/releases(?:\/|$)/.test(url.pathname) &&
      !request.headers.has("Authorization")) {
    request.headers.set("Authorization", `Bearer ${process.env.GITHUB_TOKEN}`);
    return upstream(request, { redirect: "error" });
  }
  return upstream(request);
};
