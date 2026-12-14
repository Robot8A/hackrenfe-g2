import { createFileRoute, Link } from "@tanstack/react-router";
import { CircleCheck, Route as RouteIcon, TriangleAlert } from "lucide-react";

import { useDemo } from "@/lib/demo-context";
import { CONEXIONES, minutosEntre, VIAJE } from "@/lib/viaje";

export const Route = createFileRoute("/incidencia")({
  head: () => ({
    meta: [
      { title: "Incidencia en la línea C3 | Renfe" },
      {
        name: "description",
        content: "Qué ha ocurrido en la línea C3, cómo afecta a tu viaje y nueva hora estimada de llegada. Datos simulados.",
      },
      { property: "og:title", content: "Incidencia en la línea C3" },
      { property: "og:description", content: "Entiende el impacto del retraso en tu viaje. Datos simulados." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: IncidenciaPage,
});

function IncidenciaPage() {
  const { incidencia, setIncidencia } = useDemo();

  if (!incidencia) {
    return (
      <div className="px-4 pt-4">
        <h1 className="text-xl font-bold tracking-tight">Estado de la línea C3</h1>
        <div className="mt-4 rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
          <CircleCheck className="mx-auto size-10 text-success" aria-hidden />
          <p className="mt-3 text-base font-bold">Sin incidencias</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Tu tren {VIAJE.tren} circula en hora. Llegada estimada a {VIAJE.destino} a las {VIAJE.llegada}.
          </p>
          <button
            type="button"
            onClick={() => setIncidencia(true)}
            className="mt-5 rounded-full border border-input px-4 py-2 text-sm font-medium hover:bg-accent"
          >
            Simular incidencia
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 px-4 pt-4">
      <section role="alert" className="overflow-hidden rounded-2xl border-2 border-primary bg-card shadow-sm">
        <div className="flex items-center gap-3 bg-primary px-4 py-3.5 text-primary-foreground">
          <TriangleAlert className="size-7 shrink-0" aria-hidden />
          <div>
            <h1 className="text-lg leading-tight font-extrabold tracking-tight uppercase">
              Incidencia en la línea C3
            </h1>
            <p className="text-xs opacity-90">Comunicada a las {VIAJE.horaActual} · {VIAJE.tren}</p>
          </div>
        </div>
        <dl className="divide-y divide-border px-4">
          {[
            ["Estación", VIAJE.paradaActual],
            ["Retraso estimado", `${VIAJE.retrasoMin} minutos`],
            ["Causa", "Pendiente de confirmación"],
            ["Estado del servicio", `Afectado · tren detenido en ${VIAJE.paradaActual}`],
          ].map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-3 py-2.5">
              <dt className="text-sm text-muted-foreground">{k}</dt>
              <dd className="text-right text-sm font-bold">{v}</dd>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-3 py-2.5">
            <dt className="text-sm text-muted-foreground">Nueva llegada estimada</dt>
            <dd className="text-right whitespace-nowrap tabular-nums">
              <span className="text-2xl font-extrabold text-primary">{VIAJE.llegadaConRetraso}</span>{" "}
              <span className="text-xs text-muted-foreground">
                antes <s>{VIAJE.llegada}</s>
              </span>
            </dd>
          </div>
        </dl>
      </section>

      <section className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm">
        <div>
          <h2 className="text-sm font-bold">Qué ha ocurrido</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Tu tren está detenido en {VIAJE.paradaActual}. La causa está pendiente de confirmación; te avisaremos en
            cuanto se conozca.
          </p>
        </div>
        <div>
          <h2 className="text-sm font-bold">Cómo afecta a tu viaje</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Si sigues en este tren llegarás a {VIAJE.destino} a las {VIAJE.llegadaConRetraso}, {VIAJE.retrasoMin}{" "}
            minutos más tarde. No necesitas cambiar de andén ni de coche.
          </p>
        </div>
        <div>
          <h2 className="text-sm font-bold">Conexiones en {VIAJE.destino}</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {CONEXIONES.map((c) => {
              const margen = minutosEntre(VIAJE.llegadaConRetraso, c.hora);
              return margen < 0 ? (
                <li key={c.nombre} className="rounded-xl bg-warning p-3 text-warning-foreground">
                  <span className="font-semibold">
                    {c.nombre} ({c.hora}):
                  </span>{" "}
                  comprometida, sale antes de tu llegada.
                  {c.siguiente ? ` Siguiente previsto a las ${c.siguiente}.` : ""}
                </li>
              ) : (
                <li key={c.nombre} className="rounded-xl bg-secondary p-3">
                  <span className="font-semibold">
                    {c.nombre} ({c.hora}):
                  </span>{" "}
                  sigue siendo posible, con {margen} minutos de margen.
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">Conexiones simuladas para la demostración.</p>
        </div>
      </section>

      <Link
        to="/alternativas"
        className="flex w-full items-center justify-center gap-2 rounded-full bg-primary px-4 py-3.5 text-base font-semibold text-primary-foreground hover:bg-primary/90"
      >
        <RouteIcon className="size-5" aria-hidden /> Buscar alternativas
      </Link>

      <button
        type="button"
        onClick={() => setIncidencia(false)}
        className="w-full rounded-full border border-input bg-background px-4 py-2.5 text-sm font-medium text-foreground hover:bg-accent"
      >
        Restablecer simulación
      </button>
    </div>
  );
}
