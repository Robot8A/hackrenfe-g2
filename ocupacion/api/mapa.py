"""Mapa en tiempo real de Cercanías Madrid · Grupo 2.

GET /v1/mapa          trenes en circulación (posición, línea, retraso) + estado del feed
GET /v1/mapa/lineas   trazado y color oficial de cada línea (GTFS de Renfe, shapes 10_*) y estaciones

Fuentes (Origen de los datos: Renfe Operadora, CC-BY-4.0):
  - Posiciones: https://gtfsrt.renfe.com/vehicle_positions.json   (REAL, se consulta como mucho cada 20 s)
  - Retrasos:   https://gtfsrt.renfe.com/trip_updates.json        (REAL; Renfe da el retraso de UNA parada)
  - Trazado, colores y estaciones: GTFS estático de Cercanías (snapshot del día) + estaciones.csv

Plan B: si Renfe no responde, se sirve la última respuesta buena guardada en disco, marcada
como instantánea con su hora; nunca se presenta como dato en directo.
"""
from __future__ import annotations

import json
import os
import threading
import time
import urllib.request
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from zoneinfo import ZoneInfo

import pandas as pd
from fastapi import APIRouter

router = APIRouter(prefix="/v1/mapa", tags=["Mapa en tiempo real"])

URL_VP = "https://gtfsrt.renfe.com/vehicle_positions.json"
URL_TU = "https://gtfsrt.renfe.com/trip_updates.json"
CADA_S = 20
OBSOLETO_S = 120
MADRID = ZoneInfo("Europe/Madrid")
BBOX = (39.85, -4.45, 41.0, -2.95)  # núcleo de Madrid (lat_min, lon_min, lat_max, lon_max)

DATA = Path(os.environ.get("G2_DATA", Path(__file__).resolve().parents[2] / "data"))
STATIC = DATA / "repo-g2" / "data" / "renfe-cercanias" / "static"
CACHE = DATA / "mapa"
FUENTE = "Origen de los datos: Renfe Operadora (GTFS-RT de Cercanías)"

_lock = threading.Lock()
_ultimo: dict = {"t": 0.0, "datos": None}


def _get_json(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": "hackathon-renfe-g2/1.0"})
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.loads(r.read().decode("utf-8"))


def _snapshot_dir() -> Path:
    return sorted(p for p in STATIC.iterdir() if p.is_dir())[-1]


@lru_cache(maxsize=1)
def _nombres() -> dict[str, str]:
    """Nombres con tildes desde estaciones.csv (el snapshot parquet los trae con «�»)."""
    p = CACHE / "estaciones.csv"
    if not p.exists():
        return {}
    df = pd.read_csv(p, sep=";", encoding="cp1252", dtype=str)
    df.columns = [c.strip().upper() for c in df.columns]
    cod = next(c for c in df.columns if "CÓDIGO" in c or "CODIGO" in c)
    nom = next(c for c in df.columns if "DESCRIPCI" in c)
    return {str(c).strip().zfill(5): str(n).strip() for c, n in zip(df[cod], df[nom])}


def _nombre(stop_id: str, crudo: str) -> str:
    """Repara las «�» del snapshot con la letra de estaciones.csv (que viene en mayúsculas)."""
    crudo = crudo.strip()
    if "\ufffd" not in crudo:
        return crudo
    ref = _nombres().get(stop_id)
    if ref and len(ref) == len(crudo):
        return "".join(r.lower() if c == "\ufffd" else c for c, r in zip(crudo, ref))
    return ref.title() if ref else crudo.replace("\ufffd", "?")


@lru_cache(maxsize=1)
def lineas_estaticas() -> dict:
    d = _snapshot_dir()
    routes = pd.read_parquet(d / "routes.parquet")
    routes["route_id"] = routes.route_id.astype(str).str.strip()
    routes = routes[routes.route_id.str.startswith("10T")]
    color = {str(r.route_short_name).strip(): "#" + str(r.route_color).strip()
             for r in routes.itertuples()}
    texto = {str(r.route_short_name).strip(): "#" + (str(r.route_text_color).strip() or "FFFFFF")
             for r in routes.itertuples()}
    sh = pd.read_parquet(d / "shapes.parquet")
    sh["shape_id"] = sh.shape_id.astype(str).str.strip()
    sh = sh[sh.shape_id.str.startswith("10_") & ~sh.shape_id.str.endswith("_INV")]
    lineas = []
    for sid, g in sh.sort_values(["shape_id", "shape_pt_sequence"]).groupby("shape_id"):
        linea = sid.removeprefix("10_")
        pts = [[round(float(a), 5), round(float(b), 5)] for a, b in zip(g.shape_pt_lat, g.shape_pt_lon)]
        paso = max(1, len(pts) // 400)  # aligerar: ~400 puntos por línea bastan a escala ciudad
        pts = pts[::paso] + ([pts[-1]] if (len(pts) - 1) % paso else [])
        lineas.append({"linea": linea, "color": color.get(linea, "#333333"),
                       "texto": texto.get(linea, "#FFFFFF"), "puntos": pts})
    stops = pd.read_parquet(d / "stops.parquet")
    stops["stop_id"] = stops.stop_id.astype(str).str.strip().str.zfill(5)
    lat, lon = stops.stop_lat.astype(float), stops.stop_lon.astype(float)
    stops = stops[(lat >= BBOX[0]) & (lat <= BBOX[2]) & (lon >= BBOX[1]) & (lon <= BBOX[3])]
    acc = {"1": "accesible", "2": "no accesible"}
    estaciones = [{"id": s.stop_id, "nombre": _nombre(s.stop_id, str(s.stop_name)),
                   "lat": round(float(s.stop_lat), 5), "lon": round(float(s.stop_lon), 5),
                   "accesibilidad": acc.get(str(s.wheelchair_boarding).strip(), "desconocido")}
                  for s in stops.itertuples()]
    return {"lineas": sorted(lineas, key=lambda x: (len(x["linea"]), x["linea"])),
            "colores": color, "estaciones": estaciones,
            "fuente": f"GTFS de Cercanías de Renfe (snapshot {d.name}) · estaciones.csv",
            "etiqueta": "REAL"}


def _en_madrid(lat: float, lon: float) -> bool:
    return BBOX[0] <= lat <= BBOX[2] and BBOX[1] <= lon <= BBOX[3]


def _construir(vp: dict, tu: dict) -> dict:
    est = lineas_estaticas()
    nombres = {e["id"]: e["nombre"] for e in est["estaciones"]}
    retrasos: dict[str, dict] = {}
    for e in tu.get("entity", []):
        t = e.get("tripUpdate") or {}
        tid = (t.get("trip") or {}).get("tripId")
        if not tid:
            continue
        rel = (t.get("trip") or {}).get("scheduleRelationship", "SCHEDULED")
        stu = (t.get("stopTimeUpdate") or [{}])[0]
        ev = stu.get("arrival") or stu.get("departure") or {}
        retrasos[tid] = {"cancelado": rel == "CANCELED",
                         "retraso_s": int(ev["delay"]) if "delay" in ev else None,
                         "parada_retraso": nombres.get(str(stu.get("stopId", "")).zfill(5))}
    trenes = []
    for e in vp.get("entity", []):
        v = e.get("vehicle") or {}
        pos = v.get("position") or {}
        lat, lon = pos.get("latitude"), pos.get("longitude")
        if lat is None or lon is None or not _en_madrid(float(lat), float(lon)):
            continue
        label = (v.get("vehicle") or {}).get("label", "")
        partes = label.split("-")
        linea = partes[0] if partes else ""
        if linea not in est["colores"]:
            continue  # fuera de las líneas de Madrid (p. ej. regionales)
        via = None
        if "PLATF.(" in label:
            via = label.split("PLATF.(")[1].rstrip(")") or None
        tid = (v.get("trip") or {}).get("tripId", "")
        r = retrasos.get(tid, {})
        rs = r.get("retraso_s")
        trenes.append({
            "id": e.get("id"), "trip_id": tid, "tren": partes[1] if len(partes) > 1 else None,
            "linea": linea, "color": est["colores"][linea],
            "lat": round(float(lat), 5), "lon": round(float(lon), 5),
            "estado": {"INCOMING_AT": "llegando a", "STOPPED_AT": "parado en",
                       "IN_TRANSIT_TO": "en camino a"}.get(v.get("currentStatus", ""), "hacia"),
            "parada": nombres.get(str(v.get("stopId", "")).zfill(5)),
            "via": via,
            "retraso_min": None if rs is None else round(rs / 60),
            "cancelado": bool(r.get("cancelado")),
            "hora_posicion": datetime.fromtimestamp(int(v.get("timestamp", 0)), MADRID).strftime("%H:%M:%S")
            if v.get("timestamp") else None,
        })
    ts = int((vp.get("header") or {}).get("timestamp", 0))
    return {"trenes": sorted(trenes, key=lambda t: (t["linea"], t["tren"] or "")),
            "hora_feed": datetime.fromtimestamp(ts, MADRID).strftime("%H:%M:%S") if ts else None,
            "timestamp_feed": ts, "fuente": FUENTE, "etiqueta": "REAL",
            "nota_retraso": "Retraso que Renfe publica para una parada del recorrido; no es una previsión parada a parada."}


def estado() -> dict:
    with _lock:
        ahora = time.time()
        if _ultimo["datos"] is not None and ahora - _ultimo["t"] < CADA_S:
            return _ultimo["datos"]
        try:
            datos = _construir(_get_json(URL_VP), _get_json(URL_TU))
            datos["modo"] = "directo"
            _ultimo.update(t=ahora, datos=datos)
            CACHE.mkdir(parents=True, exist_ok=True)
            (CACHE / "ultima.json").write_text(json.dumps(datos, ensure_ascii=False), encoding="utf-8")
        except Exception as ex:  # red caída: última respuesta buena, marcada como instantánea
            datos = _ultimo["datos"]
            if datos is None and (CACHE / "ultima.json").exists():
                datos = json.loads((CACHE / "ultima.json").read_text(encoding="utf-8"))
            if datos is None:
                return {"trenes": [], "modo": "sin_datos", "error": str(ex)[:200], "fuente": FUENTE,
                        "etiqueta": "REAL", "hora_feed": None, "timestamp_feed": 0}
            datos = {**datos, "modo": "instantanea", "error": str(ex)[:200]}
        edad = int(datetime.now(timezone.utc).timestamp()) - int(datos.get("timestamp_feed") or 0)
        return {**datos, "edad_s": edad, "obsoleto": edad > OBSOLETO_S}


@router.get("")
def mapa():
    return estado()


@router.get("/lineas")
def lineas():
    return lineas_estaticas()
