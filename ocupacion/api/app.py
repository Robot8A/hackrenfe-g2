"""API de ocupación y accesibilidad · Hackathon Renfe Digital 2026 · Grupo 2.

Se acopla al backend MOTIS del equipo (rama motis-backend): MOTIS calcula rutas con los
retrasos y avisos reales y esta API añade lo que ningún feed abierto trae: la ocupación
estimada de los trenes Civia (tren, parada y coche), el coche accesible (A3) y mensajes en
lenguaje claro.

Arrancar:
    uvicorn api.app:app --reload --port 8000          (desde la carpeta ocupacion/)
Variables de entorno:
    OCUPACION_DATA   carpeta con ocupacion_tren_<fecha>.parquet (por defecto ../data/ocupacion)
    MOTIS_URL        p. ej. http://localhost:8080 (solo para /v1/plan)
    MOTIS_TAG        prefijo del dataset de Cercanías en MOTIS (por defecto renfe-cercanias)

Principios: cada dato lleva etiqueta (REAL / ESTIMADO / SIMULADO / INFERIDO / NO DISPONIBLE),
fuente y hora de generación; no se inventan causas ni duraciones; la accesibilidad tiene tres
estados (accesible, no accesible, desconocido).
"""
from __future__ import annotations

import json
import os
import re
from datetime import datetime
from functools import lru_cache
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx
import pandas as pd
from fastapi import Body, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware

from . import vivo

AQUI = Path(__file__).resolve().parent
DATA = Path(os.environ.get("OCUPACION_DATA", AQUI.parent.parent / "data" / "ocupacion"))
MOTIS_URL = os.environ.get("MOTIS_URL", "http://localhost:8080")
TAG = os.environ.get("MOTIS_TAG", "renfe-cercanias")
MADRID = ZoneInfo("Europe/Madrid")
FUENTE = "Origen de los datos: Renfe Operadora (CC-BY-4.0). Ocupación estimada por el Grupo 2."

# Frase para encadenar en un mensaje («… y {frase}»).
FRASE = {"EMPTY": "va casi vacío", "MANY_SEATS_AVAILABLE": "lleva muchos asientos libres",
         "FEW_SEATS_AVAILABLE": "lleva pocos asientos libres", "STANDING_ROOM_ONLY": "solo queda sitio de pie",
         "CRUSHED_STANDING_ROOM_ONLY": "va muy lleno", "FULL": "va lleno: puede que no puedas subir"}

# Escala de 3 niveles al estilo SBB (1 figura = poca gente … 3 = mucha).
NIVEL_SBB = {"EMPTY": 1, "MANY_SEATS_AVAILABLE": 1, "FEW_SEATS_AVAILABLE": 2,
             "STANDING_ROOM_ONLY": 3, "CRUSHED_STANDING_ROOM_ONLY": 3, "FULL": 3}

app = FastAPI(title="Ocupación Cercanías · Grupo 2", version="0.1.0",
              description="Ocupación estimada (Civia) y accesibilidad por coche, para enriquecer MOTIS.")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


# ----------------------------------------------------------------------------- datos
def tren(fecha: str) -> pd.DataFrame:
    """Hoy: el cálculo EN VIVO (api/vivo.py) si ya hay uno; el resto de días, los ficheros."""
    v = vivo.vigente(fecha)
    return v.tren if v else _tren_disco(fecha)


def coche(fecha: str) -> pd.DataFrame:
    v = vivo.vigente(fecha)
    return v.coche if v else _coche_disco(fecha)


def informe(fecha: str) -> dict:
    v = vivo.vigente(fecha)
    return v.informe if v else _informe_disco(fecha)


@lru_cache(maxsize=40)
def _tren_disco(fecha: str) -> pd.DataFrame:
    f = DATA / f"ocupacion_tren_{fecha}.parquet"
    if not f.exists():
        raise HTTPException(404, f"No hay ocupación generada para {fecha}")
    return pd.read_parquet(f)


@lru_cache(maxsize=10)
def _coche_disco(fecha: str) -> pd.DataFrame:
    f = DATA / f"ocupacion_coche_{fecha}.parquet"
    return pd.read_parquet(f) if f.exists() else pd.DataFrame()


@lru_cache(maxsize=40)
def _informe_disco(fecha: str) -> dict:
    f = DATA / f"informe_{fecha}.json"
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}


def limpio(v):
    """Convierte valores de pandas/numpy a JSON (NaN → None)."""
    if isinstance(v, dict):
        return {k: limpio(x) for k, x in v.items()}
    if isinstance(v, list):
        return [limpio(x) for x in v]
    if v is None or (isinstance(v, float) and v != v):
        return None
    if hasattr(v, "item"):
        v = v.item()
        return None if isinstance(v, float) and v != v else v
    return v


def sin_tag(x: str | None) -> str | None:
    if x is None:
        return None
    return x.split(f"{TAG}_", 1)[1] if f"{TAG}_" in x else x


def mas_min(hhmm: str, minutos: float | None) -> str:
    h, m = map(int, hhmm.split(":"))
    t = h * 60 + m + round((minutos or 0))
    return f"{(t // 60) % 24:02d}:{t % 60:02d}"


def llegada_min(r: dict) -> int:
    """Minutos desde el inicio del día de servicio hasta la llegada estimada (sin dar la vuelta a las 24 h)."""
    h, m = map(int, r["baja"]["hora_programada"].split(":"))
    return h * 60 + m + (r["estado"]["retraso_min"] or 0)


def trazabilidad(fecha: str, fila: pd.Series | None = None) -> dict:
    inf = informe(fecha)
    return dict(
        fuente=FUENTE, fecha=fecha, version_gtfs=inf.get("version_gtfs"),
        ocupacion_generada_utc=inf.get("generado_utc"),
        tiempo_real_capturado=inf.get("hay_tiempo_real"),
        etiquetas=dict(
            ocupacion=None if fila is None else fila.etiqueta_ocupacion,
            reparto_por_coche="SIMULADO", modelo_tren="INFERIDO",
            accesibilidad="REAL (GTFS de Renfe)",
            retrasos_y_cancelaciones="REAL (GTFS-RT capturado)" if inf.get("hay_tiempo_real") else "SIN DATO (día futuro: solo horario)",
        ),
        aviso="La ocupación es una estimación: Renfe no publica la ocupación real de los trenes.",
    )


# ----------------------------------------------------------------------------- lógica
def resumen_viaje(fecha: str, trip_id: str, desde: str | None = None, hasta: str | None = None) -> dict:
    d = tren(fecha)
    v = d[d.trip_id == trip_id].sort_values("stop_sequence")
    if v.empty:
        raise HTTPException(404, f"Viaje {trip_id} no encontrado el {fecha}")
    if desde and desde in set(v.stop_id):
        v = v[v.stop_sequence >= v[v.stop_id == desde].stop_sequence.iloc[0]]
    if hasta and hasta in set(v.stop_id):
        v = v[v.stop_sequence <= v[v.stop_id == hasta].stop_sequence.iloc[0]]
    sube, baja = v.iloc[0], v.iloc[-1]
    tramo = v.iloc[:-1] if len(v) > 1 else v  # ocupación entre paradas: al salir de cada una
    hay = bool(sube.con_dato_ocupacion) and not bool(sube.cancelado)
    peor = tramo.loc[tramo.ocupacion_pct.idxmax()] if hay and tramo.ocupacion_pct.notna().any() else None

    coches = []
    if hay:
        c = coche(fecha)
        c = c[(c.trip_id == trip_id) & (c.stop_id == sube.stop_id)].sort_values("coche")
        coches = [dict(coche=int(r.coche), unidad=int(r.unidad), zona_accesible=bool(r.es_coche_pmr),
                       ocupacion_pct=r.ocupacion_pct, occupancy_status=r.occupancy_status,
                       nivel=NIVEL_SBB.get(r.occupancy_status)) for r in c.itertuples()]
    mejor = min(coches, key=lambda x: x["ocupacion_pct"]) if coches else None
    pmr = [x for x in coches if x["zona_accesible"]]

    retraso_min = round(sube.retraso_tipico_s / 60) if pd.notna(sube.retraso_tipico_s) else None
    return limpio(dict(
        trip_id=trip_id, linea=sube.linea, fecha=fecha,
        tren=dict(modelo=sube.modelo, composicion=sube.composicion, coches=sube.coches,
                  longitud_m=sube.longitud_m, plazas_sentadas=sube.plazas_sentadas,
                  capacidad_total=sube.capacidad_total, plazas_pmr=sube.plazas_pmr,
                  accesible=sube.tren_accesible),
        estado=dict(cancelado=bool(sube.cancelado), retraso_min=retraso_min,
                    nota_retraso="Renfe publica un único retraso por viaje, no una previsión parada a parada."),
        sube=dict(stop_id=sube.stop_id, estacion=sube.estacion, hora_programada=sube.hora_programada,
                  hora_estimada=mas_min(sube.hora_programada, retraso_min),
                  accesibilidad=sube.estacion_accesible, aviso_ascensor=bool(sube.aviso_ascensor)),
        baja=dict(stop_id=baja.stop_id, estacion=baja.estacion, hora_programada=baja.hora_programada,
                  hora_estimada=mas_min(baja.hora_programada, retraso_min),
                  accesibilidad=baja.estacion_accesible, aviso_ascensor=bool(baja.aviso_ascensor)),
        ocupacion=dict(
            disponible=hay, texto=sube.ocupacion_texto,
            al_subir=dict(ocupacion_pct=sube.ocupacion_pct, occupancy_status=sube.occupancy_status,
                          nivel=NIVEL_SBB.get(sube.occupancy_status)),
            peor_tramo=None if peor is None else dict(
                desde=peor.estacion, hora=peor.hora_programada, ocupacion_pct=peor.ocupacion_pct,
                occupancy_status=peor.occupancy_status, nivel=NIVEL_SBB.get(peor.occupancy_status),
                texto=peor.ocupacion_texto),
            coches=coches,
            coche_recomendado=mejor and dict(coche=mejor["coche"], ocupacion_pct=mejor["ocupacion_pct"]),
            coche_accesible=pmr and dict(coches=[x["coche"] for x in pmr],
                                         ocupacion_pct=max(x["ocupacion_pct"] for x in pmr),
                                         estado=sube.estado_espacio_pmr),
        ),
        paradas=[dict(stop_id=r.stop_id, estacion=r.estacion, hora_programada=r.hora_programada,
                      ocupacion_pct=r.ocupacion_pct, nivel=NIVEL_SBB.get(r.occupancy_status),
                      accesibilidad=r.estacion_accesible) for r in v.itertuples()],
        trazabilidad=trazabilidad(fecha, sube),
    ))


def salidas_df(fecha: str, stop_id: str, desde_hora: str, destino: str | None) -> pd.DataFrame:
    d = tren(fecha)
    s = d[(d.stop_id == stop_id) & (d.hora_programada >= desde_hora)]
    if destino:
        dest = d[d.stop_id == destino].set_index("trip_id").stop_sequence
        s = s[s.trip_id.isin(dest.index)]
        s = s[s.trip_id.map(dest) > s.stop_sequence]
    return s.sort_values("hora_programada")


def mensaje(previsto: dict, alternativa: dict | None) -> str:
    """Lenguaje claro, frases cortas, cifras siempre del dato. Nunca se inventa la causa."""
    sube, baja = previsto["sube"], previsto["baja"]
    if previsto["estado"]["cancelado"]:
        txt = (f"Tu tren de las {sube['hora_programada']} a {baja['estacion']} está cancelado. "
               "Renfe no ha comunicado la causa.")
    elif (previsto["estado"]["retraso_min"] or 0) >= 3:
        txt = (f"Tu tren de las {sube['hora_programada']} circula con unos {previsto['estado']['retraso_min']} min "
               f"de retraso. Llegarás hacia las {baja['hora_estimada']}.")
    else:
        return f"Tu tren de las {sube['hora_programada']} circula según lo previsto."
    if alternativa:
        a = alternativa
        sale = a["sube"]["hora_programada"]
        if a["sube"]["hora_estimada"] != sale:
            sale += f" (sale hacia las {a['sube']['hora_estimada']})"
        txt += f" Te proponemos el de las {sale}: llega hacia las {a['baja']['hora_estimada']}"
        if a["ocupacion"]["disponible"]:
            txt += f" y, según nuestra estimación, {FRASE[a['ocupacion']['al_subir']['occupancy_status']]}"
        txt += "."
        if a["ocupacion"].get("coche_accesible"):
            txt += f" La zona accesible está en el coche {', '.join(map(str, a['ocupacion']['coche_accesible']['coches']))}."
    return txt


# ----------------------------------------------------------------------------- rutas
@app.get("/health")
def health():
    fechas = sorted(p.stem.replace("ocupacion_tren_", "") for p in DATA.glob("ocupacion_tren_*.parquet"))
    return {"ok": True, "fechas_disponibles": fechas, "motis_url": MOTIS_URL}


@app.get("/v1/ocupacion/viaje")
def ocupacion_viaje(trip_id: str, fecha: str, desde: str | None = None, hasta: str | None = None):
    """Ocupación de un viaje. Acepta IDs de GTFS o de MOTIS (renfe-cercanias_<id>)."""
    return resumen_viaje(fecha, sin_tag(trip_id), sin_tag(desde), sin_tag(hasta))


@app.get("/v1/salidas")
def salidas(stop_id: str = "18000", fecha: str = Query(...), desde_hora: str = "00:00",
            destino: str | None = None, n: int = 10):
    """Próximas salidas desde una estación (por defecto Atocha), con ocupación y accesibilidad."""
    stop_id, destino = sin_tag(stop_id), sin_tag(destino)
    s = salidas_df(fecha, stop_id, desde_hora, destino).head(n)
    return {"estacion": stop_id, "fecha": fecha,
            "salidas": [resumen_viaje(fecha, t, stop_id, destino) for t in s.trip_id],
            "trazabilidad": trazabilidad(fecha)}


@app.get("/v1/escenario")
def escenario(origen: str = "18000", destino: str = "60200", fecha: str = "2026-12-11",
              hora: str = "16:00", alternativas: int = 2):
    """Ciclo completo de la demo: tren previsto → incidencia → mensaje claro → alternativas.

    Solo trenes directos de Cercanías (la ruta multimodal la calcula MOTIS). Si el tren previsto
    está cancelado o lleva ≥ 3 min de retraso, propone los siguientes trenes no cancelados que
    llegan al destino, ordenados por hora estimada de llegada.
    """
    origen, destino = sin_tag(origen), sin_tag(destino)
    s = salidas_df(fecha, origen, hora, destino)
    if s.empty:
        raise HTTPException(404, "No hay trenes directos después de esa hora")
    previsto = resumen_viaje(fecha, s.trip_id.iloc[0], origen, destino)
    cancelado = previsto["estado"]["cancelado"]
    hay_incidencia = cancelado or (previsto["estado"]["retraso_min"] or 0) >= 3
    # Con retraso, solo vale una alternativa que llegue ANTES que el tren retrasado (principio 5).
    limite = None if cancelado else llegada_min(previsto)
    alts, descartadas = [], 0
    if hay_incidencia:
        for t in s.trip_id.iloc[1:10]:
            r = resumen_viaje(fecha, t, origen, destino)
            if r["estado"]["cancelado"]:
                continue
            if limite is not None and llegada_min(r) >= limite:
                descartadas += 1
                continue
            r["motivo_recomendacion"] = (
                "Tren directo, sin transbordos. "
                + (f"Llega {limite - llegada_min(r)} min antes que tu tren. " if limite is not None else "")
                + ("Tren accesible con zona PMR. " if r["tren"]["accesible"] == "accesible" else "Tren NO accesible. ")
                + (f"Ocupación estimada: {r['ocupacion']['texto'].lower()}." if r["ocupacion"]["disponible"] else "Sin dato de ocupación."))
            alts.append(r)
        alts.sort(key=llegada_min)
        alts = alts[:alternativas]
    msg = mensaje(previsto, alts[0] if alts else None)
    if hay_incidencia and not alts and not cancelado:
        msg += " Seguir en tu tren es la mejor opción: los siguientes trenes directos llegan más tarde."
    return limpio(dict(
        escenario=f"{previsto['sube']['estacion']} → {previsto['baja']['estacion']}, {fecha} desde las {hora}",
        incidencia=hay_incidencia, mensaje=msg,
        tren_previsto=previsto, alternativas=alts,
        nota="Incidencia REAL del día (GTFS-RT capturado por el equipo); ocupación ESTIMADA.",
    ))


def enriquecer_plan(plan: dict) -> dict:
    """Añade `ocupacion_g2` a cada tramo de Cercanías de una respuesta de MOTIS /api/v*/plan."""
    for it in plan.get("itineraries", []):
        for leg in it.get("legs", []):
            tid = leg.get("tripId") or ""
            if f"{TAG}_" not in tid:
                continue
            m = re.match(r"(\d{8})_", tid)
            if m:
                fecha = f"{m[1][:4]}-{m[1][4:6]}-{m[1][6:]}"
            else:
                t = leg.get("scheduledStartTime") or leg.get("startTime")
                fecha = datetime.fromisoformat(t.replace("Z", "+00:00")).astimezone(MADRID).date().isoformat()
            try:
                leg["ocupacion_g2"] = resumen_viaje(fecha, sin_tag(tid), sin_tag(leg.get("from", {}).get("stopId")),
                                                    sin_tag(leg.get("to", {}).get("stopId")))
            except HTTPException as e:
                leg["ocupacion_g2"] = {"disponible": False, "motivo": e.detail}
    return plan


@app.post("/v1/enriquecer")
def enriquecer(plan: dict = Body(...)):
    """Recibe la respuesta de MOTIS /plan tal cual y la devuelve con la ocupación añadida."""
    return enriquecer_plan(plan)


@app.get("/v1/plan")
async def plan(request: Request):
    """Proxy de MOTIS /api/v6/plan (mismos parámetros) con la ocupación ya añadida."""
    async with httpx.AsyncClient(timeout=30) as cli:
        try:
            r = await cli.get(f"{MOTIS_URL}/api/v6/plan", params=dict(request.query_params))
        except httpx.HTTPError as e:
            raise HTTPException(502, f"MOTIS no responde en {MOTIS_URL}: {e}. Usa /v1/escenario como plan B.")
    if r.status_code != 200:
        raise HTTPException(r.status_code, r.text[:500])
    return enriquecer_plan(r.json())


# ----------------------------------------------------------------------------- alternativas
# Planificador propio (Dijkstra dependiente del tiempo) sobre Renfe + CRTM, con las incidencias
# REALES de Cercanías y, si se pide, un corte de línea SIMULADO. Es independiente de MOTIS:
# sirve de plan B en la demo y para explicar el algoritmo. Ver alternativas/planificador.py.
import copy as _copy  # noqa: E402

from alternativas import planificador as _plan  # noqa: E402
from alternativas.red import construir as _construir  # noqa: E402


@lru_cache(maxsize=12)
def _red(fecha: str):
    return _construir(fecha)


def _precargar():
    """Construye en segundo plano las redes de los días de los experimentos (la primera vez tarda ~30 s por día)."""
    import threading
    dias = os.environ.get("RED_PRECARGA", "2026-12-11,2026-12-14,2026-12-10,2026-12-09,2026-12-12,2026-12-08,2026-12-22")
    def run():
        for f in filter(None, dias.split(",")):
            try:
                _red(f.strip())
            except Exception as e:  # noqa: BLE001 — un día sin datos no debe tumbar la API
                print(f"[precarga] {f}: {e}", flush=True)
    threading.Thread(target=run, daemon=True).start()


_precargar()


def _gid(x: str) -> str:
    """Acepta 'renfe:18000', '18000' o el formato de MOTIS 'renfe-cercanias_18000'."""
    if ":" in x:
        return x
    return f"renfe:{sin_tag(x)}"


@app.get("/v1/alternativas")
def alternativas(origen: str = "18000", destino: str = "60200", fecha: str = "2026-12-11",
                 hora: str = "16:00", perfil: str = Query("estandar", pattern="^(estandar|silla)$"),
                 corte: str | None = Query(None, description="SIMULADO: LINEA,HH:MM,HH:MM[,ESTACION_A,ESTACION_B], "
                                                     "p. ej. C3,15:30,18:30 (toda la línea) o "
                                                     "C3,15:30,18:30,60102,60103 (interrumpida entre Getafe Industrial y Pinto)"),
                 retraso: str | None = Query(None, description="SIMULADO: TRIP_ID,MIN. Retrasa ese tren MIN minutos "
                                                       "(p. ej. el tren del viajero detenido en una estación); se "
                                                       "aplica después del corte, así que ese tren sigue circulando")):
    """Alternativas multimodales ante una incidencia (Cercanías, regional, Metro y autobuses del CRTM).

    Devuelve opciones con distintos criterios (recomendada, sin Cercanías, sin tren, menos transbordos,
    otra combinación de autobús, tren + autobús puente si el corte es de un tramo, esperar al siguiente
    Cercanías, taxi + tren y taxi directo con precio ESTIMADO), la decisión «¿espero o cambio?» con sus
    cifras, el motivo de cada opción, su accesibilidad tramo a tramo y, en los tramos de Cercanías Civia,
    la ocupación estimada y el coche accesible.
    """
    try:
        red = _red(fecha)
    except FileNotFoundError as e:
        raise HTTPException(404, str(e))
    inc = _copy.deepcopy(_plan.incidencias_reales(fecha))
    corte_info, otro_lado = None, None
    if corte:
        c = [x.strip() for x in corte.split(",")]
        if len(c) not in (3, 5):
            raise HTTPException(422, "corte debe ser LINEA,HH:MM,HH:MM o LINEA,HH:MM,HH:MM,ESTACION_A,ESTACION_B")
        tramo = (_gid(c[3]), _gid(c[4])) if len(c) == 5 else None
        try:
            n = _plan.aplicar_corte(red, inc, c[0], c[1], c[2], tramo)
            otro_lado = _plan.lado_destino(red, tramo, _gid(origen)) if tramo else None
        except KeyError as e:
            raise HTTPException(404, str(e))
        P = red.paradas
        corte_info = dict(linea=c[0], desde=c[1], hasta=c[2], viajes_afectados=n, etiqueta="SIMULADO",
                          tramo=[P.nombre[_plan.nodo(red, g)] for g in tramo] if tramo else None)
    retraso_info = None
    if retraso:
        try:
            tid, minutos = retraso.rsplit(",", 1)
            minutos = int(minutos)
        except ValueError:
            raise HTTPException(422, "retraso debe ser TRIP_ID,MIN")
        n = 0
        for v_ in red.viajes:
            if v_["trip_id"] == tid or v_["base_trip"] == tid:
                inc[v_["trip_id"]] = {"cancelado": False, "retraso_s": minutos * 60, "simulado": True}
                n += 1
        if not n:
            raise HTTPException(404, f"El tren {tid} no está en la red del {fecha}")
        retraso_info = dict(trip_id=tid, minutos=minutos, etiqueta="SIMULADO")
    try:
        pl = _plan.plan(red, _gid(origen), _gid(destino), hora, inc, perfil, otro_lado=otro_lado)
    except KeyError as e:
        raise HTTPException(404, str(e))
    ops = pl["opciones"]
    for op in ops:
        for t in op["tramos"]:
            if t["modo"] == "cercanias":
                try:
                    r = resumen_viaje(fecha, t["trip_id"], t["desde_id"].split(":", 1)[1], t["hasta_id"].split(":", 1)[1])
                    t["ocupacion"] = r["ocupacion"]
                except HTTPException:
                    t["ocupacion"] = {"disponible": False}
    return limpio(dict(
        origen=origen, destino=destino, fecha=fecha, hora=hora, perfil=perfil,
        incidencias="REAL (cancelaciones y retrasos de Cercanías del GTFS-RT capturado)",
        corte=corte_info, retraso_simulado=retraso_info, decision=pl["decision"], aviso_accesibilidad=_plan.aviso_perfil(ops, perfil), opciones=ops,
        avisos_datos=getattr(red, "avisos", []),
        algoritmo="Dijkstra dependiente del tiempo sobre paradas (viajes con horario + transbordos a pie ≤ 400 m)",
        fuente=_plan.FUENTE, fuente_taxi=_plan.FUENTE_TAXI,
    ))


# ----------------------------------------------------------------------------- día completo
@app.get("/v1/dia")
def dia(origen: str = "18000", destino: str = "60200", fecha: str = "2026-12-11"):
    """Todas las salidas directas del día entre origen y destino, con su ocupación (para comparar horas y días)."""
    origen, destino = sin_tag(origen), sin_tag(destino)
    d = tren(fecha)
    s = salidas_df(fecha, origen, "00:00", destino)
    seq_dest = d[d.stop_id == destino].set_index("trip_id").stop_sequence
    out = []
    for r in s.itertuples():
        v = d[(d.trip_id == r.trip_id) & (d.stop_sequence >= r.stop_sequence) & (d.stop_sequence < seq_dest[r.trip_id])]
        peor = v.ocupacion_pct.max() if v.ocupacion_pct.notna().any() else None
        llega = d[(d.trip_id == r.trip_id) & (d.stop_id == destino)].hora_programada.iloc[0]
        ret = round(r.retraso_tipico_s / 60) if pd.notna(r.retraso_tipico_s) else 0
        out.append(dict(
            trip_id=r.trip_id, linea=r.linea, hora=r.hora_programada, llegada=llega, retraso_min=ret,
            cancelado=bool(r.cancelado), con_dato=bool(r.con_dato_ocupacion), modelo=r.modelo,
            ocupacion_pct=r.ocupacion_pct, peor_tramo_pct=peor,
            nivel=NIVEL_SBB.get(r.occupancy_status), texto=r.ocupacion_texto,
        ))
    return limpio(dict(origen=origen, destino=destino, fecha=fecha, tipo_dia=informe(fecha).get("tipo_dia"),
                       salidas=out, trazabilidad=trazabilidad(fecha)))


# ----------------------------------------------------------------------------- web
from fastapi.responses import RedirectResponse  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402

app.mount("/app", StaticFiles(directory=AQUI.parent / "web", html=True), name="web")


@app.get("/", include_in_schema=False)
def inicio():
    return RedirectResponse("/app/")


# Mapa en tiempo real de Cercanías Madrid (posiciones y retrasos REALES de Renfe): api/mapa.py
from . import mapa as _mapa  # noqa: E402

app.include_router(_mapa.router)
