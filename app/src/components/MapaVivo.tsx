// Mapa de Leaflet con las líneas de Cercanías Madrid (trazado y color oficiales del GTFS de Renfe)
// y los trenes en circulación (GTFS-RT de Renfe). Leaflet usa `window`, así que se carga solo en
// el navegador (import dinámico); en el servidor se pinta el contenedor vacío.
import "leaflet/dist/leaflet.css";

import type * as Leaflet from "leaflet";
import { useEffect, useRef, useState } from "react";

export interface LineaMapa {
  linea: string;
  color: string;
  puntos: [number, number][];
}
export interface EstacionMapa {
  id: string;
  nombre: string;
  lat: number;
  lon: number;
  accesibilidad: string;
}
export interface TrenMapa {
  id: string;
  tren: string | null;
  linea: string;
  color: string;
  lat: number;
  lon: number;
  estado: string;
  parada: string | null;
  via: string | null;
  retraso_min: number | null;
  cancelado: boolean;
}

export function describirTren(t: TrenMapa): string {
  const retraso =
    t.retraso_min == null
      ? "sin dato de retraso"
      : t.retraso_min <= 0
        ? "en hora"
        : `${t.retraso_min} min de retraso`;
  return `${t.linea} · tren ${t.tren ?? "?"} · ${t.estado} ${t.parada ?? "parada desconocida"}${
    t.via ? ` · vía ${t.via}` : ""
  } · ${retraso}`;
}

export function MapaVivo({
  lineas,
  estaciones,
  trenes,
  filtro,
  className,
}: {
  lineas: LineaMapa[];
  estaciones: EstacionMapa[];
  trenes: TrenMapa[];
  filtro: string | null;
  className?: string;
}) {
  const nodo = useRef<HTMLDivElement>(null);
  const mapa = useRef<Leaflet.Map | null>(null);
  const L = useRef<typeof Leaflet | null>(null);
  const capaLineas = useRef<Leaflet.LayerGroup | null>(null);
  const capaTrenes = useRef<Leaflet.LayerGroup | null>(null);
  const [listo, setListo] = useState(false);

  // Crear el mapa una sola vez.
  useEffect(() => {
    let vivo = true;
    void import("leaflet").then((mod) => {
      const lf = (mod as unknown as { default?: typeof Leaflet }).default ?? mod;
      if (!vivo || !nodo.current || mapa.current) return;
      L.current = lf;
      const m = lf.map(nodo.current, { zoomControl: true, attributionControl: true });
      m.setView([40.415, -3.69], 11);
      // Mapa base de OpenStreetMap, en gris (CSS .mapa-vivo) para que destaquen las líneas.
      lf.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18,
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Origen de los datos: Renfe Operadora',
      }).addTo(m);
      // De lejos, cada tren es un punto; al acercarse, una pastilla con línea y retraso.
      const zoom = () => nodo.current?.classList.toggle("mapa-vivo--cerca", m.getZoom() >= 13);
      m.on("zoomend", zoom);
      zoom();
      capaLineas.current = lf.layerGroup().addTo(m);
      capaTrenes.current = lf.layerGroup().addTo(m);
      mapa.current = m;
      setTimeout(() => m.invalidateSize(), 50);
      setListo(true);
    });
    return () => {
      vivo = false;
      mapa.current?.remove();
      mapa.current = null;
    };
  }, []);

  function pintarLineas() {
    const lf = L.current;
    const capa = capaLineas.current;
    if (!lf || !capa) return;
    capa.clearLayers();
    for (const l of lineas) {
      const activa = !filtro || filtro === l.linea;
      lf.polyline(l.puntos, {
        color: l.color,
        weight: activa ? 4 : 2,
        opacity: activa ? 0.9 : 0.15,
        interactive: false,
      }).addTo(capa);
    }
    for (const e of estaciones) {
      lf.circleMarker([e.lat, e.lon], {
        radius: 3,
        color: "#6a6e71",
        weight: 1,
        fillColor: "#ffffff",
        fillOpacity: 1,
      })
        .bindTooltip(`${e.nombre} · accesibilidad: ${e.accesibilidad}`, { direction: "top" })
        .addTo(capa);
    }
  }

  function pintarTrenes() {
    const lf = L.current;
    const capa = capaTrenes.current;
    if (!lf || !capa) return;
    capa.clearLayers();
    for (const t of trenes) {
      if (filtro && t.linea !== filtro) continue;
      const retrasado = (t.retraso_min ?? 0) >= 5 || t.cancelado;
      const icono = lf.divIcon({
        className: "tren-vivo",
        html: `<span class="tren-vivo__pill${retrasado ? " tren-vivo__pill--retraso" : ""}" style="background:${t.color};color:${["C1", "C5", "C10"].includes(t.linea) ? "#0d0d0d" : "#fff"}">${t.linea}${
          retrasado && t.retraso_min ? `<b>+${t.retraso_min}</b>` : ""
        }</span>`,
        iconSize: [0, 0],
      });
      lf.marker([t.lat, t.lon], { icon: icono, title: describirTren(t), keyboard: true })
        .bindTooltip(describirTren(t), { direction: "top", offset: [0, -10] })
        .addTo(capa);
    }
  }

  useEffect(pintarLineas, [listo, lineas, estaciones, filtro]);
  useEffect(pintarTrenes, [listo, trenes, filtro]);

  return (
    <div
      ref={nodo}
      className={`mapa-vivo ${className ?? ""}`}
      role="region"
      aria-label="Mapa de trenes de Cercanías Madrid en tiempo real. La lista de debajo da la misma información en texto."
    />
  );
}
