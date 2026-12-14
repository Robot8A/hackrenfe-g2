#!/usr/bin/env python3
"""Fetch and clean every input MOTIS needs, then write config.yml.

1. Renfe GTFS (Cercanías + AV/LD/MD), straight from Renfe, cleaned.
   Trimmed to trips that call inside the Comunidad de Madrid (AREA_BBOX).
2. EMT Madrid and CRTM (Metro, Metro Ligero, interurban and other urban buses),
   straight from their open-data portals, cleaned. Metro's expired calendar is extended.
3. Every other GTFS dataset for the Comunidad de Madrid on Spain's National Access Point
   (nap.transportes.gob.es), except Renfe's own and obsolete ones, cleaned.
   Needs NAP_API_KEY.
4. The Geofabrik Madrid OSM extract (re-downloaded at most weekly).
5. config.yml, generated from config.base.yml with one dataset per feed from 2-3.

"Cleaning" strips the padding spaces Renfe (and some other publishers) put in
headers and values, which otherwise break the links between GTFS tables.

Standard library only, so it runs in a plain python container.

Usage:  python prepare_gtfs.py [INPUT_DIR]          (default: ./input)
Env:    NAP_API_KEY       API key from your nap.transportes.gob.es account (optional;
                          without it only Renfe + OSM are prepared)
        NAP_COMUNIDADES   optional comma-separated NAP region IDs; overrides the default
                          (the Comunidad de Madrid, looked up by name)
        NAP_EXCLUDE       optional comma-separated conjuntoDatoId values to skip
"""
import csv
import io
import json
import os
import re
import shutil
import sys
import tempfile
import time
import urllib.error
import urllib.request
import zipfile

UA = "hackrenfe-g2-motis/1.0"

RENFE_FEEDS = {
    # name -> URL (data.renfe.com; CC-BY-4.0, "Origen de los datos: Renfe Operadora")
    "renfe-cercanias": "https://ssl.renfe.com/ftransit/Fichero_CER_FOMENTO/fomento_transit.zip",
    "renfe-ld": "https://ssl.renfe.com/gtransit/Fichero_AV_LD/google_transit.zip",
}

# Madrid operators, downloaded directly (no API key needed). No GTFS-RT exists for
# them as of Dec 2026. CRTM's own Cercanías copy is left out: Renfe's feed above is
# the same network and comes with real time.
ARCGIS = "https://www.arcgis.com/sharing/rest/content/items/{}/data"
MADRID_FEEDS = {
    # EMT Madrid (city buses). Terms: https://mobilitylabs.emtmadrid.es/sip/terms-of-use
    # ("Powered by EMT de Madrid"). Identical to CRTM's "GTFS Red de EMT".
    "emt-madrid": {"url": "https://datos.emtmadrid.es/dataset/9b23259a-4491-494b-9695-36a7709b2c12"
                          "/resource/3cba2058-9833-422c-a704-bf992d31d2ee/download/gtfs_emt.zip"},
    # CRTM open data (datos.crtm.es, ArcGIS Hub). Licence: https://www.crtm.es/licencia-de-uso
    "crtm-metro": {"url": ARCGIS.format("5c7f2951962540d69ffe8f640d94c246"),
                   # published calendar ran 27 May 2025 - 27 May 2026: reuse its pattern
                   "extend_calendar": True},
    "crtm-metro-ligero": {"url": ARCGIS.format("aaed26cc0ff64b0c947ac0bc3e033196")},
    "crtm-interurbanos": {"url": ARCGIS.format("885399f83408473c8d815e40c5e702b7")},
    "crtm-urbanos": {"url": ARCGIS.format("357e63c2904f43aeb5d8a267a64346d8")},
}
EXTEND_DAYS = 365

# Area the backend covers. Renfe's feeds are national: keep only trips that call
# at least once inside this box (the Comunidad de Madrid). Set to None for all of Spain.
AREA_NAME = "Comunidad de Madrid"
AREA_BBOX = (39.88, -4.58, 41.17, -3.05)   # lat_min, lon_min, lat_max, lon_max

NAP_API = "https://nap.transportes.gob.es/api"
NAP_REGION = "Comunidad de Madrid"          # NAP region whose datasets we download
# loaded directly above (Renfe with real time; EMT and CRTM from their own portals)
NAP_SKIP_ORGS = re.compile(r"renfe|empresa municipal de transportes|\bemt\b|consorcio regional de transportes", re.I)

OSM_URL = "https://download.geofabrik.de/europe/spain/madrid-latest.osm.pbf"
OSM_FILE = "madrid.osm.pbf"
OSM_MAX_AGE_DAYS = 7          # the street network barely changes; don't re-download daily

BASE_CONFIG = "config.base.yml"
CONFIG = "config.yml"
MARKER = "    # @DATASETS@"   # line in config.base.yml replaced by the generated datasets

csv.field_size_limit(10_000_000)


# --------------------------------------------------------------------------- http
def http_get(url, dest=None, headers=None, timeout=300):
    """GET with retries. Returns bytes, or writes to dest and returns None."""
    req = urllib.request.Request(url, headers={"User-Agent": UA, **(headers or {})})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                if dest is None:
                    return r.read()
                with open(dest, "wb") as f:
                    while chunk := r.read(1 << 20):
                        f.write(chunk)
                return None
        except urllib.error.HTTPError as e:
            if e.code in (401, 403, 404):
                raise                                   # retrying won't help
            err = e
        except OSError as e:
            err = e
        wait = 10 * 2 ** attempt
        print(f"  request failed ({err}); retrying in {wait}s", flush=True)
        time.sleep(wait)
    raise RuntimeError(f"could not download {url}")


# -------------------------------------------------------------------------- clean
def clean(src_zip, dst_zip):
    """Rewrite every GTFS table with header names and values stripped.
    Tables inside a subfolder are moved to the zip root. Returns row counts."""
    counts = {}
    with zipfile.ZipFile(src_zip) as zin, \
            zipfile.ZipFile(dst_zip, "w", zipfile.ZIP_DEFLATED) as zout:
        for info in zin.infolist():
            name = os.path.basename(info.filename)
            if not name.endswith(".txt") or name in counts:
                continue
            rows = 0
            with zin.open(info) as raw, zout.open(name, "w") as out_raw:
                reader = csv.reader(io.TextIOWrapper(raw, encoding="utf-8-sig",
                                                     errors="replace", newline=""))
                out = io.TextIOWrapper(out_raw, encoding="utf-8", newline="")
                writer = csv.writer(out, lineterminator="\n")
                for row in reader:
                    if not row or all(not v.strip() for v in row):
                        continue                      # skip blank lines
                    writer.writerow(v.strip() for v in row)
                    rows += 1
                out.flush()
                out.detach()
            counts[name] = max(rows - 1, 0)
    return counts


def fetch_clean(url, final, headers=None):
    """Download a GTFS zip, clean it, write it atomically. Returns row counts."""
    with tempfile.TemporaryDirectory() as tmp:
        raw = os.path.join(tmp, "raw.zip")
        http_get(url, raw, headers)
        if not zipfile.is_zipfile(raw):
            raise ValueError("response is not a zip file")
        part = final + ".part"
        counts = clean(raw, part)
        if "stop_times.txt" not in counts or "stops.txt" not in counts:
            os.remove(part)
            raise ValueError(f"not a GTFS feed (tables: {sorted(counts)})")
        os.replace(part, final)                       # never leave a half-written zip
    return counts


# ------------------------------------------------------------------- area filter
def _rows(z, name):
    with z.open(name) as f:
        yield from csv.DictReader(io.TextIOWrapper(f, encoding="utf-8", newline=""))


def filter_area(path, bbox):
    """Keep only trips that call at least once inside bbox (lat_min, lon_min,
    lat_max, lon_max). Kept trips stay whole, so through trains still work;
    every other table is pruned to what the kept trips reference."""
    lat0, lon0, lat1, lon1 = bbox
    with zipfile.ZipFile(path) as z:
        names = set(z.namelist())
        inside = set()
        for r in _rows(z, "stops.txt"):
            try:
                if lat0 <= float(r["stop_lat"]) <= lat1 and lon0 <= float(r["stop_lon"]) <= lon1:
                    inside.add(r["stop_id"])
            except (KeyError, ValueError):
                pass
        trips = {r["trip_id"] for r in _rows(z, "stop_times.txt") if r["stop_id"] in inside}
        routes, services, shapes = set(), set(), set()
        for r in _rows(z, "trips.txt"):
            if r["trip_id"] in trips:
                routes.add(r["route_id"]); services.add(r["service_id"])
                if r.get("shape_id"):
                    shapes.add(r["shape_id"])
        stops = {r["stop_id"] for r in _rows(z, "stop_times.txt") if r["trip_id"] in trips}
        stops |= {r["parent_station"] for r in _rows(z, "stops.txt")
                  if r["stop_id"] in stops and r.get("parent_station")}

        keep = {
            "stop_times.txt": lambda r: r["trip_id"] in trips,
            "trips.txt": lambda r: r["trip_id"] in trips,
            "frequencies.txt": lambda r: r["trip_id"] in trips,
            "routes.txt": lambda r: r["route_id"] in routes,
            "calendar.txt": lambda r: r["service_id"] in services,
            "calendar_dates.txt": lambda r: r["service_id"] in services,
            "shapes.txt": lambda r: r["shape_id"] in shapes,
            "stops.txt": lambda r: r["stop_id"] in stops,
            "transfers.txt": lambda r: r["from_stop_id"] in stops and r["to_stop_id"] in stops
                                       and (not r.get("from_trip_id") or r["from_trip_id"] in trips)
                                       and (not r.get("to_trip_id") or r["to_trip_id"] in trips),
        }
        counts = {}
        part = path + ".part"
        with zipfile.ZipFile(part, "w", zipfile.ZIP_DEFLATED) as zout:
            for name in sorted(names):
                with z.open(name) as src, zout.open(name, "w") as dst_raw:
                    if name not in keep:                       # agency.txt etc.: copy as is
                        shutil.copyfileobj(src, dst_raw)
                        continue
                    reader = csv.DictReader(io.TextIOWrapper(src, encoding="utf-8", newline=""))
                    dst = io.TextIOWrapper(dst_raw, encoding="utf-8", newline="")
                    w = csv.DictWriter(dst, fieldnames=reader.fieldnames, lineterminator="\n")
                    w.writeheader()
                    n = 0
                    for r in reader:
                        if keep[name](r):
                            w.writerow(r); n += 1
                    dst.flush(); dst.detach()
                    counts[name] = n
    os.replace(part, path)
    return counts


# -------------------------------------------------------------------------- renfe
def prepare_renfe(out_dir):
    for name, url in RENFE_FEEDS.items():
        print(f"{name}: {url}", flush=True)
        final = os.path.join(out_dir, f"{name}.gtfs.zip")
        counts = fetch_clean(url, final)
        print(f"  cleaned: {counts.get('trips.txt', 0):,} trips, "
              f"{counts.get('stop_times.txt', 0):,} stop_times", flush=True)
        if AREA_BBOX:
            counts = filter_area(final, AREA_BBOX)
            print(f"  {AREA_NAME} only: {counts.get('trips.txt', 0):,} trips, "
                  f"{counts.get('stop_times.txt', 0):,} stop_times, "
                  f"{counts.get('stops.txt', 0):,} stops", flush=True)
        print(f"  -> {final}", flush=True)


# ------------------------------------------------------------------ madrid feeds
def extend_calendar(path, days=EXTEND_DAYS):
    """Re-date every calendar.txt service to run from today for `days` days, keeping
    its weekday pattern, and drop calendar_dates.txt (its exceptions are for the old
    period). For feeds whose published calendar has already expired."""
    start = time.strftime("%Y%m%d")
    end = time.strftime("%Y%m%d", time.localtime(time.time() + days * 86400))
    part = path + ".part"
    with zipfile.ZipFile(path) as zin, zipfile.ZipFile(part, "w", zipfile.ZIP_DEFLATED) as zout:
        for name in zin.namelist():
            if name == "calendar_dates.txt":
                with zin.open(name) as f:
                    header = f.readline()
                zout.writestr(name, header)            # keep the table, empty
                continue
            data = zin.read(name)
            if name == "calendar.txt":
                rows = list(csv.DictReader(io.StringIO(data.decode("utf-8"))))
                out = io.StringIO()
                w = csv.DictWriter(out, fieldnames=list(rows[0]), lineterminator="\n")
                w.writeheader()
                for r in rows:
                    r["start_date"], r["end_date"] = start, end
                    w.writerow(r)
                data = out.getvalue().encode("utf-8")
            zout.writestr(name, data)
    os.replace(part, path)
    return start, end


def prepare_madrid(out_dir):
    """Download EMT + CRTM feeds. Returns [(tag, path, comment)] for config.yml."""
    feeds = []
    for tag, spec in MADRID_FEEDS.items():
        print(f"{tag}: {spec['url']}", flush=True)
        final = os.path.join(out_dir, f"{tag}.gtfs.zip")
        try:
            counts = fetch_clean(spec["url"], final)
            msg = f"{counts.get('trips.txt', 0):,} trips, {counts.get('stop_times.txt', 0):,} stop_times"
            if spec.get("extend_calendar"):
                a, b = extend_calendar(final)
                msg += f"; calendar extended to {a}-{b} (published timetable had expired)"
            print(f"  -> {final}  ({msg})", flush=True)
        except Exception as e:
            if not os.path.exists(final):
                print(f"  FAIL {e}; leaving {tag} out of config.yml", flush=True)
                continue
            print(f"  FAIL {e}; keeping previous version", flush=True)
        comment = "calendar extended: 2025-26 pattern" if spec.get("extend_calendar") else ""
        feeds.append((tag, final, comment))
    return feeds


# ---------------------------------------------------------------------------- nap
def nap_json(path, key, body=None):
    url = f"{NAP_API}{path}"
    headers = {"ApiKey": key, "Accept": "application/json"}
    if body is None:
        return json.loads(http_get(url, headers=headers, timeout=120))
    req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST",
                                 headers={"User-Agent": UA, "Content-Type": "application/json",
                                          **headers})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read())


def _norm(t):
    import unicodedata
    t = unicodedata.normalize("NFKD", t or "").encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", t).strip().lower()


def nap_region_id(key, wanted):
    """Find the NAP region ID of an autonomous community by name."""
    regions = nap_json("/Region", key)
    w = _norm(wanted)
    exact = [r for r in regions if _norm(r.get("nombre")) == w]
    if len(exact) == 1:
        r = exact[0]
    else:
        # e.g. "Madrid" exists as comunidad, provincia and municipio: take the comunidad
        bare = _norm(re.sub(r"(?i)^comunidad( autonoma)? de ", "", wanted))
        cands = [r for r in regions if _norm(r.get("nombre")) in (w, bare)
                 and re.search(r"comunidad|autonom", _norm(r.get("tipoNombre")))]
        if len(cands) != 1:
            near = [(r.get("regionId"), r.get("nombre"), r.get("tipoNombre"))
                    for r in regions if bare in _norm(r.get("nombre"))][:20]
            raise RuntimeError(f"can't pick the NAP region for {wanted!r}; candidates: {near}. "
                               "Set NAP_COMUNIDADES to its regionId in .env")
        r = cands[0]
    print(f"nap: region {r.get('nombre')!r} ({r.get('tipoNombre')}) = {r['regionId']}", flush=True)
    return r["regionId"]


def prepare_nap(out_dir, key):
    """Download the latest GTFS file of every NAP dataset. Returns [(tag, path, name)]."""
    nap_dir = os.path.join(out_dir, "nap")
    os.makedirs(nap_dir, exist_ok=True)

    types = nap_json("/TipoFichero", key)
    gtfs_ids = [t["tipoFicheroId"] for t in types if (t.get("nombre") or "").strip().upper() == "GTFS"]
    if not gtfs_ids:
        raise RuntimeError(f"no 'GTFS' file type on the NAP; types are {[t.get('nombre') for t in types]}")

    body = {"tipoficheros": gtfs_ids}
    if os.environ.get("NAP_COMUNIDADES", "").strip():
        body["comunidades"] = [int(x) for x in os.environ["NAP_COMUNIDADES"].split(",") if x.strip()]
    else:
        body["comunidades"] = [nap_region_id(key, NAP_REGION)]
    print(f"nap: limited to comunidades {body['comunidades']}", flush=True)
    datasets = nap_json("/Fichero/Filter", key, body).get("conjuntosDatoDto") or []
    exclude = {x.strip() for x in os.environ.get("NAP_EXCLUDE", "").split(",") if x.strip()}
    print(f"nap: {len(datasets)} datasets with GTFS files", flush=True)

    ok, failed, keep = [], [], set()
    for ds in sorted(datasets, key=lambda d: d["conjuntoDatoId"]):
        did, name = ds["conjuntoDatoId"], (ds.get("nombre") or "").strip()
        org = ((ds.get("organizacion") or {}).get("nombre") or "")
        ops = " ".join(o.get("nombre") or "" for o in ds.get("operadores") or [])
        if ds.get("isObsolete") or str(did) in exclude or NAP_SKIP_ORGS.search(f"{org} {ops} {name}"):
            continue
        files = [f for f in ds.get("ficherosDto") or []
                 if (f.get("tipoFicheroNombre") or "").strip().upper() == "GTFS"]
        if not files:
            continue
        latest = max(files, key=lambda f: f.get("fechaActualizacion") or "")
        tag = f"nap-{did}"
        final = os.path.join(nap_dir, f"{tag}.gtfs.zip")
        keep.add(os.path.basename(final))
        stamp = final + ".fichero"                    # remembers which file version we hold
        version = f"{latest['ficheroId']}@{latest.get('fechaActualizacion')}"
        if os.path.exists(final) and os.path.exists(stamp) and open(stamp).read() == version:
            ok.append((tag, final, name))
            continue
        try:
            fetch_clean(f"{NAP_API}/Fichero/download/{latest['ficheroId']}", final, {"ApiKey": key})
            open(stamp, "w").write(version)
            ok.append((tag, final, name))
            print(f"  {tag:10} ok   {name}", flush=True)
        except Exception as e:                        # one broken feed must not stop the rest
            failed.append((tag, name, e))
            if os.path.exists(final):                 # keep serving the last good version
                ok.append((tag, final, name))
                print(f"  {tag:10} FAIL {name}: {e} (keeping previous version)", flush=True)
            else:
                print(f"  {tag:10} FAIL {name}: {e}", flush=True)
        time.sleep(0.5)                               # be gentle with the NAP

    # drop feeds that disappeared from the NAP since the last run
    for fn in os.listdir(nap_dir):
        if fn.endswith(".gtfs.zip") and fn not in keep:
            os.remove(os.path.join(nap_dir, fn))
    print(f"nap: {len(ok)} feeds ready, {len(failed)} failed", flush=True)
    return ok


# ---------------------------------------------------------------------------- osm
def prepare_osm(out_dir):
    osm = os.path.join(out_dir, OSM_FILE)
    if os.path.exists(osm) and time.time() - os.path.getmtime(osm) < OSM_MAX_AGE_DAYS * 86400:
        print(f"osm: {osm} is recent, keeping it", flush=True)
        return
    print(f"osm: {OSM_URL} (~80 MB)", flush=True)
    http_get(OSM_URL, osm + ".part")
    os.replace(osm + ".part", osm)
    print(f"  -> {osm}", flush=True)


# ------------------------------------------------------------------------- config
def write_config(datasets):
    base = open(BASE_CONFIG, encoding="utf-8").read()
    if MARKER not in base:
        raise RuntimeError(f"{BASE_CONFIG} lacks the line '{MARKER.strip()}'")
    lines = []
    for tag, path, comment in datasets:
        safe = (comment or "").replace("\n", " ").replace("#", "")
        lines += [f"    {tag}:" + (f"   # {safe}" if safe else ""), f"      path: {path.replace(os.sep, '/')}"]  # POSIX: MOTIS runs on Linux
    text = base.replace(MARKER, "\n".join(lines) if lines else "    # (none)")
    header = f"# GENERATED by prepare_gtfs.py from {BASE_CONFIG}; edit that file instead.\n"
    with open(CONFIG + ".part", "w", encoding="utf-8") as f:
        f.write(header + text)
    os.replace(CONFIG + ".part", CONFIG)
    print(f"config: wrote {CONFIG} ({len(datasets)} generated datasets)", flush=True)


def main():
    out_dir = sys.argv[1] if len(sys.argv) > 1 else "input"
    os.makedirs(out_dir, exist_ok=True)
    prepare_renfe(out_dir)
    madrid_feeds = prepare_madrid(out_dir)
    key = os.environ.get("NAP_API_KEY", "").strip()
    if key:
        nap_feeds = prepare_nap(out_dir, key)
    else:
        print("nap: NAP_API_KEY not set, skipping the National Access Point", flush=True)
        nap_feeds = []
    prepare_osm(out_dir)
    write_config(madrid_feeds + nap_feeds)


if __name__ == "__main__":
    main()
