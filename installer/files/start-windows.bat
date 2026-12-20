@echo off
rem Shopigo on-premise launcher (Windows).
rem Run this file from the package root. Keeps the server in this window.
setlocal
cd /d "%~dp0backend"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed. Install Node 20 LTS from https://nodejs.org then re-run this file.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Installing backend dependencies (first run only, needs internet)...
  call npm install --omit=dev
  if errorlevel 1 (
    echo [ERROR] npm install failed. Check your internet connection.
    pause
    exit /b 1
  )
)

if not exist .env (
  echo [ERROR] backend\.env not found.
  echo Copy backend\.env.example to backend\.env and fill in DATABASE_URL first (JWT_SECRET auto-generates on first start in installer mode).
  pause
  exit /b 1
)

echo Seeding database (safe to re-run)...
call npm run seed
if errorlevel 1 (
  echo [ERROR] Seed failed. Is PostgreSQL running and DATABASE_URL correct in backend\.env?
  pause
  exit /b 1
)

echo.
echo Starting Shopigo - open http://localhost:4000 in your browser
echo Keep this window open. Press Ctrl+C to stop the server.
call npm start
pause
