import requests
from sqlalchemy import text
from database import SessionLocal  # use whatever your database.py exports

OSRM = "https://router.project-osrm.org/route/v1/driving/{coords}?overview=full&geometries=geojson"

db = SessionLocal()
route_ids = [r[0] for r in db.execute(text("SELECT route_id FROM routes"))]

for rid in route_ids:
    stops = db.execute(text("""
        SELECT ST_X(l.location::geometry) lng, ST_Y(l.location::geometry) lat
        FROM route_landmarks rl JOIN landmarks l USING (landmark_id)
        WHERE rl.route_id = :rid ORDER BY rl.stop_order
    """), {"rid": rid}).all()
    if len(stops) < 2:
        continue

    coords = ";".join(f"{lng},{lat}" for lng, lat in stops)
    data = requests.get(OSRM.format(coords=coords), timeout=30).json()
    line = data["routes"][0]["geometry"]  # GeoJSON LineString

    db.execute(text("""
        UPDATE routes
        SET geom = ST_SetSRID(ST_GeomFromGeoJSON(:g), 4326)::geography
        WHERE route_id = :rid
    """), {"g": __import__("json").dumps(line), "rid": rid})
    print("done", rid, len(line["coordinates"]), "points")

db.commit()