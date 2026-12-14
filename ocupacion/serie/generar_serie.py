"""Serie histórica sintética de ocupación de la C3 (Chamartín ⇄ Aranjuez) para entrenar modelos.

Qué es REAL y qué es supuesto (cada columna lleva su etiqueta en el README):

* Ritmo temporal REAL y RECIENTE (2024-2025): nivel de cada día, reparto por horas y sentido salen del
  estudio de movilidad con big data del Ministerio de Transportes (viajes entre los municipios del
  corredor por hora; ver fuentes_mitma.py). Sustituye a los factores fijos y al perfil horario de 2018.
* Horario REAL: la C3 del GTFS de Renfe (días ya generados en data/ocupacion), por tipo de día.
* Reparto espacial: cuántos suben en cada estación DENTRO de un mismo municipio y el reparto entre trenes
  de una misma hora salen del generador actual (viajeros por estación de Renfe, 2018). Es lo único
  que queda de 2018.
* Nivel absoluto: 2018 × 0,966 (CRTM, informe anual 2024: Cercanías 196,8 M, unos 7 M menos que en 2019;
  se supone 2018 ≈ 2019).
* SIMULADO: sesgo propio de cada servicio, ruido diario, incidencias (con la frecuencia REAL observada
  en la C3 en diciembre de 2026), reparto por coche, sentados/de pie y bicicletas, sillas de ruedas y
  carritos (ideas del dataset de Pablo).

Uso:  python serie/generar_serie.py --mitma ../data/mitma --ocupacion ../data/ocupacion --salida ../data/serie
"""
from __future__ import annotations

import argparse
import json
import os
import tomllib
import zlib
from datetime import date, datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parent

# Municipios del corredor de norte a sur (código INE) y municipio de cada estación de la C3.
ORDEN = ["28079", "28065", "28113", "28161", "28040", "28013"]
NOMBRE_MUN = {"28079": "Madrid", "28065": "Getafe", "28113": "Pinto", "28161": "Valdemoro",
              "28040": "Ciempozuelos", "28013": "Aranjuez"}
MUN_ESTACION = {"17000": "28079", "18002": "28079", "18101": "28079", "18000": "28079", "60100": "28079",
                "60101": "28079", "60107": "28079", "60109": "28065", "60102": "28065",
                "60103": "28113", "60104": "28161", "60105": "28040", "60200": "28013"}
CAMBIO_METODO = date(2025, 7, 1)  # el MITMA cambió la metodología: se normaliza cada periodo por separado
CALIBRACION = 196.8 / 203.8       # CRTM 2024 frente a 2019 (se supone 2018 ≈ 2019)
SEMILLA = 2026
PROCESOS = int(os.environ.get("SERIE_PROCESOS", min(16, os.cpu_count() or 1)))
SIGMA_SERVICIO = 0.10              # sesgo estable de cada servicio (hay trenes que siempre van más llenos)
SIGMA_DIA = 0.06                   # variación diaria propia de cada tren
# Elementos por pasajero a bordo (del dataset C3 de Pablo: 0,41 bicis, 0,14 sillas y 0,26 carritos por
# tren con 658 viajeros de media) y efectos SIMULADOS por tipo de día y hora.
TASA = {"bicicletas": 0.41 / 658, "sillas_ruedas": 0.14 / 658, "carritos_bebe": 0.26 / 658}
MAX_ELEMENTOS_COCHE = 2            # regla del dataset de Pablo: bicis + sillas + carritos ≤ 2 por coche
NIVEL = {"EMPTY": 1, "MANY_SEATS_AVAILABLE": 1, "FEW_SEATS_AVAILABLE": 2, "STANDING_ROOM_ONLY": 3,
         "CRUSHED_STANDING_ROOM_ONLY": 3, "FULL": 3}


# ----------------------------------------------------------------------------- MITMA (REAL)
def cargar_mitma(carpeta: Path) -> pd.DataFrame:
    fs = sorted(carpeta.glob("corredor_*.csv"))
    if not fs:
        raise SystemExit(f"No hay ficheros del MITMA en {carpeta}: ejecuta fuentes_mitma.py")
    m = pd.concat([pd.read_csv(f, dtype={"origen": str, "destino": str}) for f in fs])
    m["fecha"] = pd.to_datetime(m.fecha).dt.date
    return m


def intensidades(m: pd.DataFrame) -> pd.DataFrame:
    """Viajes por (fecha, municipio, sentido, hora) que representan a quien sube en ese municipio.

    sur: desde el municipio hacia los que están al sur; norte: hacia los del norte. En Madrid capital,
    el sentido norte (subir en Atocha o Sol hacia Chamartín) son viajes dentro de la ciudad que el
    estudio no separa: se usa toda la salida de Madrid hacia el corredor como indicador de actividad.
    """
    pos = {c: i for i, c in enumerate(ORDEN)}
    m = m.copy()
    m["po"], m["pd"] = m.origen.map(pos), m.destino.map(pos)
    filas = []
    for mun in ORDEN:
        o = m[m.origen == mun]
        sur, norte = o[o.pd > pos[mun]], o[o.pd < pos[mun]]
        if mun == "28079":
            norte = o
        for sentido, x in (("sur", sur), ("norte", norte)):
            g = x.groupby(["fecha", "hora"]).viajes.sum().reset_index()
            g["municipio"], g["sentido"] = mun, sentido
            filas.append(g)
    v = pd.concat(filas)
    # completa las horas sin viajes con 0
    idx = pd.MultiIndex.from_product([sorted(v.fecha.unique()), ORDEN, ["sur", "norte"], range(24)],
                                     names=["fecha", "municipio", "sentido", "hora"])
    return v.set_index(["fecha", "municipio", "sentido", "hora"]).viajes.reindex(idx, fill_value=0).reset_index()


def calendario(v: pd.DataFrame, fiestas_conocidas: set[date]) -> pd.DataFrame:
    """Tipo de día. Festivos: los nacionales/autonómicos conocidos y, además, los días laborables cuya
    movilidad REAL cae a nivel de domingo (detecta festivos locales y puentes sin tener que listarlos)."""
    tot = v.groupby("fecha").viajes.sum()
    c = pd.DataFrame({"viajes": tot})
    c["dow"] = [d.weekday() for d in c.index]
    c["mes"] = [(d.year, d.month) for d in c.index]
    ref = c[c.dow.isin([1, 2, 3])].groupby("mes").viajes.median()
    dom = c[c.dow == 6].groupby("mes").viajes.median()
    c["ratio_lab"] = c.viajes / c.mes.map(ref)
    umbral = (c.mes.map(dom) / c.mes.map(ref) + 1) / 2  # a medio camino entre domingo y laborable
    c["festivo_detectado"] = (c.dow < 5) & (c.ratio_lab < umbral)
    c["festivo"] = np.array([d in fiestas_conocidas for d in c.index]) | c.festivo_detectado.to_numpy()
    c["tipo_dia"] = np.select([c.festivo | (c.dow == 6), c.dow == 5, c.dow == 4],
                              ["domingo_festivo", "sabado", "viernes"], "laborable")
    c["periodo_mitma"] = np.where([d >= CAMBIO_METODO for d in c.index], "B_desde_2025-07", "A_hasta_2025-06")
    return c


def indice_diario(v: pd.DataFrame, cal: pd.DataFrame) -> pd.DataFrame:
    """Índice de nivel por (fecha, municipio, sentido): viajes del día / media de los laborables típicos
    (martes a jueves, no festivos, fuera de agosto y de Navidad) de su periodo metodológico."""
    d = v.groupby(["fecha", "municipio", "sentido"]).viajes.sum().reset_index()
    d = d.join(cal[["periodo_mitma", "festivo", "dow"]], on="fecha")
    tip = d[d.dow.isin([1, 2, 3]) & ~d.festivo & d.fecha.map(lambda x: x.month != 8 and not
                                                              ((x.month == 12 and x.day >= 22) or (x.month == 1 and x.day <= 7)))]
    norm = tip.groupby(["periodo_mitma", "municipio", "sentido"]).viajes.mean().rename("norm")
    d = d.join(norm, on=["periodo_mitma", "municipio", "sentido"])
    # Aranjuez hacia el sur no tiene viajes (es final de línea): índice neutro
    d["indice"] = np.where(d.norm > 0, d.viajes / d.norm.where(d.norm > 0, 1), 1.0)
    return d.set_index(["fecha", "municipio", "sentido"])


# ----------------------------------------------------------------------------- base de la C3
def cargar_base(carpeta: Path) -> tuple[dict, pd.DataFrame]:
    """Horario REAL de la C3 por tipo de día y reparto medio entre trenes (del generador actual)."""
    fs = sorted(carpeta.glob("ocupacion_tren_*.parquet"))
    cols = ["fecha", "tipo_dia", "linea", "trip_id", "stop_sequence", "stop_id", "estacion", "hora_programada",
            "cancelado", "retraso_tipico_s", "suben", "bajan", "capacidad_total", "plazas_sentadas", "modelo",
            "composicion", "coches", "unidades"]
    o = pd.concat([pd.read_parquet(f, columns=cols) for f in fs])
    o = o[o.linea == "C3"].sort_values(["fecha", "trip_id", "stop_sequence"])
    pri = o.groupby(["fecha", "trip_id"]).agg(origen=("stop_id", "first"), salida=("hora_programada", "first"),
                                               destino=("stop_id", "last"))
    o = o.join(pri, on=["fecha", "trip_id"])
    o["sentido"] = np.where(o.origen.map(lambda s: ORDEN.index(MUN_ESTACION[s])) <
                            o.destino.map(lambda s: ORDEN.index(MUN_ESTACION[s])), "sur", "norte")
    o["servicio"] = o.sentido + "_" + o.salida.str.replace(":", "") + "_" + o.origen + "-" + o.destino
    # incidencias REALES observadas (para simular con la misma frecuencia)
    viajes = o.drop_duplicates(["fecha", "trip_id"])
    tasa_cancel = float(viajes.cancelado.mean())
    retrasos = viajes.retraso_tipico_s.dropna().to_numpy() / 60
    frac_retraso = len(retrasos) / len(viajes)
    base = {}
    for td, g in o.groupby("tipo_dia"):
        ndias = g.fecha.nunique()
        presencia = g.drop_duplicates(["fecha", "servicio"]).groupby("servicio").size() / ndias
        g = g[g.servicio.isin(presencia[presencia >= 0.5].index) & ~g.cancelado]
        b = g.groupby(["servicio", "stop_sequence"]).agg(
            stop_id=("stop_id", "first"), estacion=("estacion", "first"), hora=("hora_programada", "first"),
            sentido=("sentido", "first"), suben=("suben", "mean"), bajan=("bajan", "mean"),
            capacidad=("capacidad_total", lambda x: x.mode().iloc[0]), sentadas=("plazas_sentadas", lambda x: x.mode().iloc[0]),
            modelo=("modelo", lambda x: x.mode().iloc[0]), composicion=("composicion", lambda x: x.mode().iloc[0]),
            coches=("coches", lambda x: x.mode().iloc[0])).reset_index()
        b["municipio"] = b.stop_id.map(MUN_ESTACION)
        b["h"] = b.hora.str[:2].astype(int) % 24
        base[td] = b
    meta = dict(tasa_cancelacion=tasa_cancel, frac_con_retraso=frac_retraso, retrasos_min=retrasos.tolist(),
                dias_base={td: int(o[o.tipo_dia == td].fecha.nunique()) for td in base})
    return base, meta


def matrices_bajada(b: pd.DataFrame) -> dict:
    """Para cada servicio, P[i, j]: de los que suben en i, fracción que baja en j (gravedad con las bajadas
    medias de la base; mismo criterio que el generador actual)."""
    P = {}
    for sv, g in b.groupby("servicio", sort=False):
        a = g.bajan.to_numpy() + 1.0
        n = len(a)
        k = np.arange(n)[None, :] - np.arange(n)[:, None]
        W = np.where(k > 0, a[None, :] * (1 - np.exp(-np.maximum(k, 0) / 1.5)), 0.0)
        s = W.sum(1, keepdims=True)
        P[sv] = np.divide(W, s, out=np.zeros_like(W), where=s > 0)
    return P


# ----------------------------------------------------------------------------- simulación
def estado(carga, sentadas, total):
    return np.select(
        [carga < 0.05 * sentadas, carga < 0.50 * sentadas, carga < 0.90 * sentadas, carga < 0.70 * total,
         carga < 0.95 * total], ["EMPTY", "MANY_SEATS_AVAILABLE", "FEW_SEATS_AVAILABLE", "STANDING_ROOM_ONLY",
                                 "CRUSHED_STANDING_ROOM_ONLY"], "FULL")


# ----------------------------------------------------------------------------- un día (en paralelo)
_C: dict = {}


def _init(ctx: dict):
    global _C
    _C = ctx


def _semilla(*partes) -> np.random.Generator:
    """Semilla fija por (día) o por (tipo de día, servicio): el resultado no depende del orden ni del nº de procesos."""
    return np.random.default_rng([SEMILLA] + [zlib.crc32(str(p).encode()) for p in partes])


def _dia(d: date) -> list[tuple]:
    C = _C
    cal, base, Pmat, Hbase, forma, Nlab, idx, cuota, tipico, meta = (
        C[k] for k in ("cal", "base", "Pmat", "Hbase", "forma", "Nlab", "idx", "cuota", "tipico", "meta"))
    rng = _semilla("dia", d.isoformat())
    td, per = cal.loc[d, "tipo_dia"], cal.loc[d, "periodo_mitma"]
    b = base[td].copy()
    fac = np.zeros(len(b))
    for (s, sen), grp in b.groupby(["stop_id", "sentido"]).groups.items():
        mun = MUN_ESTACION[s]
        # 1) nivel del día (REAL relativo a un laborable típico) × nivel calibrado de la estación
        N = Nlab.get((s, sen), 0.0) * idx.loc[(d, mun, sen), "indice"] * CALIBRACION
        # 2) reparto horario: forma del tren en laborable × desviación REAL de ese día frente a
        #    un laborable típico (festivos, fines de semana, Navidad, verano…), solo horas con trenes
        horas = b.loc[grp, "h"].unique()
        q = np.array([forma.get((s, sen, h), 0.0) *
                      (cuota.get((d, mun, sen, h), 0.0) / tipico.get((per, mun, sen, h), np.nan))
                      for h in horas])
        q = np.nan_to_num(q)
        q = q / q.sum() if q.sum() > 0 else np.full(len(horas), 1 / len(horas))
        w = dict(zip(horas, q))
        for i in grp:
            h = b.at[i, "h"]
            den = Hbase[td].get((s, sen, h), 0.0)
            fac[i] = N * w[h] / den if den > 0 else 0.0
    b["suben_d"] = np.nan_to_num(b.suben * fac)
    # 3) sesgo estable por servicio (misma semilla todos los días) + ruido diario (SIMULADO)
    mult = {sv: float(np.exp(_semilla("sesgo", td, sv).normal(0, SIGMA_SERVICIO))) * float(np.exp(rng.normal(0, SIGMA_DIA)))
            for sv in b.servicio.unique()}
    b["suben_d"] *= b.servicio.map(mult)
    # 4) incidencias SIMULADAS con la frecuencia REAL de la C3: cancelado → sus viajeros pasan al
    #    siguiente tren del mismo sentido; retraso → recoge más gente del andén (se resta al siguiente)
    servs = b.drop_duplicates("servicio")[["servicio", "sentido", "hora"]].sort_values("hora")
    canc, retr = set(), {}
    for sv in servs.servicio:
        if rng.random() < meta["tasa_cancelacion"]:
            canc.add(sv)
        elif rng.random() < meta["frac_con_retraso"]:
            retr[sv] = float(rng.choice(meta["retrasos_min"]))
    sub = {sv: g.set_index("stop_sequence").suben_d.copy() for sv, g in b.groupby("servicio")}
    for sen, g in servs.groupby("sentido"):
        orden = list(g.servicio)
        for k, sv in enumerate(orden[:-1]):
            sig = orden[k + 1]
            comunes = sub[sv].index.intersection(sub[sig].index)
            if sv in canc:
                sub[sig].loc[comunes] += sub[sv].loc[comunes]
                sub[sv][:] = 0.0
            elif sv in retr:
                traspaso = min(retr[sv] / 15, 0.5) * sub[sig].loc[comunes]
                sub[sv].loc[comunes] += traspaso
                sub[sig].loc[comunes] -= traspaso
    # 5) carga a lo largo del recorrido
    filas = []
    for sv, g in b.groupby("servicio", sort=False):
        su = sub[sv].reindex(g.stop_sequence).to_numpy()
        ba = su @ Pmat[td][sv]
        carga = np.maximum(np.cumsum(su) - np.cumsum(ba), 0)
        for j, r in enumerate(g.itertuples()):
            filas.append((d, td, sv, r.sentido, r.stop_sequence, r.stop_id, r.estacion, r.hora, r.municipio,
                          sv in canc, retr.get(sv), su[j], ba[j], carga[j]))
    return filas


def perfil_tipico(v: pd.DataFrame, cal: pd.DataFrame) -> pd.Series:
    """Reparto horario medio de los laborables típicos (martes a jueves) por periodo, municipio y sentido."""
    tip = cal[cal.dow.isin([1, 2, 3]) & ~cal.festivo].index
    x = v[v.fecha.isin(tip)].join(cal.periodo_mitma, on="fecha")
    x["cuota"] = x.viajes / x.groupby(["fecha", "municipio", "sentido"]).viajes.transform("sum").replace(0, np.nan)
    return x.groupby(["periodo_mitma", "municipio", "sentido", "hora"]).cuota.mean()


def generar(mitma: Path, ocupacion: Path, salida: Path, config: Path, coches_desde: date | None) -> dict:
    import sys
    sys.path.insert(0, str(RAIZ))
    from generar_ocupacion import candidatas_civia, componer  # composiciones Civia del generador actual

    cfg = tomllib.loads(config.read_text(encoding="utf-8"))
    fiestas = {date.fromisoformat(f) for f in cfg["general"]["fiestas"]} | {
        date(a, mm, dd) for a in (2024, 2025) for mm, dd in
        [(1, 1), (1, 6), (5, 1), (5, 2), (8, 15), (10, 12), (11, 1), (12, 6), (12, 8), (12, 25)]}
    m = cargar_mitma(mitma)
    v = intensidades(m)
    cal = calendario(v, fiestas)
    idx = indice_diario(v, cal)
    cuota = v.set_index(["fecha", "municipio", "sentido", "hora"]).viajes
    cuota = (cuota / cuota.groupby(level=[0, 1, 2]).transform("sum").replace(0, np.nan)).fillna(0)
    tipico = perfil_tipico(v, cal)
    base, meta = cargar_base(ocupacion)
    Pmat = {td: matrices_bajada(b) for td, b in base.items()}
    # suben de la base por (estación, sentido, hora): separa «cuántos suben a esa hora» de «en qué tren»
    Hbase = {td: b.groupby(["stop_id", "sentido", "h"]).suben.sum() for td, b in base.items()}
    # forma horaria del tren en laborable (la punta propia del tren) y total diario a escalar
    Hlab = Hbase["laborable"]
    Nlab = Hlab.groupby(level=[0, 1]).sum()
    forma = Hlab / Nlab.reindex(Hlab.index.droplevel(2)).to_numpy()
    ctx = dict(cal=cal, base=base, Pmat=Pmat, Hbase=Hbase, forma=forma, Nlab=Nlab, idx=idx, cuota=cuota,
               tipico=tipico, meta=meta)
    dias = sorted(cal.index)
    nproc = max(1, min(PROCESOS, len(dias)))
    if nproc == 1:
        _init(ctx)
        bloques = [_dia(d) for d in dias]
    else:
        from concurrent.futures import ProcessPoolExecutor
        with ProcessPoolExecutor(nproc, initializer=_init, initargs=(ctx,)) as ex:
            bloques = list(ex.map(_dia, dias, chunksize=max(1, len(dias) // (nproc * 4))))
    filas = [f for b in bloques for f in b]
    rng = np.random.default_rng(SEMILLA)  # para el detalle por coche

    df = pd.DataFrame(filas, columns=["fecha", "tipo_dia", "servicio", "sentido", "stop_sequence", "stop_id",
                                      "estacion", "hora", "municipio", "cancelado_sim", "retraso_sim_min",
                                      "suben", "bajan", "carga"])
    # 6) composición planificada por servicio (como Renfe): la Civia más pequeña que deja la punta MEDIA
    #    por debajo del 85 % de su capacidad (mismo criterio y mismas composiciones que el generador actual)
    civias = candidatas_civia(cfg)
    umbral = cfg["umbrales"]["doble_composicion_sobre_total"]
    pico = df[~df.cancelado_sim].groupby(["tipo_dia", "servicio", "fecha"]).carga.max().groupby(level=[0, 1]).mean()
    comp = {k: next((c for c in civias if c["capacidad_total"] * umbral >= p), civias[-1]) for k, p in pico.items()}
    claves = list(zip(df.tipo_dia, df.servicio))
    df["modelo"] = [comp[k]["nombre"] for k in claves]
    df["capacidad"] = [comp[k]["capacidad_total"] for k in claves]
    df["plazas_sentadas"] = [comp[k]["sentadas"] for k in claves]
    df["coches"] = [comp[k]["coches"] for k in claves]
    df["occupancy_status"] = estado(df.carga.to_numpy(), df.plazas_sentadas.to_numpy(), df.capacidad.to_numpy())
    df["ocupacion_pct"] = 100 * df.carga / df.capacidad
    df.loc[df.cancelado_sim, ["carga", "ocupacion_pct"]] = np.nan
    df.loc[df.cancelado_sim, "occupancy_status"] = None
    df["nivel_sbb"] = df.occupancy_status.map(NIVEL)
    df = df.join(cal[["dow", "festivo", "festivo_detectado", "periodo_mitma"]], on="fecha")

    # 7) detalle por coche (SIMULADO): reparto entre coches, sentados/de pie y bicicletas, sillas de ruedas
    #    (solo en el coche de piso bajo con zona PMR) y carritos (ideas del dataset de Pablo)
    filas_coche = []
    if coches_desde:
        x = df[(df.fecha >= coches_desde) & ~df.cancelado_sim]
        for r in x.itertuples():
            c = comp[(r.tipo_dia, r.servicio)]
            n = r.carga * rng.dirichlet(c["pesos"] * 80)
            h = int(r.hora[:2]) % 24
            fin = r.dow >= 5 or r.tipo_dia == "domingo_festivo"
            k_bici = 1.3 if fin else (0.6 if h in (7, 8, 18, 19) else 1.0)
            k_carro = 1.3 if 10 <= h <= 17 else 0.8
            for k in range(c["coches"]):
                pmr = k in c["coches_pmr"]
                el = {"bicicletas": rng.poisson(TASA["bicicletas"] * n[k] * k_bici),
                      "sillas_ruedas": rng.poisson(TASA["sillas_ruedas"] * r.carga / max(len(c["coches_pmr"]), 1)) if pmr else 0,
                      "carritos_bebe": rng.poisson(TASA["carritos_bebe"] * n[k] * k_carro)}
                while sum(el.values()) > MAX_ELEMENTOS_COCHE:
                    mayor = max((e for e in el if el[e] and e != "sillas_ruedas"), key=el.get, default="sillas_ruedas")
                    el[mayor] -= 1
                cap_k, sent_k = c["cap_coche"][k], c["sent_coche"][k]
                filas_coche.append((r.fecha, r.servicio, r.stop_sequence, r.stop_id, r.hora, k + 1, c["unidad"][k], pmr,
                                    n[k], cap_k, min(n[k], sent_k), max(n[k] - sent_k, 0.0),
                                    el["bicicletas"], el["sillas_ruedas"], el["carritos_bebe"]))

    df["fecha"] = pd.to_datetime(df.fecha)
    for c in ("suben", "bajan", "carga"):
        df[c] = df[c].round(1)
    df["ocupacion_pct"] = df.ocupacion_pct.round(2)
    salida.mkdir(parents=True, exist_ok=True)
    df.to_parquet(salida / "c3_serie_ocupacion.parquet", index=False)
    if filas_coche:
        dc = pd.DataFrame(filas_coche, columns=["fecha", "servicio", "stop_sequence", "stop_id", "hora", "coche", "unidad",
                                                "es_coche_pmr", "carga", "capacidad", "personas_sentadas",
                                                "personas_de_pie", "bicicletas", "sillas_ruedas", "carritos_bebe"])
        dc["fecha"] = pd.to_datetime(dc.fecha)
        dc["ocupacion_pct"] = (100 * dc.carga / dc.capacidad).round(2)
        for c in ("carga", "personas_sentadas", "personas_de_pie"):
            dc[c] = dc[c].round(0).astype(int)
        dc["capacidad"] = dc.capacidad.round(0).astype(int)
        dc.to_parquet(salida / "c3_serie_coches.parquet", index=False)
    cal.reset_index(names="fecha").assign(fecha=lambda x: pd.to_datetime(x.fecha)).to_parquet(salida / "calendario.parquet", index=False)
    v.to_parquet(salida / "mitma_intensidades.parquet", index=False)
    info = dict(
        generado_utc=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        dias=int(df.fecha.nunique()), desde=str(df.fecha.min().date()), hasta=str(df.fecha.max().date()),
        filas=len(df), filas_coche=len(filas_coche),
        servicios_por_tipo={td: int(b.servicio.nunique()) for td, b in base.items()},
        composiciones=df.drop_duplicates(["tipo_dia", "servicio"]).modelo.value_counts().to_dict(),
        pct_paradas_sobre_capacidad=round(100 * float((df.ocupacion_pct > 100).mean()), 2),
        festivos_detectados=[str(x) for x in cal.index[cal.festivo_detectado]],
        calibracion=CALIBRACION, tasa_cancelacion_real=meta["tasa_cancelacion"], frac_retraso_real=meta["frac_con_retraso"],
        dias_base=meta["dias_base"],
        fuentes={"ritmo_temporal": "REAL · MITMA estudio de movilidad big data (movilidad-opendata.mitma.es), 2024-2025",
                 "horario": "REAL · GTFS Renfe Cercanías (C3)",
                 "forma_punta_y_reparto_espacial": "Renfe viajeros por estación y franja 2018 (sin alternativa abierta reciente)",
                 "nivel": "CRTM Informe anual 2024", "resto": "SIMULADO (ver README)"},
    )
    (salida / "informe_serie.json").write_text(json.dumps(info, ensure_ascii=False, indent=2), encoding="utf-8")
    return info


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mitma", default=str(RAIZ.parent / "data" / "mitma"))
    ap.add_argument("--ocupacion", default=str(RAIZ.parent / "data" / "ocupacion"))
    ap.add_argument("--salida", default=str(RAIZ.parent / "data" / "serie"))
    ap.add_argument("--config", default=str(RAIZ / "config" / "supuestos.toml"))
    ap.add_argument("--coches-desde", default="2025-09-01", help="genera el detalle por coche desde esta fecha")
    a = ap.parse_args()
    info = generar(Path(a.mitma), Path(a.ocupacion), Path(a.salida), Path(a.config),
                   date.fromisoformat(a.coches_desde) if a.coches_desde else None)
    print(json.dumps({k: v for k, v in info.items() if k != "festivos_detectados"}, ensure_ascii=False, indent=1))
    print("festivos detectados:", len(info["festivos_detectados"]))


if __name__ == "__main__":
    main()
