// Loaded only by the loopback CI integration server. Give live GitHub REST
// fixtures the job's read-only quota. Worker authentication is tested separately.
const upstream = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.origin === "https://api.github.com" && request.method === "GET" &&
      /^\/repos\/[^/]+\/[^/]+\/releases(?:\/|$)/.test(url.pathname) &&
      !request.headers.has("Authorization")) {
    request.headers.set("Authorization", `Bearer ${process.env.GITHUB_TOKEN}`);
    const response = await upstream(request, { redirect: "manual" });
    // GitHub redirects renamed repositories to their numeric REST resource.
    const location = response.headers.get("location");
    if (response.status === 301 && location) {
      const target = new URL(location, url);
      if (target.origin === url.origin && /^\/repositories\/\d+\/releases(?:\/|$)/.test(target.pathname)) {
        return upstream(target, { headers: request.headers, redirect: "error" });
      }
    }
    return response;
  }
  return upstream(request);
};
