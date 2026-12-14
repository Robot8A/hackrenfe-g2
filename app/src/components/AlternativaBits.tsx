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
import lineaC3 from "@/assets/linea-C3.svg";

const ETIQUETA_CLASS: Record<Etiqueta, string> = {
  rapida: "bg-foreground text-background",
  recomendada: "bg-primary text-primary-foreground",
  adaptada: "bg-access text-white",
  "menos-transbordos": "bg-success/15 text-success",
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

/** Pastilla oficial de la línea C-3 de Cercanías Madrid (Wikimedia Commons, CC0). */
export function LineaBadge({
  className,
  linea = "C3",
}: {
  className?: string;
  linea?: string | undefined;
}) {
  if (linea !== "C3") {
    // Otras líneas (regionales, C4…): pastilla de texto hasta tener su símbolo oficial.
    return (
      <span
        className={cn(
          "inline-flex h-5 shrink-0 items-center rounded-md bg-foreground px-1.5 text-xs font-bold text-background",
          className,
        )}
      >
        {linea}
      </span>
    );
  }
  return (
    <img
      src={lineaC3}
      alt="Línea C3"
      className={cn("inline-block h-5 w-auto shrink-0", className)}
    />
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
            <span className="inline-flex items-center gap-1 rounded-md bg-success/15 px-1.5 py-0.5 font-bold text-success">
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
      <CircleCheck className="mx-auto size-10 text-success" aria-hidden />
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
