import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { createContext, useContext, type ReactNode } from "react";

import { API_URL, cargarDatosBackend } from "@/lib/backend";
import { useDemo } from "@/lib/demo-context";
import { DATOS_ESCENARIO } from "@/lib/escenarios";
import { DATOS_MOCK, type DatosViaje } from "@/lib/viaje";

interface Datos extends DatosViaje {
  /** Vuelve a pedir los datos al backend (botón «Actualizar»). */
  recargar: () => Promise<unknown>;
  recargando: boolean;
}

const DatosContext = createContext<Datos | null>(null);

/**
 * Datos del viaje: de la API del Grupo 2 si VITE_API_URL está definida y responde; si no,
 * los simulados (plan B sin red), avisando de ello en la cabecera.
 */
export function DatosProvider({ children }: { children: ReactNode }) {
  const { escenario } = useDemo();
  const simulado = DATOS_ESCENARIO[escenario];
  const q = useQuery({
    queryKey: ["datos-viaje", API_URL],
    queryFn: ({ signal }) => cargarDatosBackend(signal),
    enabled: Boolean(API_URL),
    staleTime: Infinity,
    retry: 1,
  });

  if (API_URL && q.isPending && !simulado) {
    return (
      <div
        className="flex min-h-screen items-center justify-center gap-2 bg-surface text-sm text-muted-foreground"
        role="status"
      >
        <Loader2 className="size-5 animate-spin" aria-hidden /> Cargando tu viaje…
      </div>
    );
  }

  const base: DatosViaje =
    simulado ??
    q.data ??
    (API_URL
      ? { ...DATOS_MOCK, aviso: "Sin conexión con el servidor · datos simulados de ejemplo" }
      : DATOS_MOCK);

  return (
    <DatosContext.Provider
      value={{ ...base, recargar: () => q.refetch(), recargando: q.isFetching }}
    >
      {children}
    </DatosContext.Provider>
  );
}

export function useDatos(): Datos {
  const ctx = useContext(DatosContext);
  if (!ctx) throw new Error("useDatos debe usarse dentro de DatosProvider");
  return ctx;
}
