"""Planificador multimodal ante incidencias · Dijkstra dependiente del tiempo · Grupo 2.

Grafo: cada parada es un nodo. Dos tipos de arista:
  • viaje: subir a un tren/bus/metro que sale de la parada después de la hora a la que llegas
    (más un margen de transbordo) y bajar en cualquier parada posterior a su hora de llegada;
  • a pie: paradas a menos de 400 m, a 1,25 m/s (0,8 m/s con perfil silla de ruedas) × 1,3 de rodeo.
Dijkstra ordena por coste = hora de llegada + penalización por transbordo. Como en un horario
el tren que sale antes llega antes (FIFO), de cada línea y sentido solo se mira el primer viaje
que se puede coger: así la búsqueda en todo el corredor tarda menos de un segundo.

Incidencias: cancelaciones y retrasos REALES de Cercanías (GTFS-RT capturado; un único retraso
por viaje, como lo publica Renfe) y, opcionalmente, un corte de línea SIMULADO para la demo.
"""
from __future__ import annotations

import argparse
import heapq
import json
from bisect import bisect_left
from pathlib import Path

import numpy as np
import pandas as pd

from .red import DATA, Red, construir

VEL = {"estandar": 1.25, "silla": 0.8}       # m/s
RODEO = 1.3
MARGEN_SUBIDA = 60                           # s para subir desde la calle o tras caminar
MARGEN_TRANSBORDO = 180                      # s para cambiar de vehículo en la misma parada
# Taxi (ESTIMADO): tarifas del Área de Prestación Conjunta de Madrid vigentes desde el 1-1-2025
# (BOCM 18-12-2024). T1 laborables 7-21 h; T2 noches, sábados, domingos y festivos.
TAXI_TARIFA = {"T1": (2.55, 1.35), "T2": (3.20, 1.50)}
TAXI_ESPERA = 5 * 60                         # s hasta que llega o se encuentra un taxi (supuesto)
TAXI_RODEO = 1.25                            # distancia por carretera ≈ línea recta × 1,25
TAXI_MAX_ENLACE_M = 25_000                   # taxi + tren: el taxi solo para tramos de hasta 25 km
TAXI_PENAL_EURO = 20                         # s de coste por € en la búsqueda (para no abusar del taxi)
FUENTE_TAXI = ("Taxi ESTIMADO: distancia en línea recta × 1,25, velocidad media sin tráfico en tiempo "
               "real y tarifa del Área de Prestación Conjunta de Madrid (BOCM 18-12-2024). Orientativo.")
VENTANA = 2 * 3600                           # no se esperan más de 2 h a un vehículo
MAX_RETRASO = 90 * 60                        # retraso máximo que se tiene en cuenta al buscar salidas
FUENTE = ("Horarios: Renfe Operadora (CC-BY-4.0) y CRTM (licencia de uso del CRTM). "
          "Incidencias: GTFS-RT de Renfe capturado por el equipo.")


def hhmm(s: float) -> str:
    s = int(round(s))
    return f"{s // 3600 % 24:02d}:{s % 3600 // 60:02d}"


def a_seg(h: str) -> int:
    p = list(map(int, h.split(":")))
    return p[0] * 3600 + p[1] * 60 + (p[2] if len(p) > 2 else 0)


# ----------------------------------------------------------------------------- incidencias
def incidencias_reales(fecha: str) -> dict:
    """trip_id → {'cancelado': bool, 'retraso_s': int} de Cercanías Madrid (dataset de ocupación)."""
    import os
    f = Path(os.environ.get("OCUPACION_DATA", DATA / "ocupacion")) / f"ocupacion_tren_{fecha}.parquet"
    if not f.exists():
        return {}
    d = pd.read_parquet(f, columns=["trip_id", "cancelado", "retraso_tipico_s"]).drop_duplicates("trip_id")
    return {r.trip_id: {"cancelado": bool(r.cancelado),
                        "retraso_s": int(r.retraso_tipico_s) if pd.notna(r.retraso_tipico_s) else 0}
            for r in d.itertuples()}


def aplicar_corte(red: Red, inc: dict, linea: str, desde: str, hasta: str,
                  tramo: tuple[str, str] | None = None) -> int:
    """Corte SIMULADO de `linea` entre las horas desde y hasta.

    Sin `tramo`: no circula ningún tren de la línea (se cancelan).
    Con `tramo` = (estación A, estación B): «circulación interrumpida entre A y B», como lo publica
    Renfe. Los trenes siguen circulando a ambos lados del corte, pero ninguno cruza de A a B: el
    planificador busca cómo salvar ese tramo (autobús, Metro, otra línea o taxi).
    """
    a, b, n = a_seg(desde), a_seg(hasta), 0
    na, nb = (nodo(red, tramo[0]), nodo(red, tramo[1])) if tramo else (None, None)
    for v in red.viajes:
        if not (v["modo"] == "cercanias" and v["linea"] == linea and v["salidas"][0] <= b and v["llegadas"][-1] >= a):
            continue
        previo = inc.get(v["trip_id"], {"cancelado": False, "retraso_s": 0})
        if tramo is None:
            inc[v["trip_id"]] = {**previo, "cancelado": True, "simulado": True}
            n += 1
            continue
        par = list(map(int, v["paradas"]))
        if na in par and nb in par:
            lo, hi = sorted((par.index(na), par.index(nb)))
            inc[v["trip_id"]] = {**previo, "corte": (lo, hi), "simulado": True}
            n += 1
    return n


# ----------------------------------------------------------------------------- taxi
def _dist_m(lat1, lon1, lat2, lon2):
    r = 6_371_000
    p1, p2 = np.radians(lat1), np.radians(lat2)
    dp, dl = p2 - p1, np.radians(np.asarray(lon2) - lon1)
    h = np.sin(dp / 2) ** 2 + np.cos(p1) * np.cos(p2) * np.sin(dl / 2) ** 2
    return 2 * r * np.arcsin(np.sqrt(h))


def taxi_estimacion(metros_recta: float, salida: int, fecha: str) -> dict:
    """Tiempo y precio ORIENTATIVOS de un taxi. Sin tráfico en tiempo real: velocidad media por franja."""
    km = metros_recta * TAXI_RODEO / 1000
    from datetime import date as _d
    dow = _d.fromisoformat(fecha).weekday()
    h = salida / 3600 % 24
    punta = dow < 5 and (7 <= h < 10 or 17 <= h < 20)
    # primeros 5 km por ciudad (≈ 22 km/h), el resto por autovía (≈ 75 km/h); en punta, +30 %
    minutos = (min(km, 5) / 22 + max(km - 5, 0) / 75) * 60 * (1.3 if punta else 1.0)
    tarifa = "T1" if dow < 5 and 7 <= h < 21 else "T2"
    base, por_km = TAXI_TARIFA[tarifa]
    euros = base + por_km * km
    return dict(km=round(km, 1), minutos=round(minutos), euros_min=round(euros * 0.9), euros_max=round(euros * 1.15),
                tarifa=tarifa, hora_punta=punta, segundos=minutos * 60)


# ----------------------------------------------------------------------------- búsqueda
def cerca(red: Red, idx: int, radio: float = 400) -> list[tuple[int, float]]:
    return [(idx, 0.0)] + [(j, d) for j, d in red.a_pie.get(idx, []) if d <= radio]


def dijkstra(red: Red, origen: int, destino: int, salida: int, inc: dict, perfil: str = "estandar",
             excluir_modos: set[str] = frozenset(), penal_transbordo: int = 300,
             max_transbordos: int = 3, ventana: int = VENTANA, excluir_lineas: set = frozenset(),
             taxi_inicial: bool = False, fecha: str | None = None, solo_directo: bool = False) -> dict | None:
    vel = VEL[perfil]
    acc = red.paradas.accesible.to_numpy()
    n = len(red.paradas)
    DEST = n
    coste = np.full(n + 1, np.inf)
    lab = {}  # nodo → (hora, transbordos, pred, coste extra)
    heap = []

    def relajar(v, hora, tr, pred, ex=0.0, penal=penal_transbordo):
        c = hora + penal * tr + ex
        if c < coste[v]:
            coste[v] = c
            lab[v] = (hora, tr, pred, ex)
            heapq.heappush(heap, (c, v))

    objetivos = dict(cerca(red, destino))
    if not taxi_inicial:
        for j, d in cerca(red, origen):
            relajar(j, salida + d * RODEO / vel, 0, ("inicio", None, d))
    else:
        # taxi + tren: un taxi lleva hasta una estación de tren (≤ 25 km) donde se sigue en tren
        P = red.paradas
        o_lat, o_lon = P.lat[origen], P.lon[origen]
        tren = P.index[P.modo.isin(["cercanias", "regional"])].to_numpy()
        dist = _dist_m(o_lat, o_lon, P.lat.to_numpy()[tren], P.lon.to_numpy()[tren])
        lejos_destino = _dist_m(P.lat[destino], P.lon[destino], P.lat.to_numpy()[tren], P.lon.to_numpy()[tren]) > 3000
        for j, dm, lejos in zip(tren, dist, lejos_destino):
            # el taxi acerca a una estación (no la de origen ni una junto al destino: eso es el taxi directo)
            if lejos and 1500 < dm * TAXI_RODEO <= TAXI_MAX_ENLACE_M:
                tx = taxi_estimacion(dm, salida, fecha)
                relajar(int(j), salida + TAXI_ESPERA + tx["segundos"], 0, ("taxi", origen, dm, tx),
                        ex=TAXI_PENAL_EURO * (tx["euros_min"] + tx["euros_max"]) / 2)

    while heap:
        c, u = heapq.heappop(heap)
        if c > coste[u]:
            continue
        if u == DEST:
            break
        hora, tr, pred, ex = lab[u]
        if u in objetivos and pred[0] != "taxi":
            relajar(DEST, hora + objetivos[u] * RODEO / vel, tr, ("fin", u, objetivos[u]), ex)
        # a pie (no se encadenan dos tramos a pie; tras el taxi se sube directamente al tren)
        if pred[0] not in ("pie", "taxi"):
            for v, d in red.a_pie.get(u, []):
                relajar(v, hora + d * RODEO / vel + 30, tr, ("pie", u, d), ex)
        # subir a un vehículo
        if perfil == "silla" and acc[u] == "no accesible":
            continue
        listo = hora + (MARGEN_TRANSBORDO if pred[0] == "viaje" else MARGEN_SUBIDA)
        deps = red.salidas_por_parada.get(u, [])
        vistos = set()
        # Se empieza a mirar hasta MAX_RETRASO antes: un tren con retraso cuya hora programada ya pasó
        # puede no haber salido aún (dep + retraso ≥ listo).
        for dep, vi, pos in deps[bisect_left(deps, (int(listo) - MAX_RETRASO, -1, -1)):]:
            v_ = red.viajes[vi]
            i = inc.get(v_["trip_id"], {})
            retraso = i.get("retraso_s", 0)
            if dep > listo + ventana:
                break
            if dep + retraso < listo:
                continue
            clave = (v_["route_id"], v_["modo"], int(v_["paradas"][pos + 1]))
            if clave in vistos:
                continue
            if i.get("cancelado") or v_["modo"] in excluir_modos or (v_["modo"], v_["linea"]) in excluir_lineas:
                continue
            if perfil == "silla" and v_["accesible"] == "no accesible":
                continue
            corte = i.get("corte")
            if corte and corte[0] <= pos < corte[1]:
                continue                      # sube dentro del tramo cortado: no puede avanzar
            if not corte:                     # un tren cortado no tapa a uno posterior que sí pasa
                vistos.add(clave)
            ntr = tr if pred[0] in ("inicio", "taxi") else tr + 1
            if ntr > max_transbordos:
                continue
            if solo_directo and pred[0] not in ("inicio",):
                continue
            t_prev = dep + retraso
            for k in range(pos + 1, len(v_["paradas"])):
                if corte and k > corte[0] and pos < corte[1]:
                    break                     # el tren no cruza el tramo cortado
                w = int(v_["paradas"][k])
                # Horas no crecientes en el GTFS (p. ej. al cruzar la medianoche): el tiempo nunca
                # retrocede, si no Dijkstra deja de ser válido y aparecen ciclos.
                t_prev = max(t_prev, v_["llegadas"][k] + retraso)
                if perfil == "silla" and acc[w] == "no accesible":
                    continue
                relajar(w, t_prev, ntr, ("viaje", u, vi, pos, k, retraso), ex)
    if DEST not in lab:
        return None
    return reconstruir(red, lab, DEST, salida, perfil)


def reconstruir(red: Red, lab: dict, dest: int, salida: int, perfil: str) -> dict:
    P = red.paradas
    tramos, v, vistos = [], dest, set()
    while True:
        if v in vistos:
            raise RuntimeError("ciclo al reconstruir el itinerario")
        vistos.add(v)
        hora, tr, pred, _ = lab[v]
        tipo = pred[0]
        if tipo == "taxi":
            tx = pred[3]
            tramos.append(dict(modo="taxi", linea="Taxi", desde=P.nombre[pred[1]], hasta=P.nombre[v], hasta_id=P.gid[v],
                               salida=hhmm(salida), llegada=hhmm(hora), km=tx["km"], minutos=tx["minutos"],
                               euros_min=tx["euros_min"], euros_max=tx["euros_max"], tarifa=tx["tarifa"],
                               espera_min=TAXI_ESPERA // 60, etiqueta="ESTIMADO",
                               accesibilidad=dict(vehiculo="desconocido", subida="desconocido", bajada=P.accesible[v])))
            break
        if tipo == "inicio":
            if pred[2] > 0:
                tramos.append(dict(modo="pie", desde="Origen", hasta=P.nombre[v], metros=int(pred[2]),
                                   salida=hhmm(salida), llegada=hhmm(hora)))
            break
        if tipo == "fin":
            u = pred[1]
            if pred[2] > 0:
                tramos.append(dict(modo="pie", desde=P.nombre[u], hasta="Destino", metros=int(pred[2]),
                                   salida=hhmm(lab[u][0]), llegada=hhmm(hora)))
            v = u
            continue
        if tipo == "pie":
            u = pred[1]
            tramos.append(dict(modo="pie", desde=P.nombre[u], hasta=P.nombre[v], metros=int(pred[2]),
                               salida=hhmm(lab[u][0]), llegada=hhmm(hora)))
            v = u
            continue
        _, u, vi, pos, k, retraso = pred
        vj = red.viajes[vi]
        a, b = int(vj["paradas"][pos]), int(vj["paradas"][k])
        tramos.append(dict(
            modo=vj["modo"], linea=vj["linea"], nombre_linea=vj["nombre_linea"], destino_vehiculo=vj["destino"],
            trip_id=vj["base_trip"], desde=P.nombre[a], desde_id=P.gid[a], hasta=P.nombre[b], hasta_id=P.gid[b],
            salida_programada=hhmm(vj["salidas"][pos]), salida=hhmm(vj["salidas"][pos] + retraso),
            llegada=hhmm(vj["llegadas"][k] + retraso), paradas=int(k - pos),
            retraso_min=round(retraso / 60) if retraso else 0,
            accesibilidad=dict(vehiculo=vj["accesible"], subida=P.accesible[a], bajada=P.accesible[b]),
            etiqueta_horario=vj["etiqueta_horario"],
            etiqueta_retraso="REAL (GTFS-RT)" if vj["modo"] == "cercanias" else "SIN DATO (sin tiempo real abierto)",
        ))
        v = u
    tramos.reverse()
    llegada = lab[dest][0]
    viajes = [t for t in tramos if t["modo"] not in ("pie",)]
    avisos = []
    for t in viajes:
        if t["modo"] == "taxi":
            avisos.append("Taxi: pide un taxi adaptado (eurotaxi) si vas en silla de ruedas; no sabemos si habrá uno libre.")
            continue
        malos = [x for x in t["accesibilidad"].values() if x != "accesible"]
        if malos:
            avisos.append(f"{t['linea']} ({t['desde']} → {t['hasta']}): accesibilidad "
                          + ("NO accesible" if "no accesible" in malos else "desconocida") + " según el GTFS.")
    return dict(
        salida=hhmm(salida), llegada=hhmm(llegada), duracion_min=round((llegada - salida) / 60),
        transbordos=max(len(viajes) - 1, 0), modos=[t["modo"] for t in viajes],
        coste_taxi_eur=next(([t["euros_min"], t["euros_max"]] for t in tramos if t["modo"] == "taxi"), None),
        a_pie_m=sum(t.get("metros", 0) for t in tramos if t["modo"] == "pie"),
        accesible=("sí" if not avisos else "no" if any("NO accesible" in a for a in avisos) else "desconocido"),
        avisos_accesibilidad=avisos, tramos=tramos,
    )


# ----------------------------------------------------------------------------- alternativas
OPCIONES = [
    ("Recomendada (tiempo y transbordos)", dict()),
    ("Sin Cercanías", dict(excluir_modos={"cercanias"})),
    ("Sin tren (autobús y metro)", dict(excluir_modos={"cercanias", "regional"})),
    ("Menos transbordos", dict(penal_transbordo=1200)),
    ("Prioriza Cercanías y autobús (sin Metro)",
     dict(excluir_modos={"regional", "metro", "metro_ligero"})),
    ("Esperar a Cercanías", dict(excluir_modos={"regional", "metro", "metro_ligero", "interurbano", "urbano"},
                                 ventana=5 * 3600)),
]
MAX_FACTOR, MAX_EXTRA_MIN = 2.0, 90   # se descartan opciones mucho peores que la mejor (en trayectos
                                      # cortos se admiten hasta 90 min más: comparar también informa)


def nodo(red: Red, gid: str) -> int:
    m = red.paradas.index[red.paradas.gid == gid]
    if not len(m):
        raise KeyError(f"Parada {gid} no está en la red")
    return int(m[0])


TRANSPORTE_PUBLICO = {"cercanias", "regional", "metro", "metro_ligero", "interurbano", "urbano"}


def _taxi_directo(red: Red, o: int, d: int, s: int) -> dict:
    P = red.paradas
    dm = float(_dist_m(P.lat[o], P.lon[o], P.lat[d], P.lon[d]))
    tx = taxi_estimacion(dm, s, red.fecha)
    lleg = s + TAXI_ESPERA + tx["segundos"]
    tramo = dict(modo="taxi", linea="Taxi", desde=P.nombre[o], hasta=P.nombre[d], hasta_id=P.gid[d],
                 salida=hhmm(s), llegada=hhmm(lleg), km=tx["km"], minutos=tx["minutos"], euros_min=tx["euros_min"],
                 euros_max=tx["euros_max"], tarifa=tx["tarifa"], espera_min=TAXI_ESPERA // 60, etiqueta="ESTIMADO",
                 accesibilidad=dict(vehiculo="desconocido", subida="desconocido", bajada="desconocido"))
    return dict(salida=hhmm(s), llegada=hhmm(lleg), duracion_min=round((lleg - s) / 60), transbordos=0,
                modos=["taxi"], coste_taxi_eur=[tx["euros_min"], tx["euros_max"]], a_pie_m=0, accesible="desconocido",
                avisos_accesibilidad=["Taxi: pide un taxi adaptado (eurotaxi) si vas en silla de ruedas; "
                                      "no sabemos si habrá uno libre."], tramos=[tramo])


def _lineas_bus(r: dict) -> set:
    return {(t["modo"], t["linea"]) for t in r["tramos"] if t["modo"] in ("interurbano", "urbano")}


def _encadenar(r1: dict, r2: dict, salida: int, enlace: str) -> dict:
    t1 = [dict(t, hasta=enlace) if t["modo"] == "pie" and t["hasta"] == "Destino" else t for t in r1["tramos"]]
    t2 = [dict(t, desde=enlace) if t["modo"] == "pie" and t["desde"] == "Origen" else t for t in r2["tramos"]]
    tramos = t1 + t2
    viajes = [t for t in tramos if t["modo"] != "pie"]
    avisos = r1["avisos_accesibilidad"] + r2["avisos_accesibilidad"]
    lleg = a_seg(r2["llegada"])
    return dict(salida=r1["salida"], llegada=r2["llegada"], duracion_min=round((lleg - salida) / 60),
                transbordos=max(len(viajes) - 1, 0), modos=[t["modo"] for t in viajes], coste_taxi_eur=None,
                a_pie_m=sum(t.get("metros", 0) for t in tramos if t["modo"] == "pie"),
                accesible=("sí" if not avisos else "no" if any("NO accesible" in a for a in avisos) else "desconocido"),
                avisos_accesibilidad=avisos, tramos=tramos)


def puente(red: Red, o: int, d: int, s: int, inc: dict, perfil: str, otro_lado: str) -> dict | None:
    """Corte de un tramo: Cercanías hasta donde se pueda, transporte público para salvar el corte
    hasta `otro_lado` (la estación al otro lado) y Cercanías desde allí, como haría un viajero habitual."""
    b = nodo(red, otro_lado)
    r1 = dijkstra(red, o, b, s, inc, perfil=perfil, excluir_modos={"regional", "metro", "metro_ligero"})
    if r1 is None or not any(t["modo"] == "cercanias" for t in r1["tramos"]):
        return None
    r2 = dijkstra(red, b, d, a_seg(r1["llegada"]), inc, perfil=perfil,
                  excluir_modos=TRANSPORTE_PUBLICO - {"cercanias"})
    return None if r2 is None else _encadenar(r1, r2, s, red.paradas.nombre[b])


def plan(red: Red, origen: str, destino: str, hora: str, inc: dict, perfil: str = "estandar",
         otro_lado: str | None = None) -> dict:
    """Opciones para llegar + decisión «¿espero o cambio?».

    1. Transporte público con varios criterios (recomendada, sin Cercanías, sin tren, menos transbordos)
       y una segunda combinación de autobús con otras líneas, para no depender de una sola.
    2. Esperar al siguiente Cercanías directo (con los retrasos y cancelaciones REALES).
    3. Taxi + tren (el taxi salva el tramo con problemas) y taxi directo: ESTIMADOS, con precio orientativo.
    """
    o, d, s = nodo(red, origen), nodo(red, destino), a_seg(hora)
    vistas, publico = set(), []

    def anadir(nombre, r, lista):
        if r is None:
            return False
        firma = tuple((t["modo"], t.get("trip_id")) for t in r["tramos"] if t["modo"] != "pie")
        if firma in vistas:
            return False
        vistas.add(firma)
        r["criterio"] = nombre
        lista.append(r)
        return True

    for nombre, kw in OPCIONES:
        if nombre != "Esperar a Cercanías":
            anadir(nombre, dijkstra(red, o, d, s, inc, perfil=perfil, **kw), publico)
    # corte de un tramo: tren hasta el corte + autobús puente + tren
    if otro_lado:
        anadir("Tren hasta el corte + autobús para salvarlo + tren", puente(red, o, d, s, inc, perfil, otro_lado),
               publico)
    # otra combinación de autobús sin las líneas ya propuestas
    bus = [r for r in publico if _lineas_bus(r)]
    if bus:
        excl = set().union(*(_lineas_bus(r) for r in bus))
        anadir("Otra combinación de autobús", dijkstra(red, o, d, s, inc, perfil=perfil, excluir_lineas=excl,
                                                       excluir_modos={"cercanias", "regional"}), publico)
    publico.sort(key=lambda r: a_seg(r["llegada"]) if a_seg(r["llegada"]) >= s else a_seg(r["llegada"]) + 86400)
    if publico:
        mejor = publico[0]["duracion_min"]
        publico = [r for r in publico if r["duracion_min"] <= max(mejor * MAX_FACTOR, mejor + MAX_EXTRA_MIN)]

    # esperar al siguiente Cercanías directo (un solo tren, sin transbordos)
    esperar = dijkstra(red, o, d, s, inc, perfil=perfil, excluir_modos=TRANSPORTE_PUBLICO - {"cercanias"},
                       ventana=5 * 3600, max_transbordos=0)
    if esperar is not None:
        esperar["criterio"] = "Esperar al siguiente Cercanías directo"
        firma = tuple((t["modo"], t.get("trip_id")) for t in esperar["tramos"] if t["modo"] != "pie")
        if firma not in vistas:
            vistas.add(firma)
            publico.append(esperar)

    # taxi + tren y taxi directo (ESTIMADO)
    privado = []
    mejor_pub = min((a_seg(r["llegada"]) for r in publico), default=None)
    tt = dijkstra(red, o, d, s, inc, perfil=perfil, taxi_inicial=True, fecha=red.fecha)
    if tt is not None and (mejor_pub is None or a_seg(tt["llegada"]) <= mejor_pub - 10 * 60):
        anadir("Taxi hasta otra estación + tren", tt, privado)   # solo si ahorra al menos 10 min
    td = _taxi_directo(red, o, d, s)
    if mejor_pub is None or a_seg(td["llegada"]) < mejor_pub:      # solo si llega antes que el transporte público
        anadir("Taxi directo (si tienes prisa)", td, privado)

    ops = publico + privado
    ref = publico[0] if publico else ops[0]
    for r in ops:
        r["privado"] = r in privado
        r["motivo"] = motivo(r, ref)
    return dict(opciones=ops, decision=decision(publico, esperar, privado))


def lado_destino(red: Red, tramo: tuple[str, str], origen: str) -> str:
    """De las dos estaciones del corte, la más lejana al origen (la que queda «al otro lado»)."""
    P = red.paradas
    o = nodo(red, origen)
    da, db = (float(_dist_m(P.lat[o], P.lon[o], P.lat[nodo(red, g)], P.lon[nodo(red, g)])) for g in tramo)
    return tramo[1] if db >= da else tramo[0]


def alternativas(red: Red, origen: str, destino: str, hora: str, inc: dict, perfil: str = "estandar") -> list[dict]:
    return plan(red, origen, destino, hora, inc, perfil)["opciones"]


def decision(publico: list[dict], esperar: dict | None, privado: list[dict]) -> dict:
    """¿Espero a Cercanías o cambio? En frases cortas y con las cifras del cálculo (principio 5)."""
    otras = [r for r in publico if r is not esperar]
    mejor = min(otras, key=lambda r: a_seg(r["llegada"]), default=None)
    if esperar is None and mejor is None:
        return dict(recomendacion="sin_opciones",
                    texto="No hemos encontrado cómo llegar en transporte público en las próximas horas.")
    if esperar is None:
        return dict(recomendacion="cambiar", texto=(
            f"No hay ningún Cercanías directo en las próximas 5 horas. "
            f"La mejor alternativa llega a las {mejor['llegada']} ({mejor['criterio'].lower()})."))
    if mejor is None:
        return dict(recomendacion="esperar", texto=f"Espera al Cercanías: llegarás a las {esperar['llegada']}.")
    ahorro = (a_seg(esperar["llegada"]) - a_seg(mejor["llegada"])) // 60
    if ahorro <= 5:
        txt = (f"Te compensa esperar al Cercanías: llegarás a las {esperar['llegada']}"
               + (f", solo {ahorro} min más tarde que la alternativa más rápida," if ahorro > 0 else ",")
               + " y sin cambiar de transporte.")
        rec = "esperar"
    else:
        txt = (f"Te compensa cambiar: con «{mejor['criterio']}» llegas a las {mejor['llegada']}, "
               f"{ahorro} min antes que esperando al Cercanías (llegada a las {esperar['llegada']}).")
        rec = "cambiar"
    taxi = next((r for r in privado if r["criterio"].startswith("Taxi directo")), None)
    if taxi:
        ref = min(a_seg(esperar["llegada"]), a_seg(mejor["llegada"]))
        gana = (ref - a_seg(taxi["llegada"])) // 60
        if gana >= 15:
            e = taxi["coste_taxi_eur"]
            txt += f" Si tienes prisa, un taxi llegaría hacia las {taxi['llegada']} por unos {e[0]}–{e[1]} € (estimado)."
    return dict(recomendacion=rec, texto=txt, llegada_esperando=esperar["llegada"],
                llegada_cambiando=mejor["llegada"], ahorro_min=int(ahorro))


def aviso_perfil(opciones: list[dict], perfil: str) -> str | None:
    """Principio 4: si no hay ninguna ruta accesible confirmada, se dice claramente."""
    if perfil != "silla":
        return None
    if not opciones:
        return "No hemos encontrado ninguna ruta razonable con tramos accesibles."
    if not any(r["accesible"] == "sí" for r in opciones):
        return ("Ninguna alternativa tiene la accesibilidad confirmada en todos sus tramos. "
                "Comprueba con el operador antes de salir o solicita asistencia en la estación.")
    return None


def motivo(r: dict, mejor: dict) -> str:
    """Por qué se propone esta opción (principio 5: sin recomendaciones que los horarios no justifiquen)."""
    partes = [f"Llega a las {r['llegada']} ({r['duracion_min']} min de viaje)"]
    if r.get("coste_taxi_eur"):
        tx = next(t for t in r["tramos"] if t["modo"] == "taxi")
        partes.append(f"taxi de unos {tx['km']} km hasta {tx['hasta']}, {tx['euros_min']}–{tx['euros_max']} € "
                      f"(ESTIMADO, tarifa {tx['tarifa']}, sin tráfico en tiempo real)")
    dif = (a_seg(r["llegada"]) - a_seg(mejor["llegada"])) // 60
    if dif > 0:
        partes.append(f"{dif} min más tarde que la opción más rápida")
    partes.append("sin transbordos" if r["transbordos"] == 0 else f"{r['transbordos']} transbordo(s)")
    if r["a_pie_m"]:
        partes.append(f"{r['a_pie_m']} m a pie")
    partes.append({"sí": "accesible en todos los tramos", "no": "tiene tramos NO accesibles",
                   "desconocido": "accesibilidad sin confirmar en algún tramo"}[r["accesible"]])
    return "; ".join(partes) + "."


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--fecha", default="2026-12-11")
    p.add_argument("--hora", default="16:00")
    p.add_argument("--origen", default="renfe:18000")
    p.add_argument("--destino", default="renfe:60200")
    p.add_argument("--perfil", choices=list(VEL), default="estandar")
    p.add_argument("--corte", help="SIMULADO: LINEA,HH:MM,HH:MM[,ESTACION_A,ESTACION_B] "
                                   "(p. ej. C3,15:30,18:00 o C3,15:30,18:00,60102,60103)")
    a = p.parse_args()
    red = construir(a.fecha)
    inc = incidencias_reales(a.fecha)
    tramo = None
    if a.corte:
        c = a.corte.split(",")
        tramo = (f"renfe:{c[3]}", f"renfe:{c[4]}") if len(c) == 5 else None
        print(f"Corte SIMULADO de {c[0]} entre {c[1]} y {c[2]}{' en el tramo ' + c[3] + '-' + c[4] if tramo else ''}: "
              f"{aplicar_corte(red, inc, c[0], c[1], c[2], tramo)} viajes afectados")
    pl = plan(red, a.origen, a.destino, a.hora, inc, a.perfil, otro_lado=lado_destino(red, tramo, a.origen) if tramo else None)
    ops = pl["opciones"]
    print("DECISIÓN:", pl["decision"]["texto"])
    if aviso_perfil(ops, a.perfil):
        print("⚠", aviso_perfil(ops, a.perfil))
    for r in ops:
        print(f"\n[{r['criterio']}] {r['salida']} → {r['llegada']} · {r['duracion_min']} min · {r['motivo']}")
        for t in r["tramos"]:
            if t["modo"] == "pie":
                print(f"   a pie {t['metros']} m: {t['desde']} → {t['hasta']}")
            elif t["modo"] == "taxi":
                print(f"   taxi {t['km']} km: {t['desde']} {t['salida']} → {t['hasta']} {t['llegada']} "
                      f"({t['euros_min']}–{t['euros_max']} € ESTIMADO)")
            else:
                rt = f" (+{t['retraso_min']} min REAL)" if t["retraso_min"] else ""
                print(f"   {t['modo']} {t['linea']}: {t['desde']} {t['salida']}{rt} → {t['hasta']} {t['llegada']}")
        for w in r["avisos_accesibilidad"]:
            print("   ⚠", w)


if __name__ == "__main__":
    main()
