// Adaptador a la API del Grupo 2 (ocupación estimada + alternativas multimodales).
// Convierte sus respuestas en los mismos datos que usan las pantallas (DatosViaje), así que
// la app funciona igual con backend o sin él (plan B: DATOS_MOCK).
//
// Configuración (variables VITE_*, en .env.local):
//   VITE_API_URL           http://localhost:8000   (sin ella, la app usa los datos simulados)
//   VITE_DEMO_FECHA        2026-12-11   día de servicio que se repite en la demo
//   VITE_DEMO_HORA         16:10        se elige el primer tren directo desde esta hora
//   VITE_DEMO_ORIGEN       18000        Madrid-Atocha Cercanías (stop_id de Renfe)
//   VITE_DEMO_DESTINO      60200        Aranjuez
//   VITE_DEMO_PARADA       60103        Pinto: donde el tren se detiene (incidencia SIMULADA)
//   VITE_DEMO_RETRASO      15           minutos de retraso de la incidencia SIMULADA
//   VITE_DEMO_COCHE        2            coche en el que va el viajero

import {
  minutosEntre,
  sumarMin,
  type Acceso,
  type Accesibilidad,
  type Alternativa,
  type Coche,
  type DatosViaje,
  type Etiqueta,
  type Modo,
  type NivelOcupacion,
  type Parada,
  type SalidaResumen,
  type TramoHorario,
  PARADAS as PARADAS_MOCK,
} from "@/lib/viaje";

const env = import.meta.env;

export const API_URL: string | undefined =
  (env["VITE_API_URL"] as string | undefined)?.replace(/\/$/, "") || undefined;

/**
 * API estática: VITE_API_URL relativa (p. ej. «/demo-api»). Las respuestas del escenario C3 van
 * como archivos en public/demo-api y el mapa en vivo lo sirve la ruta de servidor /api/vivo de la
 * propia app. Así la app se despliega sola (Vercel, Lovable) sin el backend Python.
 */
export const API_ESTATICA = Boolean(API_URL?.startsWith("/"));

export const DEMO = {
  fecha: (env["VITE_DEMO_FECHA"] as string | undefined) ?? "2026-12-11",
  hora: (env["VITE_DEMO_HORA"] as string | undefined) ?? "16:10",
  origen: (env["VITE_DEMO_ORIGEN"] as string | undefined) ?? "18000",
  destino: (env["VITE_DEMO_DESTINO"] as string | undefined) ?? "60200",
  parada: (env["VITE_DEMO_PARADA"] as string | undefined) ?? "60103",
  retraso: Number(env["VITE_DEMO_RETRASO"] ?? 15),
  coche: Number(env["VITE_DEMO_COCHE"] ?? 2),
};

// ------------------------------------------------------------------ tipos de la API (lo que usamos)

interface ApiCoche {
  coche: number;
  zona_accesible: boolean;
  ocupacion_pct: number;
  occupancy_status: string;
}

interface ApiOcupacion {
  disponible: boolean;
  texto?: string;
  al_subir?: { occupancy_status?: string };
  coches?: ApiCoche[];
  coche_accesible?: { coches: number[] } | [];
}

interface ApiParadaViaje {
  stop_id: string;
  estacion: string;
  hora_programada: string;
  accesibilidad?: string;
}

interface ApiViaje {
  trip_id: string;
  linea: string;
  fecha: string;
  tren: { modelo?: string; coches?: number; accesible?: string };
  estado: { cancelado: boolean; retraso_min: number | null };
  sube: { estacion: string; hora_programada: string; accesibilidad?: string };
  baja: {
    estacion: string;
    hora_programada: string;
    accesibilidad?: string;
    aviso_ascensor?: boolean;
  };
  ocupacion: ApiOcupacion;
  paradas: ApiParadaViaje[];
  trazabilidad?: { fuente?: string };
}

interface ApiTramo {
  modo: string;
  trip_id?: string;
  /** Solo taxi (ESTIMADO). */
  km?: number;
  euros_min?: number;
  euros_max?: number;
  tarifa?: string;
  espera_min?: number;
  linea?: string;
  nombre_linea?: string;
  desde: string;
  hasta: string;
  metros?: number;
  salida: string;
  llegada: string;
  paradas?: number;
  retraso_min?: number;
  accesibilidad?: { vehiculo?: string; subida?: string; bajada?: string };
  etiqueta_horario?: string;
  etiqueta_retraso?: string;
  ocupacion?: ApiOcupacion;
}

interface ApiOpcion {
  salida: string;
  llegada: string;
  transbordos: number;
  modos: string[];
  accesible: string;
  avisos_accesibilidad: string[];
  tramos: ApiTramo[];
  criterio: string;
  motivo: string;
  privado?: boolean;
  coste_taxi_eur?: [number, number] | null;
}

interface ApiAlternativas {
  opciones: ApiOpcion[];
  fuente?: string;
  fuente_taxi?: string;
  decision?: { recomendacion: string; texto: string };
}

// ------------------------------------------------------------------ utilidades

async function get<T>(
  ruta: string,
  params: Record<string, string | number>,
  signal?: AbortSignal,
): Promise<T> {
  const q = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  const r = await fetch(`${API_URL}${ruta}?${q}`, { signal: signal ?? null });
  if (!r.ok) throw new Error(`${ruta}: HTTP ${r.status}`);
  return (await r.json()) as T;
}

/** GTFS-RT occupancy_status → nivel de 3 pasos de la app (cuenta los asientos, no solo el %). */
export function nivelDeStatus(status: string | undefined): NivelOcupacion | undefined {
  switch (status) {
    case "EMPTY":
    case "MANY_SEATS_AVAILABLE":
      return "baja";
    case "FEW_SEATS_AVAILABLE":
      return "media";
    case "STANDING_ROOM_ONLY":
    case "CRUSHED_STANDING_ROOM_ONLY":
    case "FULL":
      return "alta";
    default:
      return undefined;
  }
}

/** Reparte n paradas a lo largo del trazado esquemático del mapa (el mismo dibujo que la maqueta). */
function colocarEnMapa(nombres: { nombre: string; hora: string }[]): Parada[] {
  const base = PARADAS_MOCK;
  const seg = base.slice(1).map((p, i) => Math.hypot(p.x - base[i]!.x, p.y - base[i]!.y));
  const total = seg.reduce((a, b) => a + b, 0);
  return nombres.map((p, i) => {
    let d = nombres.length > 1 ? (total * i) / (nombres.length - 1) : 0;
    let k = 0;
    while (k < seg.length - 1 && d > seg[k]!) d -= seg[k++]!;
    const a = base[k]!;
    const b = base[k + 1] ?? a;
    const f = seg[k] ? Math.min(d / seg[k]!, 1) : 0;
    return { ...p, x: Math.round(a.x + (b.x - a.x) * f), y: Math.round(a.y + (b.y - a.y) * f) };
  });
}

function cochesDe(oc: ApiOcupacion | undefined): Coche[] {
  return (oc?.coches ?? []).map((c) => ({
    numero: c.coche,
    ocupacion: Math.round(c.ocupacion_pct),
    nivel: nivelDeStatus(c.occupancy_status),
    servicios: c.zona_accesible ? (["pmr"] as const) : [],
  }));
}

function modoDe(m: string): Modo {
  if (m === "pie") return "pie";
  if (m === "taxi") return "taxi";
  if (m === "cercanias" || m === "regional" || m === "tren") return "tren";
  if (m === "metro" || m === "metro_ligero") return "metro";
  return "bus";
}

const NOMBRE_MODO: Record<string, string> = {
  cercanias: "Cercanías",
  regional: "Regional",
  metro: "Metro",
  metro_ligero: "Metro Ligero",
  urbano: "Autobús urbano",
  interurbano: "Autobús interurbano",
  emt: "Autobús EMT",
  taxi: "Taxi",
};

function nombreModo(m: string): string {
  return NOMBRE_MODO[m] ?? "Autobús";
}

/** Tramos con horario continuo desde «desde», intercalando las esperas, para que todo cuadre. */
function tramosDe(op: ApiOpcion, desde: string): TramoHorario[] {
  const out: TramoHorario[] = [];
  let t = desde;
  const push = (tr: Omit<TramoHorario, "inicio" | "fin">) => {
    if (tr.minutos <= 0) return;
    out.push({ ...tr, inicio: t, fin: sumarMin(t, tr.minutos) });
    t = sumarMin(t, tr.minutos);
  };
  for (const tr of op.tramos) {
    const espera = minutosEntre(t, tr.salida);
    if (tr.modo !== "pie" && espera > 0) {
      push({ modo: "espera", descripcion: `Espera en ${tr.desde}`, minutos: espera });
    }
    const inicio = minutosEntre(t, tr.salida) > 0 ? tr.salida : t;
    const minutos = Math.max(minutosEntre(inicio, tr.llegada), 0);
    if (tr.modo === "pie") {
      push({
        modo: "pie",
        descripcion: tr.metros
          ? `A pie hasta ${tr.hasta === "Destino" ? "el destino" : tr.hasta} (${tr.metros} m)`
          : `A pie hasta ${tr.hasta}`,
        minutos: Math.max(minutos, tr.metros && tr.metros > 40 ? 1 : 0),
      });
      continue;
    }
    if (tr.modo === "taxi") {
      push({
        modo: "taxi",
        descripcion: `Taxi hasta ${tr.hasta}${tr.km ? ` (unos ${Math.round(tr.km)} km)` : ""}`,
        detalle: [
          tr.euros_min != null
            ? `${tr.euros_min}–${tr.euros_max} € ESTIMADO (tarifa ${tr.tarifa ?? "T1"})`
            : undefined,
          tr.espera_min ? `incluye ${tr.espera_min} min hasta encontrar taxi` : undefined,
          "sin tráfico en tiempo real",
        ]
          .filter(Boolean)
          .join(" · "),
        minutos,
      });
      continue;
    }
    const ocup = tr.ocupacion?.disponible
      ? `Ocupación estimada: ${tr.ocupacion.texto?.toLowerCase()}`
      : undefined;
    const accesible =
      tr.ocupacion?.coche_accesible && !Array.isArray(tr.ocupacion.coche_accesible)
        ? `zona accesible en el coche ${tr.ocupacion.coche_accesible.coches.join(", ")}`
        : undefined;
    push({
      modo: modoDe(tr.modo),
      linea: tr.linea,
      descripcion: `${nombreModo(tr.modo)} ${tr.linea ?? ""} · ${tr.desde} → ${tr.hasta}`.replace(
        /\s+/g,
        " ",
      ),
      detalle:
        [
          tr.paradas ? `${tr.paradas} paradas` : undefined,
          tr.retraso_min ? `+${tr.retraso_min} min` : undefined,
          [ocup, accesible].filter(Boolean).join(" · ") || undefined,
        ]
          .filter(Boolean)
          .join(" · ") || undefined,
      minutos,
    });
  }
  return out;
}

function accesibilidadDe(op: ApiOpcion): { estado: Accesibilidad; accesos: Acceso[] } {
  const accesos: Acceso[] = op.avisos_accesibilidad.map((texto) => ({
    texto,
    estado: "barrera" as const,
  }));
  if (op.accesible === "sí") {
    return {
      estado: "verificada",
      accesos: [
        { texto: "Accesible en todos los tramos según el GTFS de Renfe y CRTM.", estado: "ok" },
      ],
    };
  }
  if (op.accesible === "no") return { estado: "con-barreras", accesos };
  return {
    estado: "no-verificada",
    accesos: accesos.length
      ? accesos
      : [{ texto: "Sin datos de accesibilidad en algún tramo.", estado: "sin-info" }],
  };
}

// ------------------------------------------------------------------ carga principal

export async function cargarDatosBackend(signal?: AbortSignal): Promise<DatosViaje> {
  const esc = await get<{ tren_previsto: ApiViaje }>(
    "/v1/escenario",
    {
      origen: DEMO.origen,
      destino: DEMO.destino,
      fecha: DEMO.fecha,
      hora: DEMO.hora,
      alternativas: 0,
    },
    signal,
  );
  const v = esc.tren_previsto;
  let px = v.paradas.findIndex((p) => p.stop_id === DEMO.parada);
  if (px <= 0 || px >= v.paradas.length - 1) px = Math.floor(v.paradas.length * 0.6);
  const actual = v.paradas[px]!;
  const horaActual = actual.hora_programada;
  const llegada = v.baja.hora_programada;
  const retraso = DEMO.retraso;
  const linea = v.linea;

  // Ocupación por coche al salir de la parada actual, y alternativas desde ella con la línea
  // cortada mientras dura la incidencia SIMULADA.
  const [ahora, alts, lista] = await Promise.all([
    get<ApiViaje>(
      "/v1/ocupacion/viaje",
      { trip_id: v.trip_id, fecha: DEMO.fecha, desde: actual.stop_id, hasta: DEMO.destino },
      signal,
    ).catch(() => v),
    get<ApiAlternativas>(
      "/v1/alternativas",
      {
        origen: actual.stop_id,
        destino: DEMO.destino,
        fecha: DEMO.fecha,
        hora: horaActual,
        corte: `${linea},${horaActual},${sumarMin(horaActual, retraso)}`,
        retraso: `${v.trip_id},${retraso}`,
      },
      signal,
    ).catch((): ApiAlternativas => ({ opciones: [] })),
    // Trenes directos en torno a la hora pedida (incluye cancelaciones REALES de ese día).
    get<{ salidas: ApiViaje[] }>(
      "/v1/salidas",
      {
        stop_id: DEMO.origen,
        fecha: DEMO.fecha,
        desde_hora: sumarMin(DEMO.hora, -10),
        destino: DEMO.destino,
      },
      signal,
    ).catch(() => ({ salidas: [v] })),
  ]);

  const salidas: SalidaResumen[] = lista.salidas.slice(0, 4).map((s) => {
    const r = s.estado.retraso_min ?? 0;
    return {
      id: s.trip_id,
      salida: s.sube.hora_programada,
      llegada: s.baja.hora_programada,
      retrasoMin: r >= 3 ? r : 0,
      cancelado: s.estado.cancelado,
      accesible: s.tren.accesible === "accesible",
      nivel: s.ocupacion.disponible
        ? nivelDeStatus(s.ocupacion.al_subir?.occupancy_status)
        : undefined,
      textoOcupacion: s.ocupacion.disponible ? s.ocupacion.texto : undefined,
      esElTuyo: s.trip_id === v.trip_id,
    };
  });

  let coches = cochesDe(ahora.ocupacion);
  if (!coches.length) coches = cochesDe(v.ocupacion);
  const nCoches = v.tren.coches ?? coches.length;
  const cocheUsuario = Math.min(Math.max(DEMO.coche, 1), Math.max(nCoches, 1));
  const cocheAcc = coches.filter((c) => c.servicios.includes("pmr")).map((c) => c.numero);
  const llegadaConRetraso = sumarMin(llegada, retraso);
  const destino = v.paradas.length - 1;

  // Opción 1: seguir en el tren (la misma que ve quien va dentro).
  const minTren = minutosEntre(horaActual, llegada);
  const continuar: Alternativa = {
    id: "continuar",
    etiquetas: [],
    modo: "tren",
    tipo: `Cercanías ${linea}`,
    operador: `Renfe Cercanías · Línea ${linea}`,
    titulo: "Continuar en este tren",
    estadoInfo: "Horario REAL (GTFS) · retraso SIMULADO",
    tramos: [
      {
        modo: "espera",
        descripcion: `Tren detenido en ${actual.estacion}`,
        minutos: retraso,
        inicio: horaActual,
        fin: sumarMin(horaActual, retraso),
      },
      {
        modo: "tren",
        linea,
        descripcion: `${linea} ${actual.estacion} → ${v.baja.estacion} (${destino - px} paradas)`,
        detalle: v.paradas
          .slice(px + 1)
          .map((p) => p.estacion)
          .join(" → "),
        minutos: minTren,
        inicio: sumarMin(horaActual, retraso),
        fin: llegadaConRetraso,
      },
    ],
    transbordos: 0,
    accesibilidad:
      v.tren.accesible === "accesible" && v.baja.accesibilidad === "accesible"
        ? "verificada"
        : "no-verificada",
    accesos: [
      ...(cocheAcc.length
        ? [
            {
              texto: `Zona accesible en el coche ${cocheAcc.join(", ")} (tren ${v.tren.modelo ?? ""}).`,
              estado: "ok" as const,
            },
          ]
        : []),
      {
        texto: `${v.baja.estacion}: estación ${v.baja.accesibilidad ?? "sin dato de accesibilidad"} según el GTFS de Renfe.`,
        estado: v.baja.accesibilidad === "accesible" ? ("ok" as const) : ("sin-info" as const),
      },
      ...(v.baja.aviso_ascensor
        ? [{ texto: `Aviso de ascensor en ${v.baja.estacion}.`, estado: "barrera" as const }]
        : []),
      { texto: "Sin cambios de andén ni de vehículo.", estado: "ok" },
    ],
    motivo: `Sin transbordos: llegas a las ${llegadaConRetraso}, ${retraso} min tarde.`,
    mapa: { tren: [px, destino] },
    salida: horaActual,
    llegada: llegadaConRetraso,
    duracionMin: retraso + minTren,
    aPieMin: 0,
    esperaMin: retraso,
  };

  // «Seguir en tu tren» ya es la opción «continuar»: no se repite la del planificador.
  const esElMismoTren = (op: ApiOpcion) => {
    const v_ = op.tramos.filter((t) => t.modo !== "pie");
    return v_.length > 0 && v_.every((t) => t.modo === "cercanias" && t.trip_id === v.trip_id);
  };
  const opciones = alts.opciones
    .filter((op) => !esElMismoTren(op))
    .sort((a, b) => Number(Boolean(a.privado)) - Number(Boolean(b.privado)));

  const otras: Alternativa[] = opciones.map((op, i) => {
    const tramos = tramosDe(op, horaActual);
    const acc = accesibilidadDe(op);
    const vehiculos = op.tramos.filter((t) => t.modo !== "pie");
    const lineas = vehiculos.filter((t) => t.linea).map((t) => t.linea!);
    const modos = new Set(vehiculos.map((t) => modoDe(t.modo)));
    const modo: Alternativa["modo"] = modos.has("taxi")
      ? "taxi"
      : modos.has("tren")
        ? "tren"
        : modos.has("metro") && !modos.has("bus")
          ? "metro"
          : "bus";
    const primero = vehiculos[0];
    const llegadaOp = tramos.at(-1)?.fin ?? op.llegada;
    const etiquetaTramo = (t: ApiTramo) =>
      t.modo === "taxi"
        ? "Taxi"
        : modoDe(t.modo) === "tren"
          ? (t.linea ?? "Tren")
          : modoDe(t.modo) === "metro"
            ? `Metro ${t.linea ?? ""}`.trim()
            : `Bus ${t.linea ?? ""}`.trim();
    const soloTren = modos.size === 1 && modos.has("tren");
    const precio = op.coste_taxi_eur
      ? `${op.coste_taxi_eur[0]}–${op.coste_taxi_eur[1]} €`
      : undefined;
    return {
      id: `op-${i + 1}`,
      etiquetas: [],
      modo,
      tipo: op.criterio,
      operador: soloTren
        ? `Renfe · ${lineas.join(", ")}`
        : `${[...new Set(vehiculos.map((t) => nombreModo(t.modo)))].join(" + ")}`,
      titulo:
        soloTren && vehiculos.length === 1 && primero
          ? `Siguiente ${primero.linea} desde ${primero.desde} a las ${primero.salida}`
          : vehiculos.length === 1 && primero?.modo === "taxi"
            ? `Taxi directo hasta ${primero.hasta}`
            : vehiculos.map(etiquetaTramo).join(" → "),
      estadoInfo: [
        ...new Set(
          op.tramos
            .flatMap((t) =>
              t.modo === "taxi"
                ? ["Taxi: tiempo y precio ESTIMADOS"]
                : [t.etiqueta_horario, t.etiqueta_retraso],
            )
            .filter(Boolean),
        ),
      ]
        .map((e) => e!.replace("REAL (GTFS publicado)", "Horario REAL (GTFS)"))
        .join(" · "),
      ...(op.privado ? { privado: true } : {}),
      ...(precio ? { precio } : {}),
      tramos,
      transbordos: op.transbordos,
      accesibilidad: acc.estado,
      accesos: acc.accesos,
      motivo: op.motivo,
      mapa: modos.has("tren") ? { tren: [px, destino] } : { bus: [px, destino] },
      salida: horaActual,
      llegada: llegadaOp,
      duracionMin: minutosEntre(horaActual, llegadaOp),
      aPieMin: tramos.filter((t) => t.modo === "pie").reduce((a, t) => a + t.minutos, 0),
      esperaMin: tramos.filter((t) => t.modo === "espera").reduce((a, t) => a + t.minutos, 0),
    };
  });

  // Etiquetas calculadas, no inventadas: la que antes llega, la de menos transbordos y la
  // recomendada (llegada + 10 min por transbordo, y las accesibles primero).
  const todas = [continuar, ...otras];
  // El taxi (de pago, ESTIMADO) nunca se etiqueta como recomendado ni como el más rápido.
  const publicas = todas.filter((a) => !a.privado);
  const min = (f: (a: Alternativa) => number) => Math.min(...publicas.map(f));
  const llegaMin = (a: Alternativa) => a.duracionMin;
  const puntos = (a: Alternativa) =>
    a.duracionMin + 10 * a.transbordos + (a.accesibilidad === "con-barreras" ? 30 : 0);
  const mejor = publicas.reduce((a, b) => (puntos(b) < puntos(a) ? b : a));
  for (const a of publicas) {
    const et: Etiqueta[] = [];
    if (a === mejor) et.push("recomendada");
    if (llegaMin(a) === min(llegaMin) && a !== mejor) et.push("rapida");
    if (
      a.transbordos === min((x) => x.transbordos) &&
      publicas.filter((x) => x.transbordos === a.transbordos).length === 1
    )
      et.push("menos-transbordos");
    a.etiquetas = et;
  }

  const fecha = new Date(`${DEMO.fecha}T12:00:00`).toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
  });

  return {
    fuente: "backend",
    fecha: DEMO.fecha,
    viaje: {
      origen: v.sube.estacion,
      destino: v.baja.estacion,
      linea,
      tren: v.tren.modelo ?? "Cercanías",
      coches: nCoches,
      salida: v.sube.hora_programada,
      llegada,
      llegadaConRetraso,
      retrasoMin: retraso,
      horaActual,
      paradaActual: actual.estacion,
      cocheUsuario,
    },
    paradas: colocarEnMapa(v.paradas.map((p) => ({ nombre: p.estacion, hora: p.hora_programada }))),
    proximaParada: px,
    coches,
    salidas,
    // Conexiones en destino: siguen siendo un ejemplo, desplazado a la hora real de llegada.
    conexiones: [
      {
        nombre: `Autobús urbano en ${v.baja.estacion} (ejemplo)`,
        hora: sumarMin(llegada, 8),
        siguiente: sumarMin(llegada, 28),
      },
      {
        nombre: `Enlace regional en ${v.baja.estacion} (ejemplo)`,
        hora: sumarMin(llegada, 30),
        siguiente: null,
      },
    ],
    alternativas: todas,
    contextuales: [],
    aviso: `Repetición del ${fecha} · horarios reales · ocupación estimada · incidencia simulada`,
    etiquetaOcupacion: "Ocupación estimada",
    textoOcupacion: ahora.ocupacion?.disponible ? ahora.ocupacion.texto : undefined,
    notaIncidencia: `Incidencia SIMULADA para la demostración sobre el tren real ${v.trip_id} del ${fecha}.`,
    notaAlternativas: "Horarios reales de Renfe y CRTM",
    notaHorarios:
      "Horarios del GTFS publicado de Renfe y CRTM; la ocupación es una estimación del Grupo 2.",
    fuentes: [alts.fuente ?? v.trazabilidad?.fuente, alts.fuente_taxi].filter(Boolean).join(" "),
    decision: alts.decision,
  };
}
