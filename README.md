# Installer (TypeScript/Node.js)

A GitHub release installer service, running on [Node.js](https://nodejs.org) with [Hono](https://hono.dev). This project is a port of [jpillora/installer](https://github.com/jpillora/installer).

The main branch of this repo is deployed to [i.safia.sh](https://i.safia.sh/).


## Usage

### Linux/macOS (Shell)

```sh
# Install <owner>/<repo> at a specific release
curl https://i.safia.sh/<owner>/<repo>/<release> | sh

# Install latest release
curl https://i.safia.sh/<owner>/<repo> | sh

# Install latest prerelease (preview)
curl https://i.safia.sh/<owner>/<repo>/preview | sh

# Install to /usr/local/bin/ (with move flag)
curl "https://i.safia.sh/<owner>/<repo>?move=1" | sh
```

### Windows (PowerShell)

```powershell
# Install latest release (auto-detects PowerShell via User-Agent)
irm https://i.safia.sh/<owner>/<repo> | iex

# Install latest prerelease (preview)
irm https://i.safia.sh/<owner>/<repo>/preview | iex

# Install specific release
irm https://i.safia.sh/<owner>/<repo>/<release> | iex

# Explicit PowerShell script (use .ps1 extension)
irm https://i.safia.sh/<owner>/<repo>.ps1 | iex
```

The installer automatically detects Windows assets (`.exe`, `.zip`) and generates a PowerShell script that:
- Downloads the appropriate binary for your architecture (x64, arm64)
- Extracts archives if needed (`.zip`, `.tar.gz`)
- Installs to `%LOCALAPPDATA%\<binary>\bin\`
- Adds the install directory to your user PATH

### Path API

#### Releases

```
/:owner/:repo/:release?
```

* `owner` - GitHub user or organization (**required**)
* `repo` - GitHub repository (**required**)
* `release` - Release tag (optional, defaults to `latest`, use `preview` for latest prerelease)

#### PR Artifacts

```
/:owner/:repo/pr/:prNumber
```

Download binaries from GitHub Actions workflow artifacts for a pull request. Requires authentication via `gh` CLI or `GITHUB_TOKEN`.

**Note:** Only artifacts from workflows with `pr-publish` in the filename (e.g., `.github/workflows/pr-publish.yml`) are resolved. The workflow must be triggered by a `pull_request` event.

```sh
# Install from PR #123
curl https://i.safia.sh/<owner>/<repo>/pr/123 | sh
```

### Content Negotiation

The API returns different formats based on file extension, `Accept` header, or User-Agent:

| Extension / Accept Header / User-Agent | Response |
|----------------------------------------|----------|
| `*/*` (default) | Shell script (`text/x-shellscript`) |
| `.ps1` extension | PowerShell script (`text/plain`) |
| PowerShell User-Agent | PowerShell script (auto-detected) |
| `.sh` extension | Shell script (`text/x-shellscript`) |
| `.json` extension or `application/json` header | JSON with asset details |
| `.txt` extension or `text/plain` header | Plain text install instructions |

### Query Parameters

* `?move=1` - Install to `/usr/local/bin/` instead of `~/.{binary}/bin/`
* `?insecure=1` - Skip certificate checks
* `?as=` - Rename the binary
* `?select=` - Filter assets by name substring
* `?os=` - Override OS detection
* `?arch=` - Override architecture detection

### Install Location

By default, binaries are installed to `~/.{binaryName}/bin/{binaryName}`. For example, installing `lazygit` would save to `~/.lazygit/bin/lazygit`.

To add to your PATH:
```sh
export PATH="$HOME/.lazygit/bin:$PATH"
```

Use `?move=1` to install to `/usr/local/bin/` instead (may require sudo).

## Quick Start

```bash
# Install dependencies
npm install

# Run development server (with hot reload)
npm run dev

# Build for production
npm run build

# Run production server
npm start
```

## Testing

Tests use [Hurl](https://hurl.dev) for HTTP API testing.

```bash
# Start the server first
npm start &

# Run all tests
npm test

# Run specific test
hurl --test tests/uv.hurl
```

## Cloudflare Deployment

This app can be deployed to Cloudflare Workers:

```bash
# Install dependencies (includes wrangler)
npm install

# Run locally with Cloudflare Workers runtime
npm run dev:cf

# Deploy to Cloudflare Workers
npm run deploy
```

### Setting Secrets

```bash
# Set your GitHub token for higher API rate limits
wrangler secret put GITHUB_TOKEN
```

## Configuration

Configuration via environment variables:

| Variable | Description | Default |
|----------|-------------|---------|
| `HTTP_HOST` | Host to bind to | `0.0.0.0` |
| `PORT` | Port to listen on | `3000` |
| `USER` | Default GitHub user | `captainsafia` |
| `GITHUB_TOKEN` | GitHub API token (for rate limiting and PR artifacts) | N/A |
| `GH_TOKEN` | Alias for `GITHUB_TOKEN` | N/A |
### Optional GitHub App for public releases

Each deployer can register a private GitHub App under their own user or organization.
Set its homepage to the installer URL, disable webhooks, and leave user authorization
and callbacks unconfigured. Grant **Contents: read-only** and the required
**Metadata: read-only** repository permission. Install it on **Only select repositories**
and select one public repository you control.

Set these Worker variables in your own deployment:

| Variable | Value |
| --- | --- |
| `GITHUB_APP_ID` | Numeric App ID from the App settings |
| `GITHUB_APP_INSTALLATION_ID` | Numeric installation ID from the installation settings URL |
| `GITHUB_APP_REPOSITORY_ID` | Numeric ID of the selected repository, available from `gh api repos/OWNER/REPO --jq .id` |

Generate a private key under the App settings. From your own Worker project, send the
key to Wrangler as a secret in the PKCS#8 PEM format supported by Workers:

```sh
openssl pkcs8 -topk8 -nocrypt -in downloaded-app-key.pem | npx wrangler secret put GITHUB_APP_PRIVATE_KEY
```

Keep the downloaded key private. Node deployments use the same environment names.
With all four settings omitted, the installer uses its existing anonymous release lookup.

Latest and pinned public release metadata can use the installation quota. Tokens
request read-only contents for exactly the configured repository and refresh before
expiry. For other public repositories, GitHub may allow reads or deny access under
the installation or organization policy. Missing or explicitly inaccessible resources
fall back to the anonymous route. Rate-limit errors are returned directly.

The installer verifies public repository visibility, rejects drafts, and checks the
published tag anonymously before using authenticated metadata. It never adds those
results to the shared release cache. Preview discovery, asset and checksum downloads,
and PR artifact credentials keep their existing behavior.
