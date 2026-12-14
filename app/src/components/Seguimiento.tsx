import { TrainFront } from "lucide-react";

import { cn } from "@/lib/utils";
import { LineaBadge } from "@/components/AlternativaBits";
import { useDatos } from "@/lib/datos-context";
import type { Parada, ParadaRecorrido } from "@/lib/viaje";

/** Cabecera de la ficha de tren de «En Vivo», como en la app oficial. */
export function CabeceraTren({ estado }: { estado?: string }) {
  const { viaje } = useDatos();
  return (
    <div className="px-4 pt-4">
      <div className="flex items-center gap-3">
        <LineaBadge className="h-7" linea={viaje.linea} />
        <h1 className="text-2xl leading-tight font-bold">
          <span className="sr-only">Mi viaje: línea {viaje.linea}. </span>Cercanías {viaje.tren}
        </h1>
      </div>
      <p className="mt-2 text-base text-muted-foreground">
        {viaje.origen} → {viaje.destino}
        {estado ? ` · ${estado}` : ""}
      </p>
    </div>
  );
}

function punto(PARADAS: readonly Parada[], indice: number): { x: number; y: number } {
  const max = PARADAS.length - 1;
  const i = Math.min(Math.max(indice, 0), max);
  const a = PARADAS[Math.floor(i)] ?? PARADAS[0]!;
  const b = PARADAS[Math.ceil(i)] ?? a;
  const f = i - Math.floor(i);
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

function trazo(PARADAS: readonly Parada[], desde: number, hasta: number): string {
  const pts = [];
  for (let i = Math.ceil(desde); i <= Math.floor(hasta); i++) pts.push(punto(PARADAS, i));
  if (hasta > Math.floor(hasta)) pts.push(punto(PARADAS, hasta));
  return pts.map((p) => `${p.x},${p.y}`).join(" ");
}

interface MapaProps {
  /** Posición del tren como índice de PARADAS; admite decimales entre dos paradas. */
  posicion: number;
  /** Tramo de la línea C3 que se dibuja resaltado. */
  resaltado: [number, number];
  /** Tramo en autobús simulado, en discontinuo. */
  bus?: [number, number] | undefined;
  /** Paradas que llevan nombre en el mapa. */
  etiquetas: readonly number[];
  className?: string;
}

/** Mapa esquemático del recorrido Atocha–Aranjuez, dibujado en local (sin teselas externas). */
export function MapaRecorrido({ posicion, resaltado, bus, etiquetas, className }: MapaProps) {
  const { paradas: PARADAS, viaje: VIAJE } = useDatos();
  const tren = punto(PARADAS, posicion);
  const ultimo = PARADAS.length - 1;
  const busA = bus ? punto(PARADAS, bus[0]) : null;
  const busB = bus ? punto(PARADAS, bus[1]) : null;
  return (
    <figure className={cn("relative bg-surface", className)}>
      <svg
        viewBox="0 0 360 170"
        className="block h-auto w-full"
        role="img"
        aria-label={`Mapa esquemático de la línea ${VIAJE.linea} entre ${VIAJE.origen} y ${VIAJE.destino} con la posición simulada del tren`}
      >
        <g
          className="text-border"
          stroke="currentColor"
          strokeWidth="6"
          fill="none"
          strokeLinecap="round"
        >
          <path d="M-10 118 C70 96 120 132 190 138 S300 168 370 150" />
          <path d="M60 -10 C80 40 140 30 170 60 S250 40 370 30" />
          <path d="M250 -10 C240 50 300 80 290 180" />
        </g>
        <polyline
          points={trazo(PARADAS, 0, ultimo)}
          className="text-brand-deep/30"
          stroke="currentColor"
          strokeWidth="5"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polyline
          points={trazo(PARADAS, resaltado[0], resaltado[1])}
          className="text-brand-deep"
          stroke="currentColor"
          strokeWidth="5"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {busA && busB && (
          <path
            d={`M${busA.x} ${busA.y} Q${(busA.x + busB.x) / 2 + 22} ${(busA.y + busB.y) / 2 - 44} ${busB.x} ${busB.y}`}
            className="text-foreground"
            stroke="currentColor"
            strokeWidth="3"
            strokeDasharray="2 6"
            strokeLinecap="round"
            fill="none"
          />
        )}
        {PARADAS.map((p, i) => {
          const conNombre = etiquetas.includes(i);
          return (
            <g key={p.nombre}>
              <circle
                cx={p.x}
                cy={p.y}
                r={conNombre ? 5 : 3}
                className="fill-background text-brand-deep"
                stroke="currentColor"
                strokeWidth="2"
              />
              {conNombre && (
                <text
                  x={i === 0 ? p.x - 6 : i === ultimo ? p.x + 6 : p.x}
                  y={i === 0 ? p.y - 12 : p.y + 20}
                  textAnchor={i === 0 ? "start" : i === ultimo ? "end" : "middle"}
                  className="fill-foreground text-[11px] font-semibold"
                  stroke="var(--surface)"
                  strokeWidth="3"
                  paintOrder="stroke"
                >
                  {p.nombre}
                </text>
              )}
            </g>
          );
        })}
        <circle
          cx={tren.x}
          cy={tren.y}
          r="11"
          className="fill-primary"
          stroke="white"
          strokeWidth="3"
        />
        <TrainFront
          x={tren.x - 6.5}
          y={tren.y - 6.5}
          width={13}
          height={13}
          className="text-white"
          aria-hidden
        />
      </svg>
      <figcaption className="absolute top-2 right-2 rounded-full bg-background/90 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
        Mapa esquemático · posición simulada
      </figcaption>
    </figure>
  );
}

const ESTADO_LABEL = {
  pasada: "Pasada",
  proxima: "Próxima parada",
  detenido: "",
  pendiente: "Pendiente",
} as const;

/** Icono del tren sobre el termómetro de línea: marca dónde está ahora. */
function IconoTren({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "z-20 flex size-6 items-center justify-center rounded-full bg-primary text-white ring-3 ring-background",
        className,
      )}
    >
      <TrainFront className="size-3.5" aria-hidden />
    </span>
  );
}

/**
 * Línea temporal vertical (termómetro de línea) con hora prevista, hora estimada y estado de cada parada.
 * La posición del tren se marca con un icono: sobre la parada si está detenido en ella, o en el tramo
 * anterior a la próxima parada si está en marcha.
 */
export function LineaTemporal({
  paradas,
}: {
  paradas: readonly (ParadaRecorrido & { rol?: string })[];
}) {
  const { viaje: VIAJE } = useDatos();
  return (
    <ol>
      {paradas.map((p, i) => {
        // En la parada donde está detenido, la hora que cuenta es la de salida estimada.
        const estimada = p.salidaEstimada ?? p.estimada;
        const retraso = estimada !== p.hora;
        const actual = p.estado === "proxima" || p.estado === "detenido";
        const detenido = p.estado === "detenido";
        const trenEnElTramo = paradas[i + 1]?.estado === "proxima";
        return (
          <li
            key={p.nombre}
            className="relative grid grid-cols-[3rem_1.25rem_minmax(0,1fr)] gap-2 pb-4 last:pb-0"
          >
            {i < paradas.length - 1 && (
              <span
                className={cn(
                  "absolute top-3 bottom-0 left-[calc(3.5rem+0.625rem-1.5px)] w-[3px]",
                  p.estado === "pasada" ? "bg-brand-deep" : "bg-brand-deep/25",
                )}
                aria-hidden
              >
                {trenEnElTramo && (
                  <IconoTren className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
                )}
              </span>
            )}
            <p className="text-right text-sm leading-5 tabular-nums">
              <span className="sr-only">Prevista </span>
              <span
                className={cn(
                  retraso ? "text-xs text-muted-foreground line-through" : "font-semibold",
                  p.estado === "pasada" && "text-muted-foreground",
                )}
              >
                {p.hora}
              </span>
              {retraso && (
                <span className="block font-bold text-primary">
                  <span className="sr-only">Estimada </span>
                  {estimada}
                </span>
              )}
            </p>
            <span className="relative flex h-5 items-center justify-center" aria-hidden>
              {detenido ? (
                <IconoTren className="relative" />
              ) : (
                <span
                  className={cn(
                    "relative z-10 rounded-full border-[3px] border-brand-deep",
                    actual ? "size-4 bg-primary ring-3 ring-primary/25" : "size-3",
                    p.estado === "pasada" ? "bg-brand-deep" : !actual && "bg-background",
                  )}
                />
              )}
            </span>
            <div className="min-w-0">
              <p
                className={cn(
                  "text-sm leading-5",
                  actual || p.rol ? "font-bold" : "font-medium",
                  p.estado === "pasada" && "text-muted-foreground",
                )}
              >
                {p.nombre}
              </p>
              <p
                className={cn(
                  "text-xs",
                  detenido || retraso ? "font-semibold text-primary" : "text-muted-foreground",
                )}
              >
                {detenido && (
                  <span className="sr-only">Tu tren está detenido en esta estación. </span>
                )}
                {p.estado === "proxima" && (
                  <span className="sr-only">Tu tren se dirige a esta estación. </span>
                )}
                {[
                  p.rol,
                  p.estado === "pendiente" || detenido
                    ? retraso
                      ? `+${VIAJE.retrasoMin} min`
                      : "En hora"
                    : ESTADO_LABEL[p.estado],
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
