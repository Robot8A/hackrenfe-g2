# Fuentes de datos · Grupo 2

Cada dato que se muestra lleva su etiqueta:
- **REAL**: publicado por el operador.
- **ESTIMADO**: calculado por nosotros.
- **SIMULADO**: solo para la demo.
- **INFERIDO**: deducido a partir de supuestos.

## Renfe
Licencia CC-BY-4.0. Cita obligatoria: «Origen de los datos: Renfe Operadora».

| Fuente | URL | Uso | Etiqueta |
|---|---|---|---|
| GTFS-RT de Cercanías: retrasos | `https://gtfsrt.renfe.com/trip_updates.pb` / `.json` | Retrasos y cancelaciones. MOTIS los recibe en directo; el agregador del equipo los guarda en la rama `gtfs-rt-aggregator` (6–14 dic y 26–28 oct) | REAL |
| GTFS-RT de Cercanías: avisos | `https://gtfsrt.renfe.com/alerts.pb` / `.json` | Avisos de ascensores: estación «no accesible / sin confirmar» | REAL |
| GTFS-RT de Cercanías: posiciones | `https://gtfsrt.renfe.com/vehicle_positions.json` | Capturado; no se usa en la demo | — |
| GTFS-RT de AV, LD y MD | `https://gtfsrt.renfe.com/trip_updates_LD.pb` | Retrasos de regionales y larga distancia en MOTIS | REAL |
| Horarios GTFS de Cercanías | `https://ssl.renfe.com/ftransit/Fichero_CER_FOMENTO/fomento_transit.zip` | Horarios, paradas y accesibilidad. Snapshots diarios en el repositorio | REAL |
| Horarios GTFS de AV, LD y MD | `https://ssl.renfe.com/gtransit/Fichero_AV_LD/google_transit.zip` | Regional Madrid–Aranjuez. Snapshots desde el 10 dic | REAL |
| Viajeros por estación y franja de 30 min (2018) | datos.renfe.com, recurso CKAN `566dcfa2-4c02-48bf-99c9-a7606a097073` | Forma de la curva de demanda, base de la ocupación | ESTIMADO |

## Otros operadores y cartografía

| Fuente | URL | Uso | Etiqueta |
|---|---|---|---|
| CRTM: GTFS de Metro, Metro Ligero, autobuses interurbanos y urbanos | datos.crtm.es (ArcGIS; ver `motis/prepare_gtfs.py`). Licencia: https://www.crtm.es/licencia-de-uso | Alternativas sin tren, en MOTIS y en `alternativas/` | ESTIMADO: calendario caducado, re-fechado por día de la semana |
| EMT Madrid GTFS | datos.emtmadrid.es. Condiciones: https://mobilitylabs.emtmadrid.es/sip/terms-of-use | Solo en MOTIS | REAL |
| OpenStreetMap, extracto de Madrid | `https://download.geofabrik.de/europe/spain/madrid-latest.osm.pbf` (© colaboradores de OpenStreetMap, ODbL) | Rutas a pie y búsqueda de lugares en MOTIS | REAL |

## Referencias para los supuestos
- **Wikipedia, «Civia»:** composición, plazas y posición del coche A3 (piso bajo, PMR) de las series 462 a 465 (`config/supuestos.toml`).
- **Fichas de las series 446 y 450:** capacidades de los trenes que no son Civia.
- **Noticias de Renfe:** la S-453 en la C7 desde el 24 de agosto de 2026 y la retirada de las series 446 y 450 entre 2026 y 2031.
- **APIs suizas** (opentransportdata.swiss y transport.opendata.ch): solo como referente de producto (escala de ocupación 1–3 y formación de los trenes). No se usan sus datos.

## Datos generados por el Grupo 2
| Dato | Etiqueta |
|---|---|
| Ocupación por tren y tramo | ESTIMADO |
| Reparto de la ocupación por coche | SIMULADO |
| Modelo de tren asignado a cada viaje | INFERIDO |
| Cortes de línea de los escenarios | SIMULADO |

## No usado
- `estaciones.csv`
- GBFS (BiciMAD)
- Otros conjuntos del NAP

## Pendiente
Revisar las condiciones de uso y la atribución de CRTM y EMT antes de la presentación.
