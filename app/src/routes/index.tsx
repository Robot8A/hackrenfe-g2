import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpDown,
  CalendarDays,
  Clock,
  CreditCard,
  Headset,
  Loader2,
  Search,
  Ticket,
  TrainFront,
} from "lucide-react";
import { useEffect, useState } from "react";

import { LineaBadge } from "@/components/AlternativaBits";
import { ServicioIcon } from "@/components/TrainOccupancy";
import { useDemo } from "@/lib/demo-context";
import { COCHES, minutosEntre, PARADAS, SERVICIO_LABEL, VIAJE } from "@/lib/viaje";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Renfe · Un viaje por delante" },
      {
        name: "description",
        content:
          "Consulta tu viaje de Cercanías y anticípate: ocupación por coche, incidencias y alternativas accesibles. Datos simulados.",
      },
      { property: "og:title", content: "Renfe · Un viaje por delante" },
      {
        property: "og:description",
        content: "Anticiparse, entender y decidir en tu viaje de Cercanías. Prototipo con datos simulados.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const SERVICIOS = [
  { label: "Mis billetes", icon: Ticket },
  { label: "Horarios", icon: Clock },
  { label: "Abonos", icon: CreditCard },
  { label: "Atención", icon: Headset },
];

const fieldClass =
  "w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm font-medium focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-hidden";

function Index() {
  const navigate = useNavigate();
  const [origen, setOrigen] = useState<string>(VIAJE.origen);
  const [destino, setDestino] = useState<string>(VIAJE.destino);
  const [fecha, setFecha] = useState("");
  const [hora, setHora] = useState<string>(VIAJE.salida);
  const [cargando, setCargando] = useState(false);

  // La fecha de hoy solo se conoce en el navegador.
  useEffect(() => {
    const hoy = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    setFecha(`${hoy.getFullYear()}-${pad(hoy.getMonth() + 1)}-${pad(hoy.getDate())}`);
  }, []);

  const disponible = origen === VIAJE.origen && destino === VIAJE.destino;
  const { incidencia } = useDemo();
  const llegada = incidencia ? VIAJE.llegadaConRetraso : VIAJE.llegada;
  const servicios = COCHES.flatMap((c) => c.servicios.map((s) => ({ coche: c.numero, servicio: s })));

  function consultar(e: React.FormEvent) {
    e.preventDefault();
    if (!disponible || cargando) return;
    setCargando(true);
    window.setTimeout(() => void navigate({ to: "/viaje" }), 700);
  }

  return (
    <div>
      <section className="rounded-b-3xl bg-primary px-5 pt-3 pb-16 text-primary-foreground">
        <p className="text-sm font-medium opacity-90">Cercanías Madrid</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">¿A dónde viajas hoy?</h1>
      </section>

      <form
        onSubmit={consultar}
        className="mx-4 -mt-11 rounded-2xl border border-border bg-card p-4 shadow-lg"
      >
        <div className="relative space-y-2">
          <div>
            <label htmlFor="origen" className="mb-1 block text-xs font-medium text-muted-foreground">
              Origen
            </label>
            <select id="origen" value={origen} onChange={(e) => setOrigen(e.target.value)} className={fieldClass}>
              {PARADAS.map((p) => (
                <option key={p.nombre}>{p.nombre}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="destino" className="mb-1 block text-xs font-medium text-muted-foreground">
              Destino
            </label>
            <select id="destino" value={destino} onChange={(e) => setDestino(e.target.value)} className={fieldClass}>
              {PARADAS.map((p) => (
                <option key={p.nombre}>{p.nombre}</option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => {
              setOrigen(destino);
              setDestino(origen);
            }}
            aria-label="Intercambiar origen y destino"
            className="absolute top-1/2 right-9 flex size-9 -translate-y-1/4 items-center justify-center rounded-full border border-input bg-background text-primary shadow-sm hover:bg-accent"
          >
            <ArrowUpDown className="size-4" aria-hidden />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="fecha" className="mb-1 flex items-center gap-1 text-xs font-medium text-muted-foreground">
              <CalendarDays className="size-3.5" aria-hidden /> Fecha
            </label>
            <input id="fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className={fieldClass} />
          </div>
          <div>
            <label htmlFor="hora" className="mb-1 flex items-center gap-1 text-xs font-medium text-muted-foreground">
              <Clock className="size-3.5" aria-hidden /> Hora
            </label>
            <input id="hora" type="time" value={hora} onChange={(e) => setHora(e.target.value)} className={fieldClass} />
          </div>
        </div>

        <button
          type="submit"
          disabled={!disponible || cargando}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-primary px-4 py-3 text-base font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
        >
          {cargando ? (
            <>
              <Loader2 className="size-5 animate-spin" aria-hidden /> Consultando…
            </>
          ) : (
            <>
              <Search className="size-5" aria-hidden /> Consultar viaje
            </>
          )}
        </button>
        {!disponible && (
          <p role="status" className="mt-2 text-center text-xs text-muted-foreground">
            La demostración está disponible para {VIAJE.origen} → {VIAJE.destino}.
          </p>
        )}
      </form>

      {disponible && (
        <section className="px-4 pt-5" aria-labelledby="trayectos">
          <h2 id="trayectos" className="text-base font-bold">
            Trayectos recomendados
          </h2>
          <Link
            to="/viaje"
            className="mt-2 block rounded-2xl border border-foreground/40 bg-card p-3.5 transition-colors hover:border-primary"
          >
            <div className="flex items-center justify-between gap-3">
              <p className="flex min-w-0 items-center gap-2 text-sm">
                <LineaBadge />
                <span className="truncate text-muted-foreground">Directo · sin transbordos ni tramos a pie</span>
              </p>
              <p className="flex shrink-0 items-center gap-1 text-sm font-bold tabular-nums">
                <Clock className="size-4" aria-hidden /> {minutosEntre(VIAJE.salida, llegada)} min
              </p>
            </div>
            <div className="mt-2 flex items-center justify-between gap-3">
              <p className="flex items-center gap-1.5 text-lg font-bold tabular-nums">
                {VIAJE.salida} <ArrowRight className="size-4" aria-hidden />
                <span className="sr-only">llegada</span>
                <span className={incidencia ? "text-primary" : undefined}>{llegada}</span>
              </p>
              <span
                className={
                  incidencia
                    ? "rounded-full bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground"
                    : "rounded-full bg-success/12 px-2.5 py-1 text-xs font-semibold text-success"
                }
              >
                {incidencia ? `Incidencia · +${VIAJE.retrasoMin} min` : "En hora"}
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {VIAJE.origen} → {VIAJE.destino} · {VIAJE.tren}
            </p>
            <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
              {servicios.map(({ coche, servicio }) => (
                <li key={servicio} className="flex items-center gap-1">
                  <ServicioIcon servicio={servicio} className="size-4" />
                  {SERVICIO_LABEL[servicio]} (coche {coche})
                </li>
              ))}
            </ul>
          </Link>
        </section>
      )}

      <section className="px-4 pt-6" aria-labelledby="servicios">
        <h2 id="servicios" className="text-sm font-semibold">
          Servicios habituales
        </h2>
        <ul className="mt-3 grid grid-cols-4 gap-2">
          {SERVICIOS.map(({ label, icon: Icon }) => (
            <li key={label} className="flex flex-col items-center gap-1.5 rounded-xl bg-secondary px-1 py-3 text-center">
              <span className="flex size-9 items-center justify-center rounded-full bg-background text-primary">
                <Icon className="size-4.5" aria-hidden />
              </span>
              <span className="text-[11px] font-medium">{label}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mx-4 mt-5 rounded-2xl bg-brand-deep p-4 text-white">
        <div className="flex items-center gap-2">
          <TrainFront className="size-5" aria-hidden />
          <h2 className="text-base font-bold">Un viaje por delante</h2>
        </div>
        <p className="mt-1 text-sm text-white/85">Tu Cercanías te avisa antes de que lo necesites.</p>
        <ol className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
          {[
            ["Anticiparse", "Ocupación por coche"],
            ["Entender", "Incidencias claras"],
            ["Decidir", "Alternativas accesibles"],
          ].map(([titulo, texto]) => (
            <li key={titulo} className="rounded-xl bg-white/12 px-2 py-2.5">
              <p className="font-semibold">{titulo}</p>
              <p className="mt-0.5 text-white/80">{texto}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
