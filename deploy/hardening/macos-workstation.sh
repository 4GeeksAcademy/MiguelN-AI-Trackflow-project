#!/usr/bin/env bash
# Developer workstation (macOS) hardening for working on TrackFlow.
#
#   deploy/hardening/macos-workstation.sh --check   read-only report, no password needed
#   deploy/hardening/macos-workstation.sh --apply   changes below; asks for your password (sudo)
#
# --apply does, in order:
#   1. turns the application firewall on, with stealth mode (no reply to probes);
#   2. tightens the project's secrets and data files to owner-only (no sudo);
#   3. prints the Sharing switches to turn off by hand (File Sharing, Screen
#      Sharing, Remote Management, AirPlay Receiver): macOS keeps those in System
#      Settings, and toggling them there is the supported way.
# Remote Login (SSH) is left as it is; --check reports it.
set -uo pipefail

FW=/usr/libexec/ApplicationFirewall/socketfilterfw
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
MODE="${1:---check}"

# Files that hold secrets or personal data: owner read/write only.
SECRET_FILES=(.env uis/website/.env.local uis/backoffice/.env.local data/suppliers.json)
SECRET_DIRS=(data/agent data/raw logs)

issues=0
ok() { printf 'OK    %-52s %s\n' "$1" "${2:-}"; }
bad() {
  printf 'FIX   %-52s %s\n' "$1" "${2:-}"
  issues=$((issues + 1))
}

port_label() {
  case "$1" in
    22) echo "SSH (Remote Login)" ;;
    88) echo "Kerberos (Screen Sharing / File Sharing)" ;;
    445) echo "File Sharing (SMB)" ;;
    548) echo "File Sharing (AFP)" ;;
    5000 | 7000) echo "AirPlay Receiver" ;;
    5900) echo "Screen Sharing / Remote Management" ;;
    3000 | 3001 | 5500 | 8000 | 8100) echo "TrackFlow dev server" ;;
    *) echo "other app" ;;
  esac
}

report() {
  echo "== Firewall"
  if "$FW" --getglobalstate | grep -q 'enabled'; then ok "application firewall" "enabled"; else bad "application firewall" "disabled"; fi
  if "$FW" --getstealthmode | grep -q ' on'; then ok "stealth mode" "on"; else bad "stealth mode" "off"; fi

  echo "== Services reachable from the network (TCP, all interfaces)"
  local ports p
  ports="$(netstat -anv -p tcp 2>/dev/null | awk '/LISTEN/ {print $4}' | grep -E '^\*\.' | sed 's/^\*\.//' | sort -un)"
  for p in $ports; do
    case "$(port_label "$p")" in
      "other app") printf 'INFO  %-52s %s\n' "port $p" "a third-party app; the firewall decides" ;;
      *) bad "port $p" "$(port_label "$p")" ;;
    esac
  done
  [[ -n "$ports" ]] || ok "no TCP listener on all interfaces"

  echo "== Project secrets and data (owner-only)"
  local f mode
  for f in "${SECRET_FILES[@]}"; do
    [[ -e "$REPO/$f" ]] || continue
    mode="$(stat -f '%Lp' "$REPO/$f")"
    if [[ "$mode" == "600" ]]; then ok "$f" "$mode"; else bad "$f" "mode $mode, want 600"; fi
  done
  for f in "${SECRET_DIRS[@]}"; do
    [[ -d "$REPO/$f" ]] || continue
    mode="$(stat -f '%Lp' "$REPO/$f")"
    if [[ "$mode" == "700" ]]; then ok "$f/" "$mode"; else bad "$f/" "mode $mode, want 700"; fi
  done

  echo "== Accounts"
  # An enabled root has a password hash (ShadowHash). `dscl` exits 0 even when it
  # answers "No such key", so look at what it prints.
  if dscl . -read /Users/root AuthenticationAuthority 2>&1 | grep -q 'ShadowHash'; then
    bad "root account" "enabled (Directory Utility > Disable Root User)"
  else
    ok "root account" "disabled"
  fi
  if dscl . -read /Groups/admin GroupMembership 2>/dev/null | grep -qw "$(id -un)"; then
    printf 'INFO  %-52s %s\n' "your account is an administrator" "a separate admin account is safer for daily work"
  fi
  echo
  echo "RESULT: $issues item(s) to fix"
}

case "$MODE" in
  --check)
    report
    ;;
  --apply)
    echo "Turning the firewall and stealth mode on (sudo asks for your password)"
    sudo "$FW" --setglobalstate on && sudo "$FW" --setstealthmode on
    echo "Tightening the project's secrets and data files"
    for f in "${SECRET_FILES[@]}"; do [[ -e "$REPO/$f" ]] && chmod 600 "$REPO/$f"; done
    for d in "${SECRET_DIRS[@]}"; do
      [[ -d "$REPO/$d" ]] || continue
      chmod 700 "$REPO/$d"
      find "$REPO/$d" -type f -exec chmod go-rwx {} +
    done
    cat <<'EOF'

Now, by hand, in System Settings:
  General > Sharing: turn off File Sharing, Screen Sharing, Remote Management
                     (and Remote Login, unless you need SSH into this Mac).
  General > AirDrop & Handoff: turn off AirPlay Receiver.
Then run this script with --check again.
EOF
    ;;
  *)
    echo "usage: $0 --check | --apply" >&2
    exit 2
    ;;
esac
