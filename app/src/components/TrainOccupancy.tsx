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

/** Formación del tren: coches consecutivos con pictogramas de ocupación y servicios. */
export function TrainOccupancy({ coches, cocheUsuario, seleccionado, onSeleccionar }: Props) {
  const servicios = [...new Set(coches.flatMap((c) => c.servicios))];
  return (
    <div>
      <div
        role="group"
        aria-label="Formación del tren y ocupación por coche"
        className="grid gap-0.5"
        style={{ gridTemplateColumns: `repeat(${coches.length}, minmax(0, 1fr))` }}
      >
        {coches.map((coche, i) => {
          const nivel = nivelCoche(coche);
          const esUsuario = coche.numero === cocheUsuario;
          const activo = coche.numero === seleccionado;
          const etiquetaServicios = coche.servicios.map((s) => SERVICIO_LABEL[s]).join(", ");
          return (
            <button
              key={coche.numero}
              type="button"
              aria-pressed={activo}
              aria-label={`Coche ${coche.numero}: ocupación ${NIVEL_LABEL[nivel].toLowerCase()}${etiquetaServicios ? `. ${etiquetaServicios}` : ""}${esUsuario ? ". Estás aquí" : ""}`}
              onClick={() => onSeleccionar(coche.numero)}
              className="group relative flex flex-col pt-6 focus-visible:outline-hidden"
            >
              {esUsuario && (
                <span className="absolute top-0 left-1/2 -translate-x-1/2 rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap text-primary-foreground">
                  Estás aquí
                </span>
              )}
              <span
                className={cn(
                  "relative flex h-16 flex-col items-center justify-center gap-1.5 border-2 transition-shadow group-focus-visible:ring-3 group-focus-visible:ring-ring/40",
                  TINT[nivel],
                  i === 0
                    ? "rounded-l-[1.5rem] rounded-r-md"
                    : i === coches.length - 1
                      ? "rounded-l-md rounded-r-[1.5rem]"
                      : "rounded-md",
                  activo
                    ? "border-primary ring-3 ring-primary/25"
                    : esUsuario
                      ? "border-primary"
                      : "border-foreground/35",
                )}
              >
                <span className="text-base leading-none font-bold">{coche.numero}</span>
                <Pictograma nivel={nivel} />
              </span>
              <span className="mx-auto flex w-3/5 justify-between" aria-hidden>
                <span className="h-1 w-2.5 rounded-b-full bg-foreground/45" />
                <span className="h-1 w-2.5 rounded-b-full bg-foreground/45" />
              </span>
              <span className="mt-1 text-center text-sm leading-tight font-semibold">
                {NIVEL_LABEL[nivel]}
              </span>
              <span className="mt-0.5 flex h-4 items-center justify-center gap-1">
                {coche.servicios.map((s) => (
                  <ServicioIcon key={s} servicio={s} className="size-4" />
                ))}
              </span>
            </button>
          );
        })}
      </div>

      <ul
        className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border pt-3 text-xs text-muted-foreground"
        aria-label="Leyenda"
      >
        {NIVELES.map((n) => (
          <li key={n} className="flex items-center gap-1.5">
            <span className={cn("rounded-sm px-1 py-0.5", TINT[n])}>
              <Pictograma nivel={n} />
            </span>
            Ocupación {NIVEL_LABEL[n].toLowerCase()}
          </li>
        ))}
        {servicios.map((s) => (
          <li key={s} className="flex items-center gap-1.5">
            <ServicioIcon servicio={s} className="size-4" />
            {SERVICIO_LABEL[s]}
          </li>
        ))}
      </ul>
    </div>
  );
}
