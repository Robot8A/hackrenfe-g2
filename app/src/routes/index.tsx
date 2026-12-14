import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Ban,
  ChevronDown,
  Clock,
  SlidersHorizontal,
  Star,
} from "lucide-react";
import { useEffect, useState } from "react";

import { LineaBadge } from "@/components/AlternativaBits";
import { ChipAccesible, ChipOcupacion, ChipRetraso, Nuevo } from "@/components/Oficial";
import { useDatos } from "@/lib/datos-context";
import { useDemo } from "@/lib/demo-context";
import { ESCENARIOS } from "@/lib/escenarios";
import { cn } from "@/lib/utils";
import { minutosEntre, type SalidaResumen } from "@/lib/viaje";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Cercanías · ¿A dónde quieres ir?" },
      {
        name: "description",
        content:
          "Trayectos recomendados de Cercanías con ocupación estimada por tren y por coche. Demo del Grupo 2.",
      },
      { property: "og:title", content: "Cercanías · ¿A dónde quieres ir?" },
      {
        property: "og:description",
        content: "Trayectos con ocupación estimada. Demo del Grupo 2.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Viajar,
});

/** Señal de «tiempo real» verde de la app oficial. */
function SenalTiempoReal() {
  return (
    <span className="text-ok-fuerte" aria-label="Tiempo real">
      <svg viewBox="0 0 12 16" className="h-4 w-3" aria-hidden>
        <path
          d="M7 2 Q2 8 7 14"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M10 5 Q7 8 10 11"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          opacity=".6"
        />
      </svg>
    </span>
  );
}

function Viajar() {
  const datos = useDatos();
  const { viaje, paradas, salidas } = datos;
  const [origen, setOrigen] = useState(viaje.origen);
  const [destino, setDestino] = useState(viaje.destino);
  const disponible = origen === viaje.origen && destino === viaje.destino;
  const { escenario, setEscenario } = useDemo();
  useEffect(() => {
    setOrigen(viaje.origen);
    setDestino(viaje.destino);
  }, [viaje.origen, viaje.destino]);

  return (
    <div>
      <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-2 px-4 pt-3 pb-3">
        <span
          className="flex size-11 items-center justify-center rounded-full bg-background"
          aria-hidden
        >
          <ArrowLeft className="size-5" />
        </span>
        <h1 className="text-center text-base font-semibold">¿A dónde quieres ir?</h1>
        <span
          className="flex size-11 items-center justify-center rounded-full bg-foreground text-background"
          aria-hidden
        >
          <Star className="size-5" />
        </span>
      </div>

      <div className="px-4">
        <div className="relative rounded-3xl border border-foreground/40 bg-background px-4">
          {[
            ["De", origen, setOrigen, "origen"] as const,
            ["A", destino, setDestino, "destino"] as const,
          ].map(([etq, valor, set, id], i) => (
            <label
              key={id}
              className={cn("flex items-center gap-4 py-3.5", i === 0 && "border-b border-border")}
            >
              <span className="w-5 text-sm text-muted-foreground">{etq}</span>
              <select
                id={id}
                value={valor}
                onChange={(e) => set(e.target.value)}
                className="min-w-0 flex-1 appearance-none truncate bg-transparent pr-10 text-base font-semibold focus-visible:outline-hidden"
              >
                {paradas.map((p) => (
                  <option key={p.nombre}>{p.nombre}</option>
                ))}
              </select>
            </label>
          ))}
          <button
            type="button"
            onClick={() => {
              setOrigen(destino);
              setDestino(origen);
            }}
            aria-label="Intercambiar origen y destino"
            className="absolute top-2.5 right-3 flex size-10 items-center justify-center rounded-full bg-secondary"
          >
            <ArrowUpDown className="size-4.5" aria-hidden />
          </button>
        </div>

        <p className="mt-4 text-base font-semibold">¿Cuándo quieres viajar?</p>
        <div className="mt-2 flex items-center justify-between rounded-3xl border border-foreground/40 bg-background px-4 py-3.5">
          <p className="text-base">
            <span className="text-muted-foreground">Salir: </span>
            <span className="font-semibold">
              {datos.fecha
                ? `${new Date(`${datos.fecha}T12:00:00`).toLocaleDateString("es-ES", { day: "numeric", month: "short" })}, desde las ${salidas[0]?.salida ?? viaje.salida}`
                : "Ahora"}
            </span>
          </p>
          <ChevronDown className="size-5" aria-hidden />
        </div>
      </div>

      {/* Viajes de ejemplo: el C3 usa datos reales; el resto son escenarios SIMULADOS. */}
      <section className="px-4 pt-4" aria-labelledby="ejemplos">
        <h2 id="ejemplos" className="flex items-center gap-2 text-sm font-semibold">
          Viajes de ejemplo <Nuevo />
        </h2>
        <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          {ESCENARIOS.map((e) => (
            <button
              key={e.id}
              type="button"
              aria-pressed={escenario === e.id}
              onClick={() => setEscenario(e.id)}
              className={cn(
                "flex w-56 shrink-0 flex-col items-start gap-1 rounded-2xl border-2 bg-card p-3 text-left",
                escenario === e.id ? "border-[#333333]" : "border-transparent",
              )}
            >
              <span className="flex items-center gap-2">
                <LineaBadge linea={e.linea} />
                <span className="text-sm font-semibold">{e.titulo}</span>
              </span>
              <span className="text-xs text-muted-foreground">{e.resumen}</span>
              <span
                className={cn(
                  "rounded-[6px] px-1.5 py-0.5 text-[10px] font-bold uppercase",
                  e.simulado
                    ? "bg-warning text-warning-foreground"
                    : "bg-info text-info-foreground",
                )}
              >
                {e.simulado ? "Simulado" : "Datos reales"}
              </span>
            </button>
          ))}
        </div>
      </section>

      <section
        className="mt-5 rounded-t-[2rem] bg-background px-4 pt-5 pb-4"
        aria-labelledby="trayectos"
      >
        <div className="flex items-center justify-between">
          <h2 id="trayectos" className="text-xl font-bold">
            Trayectos recomendados
          </h2>
          <span
            className="flex size-11 items-center justify-center rounded-full bg-secondary"
            aria-hidden
          >
            <SlidersHorizontal className="size-5" />
          </span>
        </div>

        {disponible ? (
          <>
            <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
              <Nuevo /> Ocupación estimada de cada tren al subir
            </p>
            <ul className="mt-3 space-y-3">
              {salidas.map((s) => (
                <TarjetaTrayecto key={s.id} s={s} />
              ))}
            </ul>
          </>
        ) : (
          <p role="status" className="mt-4 rounded-2xl bg-secondary p-4 text-sm">
            La demostración está disponible para {viaje.origen} → {viaje.destino}.
          </p>
        )}
      </section>
    </div>
  );
}

function TarjetaTrayecto({ s }: { s: SalidaResumen }) {
  const { incidencia } = useDemo();
  const { viaje } = useDatos();
  // La incidencia simulada afecta al tren del viajero; las cancelaciones de la lista son reales.
  const retraso = s.esElTuyo && incidencia ? viaje.retrasoMin : s.retrasoMin;
  const contenido = (
    <>
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm">
          <LineaBadge linea={viaje.linea} />
          <span className="text-muted-foreground">Directo</span>
        </p>
        <p className="flex items-center gap-1.5 text-lg font-semibold tabular-nums">
          <Clock className="size-5" aria-hidden /> {minutosEntre(s.salida, s.llegada)} min
        </p>
      </div>
      <div className="mt-2 flex items-center justify-between gap-3">
        <p
          className={cn(
            "flex items-center gap-2 text-xl font-semibold tabular-nums",
            s.cancelado && "text-muted-foreground line-through",
          )}
        >
          {!s.cancelado && <SenalTiempoReal />}
          {s.salida} <ArrowRight className="size-5" aria-hidden />
          <span className="sr-only">llegada</span> {s.llegada}
        </p>
        {s.cancelado ? (
          <span className="inline-flex items-center gap-1 rounded-md bg-primary px-2 py-1 text-xs font-bold text-primary-foreground">
            <Ban className="size-3.5" aria-hidden /> Cancelado
          </span>
        ) : retraso > 0 ? (
          <ChipRetraso minutos={retraso} />
        ) : null}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Desde {viaje.origen}</p>
        <div className="flex items-center gap-1.5">
          {s.nivel && !s.cancelado && <ChipOcupacion nivel={s.nivel} texto={s.textoOcupacion} />}
          {s.accesible && <ChipAccesible />}
        </div>
      </div>
      {s.esElTuyo && (
        <p className="mt-2 text-xs font-semibold text-primary">Tu tren · ver ocupación por coche</p>
      )}
    </>
  );
  const clase = cn(
    "block rounded-3xl border bg-card p-4",
    s.esElTuyo ? "border-2 border-foreground hover:border-primary" : "border-outline",
  );
  return (
    <li>
      {s.esElTuyo ? (
        <Link to="/viaje" className={clase}>
          {contenido}
        </Link>
      ) : (
        <div className={clase}>{contenido}</div>
      )}
    </li>
  );
}
