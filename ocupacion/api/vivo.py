"""Ocupación de HOY recalculada con el GTFS-RT EN VIVO de Renfe · Grupo 2.

Cada OCUPACION_VIVO_INTERVALO segundos (30 por defecto) un hilo descarga los feeds oficiales
(trip_updates.pb y alerts.pb de gtfsrt.renfe.com, los mismos que lee MOTIS) y vuelve a calcular
la ocupación del día con generar_ocupacion.calcular():

  cancelaciones  las capturadas hoy por el agregador + las que publica ahora el feed (unión)
  retrasos       el último que publica el feed; si no, la mediana capturada hoy
  ascensores     avisos del feed en vivo + los capturados hoy

Así, cuando Renfe cancela o retrasa un tren, sus viajeros pasan a los trenes siguientes en
menos de un minuto, y la API (/v1/plan, /v1/salidas, /v1/escenario, /gtfs-rt/*.pb) lo refleja.
La ocupación sigue siendo ESTIMADA: lo que es REAL y en vivo son las incidencias que la mueven.

Los días que no son hoy se siguen sirviendo desde los ficheros de ocupacion-datos.
OCUPACION_VIVO=0 lo desactiva.
"""
from __future__ import annotations

import logging
import os
import sys
import threading
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx
import pandas as pd
from google.transit import gtfs_realtime_pb2 as rt

AQUI = Path(__file__).resolve().parent.parent          # carpeta ocupacion/
sys.path.insert(0, str(AQUI))
import generar_ocupacion as G  # noqa: E402

log = logging.getLogger("ocupacion.vivo")
MADRID = ZoneInfo("Europe/Madrid")
ACTIVO = os.environ.get("OCUPACION_VIVO", "1") != "0"
INTERVALO = max(10, int(os.environ.get("OCUPACION_VIVO_INTERVALO", "30")))
URL_TU = os.environ.get("RENFE_TRIP_UPDATES", "https://gtfsrt.renfe.com/trip_updates.pb")
URL_AL = os.environ.get("RENFE_ALERTS", "https://gtfsrt.renfe.com/alerts.pb")
G2_DATA = Path(os.environ.get("G2_DATA", AQUI.parent / "data"))
REPO = Path(os.environ.get("REPO_G2", G2_DATA / "repo-g2"))
VIAJEROS = AQUI / "fuentes" / "viajeros_franja_2018.csv"
CONFIG = AQUI / "config" / "supuestos.toml"


@dataclass
class Estado:
    fecha: str | None = None
    tren: pd.DataFrame | None = None
    coche: pd.DataFrame | None = None
    informe: dict = field(default_factory=dict)
    version: int = 0
    ultimo_ok_utc: str | None = None
    ultimo_error: str | None = None
    ciclos: int = 0


ESTADO = Estado()
_hilo: threading.Thread | None = None


# ----------------------------------------------------------------------------- feeds
def _feed(url: str) -> rt.FeedMessage:
    r = httpx.get(url, timeout=15, follow_redirects=True)
    r.raise_for_status()
    f = rt.FeedMessage()
    f.ParseFromString(r.content)
    return f


def _textos(alert: rt.Alert) -> str:
    return " ".join(t.text for campo in (alert.header_text, alert.description_text)
                    for t in campo.translation if t.text)


def tiempo_real_vivo(repo: Path, fecha, tu: rt.FeedMessage, al: rt.FeedMessage | None, cfg: dict):
    """Función trip_ids → (retraso, cancelados, ascensor, hay_rt) para generar_ocupacion.calcular."""
    max_s = cfg["incidencias"]["retraso_maximo_considerado_s"]

    def fn(trip_ids: set[str]):
        try:  # lo capturado hoy por el agregador (horas ya pasadas)
            retraso, cancelados, ascensor, _ = G.cargar_tiempo_real(repo, fecha, trip_ids, cfg)
        except FileNotFoundError:
            retraso, cancelados, ascensor = {}, set(), {}
        retraso, cancelados = dict(retraso), set(cancelados)
        for e in tu.entity:
            if not e.HasField("trip_update"):
                continue
            u = e.trip_update
            tid = u.trip.trip_id.strip()
            if tid not in trip_ids:
                continue
            if u.trip.schedule_relationship == rt.TripDescriptor.CANCELED:
                cancelados.add(tid)
            elif u.HasField("delay") and 0 <= u.delay <= max_s:
                retraso[tid] = float(u.delay)
        if al is not None:
            for e in al.entity:
                if not e.HasField("alert"):
                    continue
                txt = _textos(e.alert)
                if "ASCENSOR" in txt.upper():
                    for ie in e.alert.informed_entity:
                        if ie.stop_id:
                            ascensor[ie.stop_id.strip().zfill(5)] = txt[:300]
        return retraso, cancelados, ascensor, True

    return fn


# ----------------------------------------------------------------------------- ciclo
def actualizar() -> None:
    hoy = datetime.now(MADRID).date()
    tu = _feed(URL_TU)
    try:
        al = _feed(URL_AL)
    except Exception as e:  # sin avisos se puede seguir; sin trip_updates, no
        log.warning("alerts.pb no disponible: %s", e)
        al = None
    cfg = G.cargar_config(CONFIG)
    df, dc, inf = G.calcular(hoy, REPO, VIAJEROS, cfg, tiempo_real=tiempo_real_vivo(REPO, hoy, tu, al, cfg))
    df["etiqueta_incidencia"] = "REAL (GTFS-RT en vivo)"
    ahora = datetime.now(timezone.utc).isoformat(timespec="seconds")
    inf.update(
        tiempo_real="EN VIVO", feed_trip_updates=URL_TU,
        feed_timestamp_utc=datetime.fromtimestamp(tu.header.timestamp, timezone.utc).isoformat(timespec="seconds"),
        recalculado_utc=ahora, intervalo_s=INTERVALO,
    )
    nuevo = Estado(fecha=hoy.isoformat(), tren=df, coche=dc, informe=inf, version=ESTADO.version + 1,
                   ultimo_ok_utc=ahora, ultimo_error=None, ciclos=ESTADO.ciclos + 1)
    globals()["ESTADO"] = nuevo  # cambio atómico de referencia: los lectores ven el estado viejo o el nuevo


def _bucle() -> None:
    while True:
        t0 = time.monotonic()
        try:
            actualizar()
            log.info("ocupación en vivo recalculada: %s cancelados, %.1f s",
                     ESTADO.informe.get("viajes_cancelados"), time.monotonic() - t0)
        except Exception as e:  # se sigue sirviendo el último cálculo bueno (o los ficheros)
            ESTADO.ultimo_error = f"{datetime.now(timezone.utc).isoformat(timespec='seconds')}: {e!r}"[:500]
            ESTADO.ciclos += 1
            log.warning("ocupación en vivo: %s", e)
        time.sleep(max(1.0, INTERVALO - (time.monotonic() - t0)))


def arrancar() -> None:
    global _hilo
    if ACTIVO and _hilo is None:
        _hilo = threading.Thread(target=_bucle, name="ocupacion-vivo", daemon=True)
        _hilo.start()


# ----------------------------------------------------------------------------- lectura
def vigente(fecha: str) -> Estado | None:
    """El cálculo en vivo si es de esa fecha y sigue siendo de hoy; si no, None (→ ficheros)."""
    e = ESTADO
    if e.tren is None or e.fecha != fecha or fecha != datetime.now(MADRID).date().isoformat():
        return None
    return e


def version(fecha: str) -> int:
    e = vigente(fecha)
    return e.version if e else 0


def resumen() -> dict:
    e = ESTADO
    return dict(activo=ACTIVO, fecha=e.fecha, intervalo_s=INTERVALO, feed_trip_updates=URL_TU,
                ultimo_recalculo_utc=e.ultimo_ok_utc, feed_timestamp_utc=e.informe.get("feed_timestamp_utc"),
                viajes_cancelados=e.informe.get("viajes_cancelados"),
                viajes_con_retraso=e.informe.get("viajes_con_retraso"),
                ciclos=e.ciclos, ultimo_error=e.ultimo_error,
                etiquetas=dict(incidencias="REAL (GTFS-RT en vivo)", ocupacion="ESTIMADO"))
