# Server hardening

The "Server hardening" part of the security ticket (`stages-todo.png`), and the server baseline of briefing section 7: SSH access model, non-root deploy user, firewall rules. **Public: HTTPS API + frontend; ops: SSH.**

TrackFlow has no production server yet (`docs/security/baseline-2026-11-30.md` §2.1). The hardening is therefore code in `deploy/`. It was proven on a throwaway Ubuntu 24.04 server, attacked from a second machine. The same script hardens a real server, for example a DigitalOcean droplet, as described in section 3.

| Checklist item | How it is met | Proof |
| --- | --- | --- |
| A dedicated, non-root user for day-to-day operations | `trackflow`: SSH key only, `sudo` with a password. A separate service account `trackflow-app` runs the application, with no login and no sudo. | `trackflow + key → uid=1001`; `sudo -n → a password is required`; `check.sh` §1 |
| Restrict or disable direct SSH root login | Root's password is locked, and `PermitRootLogin no`, `PasswordAuthentication no`, `AllowUsers trackflow` | Root with password: before `uid=0`, after **denied**. Root with a valid key: after **denied** |
| Explicit folder permissions separating code, logs and sensitive configuration | Four folders with their own owners and modes (section 1.3); umask 027 | `check.sh` §3, nothing world-readable |
| A firewall that allows only the strictly necessary ports | `ufw`: inbound denied by default; 22 (rate-limited), 80 and 443 allowed | Before: 11/11 ports reachable. After: 22, 80, 443 only; the other 8 filtered |

Evidence: `audit/security/before/server-hardening.txt` and `audit/security/after/server-hardening.txt`.

## 1. What `deploy/hardening/harden.sh` does

It runs as root, once per server, on Ubuntu 22.04/24.04 or Debian 12. Running it again changes nothing; the proof runs it twice.

### 1.1 Accounts

| Account | For | Login | Privileges |
| --- | --- | --- | --- |
| `root` | nothing day to day | password locked (`passwd -l`); SSH refuses it | `sudo` through an operator |
| `trackflow` (`OPS_USER`) | operators | SSH with a key only | `sudo`, which asks for its password: each person's actions are on record |
| `trackflow-app` (`APP_USER`) | the API, worker and MCP processes | none (`/usr/sbin/nologin`) | none; writes only its data and log folders |

### 1.2 SSH (`deploy/hardening/sshd/10-trackflow-hardening.conf`)

sshd keeps the **first** value it reads, and reads drop-ins in name order. The file is `10-…` so it wins over the `50-cloud-init.conf` that cloud images ship with `PasswordAuthentication yes`. The proof's throwaway server has exactly that file, and the hardening still wins.

| Setting | Value | Why |
| --- | --- | --- |
| `PermitRootLogin` | `no` | No direct root login, by any method |
| `PasswordAuthentication`, `KbdInteractiveAuthentication` | `no` | Keys only: no password guessing |
| `AuthenticationMethods` | `publickey` | |
| `AllowUsers` | `trackflow` | Only the operations account |
| `MaxAuthTries` / `LoginGraceTime` / `MaxStartups` | `3` / `30` / `10:30:60` | Slow down guessing; drop half-open sessions |
| `X11Forwarding`, `AllowAgentForwarding`, `PermitTunnel` | `no` | Not needed |
| `AllowTcpForwarding` | `local` | Lets an operator reach a loopback dashboard (Flower, Qdrant) through a tunnel instead of opening its port |

Lockout protection: the script stops unless `OPS_PUBKEY_FILE` holds a public key, installs that key for `trackflow` first, and reloads sshd only after `sshd -t` accepts the new configuration.

### 1.3 Folders

| Path | Mode | Owner:group | Holds | Who can read / write |
| --- | --- | --- | --- | --- |
| `/opt/trackflow` | `2750` | `trackflow:trackflow-app` | code (`app/`, its `.venv`) | operators deploy; the service reads; nobody else |
| `/etc/trackflow` | `750` | `root:trackflow-app` | configuration | root writes; the service reads |
| `/etc/trackflow/trackflow.env` | `640` | `root:trackflow-app` | secrets (JWT, database, Supabase, LLM keys) | root writes; only the service reads |
| `/var/lib/trackflow` | `700` | `trackflow-app` | data: TinyDB, the SQLite stores, RFP uploads | the service only |
| `/var/log/trackflow` | `2750` | `trackflow-app:trackflow-logs` | logs (MCP audit log, cron log) | the service writes; operators read (group `trackflow-logs`) |

Operators are not in the `trackflow-app` group, so they can read logs without being able to read the secrets or the data. `/etc/login.defs` sets `UMASK 027`, so new files are not world-readable.

### 1.4 Firewall

| Port | Rule | For |
| --- | --- | --- |
| 22/tcp | `limit` (an address opening 6 or more connections in 30 s is refused) | operators' SSH |
| 80/tcp | allow | the reverse proxy: HTTP→HTTPS redirect and certificate challenges |
| 443/tcp | allow | the reverse proxy: HTTPS API, both frontends, the chat WebSocket, the SSE stream |
| everything else | deny (default policy) | 3000, 3001, 8000, 8100, 5432, 6379, 6333, 5555 stay on loopback |

Other `ALLOW` rules found on the server are removed. **Docker publishes ports outside ufw**, so a container published on `0.0.0.0` would bypass the firewall. Every port in `docker-compose.yml` is therefore published on `127.0.0.1` only.

## 2. The proof (`deploy/hardening/test/prove.sh`)

```sh
deploy/hardening/test/prove.sh      # needs Docker; DOCKER=/path/to/docker if not on PATH
```

1. It builds a "fresh server" (`deploy/hardening/test/Dockerfile`): Ubuntu 24.04 as providers hand it over, with root on a random password, SSH accepting it, the operator's key also on root, and ten TrackFlow ports listening on every interface.
2. A second container on the same network attacks it: the authentication methods offered, root with the password, root with the key, and every port.
3. `harden.sh` runs, then runs a second time.
4. The same attacks run again, plus the operator's login, `sudo` without a password, and a burst of 10 SSH connections against the rate limit. `check.sh` runs on the server.
5. It exits 0 only if every expectation held. The random password and the private key never reach the evidence files.

| | Before | After |
| --- | --- | --- |
| Methods sshd offers root | `publickey,password` | `publickey` |
| root + password | `uid=0` | denied |
| root + valid key | `uid=0` | denied |
| trackflow + key | (no account) | `uid=1001 user=trackflow`; `sudo` needs a password |
| Reachable ports | 22, 80, 443, 3000, 3001, 5432, 5555, 6333, 6379, 8000, 8100 | 22, 80, 443 |
| SSH burst of 10 | | `o o o o o r r r r r`: refused from the 6th connection |
| `check.sh` | 16 failed | all passed |

## 3. Applying it to a real server

On a fresh droplet, with the provider's console open as a fallback:

```sh
# On your Mac: a key for the operations account (once).
ssh-keygen -t ed25519 -C "trackflow-ops" -f ~/.ssh/trackflow_ops

# Copy the hardening files and your public key (the last time you log in as root).
scp -r deploy/hardening ~/.ssh/trackflow_ops.pub root@<server>:/root/

# On the server, as root:
OPS_PUBKEY_FILE=/root/trackflow_ops.pub /root/hardening/harden.sh
passwd trackflow                 # the password sudo will ask for; SSH itself stays key-only

# From a SECOND terminal on your Mac, before closing the root session:
ssh -i ~/.ssh/trackflow_ops trackflow@<server>
sudo /root/hardening/check.sh    # keep this output as evidence
```

If the second login fails, the root session is still open: fix the key and run `harden.sh` again. Then install the application under `/opt/trackflow/app`, the secrets in `/etc/trackflow/trackflow.env`, and run it as follows.

## 4. The application on the server

- **API process:** `deploy/systemd/trackflow-api.service` runs uvicorn as `trackflow-app` on `127.0.0.1:8000`.
  - It reads the secrets file and writes only `/var/lib/trackflow` and `/var/log/trackflow`.
  - Sandboxing: `NoNewPrivileges`, `ProtectSystem=strict`, `ProtectHome`, `PrivateTmp`, no capabilities, `UMask=0027`.
  - It trusts `X-Forwarded-For` from 127.0.0.1 only, so the rate limits and the security log see the real client address.
  - Checked with `systemd-analyze verify`.
- **Reverse proxy:** `deploy/caddy/Caddyfile`, the only public entry point.
  - TLS: automatic certificates and the HTTP→HTTPS redirect.
  - Headers: HSTS for a year, `nosniff`, `DENY` framing, Referrer-Policy and Permissions-Policy; the server banner is removed.
  - Answers 404 for `/docs`, `/redoc` and `/openapi.json`.
  - Flushes SSE at once; WebSockets pass through.
  - Checked with `caddy validate` (Caddy 2.11).
- **Docker Compose** (development; the same rules):
  - `services/Dockerfile` runs as `app` (uid 10001), which can write only `/app/var`;
  - `uis/Dockerfile` runs as `node`;
  - every port is published on `127.0.0.1`.
  - Evidence: `audit/security/after/containers.txt`.
  - A volume created by the older root images keeps root as owner. Fix it once:

    ```sh
    docker compose run --rm --user root api chown -R app:app /app/var
    docker compose run --rm --user root ui chown -R node:node /workspace
    ```

- **Local development without Docker:**
  - `npm run api` and the MCP server already listened on 127.0.0.1;
  - both Next.js apps (`next dev`/`next start -H 127.0.0.1`) and the Flask site (`SITE_HOST`, default `127.0.0.1`) now do too.
  - To test from a phone on the LAN, start one on purpose with `-H 0.0.0.0` or `SITE_HOST=0.0.0.0`.

## 5. The development Mac

The stack runs on the developer's Mac today. The audit found its firewall off, and File Sharing, Screen Sharing and AirPlay Receiver listening on every interface (`audit/security/before/macos-workstation.txt`). The fix needs the owner's password, so it is a script the developer runs:

```sh
deploy/hardening/macos-workstation.sh --check   # read-only report
deploy/hardening/macos-workstation.sh --apply   # firewall + stealth mode (sudo); .env, data/ and logs/ to owner-only
```

Then, by hand, in System Settings:
- **General > Sharing:** turn off File Sharing, Screen Sharing and Remote Management (and Remote Login unless needed);
- **General > AirDrop & Handoff:** turn off AirPlay Receiver.

Run `--check` again and save its output as `audit/security/after/macos-workstation.txt`. The daily account is an administrator; a separate admin account for system changes is safer.
