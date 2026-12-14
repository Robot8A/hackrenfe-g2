import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, Loader2, Radio, TriangleAlert } from "lucide-react";
import { useState } from "react";

import { LineaBadge } from "@/components/AlternativaBits";
import {
  describirTren,
  MapaVivo,
  type EstacionMapa,
  type LineaMapa,
  type TrenMapa,
} from "@/components/MapaVivo";
import { BarraTitulo, ChipRetraso, Nuevo } from "@/components/Oficial";
import { API_ESTATICA, API_URL } from "@/lib/backend";
import { useDatos } from "@/lib/datos-context";
import { cn } from "@/lib/utils";

interface RespuestaMapa {
  trenes: TrenMapa[];
  hora_feed: string | null;
  modo: "directo" | "instantanea" | "sin_datos";
  obsoleto?: boolean;
  edad_s?: number;
  fuente: string;
  nota_retraso?: string;
}
interface RespuestaLineas {
  lineas: LineaMapa[];
  estaciones: EstacionMapa[];
  fuente: string;
}

export const Route = createFileRoute("/mapa")({
  head: () => ({
    meta: [
      { title: "En Vivo · Mapa de Cercanías Madrid | Cercanías" },
      {
        name: "description",
        content: "Trenes de Cercanías Madrid en tiempo real con su retraso. Datos de Renfe.",
      },
    ],
  }),
  component: MapaPage,
});

async function pedir<T>(ruta: string, signal: AbortSignal): Promise<T> {
  // En la app desplegada sola, el mapa en vivo lo sirve su propia ruta de servidor.
  const url = API_ESTATICA && ruta === "/v1/mapa" ? "/api/vivo" : `${API_URL}${ruta}`;
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as T;
}

function MapaPage() {
  const { viaje } = useDatos();
  const [filtro, setFiltro] = useState<string | null>(null);
  const [todos, setTodos] = useState(false);

  const lineas = useQuery({
    queryKey: ["mapa-lineas", API_URL],
    queryFn: ({ signal }) => pedir<RespuestaLineas>("/v1/mapa/lineas", signal),
    enabled: Boolean(API_URL),
    staleTime: Infinity,
  });
  const vivo = useQuery({
    queryKey: ["mapa-vivo", API_URL],
    queryFn: ({ signal }) => pedir<RespuestaMapa>("/v1/mapa", signal),
    enabled: Boolean(API_URL),
    refetchInterval: 20_000, // el feed de Renfe se actualiza cada 20 s: no pedir más a menudo
  });

  const trenes = vivo.data?.trenes ?? [];
  const visibles = trenes.filter((t) => !filtro || t.linea === filtro);
  const conRetraso = visibles
    .filter((t) => (t.retraso_min ?? 0) >= 3 || t.cancelado)
    .sort((a, b) => (b.retraso_min ?? 0) - (a.retraso_min ?? 0));
  const lista = todos ? visibles : conRetraso.slice(0, 6);
  const enDirecto = vivo.data?.modo === "directo" && !vivo.data.obsoleto;

  return (
    <div className="pb-4">
      <BarraTitulo titulo="En Vivo" />
      <div className="space-y-3 px-4">
        {/* Estado del dato: fuente, hora y si es directo o instantánea. */}
        <p
          role="status"
          className={cn(
            "flex items-center gap-2 rounded-2xl px-3 py-2 text-sm",
            !API_URL || vivo.isError || vivo.data?.modo === "sin_datos"
              ? "bg-warning text-warning-foreground"
              : enDirecto
                ? "bg-info text-foreground"
                : "bg-warning text-warning-foreground",
          )}
        >
          {!API_URL ? (
            <>
              <TriangleAlert className="size-4 shrink-0" aria-hidden /> Mapa no disponible sin
              servidor.
            </>
          ) : vivo.isPending ? (
            <>
              <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden /> Conectando con Renfe…
            </>
          ) : vivo.isError || vivo.data.modo === "sin_datos" ? (
            <>
              <TriangleAlert className="size-4 shrink-0" aria-hidden /> Renfe no responde y no hay
              datos guardados.
            </>
          ) : enDirecto ? (
            <>
              <Radio className="size-4 shrink-0 text-ok-fuerte" aria-hidden />
              <span>
                <b>REAL</b> · {trenes.length} trenes en circulación · Renfe, {vivo.data.hora_feed}
              </span>
            </>
          ) : (
            <>
              <TriangleAlert className="size-4 shrink-0" aria-hidden />
              <span>
                <b>Instantánea REAL de las {vivo.data.hora_feed}</b>: Renfe no responde ahora y se
                muestran los últimos datos recibidos.
              </span>
            </>
          )}
        </p>

        <div
          className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]"
          role="group"
          aria-label="Filtrar por línea"
        >
          <button
            type="button"
            aria-pressed={filtro === null}
            onClick={() => setFiltro(null)}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center rounded-full border-2 bg-card px-4 text-sm font-semibold",
              filtro === null ? "border-[#333333]" : "border-transparent",
            )}
          >
            Todas
          </button>
          {(lineas.data?.lineas ?? []).map((l) => (
            <button
              key={l.linea}
              type="button"
              aria-pressed={filtro === l.linea}
              onClick={() => setFiltro(filtro === l.linea ? null : l.linea)}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center rounded-full border-2 bg-card px-2.5",
                filtro === l.linea ? "border-[#333333]" : "border-transparent",
              )}
            >
              <LineaBadge linea={l.linea} />
            </button>
          ))}
        </div>

        <MapaVivo
          lineas={lineas.data?.lineas ?? []}
          estaciones={lineas.data?.estaciones ?? []}
          trenes={trenes}
          filtro={filtro}
          className="z-0 h-[52vh] min-h-72 overflow-hidden rounded-3xl border border-outline bg-secondary"
        />

        {/* El mismo dato en texto: alternativa accesible al mapa. */}
        <section className="rounded-3xl border border-outline bg-card p-4" aria-labelledby="ret">
          <div className="flex items-center justify-between gap-2">
            <h2 id="ret" className="text-base font-bold">
              {todos ? "Todos los trenes" : "Trenes con más retraso"}
              {filtro ? ` · ${filtro}` : ""}
            </h2>
            <button
              type="button"
              onClick={() => setTodos(!todos)}
              className="min-h-11 text-sm font-semibold underline"
            >
              {todos ? "Ver solo retrasos" : `Ver los ${visibles.length}`}
            </button>
          </div>
          {lista.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              {vivo.data ? "Ningún tren lleva 3 min o más de retraso." : "Sin datos todavía."}
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-border">
              {lista.map((t) => (
                <li key={t.id} className="flex items-center gap-3 py-2.5">
                  <LineaBadge linea={t.linea} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {t.estado} {t.parada ?? "parada desconocida"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Tren {t.tren}
                      {t.via ? ` · vía ${t.via}` : ""}
                    </p>
                  </div>
                  {t.cancelado ? (
                    <span className="rounded-[6px] bg-primary px-2 py-1 text-xs font-semibold text-white">
                      Cancelado
                    </span>
                  ) : (t.retraso_min ?? 0) > 0 ? (
                    <ChipRetraso minutos={t.retraso_min ?? 0} />
                  ) : (
                    <span className="text-xs font-semibold text-ok-fuerte">
                      {t.retraso_min == null ? "Sin dato" : "En hora"}
                    </span>
                  )}
                  <span className="sr-only">{describirTren(t)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-[11px] text-muted-foreground">
            {vivo.data?.nota_retraso} Origen de los datos: Renfe Operadora. Trazado de líneas y
            estaciones: GTFS de Cercanías. Mapa base: © OpenStreetMap. De lejos, cada tren es un
            punto; acerca el mapa para ver línea y retraso.
          </p>
        </section>

        <Link
          to="/viaje"
          className="flex items-center gap-3 rounded-3xl border-2 border-[#333333] bg-card p-4"
        >
          <LineaBadge linea={viaje.linea} />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2 text-sm font-bold">
              Tu tren · ocupación por coche <Nuevo />
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {viaje.origen} → {viaje.destino} · {viaje.salida}
            </span>
          </span>
          <ChevronRight className="size-5" aria-hidden />
        </Link>
      </div>
    </div>
  );
}
