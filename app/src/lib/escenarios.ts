// Escenarios SIMULADOS de demostración en otras líneas de Cercanías Madrid. Sirven para enseñar cómo
// propondría la app alternativas en otros casos (Metro, autobús, taxi, esperar). Las paradas y
// las líneas existen; horarios, retrasos, ocupación y conexiones son DE EJEMPLO y así se rotulan
// en cada pantalla. El escenario C3 Atocha → Aranjuez sigue usando los datos reales del backend.
import {
  conHorarios,
  type AlternativaBase,
  type Coche,
  type DatosViaje,
  type Parada,
  type SalidaResumen,
  type Viaje,
} from "@/lib/viaje";

export type EscenarioId = "c3" | "c4-sol" | "c5-atocha";

export interface Escenario {
  id: EscenarioId;
  linea: string;
  titulo: string;
  resumen: string;
  simulado: boolean;
}

export const ESCENARIOS: readonly Escenario[] = [
  {
    id: "c3",
    linea: "C3",
    titulo: "Atocha → Aranjuez",
    resumen: "Cancelación real del 11 dic · horarios reales",
    simulado: false,
  },
  {
    id: "c4-sol",
    linea: "C4",
    titulo: "Parla → Sol",
    resumen: "Avería en Villaverde Alto · Metro como alternativa",
    simulado: true,
  },
  {
    id: "c5-atocha",
    linea: "C5",
    titulo: "Móstoles-El Soto → Atocha",
    resumen: "Tren detenido en Alcorcón · bus + Cercanías",
    simulado: true,
  },
];

const AVISO = (t: string) => `Escenario SIMULADO · ${t} · horarios y conexiones de ejemplo`;
const INFO = "Conexión SIMULADA para la demo · accesos sin confirmar";

function coches(niveles: number[], pmr: number, bici: number): Coche[] {
  return niveles.map((ocupacion, i) => ({
    numero: i + 1,
    ocupacion,
    servicios: [
      ...(i + 1 === pmr ? (["pmr"] as const) : []),
      ...(i + 1 === bici ? (["bici"] as const) : []),
    ],
  }));
}

function salidas(base: [string, string, number, boolean][]): SalidaResumen[] {
  return base.map(([salida, llegada, retrasoMin, cancelado], i) => ({
    id: `s${i}`,
    salida,
    llegada,
    retrasoMin,
    cancelado,
    accesible: true,
    nivel: i === 0 ? "alta" : i === 1 ? "media" : "baja",
    esElTuyo: i === 0,
  }));
}

function datos(
  titulo: string,
  viaje: Viaje,
  paradas: Parada[],
  proximaParada: number,
  cochesTren: Coche[],
  salidasTren: SalidaResumen[],
  alternativas: AlternativaBase[],
  decision: { recomendacion: string; texto: string },
): DatosViaje {
  return {
    fuente: "mock",
    viaje,
    paradas,
    proximaParada,
    coches: cochesTren,
    salidas: salidasTren,
    conexiones: [],
    alternativas: alternativas.map((a) => conHorarios(a, viaje.horaActual)),
    contextuales: [],
    aviso: AVISO(titulo),
    etiquetaOcupacion: "Ocupación SIMULADA",
    notaIncidencia: "Incidencia SIMULADA para la demostración: no es un aviso real de Renfe.",
    notaAlternativas: "Conexiones SIMULADAS",
    notaHorarios: "Horarios y conexiones SIMULADOS para la demostración.",
    fuentes: "Escenario SIMULADO. Taxi: tarifas oficiales del Ayuntamiento de Madrid (ESTIMADO).",
    decision,
  };
}

// ── C4 Parla → Sol: el tren queda detenido en Getafe Centro por una avería en Villaverde Alto ──
const C4_PARADAS: Parada[] = [
  { nombre: "Parla", hora: "17:02", x: 26, y: 140 },
  { nombre: "Getafe Sector 3", hora: "17:07", x: 62, y: 126 },
  { nombre: "Getafe Centro", hora: "17:11", x: 92, y: 114 },
  { nombre: "Las Margaritas Universidad", hora: "17:13", x: 118, y: 104 },
  { nombre: "Villaverde Alto", hora: "17:17", x: 156, y: 90 },
  { nombre: "Puente Alcocer", hora: "17:20", x: 184, y: 80 },
  { nombre: "Doce de Octubre", hora: "17:24", x: 222, y: 66 },
  { nombre: "Madrid-Atocha", hora: "17:30", x: 276, y: 50 },
  { nombre: "Sol", hora: "17:34", x: 334, y: 34 },
];
const C4: DatosViaje = datos(
  "C4 Parla → Sol",
  {
    origen: "Parla",
    destino: "Sol",
    linea: "C4",
    tren: "CIVIA S465",
    coches: 5,
    salida: "17:02",
    llegada: "17:34",
    llegadaConRetraso: "17:59",
    retrasoMin: 25,
    horaActual: "17:11",
    paradaActual: "Getafe Centro",
    cocheUsuario: 2,
  },
  C4_PARADAS,
  2,
  coches([88, 81, 60, 42, 30], 3, 5),
  salidas([
    ["17:02", "17:34", 25, false],
    ["17:17", "17:49", 25, false],
    ["17:32", "18:04", 10, false],
  ]),
  [
    {
      id: "metro-l12-l3",
      etiquetas: ["recomendada", "rapida"],
      modo: "metro",
      tipo: "Metro de Madrid",
      operador: "Metro de Madrid · L12 y L3",
      titulo: "Metro L12 → L3 hasta Sol",
      estadoInfo: INFO,
      tramos: [
        {
          modo: "pie",
          descripcion: "A pie hasta Metro Getafe Central (pasillo interior)",
          minutos: 4,
        },
        { modo: "espera", descripcion: "Espera en el andén de L12", minutos: 3 },
        {
          modo: "metro",
          linea: "L12",
          descripcion: "L12 Getafe Central → El Casar",
          detalle: "2 paradas",
          minutos: 6,
        },
        { modo: "pie", descripcion: "Transbordo a L3 en El Casar", minutos: 3 },
        { modo: "espera", descripcion: "Espera en el andén de L3", minutos: 3 },
        {
          modo: "metro",
          linea: "L3",
          descripcion: "L3 El Casar → Sol",
          detalle: "14 paradas",
          minutos: 24,
        },
      ],
      transbordos: 1,
      accesibilidad: "no-verificada",
      accesos: [
        { texto: "Getafe Central: ascensor según datos de ejemplo.", estado: "sin-info" },
        { texto: "El Casar: transbordo sin confirmar sin escaleras.", estado: "sin-info" },
        { texto: "Sol: ascensores de Metro, sin dato en tiempo real.", estado: "sin-info" },
      ],
      motivo:
        "Evitas el tramo cortado en Villaverde Alto y llegas unos minutos antes que esperando al tren.",
      mapa: { bus: [2, 8] },
    },
    {
      id: "continuar",
      etiquetas: ["menos-transbordos"],
      modo: "tren",
      tipo: "Cercanías C4",
      operador: "Renfe Cercanías · Línea C4",
      titulo: "Continuar en este tren",
      estadoInfo: "Retraso SIMULADO",
      tramos: [
        { modo: "espera", descripcion: "Tren detenido en Getafe Centro", minutos: 25 },
        {
          modo: "tren",
          linea: "C4",
          descripcion: "C4 Getafe Centro → Sol (6 paradas)",
          detalle: "Villaverde Alto → Doce de Octubre → Atocha → Sol",
          minutos: 23,
        },
      ],
      transbordos: 0,
      accesibilidad: "verificada",
      accesos: [
        { texto: "Zona accesible en el coche 3.", estado: "ok" },
        { texto: "Sin cambios de andén ni de vehículo.", estado: "ok" },
      ],
      motivo: "Sin transbordos, pero la duración de la avería es desconocida.",
      mapa: { tren: [2, 8] },
    },
    {
      id: "taxi",
      etiquetas: [],
      modo: "taxi",
      privado: true,
      precio: "23–28 €",
      tipo: "Taxi",
      operador: "Taxi · tarifa 1 del Ayuntamiento de Madrid",
      titulo: "Taxi directo hasta Sol (si tienes prisa)",
      estadoInfo: "Tiempo y precio ESTIMADOS",
      tramos: [
        {
          modo: "espera",
          descripcion: "Encontrar un taxi en la parada de la estación",
          minutos: 5,
        },
        { modo: "taxi", descripcion: "Taxi Getafe Centro → Sol (unos 15 km)", minutos: 28 },
      ],
      transbordos: 0,
      accesibilidad: "no-verificada",
      accesos: [{ texto: "Taxi adaptado: hay que pedirlo por teléfono.", estado: "sin-info" }],
      motivo: "Lo más rápido, pero mucho más caro que el transporte público.",
      mapa: {},
    },
  ],
  {
    recomendacion: "cambiar",
    texto:
      "Si cambias al Metro (L12 y L3) llegas a Sol hacia las 17:54, 5 minutos antes que esperando a tu tren (17:59). La duración de la avería es desconocida: esperar puede alargarse.",
  },
);

// ── C5 Móstoles-El Soto → Atocha: tren detenido en Alcorcón ──
const C5_PARADAS: Parada[] = [
  { nombre: "Móstoles-El Soto", hora: "08:10", x: 22, y: 120 },
  { nombre: "Móstoles", hora: "08:13", x: 52, y: 112 },
  { nombre: "Las Retamas", hora: "08:17", x: 86, y: 104 },
  { nombre: "Alcorcón", hora: "08:20", x: 116, y: 96 },
  { nombre: "Cuatro Vientos", hora: "08:24", x: 156, y: 86 },
  { nombre: "Aluche", hora: "08:30", x: 196, y: 76 },
  { nombre: "Laguna", hora: "08:33", x: 226, y: 68 },
  { nombre: "Embajadores", hora: "08:40", x: 280, y: 56 },
  { nombre: "Madrid-Atocha", hora: "08:44", x: 334, y: 48 },
];
const C5: DatosViaje = datos(
  "C5 Móstoles-El Soto → Atocha",
  {
    origen: "Móstoles-El Soto",
    destino: "Madrid-Atocha",
    linea: "C5",
    tren: "CIVIA S465",
    coches: 5,
    salida: "08:10",
    llegada: "08:44",
    llegadaConRetraso: "09:19",
    retrasoMin: 35,
    horaActual: "08:20",
    paradaActual: "Alcorcón",
    cocheUsuario: 4,
  },
  C5_PARADAS,
  3,
  coches([95, 90, 84, 77, 70], 3, 1),
  salidas([
    ["08:10", "08:44", 35, false],
    ["08:20", "08:54", 0, true],
    ["08:30", "09:04", 30, false],
  ]),
  [
    {
      id: "bus-c10",
      etiquetas: ["recomendada"],
      modo: "bus",
      tipo: "Autobús interurbano + Cercanías",
      operador: "Autobús interurbano (simulado) · Renfe Cercanías C10",
      titulo: "Bus → Cercanías C10",
      estadoInfo: INFO,
      tramos: [
        {
          modo: "pie",
          descripcion: "A pie hasta la parada de autobuses de la estación",
          minutos: 3,
        },
        { modo: "espera", descripcion: "Espera del autobús (cada 10 min)", minutos: 5 },
        {
          modo: "bus",
          descripcion: "Autobús interurbano Alcorcón → Príncipe Pío",
          detalle: "Por la A-5",
          minutos: 24,
        },
        {
          modo: "pie",
          descripcion: "A pie hasta el andén de Cercanías de Príncipe Pío",
          minutos: 4,
        },
        { modo: "espera", descripcion: "Espera de la C10", minutos: 4 },
        {
          modo: "tren",
          linea: "C10",
          descripcion: "C10 Príncipe Pío → Madrid-Atocha",
          detalle: "Pirámides → Delicias → Méndez Álvaro → Atocha",
          minutos: 11,
        },
      ],
      transbordos: 1,
      accesibilidad: "no-verificada",
      accesos: [
        { texto: "Autobús de piso bajo (dato de ejemplo).", estado: "sin-info" },
        {
          texto: "Príncipe Pío: ascensor de Cercanías sin dato en tiempo real.",
          estado: "sin-info",
        },
      ],
      motivo: "Llegas 10 minutos antes que esperando y el autobús va menos lleno que el tren.",
      mapa: { bus: [3, 8] },
    },
    {
      id: "metro-l12-l10",
      etiquetas: ["adaptada"],
      modo: "metro",
      tipo: "Metro de Madrid",
      operador: "Metro de Madrid · L12, L10 y L1",
      titulo: "Metro L12 → L10 → L1",
      estadoInfo: INFO,
      tramos: [
        { modo: "pie", descripcion: "A pie hasta Metro Alcorcón Central", minutos: 4 },
        { modo: "espera", descripcion: "Espera en el andén de L12", minutos: 3 },
        {
          modo: "metro",
          linea: "L12",
          descripcion: "L12 Alcorcón Central → Puerta del Sur",
          minutos: 6,
        },
        { modo: "pie", descripcion: "Transbordo a L10", minutos: 3 },
        { modo: "metro", linea: "L10", descripcion: "L10 Puerta del Sur → Tribunal", minutos: 26 },
        { modo: "pie", descripcion: "Transbordo a L1", minutos: 4 },
        { modo: "metro", linea: "L1", descripcion: "L1 Tribunal → Estación del Arte", minutos: 10 },
      ],
      transbordos: 2,
      accesibilidad: "no-verificada",
      accesos: [
        { texto: "Ascensores en las tres estaciones según datos de ejemplo.", estado: "sin-info" },
      ],
      motivo: "Dos transbordos, pero todo el recorrido es bajo tierra y sin el tramo afectado.",
      mapa: { bus: [3, 8] },
    },
    {
      id: "continuar",
      etiquetas: ["menos-transbordos"],
      modo: "tren",
      tipo: "Cercanías C5",
      operador: "Renfe Cercanías · Línea C5",
      titulo: "Continuar en este tren",
      estadoInfo: "Retraso SIMULADO",
      tramos: [
        { modo: "espera", descripcion: "Tren detenido en Alcorcón", minutos: 35 },
        {
          modo: "tren",
          linea: "C5",
          descripcion: "C5 Alcorcón → Madrid-Atocha (5 paradas)",
          minutos: 24,
        },
      ],
      transbordos: 0,
      accesibilidad: "verificada",
      accesos: [{ texto: "Zona accesible en el coche 3.", estado: "ok" }],
      motivo:
        "Sin transbordos, pero tu tren va muy lleno y la duración de la incidencia es desconocida.",
      mapa: { tren: [3, 8] },
    },
  ],
  {
    recomendacion: "cambiar",
    texto:
      "Con el autobús hasta Príncipe Pío y la C10 llegas a Atocha hacia las 09:11, 8 minutos antes que esperando (09:19). Tu tren va muy lleno: el autobús es más cómodo.",
  },
);

export const DATOS_ESCENARIO: Partial<Record<EscenarioId, DatosViaje>> = {
  "c4-sol": C4,
  "c5-atocha": C5,
};
