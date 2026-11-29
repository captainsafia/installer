import githubAppJwt from "universal-github-app-jwt";
import type { GHRelease } from "./types";

export interface AppEnvironment {
  GITHUB_APP_ID?: string;
  GITHUB_APP_INSTALLATION_ID?: string;
  GITHUB_APP_REPOSITORY_ID?: string;
  GITHUB_APP_PRIVATE_KEY?: string;
}

export interface AppConfig {
  id: string;
  installation: string;
  repository: number;
  key: string;
}

export function readApp(env: AppEnvironment): AppConfig | undefined {
  const { GITHUB_APP_ID: id, GITHUB_APP_INSTALLATION_ID: installation,
    GITHUB_APP_REPOSITORY_ID: repository, GITHUB_APP_PRIVATE_KEY: key } = env;
  if (!id && !installation && !repository && !key) return;
  if (!id || !/^\d+$/.test(id) || !installation || !/^\d+$/.test(installation) ||
      !repository || !/^[1-9]\d*$/.test(repository) || !Number.isSafeInteger(Number(repository)) || !key) {
    throw new Error("Incomplete GitHub App configuration");
  }
  return { id, installation, repository: Number(repository), key };
}

let cached: { config: AppConfig; token: string; expires: number } | undefined;

async function installationToken(config: AppConfig): Promise<string> {
  if (cached && cached.expires > Date.now() + 60_000 &&
      cached.config.id === config.id && cached.config.installation === config.installation &&
      cached.config.repository === config.repository && cached.config.key === config.key) return cached.token;

  try {
    const jwt = await githubAppJwt({ id: config.id, privateKey: config.key });
    const response = await fetch(`https://api.github.com/app/installations/${config.installation}/access_tokens`, {
      method: "POST", redirect: "error",
      headers: { Authorization: `Bearer ${jwt.token}`, "User-Agent": "installer", "Content-Type": "application/json" },
      body: JSON.stringify({ repository_ids: [config.repository], permissions: { contents: "read" } }),
    });
    if (response.status !== 201) throw new Error();
    const data = await response.json() as { token: string; expires_at: string };
    const expires = Date.parse(data.expires_at);
    if (!data.token || !(expires > Date.now())) throw new Error();
    cached = { config, token: data.token, expires };
    return data.token;
  } catch {
    throw new Error("Could not obtain a GitHub App installation token");
  }
}

// Only published releases independently visible to anonymous visitors may leave this path.
// Undefined asks the caller to resolve the public route normally (including renamed repos).
export async function appRelease(config: AppConfig, owner: string, repo: string, channel: string): Promise<GHRelease | undefined> {
  const token = await installationToken(config);
  const headers = { Authorization: `Bearer ${token}`, "User-Agent": "installer", Accept: "application/vnd.github+json" };
  async function get(path: string): Promise<Response | undefined> {
    const response = await fetch("https://api.github.com" + path, { headers, redirect: "manual" });
    if (response.status === 301 || response.status === 404) return;
    if (response.status === 403 && response.headers.get("x-ratelimit-remaining") !== "0") {
      const data = await response.clone().json().catch(() => null) as {message?: string} | null;
      if (data?.message === "Resource not accessible by integration") return;
    }
    if (!response.ok) throw new Error(`GitHub App request failed (HTTP ${response.status})`);
    return response;
  }
  const repoResponse = await get(`/repos/${owner}/${repo}`);
  if (!repoResponse) return;
  const info = await repoResponse.json() as { id: number; private: boolean; visibility: string; full_name: string };
  if (info.private !== false || info.visibility !== "public" || !Number.isSafeInteger(info.id) ||
      info.full_name?.toLowerCase() !== `${owner}/${repo}`.toLowerCase()) return;
  const selector = channel === "latest" ? "latest" : "tags/" + encodeURIComponent(channel);
  const releaseResponse = await get(`/repositories/${info.id}/releases/${selector}`);
  if (!releaseResponse) return;
  const release = await releaseResponse.json() as GHRelease;
  if (release.draft !== false || !release.tag_name || (channel !== "latest" && channel !== release.tag_name)) return;
  const page = await fetch(`https://github.com/${owner}/${repo}/releases/tag/${encodeURIComponent(release.tag_name)}`,
    { method: "HEAD", redirect: "manual" });
  if (page.status !== 200) return;
  return release;
}
