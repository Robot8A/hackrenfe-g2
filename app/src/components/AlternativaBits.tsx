import { Link } from "@tanstack/react-router";
import {
  Accessibility,
  Ban,
  Bike,
  Bus,
  CarTaxiFront,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  Footprints,
  Hourglass,
  TrainFront,
  TramFront,
} from "lucide-react";

import { useDatos } from "@/lib/datos-context";
import { useDemo } from "@/lib/demo-context";
import { cn } from "@/lib/utils";
import {
  ACCESIBILIDAD_LABEL,
  ETIQUETA_LABEL,
  MODO_LABEL,
  type Accesibilidad,
  type Acceso,
  type Etiqueta,
  type Modo,
  type TramoHorario,
} from "@/lib/viaje";

const ETIQUETA_CLASS: Record<Etiqueta, string> = {
  rapida: "bg-foreground text-background",
  recomendada: "bg-primary text-primary-foreground",
  adaptada: "bg-access text-white",
  "menos-transbordos": "bg-success/15 text-ok-fuerte",
};

export function EtiquetaBadge({ etiqueta }: { etiqueta: Etiqueta }) {
  return (
    <span
      className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", ETIQUETA_CLASS[etiqueta])}
    >
      {ETIQUETA_LABEL[etiqueta]}
    </span>
  );
}

const ACC = {
  verificada: { icon: Accessibility, cls: "bg-access/10 text-access" },
  "no-verificada": { icon: CircleHelp, cls: "bg-warning text-warning-foreground" },
  "con-barreras": { icon: Ban, cls: "bg-secondary text-foreground" },
} as const;

export function AccesibilidadBadge({ estado }: { estado: Accesibilidad }) {
  const { icon: Icon, cls } = ACC[estado];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
        cls,
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {ACCESIBILIDAD_LABEL[estado]}
    </span>
  );
}

const ACCESO = {
  ok: { icon: CircleCheck, cls: "text-access", label: "Confirmado" },
  "sin-info": { icon: CircleHelp, cls: "text-warning-foreground", label: "Sin información" },
  barrera: { icon: Ban, cls: "text-foreground", label: "Barrera" },
} as const;

/** Ascensores y accesos, cada uno con su estado: confirmado, sin información o barrera. */
export function AccesosLista({
  accesos,
  className,
}: {
  accesos: readonly Acceso[];
  className?: string;
}) {
  return (
    <ul className={cn("space-y-1.5 text-sm", className)}>
      {accesos.map((a) => {
        const { icon: Icon, cls, label } = ACCESO[a.estado];
        return (
          <li key={a.texto} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
            <Icon className={cn("mt-0.5 size-4", cls)} aria-hidden />
            <span>
              <span className="sr-only">{label}: </span>
              {a.texto}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const MODO_ICON = {
  tren: TrainFront,
  bus: Bus,
  metro: TramFront,
  bici: Bike,
  taxi: CarTaxiFront,
  pie: Footprints,
  espera: Hourglass,
} as const;

export function ModoIcon({ modo, className }: { modo: Modo; className?: string }) {
  const Icon = MODO_ICON[modo];
  return <Icon className={className} aria-hidden />;
}

// Colores oficiales de cada línea de Cercanías Madrid: `route_color` del GTFS de Renfe (coinciden
// con los medidos en las capturas de la app oficial). Las líneas desconocidas, en gris oscuro.
const COLOR_LINEA: Record<string, string> = {
  C1: "#75B6E0",
  C2: "#00943D",
  C3: "#952585",
  C4: "#2C2A86",
  C4a: "#2C2A86",
  C4b: "#2C2A86",
  C5: "#FECB00",
  C7: "#E5202A",
  C8: "#868584",
  C8a: "#868584",
  C8b: "#868584",
  C9: "#936037",
  C10: "#BCCF00",
};
// Sobre los colores claros (C1, C5, C10) el texto blanco no llega al contraste AA: va en negro.
const TEXTO_OSCURO = new Set(["C1", "C5", "C10"]);

export function colorLinea(linea: string | undefined): string {
  return COLOR_LINEA[linea ?? "C3"] ?? "#333333";
}

/** Pastilla de línea como en la app oficial: rectángulo redondeado del color de la línea. */
export function LineaBadge({
  className,
  linea = "C3",
}: {
  className?: string;
  linea?: string | undefined;
}) {
  const color = colorLinea(linea);
  const oscuro = TEXTO_OSCURO.has(linea);
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center rounded-[5px] px-1.5 text-sm leading-none font-semibold",
        oscuro ? "text-[#0d0d0d]" : "text-white",
        className,
      )}
      style={{ backgroundColor: color }}
    >
      <span className="sr-only">Línea </span>
      {linea}
    </span>
  );
}

/** Resumen del itinerario en una fila: a pie, espera, línea o autobús, con sus minutos. */
export function TramosBarra({ tramos }: { tramos: readonly TramoHorario[] }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-1 gap-y-1.5 text-xs">
      {tramos.map((t, i) => (
        <li key={i} className="flex items-center gap-1">
          {i > 0 && <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden />}
          <span className="sr-only">{MODO_LABEL[t.modo]}</span>
          {t.modo === "tren" ? (
            <LineaBadge linea={t.linea} />
          ) : t.modo === "bus" ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-foreground/40 px-1.5 py-0.5 font-bold">
              <Bus className="size-3.5" aria-hidden /> {t.linea ?? "Bus"}
            </span>
          ) : t.modo === "metro" ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-access px-1.5 py-0.5 font-bold text-white">
              <TramFront className="size-3.5" aria-hidden /> Metro
            </span>
          ) : t.modo === "taxi" ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-dashed border-foreground/60 px-1.5 py-0.5 font-bold">
              <CarTaxiFront className="size-3.5" aria-hidden /> Taxi
            </span>
          ) : t.modo === "bici" ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-success/15 px-1.5 py-0.5 font-bold text-ok-fuerte">
              <Bike className="size-3.5" aria-hidden /> BiciMAD
            </span>
          ) : (
            <ModoIcon modo={t.modo} className="size-4 text-muted-foreground" />
          )}
          <span className="font-medium tabular-nums">{t.minutos} min</span>
        </li>
      ))}
    </ol>
  );
}

/** Sin incidencia no hay nada que sustituir: el tren llega a su hora. */
export function SinIncidencia() {
  const { setIncidencia } = useDemo();
  const { viaje: VIAJE } = useDatos();
  return (
    <div className="rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
      <CircleCheck className="mx-auto size-10 text-ok-fuerte" aria-hidden />
      <p className="mt-3 text-base font-bold">No necesitas alternativas</p>
      <p className="mt-1 text-sm text-muted-foreground">
        Tu tren {VIAJE.linea} circula en hora y llega a {VIAJE.destino} a las {VIAJE.llegada}.
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Link
          to="/viaje"
          className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
        >
          Ver mi viaje
        </Link>
        <button
          type="button"
          onClick={() => setIncidencia(true)}
          className="rounded-full border border-input px-4 py-2 text-sm font-medium hover:bg-accent"
        >
          Simular incidencia
        </button>
      </div>
    </div>
  );
}
