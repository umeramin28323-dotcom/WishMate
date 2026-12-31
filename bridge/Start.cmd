@echo off
cd /d "%~dp0"
if not exist node_modules\whatsapp-web.js call npm ci --ignore-scripts --no-audit --no-fund
powershell.exe -NoProfile -Command "$s=Read-Host 'Private PC code from WishMate' -AsSecureString; $env:WISHMATE_PC_CODE=([Net.NetworkCredential]::new('', $s)).Password.Trim().ToLowerInvariant(); node index.mjs"
pause
