"""Ocupación estimada publicada como GTFS-Realtime estándar · Grupo 2.

Renfe publica sus feeds GTFS-RT (gtfsrt.renfe.com) con retrasos, cancelaciones y avisos, pero
sin ocupación. Estos feeds añaden SOLO la ocupación, con los campos estándar de la
especificación y los mismos `trip_id` y `start_date` que el GTFS y el GTFS-RT de Renfe. Así,
cualquier consumidor GTFS-RT puede cruzarlos con los oficiales sin código a medida:

  /gtfs-rt/vehicle_positions.pb   VehiclePosition por tren en circulación:
                                  occupancy_status, occupancy_percentage y
                                  multi_carriage_details (ocupación coche a coche; el coche
                                  con espacio PMR va marcado en `label`).
  /gtfs-rt/trip_updates.pb        TripUpdate por tren que sale en las próximas horas:
                                  StopTimeUpdate.departure_occupancy_status en cada parada.
                                  schedule_relationship = NO_DATA: estos feeds no dan horas;
                                  los retrasos REALES siguen viniendo del feed de Renfe.

Hoy, la ocupación se recalcula cada 30 s con el GTFS-RT EN VIVO de Renfe (api/vivo.py): las
cancelaciones y retrasos reales mueven a los viajeros entre trenes. Otros días, ficheros.

Parámetros comunes: `t` (hora local de Madrid, ISO, p. ej. 2026-12-11T16:00) para reproducir
un día pasado en la demo (por defecto, ahora), y `formato=json` para depurar.

Trenes sin dato (no Civia): occupancy_status = NO_DATA_AVAILABLE, como manda la especificación.
Los cancelados no salen en vehicle_positions (no circulan) y en trip_updates no llevan
ocupación: la cancelación la publica Renfe.

ETIQUETADO. GTFS-RT no tiene un campo para decir que un dato es estimado, así que se indica en
FeedHeader.feed_version, en las cabeceras HTTP X-G2-* y en la documentación. Ocupación del tren:
ESTIMADO. Reparto por coche: SIMULADO. Serie del tren (VehicleDescriptor.label): INFERIDO.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta
from functools import lru_cache

import pandas as pd
from fastapi import APIRouter, HTTPException, Query, Response
from google.protobuf.json_format import MessageToDict
from google.transit import gtfs_realtime_pb2 as rt

router = APIRouter(prefix="/gtfs-rt", tags=["GTFS-RT (estándar)"])

OS = rt.VehiclePosition.OccupancyStatus
ETIQUETAS = {"X-G2-Ocupacion": "ESTIMADO", "X-G2-Reparto-Coches": "SIMULADO", "X-G2-Modelo-Tren": "INFERIDO",
             "X-G2-Aviso": "Estimacion del Grupo 2: Renfe no publica la ocupacion real"}


def _a():
    from . import app as A  # import diferido: app.py incluye este router al final
    return A


def _hora_local(t: str | None) -> datetime:
    A = _a()
    if not t:
        return datetime.now(A.MADRID)
    d = datetime.fromisoformat(t)
    return d.replace(tzinfo=A.MADRID) if d.tzinfo is None else d.astimezone(A.MADRID)


def _min(hhmm: str) -> int:
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


def _viajes(fecha: str) -> dict[str, pd.DataFrame]:
    return _viajes_v(fecha, _a().vivo.version(fecha))


def _coches(fecha: str) -> dict[tuple[str, int], pd.DataFrame]:
    return _coches_v(fecha, _a().vivo.version(fecha))


@lru_cache(maxsize=12)
def _viajes_v(fecha: str, version: int) -> dict[str, pd.DataFrame]:
    """Viajes del día, ordenados por parada, con minutos desde medianoche (pueden pasar de 1440)."""
    try:
        d = _a().tren(fecha)
    except HTTPException:
        return {}
    d = d.assign(min_prog=d.hora_programada.map(_min),
                 retraso_min=(d.retraso_tipico_s.fillna(0) / 60).round().astype(int))
    return {tid: g.sort_values("stop_sequence").reset_index(drop=True) for tid, g in d.groupby("trip_id")}


@lru_cache(maxsize=12)
def _coches_v(fecha: str, version: int) -> dict[tuple[str, int], pd.DataFrame]:
    c = _a().coche(fecha)
    return {} if c.empty else {k: g.sort_values("coche") for k, g in c.groupby(["trip_id", "stop_sequence"])}


def _dias(ahora: datetime) -> list[tuple[str, int]]:
    """(fecha de servicio, minuto de ese día): hoy, y ayer con +1440 para los trenes de pasada la medianoche."""
    m = ahora.hour * 60 + ahora.minute
    hoy = ahora.date()
    return [(hoy.isoformat(), m), ((hoy - timedelta(days=1)).isoformat(), m + 1440)]


def _cabecera(feed: rt.FeedMessage, ahora: datetime, fechas: list[str]) -> None:
    A = _a()
    versiones = sorted({A.informe(f).get("version_gtfs") for f in fechas if A.informe(f)})
    feed.header.gtfs_realtime_version = "2.0"
    feed.header.incrementality = rt.FeedHeader.FULL_DATASET
    feed.header.timestamp = int(ahora.timestamp())
    feed.header.feed_version = ("G2 ocupacion=ESTIMADO coches=SIMULADO serie=INFERIDO; gtfs="
                                + ",".join(v for v in versiones if v))


def _trip(td: rt.TripDescriptor, fecha: str, f0: pd.Series) -> None:
    td.trip_id = f0.trip_id
    td.route_id = f0.route_id
    td.start_date = date.fromisoformat(fecha).strftime("%Y%m%d")
    td.start_time = f"{f0.min_prog // 60:02d}:{f0.min_prog % 60:02d}:00"
    td.schedule_relationship = rt.TripDescriptor.SCHEDULED


def _status(fila: pd.Series) -> int:
    return OS.Value(fila.occupancy_status) if isinstance(fila.occupancy_status, str) else OS.NO_DATA_AVAILABLE


def _salida(feed: rt.FeedMessage, formato: str) -> Response:
    if formato == "json":
        import json
        cuerpo = json.dumps(MessageToDict(feed, preserving_proto_field_name=True), ensure_ascii=False, indent=1)
        return Response(cuerpo, media_type="application/json", headers=ETIQUETAS)
    return Response(feed.SerializeToString(), media_type="application/x-protobuf", headers=ETIQUETAS)


def feed_vehicle_positions(ahora: datetime) -> rt.FeedMessage:
    feed = rt.FeedMessage()
    dias = _dias(ahora)
    _cabecera(feed, ahora, [f for f, _ in dias])
    ts = int(ahora.timestamp())
    for fecha, m in dias:
        coches = _coches(fecha)
        for tid, v in _viajes(fecha).items():
            f0 = v.iloc[0]
            if f0.cancelado:
                continue
            t = v.min_prog.to_numpy() + int(f0.retraso_min)  # hora prevista con el retraso típico REAL
            if not (t[0] <= m <= t[-1]):
                continue
            i = int((t <= m).sum()) - 1          # última parada alcanzada
            parado = t[i] == m or i == len(v) - 1
            fila = v.iloc[i]                     # carga al salir de esa parada
            e = feed.entity.add()
            e.id = f"{fecha}_{tid}"
            vp = e.vehicle
            _trip(vp.trip, fecha, f0)
            vp.vehicle.id = f"{fecha}_{tid}"
            vp.vehicle.label = str(fila.modelo)  # serie INFERIDA: los feeds no identifican la unidad
            nxt = v.iloc[i if parado else i + 1]
            vp.current_status = (rt.VehiclePosition.STOPPED_AT if parado else rt.VehiclePosition.IN_TRANSIT_TO)
            vp.stop_id = nxt.stop_id
            vp.current_stop_sequence = int(nxt.stop_sequence)
            vp.timestamp = ts
            vp.occupancy_status = _status(fila)
            if pd.notna(fila.ocupacion_pct):
                vp.occupancy_percentage = int(round(fila.ocupacion_pct))
                for c in coches.get((tid, int(fila.stop_sequence)), pd.DataFrame()).itertuples():
                    cd = vp.multi_carriage_details.add()
                    cd.id = f"{tid}_{c.coche}"
                    cd.label = f"Coche {c.coche}" + (" · espacio PMR" if c.es_coche_pmr else "")
                    cd.carriage_sequence = int(c.coche)
                    cd.occupancy_status = OS.Value(c.occupancy_status)
                    cd.occupancy_percentage = int(round(c.ocupacion_pct))
    return feed


def feed_trip_updates(ahora: datetime, horas: float) -> rt.FeedMessage:
    feed = rt.FeedMessage()
    dias = _dias(ahora)
    _cabecera(feed, ahora, [f for f, _ in dias])
    ts = int(ahora.timestamp())
    for fecha, m in dias:
        for tid, v in _viajes(fecha).items():
            f0 = v.iloc[0]
            if f0.cancelado:
                continue
            t = v.min_prog.to_numpy() + int(f0.retraso_min)
            if t[-1] < m or t[0] > m + horas * 60:
                continue
            e = feed.entity.add()
            e.id = f"{fecha}_{tid}"
            tu = e.trip_update
            _trip(tu.trip, fecha, f0)
            tu.timestamp = ts
            for k, fila in enumerate(v.itertuples()):
                if t[k] < m or k == len(v) - 1:  # paradas ya pasadas y la final (no hay salida)
                    continue
                s = tu.stop_time_update.add()
                s.stop_sequence = int(fila.stop_sequence)
                s.stop_id = fila.stop_id
                s.schedule_relationship = rt.TripUpdate.StopTimeUpdate.NO_DATA
                s.departure_occupancy_status = _status(v.iloc[k])
            if not tu.stop_time_update:
                del feed.entity[-1]
    return feed


@router.get("/vehicle_positions.pb", summary="VehiclePosition con ocupación por tren y por coche")
def vehicle_positions(t: str | None = Query(None, description="Hora local de Madrid (ISO). Por defecto, ahora"),
                      formato: str = Query("pb", pattern="^(pb|json)$")):
    return _salida(feed_vehicle_positions(_hora_local(t)), formato)


@router.get("/trip_updates.pb", summary="TripUpdate con departure_occupancy_status por parada")
def trip_updates(t: str | None = Query(None, description="Hora local de Madrid (ISO). Por defecto, ahora"),
                 horas: float = Query(2, ge=0, le=24, description="Trenes que salen en las próximas N horas"),
                 formato: str = Query("pb", pattern="^(pb|json)$")):
    return _salida(feed_trip_updates(_hora_local(t), horas), formato)
