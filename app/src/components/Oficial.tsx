// Piezas con el aspecto de la app oficial de Cercanías (fondo gris claro, tarjetas blancas con
// borde, botones circulares, etiquetas de color). Lo que aporta el Grupo 2 se marca con <Nuevo />,
// para que se vea como una mejora de la app actual y no como una app distinta.
import { Link } from "@tanstack/react-router";
import { Accessibility, ArrowLeft, Clock, Info, Sparkles, X } from "lucide-react";
import type { ReactNode } from "react";

import { Pictograma } from "@/components/TrainOccupancy";
import { cn } from "@/lib/utils";
import { NIVEL_LABEL, type NivelOcupacion } from "@/lib/viaje";

/** Cabecera de pantalla: botón circular a la izquierda, título centrado y acción opcional. */
export function BarraTitulo({
  titulo,
  volver,
  cerrar,
  accion,
}: {
  titulo: string;
  volver?: string;
  cerrar?: string;
  accion?: ReactNode;
}) {
  const circulo =
    "flex size-11 items-center justify-center rounded-full bg-secondary text-foreground hover:bg-accent";
  return (
    <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-2 px-4 pt-3 pb-2">
      {volver ? (
        <Link to={volver} className={circulo} aria-label="Volver">
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
      ) : (
        <span />
      )}
      <h1 className="truncate text-center text-lg font-semibold">{titulo}</h1>
      {cerrar ? (
        <Link to={cerrar} className={circulo} aria-label="Cerrar">
          <X className="size-5" aria-hidden />
        </Link>
      ) : (
        (accion ?? <span />)
      )}
    </div>
  );
}

/** Marca de funcionalidad nueva del Grupo 2 sobre la app actual. */
export function Nuevo({
  className,
  children = "Nuevo",
}: {
  className?: string;
  children?: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#5B064B] px-1.5 py-0.5 text-[10px] leading-none font-bold tracking-wide text-white uppercase",
        className,
      )}
    >
      <Sparkles className="size-2.5" aria-hidden />
      {children}
    </span>
  );
}

/** Chip «accesible» azul, como en la app oficial. */
export function ChipAccesible({ texto }: { texto?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-[6px] bg-access px-1.5 py-1 text-xs font-semibold text-white">
      <Accessibility className="size-4" aria-hidden />
      {texto ? (
        <span className="border-l border-white/50 pl-1.5">{texto}</span>
      ) : (
        <span className="sr-only">Accesible</span>
      )}
    </span>
  );
}

/** Chip de retraso beige con reloj («+24 min»), como en En Vivo. */
export function ChipRetraso({ minutos }: { minutos: number }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-[8px] bg-warning px-2 py-1 text-sm font-semibold text-warning-foreground tabular-nums">
      <Clock className="size-3.5" aria-hidden />+ {minutos} min
    </span>
  );
}

const TINT: Record<NivelOcupacion, string> = {
  baja: "bg-occ-low/20",
  media: "bg-occ-mid/30",
  alta: "bg-occ-high/25",
};

/** Ocupación estimada en una línea: pictograma + texto. Es lo que el Grupo 2 añade a cada tarjeta. */
export function ChipOcupacion({
  nivel,
  texto,
  className,
}: {
  nivel: NivelOcupacion;
  texto?: string | undefined;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[6px] px-1.5 py-1 text-xs font-semibold",
        TINT[nivel],
        className,
      )}
    >
      <Pictograma nivel={nivel} />
      {texto ?? `Ocupación ${NIVEL_LABEL[nivel].toLowerCase()}`}
    </span>
  );
}

/** Tarjeta blanca con borde gris redondeado, la base de la app oficial. */
export function Tarjeta({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("rounded-3xl border border-outline bg-card p-4", className)}>{children}</div>
  );
}

/** Selector de pestañas en cápsula gris con la activa contorneada (pantalla de Avisos). */
export function Pestanas<T extends string>({
  opciones,
  activa,
  onCambiar,
  etiqueta,
}: {
  opciones: readonly { valor: T; texto: string }[];
  activa: T;
  onCambiar: (v: T) => void;
  etiqueta: string;
}) {
  return (
    <div role="tablist" aria-label={etiqueta} className="flex rounded-full bg-secondary p-1.5">
      {opciones.map((o) => (
        <button
          key={o.valor}
          role="tab"
          type="button"
          aria-selected={activa === o.valor}
          onClick={() => onCambiar(o.valor)}
          className={cn(
            "flex-1 rounded-full border-2 px-3 py-2 text-sm font-semibold transition-colors",
            activa === o.valor
              ? "border-[#333333] bg-background"
              : "border-transparent text-foreground/80",
          )}
        >
          {o.texto}
        </button>
      ))}
    </div>
  );
}

/** Andén, como el «Vía 1» azul claro de la app oficial. */
export function ChipVia({ via }: { via: string | number }) {
  return (
    <span className="inline-flex items-center rounded-[6px] bg-info px-2 py-0.5 text-sm font-medium text-info-foreground">
      Vía {via}
    </span>
  );
}

/** Aviso informativo azul claro con icono (p. ej. «Se están mostrando trayectos…»). */
export function AvisoInfo({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-2xl bg-info px-4 py-3 text-sm text-foreground",
        className,
      )}
    >
      <Info className="mt-0.5 size-4 shrink-0 text-info-foreground" aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
