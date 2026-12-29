# Expose Papernook on a custom domain

[← Documentation home](README.md)

Papernook requires the same Sidedoor access policy on every hostname. A custom
domain changes how traffic reaches the server, not how authentication works.
Caddy should terminate TLS before forwarding the app and WebDAV to their
loopback-bound ports.

## Recommended configuration

Add these values to `.env`:

```dotenv
PAPERNOOK_URL=https://papernook.example.com
PAPERNOOK_WEBDAV_URL=https://dav-papernook.example.com
# These are already the defaults. Keep them explicit on an internet host.
APP_HOST=127.0.0.1
WEBDAV_HOST=127.0.0.1

# One Caddy proxy is the default.
TRUSTED_PROXY_HOPS=1

# Optional. When unset, Papernook generates data/session-secret.
# SESSION_SECRET=<at least 32 random characters>
```

Then:

1. Create DNS `A` and, when applicable, `AAAA` records for the app and WebDAV
   hostnames. Point both at the server.
2. Replace `papernook.example.com` with the app hostname in
   [`Caddyfile.example`](../Caddyfile.example), and set the same HTTPS origin in
   `PAPERNOOK_URL`. Sidedoor binds passkeys and secure sessions to this stable
   canonical origin.
3. Replace `dav-papernook.example.com` with the WebDAV hostname routed to the
   sidecar. Set its HTTPS URL in `PAPERNOOK_WEBDAV_URL`.
4. Put Caddy in front of both loopback services. Start with
   [`Caddyfile.example`](../Caddyfile.example).
5. Restart with `docker compose up -d`.
6. Open the HTTPS domain in a private browser window. The Sidedoor sign-in
   screen must appear before private content.

Authentication remains on for the custom domain, Tailscale names, LAN
addresses, and direct IP requests. Passkeys work on the configured HTTPS
origin and on localhost. Keep a stable hostname so registered passkeys remain
usable.

## Keep Tailscale access

Loopback bindings intentionally prevent other machines from opening raw ports
`3000` and `8080`. If this server should also be reachable privately through
Tailscale, publish those loopback services to the tailnet:

```bash
tailscale serve --bg 3000
tailscale serve --bg --tcp=8080 tcp://127.0.0.1:8080
tailscale serve status
```

The first command is also the recommended route for Tailscale-only installs:
production session cookies require HTTPS. It prints an app URL such as
`https://papernook-server.example-tailnet.ts.net`. The second keeps WebDAV
available at
`http://papernook-server.example-tailnet.ts.net:8080`. These routes remain
tailnet-only; do not use Tailscale Funnel.

See the current
[Tailscale Serve command reference](https://tailscale.com/docs/reference/tailscale-cli/serve)
if your installed client reports different syntax.

## What visitors see

The installer creates the first Admin profile and shared password locally.
Visitors enter the shared password or use a household passkey before choosing
a profile. The server owner can reset a lost password with
`papernook access reset`.

Share the app URL and household password through a secure channel. Sidedoor
manages the shared password, passkeys, and sessions.
`SESSION_SECRET` is optional; Papernook generates it once in
`data/session-secret` when it is unset so sessions survive container rebuilds.

Share links do not require the gate or a profile session. Their unguessable
share id is the capability to read that one shared paper.

## Still on you

- **Keep raw ports on loopback.** `APP_HOST` and `WEBDAV_HOST` both default to
  `127.0.0.1`. Caddy terminates TLS in front of them. Setting either to
  `0.0.0.0` publishes plaintext HTTP, so do it only on a trusted network.
  WebDAV sends its password in clear on a plaintext connection.
- **Terminate TLS at the proxy.** Do not serve the app publicly over plain
  HTTP.
- **Protect WebDAV separately.** Use a strong, unique `WEBDAV_PASS`. Either
  set `PAPERNOOK_WEBDAV_URL` to that HTTPS endpoint, and proxy it separately
  from the app; or keep WebDAV Tailscale-only.
- **Treat capture tokens as secrets.** Bookmarklets POST them in request bodies
  so they do not enter history, proxy logs, or referrers. They remain bearer
  credentials and can be rotated in Settings.
- **Add edge controls when needed.** A Caddy rate-limit plugin or fail2ban can
  protect the authentication endpoints before requests reach the app.
- **Check [proxy trust](#proxy-trust).** Only your reverse proxy should be
  able to reach the app port when forwarded addresses are enabled.
- **Choose agent providers deliberately.** Claude Code and Codex CLI providers
  are allowed. Selecting one in Settings records the admin's consent.

## Proxy trust

Set `TRUSTED_PROXY_HOPS` explicitly to enable the household password limit
of five failures per network. Use `1` when Caddy replaces `X-Forwarded-For`
with one visitor address. If a chain of trusted proxies appends addresses,
count those entries from the right. With `2`, the last two entries must
both be IP addresses and the app uses the first of those two. Set `0` when
clients can reach the app directly.

All visitors share ten failed household password attempts per 15 minutes.
One IPv4 address or IPv6 /64 can use five of those attempts. This includes
signing in while creating a profile. People sharing a network share its
allowance. Passkeys remain available.

If the hop count is missing or invalid, only the short request limits
use the existing proxy default. A missing or invalid trusted address or
a `CF-Worker` header also leaves the household total in effect without
charging a network. After an upgrade, let any active 15-minute window
expire before rolling back to a version that drops network records.

## Final check

- [ ] `https://papernook.example.com` shows Sidedoor sign-in in a fresh browser.
- [ ] `/api/v1/access/capabilities` reports `"passkeys":true` on that origin.
- [ ] `http://<server>:3000` is not reachable from the public internet.
- [ ] WebDAV accepts its own credentials and exposes only paper PDFs.
- [ ] A fresh browser requires the shared password or a registered household passkey.
- [ ] A share link opens its one paper without a login.
- [ ] `TRUSTED_PROXY_HOPS` matches the deployed proxy chain.
- [ ] `WEBDAV_PASS` is backed up and never committed to Git.
