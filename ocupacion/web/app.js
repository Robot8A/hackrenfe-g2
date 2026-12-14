// Banco de experimentos: ocupación por día y hora + alternativas ante incidencias.
// Llama solo a la API del Grupo 2 (/v1/...). Cada dato muestra su etiqueta REAL/ESTIMADO/SIMULADO.
"use strict";

const $ = (s) => document.querySelector(s);
const form = $("#form");
const estado = $("#estado");
const res = $("#resultados");
const ORIGEN_NOMBRE = { "18000": "Madrid-Atocha" };
const MODO = {
  cercanias: ["🚆", "Cercanías"], regional: ["🚄", "Tren regional"], metro: ["🚇", "Metro"],
  metro_ligero: ["🚊", "Metro Ligero"], interurbano: ["🚌", "Autobús interurbano"],
  urbano: ["🚌", "Autobús urbano"], pie: ["🚶", "A pie"], taxi: ["🚕", "Taxi"],
};

const EXPERIMENTOS = [
  { t: "Cancelación en hora punta de tarde", d: "Viernes 11 dic · 16:00 · el de las 16:02 no salió", p: { fecha: "2026-12-11", hora: "16:00" } },
  { t: "Mañana complicada: retraso y dos cancelaciones", d: "Miércoles 9 dic · 08:30 · retrasos de 12 y 27 min y no salen los de las 08:47 ni las 08:57", p: { fecha: "2026-12-09", hora: "08:30" } },
  { t: "Hoy por la mañana", d: "Lunes 14 dic · 08:50 · el de las 08:57 va con 17 min de retraso", p: { fecha: "2026-12-14", hora: "08:50" } },
  { t: "Retraso de 13 minutos por la tarde", d: "Jueves 10 dic · 19:50 · ¿compensa esperar o cambiar de tren?", p: { fecha: "2026-12-10", hora: "19:50" } },
  { t: "Sábado por la tarde", d: "Sábado 12 dic · 19:40 · no sale el de las 19:43", p: { fecha: "2026-12-12", hora: "19:40" } },
  { t: "Festivo: cancelación por la mañana", d: "Martes 8 dic (festivo) · 08:50 · no sale el de las 08:56. Compara la gráfica con un laborable", p: { fecha: "2026-12-08", hora: "08:50" } },
  { t: "Día normal en hora punta", d: "Jueves 10 dic · 18:00 · sin incidencias: ¿qué tren va menos lleno?", p: { fecha: "2026-12-10", hora: "18:00" } },
  { t: "Corte de la C3: otras formas de llegar", d: "Viernes 11 dic · 16:00 · C3 cortada de 15:30 a 18:30", p: { fecha: "2026-12-11", hora: "16:00", incidencia: "corte" }, sim: true },
  { t: "C3 interrumpida entre Getafe Industrial y Pinto", d: "Viernes 11 dic · 16:00 · trenes hasta el corte, autobús puente, taxi + tren", p: { fecha: "2026-12-11", hora: "16:00", incidencia: "corte", corte_tramo: "60102,60103" }, sim: true },
  { t: "C3 interrumpida en hora punta de mañana", d: "Miércoles 9 dic · 08:00 · cortada entre Villaverde Bajo y Getafe Industrial", p: { fecha: "2026-12-09", hora: "08:00", incidencia: "corte", corte_desde: "07:30", corte_hasta: "10:00", corte_tramo: "60100,60102" }, sim: true },
  { t: "El mismo corte en silla de ruedas", d: "Viernes 11 dic · 16:00 · perfil de movilidad reducida", p: { fecha: "2026-12-11", hora: "16:00", incidencia: "corte", perfil: "silla" }, sim: true },
  { t: "Un día que aún no ha llegado", d: "Martes 22 dic · 08:00 · solo horario, sin incidencias", p: { fecha: "2026-12-22", hora: "08:00" }, horario: true },
];

// ----------------------------------------------------------------------------- utilidades
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const etq = (t) => `<span class="etq etq-${t.toLowerCase().split(" ")[0]}">${esc(t)}</span>`;

async function api(ruta) {
  const r = await fetch(ruta);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.detail || `Error ${r.status} en ${ruta}`);
  return j;
}

function fechaLarga(f) {
  const d = new Date(f + "T12:00:00");
  return d.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
}

function personas(nivel) {
  if (!nivel) return "";
  const p = [1, 2, 3].map((i) => `<span class="${i <= nivel ? "" : "off"}">👤</span>`).join("");
  return `<span class="personas n${nivel}" aria-hidden="true">${p}</span>`;
}

function chipEstado(e) {
  if (e.cancelado) return `<span class="chip chip-error">✕ Cancelado</span> ${etq("REAL")}`;
  if ((e.retraso_min || 0) >= 3) return `<span class="chip chip-aviso">⏱ ${e.retraso_min} min de retraso</span> ${etq("REAL")}`;
  return `<span class="chip chip-ok">✓ A su hora</span>`;
}

function textoAcc(a) {
  return { accesible: "accesible", "no accesible": "no accesible", desconocido: "accesibilidad desconocida" }[a] || a;
}

// ----------------------------------------------------------------------------- piezas
function coches(oc, perfil) {
  if (!oc.coches || !oc.coches.length) return "";
  const mejor = oc.coche_recomendado && oc.coche_recomendado.coche;
  const li = oc.coches.map((c) => {
    const pct = Math.round(c.ocupacion_pct);
    const marcas = [c.zona_accesible ? "♿ accesible" : "", c.coche === mejor ? "★ menos lleno" : ""].filter(Boolean);
    const aria = `Coche ${c.coche}: ${pct} % de ocupación${marcas.length ? ", " + marcas.join(", ") : ""}`;
    return `<li class="coche${c.zona_accesible ? " pmr" : ""}${c.coche === mejor ? " mejor" : ""}" aria-label="${esc(aria)}">
      <span class="relleno n${c.nivel || 1}" style="height:${Math.min(pct, 100)}%;background:currentColor"></span>
      <span class="txt" aria-hidden="true">${c.coche}<br>${pct} %<br>${c.zona_accesible ? "♿" : ""}${c.coche === mejor ? "★" : ""}</span></li>`;
  }).join("");
  const pmr = oc.coche_accesible;
  const consejo = perfil === "silla" && pmr && pmr.coches
    ? `<p class="motivo"><strong>Sube por el coche ${pmr.coches.join(" o ")}</strong>: es el de piso bajo con zona para silla de ruedas (${esc(pmr.estado)}).</p>`
    : (mejor ? `<p class="leyenda-coches">Consejo: el coche ${mejor} es el que va menos lleno.</p>` : "");
  return `<p class="leyenda-coches">Ocupación por coche al salir ${etq("SIMULADO")} · ♿ zona accesible · ★ menos lleno · de cabeza a cola</p>
    <ul class="coches">${li}</ul>${consejo}`;
}

function tarjetaTren(v, { titulo = "", recomendado = false, perfil = "estandar", motivo = "" } = {}) {
  const e = v.estado, oc = v.ocupacion, s = v.sube, b = v.baja;
  const retrasado = !e.cancelado && (e.retraso_min || 0) >= 1;
  const horas = retrasado
    ? `${esc(s.hora_estimada)} → ${esc(b.hora_estimada)} <span class="tachado">${esc(s.hora_programada)} → ${esc(b.hora_programada)}</span>`
    : `${esc(s.hora_programada)} → ${esc(b.hora_programada)}`;
  const ocu = e.cancelado ? "" : oc.disponible
    ? `<p class="ocupacion">${personas(oc.al_subir.nivel)} ${esc(oc.texto)} <span class="detalle">(${Math.round(oc.al_subir.ocupacion_pct)} % de la capacidad al salir${oc.peor_tramo && oc.peor_tramo.ocupacion_pct > oc.al_subir.ocupacion_pct + 3 ? `; hasta ${Math.round(oc.peor_tramo.ocupacion_pct)} % en ${esc(oc.peor_tramo.desde)}` : ""})</span> ${etq("ESTIMADO")}</p>`
    : `<p class="detalle">Sin dato de ocupación: este tren no es un Civia.</p>`;
  const acc = [`Tren ${textoAcc(v.tren.accesible)}`, `${esc(s.estacion)}: ${textoAcc(s.accesibilidad)}${s.aviso_ascensor ? " (aviso de ascensor)" : ""}`,
               `${esc(b.estacion)}: ${textoAcc(b.accesibilidad)}${b.aviso_ascensor ? " (aviso de ascensor)" : ""}`].join(" · ");
  return `<article class="tren${e.cancelado ? " cancelado" : ""}${recomendado ? " recomendado" : ""}">
    ${titulo ? `<h3>${esc(titulo)}</h3>` : ""}
    <div class="fila"><span class="linea linea-${esc(v.linea)}">${esc(v.linea)}</span><span class="horas">${horas}</span>${chipEstado(e)}</div>
    <p class="detalle">${esc(v.tren.modelo)} · ${v.tren.coches} coches · ${v.tren.plazas_sentadas} asientos de ${v.tren.capacidad_total} plazas ${etq("INFERIDO")}</p>
    ${ocu}
    ${e.cancelado ? "" : coches(oc, perfil)}
    <p class="detalle">♿ ${acc} ${etq("REAL")}</p>
    ${motivo ? `<p class="motivo">${esc(motivo)}</p>` : ""}
  </article>`;
}

function opcionMultimodal(o, perfil) {
  const chipAcc = { "sí": `<span class="chip chip-ok">♿ Accesible en todos los tramos</span>`,
                    "no": `<span class="chip chip-error">Tiene tramos NO accesibles</span>`,
                    "desconocido": `<span class="chip chip-aviso">Accesibilidad sin confirmar</span>` }[o.accesible];
  const tramos = o.tramos.map((t) => {
    const [ico, nombre] = MODO[t.modo] || ["•", t.modo];
    if (t.modo === "taxi") {
      return `<li class="tramo taxi"><span class="modo"><span aria-hidden="true">${ico}</span> ${nombre}</span>
        · ${esc(t.desde)} <strong>${esc(t.salida)}</strong> → ${esc(t.hasta)} <strong>${esc(t.llegada)}</strong> ${etq("ESTIMADO")}
        <br><span class="precio">${t.euros_min}–${t.euros_max} €</span> · unos ${t.km} km · ${t.minutos} min de trayecto + ${t.espera_min} min hasta encontrar taxi
        <br><span class="detalle">Tarifa ${esc(t.tarifa)} del Área de Prestación Conjunta de Madrid. Sin tráfico en tiempo real: orientativo.${perfil === "silla" ? " Pide un eurotaxi (taxi adaptado)." : ""}</span></li>`;
    }
    if (t.modo === "pie") {
      return `<li class="tramo pie"><span class="modo"><span aria-hidden="true">${ico}</span> ${nombre}</span> ${t.metros} m · ${esc(t.desde)} → ${esc(t.hasta)}</li>`;
    }
    const malos = Object.entries(t.accesibilidad).filter(([, x]) => x !== "accesible").map(([k, x]) => `${k}: ${x}`);
    const ocu = t.ocupacion && t.ocupacion.disponible
      ? `<br>${personas(t.ocupacion.al_subir.nivel)} ${esc(t.ocupacion.texto)} ${etq("ESTIMADO")}${t.ocupacion.coche_accesible ? ` · ♿ coche ${t.ocupacion.coche_accesible.coches.join(", ")}` : ""}` : "";
    const horario = t.etiqueta_horario.startsWith("ESTIMADO") ? ` ${etq("ESTIMADO")} <span class="detalle">horario del Metro re-fechado</span>` : "";
    return `<li class="tramo"><span class="modo"><span aria-hidden="true">${ico}</span> ${nombre}${t.linea.toLowerCase() === "regional" ? "" : " " + esc(t.linea)}</span>
      · ${esc(t.desde)} <strong>${esc(t.salida)}</strong>${t.retraso_min ? ` (+${t.retraso_min} min ${etq("REAL")})` : ""} → ${esc(t.hasta)} <strong>${esc(t.llegada)}</strong>${horario}
      ${malos.length && perfil === "silla" ? `<br><span class="detalle">⚠ ${esc(malos.join(" · "))}</span>` : ""}${ocu}</li>`;
  }).join("");
  return `<article class="opcion-alt${o.privado ? " privado" : ""}">
    <h3>${esc(o.criterio)}${o.privado ? ` ${etq("ESTIMADO")}` : ""}</h3>
    <div class="fila"><span class="horas">${esc(o.salida)} → ${esc(o.llegada)}</span><span>${o.duracion_min} min · ${o.transbordos} transbordo${o.transbordos === 1 ? "" : "s"}</span>${chipAcc}</div>
    <p class="motivo">${esc(o.motivo)}</p>
    <ol class="tramos">${tramos}</ol>
  </article>`;
}

// Gráfica de la ocupación de todas las salidas del día (una serie: barras de un solo color).
function grafica(dia, seleccionado, corte) {
  const sal = dia.salidas;
  if (!sal.length) return "<p>No hay trenes directos ese día.</p>";
  const enCorte = (x) => corte && x.linea === corte.linea && x.hora >= corte.desde && x.hora <= corte.hasta;
  const max = Math.max(100, ...sal.map((x) => x.peor_tramo_pct || 0));
  const barras = sal.map((x) => {
    const canc = x.cancelado || enCorte(x);
    const pct = x.peor_tramo_pct;
    const h = canc ? 100 : pct == null ? 6 : Math.max(2, (pct / max) * 100);
    const txt = canc ? `Cancelado${enCorte(x) && !x.cancelado ? " (simulado)" : ""}`
      : pct == null ? "sin dato (no Civia)" : `${Math.round(pct)} % en el tramo más lleno · ${x.texto}`;
    const aria = `Tren de las ${x.hora}, llega ${x.llegada}: ${txt}${x.retraso_min >= 3 ? `, ${x.retraso_min} min de retraso` : ""}`;
    const clase = canc ? "barra cancelada" : pct == null ? "barra sindato" : "barra";
    return `<button type="button" class="${clase}${x.trip_id === seleccionado ? " sel" : ""}" data-hora="${x.hora}" aria-label="${esc(aria)}" data-tip="${esc(aria)}">
      <span class="b" style="height:${h}%"></span>${canc ? '<span class="x" aria-hidden="true">✕</span>' : ""}</button>`;
  }).join("");
  const horas = [...new Set(sal.map((x) => x.hora.slice(0, 2)))];
  const ref = (100 / max) * 100;
  const filas = sal.map((x) => `<tr><td>${x.hora}</td><td>${x.llegada}</td><td>${esc(x.modelo)}</td>
    <td>${x.cancelado ? "Cancelado" : x.retraso_min >= 3 ? x.retraso_min + " min" : "—"}</td>
    <td>${x.ocupacion_pct == null ? "—" : Math.round(x.ocupacion_pct) + " %"}</td><td>${x.peor_tramo_pct == null ? "—" : Math.round(x.peor_tramo_pct) + " %"}</td><td>${esc(x.texto)}</td></tr>`).join("");
  return `<div class="grafica" role="group" aria-label="Ocupación estimada de cada tren del día. Pulsa una barra para ver ese tren.">
      <div class="eje-ref" style="bottom:${ref}%"><span>100 % de la capacidad</span></div>
      <div class="barras">${barras}</div>
    </div>
    <div class="eje-x" aria-hidden="true"><span>${horas[0]}:00</span><span>${horas[Math.floor(horas.length / 2)]}:00</span><span>${horas[horas.length - 1]}:00</span></div>
    <p id="tip" class="tip" aria-hidden="true">Pasa el ratón o el foco por una barra para ver el tren.</p>
    <details><summary>Ver como tabla</summary>
      <table><thead><tr><th>Sale</th><th>Llega</th><th>Tren</th><th>Incidencia ${etq("REAL")}</th><th>Al salir</th><th>Tramo más lleno</th><th>Nivel ${etq("ESTIMADO")}</th></tr></thead><tbody>${filas}</tbody></table>
    </details>`;
}

// ----------------------------------------------------------------------------- flujo
function leerForm() {
  const f = new FormData(form);
  const p = Object.fromEntries(f.entries());
  return p;
}

function ponerForm(p) {
  for (const [k, v] of Object.entries(p)) {
    const els = form.querySelectorAll(`[name="${k}"]`);
    els.forEach((el) => { if (el.type === "radio") el.checked = el.value === v; else el.value = v; });
  }
}

async function buscar() {
  const p = leerForm();
  const corte = p.incidencia === "corte" ? { linea: p.corte_linea, desde: p.corte_desde, hasta: p.corte_hasta, tramo: p.corte_tramo || "" } : null;
  const q = `origen=${p.origen}&destino=${p.destino}&fecha=${p.fecha}`;
  estado.textContent = "Calculando…";
  res.setAttribute("aria-busy", "true");
  try {
    const [dia, escn] = await Promise.all([
      api(`/v1/dia?${q}`),
      corte ? Promise.resolve(null) : api(`/v1/escenario?${q}&hora=${p.hora}`).catch((e) => ({ error: e.message })),
    ]);
    const hayIncidencia = corte || (escn && escn.incidencia);
    let alt = null;
    if (hayIncidencia) {
      estado.textContent = "Buscando otras formas de llegar (la primera vez de cada día tarda unos segundos)…";
      const c = corte ? `&corte=${corte.linea},${corte.desde},${corte.hasta}${corte.tramo ? "," + corte.tramo : ""}` : "";
      alt = await api(`/v1/alternativas?${q}&hora=${p.hora}&perfil=${p.perfil}${c}`).catch((e) => ({ error: e.message }));
    }
    pintar(p, dia, escn, alt, corte);
    estado.textContent = "Listo.";
    res.focus({ preventScroll: true });
    res.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (e) {
    estado.textContent = "";
    res.innerHTML = `<div class="aviso aviso-incidencia" role="alert"><h2>No se ha podido calcular</h2><p>${esc(e.message)}</p></div>`;
  } finally {
    res.removeAttribute("aria-busy");
  }
}

function pintar(p, dia, escn, alt, corte) {
  const destino = form.querySelector(`[name=destino] option[value="${p.destino}"]`).textContent;
  const tr = dia.trazabilidad;
  const rt = tr.tiempo_real_capturado;
  let html = `<h2 class="resumen">${esc(ORIGEN_NOMBRE[p.origen])} → ${esc(destino)} · ${esc(fechaLarga(p.fecha))} · desde las ${esc(p.hora)}</h2>
    <p class="detalle">Día ${esc((dia.tipo_dia || "").replace("_", " o "))} · ${rt ? `incidencias de Cercanías ${etq("REAL")} capturadas ese día` : "día sin datos de tiempo real: solo horario"}${corte ? ` · corte ${etq("SIMULADO")} de la ${esc(corte.linea)} de ${esc(corte.desde)} a ${esc(corte.hasta)}` : ""}</p>`;

  // 1) Aviso en lenguaje claro
  if (corte) {
    const tr2 = alt && alt.corte && alt.corte.tramo;
    html += `<div class="aviso aviso-incidencia" role="alert"><h2>⚠ ${tr2
        ? `La ${esc(corte.linea)} está interrumpida entre ${esc(tr2[0])} y ${esc(tr2[1])}`
        : `La ${esc(corte.linea)} no circula`} de ${esc(corte.desde)} a ${esc(corte.hasta)} ${etq("SIMULADO")}</h2>
      <p>${tr2 ? "Los trenes circulan hasta el corte y desde el otro lado. " : ""}Renfe no ha comunicado la causa ni la duración en este escenario. Te mostramos otras formas de llegar.</p></div>`;
  } else if (escn && escn.error) {
    html += `<div class="aviso aviso-info"><h2>Sin trenes</h2><p>${esc(escn.error)}</p></div>`;
  } else if (escn) {
    html += `<div class="aviso ${escn.incidencia ? "aviso-incidencia" : "aviso-ok"}" ${escn.incidencia ? 'role="alert"' : ""}>
      <h2>${escn.incidencia ? "⚠ Hay una incidencia en tu tren" : "✓ Tu tren circula con normalidad"}</h2><p>${esc(escn.mensaje)}</p></div>`;
  }
  if (alt && alt.decision && alt.decision.texto) {
    const d = alt.decision;
    const tit = { esperar: "¿Esperar o cambiar? Espera", cambiar: "¿Esperar o cambiar? Cambia", sin_opciones: "Sin opciones" }[d.recomendacion] || "Qué te recomendamos";
    html += `<div class="decision" role="status"><h2>${d.recomendacion === "cambiar" ? "↪" : "⏳"} ${esc(tit)}</h2><p>${esc(d.texto)}</p></div>`;
  }
  if (alt && alt.avisos_datos && alt.avisos_datos.length) {
    html += `<div class="aviso aviso-info"><h2>Datos incompletos</h2>${alt.avisos_datos.map((x) => `<p>${esc(x)}</p>`).join("")}</div>`;
  }
  if (alt && alt.aviso_accesibilidad) {
    html += `<div class="aviso aviso-info" role="alert"><h2>♿ Accesibilidad</h2><p>${esc(alt.aviso_accesibilidad)}</p></div>`;
  }

  // 2) Tu tren y trenes alternativos directos
  if (escn && !escn.error) {
    html += `<section class="bloque"><h2>Tu tren</h2>${tarjetaTren(escn.tren_previsto, { perfil: p.perfil })}</section>`;
    if (escn.alternativas.length) {
      html += `<section class="bloque"><h2>Trenes directos que te proponemos</h2>` +
        escn.alternativas.map((a, i) => tarjetaTren(a, { titulo: i === 0 ? "Recomendado" : "Otra opción", recomendado: i === 0, perfil: p.perfil, motivo: a.motivo_recomendacion })).join("") +
        `</section>`;
    }
  }

  // 3) Otras formas de llegar (multimodal)
  if (alt && alt.error) {
    html += `<section class="bloque"><h2>Otras formas de llegar</h2><p>${esc(alt.error)}</p></section>`;
  } else if (alt) {
    html += `<section class="bloque"><h2>Otras formas de llegar</h2>
      <p class="detalle">Tren, Metro y autobús calculados con nuestro planificador (Dijkstra sobre los horarios de Renfe y CRTM), ordenados por hora de llegada. Al final, opciones de pago en taxi ${etq("ESTIMADO")}.</p>
      ${alt.opciones.map((o) => opcionMultimodal(o, p.perfil)).join("")}
      <p class="traza">${esc(alt.fuente)} ${esc(alt.fuente_taxi || "")}</p></section>`;
  } else if (escn && !escn.incidencia) {
    html += `<p><button type="button" id="ver-alt" class="secundario">Ver otras formas de llegar (tren, Metro, autobús)</button></p>`;
  }

  // 4) Ocupación de todo el día
  const sel = escn && !escn.error ? escn.tren_previsto.trip_id : null;
  html += `<section class="bloque"><h2>Ocupación de todos los trenes del día ${etq("ESTIMADO")}</h2>
    <p class="detalle">Altura = ocupación en el tramo más lleno de tu recorrido. Barra rayada con ✕ = cancelado. Barra gris baja = tren sin dato (no Civia). Pulsa una barra para ver ese tren.</p>
    ${grafica(dia, sel, corte && !corte.tramo ? corte : null)}</section>`;

  html += `<p class="traza">Fuente: ${esc(tr.fuente)} · Horario GTFS ${esc(tr.version_gtfs || "")} · Ocupación generada ${esc((tr.ocupacion_generada_utc || "").replace("T", " "))} UTC · ${esc(tr.aviso)}</p>`;
  res.innerHTML = html;

  res.querySelectorAll(".barra").forEach((b) => {
    const tip = $("#tip");
    const ver = () => { tip.textContent = b.dataset.tip; };
    b.addEventListener("mouseenter", ver); b.addEventListener("focus", ver);
    b.addEventListener("click", () => { form.hora.value = b.dataset.hora; buscar(); });
  });
  const va = $("#ver-alt");
  if (va) va.addEventListener("click", async () => {
    va.disabled = true; estado.textContent = "Buscando otras formas de llegar…";
    const a = await api(`/v1/alternativas?origen=${p.origen}&destino=${p.destino}&fecha=${p.fecha}&hora=${p.hora}&perfil=${p.perfil}`).catch((e) => ({ error: e.message }));
    pintar(p, dia, escn, a, null); estado.textContent = "Listo.";
  });
}

// ----------------------------------------------------------------------------- inicio
async function iniciar() {
  const h = await api("/health");
  const sel = $("#fecha");
  sel.innerHTML = h.fechas_disponibles.map((f) => {
    const real = f <= "2026-12-14";
    return `<option value="${f}">${fechaLarga(f)}${real ? " · incidencias reales" : " · solo horario"}</option>`;
  }).join("");
  sel.value = "2026-12-11";
  $("#experimentos").innerHTML = EXPERIMENTOS.map((x, i) =>
    `<li><button type="button" class="exp" data-i="${i}"><strong>${esc(x.t)}</strong>${x.sim ? " " + etq("SIMULADO") : x.horario ? ` <span class="etq etq-inferido">SOLO HORARIO</span>` : " " + etq("REAL")}<br><span>${esc(x.d)}</span></button></li>`).join("");
  document.querySelectorAll(".exp").forEach((b) => b.addEventListener("click", () => {
    const x = EXPERIMENTOS[+b.dataset.i];
    ponerForm({ origen: "18000", destino: "60200", perfil: "estandar", incidencia: "real", corte_linea: "C3", corte_desde: "15:30", corte_hasta: "18:30", corte_tramo: "", ...x.p });
    $("#corte-campos").hidden = (x.p.incidencia || "real") !== "corte";
    buscar();
  }));
  const verCorte = () => { $("#corte-campos").hidden = form.querySelector("[name=incidencia]:checked").value !== "corte"; };
  form.querySelectorAll("[name=incidencia]").forEach((r) => r.addEventListener("change", verCorte));
  form.addEventListener("submit", (e) => { e.preventDefault(); buscar(); });
}
iniciar().catch((e) => { estado.textContent = "No se puede conectar con la API: " + e.message; });
