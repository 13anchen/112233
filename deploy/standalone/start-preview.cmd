@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 24 is required. Install it from https://nodejs.org/
  pause
  exit /b 1
)
node -e "if (Number(process.versions.node.split('.')[0]) < 24) { console.error('Node.js 24 or later is required.'); process.exit(1); }"
if errorlevel 1 (
  pause
  exit /b 1
)
echo Open http://127.0.0.1:8080 after the server starts.
echo Keep this window open while using the local preview.
set PORT=8080
node server/start-local.mjs
pause
