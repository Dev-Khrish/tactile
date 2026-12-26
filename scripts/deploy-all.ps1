$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

Write-Host "[1/5] Building Next.js static export..."
& pnpm.cmd build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "[2/5] Syncing out/ -> android-kiosk/app/src/main/assets/www/ (excluding Tactile-Kiosk.apk)..."
$www = Join-Path $root "android-kiosk\app\src\main\assets\www"
if (Test-Path $www) { Remove-Item -Recurse -Force $www }
New-Item -ItemType Directory -Path $www -Force | Out-Null
Get-ChildItem -Path (Join-Path $root "out") | Where-Object { $_.Name -ne "Tactile-Kiosk.apk" } | Copy-Item -Destination $www -Recurse -Force

Write-Host "[3/5] Restarting TACTILE PC server (port 3000)..."
try {
  Invoke-RestMethod -Uri "http://127.0.0.1:3000/api/server/restart" -Method Post -TimeoutSec 3 | Out-Null
  Start-Sleep -Seconds 2
} catch {
  Start-Process -FilePath "node" -ArgumentList "server/index.mjs" -WorkingDirectory $root -WindowStyle Hidden
  Start-Sleep -Seconds 2
}

$tools = "C:\Users\Khrish\.gemini\antigravity\brain\fc46967b-ffa6-4bce-ad5c-dba940fa22a0\scratch\android-tools"
$env:JAVA_HOME = "$tools\jdk-17.0.14+7"
$env:ANDROID_HOME = "$tools\sdk"
$gradle = "$tools\gradle-8.9\bin\gradle.bat"
$adb = if (Get-Command adb -ErrorAction SilentlyContinue) { "adb" } else { "$tools\sdk\platform-tools\adb.exe" }

Write-Host "[4/5] Building Android Kiosk APK..."
Push-Location (Join-Path $root "android-kiosk")
& $gradle assembleDebug --no-daemon --quiet
$rc = $LASTEXITCODE
Pop-Location
if ($rc -ne 0) { exit $rc }

$apk = Join-Path $root "android-kiosk\app\build\outputs\apk\debug\app-debug.apk"
Write-Host "[5/5] Deploying & restarting connected ADB devices..."
$lines = & $adb devices | Select-String "\tdevice$"
if (-not $lines) {
  Write-Host "No online ADB devices attached right now. Plug in/wake USB debugging and re-run."
} else {
  foreach ($m in $lines) {
    $serial = ($m.Line -split "\s+")[0].Trim()
    if (-not $serial) { continue }
    Write-Host " -> Installing & restarting $serial..."
    & $adb -s $serial install -r $apk
    & $adb -s $serial reverse tcp:3000 tcp:3000
    & $adb -s $serial shell am force-stop com.tactile.kiosk
    & $adb -s $serial shell am start -n com.tactile.kiosk/.MainActivity
  }
}
