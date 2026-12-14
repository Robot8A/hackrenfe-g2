import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, ChevronDown, ChevronRight, Loader2, RefreshCw, TriangleAlert } from "lucide-react";
import { useState } from "react";

import { Pictograma, ServicioIcon, TrainOccupancy } from "@/components/TrainOccupancy";
import { CabeceraTren, LineaTemporal, MapaRecorrido } from "@/components/Seguimiento";
import { useDemo } from "@/lib/demo-context";
import { cn } from "@/lib/utils";
import {
  COCHES,
  NIVEL_LABEL,
  nivelOcupacion,
  PARADAS,
  PROXIMA_PARADA,
  recorrido,
  SERVICIO_LABEL,
  VIAJE,
} from "@/lib/viaje";

export const Route = createFileRoute("/viaje")({
  validateSearch: (search: Record<string, unknown>): { vista?: "recorrido" } =>
    search["vista"] === "recorrido" ? { vista: "recorrido" } : {},
  head: () => ({
    meta: [
      { title: "Mi viaje C3 · Ocupación por coche | Renfe" },
      {
        name: "description",
        content: "Tren C3 Madrid-Atocha → Aranjuez: estado del servicio y ocupación de los cinco coches. Datos simulados.",
      },
      { property: "og:title", content: "Mi viaje C3 · Ocupación por coche" },
      { property: "og:description", content: "Mira dónde hay más espacio antes de subir. Datos simulados." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ViajePage,
});

// Variaciones simuladas que se aplican al pulsar «Actualizar».
const VARIACIONES = [
  [0, 0, 0, 0, 0],
  [2, -3, 4, 3, -2],
  [-1, 2, 1, -2, 3],
] as const;

const DESTINO = PARADAS.length - 1;

function ViajePage() {
  const { vista } = Route.useSearch();
  const { incidencia } = useDemo();
  const enRecorrido = vista === "recorrido";
  const tab = (activa: boolean) =>
    cn(
      "flex-1 rounded-full px-3 py-1.5 text-center text-sm font-semibold",
      activa ? "bg-white text-primary" : "text-white/90",
    );

  return (
    <div>
      <CabeceraTren
        estado={incidencia ? `Detenido en ${VIAJE.paradaActual}` : "En hora"}
        velocidad={incidencia ? 0 : undefined}
      />
      <div className="bg-primary px-4 pb-3">
        <nav aria-label="Vistas del viaje" className="flex rounded-full bg-black/20 p-0.5">
          <Link to="/viaje" replace resetScroll={false} aria-current={enRecorrido ? undefined : "page"} className={tab(!enRecorrido)}>
            Tren y ocupación
          </Link>
          <Link
            to="/viaje"
            search={{ vista: "recorrido" }}
            replace
            resetScroll={false}
            aria-current={enRecorrido ? "page" : undefined}
            className={tab(enRecorrido)}
          >
            Recorrido
          </Link>
        </nav>
      </div>
      {enRecorrido ? <Recorrido /> : <Ocupacion />}
    </div>
  );
}

function AvisoIncidencia() {
  return (
    <Link
      to="/incidencia"
      role="alert"
      className="flex items-center gap-3 rounded-2xl border-2 border-primary bg-accent p-3 text-accent-foreground"
    >
      <TriangleAlert className="size-6 shrink-0 text-primary" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold">Incidencia en la línea {VIAJE.linea}</span>
        <span className="block text-sm">
          Tren detenido en {VIAJE.paradaActual} · +{VIAJE.retrasoMin} min. Ver detalle
        </span>
      </span>
      <ChevronRight className="size-5 shrink-0" aria-hidden />
    </Link>
  );
}

function Recorrido() {
  const { incidencia } = useDemo();
  const [todas, setTodas] = useState(false);
  const paradas = recorrido(incidencia).map((p, i) => ({
    ...p,
    ...(i === 0 ? { rol: "Origen" } : i === DESTINO ? { rol: "Destino" } : {}),
  }));
  const visibles = todas ? paradas : paradas.filter((_, i) => i === 0 || i === PROXIMA_PARADA || i === DESTINO);
  const proxima = paradas[PROXIMA_PARADA];
  const posicion = incidencia ? PROXIMA_PARADA : PROXIMA_PARADA - 0.3;

  return (
    <div>
      <MapaRecorrido posicion={posicion} resaltado={[0, posicion]} etiquetas={[0, PROXIMA_PARADA, DESTINO]} />
      <section
        aria-label="Información del servicio"
        className="relative -mt-4 space-y-4 rounded-t-3xl bg-background px-4 pt-2 shadow-[0_-6px_16px_-10px_rgb(0_0_0/0.35)]"
      >
        <span className="mx-auto block h-1 w-10 rounded-full bg-border" aria-hidden />
        <div className="flex items-center justify-between gap-3">
          <p className="flex min-w-0 items-center gap-1 text-base font-bold">
            <span className="truncate">{VIAJE.origen}</span>
            <ArrowRight className="size-4 shrink-0" aria-hidden />
            <span className="sr-only">a</span>
            <span className="truncate">{VIAJE.destino}</span>
          </p>
          <span
            className={cn(
              "shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold",
              incidencia ? "bg-primary text-primary-foreground" : "bg-success/12 text-success",
            )}
          >
            {incidencia ? `Servicio afectado · +${VIAJE.retrasoMin} min` : "En hora"}
          </span>
        </div>

        {incidencia && <AvisoIncidencia />}

        <dl className="grid grid-cols-3 gap-2 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Salida</dt>
            <dd className="text-lg font-bold tabular-nums">{VIAJE.salida}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Llegada estimada</dt>
            <dd className="text-lg font-bold tabular-nums">
              {incidencia ? (
                <>
                  <span className="text-primary">{VIAJE.llegadaConRetraso}</span>{" "}
                  <s className="text-xs font-medium text-muted-foreground">{VIAJE.llegada}</s>
                </>
              ) : (
                VIAJE.llegada
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Actualizado</dt>
            <dd className="text-lg font-bold tabular-nums">{VIAJE.horaActual}</dd>
          </div>
        </dl>

        <p className="rounded-xl bg-secondary px-3 py-2 text-sm">
          <span className="text-muted-foreground">{incidencia ? "Parada actual: " : "Próxima parada: "}</span>
          <span className="font-semibold">{proxima?.nombre}</span>
          <span className="text-muted-foreground">
            {incidencia ? ` · salida estimada ${proxima?.salidaEstimada}` : ` · ${proxima?.hora}`}
          </span>
        </p>

        <div>
          <h2 className="mb-3 text-sm font-bold">Paradas y horarios</h2>
          <LineaTemporal paradas={visibles} />
          <button
            type="button"
            aria-expanded={todas}
            onClick={() => setTodas(!todas)}
            className="mt-3 flex items-center gap-1 text-sm font-semibold text-primary underline"
          >
            {todas ? "Mostrar menos paradas" : `Mostrar las ${paradas.length} paradas`}
            <ChevronDown className={cn("size-4 transition-transform", todas && "rotate-180")} aria-hidden />
          </button>
        </div>
      </section>
    </div>
  );
}

function Ocupacion() {
  const { incidencia } = useDemo();
  const [seleccionado, setSeleccionado] = useState<number>(VIAJE.cocheUsuario);
  const [tick, setTick] = useState(0);
  const [actualizando, setActualizando] = useState(false);

  const variacion = VARIACIONES[tick % VARIACIONES.length] ?? VARIACIONES[0];
  const coches = COCHES.map((c, i) => ({ ...c, ocupacion: c.ocupacion + (variacion[i] ?? 0) }));
  const coche = coches.find((c) => c.numero === seleccionado) ?? coches[0];
  const masLibre = coches.reduce((a, b) => (b.ocupacion < a.ocupacion ? b : a));
  const distancia = Math.abs(masLibre.numero - VIAJE.cocheUsuario);

  function actualizar() {
    if (actualizando) return;
    setActualizando(true);
    window.setTimeout(() => {
      setTick((t) => t + 1);
      setActualizando(false);
    }, 600);
  }

  return (
    <div className="space-y-4 px-4 pt-4">
      {incidencia && <AvisoIncidencia />}

      <section aria-labelledby="ocupacion">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
          <div className="min-w-0">
            <h2 id="ocupacion" className="text-base font-bold">
              Formación y ocupación del tren
            </h2>
            <p className="text-xs text-muted-foreground" role="status">
              {actualizando ? "Actualizando…" : `Ocupación simulada · actualizada a las ${VIAJE.horaActual}`}
            </p>
          </div>
          <button
            type="button"
            onClick={actualizar}
            disabled={actualizando}
            className="flex shrink-0 items-center gap-1.5 rounded-full border border-input px-3 py-1.5 text-xs font-medium hover:bg-accent disabled:opacity-60"
          >
            {actualizando ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <RefreshCw className="size-3.5" aria-hidden />
            )}
            Actualizar
          </button>
        </div>

        <div className="mt-3 rounded-2xl border border-border bg-card p-3 shadow-sm">
          <p className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
            <span>Cola</span>
            <span className="flex items-center gap-1">
              Sentido {VIAJE.destino} <ArrowRight className="size-3.5" aria-hidden />
            </span>
          </p>
          <div className={cn("mt-1 transition-opacity", actualizando && "opacity-50")}>
            <TrainOccupancy
              coches={[...coches].reverse()}
              cocheUsuario={VIAJE.cocheUsuario}
              seleccionado={seleccionado}
              onSeleccionar={setSeleccionado}
            />
          </div>
        </div>

        {coche && (
          <div className="mt-3 rounded-2xl bg-secondary p-3.5" aria-live="polite">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <p className="text-sm font-bold">
                Coche {coche.numero}
                {coche.numero === VIAJE.cocheUsuario && (
                  <span className="ml-2 text-xs font-semibold text-primary">Estás aquí</span>
                )}
              </p>
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                <Pictograma nivel={nivelOcupacion(coche.ocupacion)} />
                Ocupación {NIVEL_LABEL[nivelOcupacion(coche.ocupacion)].toLowerCase()} · {coche.ocupacion}%
              </p>
            </div>
            {coche.servicios.length > 0 ? (
              <ul className="mt-2 space-y-1 text-sm">
                {coche.servicios.map((s) => (
                  <li key={s} className="flex items-center gap-2">
                    <ServicioIcon servicio={s} className="size-4 shrink-0" />
                    {SERVICIO_LABEL[s]}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">Sin servicios específicos en este coche.</p>
            )}
          </div>
        )}

        <p className="mt-3 rounded-2xl border border-success/30 bg-success/8 p-3 text-sm">
          <span className="font-semibold text-success">Hay más espacio en el coche {masLibre.numero}.</span>{" "}
          {distancia === 0
            ? "Ya estás en el coche con más espacio."
            : `Está a ${distancia} ${distancia === 1 ? "coche" : "coches"} del tuyo, hacia la ${
                masLibre.numero > VIAJE.cocheUsuario ? "cola" : "cabeza"
              } del tren.`}
        </p>
      </section>
    </div>
  );
}
