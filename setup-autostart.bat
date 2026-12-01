@echo off
cd /d "%~dp0"
set "STARTUP_DIR=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "VBS_FILE=%~dp0start-ytgrab-silent.vbs"
set "LNK_FILE=%STARTUP_DIR%\YTGrab.lnk"

echo ========================================
echo    YTGrab Windows Auto-Start Setup
echo ========================================
echo 1. Enable Auto-Start (silent background on Windows boot)
echo 2. Disable Auto-Start
echo.
set /p CHOICE="Choose 1 or 2: "

if "%CHOICE%"=="1" (
  > "%VBS_FILE%" echo Set WshShell = CreateObject("WScript.Shell"^)
  >> "%VBS_FILE%" echo WshShell.Run """%~dp0start-ytgrab.bat"" --silent", 0, False
  powershell -NoProfile -Command "$s=(New-Object -COM WScript.Shell).CreateShortcut('%LNK_FILE%'); $s.TargetPath='%VBS_FILE%'; $s.WorkingDirectory='%~dp0'; $s.Save()"
  echo.
  echo [OK] YTGrab Auto-Start enabled! It will start silently on Windows login.
  pause
  exit /b 0
)

if "%CHOICE%"=="2" (
  if exist "%LNK_FILE%" del /f /q "%LNK_FILE%"
  if exist "%VBS_FILE%" del /f /q "%VBS_FILE%"
  echo.
  echo [OK] YTGrab Auto-Start disabled.
  pause
  exit /b 0
)

echo Invalid choice.
pause
