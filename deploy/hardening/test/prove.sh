#!/usr/bin/env bash
# Proves the hardening on a throwaway Ubuntu 24.04 server, from outside.
#
# 1. Starts a "fresh server" container (root with a password, every TrackFlow
#    port listening) and a client container on the same Docker network.
# 2. BEFORE: the client tries root/password SSH, root/key SSH and every port;
#    the server runs check.sh.
# 3. Runs harden.sh on the server, then runs it a second time (idempotence).
# 4. AFTER: the same attacks, the operator's key login, sudo without a
#    password, an SSH burst against the rate limit, and check.sh again.
#
# Evidence: audit/security/before/server-hardening.txt and
#           audit/security/after/server-hardening.txt (no password, no private key).
# Exit status 0 only if every expectation held. Needs Docker; removes what it creates.
#
#   deploy/hardening/test/prove.sh            (DOCKER=/path/to/docker if not on PATH)
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HARDENING="$(dirname "$HERE")"
REPO="$(cd "$HARDENING/../.." && pwd)"
DOCKER="${DOCKER:-docker}"
IMAGE=trackflow-hardening-proof:local
NET=trackflow-hardening-proof
SERVER=tf-proof-server
CLIENT=tf-proof-client
PORTS="22 80 443 3000 3001 5432 5555 6333 6379 8000 8100"
BEFORE="$REPO/audit/security/before/server-hardening.txt"
AFTER="$REPO/audit/security/after/server-hardening.txt"

TMP="$(mktemp -d)"
cleanup() {
  "$DOCKER" rm -f "$SERVER" "$CLIENT" >/dev/null 2>&1 || true
  "$DOCKER" network rm "$NET" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT
cleanup_quiet() { "$DOCKER" rm -f "$SERVER" "$CLIENT" >/dev/null 2>&1 || true; "$DOCKER" network rm "$NET" >/dev/null 2>&1 || true; }
cleanup_quiet

unexpected=0
expect() { # expect <label> <expected> <actual>
  if [[ "$3" == "$2" ]]; then
    printf '  OK          %-46s %s\n' "$1" "$3"
  else
    printf '  UNEXPECTED  %-46s got %s, expected %s\n' "$1" "$3" "$2"
    unexpected=$((unexpected + 1))
  fi
}

ROOT_PASSWORD="$(openssl rand -hex 16)"
export ROOT_PASSWORD
ssh-keygen -q -t ed25519 -N '' -C trackflow-ops-proof -f "$TMP/ops_key"

echo "[prove] building the throwaway server image"
"$DOCKER" build -q -t "$IMAGE" "$HERE" >/dev/null
"$DOCKER" network create "$NET" >/dev/null
"$DOCKER" run -d --name "$SERVER" --hostname tf-server --network "$NET" \
  --cap-add NET_ADMIN -e ROOT_PASSWORD "$IMAGE" >/dev/null
"$DOCKER" run -d --name "$CLIENT" --network "$NET" --entrypoint sleep "$IMAGE" infinity >/dev/null
"$DOCKER" cp "$TMP/ops_key" "$CLIENT:/root/ops_key"
"$DOCKER" exec "$CLIENT" chmod 600 /root/ops_key
"$DOCKER" cp "$HARDENING" "$SERVER:/root/hardening"
# The provider also put the operator's key on root (common for cloud images):
# after hardening, even a valid root key must be refused.
"$DOCKER" exec "$SERVER" sh -c 'install -d -m 700 /root/.ssh'
"$DOCKER" cp "$TMP/ops_key.pub" "$SERVER:/root/.ssh/authorized_keys"
"$DOCKER" exec "$SERVER" sh -c 'chown root:root /root/.ssh/authorized_keys && chmod 600 /root/.ssh/authorized_keys'
for _ in $(seq 1 30); do
  "$DOCKER" exec "$CLIENT" nc -z -w 1 tf-server 22 2>/dev/null && break
  sleep 1
done

# --- probes, run from the client -------------------------------------------
SSH_OPTS=(-o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR -o ConnectTimeout=5)
on_client() { "$DOCKER" exec -e ROOT_PASSWORD "$CLIENT" "$@"; }

port_state() { # open | refused | filtered
  local out
  out="$(on_client nc -zv -w 3 tf-server "$1" 2>&1 || true)"
  case "$out" in
    *succeeded* | *open*) echo open ;;
    *refused*) echo refused ;;
    *) echo filtered ;;
  esac
}
methods_offered() { # the authentication methods sshd offers to a user
  on_client ssh "${SSH_OPTS[@]}" -o PreferredAuthentications=none -o PubkeyAuthentication=no \
    "$1@tf-server" true 2>&1 | grep -o '([a-z,-]*)' | tr -d '()' || true
}
login_result() { # login_result <user> password|key -> uid=... | denied
  local out
  if [[ "$2" == password ]]; then
    out="$(on_client sh -c "sshpass -p \"\$ROOT_PASSWORD\" ssh ${SSH_OPTS[*]} -o PubkeyAuthentication=no \
      -o PreferredAuthentications=password,keyboard-interactive $1@tf-server id -u" 2>&1 || true)"
  else
    out="$(on_client ssh "${SSH_OPTS[@]}" -o BatchMode=yes -o PasswordAuthentication=no -i /root/ops_key \
      "$1@tf-server" id -u 2>&1 || true)"
  fi
  if [[ "$out" =~ ^[0-9]+$ ]]; then echo "uid=$out"; else echo denied; fi
}

run_check() {
  echo "--- check.sh on the server (sudo ./check.sh)"
  "$DOCKER" exec "$SERVER" /root/hardening/check.sh || true
}

header() {
  cat <<EOF
TrackFlow server hardening proof — $1
Date (UTC): $(date -u +%Y-%m-%dT%H:%M:%SZ)
Commit: $(git -C "$REPO" rev-parse --short HEAD) on $(git -C "$REPO" rev-parse --abbrev-ref HEAD)
Server: throwaway Ubuntu 24.04 container (deploy/hardening/test/Dockerfile), probed from a
second container on the same network. Produced by deploy/hardening/test/prove.sh.

EOF
}

# --- BEFORE ------------------------------------------------------------------
{
  header "BEFORE hardening (provider defaults)"
  echo "--- SSH, from the client"
  expect "methods sshd offers root" "publickey,password" "$(methods_offered root)"
  expect "root + password" "uid=0" "$(login_result root password)"
  expect "root + key" "uid=0" "$(login_result root key)"
  echo "--- TCP ports reachable from the network"
  for p in $PORTS; do expect "port $p" "open" "$(port_state "$p")"; done
  run_check
} | tee "$BEFORE.tmp"
before_unexpected="$(grep -c '  UNEXPECTED' "$BEFORE.tmp" || true)"
mv "$BEFORE.tmp" "$BEFORE"

# --- HARDEN ------------------------------------------------------------------
"$DOCKER" cp "$TMP/ops_key.pub" "$SERVER:/root/trackflow_ops.pub"
echo "[prove] running harden.sh"
"$DOCKER" exec -e OPS_PUBKEY_FILE=/root/trackflow_ops.pub -e SKIP_APT=1 "$SERVER" /root/hardening/harden.sh >"$TMP/harden1.log" 2>&1 ||
  { cat "$TMP/harden1.log"; echo "[prove] harden.sh failed"; exit 1; }
echo "[prove] running harden.sh a second time (must be a no-op that still succeeds)"
"$DOCKER" exec -e OPS_PUBKEY_FILE=/root/trackflow_ops.pub -e SKIP_APT=1 "$SERVER" /root/hardening/harden.sh >"$TMP/harden2.log" 2>&1 ||
  { cat "$TMP/harden2.log"; echo "[prove] second harden.sh run failed"; exit 1; }
sleep 2

# --- AFTER -------------------------------------------------------------------
{
  header "AFTER hardening (deploy/hardening/harden.sh)"
  echo "--- harden.sh output (first run)"
  sed 's/^/  /' "$TMP/harden1.log"
  echo "--- second run: exit 0, operator key not duplicated"
  expect "operator keys in authorized_keys" "1" \
    "$("$DOCKER" exec "$SERVER" grep -c ssh-ed25519 /home/trackflow/.ssh/authorized_keys)"
  echo "--- SSH, from the client (5 connections, under the 6-per-30-s limit)"
  expect "methods sshd offers root" "publickey" "$(methods_offered root)"
  expect "root + password" "denied" "$(login_result root password)"
  expect "root + key (key still in /root/.ssh)" "denied" "$(login_result root key)"
  ops="$(on_client ssh "${SSH_OPTS[@]}" -o BatchMode=yes -i /root/ops_key trackflow@tf-server \
    'echo "uid=$(id -u) user=$(id -un)"; sudo -n true 2>&1 | head -1' 2>&1 || true)"
  expect "trackflow + key" "uid=1001 user=trackflow" "$(head -1 <<<"$ops")"
  expect "sudo without a password" "sudo: a password is required" "$(sed -n 2p <<<"$ops")"
  echo "--- TCP ports reachable from the network"
  for p in $PORTS; do
    case " 22 80 443 " in *" $p "*) want=open ;; *) want=filtered ;; esac
    expect "port $p" "$want" "$(port_state "$p")"
  done
  echo "--- SSH rate limit: 10 new connections in a burst, after a 31 s pause"
  sleep 31
  burst=""
  for i in $(seq 1 10); do burst+="$(port_state 22 | cut -c1) "; done
  echo "  attempts 1-10 (o=open, f=filtered, r=refused): $burst"
  expect "burst blocked after the 5th connection" "o o o o o" "$(cut -d' ' -f1-5 <<<"$burst")"
  expect "later attempts in the burst" "blocked" \
    "$(cut -d' ' -f7-10 <<<"$burst" | grep -q o && echo "not blocked" || echo blocked)"
  run_check
} | tee "$AFTER.tmp"
after_unexpected="$(grep -c '  UNEXPECTED' "$AFTER.tmp" || true)"
after_failed="$(grep -c '^FAIL ' "$AFTER.tmp" || true)"
mv "$AFTER.tmp" "$AFTER"

echo
echo "[prove] before: $before_unexpected unexpected; after: $after_unexpected unexpected, $after_failed failed checks"
echo "[prove] evidence: ${BEFORE#"$REPO"/} and ${AFTER#"$REPO"/}"
[[ "$before_unexpected" -eq 0 && "$after_unexpected" -eq 0 && "$after_failed" -eq 0 ]]
