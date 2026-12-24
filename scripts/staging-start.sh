#!/usr/bin/env bash
# Start SafeHauss ONE for TESTING (GitHub Codespaces or any Linux box). Demo data only — never real guests.
#   bash scripts/staging-start.sh               → runs in this terminal
#   bash scripts/staging-start.sh --background  → starts in the background (Codespaces does this automatically)
# First run: creates data/.app_secret and a host code in data/HOST_CODE.txt (both private, never in git).
set -euo pipefail
cd "$(dirname "$0")/.."
BG=0; [ "${1:-}" = "--background" ] && BG=1
mkdir -p data && chmod 700 data
umask 077
if [ ! -f data/.app_secret ]; then
  node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))" > data/.app_secret
fi
export APP_SECRET="$(cat data/.app_secret)"
export STAGING=1 PORT="${PORT:-8790}" TRUST_PROXY=1
if [ -n "${CODESPACE_NAME:-}" ]; then
  export PUBLIC_BASE_URL="https://${CODESPACE_NAME}-${PORT}.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}"
else
  export PUBLIC_BASE_URL="${PUBLIC_BASE_URL:-http://localhost:${PORT}}"
fi
has_host() { [ -f data/safehauss-one.db ] && node --disable-warning=ExperimentalWarning -e "
  const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync('data/safehauss-one.db');
  process.exit(d.prepare(\"SELECT name FROM sqlite_master WHERE name='host_users'\").get() && d.prepare('SELECT 1 FROM host_users').get() ? 0 : 1)" 2>/dev/null; }
if ! has_host; then
  # Host code: from the HOST_CODE Codespaces secret if you set one, otherwise generated once and kept in data/HOST_CODE.txt
  if [ -z "${HOST_CODE:-}" ]; then
    HOST_CODE="$(node -e "process.stdout.write(require('crypto').randomBytes(9).toString('base64url'))")"
    printf '%s\n' "$HOST_CODE" > data/HOST_CODE.txt
  fi
  [ "${#HOST_CODE}" -ge 10 ] || { echo "HOST_CODE must be at least 10 characters"; exit 1; }
  if [ "${SEED_DEMO:-1}" = "1" ]; then HOST_CODE="$HOST_CODE" node --disable-warning=ExperimentalWarning scripts/seed-demo.js > data/seed.txt
  else HOST_CODE="$HOST_CODE" node --disable-warning=ExperimentalWarning -e "
    const {loadConfig,openDb}=require('./src/core');const cfg=loadConfig();const db=openDb(cfg.dbPath);require('./src/setup').ensureSetup(db);
    require('./src/auth').createHostUser(db,{name:'Host',role:'admin',code:process.env.HOST_CODE});"; fi
  unset HOST_CODE
fi
# Guest links must open on a phone without a GitHub login → make the forwarded port public (Codespaces only).
if [ -n "${CODESPACE_NAME:-}" ] && command -v gh >/dev/null; then
  ( sleep 8; gh codespace ports visibility "${PORT}:public" -c "$CODESPACE_NAME" >/dev/null 2>&1 \
      && echo "Port ${PORT} set to Public" >> data/server.log \
      || echo "Could not make port ${PORT} public automatically — Ports tab → right-click ${PORT} → Port Visibility → Public" >> data/server.log ) &
fi
cat > data/STAGING_LINKS.md <<MD
# SafeHauss ONE — staging is running

- **Host app:** ${PUBLIC_BASE_URL}/host
- **Host code:** open \`data/HOST_CODE.txt\` in the file list on the left (private to this codespace, never in git).
- **Test checklist:** the Google Sheet "SafeHauss ONE — Senarai Semak Ujian (Staging)" in Drive › SAFEHAUSS_ONE_V9.1 › 07 Reports & Audit.
- Demo data only. Server log: \`data/server.log\`. Restart: \`bash scripts/staging-start.sh --background\`.
- If a phone asks for a GitHub login: Ports tab → port ${PORT} → right-click → Port Visibility → Public.
MD
echo "SafeHauss ONE (STAGING) → ${PUBLIC_BASE_URL}/host   (host code: data/HOST_CODE.txt)"
if [ "$BG" = 1 ]; then
  pkill -f "node --disable-warning=ExperimentalWarning src/server.js" 2>/dev/null || true
  nohup node --disable-warning=ExperimentalWarning src/server.js >> data/server.log 2>&1 &
  for i in $(seq 1 20); do curl -fs "http://localhost:${PORT}/api/health" >/dev/null 2>&1 && { echo "Server is up."; exit 0; }; sleep 0.5; done
  echo "Server did not answer — see data/server.log"; exit 1
fi
exec node --disable-warning=ExperimentalWarning src/server.js
