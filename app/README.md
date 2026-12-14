# app · Web móvil del Grupo 2

Frontend de la demo: una capa sobre la app oficial de Cercanías que explica qué significa una
incidencia para tu viaje y qué alternativas tienes. La visión general, la arquitectura y las
capturas están en el [README principal](../README.md); el guion de la demo, en [DEMO.md](DEMO.md).

## Comandos

| Comando | Qué hace |
|---|---|
| `npm install` | Instala las dependencias (también vale `bun install`) |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Compilación de producción (`NITRO_PRESET=vercel` para Vercel) |
| `npm test` | Pruebas con Vitest |
| `npm run lint` | ESLint |

## Configuración (`.env.local`)

| Variable | Valor | Efecto |
|---|---|---|
| `VITE_API_URL` | `http://localhost:8020` | Usa la API FastAPI de `../ocupacion` |
| `VITE_API_URL` | `/demo-api` | Modo autónomo: instantánea de `public/demo-api/` y mapa por `/api/vivo` |
| *(sin definir)* | | Datos simulados de ejemplo |

Ver [`.env.example`](.env.example) para el resto de variables del escenario.

## Pantallas (`src/routes/`)

| Ruta | Pantalla |
|---|---|
| `/` | Viajar: búsqueda, viajes de ejemplo y trayectos recomendados |
| `/viaje` | En Vivo: tu tren, aviso en lenguaje claro y ocupación por coche |
| `/incidencia` | Avisos: texto original y «Qué significa para ti» |
| `/alternativas`, `/alternativas/$id` | «¿Esperar o cambiar?», alternativas y detalle paso a paso |
| `/mapa` | Mapa en vivo de Cercanías Madrid |
| `/api/vivo` | Ruta de servidor: trenes en vivo desde el GTFS-RT de Renfe |

Origen de los datos: Renfe Operadora (CC-BY-4.0) · CRTM · © OpenStreetMap.
