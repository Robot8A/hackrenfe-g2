import { createFileRoute, Link } from "@tanstack/react-router";
import { Accessibility, CircleCheck, Route as RouteIcon } from "lucide-react";
import { useState } from "react";

import { LineaBadge } from "@/components/AlternativaBits";
import { BarraTitulo, Nuevo, Pestanas } from "@/components/Oficial";
import { useDatos } from "@/lib/datos-context";
import { useDemo } from "@/lib/demo-context";
import { minutosEntre } from "@/lib/viaje";

type Pestana = "lineas" | "accesibilidad" | "estaciones";

export const Route = createFileRoute("/incidencia")({
  head: () => ({
    meta: [
      { title: "Avisos · Línea C3 | Cercanías" },
      {
        name: "description",
        content:
          "Avisos de la línea y qué significan para tu viaje, en lenguaje claro. Demo del Grupo 2.",
      },
      { property: "og:title", content: "Avisos · Línea C3" },
      {
        property: "og:description",
        content: "Entiende el impacto del aviso en tu viaje. Demo del Grupo 2.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Avisos,
});

function Avisos() {
  const { incidencia, setIncidencia } = useDemo();
  const datos = useDatos();
  const { viaje } = datos;
  const [pestana, setPestana] = useState<Pestana>("lineas");
  const accesibles = datos.coches.filter((c) => c.servicios.includes("pmr")).map((c) => c.numero);

  return (
    <div className="min-h-[calc(100dvh-2.5rem)] bg-background pb-4">
      <BarraTitulo titulo="Avisos" cerrar="/viaje" />
      <div className="px-4">
        <Pestanas<Pestana>
          etiqueta="Tipo de aviso"
          activa={pestana}
          onCambiar={setPestana}
          opciones={[
            { valor: "lineas", texto: "Líneas" },
            { valor: "accesibilidad", texto: "Accesibilidad" },
            { valor: "estaciones", texto: "Estaciones" },
          ]}
        />
      </div>

      {pestana !== "lineas" ? (
        <p className="px-4 pt-6 text-sm text-muted-foreground">
          {pestana === "accesibilidad"
            ? `Sin avisos de ascensores en tu recorrido. ${accesibles.length ? `La zona accesible de tu tren está en el coche ${accesibles.join(", ")}.` : ""}`
            : "Sin avisos en las estaciones de tu recorrido."}
        </p>
      ) : !incidencia ? (
        <div className="px-4 pt-6 text-center">
          <CircleCheck className="mx-auto size-10 text-ok-fuerte" aria-hidden />
          <p className="mt-3 text-base font-bold">Sin avisos en la línea {viaje.linea}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Tu tren circula en hora. Llegada a {viaje.destino} a las {viaje.llegada}.
          </p>
          <button
            type="button"
            onClick={() => setIncidencia(true)}
            className="mt-5 rounded-full border border-input px-4 py-2 text-sm font-medium hover:bg-accent"
          >
            Simular incidencia
          </button>
        </div>
      ) : (
        <div className="space-y-5 px-4 pt-6">
          {/* Aviso tal como lo publica hoy la app: línea + texto del operador. */}
          <section className="border-b border-border pb-5">
            <LineaBadge className="h-6" linea={viaje.linea} />
            <p className="mt-3 text-base leading-relaxed">
              #Mad{viaje.linea} Incidencia en {viaje.paradaActual}. Los trenes pueden sufrir
              retrasos. Causa pendiente de confirmación.
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Comunicado a las {viaje.horaActual}
            </p>
          </section>

          {/* Lo nuevo: qué significa ese aviso para este viajero, con su tren y su destino. */}
          <section
            className="rounded-3xl border-2 border-foreground bg-card p-4"
            aria-labelledby="para-ti"
          >
            <h2 id="para-ti" className="flex items-center gap-2 text-base font-bold">
              Qué significa para ti <Nuevo />
            </h2>
            <p className="mt-2 text-sm">
              Tu tren de las {viaje.salida} está detenido en <b>{viaje.paradaActual}</b>. Si sigues
              en él, llegarás a {viaje.destino} hacia las{" "}
              <b className="text-primary tabular-nums">{viaje.llegadaConRetraso}</b>{" "}
              <s className="text-xs text-muted-foreground tabular-nums">{viaje.llegada}</s>,{" "}
              {viaje.retrasoMin} min más tarde. No necesitas cambiar de andén ni de coche.
            </p>
            {accesibles.length > 0 && (
              <p className="mt-2 flex items-center gap-2 text-sm">
                <Accessibility className="size-4 shrink-0 text-access" aria-hidden />
                La zona accesible está en el coche {accesibles.join(", ")}.
              </p>
            )}
            {datos.conexiones.length > 0 && (
              <h3 className="mt-4 text-sm font-bold">Conexiones en {viaje.destino}</h3>
            )}
            <ul className="mt-2 space-y-2 text-sm">
              {datos.conexiones.map((c) => {
                const margen = minutosEntre(viaje.llegadaConRetraso, c.hora);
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
            <Link
              to="/alternativas"
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-primary px-4 py-3.5 text-base font-semibold text-primary-foreground hover:bg-primary/90"
            >
              <RouteIcon className="size-5" aria-hidden /> Ver alternativas
            </Link>
          </section>
          {datos.notaIncidencia && (
            <p className="text-[11px] text-muted-foreground">{datos.notaIncidencia}</p>
          )}
        </div>
      )}
    </div>
  );
}
