#!/usr/bin/env bash
# Builds the Shopigo on-premise installer zip.
# Run from the repo root:  bash installer/build-installer.sh
#
# Output: installer/shopigo-installer.zip containing:
#   shopigo/
#     backend/   src/, package.json, package-lock.json, README.md,
#                .env.example, uploads/.gitkeep   (NO node_modules, NO .env)
#     frontend/  dist/  (production build)
#     start-windows.bat / start-linux.sh / README.md
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FILES="$ROOT/installer/files"
STAGE="$ROOT/installer/stage"
OUT="$ROOT/installer/shopigo-installer.zip"
PKG="$STAGE/shopigo"

echo "==> Building frontend (production)..."
(cd "$ROOT/frontend" && npm run build)

echo "==> Staging installer files..."
rm -rf "$STAGE" "$OUT"
mkdir -p "$PKG/backend/uploads" "$PKG/frontend"

# Backend: source + manifests only (NO node_modules, NO .env)
cp "$ROOT/backend/package.json" "$ROOT/backend/package-lock.json" "$PKG/backend/"
cp "$ROOT/backend/README.md" "$PKG/backend/" 2>/dev/null || true
cp -r "$ROOT/backend/src" "$PKG/backend/src"
touch "$PKG/backend/uploads/.gitkeep"
cp "$FILES/.env.example" "$PKG/backend/.env.example"

# Frontend: built assets only
cp -r "$ROOT/frontend/dist/." "$PKG/frontend/dist/"

# Launchers + docs at the package root
cp "$FILES/start-windows.bat" "$FILES/start-linux.sh" "$PKG/"
chmod +x "$PKG/start-linux.sh"
cp "$FILES/README.md" "$PKG/README.md"

echo "==> Zipping..."
(cd "$STAGE" && zip -qr "$OUT" shopigo)

echo "==> Done."
ls -lh "$OUT"
echo "==> Package contents:"
(cd "$STAGE" && find shopigo -maxdepth 2 | sort | head -30)
