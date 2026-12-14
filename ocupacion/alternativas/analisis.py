"""Análisis del corredor Atocha → Aranjuez: tiempo de viaje por tipo de transporte a lo largo del día.

Para cada hora de salida (cada 30 min) calcula con el mismo Dijkstra la llegada más temprana:
  • Cercanías (C3)          solo Cercanías
  • Regional Renfe          solo tren regional (+ a pie)
  • Autobús y metro         sin ningún tren de Renfe
  • Mejor combinación       todos los modos
en dos situaciones: el día real (incidencias REALES) y con la C3 cortada todo el día (SIMULADO).
Salida: data/alternativas/analisis_<fecha>.csv y .md
"""
from __future__ import annotations

import argparse
import copy

import pandas as pd

from .planificador import a_seg, aplicar_corte, dijkstra, incidencias_reales, nodo
from .red import DATA, construir

TODOS = {"cercanias", "regional", "metro", "metro_ligero", "interurbano", "urbano"}
FAMILIAS = {
    "Cercanías C3": TODOS - {"cercanias"},
    "Regional Renfe": TODOS - {"regional"},
    "Autobús y metro": {"cercanias", "regional"},
    "Mejor combinación": set(),
}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--fecha", default="2026-12-11")
    p.add_argument("--origen", default="renfe:18000")
    p.add_argument("--destino", default="renfe:60200")
    a = p.parse_args()
    red = construir(a.fecha)
    o, d = nodo(red, a.origen), nodo(red, a.destino)
    real = incidencias_reales(a.fecha)
    cortado = copy.deepcopy(real)
    aplicar_corte(red, cortado, "C3", "00:00", "30:00")
    filas = []
    for escenario, inc in (("día real (REAL)", real), ("C3 cortada (SIMULADO)", cortado)):
        for h in range(6 * 60, 22 * 60 + 1, 30):
            hora = f"{h // 60:02d}:{h % 60:02d}"
            for fam, excl in FAMILIAS.items():
                r = dijkstra(red, o, d, a_seg(hora), inc, excluir_modos=excl, penal_transbordo=0)
                filas.append(dict(escenario=escenario, salida=hora, familia=fam,
                                  llegada=r and r["llegada"], minutos=r and r["duracion_min"],
                                  transbordos=r and r["transbordos"], accesible=r and r["accesible"],
                                  modos=r and " + ".join(dict.fromkeys(r["modos"]))))
    df = pd.DataFrame(filas)
    out = DATA / "alternativas"; out.mkdir(parents=True, exist_ok=True)
    df.to_csv(out / f"analisis_{a.fecha}.csv", index=False, encoding="utf-8")

    res = (df.groupby(["escenario", "familia"])
             .agg(minutos_mediana=("minutos", "median"), minutos_min=("minutos", "min"),
                  minutos_max=("minutos", "max"), transbordos_mediana=("transbordos", "median"),
                  pct_accesible=("accesible", lambda s: round(100 * (s == "sí").mean())))
             .round(0).reset_index())
    tabla = df.pivot_table(index="salida", columns=["escenario", "familia"], values="minutos", aggfunc="first")
    md = [f"# Corredor Atocha → Aranjuez · {a.fecha}", "",
          "Tiempo de viaje (min) desde que el viajero está en Atocha, saliendo cada 30 min. Incluye la espera.", "",
          res.to_markdown(index=False), "", "## Detalle por hora de salida", "", tabla.to_markdown()]
    (out / f"analisis_{a.fecha}.md").write_text("\n".join(md), encoding="utf-8")
    print(res.to_string(index=False))


if __name__ == "__main__":
    main()
