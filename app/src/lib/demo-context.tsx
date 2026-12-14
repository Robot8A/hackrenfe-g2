import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import type { EscenarioId } from "@/lib/escenarios";

// La incidencia simulada y la ruta elegida sobreviven a una recarga o a entrar por URL
// (sessionStorage): en una demo en directo, recargar no debe devolverte al principio.
const CLAVE = "g2-demo";

interface DemoState {
  incidencia: boolean;
  setIncidencia: (activa: boolean) => void;
  rutaElegida: string | null;
  setRutaElegida: (id: string | null) => void;
  escenario: EscenarioId;
  setEscenario: (id: EscenarioId) => void;
}

const DemoContext = createContext<DemoState | null>(null);

export function DemoProvider({ children }: { children: ReactNode }) {
  const [incidencia, setIncidenciaState] = useState(false);
  const [rutaElegida, setRutaElegida] = useState<string | null>(null);
  const [escenario, setEscenarioState] = useState<EscenarioId>("c3");
  const [cargado, setCargado] = useState(false);
  useEffect(() => {
    try {
      const g = JSON.parse(sessionStorage.getItem(CLAVE) ?? "{}") as {
        incidencia?: boolean;
        rutaElegida?: string | null;
        escenario?: EscenarioId;
      };
      if (g.escenario) setEscenarioState(g.escenario);
      if (g.incidencia) setIncidenciaState(true);
      if (g.rutaElegida) setRutaElegida(g.rutaElegida);
    } catch {
      /* sin sessionStorage: se empieza de cero */
    }
    setCargado(true);
  }, []);
  useEffect(() => {
    if (!cargado) return;
    try {
      sessionStorage.setItem(CLAVE, JSON.stringify({ incidencia, rutaElegida, escenario }));
    } catch {
      /* modo privado o sin almacenamiento */
    }
  }, [cargado, incidencia, rutaElegida, escenario]);
  const value = useMemo(() => {
    const setIncidencia = (activa: boolean) => {
      setIncidenciaState(activa);
      if (!activa) setRutaElegida(null);
    };
    // Cambiar de escenario empieza el viaje de cero (sin incidencia ni ruta elegida).
    const setEscenario = (id: EscenarioId) => {
      setEscenarioState(id);
      setIncidenciaState(false);
      setRutaElegida(null);
    };
    return { incidencia, setIncidencia, rutaElegida, setRutaElegida, escenario, setEscenario };
  }, [incidencia, rutaElegida, escenario]);
  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo(): DemoState {
  const ctx = useContext(DemoContext);
  if (!ctx) throw new Error("useDemo debe usarse dentro de DemoProvider");
  return ctx;
}
