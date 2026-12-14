# SproutScout

## Docker Desktop on Windows

Run Compose from the repository root. On Matt's PC Docker Desktop is installed
per user under `C:\Users\Matt\AppData\Local\Programs\DockerDesktop`. Codex
shells may lack Docker on PATH and may redirect LOCALAPPDATA. Use USERPROFILE
and add the **whole bin directory** so Buildx can find
`docker-credential-desktop.exe` too. Repeat this setup in each new PowerShell
process that runs Docker. It leaves the system PATH unchanged.

```powershell
$dockerBin = Join-Path $env:USERPROFILE 'AppData\Local\Programs\DockerDesktop\resources\bin'
if (Test-Path -LiteralPath (Join-Path $dockerBin 'docker.exe')) {
    $env:Path = "$dockerBin;$env:Path"
}
docker version --format '{{.Server.Version}}'
docker compose ps
```

The Codex sandbox on this PC denies access to the Docker Desktop Linux engine
named pipe. Request host execution with `require_escalated` for commands that
need the engine. Include the PATH setup in that same command. If discovery
fails, check the standard install under
`$env:ProgramFiles\Docker\Docker\resources\bin` and the active Docker context.
An empty process list or failed PATH lookup in the sandbox is inconclusive.

## Local deployment

- For status checks, inspect the existing service without rebuilding or restarting it.
  The Compose service is `sproutscout`, its local image is `sproutscout:local`,
  and the default URL is `http://localhost:3000`. Check for a host port
  override with `docker compose port sproutscout 3000`.
- For an authorized local update, reuse Docker's build cache and build only
  the native platform. Use `docker compose up -d --build --wait sproutscout`.
  If the tested image is already tagged `sproutscout:local`, use
  `--no-build --pull never` in place of `--build`. Reserve multi-platform builds for NAS
  releases, architecture-specific changes or explicit verification requests.
- Preserve the existing `./data` bind mount. Before applying a migration to
  an existing database, use SQLite's online backup API for
  `/data/sproutscout.db`, verify the backup with `PRAGMA integrity_check`,
  and retain the prior image ID under a rollback tag.
- Verify Compose health, `/healthz` and `/api/catalog/version`. When checking
  catalog changes, compare the version with the expected build and confirm
  `/api/catalog/full` returns JSON with plants and relations. An outdated
  build can return the HTML app shell with HTTP 200 for an unknown API route.
- For isolated restart tests, use disposable data and rediscover dynamically
  assigned ports with `docker port` after each restart.

See [Docker testing](docs/docker.md) and [NAS deployment](docs/deploy.md).
