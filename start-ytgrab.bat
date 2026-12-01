@echo off
cd /d "%~dp0"
set "PATH=C:\Program Files\nodejs;%PATH%"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found! Please install Node.js LTS.
  pause
  exit /b 1
)
if /i "%~1"=="--silent" (
  node server.js
) else (
  start "" http://localhost:4000
  node server.js
)
