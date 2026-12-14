# hackrenfe-g2 · Hackathon Renfe Digital 2026 · Grupo 2

**«Viajar con más información. Decidir con más autonomía.»** Una capa para la app de Cercanías que,
ante una incidencia, explica qué significa para tu viaje y qué alternativas tienes (Cercanías,
Metro, autobús, taxi), con la accesibilidad y la ocupación de cada opción.

Origen de los datos: Renfe Operadora (CC-BY-4.0) · CRTM · © OpenStreetMap.

## Ejecutar la demo (5 minutos)

Requisitos: **Python 3.11+** y **Node 20+** (o [bun](https://bun.sh)). Conexión a internet para
el mapa en vivo.

1. Clona la rama `app-cercanias`:
   ```
   git clone -b app-cercanias https://github.com/Robot8A/hackrenfe-g2.git
   cd hackrenfe-g2
   ```
2. Descarga **`datos-demo-g2.zip`** de la sección *Releases* del repositorio y descomprímelo en
   esta carpeta. Deben quedar `data/` y `motis/input/` junto a `app/` y `ocupacion/`.
3. Arranca:
   - Windows (PowerShell): `powershell -ExecutionPolicy Bypass -File .\iniciar.ps1`
   - macOS / Linux: `bash iniciar.sh`
4. Abre **http://localhost:5180**.

Sin la API (o sin el paquete de datos), la app arranca igual con datos simulados de ejemplo.

## Guion de la demo

1. **Viajar**: elige un viaje de ejemplo. C3 Atocha → Aranjuez usa datos reales (cancelación del
   11 dic); C4 y C5 son escenarios SIMULADOS.
2. **Simular incidencia** (barra negra superior) → **En Vivo** → aviso de la línea →
   «Qué significa para ti» → **Ver alternativas**.
3. **Alternativas**: «¿Esperar o cambiar?» con cifras, filtros por medio y accesibilidad,
   detalle paso a paso e «Iniciar trayecto».
4. **En Vivo**: mapa de Cercanías Madrid en tiempo real (GTFS-RT de Renfe) y ocupación por coche
   de tu tren.

## Estructura

| Carpeta | Qué hay |
|---|---|
| `app/` | App web (React + Vite) con el aspecto de la app oficial de Cercanías. Ver `app/DEMO.md` |
| `ocupacion/` | API FastAPI: ocupación estimada, planificador de alternativas, mapa en vivo, GTFS-RT |
| `motis/` | Despliegue opcional de MOTIS (planificador multimodal) con Docker |

Cada dato lleva su etiqueta: **REAL** (feeds de Renfe), **ESTIMADO** (cálculo nuestro) o
**SIMULADO** (demo).

## Publicarla en internet (Vercel o Lovable), sin backend

La app se puede desplegar sola: en producción (`app/.env.production`) lee las respuestas del
escenario C3 de `app/public/demo-api/` (copia de la API del 11 dic) y el mapa en vivo lo sirve su
propia ruta de servidor `/api/vivo`, que consulta el GTFS-RT de Renfe.

- **Vercel**: *Add New → Project*, importa este repositorio, rama `app-cercanias`,
  **Root Directory = `app`**. `app/vercel.json` ya fija el comando de compilación. Deploy.
- **Lovable**: el contenido de `app/` funciona tal cual (compila para Cloudflare por defecto).
