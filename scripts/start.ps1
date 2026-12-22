param(
    [switch]$All,
    [switch]$Prod,
    [int]$Port = 8080,
    [switch]$DetectOnly
)

$ErrorActionPreference = "Stop"
$RootDir = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

$ActivateCandidates = @(
    (Join-Path $RootDir ".venv\Scripts\Activate.ps1"),
    (Join-Path $RootDir "backend\.venv\Scripts\Activate.ps1")
)
$PythonCandidates = @(
    (Join-Path $RootDir ".venv\Scripts\python.exe"),
    (Join-Path $RootDir "backend\.venv\Scripts\python.exe")
)

$ActivateScript = $ActivateCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
$PythonBin = $PythonCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $PythonBin) {
    Write-Error "[Kryon] Missing Windows virtualenv python (.venv\Scripts\python.exe or backend\.venv\Scripts\python.exe)."
    exit 1
}

if ($ActivateScript -and -not $DetectOnly) {
    . $ActivateScript
}

$env:KRYON_RUNTIME = "windows"
$env:KRYON_PORT = "$Port"

$ModeLabel = if ($Prod) {
    $All = $true
    "full-stack (prod dist/)"
} elseif ($All) {
    "full-stack (dev)"
} else {
    "backend-only"
}

$LanIp = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" -and $_.PrefixOrigin -ne "WellKnown" } |
    Select-Object -First 1 -ExpandProperty IPAddress

Write-Host "========================================================================"
Write-Host " KRYON // UNIFIED LAUNCHER"
Write-Host " Runtime   : $($env:KRYON_RUNTIME)"
Write-Host " Python    : $PythonBin"
Write-Host " Inference : kryon_rust_models/*.dll (ctypes)"
Write-Host " Mode      : $ModeLabel"
Write-Host " Backend   : Local:   http://localhost:$Port"
if ($LanIp) {
    Write-Host "             Network: http://${LanIp}:$Port"
}
if ($Prod) {
    Write-Host " Frontend  : Local:   http://localhost:4173 (vite preview dist/)"
    if ($LanIp) { Write-Host "             Network: http://${LanIp}:4173" }
} elseif ($All) {
    Write-Host " Frontend  : Local:   http://localhost:5173 (vite dev)"
    if ($LanIp) { Write-Host "             Network: http://${LanIp}:5173" }
}
Write-Host "========================================================================"

if ($DetectOnly) {
    exit 0
}

Set-Location $RootDir
$FrontendProc = $null
try {
    if ($All) {
        if ($Prod) {
            if (-not (Test-Path (Join-Path $RootDir "dist"))) {
                Write-Error "[Kryon] dist/ not found — run 'npm run build' first."
                exit 1
            }
            $FrontendProc = Start-Process -FilePath "npx.cmd" -ArgumentList "vite", "preview", "--host", "0.0.0.0", "--port", "4173" -WorkingDirectory $RootDir -PassThru -NoNewWindow
        } else {
            $FrontendProc = Start-Process -FilePath "npm.cmd" -ArgumentList "run", "dev" -WorkingDirectory $RootDir -PassThru -NoNewWindow
        }
    }
    & $PythonBin (Join-Path $RootDir "backend\app.py")
} finally {
    if ($FrontendProc -and -not $FrontendProc.HasExited) {
        Stop-Process -Id $FrontendProc.Id -Force -ErrorAction SilentlyContinue
    }
}
