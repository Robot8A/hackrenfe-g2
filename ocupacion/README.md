# Ocupación sintética de Cercanías Madrid · Grupo 2

Renfe no publica la ocupación de los trenes. Este generador la **estima** viaje a viaje y parada a parada. Usa los datos reales capturados por el equipo y unos supuestos explícitos que se pueden cambiar. **Nada de lo que produce es un dato oficial**, y cada columna lleva su etiqueta.

## Ejecutar

```bash
pip install pandas pyarrow numpy          # Python 3.11 o superior
# 1. Copia local de la rama gtfs-rt-aggregator de este repo en ../data/repo-g2 (o indícala con --repo)
# 2. La curva de viajeros 2018 ya viene en fuentes/viajeros_franja_2018.csv (API CKAN de Renfe, recurso 566dcfa2-…, CC-BY-4.0)
python generar_ocupacion.py --fechas 2026-12-06:2026-12-14
```

La salida queda en `../data/ocupacion/`:

| Fichero | Grano | Etiqueta |
|---|---|---|
| `ocupacion_tren_<fecha>.parquet` / `.csv` | viaje × parada | **ESTIMADO** (ocupación) · **INFERIDO** (modelo de tren) · **REAL** (accesibilidad, retrasos, cancelaciones) |
| `ocupacion_coche_<fecha>.parquet` | viaje × parada × coche | **SIMULADO** |
| `informe_<fecha>.json` | día | comprobaciones de plausibilidad |

## Cómo se calcula

| Paso | Entrada | Tipo |
|---|---|---|
| 1. Viajes, paradas y horas del día | GTFS del día (snapshot del agregador) | REAL |
| 2. Cuánta gente sube y baja en cada estación cada 30 min | Viajeros por estación y franja, 2018 | REAL (2018) |
| 3. Ajuste por tipo de día (laborable, viernes, sábado, domingo o festivo) | `supuestos.toml` | SUPUESTO |
| 4. **Reparto de las subidas** de cada estación y franja entre los trenes que salen de ella, según el atractivo de sus destinos (bajadas de 2018 en las paradas siguientes) | modelo gravitatorio | ESTIMADO |
| 5. **Bajadas**: cada viajero baja en una parada posterior con probabilidad proporcional a las bajadas de esa estación; los trayectos de una sola parada se penalizan | modelo gravitatorio | ESTIMADO |
| 6. **Carga** = subidas acumuladas − bajadas acumuladas | | ESTIMADO |
| 7. **Modelo de tren**: `trips.wheelchair_accessible` del GTFS decide si es accesible (Civia) o no (446 o 450 según la línea) | GTFS + `supuestos.toml` | INFERIDO |
| 8. **Composición** simple o doble: se acopla otra unidad si la carga media planificada supera el 85 % | regla | SUPUESTO |
| 9. **Incidencias reales**: un tren cancelado cede sus viajeros a los demás trenes de esa estación y franja; un tren retrasado recoge a los que llegan al andén mientras tanto. **La demanda total se conserva** | TripUpdate del día | REAL → ESTIMADO |
| 10. Nivel de ocupación con el **enum `OccupancyStatus` de GTFS-RT** y texto claro («Pocos asientos libres») | umbrales | ESTIMADO |
| 11. **Accesibilidad**: tren y estación (`wheelchair_boarding`), con tres estados (accesible, no accesible, desconocido). Si hay un aviso de ascensor, «no accesible / sin confirmar» | GTFS + Alert | REAL |
| 12. Reparto por **coche**, con los coches centrales más cargados, y estado del **espacio PMR** (difícil de alcanzar si su coche va por encima del 80 %) | pesos del modelo + ruido | SIMULADO |

## Alcance: solo trenes Civia
Solo se publica la ocupación de los trenes **Civia (series 462 a 465)**. Según el equipo, son los que llevan pantallas de información y registran la ocupación, aunque Renfe no la publica. El dataset muestra lo que se vería si Renfe la abriera.
- Los viajes que el GTFS marca **no accesibles** no pueden ser Civia, porque todo Civia accesible lleva un coche A3. Siguen la regla anterior (series 446 y 450).
- **Esos viajes se siguen simulando**, porque sus viajeros existen. Si se quitaran, los Civia absorberían una demanda que no les toca. Lo que cambia es la salida: `carga`, `ocupacion_*` y `occupancy_status` quedan vacíos, `con_dato_ocupacion = False`, `etiqueta_ocupacion = "NO DISPONIBLE"` y el texto es «Sin dato de ocupación (tren no Civia)».
- Cobertura el 10 dic: 703 de 1 196 viajes. Es del **100 % en la C1, C3, C4, C4a y C4b**, del 74 % en la C10, del 46 % en la C8a, del 33 % en la C2, del 22 % en la C8b, del 9 % en la C7 y del 0 % en la C5.

## Flota Civia (fuente: es.wikipedia.org/wiki/Civia, consultada el 14 dic 2026)

| Serie | Composición | Coches | Longitud | Sentadas | Total | De pie* | Plazas por metro | Coche PMR (A3) |
|---|---|---|---|---|---|---|---|---|
| 462 | A1-A2 | 2 | 44,8 m | 124 | 414 | 290 | 9,2 | **no tiene** |
| 463 | A1-A3-A2 | 3 | 65,55 m | 169 | 607 | 438 | 9,3 | coche 2 |
| 464 | A1-A4-A3-A2 | 4 | 80,30 m | 223 | 832 | 609 | 10,4 | coche 3 |
| 465 | A1-A5-A3-A4-A2 | 5 | 98,05 m | 277 | 997 | 720 | 10,2 | coche 3 |

\* Plazas de pie = total − sentadas (cálculo nuestro). Comunes a todas: 120 km/h, mando múltiple de hasta 3 unidades acoplables entre series, puertas de 1 300 mm de paso libre y rampa automática en el A3. La página **no da** el número de plazas PMR (suponemos 2 por cada A3) ni las líneas de cada serie.

**Regla de asignación:** a cada viaje accesible según el GTFS se le da la composición Civia más pequeña, una sola unidad o una mezcla de series, que cumpla tres condiciones:
1. lleva la punta media por debajo del 85 % de su capacidad;
2. mide como mucho 200 m, la longitud de andén que suponemos;
3. tiene **al menos un coche A3**. Por eso la 462 nunca circula sola en un viaje accesible.

Los viajes no accesibles van con la serie 446/447 o 450/451.

## Validación (10 dic 2026, laborable)
- Subidas simuladas: **908 440**, frente a **907 489** en 2018. La demanda se conserva.
- Punta: **Corredor del Henares (C2 y C7) hacia Atocha entre las 07:50 y las 08:30**, al 135–160 % de la capacidad nominal. La C1 del aeropuerto no pasa del 77 %.
- El 1,2 % de las paradas supera la capacidad nominal (el ruido y las incidencias reales empujan algunos trenes por encima de lo planificado); los fines de semana, casi ninguna.
- 1 196 viajes (116 cancelados según el feed) y 236 compuestos por más de una unidad. Lo más frecuente es una 463 sola en hora valle.

## Limitaciones (hay que decirlas en el pitch)
- La curva es de **2018**, sin fecha ni tipo de día; se supone que es un laborable medio. El factor de crecimiento hasta 2026 es 1,0 por falta de dato.
- Los datos de 2018 cuentan validaciones, así que **los transbordos internos (Atocha, Nuevos Ministerios) no aparecen** y la carga de paso puede quedarse corta.
- **Las capacidades de la familia Civia vienen de Wikipedia** (confianza media); **las de las series 446 y 450 son aproximadas** (confianza baja): hay que verificarlas con las fichas técnicas antes de dar cifras absolutas. Están en `config/supuestos.toml`.
- El modelo de tren es **inferido**: los feeds no identifican la unidad física.
- Algunos avisos de ascensor pueden ser antiguos (el feed conserva avisos de hace más de un año). Por eso se marcan como «sin confirmar» y no como «averiado».
- El 14 dic solo tiene tiempo real hasta la hora de la última captura.
- **Evolución:** sustituir este modelo por la ocupación de la flota conectada (300 trenes nuevos con telemetría) sin cambiar el formato de salida, que ya usa el estándar `OccupancyStatus`.

Origen de los datos: Renfe Operadora (CC-BY-4.0).

## API de ocupación (para acoplar al MOTIS del equipo)

`api/app.py` (FastAPI). Sirve la ocupación generada y **enriquece las rutas de MOTIS** (rama `motis-backend`). MOTIS calcula la ruta con retrasos y avisos reales, y esta API añade la ocupación de los Civia, el coche accesible y el mensaje en lenguaje claro.

```bash
pip install -r requirements.txt
uvicorn api.app:app --port 8000        # documentación interactiva en http://localhost:8000/docs
# o con Docker: docker build -t g2-ocupacion . && docker run -p 8000:8000 -v $PWD/../data/ocupacion:/data/ocupacion g2-ocupacion
```

| Endpoint | Para qué |
|---|---|
| `GET /health` | Fechas con ocupación generada |
| `GET /v1/ocupacion/viaje?trip_id=&fecha=&desde=&hasta=` | Ocupación de un viaje en un tramo: al subir, en el peor tramo y por coche, más el coche accesible (A3), el coche menos lleno y la accesibilidad de las estaciones |
| `GET /v1/salidas?stop_id=18000&fecha=&desde_hora=&destino=60200&n=` | Próximas salidas de Atocha con ocupación |
| `GET /v1/escenario?origen=18000&destino=60200&fecha=2026-12-11&hora=16:00` | **Ciclo completo de la demo**: tren previsto → incidencia real → mensaje claro → alternativas directas justificadas. Con un retraso, solo propone trenes que lleguen antes |
| `POST /v1/enriquecer` | Recibe la respuesta de MOTIS `/plan` y la devuelve con `ocupacion_g2` en cada tramo de Cercanías |
| `GET /v1/plan?...` | Proxy de MOTIS `/api/v5/plan` (`MOTIS_URL`) con el enriquecimiento ya hecho |

- Acepta los identificadores de MOTIS: `renfe-cercanias_<trip_id>` (también con prefijo de fecha `YYYYMMDD_HH:MM_`) y `renfe-cercanias_<stop_id>`.
- Cada respuesta lleva un bloque `trazabilidad` con la fuente, la versión del GTFS, la hora de generación y las etiquetas (ocupación ESTIMADO, coches SIMULADO, modelo INFERIDO, accesibilidad e incidencias REAL).
- Los niveles se devuelven con el enum GTFS-RT `occupancy_status` y con `nivel` 1–3 al estilo SBB.
- Datos disponibles: del 6 al 14 de diciembre con incidencias reales capturadas, y del 15 de diciembre al 12 de enero solo con el horario (`retrasos_y_cancelaciones = SIN DATO`).

### Ocupación de hoy, recalculada en vivo

`api/vivo.py` descarga cada 30 s los feeds oficiales de Renfe (`trip_updates.pb` y `alerts.pb`, los mismos que lee MOTIS) y vuelve a calcular la ocupación de hoy con `generar_ocupacion.calcular()`. Tarda unos 2 s.
- **Qué entra en el cálculo:** las cancelaciones capturadas hoy más las que publica ahora el feed, el último retraso de cada tren y los avisos de ascensor.
- **Efecto:** cuando Renfe cancela o retrasa un tren, sus viajeros pasan a los trenes siguientes en menos de un minuto, y todos los endpoints lo reflejan.
- **Etiquetas:** la ocupación sigue siendo **ESTIMADA**; lo REAL y en vivo son las incidencias (`etiqueta_incidencia = "REAL (GTFS-RT en vivo)"`).
- **Estado:** `GET /v1/vivo` muestra el último recálculo, la hora del feed, los cancelados y el último error, si lo hay. Si el feed falla, se sigue sirviendo el último cálculo bueno o, si no hay ninguno, los ficheros.
- **Configuración:** `OCUPACION_VIVO=0` lo desactiva y `OCUPACION_VIVO_INTERVALO` cambia el intervalo en segundos. Necesita el snapshot GTFS de hoy en `G2_DATA/repo-g2` (la rama `gtfs-rt-aggregator`).
- **Otros días:** se sirven desde los ficheros de `ocupacion-datos`.

### Feeds GTFS-Realtime de ocupación (estándar)

La API publica la ocupación como **GTFS-RT estándar**, con los mismos `trip_id`, `route_id`, `stop_id` y `start_date` que el GTFS y el GTFS-RT de Renfe. Así se cruza con los feeds oficiales de `gtfsrt.renfe.com` sin código a medida. Es lo que Renfe podría publicar el día que abra la ocupación de sus Civia.

| Feed | Mensaje y campos estándar |
|---|---|
| `GET /gtfs-rt/vehicle_positions.pb` | `VehiclePosition` por tren en circulación: `occupancy_status`, `occupancy_percentage` y `multi_carriage_details` (ocupación de cada coche; el coche con espacio PMR lleva «· espacio PMR» en `label`). Más `current_status`, `stop_id` y `current_stop_sequence`. `vehicle.label` lleva la serie INFERIDA |
| `GET /gtfs-rt/trip_updates.pb?horas=2` | `TripUpdate` por tren que sale en las próximas horas, con `StopTimeUpdate.departure_occupancy_status` en cada parada pendiente |

- `t=2026-12-11T16:00` (hora de Madrid) reproduce un día pasado para la demo; sin `t` se usa la hora actual. `formato=json` devuelve el mismo feed legible.
- Trenes no Civia: `occupancy_status = NO_DATA_AVAILABLE`, como manda la especificación. Los cancelados no aparecen: la cancelación la publica Renfe en su propio feed.
- Los `StopTimeUpdate` van con `schedule_relationship = NO_DATA`: estos feeds **no dan horas**. Los retrasos reales siguen viniendo de Renfe, y la posición de cada tren se calcula con el horario más su retraso típico real del día.
- **Etiquetado:** GTFS-RT no tiene un campo para «dato estimado». Por eso se declara en `FeedHeader.feed_version` (`G2 ocupacion=ESTIMADO coches=SIMULADO serie=INFERIDO; gtfs=<versión>`) y en las cabeceras HTTP `X-G2-Ocupacion`, `X-G2-Reparto-Coches`, `X-G2-Modelo-Tren` y `X-G2-Aviso`.
- MOTIS 2.11 no lee la ocupación de GTFS-RT (solo retrasos, cancelaciones y avisos). Por eso estos feeds **no se cargan en MOTIS**. La ruta enriquecida sale de `/v1/plan`, y los feeds quedan para cualquier otro consumidor GTFS-RT (la app, un panel o un validador).

```bash
curl -s 'localhost:8000/gtfs-rt/vehicle_positions.pb?t=2026-12-11T16:10&formato=json' | head -60
```

**Escenario de la demo (C3 Atocha → Aranjuez, viernes 11 dic 2026, incidencia REAL):**
> «Tu tren de las 16:02 a Aranjuez está cancelado. Renfe no ha comunicado la causa. Te proponemos el de las 16:14 (sale hacia las 16:16): llega hacia las 17:01 y, según nuestra estimación, solo queda sitio de pie. La zona accesible está en el coche 2.»

Otros casos reales para probar:
- `fecha=2026-12-09&hora=08:50`: cancelación por la mañana, con el tren casi vacío.
- `fecha=2026-12-10&hora=19:50`: retraso de 13 min; la API recomienda seguir en el tren.


## Alternativas multimodales ante una incidencia (`alternativas/`)

Este planificador es independiente de MOTIS. Sirve de **plan B en la demo** y para **explicar el algoritmo**.

- **`red.py`** construye la red del corredor Madrid → Aranjuez para un día concreto. Une Renfe Cercanías y Regional (snapshots del agregador), Metro y Metro Ligero, y los autobuses interurbanos y urbanos del CRTM. Son unas 3 000 paradas y 33 000 viajes, con transbordos a pie de hasta 400 m.
- **`planificador.py`** usa un **Dijkstra dependiente del tiempo**:
  - los nodos son paradas y las aristas, viajes con horario o tramos a pie;
  - coste = hora de llegada + penalización por transbordo;
  - de cada línea solo mira el primer viaje que se puede coger (propiedad FIFO);
  - la hora nunca retrocede;
  - cada consulta tarda unos 0,1 s.
- **Cómo usa las incidencias:** aplica las cancelaciones y los retrasos REALES de Cercanías y, si se pide, un corte de línea SIMULADO.
- **Opciones que devuelve:** recomendada, sin Cercanías, sin tren, menos transbordos y esperar a Cercanías. Descarta las que tardan más del doble que la mejor o más de 60 min extra, y como mucho admite 3 transbordos.
- **Perfil `silla`:** camina a 0,8 m/s y evita paradas y vehículos «no accesible». Si ninguna opción tiene la accesibilidad confirmada en todos sus tramos, lo dice.
- **`analisis.py`** compara los tipos de transporte a lo largo del día: `python -m alternativas.analisis --fecha 2026-12-11`.

**Endpoint:** `GET /v1/alternativas?origen=18000&destino=60200&fecha=2026-12-11&hora=16:00&perfil=estandar&corte=C3,15:30,18:30`. Acepta también identificadores de MOTIS (`renfe-cercanias_18000`). Los tramos de Cercanías Civia llevan la ocupación y el coche accesible.

**Datos:** los feeds del CRTM se leen de `motis/input/<feed>.gtfs.zip`, que escribe `motis/prepare_gtfs.py`; son los mismos que carga MOTIS. Se puede cambiar con `MOTIS_INPUT`, y la disposición antigua `G2_DATA/gtfs/<feed>/gtfs.zip` sigue valiendo. `G2_DATA` (por defecto `data/`) contiene `repo-g2/data/renfe-*/static/` (la rama `gtfs-rt-aggregator`) y `ocupacion/`.

**Resultado (C3 cortada de 15:30 a 18:30, SIMULADO, 11 dic):**

| Opción | Llegada |
|---|---|
| Metro L1 → L6 → bus 423 → urbano 4 | 17:29 |
| Regional directo | 17:31 |
| Esperar a la C3, la única accesible en todos sus tramos | 19:40 |

**Comparativa del día completo:**
- Con el servicio normal, la mediana es de 60 min.
- Con la C3 cortada, sube a 76 min (+16 min de mediana), y ninguna alternativa tiene la accesibilidad confirmada.
