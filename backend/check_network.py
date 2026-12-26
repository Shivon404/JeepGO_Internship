from collections import defaultdict
from sqlalchemy import text
from database import SessionLocal

db = SessionLocal()
routes = [r[0] for r in db.execute(text("SELECT route_id FROM routes WHERE status = 'active' AND geom IS NOT NULL"))]
parent = {r: r for r in routes}


def find(x):
    while parent[x] != x:
        parent[x] = parent[parent[x]]
        x = parent[x]
    return x


for a, b in db.execute(text("SELECT DISTINCT route_a, route_b FROM route_transfers")):
    if a in parent and b in parent:
        parent[find(a)] = find(b)

groups = defaultdict(list)
for r in routes:
    groups[find(r)].append(r)
for i, g in enumerate(sorted(groups.values(), key=len, reverse=True), 1):
    print(f"Group {i} ({len(g)} routes): {', '.join(sorted(g))}")
db.close()