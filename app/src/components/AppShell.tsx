import { Link } from "@tanstack/react-router";
import { Bell, House, Route as RouteIcon, TrainFront, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { LogoCercanias } from "@/components/LogoCercanias";
import { useDemo } from "@/lib/demo-context";
import { cn } from "@/lib/utils";
import { VIAJE } from "@/lib/viaje";

const NAV = [
  { to: "/", label: "Inicio", icon: House },
  { to: "/viaje", label: "Mi viaje", icon: TrainFront },
  { to: "/incidencia", label: "Incidencia", icon: TriangleAlert },
  { to: "/alternativas", label: "Alternativas", icon: RouteIcon },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { incidencia, setIncidencia } = useDemo();

  return (
    <div className="min-h-screen bg-surface">
      <div className="mx-auto flex min-h-screen max-w-md flex-col bg-background shadow-xl">
        <header className="sticky top-0 z-30">
          <div className="flex items-center justify-between bg-primary px-5 py-3 text-primary-foreground">
            <Link to="/" className="flex items-center" aria-label="Renfe Cercanías. Inicio">
              <LogoCercanias className="h-8 w-auto" />
            </Link>
            <Link
              to="/incidencia"
              className="relative rounded-full p-2 hover:bg-white/15"
              aria-label={incidencia ? "Avisos: 1 incidencia activa" : "Avisos: sin incidencias"}
            >
              <Bell className="size-5" aria-hidden />
              {incidencia && (
                <span className="absolute top-1 right-1 size-2.5 rounded-full border-2 border-primary bg-white" />
              )}
            </Link>
          </div>
          <div className="flex items-center justify-between gap-3 border-b border-border bg-secondary px-5 py-1.5">
            <p className="min-w-0 text-[11px] text-muted-foreground">
              Entorno de demostración · Datos simulados
            </p>
            <button
              type="button"
              aria-pressed={incidencia}
              onClick={() => setIncidencia(!incidencia)}
              className={cn(
                "shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                incidencia
                  ? "border-brand-deep bg-brand-deep text-white"
                  : "border-input bg-background text-foreground hover:bg-accent",
              )}
            >
              {incidencia ? "Restablecer simulación" : "Simular incidencia"}
            </button>
          </div>
        </header>

        <main className="flex-1 pb-6">{children}</main>

        <nav
          aria-label="Navegación principal"
          className="sticky bottom-0 z-30 grid grid-cols-4 border-t border-border bg-background"
        >
          {NAV.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              activeOptions={{ exact: to === "/" }}
              className="relative flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium text-muted-foreground data-[status=active]:text-primary"
            >
              <span className="relative">
                <Icon className="size-5" aria-hidden />
                {to === "/incidencia" && incidencia && (
                  <span className="absolute -top-0.5 -right-1 size-2 rounded-full bg-primary" />
                )}
              </span>
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
