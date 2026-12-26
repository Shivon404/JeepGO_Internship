const KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_KEY;

export const RIDE_MIN_PER_KM = 5;   // our baseline jeepney speed, about 12 km/h
const TTL_MS = 5 * 60 * 1000;       // reuse an answer for 5 minutes
const cache = new Map();

const wp = (p, via) => ({
  location: { latLng: { latitude: p[0], longitude: p[1] } },
  ...(via ? { via: true } : {}),    // via = pass through this point, do not stop
});

// Evenly spaced points along the leg, so Google follows the same road the jeepney does
function pickInner(coords, n) {
  const out = [];
  for (let i = 1; i <= n; i++) out.push(coords[Math.round((i * (coords.length - 1)) / (n + 1))]);
  return out;
}

const seconds = (s) => parseInt(String(s || '0').replace('s', ''), 10) || 0;

// How much slower (or faster) than free-flow is this stretch of road right now?
export async function legTraffic(coords) {
  if (!coords || coords.length < 2) return null;
  const first = coords[0];
  const last = coords[coords.length - 1];
  const metres = Math.hypot((last[0] - first[0]) * 110540, (last[1] - first[1]) * 111320);
  if (metres < 200) return null; // too short to be worth a request

  const key = [first, coords[Math.floor(coords.length / 2)], last]
    .map((p) => p.map((n) => n.toFixed(4)).join(',')).join('|');
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;

  let value = null;
  try {
    const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': KEY,
        'X-Goog-FieldMask': 'routes.duration,routes.staticDuration,routes.distanceMeters',
      },
      body: JSON.stringify({
        origin: wp(first),
        destination: wp(last),
        intermediates: pickInner(coords, 8).map((p) => wp(p, true)),
        travelMode: 'DRIVE',
        routingPreference: 'TRAFFIC_AWARE', // duration now vs staticDuration with no traffic
      }),
    });
    if (!res.ok) throw new Error(`Routes API returned ${res.status}`);
    const data = await res.json();
    const r = data.routes?.[0];
    const duration = seconds(r?.duration);
    const staticDuration = seconds(r?.staticDuration);
    if (duration && staticDuration) {
      value = { duration, staticDuration, factor: Math.min(3, Math.max(0.7, duration / staticDuration)) };
    }
  } catch (e) {
    console.warn('Live traffic unavailable:', e.message);
  }
  cache.set(key, { at: Date.now(), value });
  return value;
}

const levelOf = (f) => (f < 1.15 ? 'Light' : f < 1.4 ? 'Moderate' : 'Heavy');

// Combine every leg of a trip: extra minutes from traffic and an overall traffic level
export async function tripTraffic(legs) {
  const results = await Promise.all(legs.map((l) => legTraffic(l.coords)));
  let extra = 0, dur = 0, stat = 0, got = 0;
  results.forEach((r, i) => {
    if (!r) return;
    got += 1;
    const baseline = (legs[i].km || 0) * RIDE_MIN_PER_KM;  // our normal riding time for this leg
    extra += baseline * (r.factor - 1);                    // scaled by how congested the road is
    dur += r.duration;
    stat += r.staticDuration;
  });
  if (!got || !stat) return null;
  const factor = dur / stat;
  return { factor, extraMin: Math.round(extra), level: levelOf(factor) };
}