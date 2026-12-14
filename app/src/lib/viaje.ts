// Datos simulados locales del escenario de demostración. Son también el plan B cuando no hay
// backend: con VITE_API_URL, src/lib/backend.ts construye los mismos datos desde la API del Grupo 2.

export type NivelOcupacion = "baja" | "media" | "alta";

export function nivelOcupacion(porcentaje: number): NivelOcupacion {
  if (porcentaje < 45) return "baja";
  if (porcentaje < 75) return "media";
  return "alta";
}

export const NIVEL_LABEL: Record<NivelOcupacion, string> = {
  baja: "Baja",
  media: "Media",
  alta: "Alta",
};

/** Suma minutos a una hora «HH:MM». */
export function sumarMin(hora: string, min: number): string {
  const [h = 0, m = 0] = hora.split(":").map(Number);
  const t = h * 60 + m + min;
  return `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

/** Minutos entre dos horas «HH:MM» del mismo día. */
export function minutosEntre(desde: string, hasta: string): number {
  const min = (x: string) => {
    const [h = 0, m = 0] = x.split(":").map(Number);
    return h * 60 + m;
  };
  return min(hasta) - min(desde);
}

export interface Viaje {
  origen: string;
  destino: string;
  linea: string;
  tren: string;
  coches: number;
  salida: string;
  llegada: string;
  llegadaConRetraso: string;
  retrasoMin: number;
  horaActual: string;
  paradaActual: string;
  cocheUsuario: number;
}

export interface Parada {
  nombre: string;
  hora: string;
  /** Posición en el mapa esquemático (360×170). */
  x: number;
  y: number;
}

export const VIAJE: Viaje = {
  origen: "Madrid-Atocha",
  destino: "Aranjuez",
  linea: "C3",
  tren: "CIVIA S465",
  coches: 5,
  salida: "10:05",
  llegada: "10:50",
  llegadaConRetraso: "11:05",
  retrasoMin: 15,
  horaActual: "10:28",
  paradaActual: "Pinto",
  cocheUsuario: 2,
};

/** Paradas de la C3 con su hora prevista y su posición en el mapa esquemático (360×170). */
export const PARADAS: readonly Parada[] = [
  { nombre: "Madrid-Atocha", hora: "10:05", x: 26, y: 40 },
  { nombre: "Villaverde Bajo", hora: "10:12", x: 78, y: 54 },
  { nombre: "San Cristóbal de los Ángeles", hora: "10:15", x: 100, y: 62 },
  { nombre: "San Cristóbal Industrial", hora: "10:18", x: 120, y: 70 },
  { nombre: "Getafe Industrial", hora: "10:23", x: 152, y: 80 },
  { nombre: "Pinto", hora: "10:28", x: 196, y: 90 },
  { nombre: "Valdemoro", hora: "10:34", x: 238, y: 102 },
  { nombre: "Ciempozuelos", hora: "10:40", x: 272, y: 118 },
  { nombre: "Aranjuez", hora: "10:50", x: 334, y: 132 },
];

/** Índice de la próxima parada dentro de PARADAS (donde se produce la incidencia). */
export const PROXIMA_PARADA = 5;

export type EstadoParada = "pasada" | "proxima" | "detenido" | "pendiente";

export interface ParadaRecorrido {
  nombre: string;
  /** Hora prevista. */
  hora: string;
  /** Hora estimada de paso (igual a la prevista si no hay retraso). */
  estimada: string;
  estado: EstadoParada;
  /** Solo en la parada donde el tren está detenido: hora estimada de reanudación. */
  salidaEstimada?: string;
}

/** Recorrido con horas estimadas: con incidencia, el tren sale de la parada actual con retraso. */
export function recorridoDe(datos: DatosViaje, incidencia: boolean): ParadaRecorrido[] {
  const { paradas, proximaParada: px, viaje } = datos;
  return paradas.map((p, i) => {
    const retrasada = incidencia && i > px;
    return {
      nombre: p.nombre,
      hora: p.hora,
      estimada: retrasada ? sumarMin(p.hora, viaje.retrasoMin) : p.hora,
      estado: i < px ? "pasada" : i > px ? "pendiente" : incidencia ? "detenido" : "proxima",
      ...(incidencia && i === px ? { salidaEstimada: sumarMin(p.hora, viaje.retrasoMin) } : {}),
    };
  });
}

/** Recorrido del escenario simulado. */
export function recorrido(incidencia: boolean): ParadaRecorrido[] {
  return recorridoDe(DATOS_MOCK, incidencia);
}

export interface Conexion {
  nombre: string;
  hora: string;
  siguiente: string | null;
}

/** Conexiones simuladas en destino que dependen de la hora de llegada. */
export const CONEXIONES: readonly Conexion[] = [
  { nombre: "Autobús urbano en Aranjuez", hora: "10:58", siguiente: "11:18" },
  { nombre: "Enlace regional en Aranjuez", hora: "11:20", siguiente: null },
];

export type Servicio = "pmr" | "bici";

export const SERVICIO_LABEL: Record<Servicio, string> = {
  pmr: "Piso bajo y espacio para silla de ruedas",
  bici: "Espacio para bicicletas",
};

export interface Coche {
  numero: number;
  /** Porcentaje de ocupación (simulado, o estimado por el backend sobre la capacidad total). */
  ocupacion: number;
  /** Nivel que da el backend (de occupancy_status de GTFS-RT); si falta, se deduce del porcentaje. */
  nivel?: NivelOcupacion | undefined;
  servicios: readonly Servicio[];
}

export function nivelCoche(coche: Coche): NivelOcupacion {
  return coche.nivel ?? nivelOcupacion(coche.ocupacion);
}

export const COCHES: readonly Coche[] = [
  { numero: 1, ocupacion: 82, servicios: [] },
  { numero: 2, ocupacion: 64, servicios: [] },
  { numero: 3, ocupacion: 38, servicios: ["pmr"] },
  { numero: 4, ocupacion: 21, servicios: [] },
  { numero: 5, ocupacion: 55, servicios: ["bici"] },
];

export type Accesibilidad = "verificada" | "no-verificada" | "con-barreras";

export const ACCESIBILIDAD_LABEL: Record<Accesibilidad, string> = {
  verificada: "Accesibilidad verificada",
  "no-verificada": "Accesibilidad no verificada",
  "con-barreras": "Con barreras",
};

export type Etiqueta = "rapida" | "recomendada" | "adaptada" | "menos-transbordos";

export const ETIQUETA_LABEL: Record<Etiqueta, string> = {
  rapida: "Más rápida",
  recomendada: "Recomendada",
  adaptada: "Más accesible",
  "menos-transbordos": "Menos transbordos",
};

export type Modo = "tren" | "bus" | "metro" | "bici" | "taxi" | "pie" | "espera";
export type FiltroMedio = "todos" | "tren" | "bus" | "metro" | "taxi" | "bici";

export const MODO_LABEL: Record<Modo, string> = {
  tren: "Cercanías",
  // Sin «simulado» en el nombre: con backend son horarios reales del CRTM. En modo sin backend,
  // la franja superior ya dice que todo es simulado.
  bus: "Autobús",
  metro: "Metro de Madrid",
  bici: "BiciMAD",
  taxi: "Taxi (tiempo y precio estimados)",
  pie: "A pie",
  espera: "Espera",
};

export const FILTRO_MEDIO_LABEL: Record<FiltroMedio, string> = {
  todos: "Todos",
  tren: "Tren",
  bus: "Autobús",
  metro: "Metro",
  taxi: "Taxi",
  bici: "Bicicleta",
};

export interface Tramo {
  modo: Modo;
  /** Línea concreta (C3, 427…), si se conoce. */
  linea?: string | undefined;
  descripcion: string;
  detalle?: string | undefined;
  minutos: number;
}

/** Tramo con sus horas, calculadas a partir de la hora actual del escenario. */
export interface TramoHorario extends Tramo {
  inicio: string;
  fin: string;
}

/** Ascensor o acceso: solo «ok» cuando hay un dato que lo confirma. */
export interface Acceso {
  texto: string;
  estado: "ok" | "sin-info" | "barrera";
}

export interface AlternativaBase {
  id: string;
  etiquetas: readonly Etiqueta[];
  modo: "tren" | "bus" | "metro" | "bici" | "taxi";
  /** Opción de pago (taxi): se muestra aparte y nunca como recomendada. */
  privado?: boolean;
  /** Precio orientativo, p. ej. «30–38 €» (ESTIMADO). */
  precio?: string;
  tipo: string;
  operador: string;
  titulo: string;
  origen?: string;
  destino?: string;
  estadoInfo: string;
  tramos: Tramo[];
  transbordos: number;
  accesibilidad: Accesibilidad;
  accesos: Acceso[];
  motivo: string;
  /** Solo para conexiones urbanas o de primera milla fuera del tramo Pinto–Aranjuez. */
  notaCobertura?: string;
  /** Tramos que se dibujan en el mapa, como índices [desde, hasta] de PARADAS. */
  mapa: { tren?: [number, number]; bus?: [number, number] };
}

export interface Alternativa extends AlternativaBase {
  tramos: TramoHorario[];
  salida: string;
  llegada: string;
  duracionMin: number;
  aPieMin: number;
  esperaMin: number;
}

/** Calcula horarios y duración a partir de los tramos, para que siempre coincidan. */
export function conHorarios(base: AlternativaBase, desde: string = VIAJE.horaActual): Alternativa {
  let t: string = desde;
  const tramos = base.tramos.map((tramo) => {
    const inicio = t;
    t = sumarMin(t, tramo.minutos);
    return { ...tramo, inicio, fin: t };
  });
  const suma = (modo?: Modo) =>
    tramos.reduce((total, tr) => total + (!modo || tr.modo === modo ? tr.minutos : 0), 0);
  return {
    ...base,
    tramos,
    salida: desde,
    llegada: t,
    duracionMin: suma(),
    aPieMin: suma("pie"),
    esperaMin: suma("espera"),
  };
}

const DESTINO = PARADAS.length - 1;

export const ALTERNATIVAS: readonly Alternativa[] = (
  [
    {
      id: "bus-interurbano",
      etiquetas: ["rapida"],
      modo: "bus",
      tipo: "Autobús interurbano · conexión simulada",
      operador: "Autobús interurbano · operador simulado",
      titulo: "Autobús directo desde Pinto",
      estadoInfo: "Información simulada · accesos sin confirmar",
      tramos: [
        { modo: "pie", descripcion: "A pie hasta la parada de autobús (350 m)", minutos: 5 },
        { modo: "espera", descripcion: "Espera en la parada Av. España (simulada)", minutos: 4 },
        {
          modo: "bus",
          descripcion: "Autobús interurbano simulado hasta Aranjuez",
          detalle: "Paradas: Pinto → Valdemoro → Aranjuez",
          minutos: 21,
        },
      ],
      transbordos: 1,
      accesibilidad: "no-verificada",
      accesos: [
        { texto: "Ascensor en Pinto (andén 2): operativo.", estado: "ok" },
        {
          texto: "Recorrido hasta la parada: sin información sobre escalones.",
          estado: "sin-info",
        },
        { texto: "Vehículo y parada: sin datos confirmados.", estado: "sin-info" },
      ],
      motivo: "Llegarás 7 minutos antes y evitas el tramo ferroviario afectado.",
      mapa: { bus: [PROXIMA_PARADA, DESTINO] },
    },
    {
      id: "continuar-c3",
      etiquetas: ["recomendada", "menos-transbordos"],
      modo: "tren",
      tipo: "Cercanías C3",
      operador: "Renfe Cercanías · Línea C3",
      titulo: "Continuar en este tren",
      estadoInfo: "Servicio Renfe · horario estimado simulado",
      tramos: [
        { modo: "espera", descripcion: "Tren detenido en Pinto", minutos: 15 },
        {
          modo: "tren",
          descripcion: "C3 Pinto → Aranjuez (3 paradas)",
          detalle: "Paradas: Valdemoro → Ciempozuelos → Aranjuez",
          minutos: 22,
        },
      ],
      transbordos: 0,
      accesibilidad: "verificada",
      accesos: [
        { texto: "Coche 3 de piso bajo con espacio reservado para silla de ruedas.", estado: "ok" },
        { texto: "Ascensor en Aranjuez (andén 1): operativo.", estado: "ok" },
        { texto: "Sin cambios de andén ni de vehículo.", estado: "ok" },
      ],
      motivo:
        "Esta ruta tiene menos transbordos, accesibilidad verificada y solo 7 minutos más que la más rápida.",
      mapa: { tren: [PROXIMA_PARADA, DESTINO] },
    },
    {
      id: "bus-adaptado",
      etiquetas: ["adaptada"],
      modo: "bus",
      tipo: "Autobús de piso bajo · conexión simulada",
      operador: "Autobús adaptado · operador simulado",
      titulo: "Autobús adaptado desde Pinto",
      estadoInfo: "Información simulada · accesos confirmados en demo",
      tramos: [
        {
          modo: "pie",
          descripcion: "Salida por ascensor y recorrido sin escalones (300 m)",
          minutos: 7,
        },
        { modo: "espera", descripcion: "Espera en parada con marquesina", minutos: 5 },
        {
          modo: "bus",
          descripcion: "Autobús simulado de piso bajo hasta Aranjuez",
          detalle: "Directo Pinto → Aranjuez · rampa y plaza PMR",
          minutos: 28,
        },
      ],
      transbordos: 1,
      accesibilidad: "verificada",
      accesos: [
        { texto: "Ascensor en Pinto (andén 2): operativo.", estado: "ok" },
        { texto: "Recorrido a la parada sin escalones.", estado: "ok" },
        { texto: "Vehículo con rampa y plaza reservada para silla de ruedas.", estado: "ok" },
      ],
      motivo:
        "Este itinerario prioriza la accesibilidad: todos los accesos del recorrido están confirmados.",
      mapa: { bus: [PROXIMA_PARADA, DESTINO] },
    },
    {
      id: "tren-bus-local",
      etiquetas: [],
      modo: "tren",
      tipo: "Cercanías + autobús local · conexión simulada",
      operador: "Renfe Cercanías C3 + autobús local simulado",
      titulo: "Tren a Valdemoro y autobús local",
      estadoInfo: "Información simulada · barrera en Valdemoro",
      tramos: [
        {
          modo: "espera",
          descripcion: "Espera del siguiente C3 (con final en Valdemoro)",
          minutos: 9,
        },
        { modo: "tren", descripcion: "C3 Pinto → Valdemoro", minutos: 6 },
        { modo: "pie", descripcion: "Cambio de andén por paso con escaleras", minutos: 6 },
        {
          modo: "bus",
          descripcion: "Autobús local simulado hasta Aranjuez",
          detalle: "Paradas: Valdemoro → Ciempozuelos → Aranjuez",
          minutos: 23,
        },
      ],
      transbordos: 2,
      accesibilidad: "con-barreras",
      accesos: [
        {
          texto: "El cambio de andén en Valdemoro es por un paso con escaleras.",
          estado: "barrera",
        },
        { texto: "Ascensor en Valdemoro: sin información.", estado: "sin-info" },
      ],
      motivo: "Opción de reserva si se prolonga la incidencia; es la más lenta y con más cambios.",
      mapa: { tren: [PROXIMA_PARADA, PROXIMA_PARADA + 1], bus: [PROXIMA_PARADA + 1, DESTINO] },
    },
  ] satisfies AlternativaBase[]
).map((a) => conHorarios(a));

/**
 * Conexiones urbanas y de primera milla donde Metro o BiciMAD sí son geográficamente viables.
 * No se ofrecen como rutas directas Pinto–Aranjuez porque ninguno de los dos cubre ese tramo.
 */
export const CONEXIONES_CONTEXTUALES: readonly Alternativa[] = (
  [
    {
      id: "metro-el-casar",
      etiquetas: [],
      modo: "metro",
      tipo: "Cercanías C3 + Metro de Madrid · conexión simulada",
      operador: "Renfe C3 + Metro de Madrid L12 MetroSur (simulado)",
      titulo: "Enlace urbano hacia Getafe Central vía El Casar",
      origen: "Pinto",
      destino: "Getafe Central",
      estadoInfo: "Conexión urbana simulada · no llega a Aranjuez",
      notaCobertura:
        "Metro de Madrid no llega a Pinto ni a Aranjuez. Esta combinación solo sirve para volver hacia Getafe o enlazar con la red urbana.",
      tramos: [
        { modo: "espera", descripcion: "Espera de C3 sentido Madrid en Pinto", minutos: 6 },
        { modo: "tren", descripcion: "C3 Pinto → El Casar (2 paradas)", minutos: 9 },
        { modo: "pie", descripcion: "Transbordo interior al vestíbulo de MetroSur", minutos: 4 },
        {
          modo: "metro",
          descripcion: "Metro L12 MetroSur · El Casar → Getafe Central",
          detalle: "Acceso: El Casar · Salida: Getafe Central (1 parada)",
          minutos: 5,
        },
      ],
      transbordos: 1,
      accesibilidad: "verificada",
      accesos: [
        {
          texto:
            "Intercambiador El Casar: ascensores entre Cercanías y MetroSur operativos (simulado).",
          estado: "ok",
        },
        { texto: "Estación Getafe Central: acceso sin escalones.", estado: "ok" },
      ],
      motivo:
        "Conexión multimodal viable si decides dirigirte al área metropolitana sur en lugar de esperar hacia Aranjuez.",
      mapa: { tren: [3, PROXIMA_PARADA] },
    },
    {
      id: "bicimad-atocha",
      etiquetas: [],
      modo: "bici",
      tipo: "BiciMAD primera milla + Cercanías · conexión simulada",
      operador: "BiciMAD (EMT Madrid) + Renfe C3 · simulado",
      titulo: "Primera milla en BiciMAD hasta Madrid-Atocha",
      origen: "Centro de Madrid",
      destino: "Madrid-Atocha (enlace C3)",
      estadoInfo: "Solo zona Madrid capital · disponibilidad simulada",
      notaCobertura:
        "BiciMAD opera únicamente en Madrid capital y no está disponible en Pinto ni en Aranjuez.",
      tramos: [
        {
          modo: "pie",
          descripcion: "A pie hasta estación BiciMAD 163 (Paseo del Prado)",
          minutos: 2,
        },
        {
          modo: "bici",
          descripcion: "BiciMAD hasta estación 168 (Atocha Renfe)",
          detalle: "Disponibilidad simulada: 6 bicicletas libres · 4 anclajes en destino",
          minutos: 8,
        },
        {
          modo: "pie",
          descripcion: "Acceso al vestíbulo de Cercanías en Madrid-Atocha",
          minutos: 3,
        },
      ],
      transbordos: 1,
      accesibilidad: "no-verificada",
      accesos: [
        { texto: "Servicio BiciMAD no adaptado para silla de ruedas.", estado: "sin-info" },
        { texto: "Acceso a Cercanías en Madrid-Atocha con ascensores operativos.", estado: "ok" },
      ],
      motivo:
        "Ejemplo de combinación de primera milla en Madrid capital antes de subir al Cercanías.",
      mapa: { tren: [0, 1] },
    },
  ] satisfies AlternativaBase[]
).map((a) => conHorarios(a));

export function buscarAlternativa(id: string): Alternativa | undefined {
  return ALTERNATIVAS.find((a) => a.id === id) ?? CONEXIONES_CONTEXTUALES.find((a) => a.id === id);
}

export interface FiltroAccesibilidad {
  /** Priorizar rutas sin barreras (movilidad reducida). */
  sinBarreras?: boolean;
  /** Mostrar solo rutas con accesibilidad verificada. */
  soloVerificada?: boolean;
  /** Filtrar por medio de transporte presente en algún tramo. */
  medio?: FiltroMedio;
}

/**
 * Aplica el filtro de accesibilidad: con «sin barreras» se excluyen las rutas con barreras
 * y las verificadas pasan primero; con «solo verificada» se excluyen también las no verificadas.
 */
export function filtrarAlternativas(
  alternativas: readonly Alternativa[],
  filtro: FiltroAccesibilidad,
): Alternativa[] {
  let lista = [...alternativas];
  if (filtro.medio && filtro.medio !== "todos") {
    lista = lista.filter(
      (a) => a.modo === filtro.medio || a.tramos.some((t) => t.modo === filtro.medio),
    );
  }
  if (filtro.sinBarreras) {
    lista = lista.filter((a) => a.accesibilidad !== "con-barreras");
    const verificadas = lista.filter((a) => a.accesibilidad === "verificada");
    // Entre las verificadas, la adaptada va primero.
    verificadas.sort(
      (a, b) => Number(b.etiquetas.includes("adaptada")) - Number(a.etiquetas.includes("adaptada")),
    );
    lista = [...verificadas, ...lista.filter((a) => a.accesibilidad !== "verificada")];
  }
  if (filtro.soloVerificada) {
    lista = lista.filter((a) => a.accesibilidad === "verificada");
  }
  return lista;
}

/** Un tren en la lista de «Trayectos recomendados» de la pantalla Viajar. */
export interface SalidaResumen {
  id: string;
  salida: string;
  llegada: string;
  retrasoMin: number;
  cancelado: boolean;
  accesible: boolean;
  nivel?: NivelOcupacion | undefined;
  textoOcupacion?: string | undefined;
  /** El tren del viajero en la demo (el único con detalle). */
  esElTuyo: boolean;
}

export const SALIDAS: readonly SalidaResumen[] = [
  {
    id: "s1",
    salida: "10:05",
    llegada: "10:50",
    retrasoMin: 0,
    cancelado: false,
    accesible: true,
    nivel: "media",
    esElTuyo: true,
  },
  {
    id: "s2",
    salida: "10:25",
    llegada: "11:10",
    retrasoMin: 0,
    cancelado: false,
    accesible: true,
    nivel: "baja",
    esElTuyo: false,
  },
  {
    id: "s3",
    salida: "10:45",
    llegada: "11:30",
    retrasoMin: 0,
    cancelado: false,
    accesible: false,
    nivel: "alta",
    esElTuyo: false,
  },
];

/** Todo lo que pintan las pantallas: del escenario simulado o de la API del Grupo 2. */
export interface DatosViaje {
  fuente: "mock" | "backend";
  /** Fecha del escenario (AAAA-MM-DD), si viene del backend. */
  fecha?: string | undefined;
  viaje: Viaje;
  paradas: readonly Parada[];
  /** Índice en paradas de la próxima parada (donde se produce la incidencia). */
  proximaParada: number;
  coches: readonly Coche[];
  salidas: readonly SalidaResumen[];
  conexiones: readonly Conexion[];
  alternativas: readonly Alternativa[];
  contextuales: readonly Alternativa[];
  /** Textos de procedencia: nunca se presenta como real lo que no lo es. */
  aviso: string;
  etiquetaOcupacion: string;
  /** Frase de ocupación en lenguaje claro («Pocos asientos libres»), si la da el backend. */
  textoOcupacion?: string | undefined;
  notaIncidencia?: string | undefined;
  notaAlternativas: string;
  notaHorarios: string;
  fuentes?: string | undefined;
  /** «¿Esperar o cambiar?» calculado por el planificador del backend, con sus cifras. */
  decision?: { recomendacion: string; texto: string } | undefined;
}

export const DATOS_MOCK: DatosViaje = {
  fuente: "mock",
  viaje: VIAJE,
  paradas: PARADAS,
  proximaParada: PROXIMA_PARADA,
  coches: COCHES,
  salidas: SALIDAS,
  conexiones: CONEXIONES,
  alternativas: ALTERNATIVAS,
  contextuales: CONEXIONES_CONTEXTUALES,
  aviso: "Entorno de demostración · Datos simulados",
  etiquetaOcupacion: "Ocupación simulada",
  notaAlternativas: "Conexiones simuladas",
  notaHorarios: "Horarios y conexiones simulados para la demostración.",
};

export function buscarAlternativaEn(datos: DatosViaje, id: string): Alternativa | undefined {
  return datos.alternativas.find((a) => a.id === id) ?? datos.contextuales.find((a) => a.id === id);
}
