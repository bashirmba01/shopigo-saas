#!/usr/bin/env bash
# Shopigo on-premise launcher (Linux/macOS).
# Run from the package root:  bash start-linux.sh
set -euo pipefail
cd "$(dirname "$0")/backend"

command -v node >/dev/null 2>&1 || {
  echo "[ERROR] Node.js is not installed. Install Node 20 LTS (https://nodejs.org), then re-run."
  exit 1
}

if [ ! -d node_modules ]; then
  echo "Installing backend dependencies (first run only, needs internet)..."
  npm install --omit=dev
fi

if [ ! -f .env ]; then
  echo "[ERROR] backend/.env not found."
  echo "Copy backend/.env.example to backend/.env and fill in DATABASE_URL first (JWT_SECRET auto-generates on first start in installer mode)."
  exit 1
fi

echo "Seeding database (safe to re-run)..."
npm run seed

echo ""
echo "Starting Shopigo — open http://localhost:4000 in your browser"
echo "Keep this terminal open. Press Ctrl+C to stop the server."
npm start
