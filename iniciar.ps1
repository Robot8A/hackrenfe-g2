# Arranca la demo del Grupo 2 en Windows: API (puerto 8020) + app de Cercanías (puerto 5180).
# Requisitos: Python 3.11+ y Node 20+ (o bun). Antes, descomprime datos-demo-g2.zip en esta carpeta.
$ErrorActionPreference = "Stop"
$raiz = $PSScriptRoot

if (-not (Test-Path "$raiz\data\red\red_2026-12-11.pkl")) {
    Write-Host "Falta el paquete de datos. Descarga datos-demo-g2.zip (Releases del repositorio)" -ForegroundColor Red
    Write-Host "y descomprimelo en $raiz (deben quedar las carpetas data\ y motis\input\)." -ForegroundColor Red
    exit 1
}

# 1. Backend (FastAPI)
if (-not (Test-Path "$raiz\.venv")) { python -m venv "$raiz\.venv" }
& "$raiz\.venv\Scripts\python.exe" -m pip install -q -r "$raiz\ocupacion\requirements.txt"
$env:G2_DATA = "$raiz\data"
$env:REPO_G2 = "$raiz\data\repo-g2"
$env:OCUPACION_DATA = "$raiz\data\ocupacion"
$env:RED_CACHE = "$raiz\data\red"
$env:MOTIS_INPUT = "$raiz\motis\input"
$env:RED_PRECARGA = "2026-12-11"
$env:PYTHONIOENCODING = "utf-8"
Start-Process -WorkingDirectory "$raiz\ocupacion" -FilePath "$raiz\.venv\Scripts\python.exe" `
    -ArgumentList "-m", "uvicorn", "api.app:app", "--port", "8020"
Write-Host "API en http://localhost:8020 (se abre en otra ventana; tarda ~30 s en cargar la red)"

# 2. App (Vite + React)
Set-Content -Encoding ascii "$raiz\app\.env.local" "VITE_API_URL=http://localhost:8020"
Set-Location "$raiz\app"
if (Get-Command bun -ErrorAction SilentlyContinue) {
    bun install
    bun run dev --port 5180
} else {
    npm install
    npm run dev -- --port 5180
}
