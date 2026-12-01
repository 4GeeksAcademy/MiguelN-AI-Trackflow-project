#!/usr/bin/env bash
# Checks a server against the TrackFlow hardening criteria and prints one
# PASS/FAIL line per criterion, with the evidence it read. Exit status: the
# number of failed checks (0 = all pass). Run as root; it changes nothing.
#
#   sudo ./check.sh
#
# Same settings as harden.sh: OPS_USER, APP_USER, SSH_PORT, PUBLIC_PORTS.
set -uo pipefail

OPS_USER="${OPS_USER:-trackflow}"
APP_USER="${APP_USER:-trackflow-app}"
SSH_PORT="${SSH_PORT:-22}"
PUBLIC_PORTS="${PUBLIC_PORTS:-80 443}"
ALLOWED_PORTS=" $SSH_PORT $PUBLIC_PORTS "

failures=0
pass() { printf 'PASS  %-58s %s\n' "$1" "${2:-}"; }
fail() {
  printf 'FAIL  %-58s %s\n' "$1" "${2:-}"
  failures=$((failures + 1))
}
check() { # check "<criterion>" "<evidence>" <test command...>
  local name="$1" evidence="$2"
  shift 2
  if "$@"; then pass "$name" "$evidence"; else fail "$name" "$evidence"; fi
}

[[ "$(id -u)" -eq 0 ]] || {
  echo "run as root (sudo ./check.sh)" >&2
  exit 99
}

echo "== 1. Dedicated non-root operations account"
uid0="$(awk -F: '$3 == 0 {print $1}' /etc/passwd | paste -sd, -)"
check "only root has uid 0" "uid0=[$uid0]" test "$uid0" = "root"
if id "$OPS_USER" >/dev/null 2>&1; then
  ops_home="$(getent passwd "$OPS_USER" | cut -d: -f6)"
  check "$OPS_USER exists and is not uid 0" "uid=$(id -u "$OPS_USER")" test "$(id -u "$OPS_USER")" -ne 0
  keys="$(grep -cE '^(ssh-|ecdsa-|sk-)' "$ops_home/.ssh/authorized_keys" 2>/dev/null || echo 0)"
  check "$OPS_USER has an SSH key" "authorized_keys=$keys" test "$keys" -ge 1
  check "$OPS_USER uses sudo (no root shell)" "groups=$(id -nG "$OPS_USER" | tr ' ' ,)" \
    bash -c "id -nG '$OPS_USER' | tr ' ' '\n' | grep -qx sudo"
else
  fail "$OPS_USER exists" "missing"
fi
if id "$APP_USER" >/dev/null 2>&1; then
  app_shell="$(getent passwd "$APP_USER" | cut -d: -f7)"
  check "$APP_USER cannot log in" "shell=$app_shell" bash -c "[[ '$app_shell' == */nologin || '$app_shell' == */false ]]"
  check "$APP_USER has no sudo" "groups=$(id -nG "$APP_USER" | tr ' ' ,)" \
    bash -c "! id -nG '$APP_USER' | tr ' ' '\n' | grep -Eqx 'sudo|admin|wheel'"
else
  fail "$APP_USER exists" "missing"
fi

echo "== 2. No direct root login"
root_pw="$(passwd -S root | awk '{print $2}')"
check "root password is locked" "passwd -S root -> $root_pw" test "$root_pw" = "L"
if sshd_t="$(/usr/sbin/sshd -T 2>/dev/null)"; then
  want() { # want <keyword> <expected value>
    local got
    got="$(awk -v k="$1" '$1 == k {$1=""; sub(/^ /, ""); print; exit}' <<<"$sshd_t")"
    check "sshd $1 = $2" "effective: ${got:-<unset>}" test "$got" = "$2"
  }
  want permitrootlogin no
  want passwordauthentication no
  want kbdinteractiveauthentication no
  want pubkeyauthentication yes
  want permitemptypasswords no
  want allowusers "$OPS_USER"
  want maxauthtries 3
  want x11forwarding no
else
  fail "sshd -T readable" "sshd -T failed"
fi

echo "== 3. Folder permissions (mode owner group)"
want_stat() { # want_stat <path> <mode> <owner> <group>
  local got
  got="$(stat -c '%a %U %G' "$1" 2>/dev/null || echo missing)"
  check "$1 is $2 $3:$4" "got: $got" test "$got" = "$2 $3 $4"
}
want_stat /opt/trackflow 2750 "$OPS_USER" "$APP_USER"
want_stat /etc/trackflow 750 root "$APP_USER"
want_stat /etc/trackflow/trackflow.env 640 root "$APP_USER"
want_stat /var/lib/trackflow 700 "$APP_USER" "$APP_USER"
want_stat /var/log/trackflow 2750 "$APP_USER" trackflow-logs
world="$(find /opt/trackflow /etc/trackflow /var/lib/trackflow /var/log/trackflow -perm -o=r 2>/dev/null | head -5 | paste -sd, -)"
check "nothing under them is world-readable" "found: [${world}]" test -z "$world"

echo "== 4. Firewall allows only the necessary ports"
ufw_out="$(ufw status verbose 2>/dev/null)"
check "ufw is active" "$(grep -m1 '^Status' <<<"$ufw_out")" grep -q '^Status: active' <<<"$ufw_out"
check "default policy denies incoming" "$(grep -m1 '^Default' <<<"$ufw_out")" grep -q 'deny (incoming)' <<<"$ufw_out"
open_ports="$(awk '/ALLOW IN|LIMIT IN/ {split($1, a, "/"); print a[1]}' <<<"$ufw_out" | sort -un | paste -sd' ' -)"
extra=""
for p in $open_ports; do [[ "$ALLOWED_PORTS" == *" $p "* ]] || extra+="$p "; done
allowed_list="$(echo $ALLOWED_PORTS)" # collapse the padding spaces
check "only $allowed_list are allowed in" "ufw allows: [$open_ports]" test -z "$extra"
check "SSH is rate-limited" "$(grep -m1 " LIMIT IN" <<<"$ufw_out" | awk '{print $1, $2, $3}')" \
  grep -Eq "^$SSH_PORT/tcp +LIMIT IN" <<<"$ufw_out"
listeners="$(ss -Htln 2>/dev/null | awk '{print $4}' | grep -vE '^(127\.|\[::1\]|::1)' | sed -E 's/.*:([0-9]+)$/\1/' | sort -un | paste -sd' ' -)"
exposed=""
for p in $listeners; do [[ "$ALLOWED_PORTS" == *" $p "* ]] || exposed+="$p "; done
if [[ -n "$exposed" ]]; then
  # Not a failure by itself (ufw drops them), but worth seeing: bind to 127.0.0.1.
  printf 'NOTE  %-58s %s\n' "non-loopback listeners outside the allow-list" "ports: ${exposed% } (blocked by ufw)"
else
  pass "no listener outside the allow-list on public addresses" "listening: [$listeners]"
fi

echo
if [[ "$failures" -eq 0 ]]; then echo "RESULT: all checks passed"; else echo "RESULT: $failures check(s) failed"; fi
exit "$failures"
