from sqlalchemy import text
from database import SessionLocal

STEP_M = 150.0    # sample a point every 150 m along each route
BUCKET_M = 700.0  # keep one transfer point per pair per 700 m of route
MAX_WALK_M = 250.0

db = SessionLocal()

db.execute(text("""
    CREATE TABLE IF NOT EXISTS route_transfers (
        id SERIAL PRIMARY KEY,
        route_a VARCHAR(20) NOT NULL,
        frac_a DOUBLE PRECISION NOT NULL,
        route_b VARCHAR(20) NOT NULL,
        frac_b DOUBLE PRECISION NOT NULL,
        walk_m DOUBLE PRECISION NOT NULL
    )
"""))
db.execute(text("CREATE INDEX IF NOT EXISTS route_transfers_a_idx ON route_transfers (route_a)"))
db.execute(text("TRUNCATE route_transfers"))

db.execute(text("""
    INSERT INTO route_transfers (route_a, frac_a, route_b, frac_b, walk_m)
    WITH r AS (
        SELECT route_id, geom::geometry AS g, ST_Length(geom) AS len_m
        FROM routes WHERE status = 'active' AND geom IS NOT NULL
    ),
    samples AS (
        SELECT a.route_id AS a_id, a.len_m AS a_len,
               LEAST(1.0, (gs.i * :step) / a.len_m) AS fa,
               ST_LineInterpolatePoint(a.g, LEAST(1.0, (gs.i * :step) / a.len_m)) AS pt
        FROM r a
        CROSS JOIN LATERAL generate_series(0, CEIL(a.len_m / :step)::int) AS gs(i)
    ),
    hits AS (
        SELECT s.a_id, s.fa, b.route_id AS b_id,
               FLOOR(s.fa * s.a_len / :bucket) AS bk,
               ST_LineLocatePoint(b.g, s.pt) AS fb,
               ST_Distance(s.pt::geography, ST_ClosestPoint(b.g, s.pt)::geography) AS d
        FROM samples s
        JOIN r b ON b.route_id <> s.a_id AND ST_DWithin(b.g, s.pt, :deg)
    )
    SELECT DISTINCT ON (a_id, b_id, bk) a_id, fa, b_id, fb, d
    FROM hits
    WHERE d <= :maxd
    ORDER BY a_id, b_id, bk, d
"""), {"step": STEP_M, "bucket": BUCKET_M, "maxd": MAX_WALK_M, "deg": MAX_WALK_M / 110000.0})
db.commit()

n = db.execute(text("SELECT count(*) FROM route_transfers")).scalar()
r = db.execute(text("SELECT count(DISTINCT route_a) FROM route_transfers")).scalar()
print(f"Saved {n} transfer points covering {r} routes.")
db.close()