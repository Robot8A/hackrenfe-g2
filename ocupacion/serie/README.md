# Serie histórica de ocupación de la C3 (2024–2025)

Dataset para **entrenar y evaluar modelos de predicción de ocupación**: la C3 (Chamartín ⇄ Aranjuez), todos
los trenes y paradas, del 1 de enero de 2024 al 8 de diciembre de 2025.

> **Es un dataset sintético.** Renfe no publica la ocupación de sus trenes. Aquí, el ritmo temporal (cómo
> cambia la demanda día a día y hora a hora) es **real y reciente**. Las cifras de ocupación de cada tren
> son una **estimación** construida sobre ese ritmo. Los modelos entrenados con él validan el método, no
> la precisión frente a la ocupación real. Cuando haya datos de los Civia conectados, se reentrenan
> sin cambiar el código.

## Cómo se genera

```bash
python fuentes_mitma.py --desde 2024-01-01 --hasta 2025-12-08 --salida ../data/mitma --hilos 16   # ~1 h
python serie/generar_serie.py --mitma ../data/mitma --ocupacion ../data/ocupacion --salida ../data/serie   # ~3 min
```

`data/ocupacion` son los días que ya produce `generar_ocupacion.py`: aportan el horario real de la C3 por
tipo de día y el reparto de viajeros entre trenes.

## Qué es real y qué es supuesto

| Componente | Fuente | Etiqueta |
|---|---|---|
| Nivel de demanda de cada día por municipio y sentido | MITMA, estudio de movilidad con big data, 2024–2025 | **REAL** (todos los modos) |
| Desviación horaria de cada día frente a un laborable típico (festivos, puentes, Navidad, verano…) | MITMA | **REAL** |
| Festivos y puentes | Detectados en los datos del MITMA cuando un laborable cae a nivel de domingo, más los nacionales y autonómicos | **REAL** |
| Horario: trenes, paradas y horas por tipo de día | GTFS de Renfe Cercanías (C3, diciembre de 2026) | **REAL** |
| Forma de la punta del tren y reparto entre estaciones de un mismo municipio | Renfe, viajeros por estación y franja horaria, 2018 | ESTIMADO |
| Nivel absoluto | 2018 × 0,966 (CRTM, informe anual 2024: 196,8 M frente a unos 203,8 M en 2019; se supone 2018 ≈ 2019) | ESTIMADO |
| Composición de cada servicio | La Civia más pequeña que deja la punta media por debajo del 85 % de su capacidad (como el generador actual) | INFERIDO |
| Sesgo propio de cada tren (σ = 10 %) y variación diaria (σ = 6 %) | Supuesto | SIMULADO |
| Cancelaciones y retrasos | Frecuencia **real** de la C3 en diciembre de 2026 (0,15 % de cancelaciones; 20 % con retraso), eventos sorteados | SIMULADO |
| Reparto por coche, sentados y de pie | Pesos por coche del modelo Civia | SIMULADO |
| Bicicletas, sillas de ruedas (solo en el coche de piso bajo) y carritos | Tasas del dataset C3 de Pablo, con más bicis en fin de semana y más carritos al mediodía; máximo 2 por coche | SIMULADO |

**Por qué queda algo de 2018:** el MITMA cuenta los viajes de **todos los modos** (coche, autobús…), con
un reparto horario mucho más plano que el del tren. Al usarlo tal cual, se pasaba gente de la punta al
valle y los trenes del valle salían al 200 %. No hay ningún dato abierto reciente de viajeros de tren
por hora y estación, así que la forma de la punta sale de 2018. Todo lo que cambia con el tiempo (nivel
de cada día y desviaciones por hora) sale de 2024–2025.

**Cambio de metodología del MITMA (1 de julio de 2025):** cada periodo se normaliza frente a sus propios
laborables típicos. Así un salto de metodología no se confunde con un cambio de demanda.

## Ficheros (`data/serie/`)

| Fichero | Contenido |
|---|---|
| `c3_serie_ocupacion.parquet` | Una fila por (fecha, servicio, parada): suben, bajan, carga, capacidad, `ocupacion_pct`, `occupancy_status` (GTFS-RT), `nivel_sbb` (1–3), incidencia simulada y calendario |
| `c3_serie_coches.parquet` | Una fila por (fecha, servicio, parada, coche), desde septiembre de 2025: carga, personas sentadas y de pie, bicicletas, sillas de ruedas y carritos |
| `calendario.parquet` | Tipo de día, festivos (conocidos y detectados) y periodo de metodología del MITMA |
| `mitma_intensidades.parquet` | Viajes del MITMA por (fecha, municipio, sentido, hora) |
| `informe_serie.json` | Resumen, composiciones y comprobaciones |

`servicio` = `sentido_HHMM_origen-destino` (los `trip_id` de Renfe cambian cada día).

## Fuentes

- **MITMA, estudio de movilidad con big data:** https://movilidad-opendata.mitma.es (`estudios_basicos/por-municipios/viajes`). Licencia de datos abiertos del MITMA.
- **CRTM, Informe anual 2024:** https://www.crtm.es/media/1qwej5kz/crtm-memoria2024-def.pdf
- **Renfe Operadora:** GTFS de Cercanías y viajeros por estación y franja de 2018 (data.renfe.com, CC-BY-4.0).
- **Dataset de Pablo** (antigua rama `modelos-y-datos`): tasas de bicicletas, sillas de ruedas y carritos, y el detalle de sentados y de pie por coche.
