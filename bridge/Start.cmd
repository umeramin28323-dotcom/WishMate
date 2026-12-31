@echo off
cd /d "%~dp0"
if not exist node_modules\whatsapp-web.js call npm ci --ignore-scripts --no-audit --no-fund
powershell.exe -NoProfile -STA -File "%~dp0Pair.ps1"
pause
