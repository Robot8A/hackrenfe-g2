import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { ArrowRight, CircleCheck, Rocket } from "lucide-react";

import {
  AccesibilidadBadge,
  AccesosLista,
  EtiquetaBadge,
  colorLinea,
  LineaBadge,
  ModoIcon,
  SinIncidencia,
  TramosBarra,
} from "@/components/AlternativaBits";
import { BarraTitulo, Nuevo } from "@/components/Oficial";
import { MapaRecorrido } from "@/components/Seguimiento";
import { cn } from "@/lib/utils";
import { useDatos } from "@/lib/datos-context";
import { useDemo } from "@/lib/demo-context";
import { buscarAlternativaEn, MODO_LABEL } from "@/lib/viaje";

export const Route = createFileRoute("/alternativas/$id")({
  // Las alternativas del backend solo existen en el navegador: se buscan en el componente.
  head: () => ({
    meta: [
      { title: "Detalle de trayecto · Alternativa | Cercanías" },
      {
        name: "description",
        content: "Itinerario paso a paso, accesibilidad y ocupación estimada. Demo del Grupo 2.",
      },
      { property: "og:type", content: "website" },
    ],
  }),
  component: DetallePage,
  errorComponent: ({ error }: ErrorComponentProps) => (
    <p role="alert" className="px-4 pt-8 text-center text-sm">
      No se ha podido cargar la alternativa. {error instanceof Error ? error.message : ""}
    </p>
  ),
});

function DetallePage() {
  const { id } = Route.useParams();
  const datos = useDatos();
  const { viaje: VIAJE, proximaParada: PROXIMA_PARADA } = datos;
  const { rutaElegida, setRutaElegida, incidencia } = useDemo();
  const a = buscarAlternativaEn(datos, id);
  const destino = datos.paradas.length - 1;
  const volver = <BarraTitulo titulo="Detalle de trayecto" volver="/alternativas" />;

  if (!a) {
    return (
      <div>
        {volver}
        <div className="px-4 pt-8 text-center">
          <p className="text-base font-bold">Esta alternativa no existe</p>
          <Link
            to="/alternativas"
            className="mt-3 inline-block text-sm font-semibold text-primary underline"
          >
            Ver todas las alternativas
          </Link>
        </div>
      </div>
    );
  }
  const elegida = rutaElegida === a.id;

  if (!incidencia) {
    return (
      <div>
        {volver}
        <div className="px-4 pt-2">
          <SinIncidencia />
        </div>
      </div>
    );
  }

  return (
    <div>
      {volver}
      <MapaRecorrido
        posicion={PROXIMA_PARADA}
        resaltado={a.mapa.tren ?? [PROXIMA_PARADA, PROXIMA_PARADA]}
        bus={a.mapa.bus}
        etiquetas={[
          ...new Set([0, PROXIMA_PARADA, ...(a.mapa.bus ? [a.mapa.bus[0]] : []), destino]),
        ]}
      />
      <div className="relative -mt-4 space-y-4 rounded-t-3xl bg-background px-4 pt-2 shadow-[0_-6px_16px_-10px_rgb(0_0_0/0.35)]">
        <span className="mx-auto block h-1 w-10 rounded-full bg-border" aria-hidden />

        <section className="text-center">
          {a.etiquetas.length > 0 && (
            <div className="flex flex-wrap justify-center gap-1.5">
              {a.etiquetas.map((et) => (
                <EtiquetaBadge key={et} etiqueta={et} />
              ))}
            </div>
          )}
          <h1 className="mt-2 text-lg leading-tight font-bold tracking-tight">{a.titulo}</h1>
          <p className="text-xs text-muted-foreground">{a.operador}</p>
          <p className="mt-2 text-xs text-muted-foreground">Tiempo estimado</p>
          <p className="text-3xl leading-tight font-bold tabular-nums">{a.duracionMin} min</p>
          <p className="flex items-center justify-center gap-1.5 text-sm font-semibold tabular-nums">
            Salida {a.salida} <ArrowRight className="size-3.5" aria-hidden /> Llegada {a.llegada}
          </p>
          <div className="mt-2 flex justify-center">
            <AccesibilidadBadge estado={a.accesibilidad} />
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">{a.estadoInfo}</p>
          <div className="mt-3 flex justify-center">
            <TramosBarra tramos={a.tramos} />
          </div>
          {a.notaCobertura && (
            <p className="mt-3 rounded-xl bg-warning p-3 text-left text-xs text-warning-foreground">
              {a.notaCobertura}
            </p>
          )}
          <p className="mt-3 rounded-xl bg-secondary p-3 text-left text-sm">
            <Nuevo className="mr-1.5 align-middle" />
            <span className="font-semibold">Por qué esta ruta: </span>
            {a.motivo}
          </p>
        </section>

        <section className="border-t border-border pt-4" aria-labelledby="itinerario">
          <h2 id="itinerario" className="text-sm font-bold">
            Paso a paso desde {a.origen ?? VIAJE.paradaActual}
          </h2>
          <ol className="mt-3">
            {a.tramos.map((t, i) => (
              <li
                key={i}
                className="relative grid grid-cols-[3rem_1.5rem_minmax(0,1fr)_auto] gap-2 pb-5"
              >
                <span
                  className={cn(
                    "absolute top-6 bottom-0 left-[calc(3.5rem+0.75rem-1.5px)]",
                    t.modo === "tren"
                      ? "w-[3px]"
                      : t.modo === "metro"
                        ? "w-[3px] bg-access"
                        : t.modo === "taxi"
                          ? "w-[3px] bg-warning-foreground"
                          : t.modo === "bici"
                            ? "w-[3px] bg-ok-fuerte"
                            : t.modo === "bus"
                              ? "w-[3px] bg-foreground"
                              : "border-l-[3px] border-dotted border-muted-foreground",
                  )}
                  style={t.modo === "tren" ? { backgroundColor: colorLinea(t.linea) } : undefined}
                  aria-hidden
                />
                {/* Como en la app oficial: la hora de subir al tren va en un recuadro del color
                    de la línea; el resto de horas, en texto normal. */}
                <p className="text-right text-sm leading-6 font-bold tabular-nums">
                  {t.modo === "tren" ? (
                    <span
                      className="rounded-[6px] px-1 py-0.5 text-white"
                      style={{ backgroundColor: colorLinea(t.linea) }}
                    >
                      {t.inicio}
                    </span>
                  ) : (
                    t.inicio
                  )}
                </p>
                <span className="relative z-10 flex size-6 items-center justify-center rounded-full bg-background">
                  {t.modo === "tren" ? (
                    <LineaBadge
                      className="size-7 justify-center rounded-full px-0 text-[11px]"
                      linea={t.linea}
                    />
                  ) : (
                    <ModoIcon modo={t.modo} className="size-4" />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="text-xs leading-6 text-muted-foreground">{MODO_LABEL[t.modo]}</p>
                  <p className="text-sm font-medium">{t.descripcion}</p>
                  {t.detalle && <p className="text-xs text-muted-foreground">{t.detalle}</p>}
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {t.inicio} – {t.fin}
                  </p>
                </div>
                <p className="text-sm leading-6 text-muted-foreground tabular-nums">
                  {t.minutos} min
                </p>
              </li>
            ))}
            <li className="grid grid-cols-[3rem_1.5rem_minmax(0,1fr)] gap-2">
              <p className="text-right text-sm leading-6 font-bold tabular-nums">{a.llegada}</p>
              <span className="flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <CircleCheck className="size-4" aria-hidden />
              </span>
              <p className="text-sm leading-6 font-bold">Llegada a {a.destino ?? VIAJE.destino}</p>
            </li>
          </ol>
          <p className="mt-3 text-xs text-muted-foreground">{datos.notaHorarios}</p>
        </section>

        <section className="border-t border-border pt-4" aria-labelledby="acc">
          <h2 id="acc" className="text-sm font-bold">
            Accesibilidad: ascensores y accesos
          </h2>
          <AccesosLista accesos={a.accesos} className="mt-3" />
        </section>

        {elegida ? (
          <div
            role="status"
            className="rounded-2xl border border-success/30 bg-success/8 p-4 text-center"
          >
            <p className="flex items-center justify-center gap-2 text-base font-bold text-ok-fuerte">
              <CircleCheck className="size-5" aria-hidden /> Ruta seleccionada
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Te guiaremos hasta {a.destino ?? VIAJE.destino} por esta ruta.
            </p>
            <button
              type="button"
              onClick={() => setRutaElegida(null)}
              className="mt-2 text-sm font-semibold text-primary underline"
            >
              Cambiar de ruta
            </button>
          </div>
        ) : (
          // Fijo sobre la barra inferior, como «Iniciar trayecto» en la app oficial.
          <div className="sticky bottom-0 z-20 -mx-4 -mb-24 border-t border-border bg-background px-4 pt-3 pb-24">
            <button
              type="button"
              onClick={() => setRutaElegida(a.id)}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-primary px-4 py-3.5 text-base font-semibold text-primary-foreground hover:bg-primary/90"
            >
              <Rocket className="size-5" aria-hidden /> Iniciar trayecto
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
