import json
import heapq
import math
import os
import re
import hmac
import uuid
import hashlib
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Header
from sqlalchemy.exc import IntegrityError
try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

from sqlalchemy.exc import ProgrammingError
from fastapi import FastAPI, Depends, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, List
from sqlalchemy.orm import Session
from sqlalchemy import text
from database import get_db

app = FastAPI(
    title="JeepGo API",
    description="Backend routing and fare engine for JeepGo transit app.",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Root endpoint
@app.get("/")
def read_root():
    return {"message": "Welcome to the JeepGo API! Backend is running successfully 🛺"}

# 1. Live Database Endpoint for Routes
@app.get("/api/routes")
def get_routes(db: Session = Depends(get_db)):
    """Fetch all active jeepney routes from PostgreSQL."""
    query = text("SELECT route_id, route_name, first_trip_time, last_trip_time, base_fare, per_km_rate, status FROM routes WHERE status = 'active';")
    result = db.execute(query).mappings().all()
    return {"routes": [dict(row) for row in result]}

# 2. Live Database Endpoint for Stops/Landmarks
@app.get("/api/stops")
def get_stops(db: Session = Depends(get_db)):
    """Fetch all landmarks/stops with their PostGIS spatial coordinates."""
    query = text("""
        SELECT 
            landmark_id AS stop_id, 
            landmark_name, 
            category, 
            ST_X(location::geometry) AS longitude, 
            ST_Y(location::geometry) AS latitude, 
            is_popular 
        FROM landmarks;
    """)
    result = db.execute(query).mappings().all()
    return {"stops": [dict(row) for row in result]}

# 2.1. Endpoint: Ordered Stops for a Specific Route
@app.get("/api/routes/{route_id}/stops")
def get_route_stops(route_id: str, db: Session = Depends(get_db)):
    """Fetch ordered stops and spatial coordinates for a specific route."""
    query = text("""
        SELECT 
            r.route_id,
            r.route_name,
            rl.stop_order,
            l.landmark_id AS stop_id,
            l.landmark_name,
            ST_X(l.location::geometry) AS longitude,
            ST_Y(l.location::geometry) AS latitude,
            rl.distance_from_origin
        FROM route_landmarks rl
        JOIN routes r ON rl.route_id = r.route_id
        JOIN landmarks l ON rl.landmark_id = l.landmark_id
        WHERE r.route_id = :rid
        ORDER BY rl.stop_order ASC;
    """)
    result = db.execute(query, {"rid": route_id}).mappings().all()
    
    if not result:
        raise HTTPException(status_code=404, detail=f"Route '{route_id}' not found or has no stops.")
        
    return {"route_id": route_id, "stops": [dict(row) for row in result]}

# 3. Fare Calculation Request Schema
class FareRequest(BaseModel):
    base_fare: float
    per_km_rate: float
    distance_km: float
    discount_type: Optional[str] = "none"  # 'none', 'student', 'senior', 'pwd'

# 4. Fare Calculator Endpoint
@app.post("/api/fare-calc")
def calculate_fare(data: FareRequest):
    """
    Calculates total fare based on distance and applies a 20% discount 
    for students, seniors, and PWDs if applicable.
    """
    try:
        raw_fare = data.base_fare + (data.per_km_rate * data.distance_km)
        final_fare = raw_fare
        discount_applied = 0.0

        if data.discount_type in ["student", "senior", "pwd"]:
            discount_applied = raw_fare * 0.20
            final_fare = raw_fare - discount_applied

        return {
            "distance_km": data.distance_km,
            "discount_type": data.discount_type,
            "raw_fare": round(raw_fare, 2),
            "discount_amount": round(discount_applied, 2),
            "final_fare": round(final_fare, 2)
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

# 5. Direct Route Search Endpoint (PostGIS Nearest Stop Query)
@app.get("/api/routes/direct")
def search_direct_routes(
    start_lat: float = Query(...),
    start_lng: float = Query(...),
    dest_lat: float = Query(...),
    dest_lng: float = Query(...),
    radius_meters: float = Query(500.0),
    db: Session = Depends(get_db),
):
    """Routes whose line passes near BOTH points. Returns just the part of the line the user rides."""
    query = text("""
        WITH pts AS (
            SELECT ST_SetSRID(ST_MakePoint(:s_lng, :s_lat), 4326) AS s,
                   ST_SetSRID(ST_MakePoint(:d_lng, :d_lat), 4326) AS d
        ),
        cand AS (
            SELECT r.route_id, r.route_name, r.base_fare, r.per_km_rate,
                   r.geom::geometry AS g, p.s, p.d,
                   ST_LineLocatePoint(r.geom::geometry, p.s) AS fs,
                   ST_LineLocatePoint(r.geom::geometry, p.d) AS fd
            FROM routes r, pts p
            WHERE r.status = 'active' AND r.geom IS NOT NULL
              AND ST_DWithin(r.geom, p.s::geography, :radius)
              AND ST_DWithin(r.geom, p.d::geography, :radius)
        ),
        leg AS (
            SELECT c.*,
                   ST_LineSubstring(c.g, LEAST(c.fs, c.fd), GREATEST(c.fs, c.fd)) AS ride,
                   ST_Distance(c.g::geography, c.s::geography) AS walk_start_m,
                   ST_Distance(c.g::geography, c.d::geography) AS walk_end_m
            FROM cand c
            WHERE c.fs <> c.fd
        )
        SELECT route_id, route_name, base_fare, per_km_rate,
               (fd > fs) AS forward,
               ROUND(walk_start_m::numeric) AS walk_start_m,
               ROUND(walk_end_m::numeric) AS walk_end_m,
               ROUND((ST_Length(ride::geography) / 1000)::numeric, 2) AS distance_km,
               ST_AsGeoJSON(ride) AS geojson
        FROM leg
        WHERE ST_Length(ride::geography) > 300
        ORDER BY (walk_start_m + walk_end_m) / 80.0 + ST_Length(ride::geography) / 1000.0 * 5
        LIMIT 10;
    """)
    params = {"s_lat": start_lat, "s_lng": start_lng, "d_lat": dest_lat, "d_lng": dest_lng, "radius": radius_meters}
    rows = db.execute(query, params).mappings().all()

    out = []
    for row in rows:
        d = dict(row)
        gj = json.loads(d.pop("geojson"))
        if gj.get("type") != "LineString":
            continue
        d["coords"] = [[p[1], p[0]] for p in gj["coordinates"]]  # Leaflet/Google want [lat, lng]
        out.append(d)
    return {"direct_routes": out}

@app.get("/api/routes/transfer")
def search_transfer_routes(
    start_lat: float = Query(...),
    start_lng: float = Query(...),
    dest_lat: float = Query(...),
    dest_lng: float = Query(...),
    radius_meters: float = Query(600.0),
    transfer_meters: float = Query(250.0),
    max_results: int = Query(6),
    db: Session = Depends(get_db),
):
    """Two-ride trips: route A near the start, route B near the destination, lines that meet in between."""
    query = text("""
        WITH pts AS (
            SELECT ST_SetSRID(ST_MakePoint(:s_lng, :s_lat), 4326) AS s,
                   ST_SetSRID(ST_MakePoint(:d_lng, :d_lat), 4326) AS d
        ),
        near_s AS (
            SELECT r.route_id, r.route_name, r.base_fare, r.per_km_rate,
                   r.geom::geometry AS g, ST_Length(r.geom) / 1000.0 AS len_km,
                   ST_LineLocatePoint(r.geom::geometry, p.s) AS f_s,
                   ST_Distance(r.geom, p.s::geography) AS walk_start_m
            FROM routes r, pts p
            WHERE r.status = 'active' AND r.geom IS NOT NULL
              AND ST_DWithin(r.geom, p.s::geography, :radius)
        ),
        near_d AS (
            SELECT r.route_id, r.route_name, r.base_fare, r.per_km_rate,
                   r.geom::geometry AS g, ST_Length(r.geom) / 1000.0 AS len_km,
                   ST_LineLocatePoint(r.geom::geometry, p.d) AS f_d,
                   ST_Distance(r.geom, p.d::geography) AS walk_end_m
            FROM routes r, pts p
            WHERE r.status = 'active' AND r.geom IS NOT NULL
              AND ST_DWithin(r.geom, p.d::geography, :radius)
        ),
        pairs AS (
            SELECT a.route_id AS a_id, a.route_name AS a_name, a.base_fare AS a_base, a.per_km_rate AS a_per,
                   a.g AS a_g, a.len_km AS a_len, a.f_s, a.walk_start_m,
                   b.route_id AS b_id, b.route_name AS b_name, b.base_fare AS b_base, b.per_km_rate AS b_per,
                   b.g AS b_g, b.len_km AS b_len, b.f_d, b.walk_end_m,
                   LEAST(600, GREATEST(50, CEIL(a.len_km * 1000 / 75.0)::int)) AS n
            FROM near_s a
            JOIN near_d b ON a.route_id <> b.route_id
            WHERE ST_DWithin(a.g, b.g, :xfer_deg)
        ),
        cand AS (
            SELECT p.*, gs.i::float8 / p.n AS f_t,
                   ST_LineInterpolatePoint(p.a_g, gs.i::float8 / p.n) AS t_a
            FROM pairs p
            CROSS JOIN LATERAL generate_series(0, p.n) AS gs(i)
        ),
        scored AS (
            SELECT c.*, ST_LineLocatePoint(c.b_g, c.t_a) AS f_b
            FROM cand c
            WHERE ST_DWithin(c.t_a, c.b_g, :xfer_deg)
        ),
        scored2 AS (
            SELECT s.*,
                   ABS(s.f_t - s.f_s) * s.a_len AS ride_a_km,
                   ABS(s.f_d - s.f_b) * s.b_len AS ride_b_km,
                   ST_Distance(s.t_a::geography, ST_LineInterpolatePoint(s.b_g, s.f_b)::geography) AS xfer_walk_m
            FROM scored s
        ),
        best AS (
            SELECT DISTINCT ON (a_id, b_id) *
            FROM scored2
            WHERE ride_a_km > 0.2 AND ride_b_km > 0.2
            ORDER BY a_id, b_id, (ride_a_km + ride_b_km) * 5 + xfer_walk_m / 80.0
        )
        SELECT a_id, a_name, a_base, a_per, b_id, b_name, b_base, b_per,
               walk_start_m, walk_end_m, xfer_walk_m, ride_a_km, ride_b_km,
               ST_AsGeoJSON(ST_LineSubstring(a_g, LEAST(f_s, f_t), GREATEST(f_s, f_t))) AS a_line,
               ST_AsGeoJSON(ST_LineSubstring(b_g, LEAST(f_b, f_d), GREATEST(f_b, f_d))) AS b_line,
               ST_Y(t_a) AS t_lat, ST_X(t_a) AS t_lng,
               ST_Y(ST_LineInterpolatePoint(a_g, f_s)) AS board_lat,
               ST_X(ST_LineInterpolatePoint(a_g, f_s)) AS board_lng,
               ST_Y(ST_LineInterpolatePoint(b_g, f_b)) AS b_lat,
               ST_X(ST_LineInterpolatePoint(b_g, f_b)) AS b_lng,
               ST_Y(ST_LineInterpolatePoint(b_g, f_d)) AS alight_lat,
               ST_X(ST_LineInterpolatePoint(b_g, f_d)) AS alight_lng
        FROM best
        ORDER BY (ride_a_km + ride_b_km) * 5 + (walk_start_m + walk_end_m + xfer_walk_m) / 80.0
        LIMIT :max_results;
    """)
    params = {
        "s_lat": start_lat, "s_lng": start_lng, "d_lat": dest_lat, "d_lng": dest_lng,
        "radius": radius_meters, "xfer_deg": transfer_meters / 110000.0, "max_results": max_results,
    }
    rows = db.execute(query, params).mappings().all()

    def line(gj):
        g = json.loads(gj)
        return [[p[1], p[0]] for p in g["coordinates"]] if g.get("type") == "LineString" else None

    out = []
    for r in rows:
        a_coords, b_coords = line(r["a_line"]), line(r["b_line"])
        if not a_coords or not b_coords:
            continue
        out.append({
            "walk_start_m": float(r["walk_start_m"]),
            "walk_end_m": float(r["walk_end_m"]),
            "transfer_walk_m": float(r["xfer_walk_m"]),
            "transfer": {"lat": r["t_lat"], "lng": r["t_lng"]},
            "legs": [
                {"route_id": r["a_id"], "route_name": r["a_name"],
                 "base_fare": float(r["a_base"]), "per_km_rate": float(r["a_per"]),
                 "distance_km": round(r["ride_a_km"], 2), "coords": a_coords,
                 "board": {"lat": r["board_lat"], "lng": r["board_lng"]},
                 "alight": {"lat": r["t_lat"], "lng": r["t_lng"]}},
                {"route_id": r["b_id"], "route_name": r["b_name"],
                 "base_fare": float(r["b_base"]), "per_km_rate": float(r["b_per"]),
                 "distance_km": round(r["ride_b_km"], 2), "coords": b_coords,
                 "board": {"lat": r["b_lat"], "lng": r["b_lng"]},
                 "alight": {"lat": r["alight_lat"], "lng": r["alight_lng"]}},
            ],
        })
    return {"itineraries": out}

# ==========================================
# GRAPH-BASED MULTI-RIDE PLANNER ENDPOINT
# ==========================================

RIDE_MIN_PER_KM = 5.0   # about 12 km/h average in city traffic
WALK_M_PER_MIN = 80.0
WAIT_MIN = 5.0          # waiting for each jeepney
MIN_RIDE_KM = 0.2       # ignore pointless hops
MAX_POPS = 150000
_graph = None

def haversine_m(a, b):  # a, b are (lat, lng)
    R = 6371000.0
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dl = math.radians(b[1] - a[1])
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))

def load_graph(db):
    global _graph
    try:
        routes = {}
        for r in db.execute(text("""
            SELECT route_id, route_name, base_fare, per_km_rate, ST_Length(geom) / 1000.0 AS len_km
            FROM routes WHERE status = 'active' AND geom IS NOT NULL
        """)).mappings():
            routes[r["route_id"]] = {"name": r["route_name"], "base": float(r["base_fare"]),
                                     "per": float(r["per_km_rate"]), "len": float(r["len_km"])}
        fracs = {rid: set() for rid in routes}
        xfers = {}
        for t in db.execute(text(
                "SELECT route_a, frac_a, route_b, frac_b, walk_m FROM route_transfers")).mappings():
            a, b = t["route_a"], t["route_b"]
            if a not in routes or b not in routes:
                continue
            fa, fb = round(t["frac_a"], 5), round(t["frac_b"], 5)
            fracs[a].add(fa)
            fracs[b].add(fb)
            xfers.setdefault((a, fa), []).append((b, fb, float(t["walk_m"])))
    except ProgrammingError:
        db.rollback()
        raise HTTPException(500, "route_transfers table is missing. Run: python build_transfers.py")
    _graph = {"routes": routes, "fracs": fracs, "xfers": xfers}
    return _graph

def access_points(db, lat, lng, radius):
    rows = db.execute(text("""
        SELECT r.route_id,
               ST_LineLocatePoint(r.geom::geometry, p.pt) AS f,
               ST_Distance(r.geom, p.pt::geography) AS walk_m
        FROM routes r, (SELECT ST_SetSRID(ST_MakePoint(:lng, :lat), 4326) AS pt) p
        WHERE r.status = 'active' AND r.geom IS NOT NULL
          AND ST_DWithin(r.geom, p.pt::geography, :radius)
    """), {"lat": lat, "lng": lng, "radius": radius}).mappings().all()
    return {r["route_id"]: (float(r["f"]), float(r["walk_m"])) for r in rows}

def nearest_route(db, lat, lng):
    row = db.execute(text("""
        SELECT route_id, ST_Distance(geom, p.pt::geography) AS d,
               ST_Y(ST_ClosestPoint(geom::geometry, p.pt)) AS lat,
               ST_X(ST_ClosestPoint(geom::geometry, p.pt)) AS lng
        FROM routes, (SELECT ST_SetSRID(ST_MakePoint(:lng, :lat), 4326) AS pt) p
        WHERE status = 'active' AND geom IS NOT NULL
        ORDER BY d LIMIT 1
    """), {"lat": lat, "lng": lng}).mappings().first()
    if not row:
        return None
    return {"route_id": row["route_id"], "walk_m": round(float(row["d"])),
            "lat": row["lat"], "lng": row["lng"]}

def plan_search(g, start_acc, dest_acc, max_transfers, max_results):
    """Best-first search over (route, position) nodes. Returns [(minutes, legs)], legs = ((route, f_on, f_off), ...)."""
    routes, xfers = g["routes"], g["xfers"]
    r5 = lambda x: round(x, 5)
    nodes = {}
    for rid, fr in g["fracs"].items():
        s = set(fr)
        if rid in start_acc:
            s.add(r5(start_acc[rid][0]))
        if rid in dest_acc:
            s.add(r5(dest_acc[rid][0]))
        nodes[rid] = sorted(s)
    index = {rid: {f: i for i, f in enumerate(lst)} for rid, lst in nodes.items()}
    heap, counter = [], 0
    def push(cost, rid, i, board_f, done, fin=0):
        nonlocal counter
        counter += 1
        heapq.heappush(heap, (cost, counter, rid, i, board_f, done, fin))
    for rid, (f, walk_m) in start_acc.items():
        if rid in nodes:
            f5 = r5(f)
            push(walk_m / WALK_M_PER_MIN + WAIT_MIN, rid, index[rid][f5], f5, ())
    best_at, seen = {}, {}
    results, limit, pops = [], None, 0
    while heap and pops < MAX_POPS and len(results) < max_results * 4:
        cost, _, rid, i, board_f, done, fin = heapq.heappop(heap)
        pops += 1
        if fin:
            if limit is None:
                limit = cost * 1.8 + 15
            results.append((cost, done))
            continue
        if limit is not None and cost > limit:
            break
        key = (rid, i)
        if key in best_at and cost > best_at[key] * 1.35 + 8:
            continue
        best_at.setdefault(key, cost)
        seq = tuple(d[0] for d in done) + (rid,)
        skey = (rid, i, seq)
        if skey in seen:
            continue
        seen[skey] = cost
        f_here = nodes[rid][i]
        length = routes[rid]["len"]
        rode_enough = abs(f_here - board_f) * length >= MIN_RIDE_KM
        # reached the destination on this route
        if rid in dest_acc and f_here == r5(dest_acc[rid][0]) and rode_enough:
            push(cost + dest_acc[rid][1] / WALK_M_PER_MIN, rid, i, board_f,
                 done + ((rid, board_f, f_here),), fin=1)
        # keep riding to the neighbouring nodes
        for j in (i - 1, i + 1):
            if 0 <= j < len(nodes[rid]):
                step = abs(nodes[rid][j] - f_here) * length * RIDE_MIN_PER_KM
                push(cost + step, rid, j, board_f, done)
        # get off and walk to another route
        if len(seq) - 1 < max_transfers and rode_enough:
            for b, fb, walk_m in xfers.get((rid, f_here), ()):
                if b in seq or b not in index or fb not in index[b]:
                    continue
                push(cost + walk_m / WALK_M_PER_MIN + WAIT_MIN, b, index[b][fb], fb,
                     done + ((rid, board_f, f_here),))
    # one itinerary per route sequence, then drop trips that contain a shorter trip's routes
    uniq, seqs = [], []
    for cost, done in results:
        seq = tuple(d[0] for d in done)
        if seq not in seqs:
            seqs.append(seq)
            uniq.append((cost, done))
    kept = []
    for cost, done in uniq:
        s = set(d[0] for d in done)
        if not any(set(o) < s for o in seqs if set(o) != s):
            kept.append((cost, done))
    return kept[:max_results]

@app.get("/api/routes/plan")
def plan_trip(
    start_lat: float = Query(...),
    start_lng: float = Query(...),
    dest_lat: float = Query(...),
    dest_lng: float = Query(...),
    max_transfers: int = Query(3, ge=0, le=4),
    max_results: int = Query(6, ge=1, le=12),
    reload: bool = Query(False),
    debug: bool = Query(False),
    db: Session = Depends(get_db),
):
    """Direct and multi-ride trips (up to max_transfers + 1 jeepneys), with walking pieces between rides."""
    g = load_graph(db) if (reload or _graph is None) else _graph
    routes = g["routes"]
    found = []
    s_acc, d_acc = {}, {}
    radius = 600.0
    for radius in (600.0, 1200.0):
        s_acc = {k: v for k, v in access_points(db, start_lat, start_lng, radius).items() if k in routes}
        d_acc = {k: v for k, v in access_points(db, dest_lat, dest_lng, radius).items() if k in routes}
        if s_acc and d_acc:
            found = plan_search(g, s_acc, d_acc, max_transfers, max_results)
        if found:
            break
    dbg = None
    if debug:
        def hidden_near(lat, lng):
            rows = db.execute(text("""
                SELECT route_id, ST_Distance(geom, p.pt::geography) AS d
                FROM routes, (SELECT ST_SetSRID(ST_MakePoint(:lng, :lat), 4326) AS pt) p
                WHERE status <> 'active' AND geom IS NOT NULL AND ST_DWithin(geom, p.pt::geography, 1200)
            """), {"lat": lat, "lng": lng}).mappings().all()
            return {r["route_id"]: round(r["d"]) for r in rows}
        dbg = {
            "active_routes_loaded": len(routes),
            "radius_last_tried": radius,
            "start_routes_m": {k: round(v[1]) for k, v in s_acc.items()},
            "dest_routes_m": {k: round(v[1]) for k, v in d_acc.items()},
            "hidden_near_start_m": hidden_near(start_lat, start_lng),
            "hidden_near_dest_m": hidden_near(dest_lat, dest_lng),
        }
    start_pt = {"lat": start_lat, "lng": start_lng}
    dest_pt = {"lat": dest_lat, "lng": dest_lng}
    leg_sql = text("""
        SELECT ST_AsGeoJSON(ST_LineSubstring(g, :lo, :hi)) AS line,
               ST_Y(ST_LineInterpolatePoint(g, :f_on)) AS on_lat, ST_X(ST_LineInterpolatePoint(g, :f_on)) AS on_lng,
               ST_Y(ST_LineInterpolatePoint(g, :f_off)) AS off_lat, ST_X(ST_LineInterpolatePoint(g, :f_off)) AS off_lng
        FROM (SELECT geom::geometry AS g FROM routes WHERE route_id = :rid) x
    """)
    itineraries = []
    for cost, done in found:
        legs = []
        for rid, f_on, f_off in done:
            row = db.execute(leg_sql, {"rid": rid, "lo": min(f_on, f_off), "hi": max(f_on, f_off),
                                       "f_on": f_on, "f_off": f_off}).mappings().first()
            gj = json.loads(row["line"])
            if gj.get("type") != "LineString":
                legs = []
                break
            coords = [[p[1], p[0]] for p in gj["coordinates"]]
            if f_on > f_off:
                coords.reverse()
            legs.append({
                "route_id": rid, "route_name": routes[rid]["name"],
                "base_fare": routes[rid]["base"], "per_km_rate": routes[rid]["per"],
                "distance_km": round(abs(f_off - f_on) * routes[rid]["len"], 2),
                "coords": coords,
                "board": {"lat": row["on_lat"], "lng": row["on_lng"]},
                "alight": {"lat": row["off_lat"], "lng": row["off_lng"]},
            })
        if not legs:
            continue
        pts = [start_pt] + [p for l in legs for p in (l["board"], l["alight"])] + [dest_pt]
        walks = []
        for k in range(0, len(pts), 2):
            a, b = pts[k], pts[k + 1]
            walks.append({"from": a, "to": b,
                          "meters": round(haversine_m((a["lat"], a["lng"]), (b["lat"], b["lng"])))})
        itineraries.append({
            "minutes": round(cost, 1),
            "transfers": len(legs) - 1,
            "walk_total_m": sum(w["meters"] for w in walks),
            "legs": legs,
            "walks": walks,
        })
    fallback = None
    if not itineraries:
        direct_m = haversine_m((start_lat, start_lng), (dest_lat, dest_lng))
        fallback = {
            "near_start": nearest_route(db, start_lat, start_lng),
            "near_dest": nearest_route(db, dest_lat, dest_lng),
            "walk_direct_m": round(direct_m * 1.3),  # rough allowance for streets not being straight
        }
    return {"itineraries": itineraries, "fallback": fallback, "debug": dbg}

@app.get("/api/routes/{route_id}/geometry")
def get_route_geometry(
    route_id: str,
    board_order: Optional[int] = None,
    alight_order: Optional[int] = None,
    db: Session = Depends(get_db),
):
    if board_order is not None and alight_order is not None:
        lo, hi = sorted((board_order, alight_order))
        query = text("""
            WITH pts AS (
                SELECT l.location::geometry AS g, rl.stop_order
                FROM route_landmarks rl
                JOIN landmarks l ON l.landmark_id = rl.landmark_id
                WHERE rl.route_id = :rid AND rl.stop_order BETWEEN :lo AND :hi
            ),
            full_line AS (SELECT geom::geometry AS g FROM routes WHERE route_id = :rid),
            frac AS (
                SELECT MIN(ST_LineLocatePoint(f.g, p.g)) AS a,
                       MAX(ST_LineLocatePoint(f.g, p.g)) AS b
                FROM full_line f, pts p
            )
            SELECT ST_AsGeoJSON(ST_LineSubstring(f.g, frac.a, frac.b)) AS geojson
            FROM full_line f, frac;
        """)
        result = db.execute(query, {"rid": route_id, "lo": lo, "hi": hi}).mappings().first()
    else:
        result = db.execute(
            text("SELECT ST_AsGeoJSON(geom::geometry) AS geojson FROM routes WHERE route_id = :rid"),
            {"rid": route_id},
        ).mappings().first()

    if not result or not result["geojson"]:
        raise HTTPException(404, f"Geometry for route '{route_id}' not found.")

    import json
    geo = json.loads(result["geojson"])
    return {"route_id": route_id, "coords": [[p[1], p[0]] for p in geo["coordinates"]]}

@app.get("/api/routes-geojson")
def routes_geojson(status: Optional[str] = None, db: Session = Depends(get_db)):
    sql = "SELECT route_id, route_name, status, ST_AsGeoJSON(geom::geometry) AS g FROM routes WHERE geom IS NOT NULL"
    params = {}
    if status:
        sql += " AND status = :s"
        params["s"] = status
    feats = [{"type": "Feature",
              "properties": {"route_id": r["route_id"], "name": r["route_name"], "status": r["status"]},
              "geometry": json.loads(r["g"])}
             for r in db.execute(text(sql), params).mappings()]
    return {"type": "FeatureCollection", "features": feats}


@app.get("/api/terminals")
def list_terminals(radius_meters: float = Query(250.0), db: Session = Depends(get_db)):
    """Main jeepney terminals, with the active routes whose line passes through each one."""
    rows = db.execute(text("""
        SELECT t.terminal_id, t.name, t.area,
               ST_Y(t.location::geometry) AS lat, ST_X(t.location::geometry) AS lng,
               COALESCE(
                 json_agg(json_build_object(
                   'route_id', r.route_id,
                   'route_name', r.route_name,
                   'terminus', (ST_DWithin(ST_StartPoint(r.geom::geometry)::geography, t.location, 400)
                             OR ST_DWithin(ST_EndPoint(r.geom::geometry)::geography, t.location, 400))
                 ) ORDER BY r.route_id) FILTER (WHERE r.route_id IS NOT NULL),
                 '[]'::json
               ) AS routes
        FROM terminals t
        LEFT JOIN routes r ON r.status = 'active' AND r.geom IS NOT NULL
                          AND ST_DWithin(r.geom, t.location, :radius)
        GROUP BY t.terminal_id
        ORDER BY t.name
    """), {"radius": radius_meters}).mappings().all()
    return {"terminals": [dict(r) for r in rows]}


def raw_lines(g):
    """Flatten a GeoJSON geometry into a list of lines ([lng, lat] points). A route clipped by a circle can come back in pieces."""
    t = g.get("type")
    if t == "LineString":
        return [g["coordinates"]]
    if t == "MultiLineString":
        return list(g["coordinates"])
    if t == "GeometryCollection":
        out = []
        for sub in g.get("geometries", []):
            out.extend(raw_lines(sub))
        return out
    return []


@app.get("/api/routes/nearby")
def routes_near_pin(
    lat: float = Query(...),
    lng: float = Query(...),
    radius_meters: float = Query(500.0, ge=50, le=3000),
    db: Session = Depends(get_db),
):
    """Every active route whose line passes within radius_meters of a dropped pin, clipped to the circle."""
    rows = db.execute(text("""
        SELECT r.route_id, r.route_name, r.base_fare,
               ST_Distance(r.geom, p.pt) AS dist_m,
               ST_AsGeoJSON(ST_Intersection(r.geom::geometry, ST_Buffer(p.pt, :radius)::geometry)) AS clip
        FROM routes r,
             (SELECT ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography AS pt) p
        WHERE r.status = 'active' AND r.geom IS NOT NULL
          AND ST_DWithin(r.geom, p.pt, :radius)
        ORDER BY dist_m
        LIMIT 40
    """), {"lat": lat, "lng": lng, "radius": radius_meters}).mappings().all()

    routes = []
    for r in rows:
        lines = []
        if r["clip"]:
            for part in raw_lines(json.loads(r["clip"])):
                if len(part) > 1:
                    lines.append([[p[1], p[0]] for p in part])  # the map wants [lat, lng]
        routes.append({
            "route_id": r["route_id"],
            "route_name": r["route_name"],
            "base_fare": float(r["base_fare"]),
            "distance_m": round(float(r["dist_m"])),
            "lines": lines,
        })
    return {"routes": routes, "radius_meters": radius_meters}



    # ---------------- Accounts and saved trips ----------------

JWT_SECRET = os.getenv("JWT_SECRET")
if not JWT_SECRET:
    print("WARNING: JWT_SECRET is not set in backend/.env. Using an insecure development default.")
    JWT_SECRET = "dev-only-insecure-secret-change-me"

PBKDF2_ROUNDS = 600_000
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def hash_password(password: str) -> str:
    """Salted PBKDF2 hash. The password itself is never stored."""
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, PBKDF2_ROUNDS)
    return f"pbkdf2${PBKDF2_ROUNDS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, rounds, salt_hex, digest_hex = stored.split("$")
        digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt_hex), int(rounds))
        return hmac.compare_digest(digest.hex(), digest_hex)  # constant-time comparison
    except Exception:
        return False


# Used when the email doesn't exist, so a wrong email and a wrong password take the same time to answer
DUMMY_HASH = hash_password("not-a-real-password")


def make_token(user_id: str) -> str:
    payload = {"sub": user_id, "exp": datetime.now(timezone.utc) + timedelta(days=7)}
    return jwt.encode(payload, JWT_SECRET, algorithm="HS256")


def public_user(row) -> dict:
    return {"id": str(row["user_id"]), "email": row["email"],
            "full_name": row["full_name"], "discount_type": row["discount_type"]}


def current_user(authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    """Reads 'Authorization: Bearer <token>', checks the signature and expiry, and loads the user."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Please log in.")
    try:
        payload = jwt.decode(authorization.split(" ", 1)[1], JWT_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(401, "Your session expired. Please log in again.")
    row = db.execute(
        text("SELECT user_id, email, full_name, discount_type FROM users WHERE user_id = :u"),
        {"u": payload.get("sub")},
    ).mappings().first()
    if not row:
        raise HTTPException(401, "Please log in again.")
    return {**public_user(row), "id": str(row["user_id"])}


class SignupBody(BaseModel):
    full_name: str
    email: str
    password: str


class LoginBody(BaseModel):
    email: str
    password: str


class PlaceBody(BaseModel):
    name: str
    lat: float
    lng: float


class BookmarkBody(BaseModel):
    start: PlaceBody
    dest: PlaceBody
    label: Optional[str] = None


@app.post("/api/auth/signup")
def signup(body: SignupBody, db: Session = Depends(get_db)):
    name = body.full_name.strip()[:100]
    email = body.email.strip().lower()
    if len(name) < 2:
        raise HTTPException(400, "Please enter your name.")
    if not EMAIL_RE.match(email) or len(email) > 255:
        raise HTTPException(400, "Please enter a valid email address.")
    if len(body.password) < 8:
        raise HTTPException(400, "Password must be at least 8 characters.")
    if db.execute(text("SELECT 1 FROM users WHERE lower(email) = :e"), {"e": email}).first():
        raise HTTPException(409, "An account with this email already exists. Try logging in.")
    try:
        row = db.execute(text("""
            INSERT INTO users (email, full_name, password_hash)
            VALUES (:e, :n, :p)
            RETURNING user_id, email, full_name, discount_type
        """), {"e": email, "n": name, "p": hash_password(body.password)}).mappings().first()
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "An account with this email already exists. Try logging in.")
    return {"token": make_token(str(row["user_id"])), "user": public_user(row)}


@app.post("/api/auth/login")
def login(body: LoginBody, db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    row = db.execute(text("""
        SELECT user_id, email, full_name, discount_type, password_hash
        FROM users WHERE lower(email) = :e
    """), {"e": email}).mappings().first()
    stored = row["password_hash"] if row and row["password_hash"] else DUMMY_HASH
    ok = verify_password(body.password, stored)
    if not row or not row["password_hash"] or not ok:
        # One message for both cases, so it doesn't reveal which emails have accounts
        raise HTTPException(401, "Incorrect email or password.")
    return {"token": make_token(str(row["user_id"])), "user": public_user(row)}


@app.get("/api/auth/me")
def me(user=Depends(current_user)):
    return {"user": user}


@app.post("/api/bookmarks")
def add_bookmark(body: BookmarkBody, user=Depends(current_user), db: Session = Depends(get_db)):
    for p in (body.start, body.dest):
        if not (-90 <= p.lat <= 90 and -180 <= p.lng <= 180) or not p.name.strip():
            raise HTTPException(400, "That trip has an invalid place.")
    count = db.execute(text("SELECT count(*) FROM saved_trips WHERE user_id = :u"), {"u": user["id"]}).scalar()
    if count >= 100:
        raise HTTPException(400, "You have reached the limit of 100 saved trips.")
    label = (body.label or f"{body.start.name} → {body.dest.name}").strip()[:100]
    row = db.execute(text("""
        INSERT INTO saved_trips (user_id, label, start_name, start_lat, start_lng, dest_name, dest_lat, dest_lng)
        VALUES (:u, :label, :sn, :sla, :sln, :dn, :dla, :dln)
        ON CONFLICT (user_id, start_lat, start_lng, dest_lat, dest_lng) DO NOTHING
        RETURNING trip_id
    """), {"u": user["id"], "label": label,
           "sn": body.start.name.strip()[:200], "sla": body.start.lat, "sln": body.start.lng,
           "dn": body.dest.name.strip()[:200], "dla": body.dest.lat, "dln": body.dest.lng}).first()
    db.commit()
    return {"saved": row is not None, "already_saved": row is None}


@app.get("/api/bookmarks")
def list_bookmarks(user=Depends(current_user), db: Session = Depends(get_db)):
    rows = db.execute(text("""
        SELECT trip_id, label, start_name, start_lat, start_lng, dest_name, dest_lat, dest_lng
        FROM saved_trips WHERE user_id = :u ORDER BY created_at DESC
    """), {"u": user["id"]}).mappings().all()
    return {"bookmarks": [{
        "id": str(r["trip_id"]), "label": r["label"],
        "start": {"name": r["start_name"], "lat": r["start_lat"], "lng": r["start_lng"]},
        "dest": {"name": r["dest_name"], "lat": r["dest_lat"], "lng": r["dest_lng"]},
    } for r in rows]}


@app.delete("/api/bookmarks/{trip_id}")
def delete_bookmark(trip_id: str, user=Depends(current_user), db: Session = Depends(get_db)):
    try:
        uuid.UUID(trip_id)
    except ValueError:
        raise HTTPException(404, "Bookmark not found.")
    res = db.execute(text("DELETE FROM saved_trips WHERE trip_id = :t AND user_id = :u"),
                     {"t": trip_id, "u": user["id"]})
    db.commit()
    if res.rowcount == 0:
        raise HTTPException(404, "Bookmark not found.")
    return {"deleted": True}