import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { useState } from "react";

import { BarraTitulo, ChipOcupacion, ChipRetraso, Nuevo, Pestanas } from "@/components/Oficial";
import { CabeceraTren, LineaTemporal, MapaRecorrido } from "@/components/Seguimiento";
import { Pictograma, ServicioIcon, TrainOccupancy } from "@/components/TrainOccupancy";
import { useDatos } from "@/lib/datos-context";
import { useDemo } from "@/lib/demo-context";
import { cn } from "@/lib/utils";
import { NIVEL_LABEL, nivelCoche, recorridoDe, SERVICIO_LABEL } from "@/lib/viaje";

type Vista = "ocupacion" | "recorrido";

export const Route = createFileRoute("/viaje")({
  validateSearch: (search: Record<string, unknown>): { vista?: "recorrido" } =>
    search["vista"] === "recorrido" ? { vista: "recorrido" } : {},
  head: () => ({
    meta: [
      { title: "En Vivo · Tu tren C3 y su ocupación | Cercanías" },
      {
        name: "description",
        content:
          "Estado del tren en tiempo real, avisos de la línea y ocupación estimada por coche. Demo del Grupo 2.",
      },
      { property: "og:title", content: "En Vivo · Tu tren C3 y su ocupación" },
      {
        property: "og:description",
        content: "Mira dónde hay más espacio antes de subir. Demo del Grupo 2.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: EnVivo,
});

// Solo para el plan B sin backend: pequeñas variaciones simuladas al pulsar «Actualizar».
const VARIACIONES = [
  [0, 0, 0, 0, 0],
  [2, -3, 4, 3, -2],
  [-1, 2, 1, -2, 3],
] as const;

function EnVivo() {
  const { vista } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { incidencia } = useDemo();
  const { viaje } = useDatos();
  const activa: Vista = vista === "recorrido" ? "recorrido" : "ocupacion";

  return (
    <div>
      <BarraTitulo titulo="En Vivo" volver="/" />
      <div className="mx-3 rounded-[2rem] border border-foreground/20 bg-background pb-4 shadow-sm">
        <CabeceraTren />
        <div className="space-y-3 px-4 pt-3">
          {incidencia && <AvisosLinea />}
          <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
            <p className="text-sm text-muted-foreground">
              Última actualización a las {viaje.horaActual}
            </p>
            {incidencia ? (
              <ChipRetraso minutos={viaje.retrasoMin} />
            ) : (
              <span className="rounded-md bg-success/12 px-2 py-1 text-xs font-bold text-ok-fuerte">
                En hora
              </span>
            )}
          </div>
          <Pestanas<Vista>
            etiqueta="Vistas del tren"
            activa={activa}
            onCambiar={(v) =>
              void navigate({
                to: "/viaje",
                search: v === "recorrido" ? { vista: "recorrido" } : {},
                replace: true,
                resetScroll: false,
              })
            }
            opciones={[
              { valor: "ocupacion", texto: "Ocupación" },
              { valor: "recorrido", texto: "Recorrido" },
            ]}
          />
        </div>
        {activa === "recorrido" ? <Recorrido /> : <Ocupacion />}
      </div>
    </div>
  );
}

/** «Hay avisos en la línea» (app oficial) + lo nuevo: qué significa para ti, en una frase. */
function AvisosLinea() {
  const { viaje } = useDatos();
  return (
    <Link
      to="/incidencia"
      role="alert"
      className="block rounded-2xl bg-warning p-3 text-warning-foreground"
    >
      <span className="flex items-center gap-3">
        <CircleAlert className="size-5 shrink-0" aria-hidden />
        <span className="flex-1 text-base font-medium text-foreground">Hay avisos en la línea</span>
        <span className="flex size-6 items-center justify-center rounded-full bg-warning-foreground text-xs font-bold text-white">
          1
        </span>
        <ChevronRight className="size-4" aria-hidden />
      </span>
      <span className="mt-2 flex items-start gap-2 border-t border-warning-foreground/20 pt-2 text-sm text-foreground">
        <Nuevo className="mt-0.5" />
        <span>
          Tu tren está detenido en {viaje.paradaActual}. Llegarás hacia las{" "}
          <b>{viaje.llegadaConRetraso}</b>. Mira tus alternativas.
        </span>
      </span>
    </Link>
  );
}

function Recorrido() {
  const datos = useDatos();
  const { incidencia } = useDemo();
  const [todas, setTodas] = useState(false);
  const px = datos.proximaParada;
  const destino = datos.paradas.length - 1;
  const paradas = recorridoDe(datos, incidencia).map((p, i) => ({
    ...p,
    ...(i === 0 ? { rol: "Origen" } : i === destino ? { rol: "Destino" } : {}),
  }));
  const visibles = todas ? paradas : paradas.filter((_, i) => i === 0 || i === px || i === destino);
  const posicion = incidencia ? px : px - 0.3;

  return (
    <div className="pt-3">
      <MapaRecorrido posicion={posicion} resaltado={[0, posicion]} etiquetas={[0, px, destino]} />
      <div className="space-y-3 px-4 pt-4">
        <p className="flex items-center gap-1.5 text-sm">
          Salida <b className="tabular-nums">{datos.viaje.salida}</b>{" "}
          <ArrowRight className="size-3.5" aria-hidden /> Llegada{" "}
          {incidencia ? (
            <>
              <s className="text-muted-foreground tabular-nums">{datos.viaje.llegada}</s>
              <b className="text-primary tabular-nums">{datos.viaje.llegadaConRetraso}</b>
            </>
          ) : (
            <b className="tabular-nums">{datos.viaje.llegada}</b>
          )}
        </p>
        <LineaTemporal paradas={visibles} />
        <button
          type="button"
          aria-expanded={todas}
          onClick={() => setTodas(!todas)}
          className="flex items-center gap-1 text-sm font-semibold underline"
        >
          {todas ? "Mostrar menos paradas" : `Mostrar ${paradas.length} paradas`}
          <ChevronDown
            className={cn("size-4 transition-transform", todas && "rotate-180")}
            aria-hidden
          />
        </button>
      </div>
    </div>
  );
}

function Ocupacion() {
  const datos = useDatos();
  const { viaje } = datos;
  const [seleccionado, setSeleccionado] = useState<number>(viaje.cocheUsuario);
  const [tick, setTick] = useState(0);
  const [simulando, setSimulando] = useState(false);
  const actualizando = simulando || datos.recargando;

  const variacion =
    datos.fuente === "mock" ? (VARIACIONES[tick % VARIACIONES.length] ?? VARIACIONES[0]) : [];
  const coches = datos.coches.map((c, i) => ({
    ...c,
    ocupacion: c.ocupacion + (variacion[i] ?? 0),
  }));
  const coche = coches.find((c) => c.numero === seleccionado) ?? coches[0];
  const masLibre = coches.length
    ? coches.reduce((a, b) => (b.ocupacion < a.ocupacion ? b : a))
    : undefined;
  const distancia = masLibre ? Math.abs(masLibre.numero - viaje.cocheUsuario) : 0;
  const accesibles = coches.filter((c) => c.servicios.includes("pmr")).map((c) => c.numero);

  function actualizar() {
    if (actualizando) return;
    if (datos.fuente === "backend") {
      void datos.recargar();
      return;
    }
    setSimulando(true);
    window.setTimeout(() => {
      setTick((t) => t + 1);
      setSimulando(false);
    }, 600);
  }

  if (!coche) {
    return (
      <p className="px-4 pt-4 text-sm text-muted-foreground">
        Este tren no publica ocupación estimada (solo trenes Civia).
      </p>
    );
  }

  return (
    <section aria-labelledby="ocupacion" className="space-y-3 px-4 pt-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <h2 id="ocupacion" className="flex items-center gap-2 text-base font-bold">
            Ocupación por coche <Nuevo />
          </h2>
          <p className="text-xs text-muted-foreground" role="status">
            {actualizando
              ? "Actualizando…"
              : `${datos.etiquetaOcupacion} al salir de ${viaje.paradaActual}`}
          </p>
        </div>
        <button
          type="button"
          onClick={actualizar}
          disabled={actualizando}
          className="flex shrink-0 items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-xs font-semibold disabled:opacity-60"
        >
          {actualizando ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
          ) : (
            <RefreshCw className="size-3.5" aria-hidden />
          )}
          Actualizar
        </button>
      </div>

      {datos.textoOcupacion && masLibre && (
        <ChipOcupacion
          nivel={nivelCoche(coches.find((c) => c.numero === viaje.cocheUsuario) ?? masLibre)}
          texto={`En tu tren: ${datos.textoOcupacion.toLowerCase()}`}
        />
      )}

      <div className="rounded-2xl border border-border bg-card p-3">
        <p className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
          <span>Cola</span>
          <span className="flex items-center gap-1">
            Sentido {viaje.destino} <ArrowRight className="size-3.5" aria-hidden />
          </span>
        </p>
        <div className={cn("mt-1 transition-opacity", actualizando && "opacity-50")}>
          <TrainOccupancy
            coches={[...coches].reverse()}
            cocheUsuario={viaje.cocheUsuario}
            seleccionado={seleccionado}
            onSeleccionar={setSeleccionado}
          />
        </div>
      </div>

      <div className="rounded-2xl bg-secondary p-3.5" aria-live="polite">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <p className="text-sm font-bold">
            Coche {coche.numero}
            {coche.numero === viaje.cocheUsuario && (
              <span className="ml-2 text-xs font-semibold text-primary">Estás aquí</span>
            )}
          </p>
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <Pictograma nivel={nivelCoche(coche)} />
            Ocupación {NIVEL_LABEL[nivelCoche(coche)].toLowerCase()}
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
          <p className="mt-1 text-sm text-muted-foreground">
            Sin servicios específicos en este coche.
          </p>
        )}
      </div>

      {masLibre && (
        <p className="rounded-2xl border border-success/30 bg-success/8 p-3 text-sm">
          <span className="font-semibold text-ok-fuerte">
            Hay más espacio en el coche {masLibre.numero}.
          </span>{" "}
          {distancia === 0
            ? "Ya estás en el coche con más espacio."
            : `Está a ${distancia} ${distancia === 1 ? "coche" : "coches"} del tuyo, hacia la ${
                masLibre.numero > viaje.cocheUsuario ? "cola" : "cabeza"
              } del tren.`}
          {accesibles.length > 0 && ` La zona accesible está en el coche ${accesibles.join(", ")}.`}
        </p>
      )}
      {datos.fuente === "backend" && (
        <p className="text-[11px] text-muted-foreground">
          Estimación del Grupo 2 a partir de los viajeros de Renfe por estación; Renfe no publica la
          ocupación real.
        </p>
      )}
    </section>
  );
}
