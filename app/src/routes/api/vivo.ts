// Ruta de servidor de la propia app: trenes de Cercanías Madrid en tiempo real.
// Lee los feeds GTFS-RT de Renfe (no se pueden pedir desde el navegador por CORS), cruza
// posiciones y retrasos por tripId y devuelve lo mismo que /v1/mapa del backend Python, para
// que la app funcione desplegada sola (Vercel, Lovable) sin el backend.
// Origen de los datos: Renfe Operadora (CC-BY-4.0).
import { createFileRoute } from "@tanstack/react-router";

import red from "@/lib/red-madrid.json";

const URL_VP = "https://gtfsrt.renfe.com/vehicle_positions.json";
const URL_TU = "https://gtfsrt.renfe.com/trip_updates.json";
const BBOX = [39.85, -4.45, 41.0, -2.95] as const;
const COLORES: Record<string, string> = { C8: "#868584", ...red.colores };
const NOMBRES = red.nombres as Record<string, string>;
const ESTADO: Record<string, string> = {
  INCOMING_AT: "llegando a",
  STOPPED_AT: "parado en",
  IN_TRANSIT_TO: "en camino a",
};

interface Entidad {
  id?: string;
  vehicle?: {
    trip?: { tripId?: string };
    position?: { latitude?: number; longitude?: number };
    currentStatus?: string;
    timestamp?: string;
    stopId?: string;
    vehicle?: { label?: string };
  };
  tripUpdate?: {
    trip?: { tripId?: string; scheduleRelationship?: string };
    stopTimeUpdate?: { arrival?: { delay?: number }; departure?: { delay?: number } }[];
  };
}
interface Feed {
  header?: { timestamp?: string };
  entity?: Entidad[];
}

// Caché en memoria de la instancia: no se pide a Renfe más de una vez cada 20 s.
let cache: { t: number; cuerpo: unknown } | null = null;

const hora = (ts: number) =>
  new Date(ts * 1000).toLocaleTimeString("es-ES", { timeZone: "Europe/Madrid", hour12: false });
const parada = (id?: string) => (id ? (NOMBRES[id.padStart(5, "0")] ?? null) : null);

async function construir() {
  const [vp, tu] = (await Promise.all(
    [URL_VP, URL_TU].map(async (u) => {
      const r = await fetch(u, { headers: { "User-Agent": "hackathon-renfe-g2/1.0" } });
      if (!r.ok) throw new Error(`Renfe ${r.status}`);
      return r.json();
    }),
  )) as [Feed, Feed];

  const retrasos = new Map<string, { cancelado: boolean; retraso: number | null }>();
  for (const e of tu.entity ?? []) {
    const id = e.tripUpdate?.trip?.tripId;
    if (!id) continue;
    const stu = e.tripUpdate?.stopTimeUpdate?.[0];
    const d = stu?.arrival?.delay ?? stu?.departure?.delay;
    retrasos.set(id, {
      cancelado: e.tripUpdate?.trip?.scheduleRelationship === "CANCELED",
      retraso: d == null ? null : Number(d),
    });
  }

  const trenes = [];
  for (const e of vp.entity ?? []) {
    const v = e.vehicle;
    const lat = v?.position?.latitude;
    const lon = v?.position?.longitude;
    if (lat == null || lon == null) continue;
    if (lat < BBOX[0] || lat > BBOX[2] || lon < BBOX[1] || lon > BBOX[3]) continue;
    const label = v?.vehicle?.label ?? "";
    const partes = label.split("-");
    const linea = partes[0] ?? "";
    const color = COLORES[linea];
    if (!color) continue;
    const tid = v?.trip?.tripId ?? "";
    const r = retrasos.get(tid);
    trenes.push({
      id: e.id ?? tid,
      trip_id: tid,
      tren: partes[1] ?? null,
      linea,
      color,
      lat: Math.round(lat * 1e5) / 1e5,
      lon: Math.round(lon * 1e5) / 1e5,
      estado: ESTADO[v?.currentStatus ?? ""] ?? "hacia",
      parada: parada(v?.stopId),
      via: label.includes("PLATF.(") ? label.split("PLATF.(")[1]!.replace(")", "") || null : null,
      retraso_min: r?.retraso == null ? null : Math.round(r.retraso / 60),
      cancelado: Boolean(r?.cancelado),
      hora_posicion: v?.timestamp ? hora(Number(v.timestamp)) : null,
    });
  }
  trenes.sort(
    (a, b) => a.linea.localeCompare(b.linea) || (a.tren ?? "").localeCompare(b.tren ?? ""),
  );
  const ts = Number(vp.header?.timestamp ?? 0);
  return {
    trenes,
    hora_feed: ts ? hora(ts) : null,
    timestamp_feed: ts,
    fuente: "Origen de los datos: Renfe Operadora (GTFS-RT de Cercanías)",
    etiqueta: "REAL",
    nota_retraso:
      "Retraso que Renfe publica para una parada del recorrido; no es una previsión parada a parada.",
  };
}

export const Route = createFileRoute("/api/vivo")({
  server: {
    handlers: {
      GET: async () => {
        const ahora = Date.now();
        let cuerpo: Record<string, unknown>;
        try {
          if (!cache || ahora - cache.t > 20_000) cache = { t: ahora, cuerpo: await construir() };
          cuerpo = { ...(cache.cuerpo as Record<string, unknown>), modo: "directo" };
        } catch (ex) {
          cuerpo = cache
            ? { ...(cache.cuerpo as Record<string, unknown>), modo: "instantanea" }
            : { trenes: [], modo: "sin_datos", hora_feed: null, error: String(ex).slice(0, 200) };
        }
        const ts = Number(cuerpo["timestamp_feed"] ?? 0);
        const edad = ts ? Math.round(ahora / 1000 - ts) : null;
        return Response.json(
          { ...cuerpo, edad_s: edad, obsoleto: edad != null && edad > 120 },
          {
            headers: { "Cache-Control": "public, max-age=15", "Access-Control-Allow-Origin": "*" },
          },
        );
      },
    },
  },
});
