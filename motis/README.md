# MOTIS backend for the Comunidad de Madrid (Renfe, EMT, CRTM and the NAP)

Journey planner for the prototype, built on [MOTIS 2](https://github.com/motis-project/motis)
(official image `ghcr.io/motis-project/motis:2.11.4`). It loads:

| Dataset | Static timetable | Real time (polled every 30 s) |
|---|---|---|
| `renfe-cercanias` | `fomento_transit.zip` (next 30 days), Madrid lines only (C1–C10) | `trip_updates.pb`, `alerts.pb` |
| `renfe-ld` (AVE, Avant, Avlo, Intercity, Regional) | `google_transit.zip`, trips that call in the Comunidad de Madrid | `trip_updates_LD.pb` |
| `emt-madrid` (city buses) | [EMT open data](https://datos.emtmadrid.es/dataset/gtfs-de-emtmadrid) | none published |
| `crtm-metro` (Metro de Madrid) | [CRTM open data](https://datos.crtm.es/datasets/5c7f2951962540d69ffe8f640d94c246); **calendar extended**, see below | none published |
| `crtm-metro-ligero` | [CRTM](https://datos.crtm.es/datasets/aaed26cc0ff64b0c947ac0bc3e033196) | none published |
| `crtm-interurbanos` (intercity buses) | [CRTM](https://datos.crtm.es/datasets/885399f83408473c8d815e40c5e702b7) | none published |
| `crtm-urbanos` (other towns' urban buses) | [CRTM](https://datos.crtm.es/datasets/357e63c2904f43aeb5d8a267a64346d8) | none published |
| `nap-<id>`, one per feed | every GTFS dataset for the Comunidad de Madrid on the [NAP](https://nap.transportes.gob.es) (needs an API key) | none |

Everything is limited to the **Comunidad de Madrid**. Renfe's feeds are national, so `prepare`
keeps only the trips that call at least once inside the region's bounding box
(`AREA_BBOX` in `prepare_gtfs.py`). Each kept trip stays whole, so an AVE from Madrid to
Barcelona keeps its Barcelona stop. On the 14 Dec 2026 feeds this leaves 33,523
Cercanías trips at 95 stops and 2,247 long-distance trips. Set `AREA_BBOX = None` for all of Spain.

**Attribution.** Anything you show from this data must credit its sources:
- "Origen de los datos: Renfe Operadora" (data.renfe.com, CC-BY-4.0);
- "Powered by EMT de Madrid" ([EMT terms](https://mobilitylabs.emtmadrid.es/sip/terms-of-use));
- the CRTM ([licencia de uso](https://www.crtm.es/licencia-de-uso)).

The NAP feeds belong to their operators: check each dataset's licence on the NAP before
republishing anything.

## EMT and CRTM

`prepare` downloads these straight from EMT's and CRTM's open-data portals; no key is
needed. CRTM's own copy of the Cercanías GTFS is left out, because Renfe's feed is the
same network and comes with real time. All five feeds use frequencies ("every N minutes
from … to …") for at least part of their service, and MOTIS expands these into
individual departures.

**Metro de Madrid's timetable is extended.** CRTM's published Metro GTFS ran from 27 May 2025 to
27 May 2026, so on its own it has no service today. `prepare` re-dates its calendar to
run from today for a year, keeping the weekday and frequency patterns, and drops the
old holiday exceptions. Metro routes are therefore realistic but **not official for
today**: label them as estimated in the demo. If CRTM publishes a current file,
remove `"extend_calendar": True` from `MADRID_FEEDS` in `prepare_gtfs.py`.

**No real time.** As of December 2026, neither EMT nor CRTM publishes GTFS-Realtime:
- EMT's live data (bus arrivals, positions) is only available through the MobilityLabs REST
  API, which needs a registered account, and it isn't in GTFS-RT format. Using it would
  need a small adapter that converts it to GTFS-RT for MOTIS.
- EMT also publishes an incident RSS feed at `servicios.emtmadrid.es:8080/rss/emtrss.xml`.
- CRTM's open-data catalogue has no real-time dataset.

## Run

Requires Docker with Compose v2. Run from this folder:

```bash
cp .env.example .env              # once: paste your NAP API key into .env
docker compose run --rm prepare   # Renfe, EMT, CRTM (+ NAP) GTFS, Madrid OSM, config.yml
docker compose run --rm import    # preprocess into ./data
docker compose up -d motis        # API + web UI on http://localhost:8080
```

`prepare` and `import` sit in the `tools` profile, so a plain `docker compose up` only
starts the server. If your user ID isn't 1000, run `export UID GID=$(id -g)` first.

**Refresh daily.** The Cercanías timetable is a rolling 30-day file that Renfe
republishes every day, and real-time updates only match trips in the loaded
timetable. Before a demo, re-run `prepare` and `import`, then `docker compose restart motis`.

## Configuration

Edit **`config.base.yml`**, not `config.yml`. `prepare` regenerates `config.yml` from
the base file on every run. It adds the EMT, CRTM and NAP datasets where the
`@DATASETS@` marker line is.

## National Access Point (NAP)

With `NAP_API_KEY` set in `.env`, `prepare` downloads **every GTFS dataset for the Comunidad de
Madrid** published on nap.transportes.gob.es. It finds the region's NAP ID by name. You get the key by registering on the NAP site; the API
(`/api/swagger/v1/swagger.json`) sends it in an `ApiKey` header. `prepare` skips:

- obsolete datasets;
- Renfe's, EMT's and CRTM's datasets, which are already loaded directly from their own portals;
- datasets with only NeTEx and no GTFS.

Each feed is cleaned the same way as Renfe's and stored as `input/nap/nap-<conjuntoDatoId>.gtfs.zip`.
On later runs, only feeds with a new version are downloaded again. If a new version
fails to download or isn't valid GTFS, the previous copy is kept.

Two settings in `.env`:

- `NAP_COMUNIDADES`: NAP region IDs, comma-separated, to use other regions instead of Madrid.
  The IDs come from `GET /api/Region` on the NAP. Also set it if `prepare` can't tell which
  "Madrid" region you mean.
- `NAP_EXCLUDE`: dataset IDs to skip, for example a feed that makes `import` fail.

These feeds get no real-time data: the NAP lists real-time feeds separately, and
they aren't wired in.

## Why `prepare` cleans the feeds

Renfe's Cercanías GTFS pads headers and values with trailing spaces: `routes.txt` has
`route_id` `"10T0001C1  "` while `trips.txt` references `"10T0001C1"`. Unless they're
stripped, trips no longer link to their routes. `prepare_gtfs.py` strips every field.
Checked against the 14 Dec 2026 feeds: all references resolve after cleaning, and
397/398 Cercanías and 202/207 LD real-time trip updates match a static `trip_id`. The
unmatched ones are `SPECIAL_…` trains added on the day.

## Street network: Madrid only

`prepare` also downloads the Geofabrik **Madrid** extract
(`madrid-latest.osm.pbf`, ~82 MB) into `input/madrid.osm.pbf`. It re-downloads it at
most once a week. The extract gives MOTIS:

- walking legs to and from stations, and transfers on foot;
- address and place search (`/api/v1/geocode`);
- a base map for the web UI.

This matches the timetable area. Long-distance trips that leave the region are routed
station to station beyond it. To switch region, change `OSM_URL`, `AREA_BBOX` and
`NAP_REGION` in `prepare_gtfs.py`. Other extracts are `cataluna` (~263 MB) and
`pais-vasco` (~67 MB); the whole of Spain is ~1.4 GB and much slower to import.

## Try the API

```bash
curl -s localhost:8080/api/v1/health
# stops in a bounding box (central Madrid), to find stop IDs as MOTIS names them
curl -s 'localhost:8080/api/v6/map/stops?min=40.39,-3.72&max=40.44,-3.67' | head -c 600
# departures, with real-time delays, from a stop
curl -s 'localhost:8080/api/v6/stoptimes?stopId=<stopId>&n=10'
# journey between two points in Madrid: Puerta del Sol -> Aeropuerto T4 (or use stop IDs)
curl -s 'localhost:8080/api/v6/plan?fromPlace=40.4169,-3.7035&toPlace=40.4919,-3.5933'
# address / place search (Madrid only)
curl -s 'localhost:8080/api/v1/geocode?text=Atocha'
```

MOTIS prefixes GTFS IDs with the dataset name, so use the `stopId` values that
`map/stops` returns rather than the raw GTFS ones. The full API is in
[`openapi.yaml`](https://github.com/motis-project/motis/blob/v2.11.4/openapi.yaml).

## Occupancy (estimated, Grupo 2)

Renfe publishes no occupancy data. The `ocupacion` service (code in [`../ocupacion`](../ocupacion/README.md)) estimates it for each Civia train, stop and carriage. Every value is labelled ESTIMADO, SIMULADO or INFERIDO, never as real data. The service serves:

- `http://localhost:8000/v1/plan?...`: the same parameters as MOTIS `/api/v5/plan`, with an `ocupacion_g2` block on each Cercanías leg.
- `http://localhost:8000/gtfs-rt/vehicle_positions.pb` and `/gtfs-rt/trip_updates.pb`: standard GTFS-RT occupancy feeds (`occupancy_status`, `occupancy_percentage`, `multi_carriage_details`, `departure_occupancy_status`). They use Renfe's trip IDs, so they line up with the official feeds.

MOTIS 2.11 ignores occupancy in GTFS-RT, so these feeds are not added to `config.base.yml`. See the commands at the top of `docker-compose.yml`.

## Limits of the data (from the Kit del Hacker)

- **Vehicle positions aren't loaded.** MOTIS takes delays, cancellations and alerts. If the
  app needs trains on a map, read `vehicle_positions.json` directly (or through your own proxy).
- **One delay per trip.** Renfe publishes a single delay per trip, not a forecast for each stop,
  so MOTIS carries that one value forward along the trip.
- **Alerts are free text** with no end date, sometimes in Catalan or Basque but always
  tagged `es`.
- **No occupancy, prices or ticket availability** in any open feed.
