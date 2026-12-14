import { createFileRoute, Link } from "@tanstack/react-router";
import { Accessibility, ArrowRight, ChevronDown, CircleCheck, Clock, Info } from "lucide-react";

import {
  AccesibilidadBadge,
  AccesosLista,
  EtiquetaBadge,
  ModoIcon,
  SinIncidencia,
  TramosBarra,
} from "@/components/AlternativaBits";
import { BarraTitulo, Nuevo } from "@/components/Oficial";
import { Switch } from "@/components/ui/switch";
import { useDatos } from "@/lib/datos-context";
import { useDemo } from "@/lib/demo-context";
import { cn } from "@/lib/utils";
import {
  FILTRO_MEDIO_LABEL,
  filtrarAlternativas,
  type Alternativa,
  type FiltroMedio,
} from "@/lib/viaje";

const MEDIOS: readonly FiltroMedio[] = ["todos", "tren", "bus", "metro", "taxi", "bici"];

function parseMedio(v: unknown): FiltroMedio | undefined {
  return v === "tren" || v === "bus" || v === "metro" || v === "taxi" || v === "bici"
    ? v
    : undefined;
}

export const Route = createFileRoute("/alternativas/")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { sinBarreras?: boolean; verificada?: boolean; medio?: FiltroMedio } => {
    const medio = parseMedio(search["medio"]);
    return {
      ...(search["sinBarreras"] === true || search["sinBarreras"] === "true"
        ? { sinBarreras: true }
        : {}),
      ...(search["verificada"] === true || search["verificada"] === "true"
        ? { verificada: true }
        : {}),
      ...(medio ? { medio } : {}),
    };
  },
  head: () => ({
    meta: [
      { title: "Alternativas hasta Aranjuez | Renfe" },
      {
        name: "description",
        content:
          "Compara rutas alternativas hasta Aranjuez y filtra por accesibilidad. Conexiones simuladas.",
      },
      { property: "og:title", content: "Alternativas hasta Aranjuez" },
      {
        property: "og:description",
        content: "Rutas alternativas con información de accesibilidad. Datos simulados.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AlternativasPage,
});

function AlternativasPage() {
  const { sinBarreras = false, verificada = false, medio = "todos" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { rutaElegida, incidencia } = useDemo();
  const datos = useDatos();
  const { alternativas: ALTERNATIVAS, contextuales: CONEXIONES_CONTEXTUALES, viaje: VIAJE } = datos;

  const filtro = { sinBarreras, soloVerificada: verificada, medio };
  const lista = filtrarAlternativas(ALTERNATIVAS, filtro);
  const contextuales =
    medio === "metro" || medio === "bici"
      ? filtrarAlternativas(CONEXIONES_CONTEXTUALES, filtro)
      : [];
  const ocultas = ALTERNATIVAS.length - lista.length;

  function setFiltro(next: { sinBarreras: boolean; verificada: boolean; medio: FiltroMedio }) {
    void navigate({
      to: ".",
      replace: true,
      resetScroll: false,
      search: {
        ...(next.sinBarreras ? { sinBarreras: true } : {}),
        ...(next.verificada ? { verificada: true } : {}),
        ...(next.medio !== "todos" ? { medio: next.medio } : {}),
      },
    });
  }

  if (!incidencia) {
    return (
      <div>
        <BarraTitulo titulo="Trayectos alternativos" volver="/incidencia" />
        <div className="px-4 pt-2">
          <SinIncidencia />
        </div>
      </div>
    );
  }

  return (
    <div>
      <BarraTitulo titulo="Trayectos alternativos" volver="/incidencia" />
      <div className="space-y-4 px-4 pt-1">
        <div>
          <p className="flex items-center gap-2 text-2xl font-bold">
            Hasta {VIAJE.destino} <Nuevo />
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Desde {VIAJE.paradaActual} · {VIAJE.horaActual} · {datos.notaAlternativas}
          </p>
        </div>

        {datos.decision && (
          <section
            role="status"
            aria-labelledby="decision-titulo"
            className="rounded-3xl border-2 border-[#333333] bg-card p-4"
          >
            <h2
              id="decision-titulo"
              className="flex items-center gap-2 text-sm font-semibold text-muted-foreground"
            >
              ¿Esperar o cambiar? <Nuevo />
            </h2>
            {datos.decision.recomendacion !== "sin_opciones" && (
              <p
                className={cn(
                  "mt-1 text-2xl font-bold",
                  datos.decision.recomendacion === "cambiar" ? "text-primary" : "text-foreground",
                )}
              >
                {datos.decision.recomendacion === "esperar"
                  ? "Te conviene esperar"
                  : "Te conviene cambiar"}
              </p>
            )}
            <p className="mt-1 text-sm leading-relaxed">{datos.decision.texto}</p>
          </section>
        )}

        <div
          className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]"
          role="group"
          aria-label="Filtrar por medio de transporte"
        >
          {MEDIOS.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={medio === m}
              onClick={() => setFiltro({ sinBarreras, verificada, medio: m })}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border-2 px-4 text-sm font-semibold transition-colors",
                medio === m
                  ? "border-[#333333] bg-card text-foreground"
                  : "border-transparent bg-card text-foreground/80 hover:border-outline",
              )}
            >
              {m !== "todos" && <ModoIcon modo={m} className="size-3.5" />}
              {FILTRO_MEDIO_LABEL[m]}
            </button>
          ))}
        </div>

        <details
          className="group rounded-3xl border border-outline bg-card px-4 py-3"
          open={sinBarreras || verificada}
        >
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            <span className="inline-flex size-7 items-center justify-center rounded-[6px] bg-access text-white">
              <Accessibility className="size-4.5" aria-hidden />
            </span>
            <span className="flex-1">
              Accesibilidad
              {(sinBarreras || verificada) && (
                <span className="ml-2 text-xs font-medium text-info-foreground">
                  {[sinBarreras && "sin barreras", verificada && "solo verificada"]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              )}
            </span>
            <ChevronDown
              className="size-5 transition-transform group-open:rotate-180"
              aria-hidden
            />
          </summary>
          <div className="mt-2 space-y-3 pb-1">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              <label htmlFor="sw-barreras" className="min-w-0">
                <span className="block text-sm font-semibold">Priorizar rutas sin barreras</span>
                <span className="block text-xs text-muted-foreground">
                  Movilidad reducida: primero las adaptadas y sin las que tienen barreras.
                </span>
              </label>
              <Switch
                id="sw-barreras"
                checked={sinBarreras}
                onCheckedChange={(v) => setFiltro({ sinBarreras: v, verificada, medio })}
              />
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              <label htmlFor="sw-verificada" className="min-w-0">
                <span className="block text-sm font-semibold">Solo accesibilidad verificada</span>
                <span className="block text-xs text-muted-foreground">
                  Oculta las conexiones sin datos confirmados de ascensores y accesos.
                </span>
              </label>
              <Switch
                id="sw-verificada"
                checked={verificada}
                onCheckedChange={(v) => setFiltro({ sinBarreras, verificada: v, medio })}
              />
            </div>
          </div>
        </details>
        <p role="status" className="text-xs text-muted-foreground">
          {lista.length} de {ALTERNATIVAS.length} alternativas
          {ocultas > 0 && lista.length > 0
            ? ` · ${ocultas} ${ocultas === 1 ? "oculta" : "ocultas"} por los filtros`
            : ""}
        </p>

        {lista.length > 0 ? (
          <ul className="space-y-3">
            {lista.map((a) => (
              <AlternativaCard
                key={a.id}
                alternativa={a}
                elegida={rutaElegida === a.id}
                mostrarAccesos={sinBarreras || verificada}
              />
            ))}
          </ul>
        ) : (
          <div role="status" className="rounded-2xl border border-border bg-secondary p-4 text-sm">
            <p className="flex items-center gap-2 font-bold">
              <Info className="size-4 shrink-0 text-primary" aria-hidden />
              {medio === "metro"
                ? `Ninguna ruta en Metro de Madrid hasta ${VIAJE.destino} mejora las demás`
                : medio === "bici"
                  ? `BiciMAD no está disponible entre ${VIAJE.paradaActual} y ${VIAJE.destino}`
                  : "Ninguna alternativa coincide con los filtros activos"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {medio === "metro"
                ? "Solo se proponen rutas en Metro cuando los horarios las justifican."
                : medio === "bici"
                  ? "Su zona de cobertura es Madrid capital (primera o última milla). No cubre recorridos interurbanos."
                  : "Prueba a cambiar el medio de transporte o desactivar algún filtro de accesibilidad."}
            </p>
          </div>
        )}

        {contextuales.length > 0 && (
          <section className="space-y-2.5 pt-1" aria-labelledby="conexiones-zona">
            <h2
              id="conexiones-zona"
              className="text-xs font-bold tracking-wide text-muted-foreground uppercase"
            >
              {medio === "metro"
                ? "Conexión urbana viable (otro destino)"
                : "Primera milla en zona de cobertura (Madrid)"}
            </h2>
            <ul className="space-y-3">
              {contextuales.map((a) => (
                <AlternativaCard
                  key={a.id}
                  alternativa={a}
                  elegida={rutaElegida === a.id}
                  mostrarAccesos={sinBarreras || verificada}
                />
              ))}
            </ul>
          </section>
        )}
        {datos.fuentes && <p className="text-[11px] text-muted-foreground">{datos.fuentes}</p>}
      </div>
    </div>
  );
}

function AlternativaCard({
  alternativa: a,
  elegida,
  mostrarAccesos,
}: {
  alternativa: Alternativa;
  elegida: boolean;
  mostrarAccesos: boolean;
}) {
  return (
    <li>
      <Link
        to="/alternativas/$id"
        params={{ id: a.id }}
        className={cn(
          "block rounded-3xl border bg-card p-4 transition-colors hover:border-primary",
          a.etiquetas.includes("recomendada")
            ? "border-2 border-[#333333]"
            : a.privado
              ? "border-dashed border-foreground/50"
              : "border-outline",
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {a.etiquetas.map((et) => (
              <EtiquetaBadge key={et} etiqueta={et} />
            ))}
            {elegida && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-ok-fuerte">
                <CircleCheck className="size-4" aria-hidden /> Tu elección
              </span>
            )}
          </div>
          <p className="flex items-center gap-1 text-sm font-bold tabular-nums">
            <Clock className="size-4" aria-hidden /> {a.duracionMin} min
            {a.precio && (
              <span className="ml-1.5 rounded-[6px] bg-warning px-1.5 text-warning-foreground">
                {a.precio}
              </span>
            )}
          </p>
        </div>

        <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <ModoIcon modo={a.modo} className="size-3.5 shrink-0 text-foreground" />
          {a.operador}
        </p>
        <h3 className="mt-0.5 text-base leading-tight font-bold">{a.titulo}</h3>
        <p className="mt-1.5 flex items-center gap-1.5 text-2xl font-semibold tabular-nums">
          {a.salida} <ArrowRight className="size-4" aria-hidden />
          <span className="sr-only">llegada</span> {a.llegada}
        </p>
        <div className="mt-2">
          <TramosBarra tramos={a.tramos} />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {a.transbordos === 0
            ? "Sin transbordos"
            : `${a.transbordos} ${a.transbordos === 1 ? "transbordo" : "transbordos"}`}
          {" · "}
          {a.aPieMin === 0 ? "sin tramos a pie" : `${a.aPieMin} min a pie`}
          {" · "}
          {a.esperaMin} min de espera
        </p>

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <AccesibilidadBadge estado={a.accesibilidad} />
          <span className="text-[11px] text-muted-foreground">{a.estadoInfo}</span>
        </div>
        {mostrarAccesos && <AccesosLista accesos={a.accesos} className="mt-2 text-xs" />}
        <p className="mt-2 text-sm">
          <span className="font-semibold">Por qué: </span>
          <span className="text-muted-foreground">{a.motivo}</span>
        </p>
      </Link>
    </li>
  );
}
