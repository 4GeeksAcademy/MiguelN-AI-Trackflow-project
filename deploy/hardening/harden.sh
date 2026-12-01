#!/usr/bin/env bash
# TrackFlow server hardening for Ubuntu 22.04 / 24.04 (and Debian 12).
#
# What it does (the four items of the hardening checklist):
#   1. a dedicated, non-root operations account (OPS_USER, SSH key only, sudo with
#      a password) and a separate service account (APP_USER) that cannot log in;
#   2. no direct root login: root's password is locked and sshd refuses root and
#      passwords altogether (sshd/10-trackflow-hardening.conf);
#   3. explicit folder permissions that separate code, configuration and secrets,
#      data, and logs;
#   4. a firewall (ufw) that denies every inbound port except SSH (rate-limited)
#      and the public HTTP/HTTPS ports of the reverse proxy.
#
# Run it as root, once per server; running it again changes nothing.
#
#   OPS_PUBKEY_FILE=/root/trackflow_ops.pub ./harden.sh
#
# Settings (environment variables):
#   OPS_PUBKEY_FILE  required: the operator's SSH public key, installed for OPS_USER
#   OPS_USER         default trackflow       operations account (humans)
#   APP_USER         default trackflow-app   service account (the API, the worker)
#   SSH_PORT         default 22
#   PUBLIC_PORTS     default "80 443"        the reverse proxy (deploy/caddy/Caddyfile)
#   SKIP_APT=1       do not install packages (they must already be there)
#
# Check the result at any time with ./check.sh.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OPS_USER="${OPS_USER:-trackflow}"
APP_USER="${APP_USER:-trackflow-app}"
SSH_PORT="${SSH_PORT:-22}"
PUBLIC_PORTS="${PUBLIC_PORTS:-80 443}"
OPS_PUBKEY_FILE="${OPS_PUBKEY_FILE:-}"

CODE_DIR=/opt/trackflow
CONFIG_DIR=/etc/trackflow
DATA_DIR=/var/lib/trackflow
LOG_DIR=/var/log/trackflow
SSHD_DROPIN=/etc/ssh/sshd_config.d/10-trackflow-hardening.conf

log() { printf '[harden] %s\n' "$*"; }
die() { printf '[harden] ERROR: %s\n' "$*" >&2; exit 1; }

[[ "$(id -u)" -eq 0 ]] || die "run as root (sudo ./harden.sh)"
[[ -r /etc/os-release ]] && . /etc/os-release
case "${ID:-}" in ubuntu | debian) ;; *) die "Ubuntu or Debian expected, found '${ID:-unknown}'" ;; esac
[[ "$OPS_USER" =~ ^[a-z_][a-z0-9_-]{0,31}$ ]] || die "OPS_USER '$OPS_USER' is not a valid user name"
[[ "$APP_USER" =~ ^[a-z_][a-z0-9_-]{0,31}$ ]] || die "APP_USER '$APP_USER' is not a valid user name"
[[ "$SSH_PORT" =~ ^[0-9]+$ ]] || die "SSH_PORT must be a number"
[[ -n "$OPS_PUBKEY_FILE" && -s "$OPS_PUBKEY_FILE" ]] ||
  die "OPS_PUBKEY_FILE must name the operator's SSH public key; without it this would lock everyone out"
grep -Eq '^(ssh-ed25519|ssh-rsa|ecdsa-sha2-[a-z0-9]+|sk-[a-z0-9@.-]+) [A-Za-z0-9+/=]+' "$OPS_PUBKEY_FILE" ||
  die "$OPS_PUBKEY_FILE does not look like an SSH public key"

# ---------------------------------------------------------------------------
# Packages
# ---------------------------------------------------------------------------
if [[ "${SKIP_APT:-0}" != "1" ]]; then
  log "installing openssh-server, ufw, sudo"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq --no-install-recommends openssh-server ufw sudo >/dev/null
fi
command -v sshd >/dev/null || [[ -x /usr/sbin/sshd ]] || die "openssh-server is not installed"
command -v ufw >/dev/null || die "ufw is not installed"

# ---------------------------------------------------------------------------
# 1. Accounts
# ---------------------------------------------------------------------------
if ! id "$APP_USER" >/dev/null 2>&1; then
  log "creating service account $APP_USER (no login shell, no home, no sudo)"
  useradd --system --user-group --no-create-home --home-dir "$DATA_DIR" \
    --shell /usr/sbin/nologin "$APP_USER"
fi

if ! id "$OPS_USER" >/dev/null 2>&1; then
  log "creating operations account $OPS_USER"
  useradd --create-home --shell /bin/bash --user-group "$OPS_USER"
fi
[[ "$(id -u "$OPS_USER")" -ne 0 ]] || die "$OPS_USER has uid 0"
usermod -aG sudo "$OPS_USER"
# Operators read the logs without sudo; they do not get the service account's
# group, so they cannot read its secrets or data either.
getent group trackflow-logs >/dev/null || groupadd --system trackflow-logs
usermod -aG trackflow-logs "$OPS_USER"

OPS_HOME="$(getent passwd "$OPS_USER" | cut -d: -f6)"
install -d -m 700 -o "$OPS_USER" -g "$OPS_USER" "$OPS_HOME/.ssh"
AUTH_KEYS="$OPS_HOME/.ssh/authorized_keys"
touch "$AUTH_KEYS"
KEY_LINE="$(grep -Em1 '^(ssh-|ecdsa-|sk-)' "$OPS_PUBKEY_FILE")"
grep -qxF "$KEY_LINE" "$AUTH_KEYS" || printf '%s\n' "$KEY_LINE" >>"$AUTH_KEYS"
chown "$OPS_USER:$OPS_USER" "$AUTH_KEYS"
chmod 600 "$AUTH_KEYS"
log "installed the operator key for $OPS_USER"

# New files are not world-readable for interactive users (Ubuntu ships 022).
sed -ri 's/^UMASK[[:space:]]+[0-9]+/UMASK\t\t027/' /etc/login.defs

# ---------------------------------------------------------------------------
# 2. No direct root login
# ---------------------------------------------------------------------------
passwd -l root >/dev/null
log "root password locked"

install -d -m 755 /etc/ssh/sshd_config.d
grep -Eq '^[[:space:]]*Include[[:space:]]+/etc/ssh/sshd_config\.d/\*\.conf' /etc/ssh/sshd_config ||
  sed -i '1i Include /etc/ssh/sshd_config.d/*.conf' /etc/ssh/sshd_config
sed "s/@OPS_USER@/$OPS_USER/g" "$HERE/sshd/10-trackflow-hardening.conf" >"$SSHD_DROPIN.new"
if [[ "$SSH_PORT" != "22" ]]; then printf 'Port %s\n' "$SSH_PORT" >>"$SSHD_DROPIN.new"; fi
chmod 644 "$SSHD_DROPIN.new"
mv "$SSHD_DROPIN.new" "$SSHD_DROPIN"
install -d -m 755 /run/sshd
/usr/sbin/sshd -t || die "sshd rejected the new configuration; nothing was reloaded"

reload_sshd() {
  if [[ -d /run/systemd/system ]]; then # systemd is PID 1 (a real server)
    systemctl reload ssh 2>/dev/null || systemctl restart ssh
  elif [[ -s /run/sshd.pid ]]; then
    kill -HUP "$(cat /run/sshd.pid)"
  elif pgrep -o -x sshd >/dev/null; then
    kill -HUP "$(pgrep -o -x sshd)"
  else
    log "sshd is not running; it will start with the new policy"
    return 0
  fi
}
reload_sshd
log "sshd: root login off, passwords off, only $OPS_USER allowed"

# ---------------------------------------------------------------------------
# 3. Folder permissions
#    code    $CODE_DIR    ops writes (deploys), service reads, others nothing
#    config  $CONFIG_DIR  root writes, service reads the env file, others nothing
#    data    $DATA_DIR    service only (TinyDB, SQLite stores, RFP uploads)
#    logs    $LOG_DIR     service writes, operators read, others nothing
# ---------------------------------------------------------------------------
install -d -m 2750 -o "$OPS_USER" -g "$APP_USER" "$CODE_DIR"
install -d -m 0750 -o root -g "$APP_USER" "$CONFIG_DIR"
install -d -m 0700 -o "$APP_USER" -g "$APP_USER" "$DATA_DIR"
install -d -m 2750 -o "$APP_USER" -g trackflow-logs "$LOG_DIR"
if [[ ! -e "$CONFIG_DIR/trackflow.env" ]]; then
  install -m 0640 -o root -g "$APP_USER" /dev/null "$CONFIG_DIR/trackflow.env"
  log "created an empty $CONFIG_DIR/trackflow.env (fill it from .env.example)"
fi
chown root:"$APP_USER" "$CONFIG_DIR/trackflow.env"
chmod 0640 "$CONFIG_DIR/trackflow.env"
# Whatever was deployed before: no write for the service, nothing for others.
chown -R "$OPS_USER:$APP_USER" "$CODE_DIR"
chmod -R u+rwX,g+rX,g-w,o-rwx "$CODE_DIR"
find "$CODE_DIR" -type d -exec chmod g+s {} +
chown -R "$APP_USER:$APP_USER" "$DATA_DIR"
chmod -R u+rwX,go-rwx "$DATA_DIR"
chown -R "$APP_USER:trackflow-logs" "$LOG_DIR"
chmod -R u+rwX,g+rX,g-w,o-rwx "$LOG_DIR"
log "folders: code $CODE_DIR, config $CONFIG_DIR, data $DATA_DIR, logs $LOG_DIR"

# ---------------------------------------------------------------------------
# 4. Firewall
# ---------------------------------------------------------------------------
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw default deny routed >/dev/null
# `limit` drops an address that opens 6+ connections in 30 s (SSH guessing).
ufw limit "$SSH_PORT/tcp" comment 'ops SSH' >/dev/null
for port in $PUBLIC_PORTS; do
  [[ "$port" =~ ^[0-9]+$ ]] || die "PUBLIC_PORTS entry '$port' is not a port"
  ufw allow "$port/tcp" comment 'reverse proxy' >/dev/null
done
# Remove any other ALLOW rule (an earlier "allow 8000", for example).
expected=" $SSH_PORT/tcp $(for p in $PUBLIC_PORTS; do printf '%s/tcp ' "$p"; done)"
while read -r num rule; do
  port="${rule%% *}"
  if [[ "$expected" != *" $port "* ]]; then
    log "removing firewall rule [$num] $rule"
    ufw --force delete "$num" >/dev/null
  fi
done < <(ufw status numbered | sed -nE 's/^\[ *([0-9]+)\] (.*)$/\1 \2/p' | sort -rn)
ufw --force enable >/dev/null
log "firewall: inbound denied except $SSH_PORT/tcp (limited) and ${PUBLIC_PORTS// /\/tcp, }/tcp"

cat <<EOF

[harden] Done. Before you close this root session:
  1. From another terminal, check that this works:  ssh -p $SSH_PORT $OPS_USER@<server>
  2. Give $OPS_USER a password for sudo (SSH itself stays key-only):  passwd $OPS_USER
  3. Run ./check.sh and keep its output as evidence.
  Docker publishes ports outside ufw: publish containers on 127.0.0.1 only
  (see docker-compose.yml) and expose them through the reverse proxy.
EOF
