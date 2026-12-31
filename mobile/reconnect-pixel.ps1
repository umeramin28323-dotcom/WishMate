$ErrorActionPreference = "Stop"
$adb = Join-Path $PSScriptRoot "..\.cache\sdk\platform-tools\adb.exe"
if (!(Test-Path -LiteralPath $adb)) {
    $adb = (Get-Command adb.exe).Source
}
$model = & $adb -d shell getprop ro.product.model
if ($LASTEXITCODE -ne 0 -or "$model".Trim() -ne "Pixel 7a") {
    throw "Connect one Pixel 7a via USB and allow USB debugging."
}
try {
    Invoke-WebRequest -UseBasicParsing http://127.0.0.1:3100 -TimeoutSec 4 | Out-Null
} catch {
    throw "Start Docker PostgreSQL and npm.cmd run demo from the WishMate root first."
}
& $adb -d reverse tcp:3100 tcp:3100
if ($LASTEXITCODE -ne 0) {throw "Could not connect the USB demo."}
& $adb -d shell am start -W -n com.wishmate.app/.MainActivity
if ($LASTEXITCODE -ne 0) {throw "Could not open WishMate."}
