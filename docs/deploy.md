# HTTPS deployment

The app container serves HTTP on port 3000. Put it behind a TLS reverse proxy or use Tailscale Serve so browsers see an HTTPS origin. Service workers, PWA installation, and some browser APIs require a secure context; `localhost` is the main HTTP exception.

## NAS reverse proxy

1. Give the NAS a stable address and choose a hostname such as `garden.example.com`. Point public DNS at the router, or configure split DNS if the name should only resolve inside the home network.
2. Create a trusted certificate for the hostname. A public reverse proxy can use an HTTP-01 challenge with inbound ports 80 and 443 forwarded to the NAS. A DNS-01 challenge can issue a certificate without exposing port 80.
3. In the NAS reverse proxy, create an HTTPS host for `garden.example.com` and forward it to the SproutScout HTTP port. Enable certificate renewal and redirect HTTP to HTTPS.
4. Forward the original `Host` and `X-Forwarded-Proto: https` headers. Set `TRUST_PROXY=true` in the SproutScout service environment. The server only treats the forwarded scheme as secure when this setting is enabled.
5. Limit direct access to the app port so requests reach it through the trusted proxy. If the proxy runs on the NAS host, set `BIND_ADDRESS=127.0.0.1` in the Compose environment. If it runs in Docker, put both containers on a shared Docker network, remove the published `ports` entry for SproutScout, and configure the proxy upstream as `http://sproutscout:3000`. Compose services on a shared network can address one another by service name ([Docker networking guide](https://docs.docker.com/compose/how-tos/networking/)).

The bundled Compose file binds to all host interfaces by default so local development works out of the box. Set these values in the project `.env` file before starting the production stack when the proxy runs on the NAS host:

```dotenv
BIND_ADDRESS=127.0.0.1
TRUST_PROXY=true
```

Docker port publishing uses the host address in the mapping; binding to `127.0.0.1` keeps that published port reachable from the host only ([Docker port publishing](https://docs.docker.com/engine/network/port-publishing/)). A reverse-proxy container should use a shared Docker network instead of this loopback binding.

## Tailscale Serve

Tailscale Serve gives tailnet devices an HTTPS URL while keeping the service private to the tailnet. It does not require router port forwarding. Enable MagicDNS and HTTPS certificates for the tailnet, then run this on the NAS host:

```sh
tailscale serve 3000
```

The command prints the HTTPS URL to use. Set `BIND_ADDRESS=127.0.0.1` and `TRUST_PROXY=true` in the Compose `.env`, then recreate the service. Leave Tailscale Funnel disabled; Serve is the private tailnet option. Follow the current [Tailscale Serve instructions](https://tailscale.com/docs/features/tailscale-serve) if your installed client shows different setup prompts.

Tailscale’s HTTPS certificates use the tailnet DNS name, and certificate hostnames are recorded in the public Certificate Transparency log. Check that the device name and tailnet name are acceptable for public listing before enabling certificates ([Tailscale HTTPS certificates](https://tailscale.com/docs/how-to/set-up-https-certificates)). Tailscale Serve manages the certificate for the served HTTPS endpoint.

## Verify HTTPS and install the PWA

Open the HTTPS URL on the home Wi-Fi network, then test from a phone with Wi-Fi disabled if remote access is expected. Confirm the browser reports a valid certificate and no redirect loop. Open browser developer tools and run:

```js
window.isSecureContext;
Boolean(navigator.serviceWorker);
```

Both results should be `true`. Check the health endpoint at `https://<your-hostname>/healthz`; it should return `{"status":"ok"}`. Check that the app shell loads at the same HTTPS origin.

- **iPhone/iPad:** open the URL in Safari, tap Share, then choose **Add to Home Screen**. Launch the new icon and check that the shell opens.
- **Android:** open the URL in Chrome and choose **Install app** or **Add to Home screen** from the browser menu. Launch the installed app and check that the shell opens.

### Owner verification

P0-10 is complete after the owner confirms the HTTPS URL works on their NAS and the PWA installs on a phone. Record which route was used (NAS reverse proxy or Tailscale Serve) and any phone/browser issues here.

| Check                                        | Result                     |
| -------------------------------------------- | -------------------------- |
| NAS reverse proxy or Tailscale Serve         | Pending owner confirmation |
| HTTPS URL loads without certificate warnings | Pending                    |
| `window.isSecureContext` is true             | Pending                    |
| PWA installs and launches on iOS or Android  | Pending                    |
