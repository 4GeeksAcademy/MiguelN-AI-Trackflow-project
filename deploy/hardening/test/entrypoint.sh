#!/bin/sh
# Test-only entrypoint for the throwaway server of prove.sh.
set -eu

# Root's password comes from the proof run (random per run), as a provider sets it.
if [ -n "${ROOT_PASSWORD:-}" ]; then
  echo "root:${ROOT_PASSWORD}" | chpasswd
fi

# Stand-ins for a naive deployment: the reverse proxy (80, 443) and the stack's
# own ports (Next.js 3000/3001, Postgres 5432, Flower 5555, Qdrant 6333,
# Redis 6379, API 8000, MCP 8100), all listening on every interface.
for port in 80 443 3000 3001 5432 5555 6333 6379 8000 8100; do
  nc -lk "$port" >/dev/null 2>&1 &
done

exec /usr/sbin/sshd -D -e
