// The CI job token is a real GitHub App installation token for this repository.
for (const repo of [process.env.GITHUB_REPOSITORY, "astral-sh/uv"]) {
  const response = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=1`, {
    headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, "User-Agent": "installer-ci" },
    redirect: "error",
  });
  console.log(`Release list for ${repo}: HTTP ${response.status}`);
  if (response.status !== 200 || !Array.isArray(await response.json())) process.exitCode = 1;
}
