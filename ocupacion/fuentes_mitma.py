"""Descarga y filtra el estudio de movilidad con big data del Ministerio de Transportes (MITMA).

Fuente: https://movilidad-opendata.mitma.es  (estudios_basicos/por-municipios/viajes, ficheros diarios).
Licencia: datos abiertos del MITMA (ver LICENCIA en la web). Viajes por hora, origen y destino,
estimados a partir de telefonía móvil, para TODOS los modos (no solo tren).

Nos quedamos solo con los viajes ENTRE municipios del corredor de la C3 (Madrid, Getafe, Pinto,
Valdemoro, Ciempozuelos, Aranjuez): son el mejor indicador abierto y reciente de cuánta gente se
mueve por el corredor cada hora de cada día. Cada día se descarga en streaming y se descarta.

Uso: python fuentes_mitma.py --desde 2025-07-01 --hasta 2025-12-08 --salida ../data/mitma
"""
from __future__ import annotations

import argparse
import csv
import gzip
import io
import sys
import urllib.request
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from datetime import date, timedelta
from pathlib import Path

BASE = "https://movilidad-opendata.mitma.es/estudios_basicos/por-municipios/viajes/ficheros-diarios"
MUNICIPIOS = {"28079": "Madrid", "28065": "Getafe", "28113": "Pinto", "28161": "Valdemoro",
              "28040": "Ciempozuelos", "28013": "Aranjuez"}
UA = {"User-Agent": "hackrenfe-g2/1.0"}


def un_dia(d: date, salida: Path) -> str:
    out = salida / f"corredor_{d:%Y%m%d}.csv"
    if out.exists():
        return f"{d} ya estaba"
    url = f"{BASE}/{d:%Y-%m}/{d:%Y%m%d}_Viajes_municipios.csv.gz"
    acc = defaultdict(float)
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=600) as r:
            f = io.TextIOWrapper(gzip.GzipFile(fileobj=r), encoding="utf-8")
            cab = f.readline().rstrip("\n").split("|")
            i = {c: k for k, c in enumerate(cab)}
            io_, id_, ip, iv, idist = i["origen"], i["destino"], i["periodo"], i["viajes"], i["distancia"]
            for linea in f:
                if "|28" not in linea:  # filtro rápido: solo filas con algún municipio de Madrid
                    continue
                row = linea.rstrip("\n").split("|")
                o, de = row[io_], row[id_]
                if o in MUNICIPIOS and de in MUNICIPIOS and o != de:
                    acc[(int(row[ip]), o, de, row[idist])] += float(row[iv])
    except Exception as e:  # noqa: BLE001
        return f"{d} ERROR {e}"
    tmp = out.with_suffix(".part")
    with open(tmp, "w", newline="", encoding="utf-8") as g:
        w = csv.writer(g)
        w.writerow(["fecha", "hora", "origen", "destino", "distancia", "viajes"])
        for (h, o, de, dist), v in sorted(acc.items()):
            w.writerow([d.isoformat(), h, o, de, dist, round(v, 2)])
    tmp.replace(out)
    return f"{d} ok {len(acc)} filas"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--desde", required=True)
    ap.add_argument("--hasta", required=True)
    ap.add_argument("--salida", default="../data/mitma")
    ap.add_argument("--hilos", type=int, default=4)
    a = ap.parse_args()
    salida = Path(a.salida); salida.mkdir(parents=True, exist_ok=True)
    d0, d1 = date.fromisoformat(a.desde), date.fromisoformat(a.hasta)
    dias = [d0 + timedelta(n) for n in range((d1 - d0).days + 1)]
    with ProcessPoolExecutor(a.hilos) as ex:
        for msg in ex.map(un_dia, dias, [salida] * len(dias)):
            print(msg, flush=True)


if __name__ == "__main__":
    sys.exit(main())
