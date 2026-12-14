import { Accessibility, Bike, User } from "lucide-react";

import {
  NIVEL_LABEL,
  nivelCoche,
  SERVICIO_LABEL,
  type Coche,
  type NivelOcupacion,
  type Servicio,
} from "@/lib/viaje";
import { cn } from "@/lib/utils";

const TINT: Record<NivelOcupacion, string> = {
  baja: "bg-occ-low/20",
  media: "bg-occ-mid/30",
  alta: "bg-occ-high/25",
};

const NIVELES: NivelOcupacion[] = ["baja", "media", "alta"];

/** De 1 a 3 viajeros: el nivel se entiende también sin color. */
export function Pictograma({ nivel, className }: { nivel: NivelOcupacion; className?: string }) {
  const activos = NIVELES.indexOf(nivel) + 1;
  return (
    <span className={cn("inline-flex items-end", className)} aria-hidden>
      {[1, 2, 3].map((n) => (
        <User
          key={n}
          fill="currentColor"
          strokeWidth={1.5}
          className={cn("-mx-px size-3.5", n <= activos ? "text-foreground" : "text-foreground/15")}
        />
      ))}
    </span>
  );
}

const SERVICIO_ICON = {
  pmr: { icon: Accessibility, cls: "text-access" },
  bici: { icon: Bike, cls: "text-ok-fuerte" },
} as const;

export function ServicioIcon({ servicio, className }: { servicio: Servicio; className?: string }) {
  const { icon: Icon, cls } = SERVICIO_ICON[servicio];
  return <Icon className={cn(cls, className)} aria-hidden />;
}

interface Props {
  /** Coches en el orden en que se dibujan, de izquierda a derecha. */
  coches: readonly Coche[];
  cocheUsuario: number;
  seleccionado: number;
  onSeleccionar: (numero: number) => void;
}

const RELLENO: Record<NivelOcupacion, string> = {
  baja: "bg-occ-low",
  media: "bg-occ-mid",
  alta: "bg-occ-high",
};

/**
 * Formación del tren, versión mínima: cada coche es una cápsula blanca que se llena según su
 * ocupación, con el número dentro y el nivel escrito debajo (el nivel nunca va solo en color).
 */
export function TrainOccupancy({ coches, cocheUsuario, seleccionado, onSeleccionar }: Props) {
  return (
    <div
      role="group"
      aria-label="Formación del tren y ocupación por coche"
      className="grid gap-1.5"
      style={{ gridTemplateColumns: `repeat(${coches.length}, minmax(0, 1fr))` }}
    >
      {coches.map((coche) => {
        const nivel = nivelCoche(coche);
        const esUsuario = coche.numero === cocheUsuario;
        const activo = coche.numero === seleccionado;
        const etiquetaServicios = coche.servicios.map((s) => SERVICIO_LABEL[s]).join(", ");
        // Relleno por nivel (un tercio, dos tercios, lleno): coherente con el texto de debajo.
        const lleno = { baja: 33, media: 66, alta: 100 }[nivel];
        return (
          <button
            key={coche.numero}
            type="button"
            aria-pressed={activo}
            aria-label={`Coche ${coche.numero}: ocupación ${NIVEL_LABEL[nivel].toLowerCase()}${etiquetaServicios ? `. ${etiquetaServicios}` : ""}${esUsuario ? ". Estás aquí" : ""}`}
            onClick={() => onSeleccionar(coche.numero)}
            className="group flex flex-col items-center gap-1 focus-visible:outline-hidden"
          >
            <span
              className={cn(
                "text-[10px] leading-none font-bold uppercase",
                esUsuario ? "text-primary" : "invisible",
              )}
              aria-hidden
            >
              Tú
            </span>
            <span
              className={cn(
                "relative flex h-14 w-full items-center justify-center overflow-hidden rounded-xl border-2 bg-card group-focus-visible:ring-3 group-focus-visible:ring-ring/40",
                activo ? "border-[#333333]" : esUsuario ? "border-primary" : "border-border",
              )}
            >
              <span
                className={cn("absolute inset-x-0 bottom-0 opacity-35", RELLENO[nivel])}
                style={{ height: `${lleno}%` }}
                aria-hidden
              />
              <span className="relative text-base font-bold">{coche.numero}</span>
            </span>
            <span className="text-xs font-semibold">{NIVEL_LABEL[nivel]}</span>
            <span className="flex h-4 items-center gap-0.5">
              {coche.servicios.map((s) => (
                <ServicioIcon key={s} servicio={s} className="size-3.5" />
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );
}
