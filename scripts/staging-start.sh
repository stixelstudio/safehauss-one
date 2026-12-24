#!/usr/bin/env bash
# Start SafeHauss ONE for TESTING (GitHub Codespaces or any Linux box). Demo data only — never real guests.
# First run: creates data/.app_secret (private, not in git) and asks you for a host code once.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p data && chmod 700 data
if [ ! -f data/.app_secret ]; then
  umask 077; node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))" > data/.app_secret
  echo "Created data/.app_secret (keep it; backups need the same secret)."
fi
export APP_SECRET="$(cat data/.app_secret)"
export STAGING=1 PORT="${PORT:-8790}" TRUST_PROXY=1
if [ -n "${CODESPACE_NAME:-}" ]; then
  export PUBLIC_BASE_URL="https://${CODESPACE_NAME}-${PORT}.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}"
else
  export PUBLIC_BASE_URL="${PUBLIC_BASE_URL:-http://localhost:${PORT}}"
fi
# Optional Drive bridge: put DRIVE_BRIDGE_URL / DRIVE_BRIDGE_SECRET in Codespaces secrets (never in git).
if [ ! -f data/safehauss-one.db ] || ! node --disable-warning=ExperimentalWarning -e "
  const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync('data/safehauss-one.db');
  process.exit(d.prepare(\"SELECT name FROM sqlite_master WHERE name='host_users'\").get() && d.prepare('SELECT 1 FROM host_users').get() ? 0 : 1)" 2>/dev/null; then
  if [ -z "${HOST_CODE:-}" ]; then
    read -r -s -p "Choose your host code (min 10 characters, not shown): " HOST_CODE; echo
  fi
  [ "${#HOST_CODE}" -ge 10 ] || { echo "Host code too short"; exit 1; }
  if [ "${SEED_DEMO:-1}" = "1" ]; then HOST_CODE="$HOST_CODE" node --disable-warning=ExperimentalWarning scripts/seed-demo.js
  else HOST_CODE="$HOST_CODE" node --disable-warning=ExperimentalWarning -e "
    const {loadConfig,openDb}=require('./src/core');const cfg=loadConfig();const db=openDb(cfg.dbPath);require('./src/setup').ensureSetup(db);
    require('./src/auth').createHostUser(db,{name:'Host',role:'admin',code:process.env.HOST_CODE});console.log('Host user created')"; fi
  unset HOST_CODE
fi
echo ""
echo "SafeHauss ONE (STAGING) → ${PUBLIC_BASE_URL}/host"
echo "Codespaces: Ports tab → port ${PORT} → right-click → Port Visibility → Public (needed for phone/guest tests)."
exec node --disable-warning=ExperimentalWarning src/server.js
