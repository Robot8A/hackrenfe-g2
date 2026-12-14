#!/usr/bin/env bash
# Arranca la demo del Grupo 2 en macOS/Linux: API (puerto 8020) + app de Cercanías (puerto 5180).
# Requisitos: Python 3.11+ y Node 20+ (o bun). Antes, descomprime datos-demo-g2.zip en esta carpeta.
set -euo pipefail
RAIZ="$(cd "$(dirname "$0")" && pwd)"

if [ ! -f "$RAIZ/data/red/red_2026-12-11.pkl" ]; then
  echo "Falta el paquete de datos: descarga datos-demo-g2.zip (Releases del repositorio)"
  echo "y descomprimelo en $RAIZ (deben quedar las carpetas data/ y motis/input/)."
  exit 1
fi

# 1. Backend (FastAPI)
[ -d "$RAIZ/.venv" ] || python3 -m venv "$RAIZ/.venv"
"$RAIZ/.venv/bin/python" -m pip install -q -r "$RAIZ/ocupacion/requirements.txt"
export G2_DATA="$RAIZ/data" REPO_G2="$RAIZ/data/repo-g2" OCUPACION_DATA="$RAIZ/data/ocupacion" \
       RED_CACHE="$RAIZ/data/red" MOTIS_INPUT="$RAIZ/motis/input" RED_PRECARGA="2026-12-11"
(cd "$RAIZ/ocupacion" && "$RAIZ/.venv/bin/python" -m uvicorn api.app:app --port 8020 > "$RAIZ/api.log" 2>&1) &
API_PID=$!
trap 'kill $API_PID 2>/dev/null' EXIT
echo "API en http://localhost:8020 (registro en api.log; tarda ~30 s en cargar la red)"

# 2. App (Vite + React)
echo "VITE_API_URL=http://localhost:8020" > "$RAIZ/app/.env.local"
cd "$RAIZ/app"
if command -v bun >/dev/null; then
  bun install && bun run dev --port 5180
else
  npm install && npm run dev -- --port 5180
fi
