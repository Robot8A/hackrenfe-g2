"""Predicción de la ocupación de la C3 con datos anteriores: de un modelo base a modelos más complejos.

Tarea: a las 00:00 del día D, predecir el % de ocupación de cada tren de la C3 en cada parada del día D
usando solo lo observado hasta D-1 (previsión a 1 día) y el calendario, que se conoce de antemano.

Escalera de modelos (de menos a más complejo):
  M0  perfil      media histórica de ese tren y parada en ese tipo de día (lo que hace hoy la app)
  M1  lag-7       lo que pasó el mismo día de la semana anterior
  M2  ridge       regresión lineal con calendario + lags + nivel reciente de la red
  M3+ gbm-*       gradient boosting (árboles) de tamaño creciente: se busca el punto en que más
                  complejidad deja de mejorar la validación (sobreajuste)

Partición temporal (sin mirar al futuro):
  entrenamiento  2024-01 → 2025-03 · validación 2025-04 → 2025-06 · test 2025-07 → 2025-12
El test empieza justo en el cambio de metodología del MITMA (julio de 2025): es una prueba exigente.

Uso: python prediccion/modelos.py --serie ../data/serie --salida ../data/prediccion
"""
from __future__ import annotations

import argparse
import json
import time
from datetime import datetime, timezone
from pathlib import Path

import os

PARALELO = int(os.environ.get("MODELOS_PARALELO", 7))      # ajustes simultáneos
os.environ.setdefault("OMP_NUM_THREADS", str(max(1, (os.cpu_count() or 4) // PARALELO)))

import numpy as np
import pandas as pd
from concurrent.futures import ThreadPoolExecutor
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

RAIZ = Path(__file__).resolve().parent.parent
INICIO_VAL, INICIO_TEST = pd.Timestamp("2025-04-01"), pd.Timestamp("2025-07-01")
NIVEL = {"EMPTY": 1, "MANY_SEATS_AVAILABLE": 1, "FEW_SEATS_AVAILABLE": 2, "STANDING_ROOM_ONLY": 3,
         "CRUSHED_STANDING_ROOM_ONLY": 3, "FULL": 3}
CAT = ["sentido", "tipo_dia", "estacion", "dow", "hora_h"]
NUM_CAL = ["festivo", "vispera_festivo", "puente", "navidad", "agosto", "doy_sin", "doy_cos", "periodo_b"]
NUM_LAG = ["lag_prev", "lag_7", "lag_14", "media_4_prev", "media_4_mismo_dia", "perfil_hasta_ayer",
           "nivel_red_ayer", "nivel_red_7d", "min_salida"]


# ----------------------------------------------------------------------------- variables
def preparar(serie: Path) -> pd.DataFrame:
    d = pd.read_parquet(serie / "c3_serie_ocupacion.parquet")
    cal = pd.read_parquet(serie / "calendario.parquet").set_index("fecha")
    d = d[~d.cancelado_sim & d.ocupacion_pct.notna()].copy()
    d["k"] = d.servicio + "|" + d.stop_sequence.astype(str)
    d = d.sort_values(["k", "fecha"]).reset_index(drop=True)
    # calendario (se conoce de antemano)
    fest = cal.festivo
    d["dow"] = d.fecha.dt.dayofweek
    d["mes"] = d.fecha.dt.month
    d["hora_h"] = d.hora.str[:2].astype(int) % 24
    d["min_salida"] = d.servicio.str.split("_").str[1].astype(int).map(lambda x: (x // 100) * 60 + x % 100)
    d["festivo"] = d.festivo.astype(int)
    d["vispera_festivo"] = d.fecha.map(lambda f: bool(fest.get(f + pd.Timedelta(days=1), False))).astype(int)
    d["puente"] = d.fecha.map(lambda f: f.dayofweek < 5 and not fest.get(f, False) and (
        fest.get(f - pd.Timedelta(days=1), False) or fest.get(f + pd.Timedelta(days=1), False))).astype(int)
    d["navidad"] = d.fecha.map(lambda f: (f.month == 12 and f.day >= 22) or (f.month == 1 and f.day <= 7)).astype(int)
    d["agosto"] = (d.mes == 8).astype(int)
    doy = d.fecha.dt.dayofyear
    d["doy_sin"], d["doy_cos"] = np.sin(2 * np.pi * doy / 365.25), np.cos(2 * np.pi * doy / 365.25)
    d["periodo_b"] = (d.periodo_mitma.str.startswith("B")).astype(int)
    # lags del MISMO tren y parada (solo fechas anteriores)
    g = d.groupby("k").ocupacion_pct
    d["lag_prev"] = g.shift(1)                                        # última vez que circuló
    d["media_4_prev"] = g.transform(lambda s: s.shift(1).rolling(4, min_periods=1).mean())
    d["perfil_hasta_ayer"] = g.transform(lambda s: s.shift(1).expanding().mean())
    piv = d.pivot_table(index="fecha", columns="k", values="ocupacion_pct")
    full = piv.reindex(pd.date_range(piv.index.min(), piv.index.max()))
    for n in (7, 14):
        lag = full.shift(n).stack().rename(f"lag_{n}")
        d = d.join(lag, on=["fecha", "k"])
    m4 = sum(full.shift(7 * i) for i in range(1, 5)) / 4
    d = d.join(m4.stack().rename("media_4_mismo_dia"), on=["fecha", "k"])
    # nivel de toda la red ayer y en los últimos 7 días, respecto al perfil (memoria de días anómalos)
    d["rel"] = d.ocupacion_pct / d.perfil_hasta_ayer
    red = d.groupby("fecha").rel.median()
    red = red.reindex(pd.date_range(red.index.min(), red.index.max()))
    d["nivel_red_ayer"] = d.fecha.map(red.shift(1))
    d["nivel_red_7d"] = d.fecha.map(red.shift(1).rolling(7, min_periods=1).mean())
    d = d.drop(columns="rel")
    d["particion"] = np.select([d.fecha >= INICIO_TEST, d.fecha >= INICIO_VAL], ["test", "val"], "train")
    return d


def estado(carga, sentadas, total):
    return np.select(
        [carga < 0.05 * sentadas, carga < 0.50 * sentadas, carga < 0.90 * sentadas, carga < 0.70 * total,
         carga < 0.95 * total], ["EMPTY", "MANY_SEATS_AVAILABLE", "FEW_SEATS_AVAILABLE", "STANDING_ROOM_ONLY",
                                 "CRUSHED_STANDING_ROOM_ONLY"], "FULL")


def metricas(df: pd.DataFrame, pred: np.ndarray) -> dict:
    y = df.ocupacion_pct.to_numpy()
    e = pred - y
    niv_r = df.nivel_sbb.to_numpy()
    niv_p = pd.Series(estado(pred / 100 * df.capacidad.to_numpy(), df.plazas_sentadas.to_numpy(),
                             df.capacidad.to_numpy())).map(NIVEL).to_numpy()
    punta = df.hora_h.isin([7, 8, 9, 17, 18, 19]).to_numpy()
    return dict(mae=round(float(np.abs(e).mean()), 3), rmse=round(float(np.sqrt((e ** 2).mean())), 3),
                mae_punta=round(float(np.abs(e[punta]).mean()), 3),
                acierto_nivel=round(float((niv_p == niv_r).mean()), 4),
                error_grave_nivel=round(float((np.abs(niv_p - niv_r) >= 2).mean()), 4), n=int(len(y)))


# ----------------------------------------------------------------------------- modelos
def gbm(hojas: int, iters: int, hoja_min: int = 20, lr: float = 0.08):
    return HistGradientBoostingRegressor(max_leaf_nodes=hojas, max_iter=iters, learning_rate=lr,
                                         min_samples_leaf=hoja_min, l2_regularization=0.0,
                                         categorical_features="from_dtype", random_state=0)


def a_matriz(df: pd.DataFrame, cols: list[str]) -> pd.DataFrame:
    X = df[cols].copy()
    for c in CAT:
        if c in X:
            X[c] = X[c].astype("category")
    return X


def entrenar(d: pd.DataFrame, salida: Path) -> dict:
    tr, va, te = (d[d.particion == p] for p in ("train", "val", "test"))
    feats = CAT + NUM_CAL + NUM_LAG
    res, preds = {}, {}

    def registrar(nombre, desc, f_pred, complejidad, t0, modelo=None):
        out = {"modelo": nombre, "descripcion": desc, "complejidad": complejidad,
               "segundos": round(time.time() - t0, 1)}
        for nom, part in (("train", tr), ("val", va), ("test", te)):
            p = f_pred(part)
            out[nom] = metricas(part, p)
            if nom == "test":
                preds[nombre] = p
        res[nombre] = out
        print(f"{nombre:<12} val MAE {out['val']['mae']:6.2f} | test MAE {out['test']['mae']:6.2f} "
              f"| train MAE {out['train']['mae']:6.2f} | nivel test {out['test']['acierto_nivel']:.1%}", flush=True)

    # M0 perfil y M1 lag-7 (si falta el lag se usa el perfil, como haría un sistema real)
    t0 = time.time()
    registrar("M0_perfil", "Media histórica del tren y parada (hasta ayer)",
              lambda x: x.perfil_hasta_ayer.fillna(x.ocupacion_pct.mean()).to_numpy(), "0 parámetros", t0)
    t0 = time.time()
    registrar("M1_lag7", "Lo que pasó el mismo día de la semana anterior",
              lambda x: x.lag_7.fillna(x.perfil_hasta_ayer).fillna(x.ocupacion_pct.mean()).to_numpy(), "0 parámetros", t0)

    # M2 Ridge
    t0 = time.time()
    num = NUM_CAL + NUM_LAG
    ridge = make_pipeline(ColumnTransformer([("cat", OneHotEncoder(handle_unknown="ignore"), CAT),
                                             ("num", make_pipeline(StandardScaler()), num)]), Ridge(alpha=1.0))
    def rellenar(x):
        x = x[feats].copy()
        for c in num:
            if c.startswith("nivel_red"):
                x[c] = x[c].fillna(1.0)            # ratio frente al perfil: neutro = 1
            elif c.startswith(("lag", "media")):
                x[c] = x[c].fillna(x.perfil_hasta_ayer).fillna(30.0)
            else:
                x[c] = x[c].fillna(x[c].median() if x[c].notna().any() else 0.0)
        return x
    trr = tr.dropna(subset=["perfil_hasta_ayer"])
    ridge.fit(rellenar(trr), trr.ocupacion_pct)
    registrar("M2_ridge", "Regresión lineal: calendario + lags + nivel de la red", lambda x: ridge.predict(rellenar(x)),
              f"{len(ridge[-1].coef_)} coeficientes", t0)

    # M3..: gradient boosting de complejidad creciente. Objetivo RELATIVO: cuánto se aparta el tren de su
    # perfil habitual (ocupación / perfil); la predicción es perfil × ratio. Generaliza mejor que predecir
    # el % directamente cuando cambia el nivel (estaciones del año, cambio de metodología).
    def base_perfil(x):
        return x.perfil_hasta_ayer.fillna(x.ocupacion_pct.mean()).clip(lower=1.0).to_numpy()

    def ajustar(hojas, iters, datos):
        bp = base_perfil(datos)
        mdl = gbm(hojas, iters, hoja_min=20 if hojas < 500 else 2).fit(a_matriz(datos, feats), datos.ocupacion_pct / bp)
        return mdl

    def predictor(mdl):
        return lambda x: mdl.predict(a_matriz(x, feats)) * base_perfil(x)

    trc = tr.dropna(subset=["perfil_hasta_ayer"])
    trm = trc.sample(min(len(trc), 250_000), random_state=0)
    escalera = [("M3_gbm_pequeno", 8, 200), ("M4_gbm_medio", 31, 300), ("M5_gbm_grande", 127, 600),
                ("M6_gbm_enorme", 511, 800)]
    hojas_curva = (2, 4, 8, 16, 31, 63, 127, 255, 511)
    trabajos = [("esc", n, h, it) for n, h, it in escalera] + [("curva", f"c{h}", h, 300) for h in hojas_curva]
    t0 = time.time()
    print(f"{len(trabajos)} ajustes en paralelo ({PARALELO} a la vez, {os.environ['OMP_NUM_THREADS']} hilos cada uno)", flush=True)

    def hacer(tr_):
        tipo, nombre, h, it = tr_
        t1 = time.time()
        mdl = ajustar(h, it, trc if tipo == "esc" else trm)
        return tr_, mdl, time.time() - t1

    with ThreadPoolExecutor(PARALELO) as ex:
        hechos = list(ex.map(hacer, trabajos))
    print(f"ajustes terminados en {time.time() - t0:.0f}s", flush=True)
    curva = []
    for (tipo, nombre, h, it), mdl, seg in hechos:
        if tipo == "esc":
            registrar(nombre, f"Gradient boosting: {h} hojas × {it} árboles (objetivo relativo al perfil)",
                      predictor(mdl), f"{h * it:,} hojas en total", time.time() - seg)
        else:
            f = predictor(mdl)
            curva.append(dict(hojas=h, arboles=it, mae_train=metricas(trm, f(trm))["mae"],
                              mae_val=metricas(va, f(va))["mae"]))
            print("curva", curva[-1], f"{seg:.0f}s", flush=True)

    # importancia de variables del mejor gbm (permutación sobre validación, muestra)
    mejor = min((k for k in res if k.startswith("M")), key=lambda k: res[k]["val"]["mae"])
    salida.mkdir(parents=True, exist_ok=True)
    te_out = te[["fecha", "servicio", "sentido", "stop_sequence", "estacion", "hora", "tipo_dia", "capacidad",
                 "ocupacion_pct", "nivel_sbb"]].copy()
    for k, p in preds.items():
        te_out[f"pred_{k}"] = np.round(p, 2)
    te_out.to_parquet(salida / "predicciones_test.parquet", index=False)
    pd.DataFrame(curva).to_csv(salida / "curva_complejidad.csv", index=False)
    info = dict(generado_utc=datetime.now(timezone.utc).isoformat(timespec="seconds"),
                tarea="Previsión a 1 día del % de ocupación de cada tren de la C3 en cada parada",
                particion={"train": f"{tr.fecha.min().date()} → {tr.fecha.max().date()} ({len(tr):,} filas)",
                           "val": f"{va.fecha.min().date()} → {va.fecha.max().date()} ({len(va):,} filas)",
                           "test": f"{te.fecha.min().date()} → {te.fecha.max().date()} ({len(te):,} filas)"},
                variables=feats, mejor_en_validacion=mejor, modelos=res, curva_complejidad=curva,
                aviso="Datos de entrenamiento sintéticos (ver serie/README.md): las métricas validan el método, "
                      "no la precisión frente a la ocupación real de Renfe.")
    (salida / "resultados.json").write_text(json.dumps(info, ensure_ascii=False, indent=2), encoding="utf-8")
    return info


def main():
    global INICIO_VAL, INICIO_TEST
    ap = argparse.ArgumentParser()
    ap.add_argument("--serie", default=str(RAIZ.parent / "data" / "serie"))
    ap.add_argument("--salida", default=str(RAIZ.parent / "data" / "prediccion"))
    ap.add_argument("--inicio-val", default="2025-04-01")
    ap.add_argument("--inicio-test", default="2025-07-01")
    a = ap.parse_args()
    INICIO_VAL, INICIO_TEST = pd.Timestamp(a.inicio_val), pd.Timestamp(a.inicio_test)
    t0 = time.time()
    d = preparar(Path(a.serie))
    print(f"variables listas: {len(d):,} filas en {time.time() - t0:.0f}s", flush=True)
    info = entrenar(d, Path(a.salida))
    print("mejor en validación:", info["mejor_en_validacion"])


if __name__ == "__main__":
    main()
