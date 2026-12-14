import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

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
