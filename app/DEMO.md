# App conectada al backend · guía para el vídeo

## Qué ha cambiado

1. **La app se presenta como una mejora de la app oficial de Cercanías, no como otra app.**
   Las pantallas siguen el patrón de las capturas de la app actual:
   - fondo gris claro, tarjetas blancas con borde;
   - botón circular de volver y título centrado;
   - barra inferior flotante con *Viajar · En Vivo · Billetes · Perfil · Ayuda*.

   Lo que aporta el Grupo 2 lleva la etiqueta morada **NUEVO**.

   | Pantalla oficial | Lo que añadimos |
   |---|---|
   | Viajar → *Trayectos recomendados* | Chip de ocupación estimada en cada tren |
   | *En Vivo* (ficha del tren) | Ocupación por coche, coche con más espacio y zona accesible |
   | En Vivo → *Hay avisos en la línea* | Una frase con lo que significa para ti y la nueva hora de llegada |
   | *Avisos* (Líneas / Accesibilidad / Estaciones) | El bloque *Qué significa para ti* y el botón *Ver alternativas* |
   | *Trayectos alternativos* → *Detalle de trayecto* | Alternativas reales (Renfe + autobuses CRTM), el porqué de cada una y su accesibilidad tramo a tramo. El botón es *Iniciar trayecto*, como en la app oficial |

   *Billetes*, *Perfil* y *Ayuda* aparecen atenuados: no forman parte de la demo.

2. **Los datos vienen de la API del Grupo 2 (puerto 8000).** Endpoints usados:
   - `/v1/escenario`: el tren;
   - `/v1/salidas`: la lista de trenes;
   - `/v1/ocupacion/viaje`: los coches en Pinto;
   - `/v1/alternativas`: el planificador multimodal.

   Si la API no responde, la app usa los datos simulados de antes y lo dice en la franja superior.

## Integración con el backend final (rama motis-backend)

- **¿Esperar o cambiar?** Encima de las alternativas, la frase con cifras que calcula el planificador
  (`decision` de `/v1/alternativas`). Ejemplo: «Te compensa esperar al Cercanías: llegarás a las 17:14».
- **Tu tren sigue vivo en el planificador.** La app pide las alternativas con
  `retraso=<trip_id>,<min>` (SIMULADO): tu tren va con retraso y el resto de la línea está cortada
  mientras dura la incidencia. Antes, el corte cancelaba también tu tren.
- **Taxi** (filtro *Taxi*): taxi directo y taxi + tren, con tiempo y precio ESTIMADOS (tarifa del Área de
  Prestación Conjunta de Madrid, BOCM 18-12-2024). Nunca se etiqueta como recomendado y solo aparece si
  llega antes que el transporte público. Con `VITE_DEMO_RETRASO=45` aparece en la demo (39–50 €).
- Cortes por tramo (`corte=C3,HH:MM,HH:MM,60102,60103`): trenes hasta el corte, autobús puente y tren
  desde el otro lado. Disponibles en la API y en la interfaz de experimentos (`/app`).

Sin Docker (Windows, desarrollo):
```bash
cd ocupacion && G2_DATA=../data python -m uvicorn api.app:app --port 8000   # API
cd app && bun install && bun dev                                               # front (VITE_API_URL en .env.local)
```

## Qué es real y qué no (se ve en la franja negra superior)

| Dato | Etiqueta |
|---|---|
| Horarios, paradas, accesibilidad de estaciones y trenes | REAL (GTFS de Renfe y CRTM) |
| Tren cancelado de las 16:02 del 11 dic en la lista | REAL (GTFS-RT capturado) |
| Ocupación por tren y por coche | ESTIMADA por el Grupo 2 (Renfe no la publica) |
| Tren detenido 15 min en Pinto | SIMULADO (botón *Simular incidencia*) |
| Conexiones en Aranjuez | Ejemplo |

## Cómo arrancarlo

1. Backend. Hay que reconstruir el contenedor de ocupación: el que está corriendo es anterior a `/v1/alternativas`.
   ```bash
   cd motis && docker compose up -d --build ocupacion
   curl localhost:8000/v1/alternativas?origen=60103\&destino=60200\&fecha=2026-12-11\&hora=16:37 | head -c 200
   ```
2. Front (esta carpeta, `app/`):
   ```bash
   cd app
   cp .env.example .env.local # VITE_API_URL=http://localhost:8000
   npm install && npm run dev # o bun install && bun dev
   ```
   Para llevarlo al proyecto de Lovable: `git diff HEAD~1 -- app/` en esta rama da el parche sobre el código original.
3. Grabación: navegador en modo móvil (390×844).

Sin `VITE_API_URL`, la app sigue funcionando sin red con los datos simulados. Así se mantiene la regla de AGENTS.md: la demo en directo no depende de la red.

## Guion del vídeo (≈ 1 min 30 s)

1. **Viajar.** Atocha → Aranjuez, 11 dic.
   - Primer tren: el de las 16:02, cancelado de verdad ese día.
   - Cada tren lleva su ocupación estimada, por ejemplo *Solo hay sitio de pie* o *Pocos asientos libres*.
   - Pulsar el de las 16:14 (*Tu tren*).
2. **En Vivo → Ocupación.** Tres coches del Civia 463, tú en el 2. Se lee *Hay más espacio en el coche 3* y *La zona accesible está en el coche 2*.
3. **Recorrido.** Mapa y termómetro de línea con el tren antes de Pinto.
4. Pulsar **Simular incidencia** en la franja superior.
   - Aparece el *+ 15 min* de la app oficial.
   - Aparece *Hay avisos en la línea*, y debajo, como NUEVO: *Tu tren está detenido en Pinto. Llegarás hacia las 17:14*.
   - El termómetro muestra 16:37 tachada, 16:52 y el icono del tren en Pinto.
5. **Avisos.** El aviso tal como lo publica hoy la app y, debajo, *Qué significa para ti*. Pulsar *Ver alternativas*.
6. **Trayectos alternativos.** Las calcula el planificador sobre los horarios reales:
   - **Recomendada:** continuar en este tren, llegada a las 17:14 sin transbordos.
   - El siguiente C3 sale de Pinto a las 17:51 y llega a las 18:13.
   - Los autobuses CRTM (1A → 427 → 423 → 1) llegan a las 18:31, con tramos no accesibles.

   El mensaje: con datos reales, a veces lo mejor es quedarse, y la app lo explica.
7. **Detalle de trayecto** de la recomendada → *Iniciar trayecto*.

Para cambiar de escenario (otro día, otra hora u otra parada) se usan las variables `VITE_DEMO_*` de `.env.example`.

## Comprobado

- `tsc` sin errores; los 9 tests pasan.
- El recorrido completo se ha hecho en un Chromium sin interfaz contra la API real, sin errores en consola.
- El parche se aplica limpio sobre el zip `hackaton-renfe.zip`.

## Mapa en tiempo real y escenarios de ejemplo

- **En Vivo → mapa** (`/mapa`): trenes de Cercanías Madrid en circulación, con posición y retraso
  REALES del GTFS-RT de Renfe (`/v1/mapa`, consultado como mucho cada 20 s) sobre el trazado y los
  colores oficiales de cada línea (`/v1/mapa/lineas`, shapes `10_*` del GTFS). Mapa base de
  OpenStreetMap. Debajo, la lista de trenes con más retraso (la misma información en texto).
  Si Renfe no responde, se muestra la última instantánea guardada, con su hora.
  Para que los nombres de estación salgan con tildes, deja `estaciones.csv` de Renfe en
  `$G2_DATA/mapa/estaciones.csv`.
- **Viajes de ejemplo** (pantalla Viajar): C3 Atocha → Aranjuez usa datos reales del backend;
  C4 Parla → Sol y C5 Móstoles-El Soto → Atocha son escenarios SIMULADOS (`src/lib/escenarios.ts`),
  rotulados así en cada pantalla, para enseñar alternativas con Metro, autobús + Cercanías y taxi.
