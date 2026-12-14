# Cercanías · Qué significa para ti

**Hackathon Renfe Digital 2026 · Reto 01 «Información al viajero en tiempo real» · Grupo 2**

> **Viajar con más información. Decidir con más autonomía.**
> Cuando una incidencia altera tu viaje en Cercanías, no basta con saber que hay retraso. Esta app
> explica **qué significa para tu trayecto** y **qué puedes hacer ahora**, con alternativas que
> tienen en cuenta la accesibilidad y la ocupación de cada opción.

**▶ Demo pública:** **https://renfe-g2-cercanias.vercel.app**. Funciona en el móvil o en el
navegador, sin instalar nada.

<p align="center">
  <img src="docs/capturas/01-viajar.png" width="200" alt="Pantalla Viajar: búsqueda de Madrid-Atocha a Aranjuez con los trayectos recomendados y el tren de las 16:02 cancelado">
  <img src="docs/capturas/03-aviso-que-significa.png" width="200" alt="Aviso de la línea C3 con el bloque Qué significa para ti: nueva hora de llegada, las 17:14, y conexiones en riesgo">
  <img src="docs/capturas/04-alternativas-esperar.png" width="200" alt="Trayectos alternativos con la recomendación Te conviene esperar y la comparación de opciones">
  <img src="docs/capturas/06-mapa-en-vivo.png" width="200" alt="Mapa en vivo de Cercanías Madrid con más de cien trenes reales coloreados por línea">
</p>

---

## Índice

1. [El problema](#1-el-problema)
2. [La solución](#2-la-solución)
3. [Recorrido de la demo, pantalla a pantalla](#3-recorrido-de-la-demo-pantalla-a-pantalla)
4. [Datos reales, estimados y simulados](#4-datos-reales-estimados-y-simulados)
5. [Arquitectura](#5-arquitectura)
6. [Puesta en marcha](#6-puesta-en-marcha)
7. [Despliegue](#7-despliegue)
8. [Estructura del repositorio](#8-estructura-del-repositorio)
9. [Accesibilidad](#9-accesibilidad)
10. [Encaje con la estrategia digital de Renfe](#10-encaje-con-la-estrategia-digital-de-renfe)
11. [Limitaciones y próximos pasos](#11-limitaciones-y-próximos-pasos)
12. [Licencia y atribución](#12-licencia-y-atribución)

---

## 1. El problema

Cercanías mueve **1,5 millones de viajeros al día**. Cuando hay una incidencia, la información
que llega al viajero suele ser técnica y genérica («Incidencia en la circulación. Retraso estimado
de 15 minutos») y está repartida entre la app, las pantallas y la megafonía. El viajero tiene que
averiguar por su cuenta:

- a qué hora llegará de verdad;
- si pierde su conexión;
- si le conviene esperar o cambiar de transporte;
- y, si tiene movilidad reducida, si la alternativa es accesible.

**Usuario objetivo:** el viajero habitual de Cercanías cuando una incidencia altera su recorrido,
**incluidas las personas con movilidad reducida**. Perfiles secundarios: personas con discapacidad
visual, auditiva o cognitiva, personas mayores y viajeros ocasionales.

## 2. La solución

Proponemos una **capa que se integra en la app oficial de Cercanías**, no una app más. Reutiliza
las pantallas oficiales (*Viajar*, *En Vivo*, *Avisos* y *Trayectos alternativos*) y marca lo que
añade con la etiqueta morada **NUEVO**.

| Capacidad | Qué hace | Dónde se ve |
|---|---|---|
| **C-1 · Anticiparse** | Calcula la ocupación de cada tren y de **cada coche**, e indica el coche con más espacio y la zona accesible | *Trayectos recomendados*, *En Vivo* |
| **C-2 · Entender** | Explica el aviso técnico en el bloque **«Qué significa para ti»**: nueva hora de llegada, conexiones en riesgo y si hay que cambiar de andén o de coche | *En Vivo*, *Avisos* |
| **C-3 · Decidir** | Responde a **«¿Esperar o cambiar?»** con cifras. Ofrece alternativas en Cercanías, Metro, autobús o taxi, con el motivo de cada recomendación y la accesibilidad de cada tramo | *Trayectos alternativos*, *Detalle de trayecto* |
| **Mapa en vivo** | Muestra todos los trenes de Cercanías Madrid en tiempo real sobre el trazado de su línea, con su retraso, y una lista en texto con la misma información | *En Vivo* |

## 3. Recorrido de la demo, pantalla a pantalla

El escenario principal reproduce un **caso real**: la cancelación del C3 de las 16:02 de
Madrid-Atocha a Aranjuez del viernes 11 de diciembre de 2026, con los horarios reales de ese día.
En el tren siguiente se simula una incidencia en Pinto, marcada en pantalla como **SIMULADA**.

| | Pantalla | Qué demuestra |
|---|---|---|
| <img src="docs/capturas/01-viajar.png" width="220" alt="Pantalla Viajar"> | **1 · Viajar.** El usuario busca Atocha → Aranjuez. Ve el tren de las 16:02 **cancelado** (dato real del 11 dic) y el siguiente con su ocupación estimada. Puede elegir entre tres viajes de ejemplo: C3, con datos reales, y C4 y C5, simulados. | Encaje con la app oficial y uso de datos reales |
| <img src="docs/capturas/02-tu-tren-ocupacion.png" width="220" alt="Ficha del tren con la ocupación por coche"> | **2 · En Vivo, tu tren.** Tras pulsar *Simular incidencia*, la app dice: «Tu tren está detenido en Pinto. Llegarás hacia las 17:14». La ocupación por coche indica dónde hay más espacio y dónde está la zona para silla de ruedas. | **C-1 Anticiparse** |
| <img src="docs/capturas/03-aviso-que-significa.png" width="220" alt="Aviso con el bloque Qué significa para ti"> | **3 · Avisos.** Muestra el texto original del aviso y, debajo, **qué significa para ti**: llegas 15 minutos más tarde, no tienes que cambiar de andén y la conexión con el autobús de las 17:07 queda comprometida. | **C-2 Entender** |
| <img src="docs/capturas/04-alternativas-esperar.png" width="220" alt="Alternativas con la recomendación Te conviene esperar"> | **4 · Trayectos alternativos.** Da una respuesta directa, «Te conviene esperar», con cifras. Las alternativas se pueden filtrar por medio de transporte y por necesidades de accesibilidad. | **C-3 Decidir** |
| <img src="docs/capturas/05-paso-a-paso.png" width="220" alt="Detalle del trayecto paso a paso"> | **5 · Detalle de trayecto.** Muestra el recorrido paso a paso: horas, paradas intermedias y accesibilidad de cada estación y del coche. Termina con el botón *Iniciar trayecto*. | Cada alternativa se apoya en los horarios |
| <img src="docs/capturas/07-escenario-c4-cambiar.png" width="220" alt="Escenario C4 con la recomendación Te conviene cambiar"> | **6 · Otro escenario: C4 Parla → Sol (SIMULADO).** Aquí la app recomienda «Te conviene cambiar» al Metro (L12 y L3), porque así llegas antes y no se sabe cuánto durará la avería. | La recomendación cambia según el caso |
| <img src="docs/capturas/06-mapa-en-vivo.png" width="220" alt="Mapa en vivo"> | **7 · Mapa en vivo.** Muestra unos 100 trenes reales de Cercanías Madrid, que se actualizan cada 20 segundos con el GTFS-RT de Renfe. Se puede filtrar por línea. Debajo, la lista «Trenes con más retraso» da la misma información en texto. | Datos **REALES** en directo |

> **Para el pitch:** el guion detallado de la demo y del vídeo de respaldo está en
> [`app/DEMO.md`](app/DEMO.md).

## 4. Datos reales, estimados y simulados

**Principio no negociable: ningún dato inventado se presenta como real.** Cada dato de la
interfaz lleva una de estas etiquetas, junto con su fuente y la hora en que se actualizó.

| Etiqueta | Significado | Ejemplos en la app |
|---|---|---|
| **REAL** | Viene tal cual de un feed oficial | Posiciones y retrasos (GTFS-RT), horarios y cancelaciones (GTFS), accesibilidad de las estaciones (`wheelchair_boarding`) |
| **ESTIMADO** | Lo calcula el Grupo 2 a partir de datos reales | Ocupación de cada tren, calculada con la curva de viajeros de Renfe por estación y franja horaria |
| **INFERIDO** | Se deduce de un dato real con una regla explícita | Modelo de tren (Civia o no), a partir de `wheelchair_accessible` |
| **SIMULADO** | Solo existe para la demo | Ocupación por coche, incidencia en Pinto, escenarios C4 y C5 |

Además, la app sigue estas reglas:

- **No inventa causas ni duraciones.** Si la fuente no las da, lo dice: «Causa pendiente de
  confirmación» o «La duración de la avería es desconocida».
- **La accesibilidad tiene tres estados:** accesible, no accesible y *no verificada*. Que falte el
  dato no significa que algo sea accesible.
- **Solo recomienda alternativas que los horarios justifican.** Cada opción muestra sus
  transbordos, los tiempos de espera y a pie, y el motivo de la recomendación.

### Fuentes

| Fuente | Para qué se usa | Licencia |
|---|---|---|
| GTFS-RT de Cercanías (`gtfsrt.renfe.com`: `vehicle_positions`, `trip_updates` y `alerts`) | Mapa en vivo, retrasos, cancelaciones y avisos | CC-BY-4.0 · Renfe Operadora |
| GTFS de Cercanías (`fomento_transit.zip`) | Horarios, trazados de las líneas, transbordos y accesibilidad | CC-BY-4.0 · Renfe Operadora |
| `estaciones.csv` | Nombres de estación corregidos | CC-BY-4.0 · Renfe Operadora |
| Viajeros por estación y franja de 30 min (CKAN de Renfe, 2018) | Curva base de la ocupación estimada | CC-BY-4.0 · Renfe Operadora |
| Histórico de GTFS-RT capturado por el equipo (del 6 al 14 dic 2026) | Reproducir la incidencia real del 11 de diciembre | Captura propia de los feeds abiertos |
| GTFS del CRTM (Metro, EMT e interurbanos), a través del [NAP](https://nap.transportes.gob.es/) | Alternativas en otros modos de transporte | Condiciones del CRTM |
| © [OpenStreetMap](https://www.openstreetmap.org/copyright) | Mapa base | ODbL |

El método para estimar la ocupación se explica paso a paso en
[`ocupacion/README.md`](ocupacion/README.md) y [`ocupacion/FUENTES.md`](ocupacion/FUENTES.md).

## 5. Arquitectura

```mermaid
flowchart LR
  subgraph Fuentes["Fuentes abiertas"]
    RT["GTFS-RT Renfe<br/>posiciones · retrasos · avisos"]
    GTFS["GTFS Cercanías<br/>+ estaciones.csv"]
    CKAN["Viajeros por franja<br/>(Renfe, 2018)"]
    CRTM["GTFS CRTM<br/>Metro · bus"]
  end

  subgraph Backend["ocupacion/ · API FastAPI (Python)"]
    OCU["Ocupación estimada<br/>tren y coche"]
    PLAN["Planificador de<br/>alternativas multimodal"]
    MAPA["Mapa en vivo<br/>/v1/mapa"]
    STD["Salida estándar<br/>GTFS-RT .pb"]
  end

  subgraph Front["app/ · Web móvil (React + TanStack Start)"]
    UI["Viajar · En Vivo · Avisos<br/>Alternativas · Detalle"]
    VIVO["/api/vivo<br/>(ruta de servidor)"]
    SNAP["demo-api/<br/>instantánea del 11 dic"]
  end

  RT --> MAPA & VIVO
  GTFS --> OCU & PLAN & MAPA
  CKAN --> OCU
  CRTM --> PLAN
  OCU --> STD
  OCU & PLAN & MAPA --> UI
  SNAP -. modo autónomo .-> UI
  VIVO --> UI
```

La app tiene **dos modos de funcionamiento**:

| Modo | Cuándo se usa | De dónde lee los datos |
|---|---|---|
| **Completo** (local) | Desarrollo y demo con el backend | De la API FastAPI en `localhost:8020`, para todo |
| **Autónomo** (Vercel) | Demo pública por QR | El escenario C3 sale de la instantánea guardada en `app/public/demo-api/`. Los escenarios C4 y C5 salen de `app/src/lib/escenarios.ts`. El mapa en vivo sale de la ruta `/api/vivo` de la propia app, que consulta el GTFS-RT de Renfe |

El modo autónomo es el **plan B** que pide el kit del hackathon: la demo no depende de ningún
portátil ni de la red del evento.

### Tecnología

| Capa | Tecnología |
|---|---|
| Frontend | React 19, TanStack Start, Router y Query, Vite, Tailwind CSS 4, Radix UI y lucide-react |
| Mapa | Leaflet 1.9 con teselas de OpenStreetMap |
| Backend | Python 3.11+, FastAPI, pandas, pyarrow y gtfs-realtime-bindings |
| Despliegue | Vercel (Build Output API con Nitro) |
| Calidad | Vitest, ESLint y TypeScript estricto |

### API del backend

La documentación interactiva (OpenAPI) está en `http://localhost:8020/docs`.

| Método | Ruta | Qué devuelve |
|---|---|---|
| GET | `/health` | El estado de la API y los datos cargados |
| GET | `/v1/escenario` | El tren, la incidencia y las conexiones del escenario elegido |
| GET | `/v1/salidas` | Las próximas salidas con su ocupación estimada |
| GET | `/v1/ocupacion/viaje` | La ocupación de un viaje por parada y por coche |
| GET | `/v1/alternativas` | Las alternativas multimodales ante un corte o un retraso, con la decisión de esperar o cambiar |
| GET | `/v1/plan` | Un plan de viaje de origen a destino |
| POST | `/v1/enriquecer` | Añade ocupación y accesibilidad a un itinerario externo, por ejemplo uno de MOTIS |
| GET | `/v1/dia` | El resumen y las comprobaciones de un día |
| GET | `/v1/mapa`, `/v1/mapa/lineas` | Los trenes en vivo y los trazados de las líneas de Madrid |
| GET | `/gtfs-rt/vehicle_positions.pb`, `/gtfs-rt/trip_updates.pb` | La ocupación estimada en el **formato estándar GTFS-RT** (`OccupancyStatus`) |

## 6. Puesta en marcha

### Opción A · Solo la app (2 minutos, sin backend)

Requisitos: [Node 20+](https://nodejs.org/) o [bun](https://bun.sh).

```bash
git clone https://github.com/Robot8A/hackrenfe-g2.git
cd hackrenfe-g2/app
npm install
echo "VITE_API_URL=/demo-api" > .env.local   # usa la instantánea, igual que la demo pública
npm run dev                                  # abre la URL que muestra la consola
```

Si no creas `.env.local`, la app arranca igualmente con los datos simulados de ejemplo.

### Opción B · App y backend completos (5 minutos)

Requisitos: **Python 3.11+**, **Node 20+** (o bun) y conexión a internet para el mapa en vivo.

1. Clona el repositorio:
   ```bash
   git clone https://github.com/Robot8A/hackrenfe-g2.git
   cd hackrenfe-g2
   ```
2. Descarga el paquete de datos
   **[`datos-demo-g2.zip`](https://github.com/Robot8A/hackrenfe-g2/releases/tag/demo-14dic)**
   (93 MB) y descomprímelo en la raíz del repositorio. Las carpetas `data/` y `motis/input/` deben
   quedar junto a `app/` y `ocupacion/`. El paquete contiene:
   - la ocupación estimada del 11 y el 14 de diciembre;
   - la red precalculada del 11 de diciembre;
   - el fichero `estaciones.csv`;
   - las instantáneas del GTFS de esos días;
   - los GTFS del CRTM.
3. Arranca todo con un solo comando:

   | Sistema | Comando |
   |---|---|
   | Windows (PowerShell) | `powershell -ExecutionPolicy Bypass -File .\iniciar.ps1` |
   | macOS / Linux | `bash iniciar.sh` |

   El script crea un entorno virtual de Python, instala las dependencias y arranca la API en el
   puerto **8020** y la app en el **5180**.
4. Abre **http://localhost:5180**.

Si la API no está disponible, la app arranca igualmente con los datos simulados de ejemplo y lo
avisa en la franja superior.

### Pruebas y calidad

```bash
cd app
npm test            # pruebas con Vitest
npm run lint        # ESLint
npx tsc --noEmit    # comprobación de tipos
```

## 7. Despliegue

La demo pública está en **Vercel**, en modo autónomo (sin backend). Hay tres formas de
desplegarla:

- **Desde la línea de comandos** (es como se publica ahora):
  ```bash
  cd app
  npx vercel deploy --prod
  ```
- **Desde el panel de Vercel:** en *Add New → Project*, importa este repositorio con
  **Root Directory = `app`**. El fichero [`app/vercel.json`](app/vercel.json) ya fija el comando
  de compilación (`NITRO_PRESET=vercel`).
- **En Lovable:** el contenido de `app/` funciona tal cual. Por defecto compila para Cloudflare.

Para actualizar la instantánea del escenario C3, guarda de nuevo las respuestas de la API local
en `app/public/demo-api/v1/`. Las peticiones exactas están en [`app/DEMO.md`](app/DEMO.md).

## 8. Estructura del repositorio

```
.
├── app/                     Web móvil (lo que ve el viajero)
│   ├── src/routes/          Pantallas: index (Viajar), viaje (En Vivo), incidencia (Avisos),
│   │                        alternativas y mapa, y api/vivo (ruta de servidor del mapa)
│   ├── src/components/      AppShell, MapaVivo, TrainOccupancy, Seguimiento…
│   ├── src/lib/             Contextos de datos y de la demo, escenarios simulados, cliente de la API
│   ├── public/demo-api/     Instantánea de la API para el modo autónomo
│   └── DEMO.md              Guion de la demo y del vídeo
├── ocupacion/               Backend y modelos de datos (Python)
│   ├── api/                 FastAPI: app.py, mapa.py, gtfs_rt.py y vivo.py
│   ├── alternativas/        Red multimodal y planificador «esperar o cambiar»
│   ├── generar_ocupacion.py Estimación de la ocupación por tren y por coche
│   ├── prediccion/, serie/  Modelos y series de ocupación (análisis)
│   ├── config/              Supuestos explícitos del modelo (supuestos.toml)
│   └── fuentes/             Curva de viajeros por franja de Renfe (2018)
├── motis/                   Despliegue opcional de MOTIS (planificador multimodal) con Docker
├── docs/capturas/           Capturas de la app que usa este README
├── iniciar.ps1, iniciar.sh  Arranque completo con un solo comando
└── README.md
```

## 9. Accesibilidad

La accesibilidad es un requisito de toda la app, con el objetivo de cumplir **WCAG 2.2 AA**; no es
una pantalla aparte:

- **Nada se comunica solo con color, mapa o sonido.** La ocupación va acompañada de texto
  («Media», «Solo hay sitio de pie») y el mapa tiene una lista equivalente.
- Las alertas se anuncian con `aria-live`. La app se puede usar con teclado y los botones que solo
  tienen icono llevan etiqueta ARIA.
- Las alternativas se pueden filtrar por **accesibilidad**, y cada tramo indica si es accesible,
  no accesible o *no verificado*.
- La ocupación por coche señala el coche accesible.
- El lenguaje es claro, con frases cortas. El aviso original siempre se ve junto a su
  explicación.

## 10. Encaje con la estrategia digital de Renfe

El proyecto **complementa** iniciativas que Renfe ya tiene en marcha y no las duplica:

| Proyecto de Renfe | Qué añade este prototipo |
|---|---|
| Nueva app y web de Cercanías (mapa en tiempo real y avisos) | Mantiene su diseño y su navegación, y añade «Qué significa para ti» y la decisión de esperar o cambiar |
| «Modo tren» del Nuevo Sistema de Venta | Convierte el retraso en su impacto para el viajero y le da alternativas |
| Trenes conectados (telemetría y ocupación de 300 trenes nuevos) | Hoy la ocupación es estimada, pero la app ya puede recibir la real en el formato estándar GTFS-RT |
| Estaciones conectadas y Visualfy | Avisos accesibles y estado de accesibilidad con tres valores |
| TrenLab, reto 05 «Navegación y alerta colaborativa» | Une los datos operativos con información útil para cada viajero |

## 11. Limitaciones y próximos pasos

**Limitaciones conocidas** (todas se indican en la propia interfaz):

- Renfe **no publica la ocupación** de los trenes. La estimamos con la curva de viajeros de 2018,
  y el detalle por coche es simulado.
- El retraso del GTFS-RT suele referirse a una sola parada; no es una previsión parada a parada.
- Los avisos (`alerts.json`) son texto libre, sin causa, efecto ni fecha de fin.
- Las conexiones de los escenarios C4 y C5 son de ejemplo.

**Próximos pasos:**

1. Hacer un **piloto** en un núcleo, como módulo de la app de Cercanías y del «modo tren».
2. Integrar la **ocupación real** de la flota conectada y avisos estructurados, con causa, efecto
   y fin, como prevé GTFS-RT.
3. Enviar avisos **proactivos** sobre los trayectos favoritos del usuario.
4. Usar un planificador multimodal completo (MOTIS u OpenTripPlanner) con todos los datos del NAP.
5. Medir cuánto se entienden los avisos, cuántas alternativas se aceptan y cuántos bloqueos hay
   con lector de pantalla.

## 12. Licencia y atribución

- **Origen de los datos: Renfe Operadora** (CC-BY-4.0). Los datos del CRTM se usan según sus
  condiciones. Mapa base © colaboradores de OpenStreetMap (ODbL).
- Prototipo desarrollado por el **Grupo 2** en el Hackathon Renfe Digital 2026 («Ideas que mueven
  el tren»), organizado por Renfe con TheCUBE y MIOTI.
- Es un prototipo de demostración y **no es un producto oficial de Renfe**.
