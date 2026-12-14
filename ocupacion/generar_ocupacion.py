#!/usr/bin/env python3
"""Generador de ocupación sintética de Cercanías · Hackathon Renfe Digital 2026 · Grupo 2.

Renfe no publica la ocupación de los trenes. Este script la ESTIMA, viaje a viaje y
parada a parada, combinando solo datos reales y supuestos explícitos:

  REAL      GTFS del día (viajes, paradas, horas, accesibilidad del tren y de la estación),
            TripUpdate del día (retrasos y cancelaciones) y Alert (avisos de ascensores),
            todos capturados por el agregador del equipo (repo hackrenfe-g2).
  REAL/2018 Viajeros que suben y bajan por estación y franja de 30 min (Renfe, 2018).
  SUPUESTO  config/supuestos.toml: capacidades de cada serie, factores por tipo de día,
            reglas de composición y umbrales. Todos editables.

Salida por fecha (Parquet + CSV):
  ocupacion_tren_<fecha>   1 fila por viaje y parada  → etiqueta ESTIMADO
  ocupacion_coche_<fecha>  1 fila por viaje, parada y coche → etiqueta SIMULADO
  informe_<fecha>.json     comprobaciones de plausibilidad

Uso:
  python generar_ocupacion.py --repo ../data/repo-g2 --fechas 2026-12-10
  python generar_ocupacion.py --repo ../data/repo-g2 --fechas 2026-12-07:2026-12-14
"""
from __future__ import annotations

import argparse
import json
import math
import tomllib
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import pandas as pd

AQUI = Path(__file__).resolve().parent
FUENTE = "Origen de los datos: Renfe Operadora (GTFS, GTFS-RT, viajeros 2018). Ocupación estimada por el Grupo 2."
# Códigos de 2018 que cambiaron en el GTFS actual.
REMAP_2018 = {"70001": "70005"}  # Vallecas

STATUS_TEXTO = {
    "EMPTY": "Casi vacío",
    "MANY_SEATS_AVAILABLE": "Muchos asientos libres",
    "FEW_SEATS_AVAILABLE": "Pocos asientos libres",
    "STANDING_ROOM_ONLY": "Solo hay sitio de pie",
    "CRUSHED_STANDING_ROOM_ONLY": "Muy lleno",
    "FULL": "Lleno: puede que no puedas subir",
}
ACCES = {1: "accesible", 2: "no accesible"}  # 0 o vacío → desconocido (principio 4)


# ----------------------------------------------------------------------------- carga
def cargar_config(ruta: Path) -> dict:
    with open(ruta, "rb") as f:
        return tomllib.load(f)


def elegir_snapshot(repo: Path, fecha: date) -> Path:
    """Snapshot GTFS más reciente publicado antes del día y que contiene ese día."""
    base = repo / "data" / "renfe-cercanias" / "static"
    candidatos = sorted(p for p in base.iterdir() if p.is_dir() and p.name[:10] <= fecha.isoformat())
    for snap in reversed(candidatos):
        cal = pd.read_parquet(snap / "calendar.parquet")
        if (cal.start_date.astype(str).str[:10] == fecha.isoformat()).any():
            return snap
    raise FileNotFoundError(f"No hay snapshot GTFS local que cubra {fecha}")


def cargar_gtfs(snap: Path, fecha: date, prefijo: str):
    cal = pd.read_parquet(snap / "calendar.parquet")
    servicios = set(cal.loc[cal.start_date.astype(str).str[:10] == fecha.isoformat(), "service_id"].str.strip())
    routes = pd.read_parquet(snap / "routes.parquet")
    for c in ["route_id", "route_short_name", "route_long_name"]:
        routes[c] = routes[c].astype(str).str.strip()
    routes = routes[routes.route_id.str.startswith(prefijo) & (routes.route_type == 2)]  # fuera autobuses
    trips = pd.read_parquet(snap / "trips.parquet")
    for c in ["route_id", "service_id", "trip_id"]:
        trips[c] = trips[c].astype(str).str.strip()
    trips = trips[trips.service_id.isin(servicios) & trips.route_id.isin(routes.route_id)]
    trips = trips.merge(routes[["route_id", "route_short_name"]], on="route_id")
    st = pd.read_parquet(snap / "stop_times.parquet")
    st["trip_id"] = st.trip_id.astype(str).str.strip()
    st = st[st.trip_id.isin(trips.trip_id)].copy()
    st["stop_id"] = st.stop_id.astype(str).str.strip().str.zfill(5)
    hora = st.departure_time.fillna(st.arrival_time)
    st["min"] = (hora.dt.total_seconds() // 60).astype(int)
    stops = pd.read_parquet(snap / "stops.parquet")
    stops["stop_id"] = stops.stop_id.astype(str).str.strip().str.zfill(5)
    stops["stop_name"] = stops.stop_name.astype(str).str.strip()
    return trips, st.sort_values(["trip_id", "stop_sequence"]), stops


def cargar_demanda_2018(ruta: Path, nucleo: str, estaciones: set[str]):
    v = pd.read_csv(ruta)
    v = v[v.NUCLEO_CERCANIAS == nucleo].copy()
    v["sid"] = v.CODIGO_ESTACION.astype(str).str.zfill(5).replace(REMAP_2018)
    v["slot"] = v.TRAMO_HORARIO.str[:2].astype(int) * 2 + (v.TRAMO_HORARIO.str[3:5] == "30")
    B = {s: np.zeros(48) for s in estaciones}
    A = {s: np.zeros(48) for s in estaciones}
    for r in v.itertuples():
        if r.sid in B:
            B[r.sid][r.slot] += r.VIAJEROS_SUBIDOS
            A[r.sid][r.slot] += r.VIAJEROS_BAJADOS
    # Estaciones sin dato 2018: perfil medio del núcleo escalado al percentil 25 → marcadas.
    con = [s for s in estaciones if B[s].sum() > 0]
    perfil_b = sum(B[s] for s in con); perfil_b /= perfil_b.sum()
    perfil_a = sum(A[s] for s in con); perfil_a /= perfil_a.sum()
    p25 = np.percentile([B[s].sum() for s in con], 25)
    imputadas = set()
    for s in estaciones:
        if B[s].sum() == 0:
            B[s], A[s] = perfil_b * p25, perfil_a * p25
            imputadas.add(s)
    return B, A, imputadas, float(v.VIAJEROS_SUBIDOS.sum())


def cargar_tiempo_real(repo: Path, fecha: date, trip_ids: set[str], cfg: dict):
    """Retraso típico y cancelación por viaje (REAL) + estaciones con aviso de ascensor (REAL)."""
    base = repo / "data" / "provider=renfe-cercanias"
    d = fecha.isoformat()
    retraso, cancelados = {}, set()
    ficheros = sorted((base / "service=TripUpdate" / f"date={d}").glob("*.parquet"))
    if ficheros:
        tu = pd.concat([pd.read_parquet(f, columns=["trip_tripId", "trip_scheduleRelationship", "delay"])
                        for f in ficheros])
        tu = tu[tu.trip_tripId.isin(trip_ids)]
        cancelados = set(tu.loc[tu.trip_scheduleRelationship == "CANCELED", "trip_tripId"])
        ok = tu.delay.between(0, cfg["incidencias"]["retraso_maximo_considerado_s"])
        retraso = tu[ok].groupby("trip_tripId").delay.median().to_dict()
    ascensor = {}
    ficheros = sorted((base / "service=Alert" / f"date={d}").glob("*.parquet"))
    if ficheros:
        al = pd.concat([pd.read_parquet(f) for f in ficheros]).drop_duplicates("entityId")
        for r in al.itertuples():
            textos = " ".join(t["text"] for campo in (r.headerText_translation, r.descriptionText_translation)
                              if campo is not None for t in campo if t.get("text"))
            if "ASCENSOR" not in textos.upper():
                continue
            for e in r.informedEntity if r.informedEntity is not None else []:
                if e.get("stopId"):
                    ascensor[str(e["stopId"]).strip().zfill(5)] = textos[:300]
    return retraso, cancelados, ascensor, bool(ficheros)


# ----------------------------------------------------------------------------- modelo
def tipo_dia(fecha: date, cfg: dict) -> str:
    if fecha.isoformat() in cfg["general"]["fiestas"] or fecha.weekday() == 6:
        return "domingo_festivo"
    return {5: "sabado", 4: "viernes"}.get(fecha.weekday(), "laborable")


def g_distancia(k: np.ndarray) -> np.ndarray:
    """Pocos viajeros hacen una sola parada; la probabilidad crece y se satura con la distancia."""
    return 1 - np.exp(-k / 1.5)


def componer(claves: tuple[str, ...], cfg: dict) -> dict:
    """Une una o más unidades (de la misma serie o de series Civia distintas) en un tren."""
    mods = [cfg["modelos"][k] for k in claves]
    cap_coche, sent_coche, pesos, unidad, pmr = [], [], [], [], []
    for n, m in enumerate(mods, start=1):
        base = len(cap_coche)
        cap_coche += [m["capacidad_total"] / m["coches"]] * m["coches"]
        sent_coche += [m["sentadas"] / m["coches"]] * m["coches"]
        pesos += list(m["pesos_coche"]); unidad += [n] * m["coches"]
        if m["plazas_pmr"]:
            pmr.append(base + m["coche_pmr"])
    nombres = [m["nombre"] for m in mods]
    return dict(
        claves=claves, unidades=len(mods), coches=len(cap_coche),
        nombre=nombres[0] if len(set(nombres)) == 1 and len(mods) == 1 else " + ".join(nombres),
        composicion=" | ".join(m.get("composicion", m["nombre"]) for m in mods),
        longitud_m=round(sum(m.get("longitud_m", 0) for m in mods), 1),
        sentadas=sum(m["sentadas"] for m in mods), capacidad_total=sum(m["capacidad_total"] for m in mods),
        plazas_pmr=sum(m["plazas_pmr"] for m in mods), coches_pmr=pmr,
        cap_coche=np.array(cap_coche), sent_coche=np.array(sent_coche),
        pesos=np.array(pesos) / sum(pesos), unidad=unidad,
    )


def candidatas_civia(cfg: dict) -> list[dict]:
    """Todas las composiciones Civia válidas, de menor a mayor capacidad."""
    from itertools import combinations_with_replacement
    a = cfg["asignacion"]
    out = []
    for n in range(1, a["civia_max_unidades"] + 1):
        for comb in combinations_with_replacement(a["civia_series"], n):
            c = componer(tuple(sorted(comb, key=lambda k: -cfg["modelos"][k]["coches"])), cfg)
            if c["longitud_m"] <= a["longitud_max_m"] and c["plazas_pmr"] > 0:
                out.append(c)
    return sorted(out, key=lambda c: (c["capacidad_total"], c["unidades"]))


def elegir_composicion(linea: str, accesible: int, pico: float, cfg: dict, civias: list[dict]) -> dict:
    """Composición planificada: la más pequeña que lleva la punta media por debajo del umbral."""
    umbral = cfg["umbrales"]["doble_composicion_sobre_total"]
    if accesible == 1:
        return next((c for c in civias if c["capacidad_total"] * umbral >= pico), civias[-1])
    a = cfg["asignacion"]
    clave = a["no_accesible_por_linea"].get(linea, a["no_accesible_por_defecto"])
    m = cfg["modelos"][clave]
    n = int(min(m["max_unidades"], max(1, math.ceil(pico / (umbral * m["capacidad_total"])))))
    return componer((clave,) * n, cfg)


def estado_ocupacion(carga: float, sentadas: float, total: float, u: dict) -> str:
    if carga < u["vacio_sobre_sentadas"] * sentadas:
        return "EMPTY"
    if carga < u["muchos_asientos_sobre_sentadas"] * sentadas:
        return "MANY_SEATS_AVAILABLE"
    if carga < u["pocos_asientos_sobre_sentadas"] * sentadas:
        return "FEW_SEATS_AVAILABLE"
    if carga < u["de_pie_sobre_total"] * total:
        return "STANDING_ROOM_ONLY"
    if carga < u["muy_lleno_sobre_total"] * total:
        return "CRUSHED_STANDING_ROOM_ONLY"
    return "FULL"


def generar(fecha: date, repo: Path, viajeros_csv: Path, salida: Path, cfg: dict) -> dict:
    """Calcula el día con el tiempo real capturado por el agregador y lo escribe en `salida`."""
    df, dc, informe = calcular(fecha, repo, viajeros_csv, cfg)
    salida.mkdir(parents=True, exist_ok=True)
    d = fecha.isoformat()
    df.to_parquet(salida / f"ocupacion_tren_{d}.parquet", index=False)
    df.to_csv(salida / f"ocupacion_tren_{d}.csv", index=False, encoding="utf-8")
    dc.to_parquet(salida / f"ocupacion_coche_{d}.parquet", index=False)
    with open(salida / f"informe_{d}.json", "w", encoding="utf-8") as f:
        json.dump(informe, f, ensure_ascii=False, indent=2, default=str)
    return informe


def calcular(fecha: date, repo: Path, viajeros_csv: Path, cfg: dict, tiempo_real=None):
    """Ocupación de un día en memoria → (por tren y parada, por coche, informe).

    tiempo_real: función opcional trip_ids → (retraso_s por viaje, cancelados, avisos de ascensor,
    hay_rt). Por defecto, el GTFS-RT capturado por el agregador; api/vivo.py pasa el feed EN VIVO.
    """
    g = cfg["general"]
    snap = elegir_snapshot(repo, fecha)
    trips, st, stops = cargar_gtfs(snap, fecha, g["nucleo_prefijo"])
    estaciones = set(st.stop_id)
    B, A, imputadas, total_2018 = cargar_demanda_2018(viajeros_csv, g["nucleo_2018"], estaciones)
    if tiempo_real is None:
        retraso, cancelados, ascensor, hay_rt = cargar_tiempo_real(repo, fecha, set(trips.trip_id), cfg)
    else:
        retraso, cancelados, ascensor, hay_rt = tiempo_real(set(trips.trip_id))
    td = tipo_dia(fecha, cfg)
    fdia = cfg["factor_dia"][td] * g["factor_crecimiento_2018"]
    rng = np.random.default_rng(g["semilla"] + fecha.toordinal())

    tinfo = trips.set_index("trip_id")
    viajes = {}
    for tid, grp in st.groupby("trip_id", sort=False):
        s = grp.stop_id.to_numpy(); m = grp["min"].to_numpy()
        slot = (m // 30) % 48
        n = len(s)
        a = np.array([A[x][h] for x, h in zip(s, slot)]) + 1.0
        k = np.arange(n)[None, :] - np.arange(n)[:, None]
        W = np.where(k > 0, a[None, :] * g_distancia(np.maximum(k, 0)), 0.0)  # W[i,j] i→j
        viajes[tid] = dict(s=s, m=m, slot=slot, seq=grp.stop_sequence.to_numpy(), W=W, Wi=W.sum(1))

    def repartir(peso_viaje: dict[str, float], excluir: set[str]) -> dict[str, np.ndarray]:
        """Reparte las subidas de cada (estación, franja) entre los trenes que salen de ella.

        Peso de cada tren = atractivo de sus destinos aguas abajo × peso_viaje (ruido, retraso).
        La suma por (estación, franja) se conserva: un tren cancelado (excluido) cede sus viajeros
        a los demás trenes de esa estación y franja, de cualquier línea; un retraso solo cambia
        el reparto, no crea viajeros.
        """
        denom = {}
        for tid, v in viajes.items():
            if tid in excluir:
                continue
            for i in range(len(v["s"]) - 1):
                key = (v["s"][i], v["slot"][i])
                denom[key] = denom.get(key, 0.0) + v["Wi"][i] * peso_viaje.get(tid, 1.0)
        out = {}
        for tid, v in viajes.items():
            b = np.zeros(len(v["s"]))
            if tid not in excluir:
                for i in range(len(b) - 1):
                    key = (v["s"][i], v["slot"][i])
                    if denom.get(key):
                        b[i] = B[v["s"][i]][v["slot"][i]] * fdia * v["Wi"][i] * peso_viaje.get(tid, 1.0) / denom[key]
            out[tid] = b
        return out

    def propagar(v, b):
        P = np.divide(v["W"], v["Wi"][:, None], out=np.zeros_like(v["W"]), where=v["Wi"][:, None] > 0)
        bajan = (b[:, None] * P).sum(0)
        return b, bajan, np.cumsum(b) - np.cumsum(bajan)

    # Composición planificada: con la demanda media, sin ruido ni incidencias (Renfe no
    # recompone los trenes en tiempo real cuando hay una incidencia).
    plan = repartir({}, set())
    civias = candidatas_civia(cfg)
    for tid, v in viajes.items():
        r = tinfo.loc[tid]
        v["linea"] = r.route_short_name; v["route_id"] = r.route_id
        v["acc"] = int(r.wheelchair_accessible) if pd.notna(r.wheelchair_accessible) else 0
        v["comp"] = elegir_composicion(v["linea"], v["acc"], propagar(v, plan[tid])[2].max(), cfg, civias)

    # Día real: ruido + retrasos y cancelaciones REALES del TripUpdate.
    inc = cfg["incidencias"]
    por_ruta = {}
    for tid, v in viajes.items():
        por_ruta.setdefault(v["route_id"], []).append((v["m"][0], tid))
    for lst in por_ruta.values():
        lst.sort()
        for idx, (m0, tid) in enumerate(lst):
            prev = lst[idx - 1][0] if idx else None
            viajes[tid]["intervalo"] = (m0 - prev) if prev is not None and m0 > prev else inc["intervalo_por_defecto_min"]
    peso = {}
    for tid, v in viajes.items():
        f = rng.lognormal(0, g["ruido_sigma"])
        v["retraso_s"] = retraso.get(tid)
        v["motivo"] = []
        if v["retraso_s"]:
            # Un tren que pasa tarde recoge a los viajeros que llegan al andén durante el retraso.
            mult = min(1 + (v["retraso_s"] / 60) / max(v["intervalo"], 1), inc["multiplicador_retraso_max"])
            if mult > 1.05:
                v["motivo"].append(f"pasa {round(v['retraso_s'] / 60)} min tarde: recoge más viajeros del andén")
            f *= mult
        peso[tid] = f
    real = repartir(peso, cancelados)
    for tid, v in viajes.items():
        v["b"] = real[tid]
        extra = v["b"].sum() / max(plan[tid].sum(), 1e-9)
        if tid not in cancelados and extra > 1.15 and not v["motivo"]:
            v["motivo"].append("recoge viajeros de trenes cancelados o retrasados")


    # ----------------------------------------------------------------- tablas de salida
    u = cfg["umbrales"]
    nombre = stops.set_index("stop_id").stop_name.to_dict()
    acc_est = stops.set_index("stop_id").wheelchair_boarding.to_dict()
    filas, filas_coche = [], []
    for tid, v in viajes.items():
        comp = v["comp"]
        un, sentadas, total = comp["unidades"], comp["sentadas"], comp["capacidad_total"]
        suben, bajan, carga = propagar(v, v["b"])
        cancel = tid in cancelados
        # Solo se publica la ocupación de las series que la registran (Civia). El resto se simula
        # igualmente para que la demanda se reparta bien, pero su ocupación no sale.
        con_dato = all(k in cfg["general"]["series_con_dato_ocupacion"] for k in comp["claves"])
        publica = con_dato and not cancel
        tren_acc = ACCES.get(v["acc"], "desconocido")
        pesos, cap_coche, coches_pmr = comp["pesos"], comp["cap_coche"], comp["coches_pmr"]
        for i, s in enumerate(v["s"]):
            c = max(float(carga[i]), 0.0)
            est_acc = ACCES.get(int(acc_est.get(s, 0) or 0), "desconocido")
            if s in ascensor and est_acc == "accesible":
                est_acc = "no accesible / sin confirmar"  # principio 4
            if tren_acc == "accesible" and est_acc == "accesible":
                acceso = "accesible"
            elif "no accesible" in (tren_acc, est_acc) or est_acc.startswith("no accesible"):
                acceso = "no accesible"
            else:
                acceso = "desconocido"
            status = estado_ocupacion(c, sentadas, total, u) if publica else None
            texto = (STATUS_TEXTO[status] if publica else "Tren cancelado" if cancel
                     else "Sin dato de ocupación (tren no Civia)")
            # Reparto por coche (SIMULADO): pesos del modelo + variación aleatoria por parada.
            cc = c * rng.dirichlet(pesos * 80)
            exceso = np.clip(cc - cap_coche, 0, None).sum()
            cc = np.minimum(cc, cap_coche)
            if exceso:  # quien no cabe se reparte en los coches con hueco
                hueco = cap_coche - cc; cc += exceso * hueco / hueco.sum() if hueco.sum() else 0
            pmr_ocup = max((cc[k - 1] / cap_coche[k - 1] for k in coches_pmr), default=None)
            if not comp["plazas_pmr"]:
                pmr = "sin espacio PMR (tren no accesible)"
            elif cancel:
                pmr = None
            elif pmr_ocup > u["pmr_dificil_sobre_total_coche"]:
                pmr = "espacio PMR difícil de alcanzar (coche muy lleno)"
            else:
                pmr = "espacio PMR probablemente libre"
            filas.append(dict(
                fecha=fecha.isoformat(), tipo_dia=td, linea=v["linea"], route_id=v["route_id"], trip_id=tid,
                stop_sequence=int(v["seq"][i]), stop_id=s, estacion=nombre.get(s, s),
                hora_programada=f"{v['m'][i] // 60:02d}:{v['m'][i] % 60:02d}",
                cancelado=cancel, retraso_tipico_s=v["retraso_s"],
                con_dato_ocupacion=con_dato,
                suben=round(float(suben[i])) if publica else None,
                bajan=round(float(bajan[i])) if publica else None,
                carga=round(c) if publica else None,
                modelo=comp["nombre"], composicion=comp["composicion"], unidades=un, coches=comp["coches"],
                longitud_m=comp["longitud_m"],
                plazas_sentadas=sentadas, capacidad_total=total,
                ocupacion_pct=round(100 * c / total, 1) if publica else None,
                ocupacion_sentadas_pct=round(100 * c / sentadas, 1) if publica else None,
                occupancy_status=status, ocupacion_texto=texto,
                tren_accesible=tren_acc, estacion_accesible=est_acc, aviso_ascensor=s in ascensor,
                acceso_pmr=acceso, plazas_pmr=comp["plazas_pmr"], estado_espacio_pmr=pmr,
                motivo_ajuste="; ".join(v["motivo"]) or None,
                demanda_estacion_imputada=s in imputadas,
                etiqueta_ocupacion="ESTIMADO" if con_dato else "NO DISPONIBLE", etiqueta_modelo_tren="INFERIDO",
                etiqueta_accesibilidad="REAL", etiqueta_incidencia="REAL" if hay_rt else "SIN DATO",
                fuente=FUENTE, version_gtfs=snap.name,
            ))
            if publica:
                for k, ck in enumerate(cc, start=1):
                    filas_coche.append(dict(
                        fecha=fecha.isoformat(), trip_id=tid, linea=v["linea"], stop_sequence=int(v["seq"][i]),
                        stop_id=s, hora_programada=filas[-1]["hora_programada"], coche=k,
                        unidad=comp["unidad"][k - 1], es_coche_pmr=k in coches_pmr,
                        carga=round(float(ck)), capacidad=round(cap_coche[k - 1]),
                        ocupacion_pct=round(100 * ck / cap_coche[k - 1], 1),
                        occupancy_status=estado_ocupacion(ck, comp["sent_coche"][k - 1], cap_coche[k - 1], u),
                        etiqueta="SIMULADO",
                    ))

    df = pd.DataFrame(filas); dc = pd.DataFrame(filas_coche)
    d = fecha.isoformat()

    vivos = df[df.carga.notna()]
    informe = dict(
        fecha=d, tipo_dia=td, factor_dia=fdia, version_gtfs=snap.name,
        generado_utc=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        viajes=int(df.trip_id.nunique()),
        viajes_civia_con_ocupacion=int(df[df.con_dato_ocupacion].trip_id.nunique()), viajes_cancelados=len(cancelados & viajes.keys()),
        viajes_con_retraso=int(sum(1 for v in viajes.values() if v["retraso_s"])),
        hay_tiempo_real=hay_rt, estaciones=len(estaciones), estaciones_imputadas=sorted(imputadas),
        estaciones_aviso_ascensor=sorted(ascensor.keys() & estaciones),
        subidas_simuladas=int(sum(propagar(v, v["b"])[0].sum() for v in viajes.values())),
        subidas_en_civia=int(df.suben.sum()), subidas_2018_x_factor=round(total_2018 * fdia),
        modelos=df.drop_duplicates("trip_id").modelo.value_counts().to_dict(),
        dobles_composiciones=int((df.drop_duplicates("trip_id").unidades > 1).sum()),
        reparto_status=vivos.occupancy_status.value_counts(normalize=True).round(3).to_dict(),
        pct_paradas_sobre_capacidad=round(100 * (vivos.carga > vivos.capacidad_total).mean(), 2),
        top_cargas=vivos.nlargest(5, "carga")[["linea", "trip_id", "estacion", "hora_programada", "carga",
                                               "capacidad_total", "occupancy_status"]].to_dict("records"),
        punta_por_linea=vivos.groupby("linea").ocupacion_pct.max().to_dict(),
    )
    return df, dc, informe


def rango_fechas(txt: str) -> list[date]:
    if ":" in txt:
        a, b = (date.fromisoformat(x) for x in txt.split(":"))
        return [a + timedelta(days=i) for i in range((b - a).days + 1)]
    return [date.fromisoformat(x) for x in txt.split(",")]


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--repo", type=Path, default=AQUI.parent / "data" / "repo-g2", help="copia local de hackrenfe-g2 (rama gtfs-rt-aggregator)")
    p.add_argument("--viajeros", type=Path, default=AQUI / "fuentes" / "viajeros_franja_2018.csv")
    p.add_argument("--config", type=Path, default=AQUI / "config" / "supuestos.toml")
    p.add_argument("--salida", type=Path, default=AQUI.parent / "data" / "ocupacion")
    p.add_argument("--fechas", required=True, help="AAAA-MM-DD, lista con comas o rango A:B")
    a = p.parse_args()
    cfg = cargar_config(a.config)
    for f in rango_fechas(a.fechas):
        try:
            inf = generar(f, a.repo, a.viajeros, a.salida, cfg)
            print(f"{f}: {inf['viajes']} viajes · {inf['viajes_cancelados']} cancelados · "
                  f"{inf['subidas_simuladas']:,} subidas (2018×factor {inf['subidas_2018_x_factor']:,}) · "
                  f"{inf['pct_paradas_sobre_capacidad']} % paradas sobre capacidad")
        except FileNotFoundError as e:
            print(f"{f}: omitido ({e})")


if __name__ == "__main__":
    main()
