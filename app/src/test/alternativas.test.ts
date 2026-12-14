import { describe, expect, it } from "vitest";

import {
  ALTERNATIVAS,
  CONEXIONES_CONTEXTUALES,
  filtrarAlternativas,
  nivelOcupacion,
  recorrido,
  sumarMin,
  VIAJE,
} from "@/lib/viaje";

const ids = (f: Parameters<typeof filtrarAlternativas>[1]) =>
  filtrarAlternativas(ALTERNATIVAS, f).map((a) => a.id);

describe("filtro de accesibilidad", () => {
  it("sin filtro muestra todas las alternativas en su orden", () => {
    expect(ids({})).toEqual(["bus-interurbano", "continuar-c3", "bus-adaptado", "tren-bus-local"]);
  });

  it("sin barreras excluye las rutas con barreras y prioriza las adaptadas", () => {
    expect(ids({ sinBarreras: true })).toEqual(["bus-adaptado", "continuar-c3", "bus-interurbano"]);
  });

  it("solo verificada excluye las rutas con accesibilidad no verificada", () => {
    expect(ids({ soloVerificada: true })).toEqual(["continuar-c3", "bus-adaptado"]);
  });

  it("filtra por medio de transporte sin ofrecer Metro ni BiciMAD para Pinto-Aranjuez", () => {
    expect(ids({ medio: "tren" })).toEqual(["continuar-c3", "tren-bus-local"]);
    expect(ids({ medio: "bus" })).toEqual(["bus-interurbano", "bus-adaptado", "tren-bus-local"]);
    expect(ids({ medio: "metro" })).toEqual([]);
    expect(ids({ medio: "bici" })).toEqual([]);
  });
});

describe("nivel de ocupación", () => {
  it("clasifica en baja, media y alta", () => {
    expect([21, 64, 82].map(nivelOcupacion)).toEqual(["baja", "media", "alta"]);
  });
});

describe("coherencia de horarios", () => {
  it("el retraso de 15 minutos da la nueva llegada estimada", () => {
    expect(sumarMin(VIAJE.llegada, VIAJE.retrasoMin)).toBe(VIAJE.llegadaConRetraso);
    expect(recorrido(true).at(-1)?.estimada).toBe("11:05");
    expect(recorrido(false).at(-1)?.estimada).toBe("10:50");
  });

  it("cada alternativa sale a la hora actual y su duración coincide con sus tramos y su llegada", () => {
    for (const a of [...ALTERNATIVAS, ...CONEXIONES_CONTEXTUALES]) {
      const suma = a.tramos.reduce((t, tr) => t + tr.minutos, 0);
      expect(a.duracionMin).toBe(suma);
      expect(a.llegada).toBe(sumarMin(VIAJE.horaActual, suma));
      expect(a.tramos[0]?.inicio).toBe(VIAJE.horaActual);
    }
  });

  it("continuar en el tren llega a la hora estimada con retraso", () => {
    expect(ALTERNATIVAS.find((a) => a.id === "continuar-c3")?.llegada).toBe(VIAJE.llegadaConRetraso);
  });
});
