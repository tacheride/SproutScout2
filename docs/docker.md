# Local Docker testing

Build and run the app locally with Docker Desktop:

```powershell
docker compose up --build -d
docker compose ps
Invoke-RestMethod http://localhost:3000/healthz
```

The app listens on port 3000. SQLite, photos, and backups use the `./data` bind mount. The container runs as the unprivileged `node` user. On Linux hosts, make the host data directory writable by UID 1000 before starting the container:

```sh
mkdir -p data
sudo chown 1000:1000 data
```

To stop the app, run `docker compose down`. The data directory remains on the host.

## Build for NAS architectures

The builder retains the packaged `better-sqlite3` musl binary for each target architecture. The final image runs a SQLite query as the non-root user during the build. Build both architectures into a local OCI archive:

```sh
docker buildx build --platform linux/amd64,linux/arm64 --output type=oci,dest=./sproutscout-multiarch.tar .
```

For a single platform image loaded into the local Docker engine, use one of:

```sh
docker buildx build --platform linux/amd64 --load --tag sproutscout:local .
docker buildx build --platform linux/arm64 --load --tag sproutscout:local .
```

The image size can be checked after a single-platform build with `docker image inspect sproutscout:local --format '{{.Size}}'`; the release target is below 250 MB. The multi-platform OCI archive contains both platform variants.
