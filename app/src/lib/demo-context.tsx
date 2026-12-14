import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

// La incidencia simulada y la ruta elegida sobreviven a una recarga o a entrar por URL
// (sessionStorage): en una demo en directo, recargar no debe devolverte al principio.
const CLAVE = "g2-demo";

interface DemoState {
  incidencia: boolean;
  setIncidencia: (activa: boolean) => void;
  rutaElegida: string | null;
  setRutaElegida: (id: string | null) => void;
}

const DemoContext = createContext<DemoState | null>(null);

export function DemoProvider({ children }: { children: ReactNode }) {
  const [incidencia, setIncidenciaState] = useState(false);
  const [rutaElegida, setRutaElegida] = useState<string | null>(null);
  const [cargado, setCargado] = useState(false);
  useEffect(() => {
    try {
      const g = JSON.parse(sessionStorage.getItem(CLAVE) ?? "{}") as {
        incidencia?: boolean;
        rutaElegida?: string | null;
      };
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
      sessionStorage.setItem(CLAVE, JSON.stringify({ incidencia, rutaElegida }));
    } catch {
      /* modo privado o sin almacenamiento */
    }
  }, [cargado, incidencia, rutaElegida]);
  const value = useMemo(() => {
    const setIncidencia = (activa: boolean) => {
      setIncidenciaState(activa);
      if (!activa) setRutaElegida(null);
    };
    return { incidencia, setIncidencia, rutaElegida, setRutaElegida };
  }, [incidencia, rutaElegida]);
  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo(): DemoState {
  const ctx = useContext(DemoContext);
  if (!ctx) throw new Error("useDemo debe usarse dentro de DemoProvider");
  return ctx;
}
