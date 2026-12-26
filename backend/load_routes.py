import json
import math
import time
from pathlib import Path

import requests
from sqlalchemy import text
from database import SessionLocal

HERE = Path(__file__).parent
CURATED = HERE / "route_data" / "routes.json"
DRAFT = HERE / "route_data" / "routes_draft.json"
CACHE = HERE / "route_data" / "geocache.json"
OSRM = "https://router.project-osrm.org/route/v1/driving/{coords}?overview=full&geometries=geojson"
NOMINATIM = "https://nominatim.openstreetmap.org/search"
HEADERS = {"User-Agent": "JeepGo-internship-demo/1.0 (siobhanleonor13@gmail.com)"}
MAX_WAYPOINTS = 12

cache = json.loads(CACHE.read_text()) if CACHE.exists() else {}


def geocode(name):
    """Returns [lat, lng], or None if OpenStreetMap does not know the place."""
    if name in cache:
        return cache[name]
    params = {
        "q": f"{name}, Cebu, Philippines", "format": "json", "limit": 1,
        "countrycodes": "ph", "viewbox": "123.70,10.55,124.10,10.05", "bounded": 1,
    }
    res = requests.get(NOMINATIM, params=params, headers=HEADERS, timeout=30).json()
    time.sleep(1.1)  # Nominatim allows 1 request per second
    cache[name] = [float(res[0]["lat"]), float(res[0]["lon"])] if res else None
    CACHE.write_text(json.dumps(cache, indent=2, ensure_ascii=False))
    return cache[name]


def meters(a, b):  # a, b are [lng, lat]
    dx = (b[0] - a[0]) * 111320 * math.cos(math.radians(a[1]))
    dy = (b[1] - a[1]) * 110540
    return math.hypot(dx, dy)


def show(label, p):
    print(f"    {label[:42]:<42} {p[0]:.5f}, {p[1]:.5f}")


def resolve_waypoints(wps):  # hand-picked: every one must resolve
    pts = []
    for w in wps:
        if isinstance(w, list):
            p, label = w, "(given)"
        else:
            p, label = geocode(w), w
            if not p:
                raise RuntimeError(f"'{w}' not found. Replace it with [lat, lng].")
        show(label, p)
        pts.append(p)
    return pts


def drop_outliers(items):
    """Remove stops that sit far off the path between their neighbours (usually a wrong geocode)."""
    while len(items) > 3:
        worst, worst_excess = None, 0
        for i in range(len(items)):
            q = items[i][1][::-1]
            if 0 < i < len(items) - 1:
                a, b = items[i - 1][1][::-1], items[i + 1][1][::-1]
                excess = meters(a, q) + meters(q, b) - meters(a, b)
                bad = excess > max(3000, meters(a, b))
            else:
                nb = items[1 if i == 0 else -2][1][::-1]
                excess = meters(q, nb)
                bad = excess > 8000
            if bad and excess > worst_excess:
                worst, worst_excess = i, excess
        if worst is None:
            break
        print(f"    dropped outlier: {items[worst][0]}")
        items.pop(worst)
    return items


def resolve_stops(stops):  # scraped: thin out, skip names that are not found
    n = len(stops)
    idxs = list(range(n)) if n <= MAX_WAYPOINTS else \
        sorted({round(i * (n - 1) / (MAX_WAYPOINTS - 1)) for i in range(MAX_WAYPOINTS)})
    items, used = [], set()
    for k in idxs:
        for cand in (k, k + 1, k - 1, k + 2, k - 2):
            if 0 <= cand < n and cand not in used:
                p = geocode(stops[cand])
                if p:
                    used.add(cand)
                    if not items or meters(items[-1][1][::-1], p[::-1]) > 150:  # skip near-duplicates
                        items.append((stops[cand], p))
                    break
    items = drop_outliers(items)
    for label, p in items:
        show(label, p)
    return [p for _, p in items]


def despur(coords, gap=25, window=80):
    """Cut out detours that leave the road and come back to nearly the same spot."""
    out, i, n = [], 0, len(coords)
    while i < n:
        out.append(coords[i])
        nxt = i + 1
        for j in range(min(n - 1, i + window), i + 2, -1):
            if meters(coords[i], coords[j]) < gap:
                nxt = j
                break
        i = nxt
    return out


def line_for(route):
    """Returns (geojson line, needs_review)."""
    if route.get("line"):  # hand-traced [[lat, lng], ...]
        return {"type": "LineString", "coordinates": [[lng, lat] for lat, lng in route["line"]]}, False
    trusted = bool(route.get("waypoints"))  # hand-picked waypoints are never hidden
    pts = resolve_waypoints(route["waypoints"]) if trusted else resolve_stops(route["stops"])
    if len(pts) < 2:
        raise RuntimeError("fewer than 2 places could be located")
    coords = ";".join(f"{lng},{lat}" for lat, lng in pts)
    res = requests.get(OSRM.format(coords=coords), timeout=60).json()
    if res.get("code") != "Ok":
        raise RuntimeError(f"OSRM failed: {res.get('code')}")
    line = despur(res["routes"][0]["geometry"]["coordinates"])

    road = sum(meters(line[i], line[i + 1]) for i in range(len(line) - 1))
    air = sum(meters(pts[i][::-1], pts[i + 1][::-1]) for i in range(len(pts) - 1))
    ratio = road / air if air else 0
    suspicious = (ratio > 1.8 or road > 40000) and not trusted
    print(f"    road {road/1000:.1f} km vs straight {air/1000:.1f} km  (ratio {ratio:.2f})"
          + ("   <-- NEEDS REVIEW, hidden from search" if suspicious else ""))
    return {"type": "LineString", "coordinates": line}, suspicious


curated = json.loads(CURATED.read_text())
drafts = json.loads(DRAFT.read_text()) if DRAFT.exists() else []
curated_ids = {r["route_id"] for r in curated}
routes = curated + [d for d in drafts if d["route_id"] not in curated_ids]

db = SessionLocal()
failed, review = [], []
for route in routes:
    rid = route["route_id"]
    print(f"\n{rid}  {route['route_name']}")
    try:
        geom, needs_review = line_for(route)
        db.execute(
            text("""
                INSERT INTO routes (route_id, route_name, first_trip_time, last_trip_time,
                                    base_fare, per_km_rate, status, geom)
                VALUES (:id, :name, :first, :last, :base, :per, :status,
                        ST_SetSRID(ST_GeomFromGeoJSON(:g), 4326)::geography)
                ON CONFLICT (route_id) DO UPDATE SET
                    route_name = EXCLUDED.route_name,
                    first_trip_time = EXCLUDED.first_trip_time,
                    last_trip_time = EXCLUDED.last_trip_time,
                    base_fare = EXCLUDED.base_fare,
                    per_km_rate = EXCLUDED.per_km_rate,
                    status = EXCLUDED.status,
                    geom = EXCLUDED.geom
            """),
            {
                "id": rid, "name": route["route_name"][:100],
                "first": route.get("first_trip", "05:00"), "last": route.get("last_trip", "21:00"),
                "base": route.get("base_fare", 13), "per": route.get("per_km_rate", 1.8),
                "status": "review" if needs_review else "active",
                "g": json.dumps(geom),
            },
        )
        db.commit()
        if needs_review:
            review.append(rid)
        print(f"  -> saved, {len(geom['coordinates'])} points" + (" (status: review)" if needs_review else ""))
    except Exception as e:
        db.rollback()
        failed.append(rid)
        print(f"  !! FAILED: {e}")
    time.sleep(0.5)

db.close()
print("\nFailed routes:", failed or "none")
print("Hidden for review:", review or "none")