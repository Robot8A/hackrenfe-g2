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
VENTANA = 2 * 3600                           # no se esperan más de 2 h a un vehículo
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


def aplicar_corte(red: Red, inc: dict, linea: str, desde: str, hasta: str) -> int:
    """Corte de línea SIMULADO: cancela los viajes de `linea` que circulan entre desde y hasta."""
    a, b, n = a_seg(desde), a_seg(hasta), 0
    for v in red.viajes:
        if v["modo"] == "cercanias" and v["linea"] == linea and v["salidas"][0] <= b and v["llegadas"][-1] >= a:
            inc[v["trip_id"]] = {"cancelado": True, "retraso_s": 0, "simulado": True}
            n += 1
    return n


# ----------------------------------------------------------------------------- búsqueda
def cerca(red: Red, idx: int, radio: float = 400) -> list[tuple[int, float]]:
    return [(idx, 0.0)] + [(j, d) for j, d in red.a_pie.get(idx, []) if d <= radio]


def dijkstra(red: Red, origen: int, destino: int, salida: int, inc: dict, perfil: str = "estandar",
             excluir_modos: set[str] = frozenset(), penal_transbordo: int = 300,
             max_transbordos: int = 3, ventana: int = VENTANA) -> dict | None:
    vel = VEL[perfil]
    acc = red.paradas.accesible.to_numpy()
    n = len(red.paradas)
    DEST = n
    coste = np.full(n + 1, np.inf)
    lab = {}  # nodo → (hora, transbordos, pred)
    heap = []

    def relajar(v, hora, tr, pred, penal=penal_transbordo):
        c = hora + penal * tr
        if c < coste[v]:
            coste[v] = c
            lab[v] = (hora, tr, pred)
            heapq.heappush(heap, (c, v))

    objetivos = dict(cerca(red, destino))
    for j, d in cerca(red, origen):
        relajar(j, salida + d * RODEO / vel, 0, ("inicio", None, d))

    while heap:
        c, u = heapq.heappop(heap)
        if c > coste[u]:
            continue
        if u == DEST:
            break
        hora, tr, pred = lab[u]
        if u in objetivos:
            relajar(DEST, hora + objetivos[u] * RODEO / vel, tr, ("fin", u, objetivos[u]))
        # a pie (no se encadenan dos tramos a pie)
        if pred[0] != "pie":
            for v, d in red.a_pie.get(u, []):
                relajar(v, hora + d * RODEO / vel + 30, tr, ("pie", u, d))
        # subir a un vehículo
        if perfil == "silla" and acc[u] == "no accesible":
            continue
        listo = hora + (MARGEN_TRANSBORDO if pred[0] == "viaje" else MARGEN_SUBIDA)
        deps = red.salidas_por_parada.get(u, [])
        vistos = set()
        for dep, vi, pos in deps[bisect_left(deps, (int(listo), -1, -1)):]:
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
            if i.get("cancelado") or v_["modo"] in excluir_modos:
                continue
            if perfil == "silla" and v_["accesible"] == "no accesible":
                continue
            vistos.add(clave)
            ntr = tr if pred[0] == "inicio" else tr + 1
            if ntr > max_transbordos:
                continue
            t_prev = dep + retraso
            for k in range(pos + 1, len(v_["paradas"])):
                w = int(v_["paradas"][k])
                # Horas no crecientes en el GTFS (p. ej. al cruzar la medianoche): el tiempo nunca
                # retrocede, si no Dijkstra deja de ser válido y aparecen ciclos.
                t_prev = max(t_prev, v_["llegadas"][k] + retraso)
                if perfil == "silla" and acc[w] == "no accesible":
                    continue
                relajar(w, t_prev, ntr, ("viaje", u, vi, pos, k, retraso))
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
        hora, tr, pred = lab[v]
        tipo = pred[0]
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
    viajes = [t for t in tramos if t["modo"] != "pie"]
    avisos = []
    for t in viajes:
        malos = [x for x in t["accesibilidad"].values() if x != "accesible"]
        if malos:
            avisos.append(f"{t['linea']} ({t['desde']} → {t['hasta']}): accesibilidad "
                          + ("NO accesible" if "no accesible" in malos else "desconocida") + " según el GTFS.")
    return dict(
        salida=hhmm(salida), llegada=hhmm(llegada), duracion_min=round((llegada - salida) / 60),
        transbordos=max(len(viajes) - 1, 0), modos=[t["modo"] for t in viajes],
        a_pie_m=sum(t.get("metros", 0) for t in tramos if t["modo"] == "pie"),
        accesible=("sí" if not avisos else "no" if any("NO" in a for a in avisos) else "desconocido"),
        avisos_accesibilidad=avisos, tramos=tramos,
    )


# ----------------------------------------------------------------------------- alternativas
OPCIONES = [
    ("Recomendada (tiempo y transbordos)", dict()),
    ("Sin Cercanías", dict(excluir_modos={"cercanias"})),
    ("Sin tren (autobús y metro)", dict(excluir_modos={"cercanias", "regional"})),
    ("Menos transbordos", dict(penal_transbordo=1200)),
    ("Esperar a Cercanías", dict(excluir_modos={"regional", "metro", "metro_ligero", "interurbano", "urbano"},
                                 ventana=5 * 3600)),
]
MAX_FACTOR, MAX_EXTRA_MIN = 2.0, 60   # se descartan opciones mucho peores que la mejor


def nodo(red: Red, gid: str) -> int:
    m = red.paradas.index[red.paradas.gid == gid]
    if not len(m):
        raise KeyError(f"Parada {gid} no está en la red")
    return int(m[0])


def alternativas(red: Red, origen: str, destino: str, hora: str, inc: dict, perfil: str = "estandar") -> list[dict]:
    o, d, s = nodo(red, origen), nodo(red, destino), a_seg(hora)
    vistas, out = set(), []
    for nombre, kw in OPCIONES:
        r = dijkstra(red, o, d, s, inc, perfil=perfil, **kw)
        if r is None:
            continue
        firma = tuple((t["modo"], t.get("trip_id")) for t in r["tramos"] if t["modo"] != "pie")
        if firma in vistas:
            continue
        vistas.add(firma)
        r["criterio"] = nombre
        out.append(r)
    out.sort(key=lambda r: r["duracion_min"])
    if out:
        mejor = out[0]["duracion_min"]
        out = [r for r in out if r["criterio"] == "Esperar a Cercanías"
               or r["duracion_min"] <= min(mejor * MAX_FACTOR, mejor + MAX_EXTRA_MIN)]
    for r in out:
        r["motivo"] = motivo(r, out[0])
    return out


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
    p.add_argument("--corte", help="SIMULADO: LINEA,HH:MM,HH:MM (p. ej. C3,15:30,18:00)")
    a = p.parse_args()
    red = construir(a.fecha)
    inc = incidencias_reales(a.fecha)
    if a.corte:
        l, x, y = a.corte.split(",")
        print(f"Corte SIMULADO de {l} entre {x} y {y}: {aplicar_corte(red, inc, l, x, y)} viajes cancelados")
    ops = alternativas(red, a.origen, a.destino, a.hora, inc, a.perfil)
    if aviso_perfil(ops, a.perfil):
        print("⚠", aviso_perfil(ops, a.perfil))
    for r in ops:
        print(f"\n[{r['criterio']}] {r['salida']} → {r['llegada']} · {r['duracion_min']} min · {r['motivo']}")
        for t in r["tramos"]:
            if t["modo"] == "pie":
                print(f"   a pie {t['metros']} m: {t['desde']} → {t['hasta']}")
            else:
                rt = f" (+{t['retraso_min']} min REAL)" if t["retraso_min"] else ""
                print(f"   {t['modo']} {t['linea']}: {t['desde']} {t['salida']}{rt} → {t['hasta']} {t['llegada']}")
        for w in r["avisos_accesibilidad"]:
            print("   ⚠", w)


if __name__ == "__main__":
    main()
