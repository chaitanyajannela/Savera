$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $RootDir "backend"
$MobileDir = Join-Path $RootDir "mobile"
$WebDistDir = Join-Path $BackendDir "web_dist"

Write-Host "Building SAVERA web bundle into $WebDistDir..."
Push-Location $MobileDir
try {
    .\node_modules\.bin\expo.cmd export --platform web --output-dir $WebDistDir --clear
} finally {
    Pop-Location
}

Write-Host "Applying database migrations..."
$env:DATABASE_URL = if ($env:DATABASE_URL) { $env:DATABASE_URL } else { "sqlite+aiosqlite:///D:/translator/backend/savera_preview.db" }
Push-Location $BackendDir
try {
    .\.venv\Scripts\alembic.exe upgrade head
    Write-Host "Starting unified SAVERA server at http://127.0.0.1:8000 ..."
    .\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
} finally {
    Pop-Location
}
