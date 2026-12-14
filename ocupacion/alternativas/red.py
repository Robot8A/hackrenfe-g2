"""Red multimodal del corredor Madrid → Aranjuez para un día concreto · Grupo 2.

Une en una sola red de paradas y viajes con horario:
  cercanias     Renfe Cercanías (snapshot GTFS del agregador del equipo)          horario REAL
  regional      Renfe Media Distancia/Regional (feed AV/LD del agregador)          horario REAL
  metro         CRTM Metro de Madrid (calendario caducado → re-fechado)            horario ESTIMADO
  metro_ligero  CRTM Metro Ligero                                                  horario REAL
  interurbano   CRTM autobuses interurbanos                                        horario REAL
  urbano        CRTM autobuses urbanos de otros municipios (Aranjuez, Pinto…)      horario REAL
EMT (autobús urbano de Madrid capital) se deja fuera: en este corredor el Metro y Cercanías
cubren los enlaces del centro, y su feed (100 MB, por frecuencias) no compensa en la demo.

Fuentes: «Origen de los datos: Renfe Operadora» (CC-BY-4.0) y CRTM (datos.crtm.es, licencia
de uso del CRTM). Los mismos ficheros que carga el backend MOTIS del equipo.
"""
from __future__ import annotations

import io
import os
import pickle
import zipfile
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

# Datos:
#   MOTIS_INPUT (por defecto motis/input/)  <feed>.gtfs.zip: los feeds del CRTM que descarga y limpia
#                                           motis/prepare_gtfs.py (los mismos que carga MOTIS)
#   G2_DATA (por defecto data/ del proyecto):
#     repo-g2/data/renfe-*/static/...       snapshots GTFS de Renfe (rama gtfs-rt-aggregator)
#     ocupacion/                            ocupación e incidencias por día (generar_ocupacion.py)
#     gtfs/<feed>/gtfs.zip                  (opcional) disposición antigua de los feeds del CRTM
RAIZ = Path(__file__).resolve().parent.parent.parent
DATA = Path(os.environ.get("G2_DATA", RAIZ / "data"))
MOTIS_INPUT = Path(os.environ.get("MOTIS_INPUT", RAIZ / "motis" / "input"))
GTFS = DATA / "gtfs"
REPO = DATA / "repo-g2" / "data"
CACHE = Path(os.environ.get("RED_CACHE", DATA / "red"))

# Corredor: centro de Madrid → Aranjuez (lat_min, lon_min, lat_max, lon_max).
BBOX = (39.98, -3.82, 40.47, -3.52)

FEEDS_CRTM = {  # tag: (modo, re-fechar calendario caducado)
    "crtm-metro": ("metro", True),
    "crtm-metro-ligero": ("metro_ligero", False),
    "crtm-interurbanos": ("interurbano", False),
    "crtm-urbanos": ("urbano", False),
}
ETIQUETA_HORARIO = {"metro": "ESTIMADO (calendario del CRTM caducado: patrón 2025-26 re-fechado)"}
DIAS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
ACC = {"1": "accesible", "2": "no accesible"}


@dataclass
class Red:
    fecha: str
    paradas: pd.DataFrame                       # idx, gid, nombre, lat, lon, modo, accesible
    viajes: list[dict] = field(default_factory=list)  # por viaje: paradas[], llegadas[], salidas[], meta
    salidas_por_parada: dict[int, list] = field(default_factory=dict)  # idx → [(salida, viaje, pos)] ordenado
    a_pie: dict[int, list] = field(default_factory=dict)               # idx → [(idx2, metros)]
    avisos: list[str] = field(default_factory=list)                    # datos que faltan ese día


# ----------------------------------------------------------------------------- lectura
def _leer_csv(z: zipfile.ZipFile, nombre: str, **kw) -> pd.DataFrame:
    raw = z.read(nombre)
    try:
        txt = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        txt = raw.decode("latin-1")
    df = pd.read_csv(io.StringIO(txt), dtype=str, keep_default_na=False, **kw)
    df.columns = df.columns.str.strip()
    return df.apply(lambda c: c.str.strip())


def _segundos(s: pd.Series) -> np.ndarray:
    if pd.api.types.is_timedelta64_dtype(s):
        return s.dt.total_seconds().fillna(-1).astype(int).to_numpy()
    if len(s) == 0:  # p. ej. un feed sin viajes ese día dentro del corredor
        return np.full(0, -1)
    p = s.astype(str).str.split(":", expand=True)
    ok = p[0].str.len() > 0
    out = np.full(len(s), -1)
    out[ok.to_numpy()] = (p[0][ok].astype(int) * 3600 + p[1][ok].astype(int) * 60 + p[2][ok].astype(int)).to_numpy()
    return out


def _servicios_activos(cal: pd.DataFrame, cal_d: pd.DataFrame | None, d: date, ignorar_rango=False) -> set[str]:
    hoy = d.strftime("%Y%m%d")
    act = set()
    if cal is not None and len(cal):
        c = cal.copy()
        for col in ("start_date", "end_date"):
            c[col] = c[col].astype(str).str.replace("-", "").str[:8]
        m = c[DIAS[d.weekday()]].astype(str) == "1"
        if not ignorar_rango:
            m &= (c.start_date <= hoy) & (c.end_date >= hoy)
        act = set(c.loc[m, "service_id"].astype(str).str.strip())
    if cal_d is not None and len(cal_d) and not ignorar_rango:
        cd = cal_d.copy()
        cd["date"] = cd["date"].astype(str).str.replace("-", "").str[:8]
        cd = cd[cd.date == hoy]
        act |= set(cd.loc[cd.exception_type.astype(str) == "1", "service_id"].astype(str).str.strip())
        act -= set(cd.loc[cd.exception_type.astype(str) == "2", "service_id"].astype(str).str.strip())
    return act


def _txt(x) -> str:
    """Texto limpio: None/NaN → '' (según la versión de pandas los vacíos llegan como uno u otro)."""
    return "" if x is None or (isinstance(x, float) and x != x) else str(x).strip()


def _en_bbox(lat, lon) -> np.ndarray:
    return (lat >= BBOX[0]) & (lat <= BBOX[2]) & (lon >= BBOX[1]) & (lon <= BBOX[3])


def _snapshot(prov: str, d: date) -> Path:
    base = REPO / prov / "static"
    cands = sorted(p for p in base.iterdir() if p.is_dir() and p.name[:10] <= d.isoformat())
    if not cands:
        raise FileNotFoundError(f"Sin snapshot de {prov} para {d}")
    return cands[-1]


def _feed_renfe(prov: str, modo: str, d: date, solo_madrid: bool) -> tuple:
    s = _snapshot(prov, d)
    rd = lambda n: pd.read_parquet(s / f"{n}.parquet") if (s / f"{n}.parquet").exists() else None
    cal, cal_d = rd("calendar"), rd("calendar_dates")
    act = _servicios_activos(cal, cal_d, d)
    trips, routes = rd("trips"), rd("routes")
    for df in (trips, routes):
        for c in df.columns:
            if df[c].dtype == object:
                df[c] = df[c].astype(str).str.strip()
    trips = trips[trips.service_id.isin(act)]
    if solo_madrid:
        trips = trips[trips.route_id.str[:2] == "10"]
    routes = routes[routes.route_id.isin(trips.route_id)]
    if "route_type" in routes:
        routes = routes[routes.route_type.astype(int) != 3]  # fuera autobuses sustitutorios
        trips = trips[trips.route_id.isin(routes.route_id)]
    st = rd("stop_times")
    st["trip_id"] = st.trip_id.astype(str).str.strip()
    st = st[st.trip_id.isin(trips.trip_id)]
    stops = rd("stops")
    for c in ("stop_id", "stop_name"):
        stops[c] = stops[c].astype(str).str.strip()
    st["stop_id"] = st.stop_id.astype(str).str.strip()
    return modo, "renfe", stops, routes, trips, st, s.name


def _zip_crtm(tag: str) -> Path:
    """Feed del CRTM: primero el de motis/input (prepare_gtfs.py), si no, la disposición antigua."""
    for p in (MOTIS_INPUT / f"{tag}.gtfs.zip", GTFS / tag / "gtfs.zip"):
        if p.exists():
            return p
    raise FileNotFoundError(f"No encuentro el feed {tag}: ejecuta `docker compose run --rm prepare` en motis/ "
                            f"(se busca en {MOTIS_INPUT}/{tag}.gtfs.zip)")


def _feed_crtm(tag: str, modo: str, d: date, refechar: bool) -> tuple:
    z = zipfile.ZipFile(_zip_crtm(tag))
    cal = _leer_csv(z, "calendar.txt") if "calendar.txt" in z.namelist() else None
    cal_d = _leer_csv(z, "calendar_dates.txt") if "calendar_dates.txt" in z.namelist() else None
    act = _servicios_activos(cal, cal_d, d, ignorar_rango=refechar)
    stops = _leer_csv(z, "stops.txt")
    stops = stops[stops.get("location_type", pd.Series("0", index=stops.index)).isin(["", "0"])]
    lat, lon = stops.stop_lat.astype(float).to_numpy(), stops.stop_lon.astype(float).to_numpy()
    stops = stops[_en_bbox(lat, lon)]
    trips = _leer_csv(z, "trips.txt")
    trips = trips[trips.service_id.isin(act)]
    routes = _leer_csv(z, "routes.txt")
    st = _leer_csv(z, "stop_times.txt", usecols=["trip_id", "arrival_time", "departure_time", "stop_id", "stop_sequence"])
    st = st[st.trip_id.isin(trips.trip_id)]
    if "frequencies.txt" in z.namelist():  # expandir «cada N min de … a …» en viajes concretos
        fr = _leer_csv(z, "frequencies.txt")
        fr = fr[fr.trip_id.isin(trips.trip_id)]
        if len(fr):
            st = _expandir_frecuencias(st, fr, trips)
            trips = trips[trips.trip_id.isin(st.trip_id.str.split("#").str[0])]
    fuente = "crtm-bus" if tag in ("crtm-interurbanos", "crtm-urbanos") else tag  # comparten paradas
    return modo, fuente, stops, routes, trips, st, tag


def _expandir_frecuencias(st: pd.DataFrame, fr: pd.DataFrame, trips: pd.DataFrame) -> pd.DataFrame:
    st = st.copy()
    st["arr"] = _segundos(st.arrival_time)
    st["dep"] = _segundos(st.departure_time)
    st["seq"] = st.stop_sequence.astype(int)
    con_frec = set(fr.trip_id)
    fijos = st[~st.trip_id.isin(con_frec)]
    partes = [fijos.drop(columns=["arr", "dep", "seq"])]
    plantillas = {t: g.sort_values("seq") for t, g in st[st.trip_id.isin(con_frec)].groupby("trip_id")}
    for r in fr.itertuples():
        g = plantillas.get(r.trip_id)
        if g is None:
            continue
        t0 = g.dep.iloc[0]
        ini, fin = _segundos(pd.Series([r.start_time]))[0], _segundos(pd.Series([r.end_time]))[0]
        for k, salida in enumerate(range(ini, fin, int(r.headway_secs))):
            off = salida - t0
            partes.append(pd.DataFrame({
                "trip_id": f"{r.trip_id}#{ini}_{k}", "stop_id": g.stop_id.to_numpy(),
                "stop_sequence": g.stop_sequence.to_numpy(),
                "arrival_time": [_hms(x + off) for x in g.arr], "departure_time": [_hms(x + off) for x in g.dep],
            }))
    return pd.concat(partes, ignore_index=True)


def _hms(s: int) -> str:
    return f"{s // 3600:02d}:{s % 3600 // 60:02d}:{s % 60:02d}"


# ----------------------------------------------------------------------------- red
def construir(fecha: str, usar_cache: bool = True) -> Red:
    CACHE.mkdir(parents=True, exist_ok=True)
    cache = CACHE / f"red_{fecha}.pkl"
    if usar_cache and cache.exists():
        return pickle.loads(cache.read_bytes())
    d = date.fromisoformat(fecha)
    avisos = []
    feeds = [_feed_renfe("renfe-cercanias", "cercanias", d, True)]
    try:
        feeds.append(_feed_renfe("renfe-mdldav", "regional", d, False))
    except FileNotFoundError:
        # El agregador empezó a guardar el GTFS de regionales el 10 dic: antes no hay horario.
        avisos.append("Sin horario de trenes regionales para este día: no se incluyen en las alternativas.")
    feeds += [_feed_crtm(tag, modo, d, ref) for tag, (modo, ref) in FEEDS_CRTM.items()]

    filas_paradas, gid2idx, viajes = [], {}, []
    for modo, fuente, stops, routes, trips, st, version in feeds:
        stops = stops.copy()
        stops["lat"], stops["lon"] = stops.stop_lat.astype(float), stops.stop_lon.astype(float)
        stops = stops[_en_bbox(stops.lat.to_numpy(), stops.lon.to_numpy())]
        wb = stops.get("wheelchair_boarding", pd.Series("", index=stops.index)).astype(str).str.replace(".0", "", regex=False)
        for r, w in zip(stops.itertuples(), wb):
            gid = f"{fuente}:{r.stop_id}"
            if gid not in gid2idx:
                gid2idx[gid] = len(filas_paradas)
                filas_paradas.append(dict(gid=gid, stop_id=r.stop_id, nombre=r.stop_name.title() if r.stop_name.isupper() else r.stop_name,
                                          lat=r.lat, lon=r.lon, modo=modo, fuente=fuente, accesible=ACC.get(w, "desconocido")))
        st = st[(fuente + ":" + st.stop_id).isin(gid2idx)].copy()
        st["arr"], st["dep"] = _segundos(st.arrival_time), _segundos(st.departure_time)
        st.loc[st.arr < 0, "arr"] = st.dep; st.loc[st.dep < 0, "dep"] = st.arr
        st["seq"] = st.stop_sequence.astype(int)
        base_trip = st.trip_id.str.split("#").str[0]
        tinfo = trips.drop_duplicates("trip_id").set_index("trip_id")
        rinfo = routes.drop_duplicates("route_id").set_index("route_id")
        for tid, g in st.assign(base=base_trip).sort_values(["trip_id", "seq"]).groupby("trip_id", sort=False):
            if len(g) < 2:
                continue
            b = g.base.iloc[0]
            t = tinfo.loc[b] if b in tinfo.index else None
            rid = t.route_id if t is not None else ""
            rr = rinfo.loc[rid] if rid in rinfo.index else None
            corto = _txt(getattr(rr, "route_short_name", "")) if rr is not None else ""
            largo = _txt(getattr(rr, "route_long_name", "")) if rr is not None else ""
            wa = _txt(getattr(t, "wheelchair_accessible", "")).replace(".0", "") if t is not None else ""
            viajes.append(dict(
                trip_id=tid, base_trip=b, modo=modo, fuente=fuente, route_id=rid,
                linea=(corto or largo or modo).strip(), nombre_linea=largo.strip(),
                destino=_txt(getattr(t, "trip_headsign", "")) if t is not None else "",
                accesible=ACC.get(wa, "desconocido"),
                paradas=np.array([gid2idx[f"{fuente}:{s}"] for s in g.stop_id]),
                llegadas=g.arr.to_numpy(), salidas=g.dep.to_numpy(),
                etiqueta_horario=ETIQUETA_HORARIO.get(modo, "REAL (GTFS publicado)"), version=version,
            ))
    paradas = pd.DataFrame(filas_paradas)
    red = Red(fecha=fecha, paradas=paradas, viajes=viajes, avisos=avisos)
    _indexar(red)
    cache.write_bytes(pickle.dumps(red))
    return red


def _indexar(red: Red, radio_m: float = 400.0) -> None:
    sal = {}
    for vi, v in enumerate(red.viajes):
        for pos in range(len(v["paradas"]) - 1):
            sal.setdefault(int(v["paradas"][pos]), []).append((int(v["salidas"][pos]), vi, pos))
    red.salidas_por_parada = {k: sorted(x) for k, x in sal.items()}
    # Transbordos a pie: paradas a menos de radio_m (rejilla de ~400 m).
    lat, lon = red.paradas.lat.to_numpy(), red.paradas.lon.to_numpy()
    kx, ky = 111_320 * np.cos(np.radians(40.2)), 110_540
    x, y = lon * kx, lat * ky
    celda = {}
    for i, (cx, cy) in enumerate(zip((x // radio_m).astype(int), (y // radio_m).astype(int))):
        celda.setdefault((cx, cy), []).append(i)
    a_pie = {}
    for (cx, cy), idxs in celda.items():
        vecinos = [j for dx in (-1, 0, 1) for dy in (-1, 0, 1) for j in celda.get((cx + dx, cy + dy), [])]
        vj = np.array(vecinos)
        for i in idxs:
            dist = np.hypot(x[vj] - x[i], y[vj] - y[i])
            ok = (dist <= radio_m) & (vj != i)
            a_pie[i] = list(zip(vj[ok].tolist(), dist[ok].round().tolist()))
    red.a_pie = a_pie
