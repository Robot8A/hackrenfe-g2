"""Gráficas de resultados de prediccion/modelos.py (PNG para el README y la presentación)."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd

RAIZ = Path(__file__).resolve().parent.parent
TINTA, SUAVE, REJILLA = "#1b1f24", "#4a5563", "#e3e6ea"
AZUL, NARANJA, GRIS = "#2a6fdb", "#d9822b", "#8a929c"

plt.rcParams.update({"font.size": 11, "axes.edgecolor": SUAVE, "axes.labelcolor": TINTA, "xtick.color": SUAVE,
                     "ytick.color": SUAVE, "axes.spines.top": False, "axes.spines.right": False,
                     "axes.grid": True, "grid.color": REJILLA, "grid.linewidth": 0.8, "figure.dpi": 150})


def curva(res: dict, out: Path):
    c = pd.DataFrame(res["curva_complejidad"])
    fig, ax = plt.subplots(figsize=(7.5, 4.2))
    ax.plot(c.hojas, c.mae_train, color=GRIS, lw=2, marker="o", ms=5, label="Entrenamiento")
    ax.plot(c.hojas, c.mae_val, color=AZUL, lw=2, marker="o", ms=5, label="Validación (datos no vistos)")
    best = c.loc[c.mae_val.idxmin()]
    ax.annotate(f"óptimo: {int(best.hojas)} hojas\nMAE {best.mae_val:.2f} pts", (best.hojas, best.mae_val),
                xytext=(12, 22), textcoords="offset points", color=TINTA, fontsize=10,
                arrowprops=dict(arrowstyle="-", color=SUAVE, lw=1))
    ax.set_xscale("log", base=2)
    ax.set_xticks(c.hojas, [str(h) for h in c.hojas])
    ax.set_xlabel("Complejidad: hojas por árbol (gradient boosting, 300 árboles)")
    ax.set_ylabel("Error medio absoluto (puntos de ocupación)")
    ax.set_title("Más complejidad memoriza el pasado pero no predice mejor", loc="left", color=TINTA, fontsize=12)
    ax.legend(frameon=False)
    fig.text(0.01, 0.01, "Datos: serie sintética C3 2024-2025 con ritmo temporal real (MITMA). ESTIMADO.", color=SUAVE, fontsize=8)
    fig.tight_layout(rect=(0, 0.03, 1, 1))
    fig.savefig(out / "curva_complejidad.png")
    plt.close(fig)


def comparacion(res: dict, out: Path):
    m = pd.DataFrame([{"modelo": k, "val": v["val"]["mae"], "test": v["test"]["mae"],
                       "nivel": v["test"]["acierto_nivel"]} for k, v in res["modelos"].items()])
    m["etq"] = m.modelo.str.replace("_", " ", n=1).str.replace("_", " ")
    fig, ax = plt.subplots(figsize=(7.5, 4.2))
    y = range(len(m))[::-1]
    mejor = res["mejor_en_validacion"]
    ax.barh(list(y), m.test, height=0.6, color=[AZUL if k == mejor else GRIS for k in m.modelo])
    for yy, (_, r) in zip(y, m.iterrows()):
        ax.text(r.test + 0.05, yy, f"{r.test:.2f} pts · nivel acertado {r.nivel:.0%}", va="center", color=TINTA, fontsize=9)
    ax.set_yticks(list(y), m.etq)
    ax.set_xlabel("Error medio absoluto en test (jul–dic 2025, puntos de ocupación)")
    ax.set_title(f"Previsión a 1 día · elegido en validación: {mejor}", loc="left", color=TINTA, fontsize=12)
    ax.grid(axis="y", visible=False)
    ax.set_xlim(0, m.test.max() * 1.45)
    fig.tight_layout()
    fig.savefig(out / "comparacion_modelos.png")
    plt.close(fig)


def semana(pred: pd.DataFrame, res: dict, out: Path):
    mejor = res["mejor_en_validacion"]
    p = pred[(pred.sentido == "norte") & (pred.estacion.str.contains("Villaverde"))].copy()
    # el servicio de la punta de mañana con más carga media
    sv = p[p.hora.str[:2].isin(["07", "08"])].groupby("servicio").ocupacion_pct.mean().idxmax()
    s = p[p.servicio == sv].sort_values("fecha")
    s = s[s.fecha >= s.fecha.max() - pd.Timedelta(days=55)]
    fig, ax = plt.subplots(figsize=(8.5, 4.2))
    ax.plot(s.fecha, s.ocupacion_pct, color=TINTA, lw=2, marker="o", ms=4, label="Ocupación de la serie")
    ax.plot(s.fecha, s[f"pred_{mejor}"], color=AZUL, lw=2, marker="o", ms=4, label=f"Previsión a 1 día ({mejor})")
    ax.plot(s.fecha, s.pred_M0_perfil, color=NARANJA, lw=1.5, ls="--", label="Perfil medio (M0)")
    ax.set_ylabel("Ocupación (% de la capacidad)")
    ax.set_title(f"Tren {sv.split('_')[1][:2]}:{sv.split('_')[1][2:]} hacia Madrid, al salir de Villaverde Bajo",
                 loc="left", color=TINTA, fontsize=12)
    ax.legend(frameon=False, loc="lower left")
    fig.autofmt_xdate()
    fig.tight_layout()
    fig.savefig(out / "ejemplo_tren.png")
    plt.close(fig)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--resultados", default=str(RAIZ.parent / "data" / "prediccion"))
    a = ap.parse_args()
    out = Path(a.resultados)
    res = json.loads((out / "resultados.json").read_text(encoding="utf-8"))
    pred = pd.read_parquet(out / "predicciones_test.parquet")
    curva(res, out); comparacion(res, out); semana(pred, res, out)
    print("gráficas en", out)


if __name__ == "__main__":
    main()
