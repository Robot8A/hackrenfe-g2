import { Link, useRouterState } from "@tanstack/react-router";
import { CircleUserRound, Info, Radar, Ticket, TrainFront } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import { colorLinea } from "@/components/AlternativaBits";
import { useDatos } from "@/lib/datos-context";
import { useDemo } from "@/lib/demo-context";
import { cn } from "@/lib/utils";

// Barra inferior de la app oficial: Viajar, En Vivo, Billetes, Perfil y Ayuda. La demo solo
// amplía Viajar y En Vivo; el resto se muestra para situar las mejoras dentro de la app actual.
const NAV = [
  { to: "/", label: "Viajar", icon: TrainFront, rutas: ["/", "/alternativas"] },
  { to: "/mapa", label: "En Vivo", icon: Radar, rutas: ["/mapa", "/viaje", "/incidencia"] },
  { label: "Billetes", icon: Ticket },
  { label: "Perfil", icon: CircleUserRound },
  { label: "Ayuda", icon: Info },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { incidencia, setIncidencia } = useDemo();
  const { aviso, viaje } = useDatos();
  const ruta = useRouterState({ select: (s) => s.location.pathname });

  return (
    <div className="min-h-screen bg-neutral-300">
      <div
        className="mx-auto flex min-h-screen max-w-md flex-col bg-surface shadow-xl"
        // El esquema del recorrido se pinta con el color de la línea del escenario.
        style={{ "--brand-deep": colorLinea(viaje.linea) } as CSSProperties}
      >
        {/* Franja de la demo: no forma parte de la app, controla la simulación. */}
        <div className="sticky top-0 z-40 flex items-center justify-between gap-3 bg-neutral-900 px-4 py-1.5 text-white">
          <p className="min-w-0 text-[11px] leading-tight text-white/85">Demo Grupo 2 · {aviso}</p>
          <button
            type="button"
            aria-pressed={incidencia}
            onClick={() => setIncidencia(!incidencia)}
            className={cn(
              "shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors",
              incidencia
                ? "border-white bg-white text-neutral-900"
                : "border-white/50 hover:bg-white/10",
            )}
          >
            {incidencia ? "Restablecer" : "Simular incidencia"}
          </button>
        </div>

        <main className="flex-1 pb-28">{children}</main>

        <nav aria-label="Navegación principal" className="sticky bottom-3 z-30 mx-3">
          <div className="grid grid-cols-5 rounded-full border-2 border-[#333333] bg-background p-1 shadow-lg">
            {NAV.map((item) => {
              const Icon = item.icon;
              if (!("to" in item)) {
                return (
                  <span
                    key={item.label}
                    aria-disabled="true"
                    title="No incluido en la demo"
                    className="flex flex-col items-center gap-0.5 rounded-full py-2 text-[11px] font-medium text-[#333333]/45"
                  >
                    <Icon className="size-5" aria-hidden />
                    {item.label}
                  </span>
                );
              }
              const activo = item.rutas.some((r) =>
                r === "/" ? ruta === "/" : ruta.startsWith(r),
              );
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={activo ? "page" : undefined}
                  className={cn(
                    "relative flex flex-col items-center gap-0.5 rounded-full py-2 text-[11px] font-semibold",
                    activo ? "bg-nav-activo text-foreground" : "text-[#333333]",
                  )}
                >
                  <Icon className={cn("size-5", activo && "text-primary")} aria-hidden />
                  {item.label}
                  {item.to === "/mapa" && incidencia && (
                    <span
                      className="absolute top-1.5 right-[30%] size-2 rounded-full bg-primary"
                      aria-label="1 aviso"
                    />
                  )}
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
