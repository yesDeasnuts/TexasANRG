#!/usr/bin/env bash
# Verifies the server exits cleanly on SIGTERM even while a client is holding an
# idle keep-alive connection — the case that makes platforms SIGKILL a container
# mid-write and leave SQLite recovering from a WAL on next boot.
set -uo pipefail

cd "$(dirname "$0")/.."

DIR=$(mktemp -d)
SECRET=$(node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))")
LOG="$DIR/server.log"

env DATA_DIR="$DIR" DB_FILE="$DIR/t.db" UPLOAD_DIR="$DIR/uploads" node src/seed.js >/dev/null 2>&1

env NODE_ENV=production PORT=4123 JWT_SECRET="$SECRET" \
    DATA_DIR="$DIR" DB_FILE="$DIR/t.db" UPLOAD_DIR="$DIR/uploads" \
    node src/index.js > "$LOG" 2>&1 &
PID=$!

for _ in $(seq 1 30); do
  curl -fsS http://127.0.0.1:4123/api/health >/dev/null 2>&1 && break
  sleep 0.5
done

# Open a keep-alive connection and leave it idle.
exec 3<>/dev/tcp/127.0.0.1/4123
printf 'GET /api/health HTTP/1.1\r\nHost: localhost\r\nConnection: keep-alive\r\n\r\n' >&3
head -c 120 <&3 >/dev/null

START=$(date +%s)
kill -TERM "$PID"

for _ in $(seq 1 30); do
  kill -0 "$PID" 2>/dev/null || break
  sleep 0.5
done

if kill -0 "$PID" 2>/dev/null; then
  echo "FAIL: still running 15s after SIGTERM"
  kill -9 "$PID"; exec 3<&-; rm -rf "$DIR"; exit 1
fi

ELAPSED=$(( $(date +%s) - START ))
exec 3<&- 2>/dev/null

grep -q "Database checkpointed and closed" "$LOG" \
  && echo "PASS: exited in ${ELAPSED}s, database checkpointed and closed" \
  || { echo "FAIL: exited without checkpointing"; cat "$LOG"; rm -rf "$DIR"; exit 1; }

[ -f "$DIR/t.db-wal" ] && echo "WARN: WAL file remains" || echo "PASS: no stale WAL left behind"

rm -rf "$DIR"
