/* ------------------------------------------------------------------ */
/* Route helpers: geocoding (Photon / OSM), routing (OSRM), geometry   */
/* ------------------------------------------------------------------ */

// Swap these URLs when you move to your own / paid routing backend.
const PHOTON_URL = "https://photon.komoot.io";
const OSRM_URL = "https://router.project-osrm.org";

// Search bias: Bali + Nusa islands (minLon,minLat,maxLon,maxLat)
const BALI_BBOX = "114.3,-9.2,115.9,-8.0";
const BALI_CENTER = { lat: -8.7235, lon: 115.1889 };

export async function searchPlaces(query, signal) {
  const url = new URL(`${PHOTON_URL}/api/`);
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "7");
  url.searchParams.set("lat", BALI_CENTER.lat);
  url.searchParams.set("lon", BALI_CENTER.lon);
  url.searchParams.set("bbox", BALI_BBOX);

  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("Place search failed");
  const json = await res.json();

  const seen = new Set();
  return (json.features || [])
    .map((f) => {
      const p = f.properties || {};
      const [lng, lat] = f.geometry.coordinates;
      const label =
        p.name ||
        [p.street, p.housenumber].filter(Boolean).join(" ") ||
        p.city ||
        p.county;
      if (!label) return null;
      const sub = [
        p.name && p.street ? p.street : null,
        p.district,
        p.city || p.county,
        p.state,
      ]
        .filter(Boolean)
        .join(", ");
      return { label, sub, lng, lat };
    })
    .filter((p) => {
      if (!p) return false;
      const key = `${p.label}|${p.lng.toFixed(3)}|${p.lat.toFixed(3)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export async function reverseGeocode(lng, lat) {
  try {
    const res = await fetch(`${PHOTON_URL}/reverse?lon=${lng}&lat=${lat}`);
    if (!res.ok) return null;
    const json = await res.json();
    const p = json.features?.[0]?.properties;
    if (!p) return null;
    return (
      p.name ||
      [p.street, p.housenumber].filter(Boolean).join(" ") ||
      p.district ||
      null
    );
  } catch {
    return null;
  }
}

/* ---------------------------- Routing ---------------------------- */

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function stepText(step) {
  const { type, modifier, exit } = step.maneuver || {};
  const road = step.name ? ` onto ${step.name}` : "";
  const mod = modifier ? modifier : "";
  switch (type) {
    case "depart":
      return step.name ? `Start on ${step.name}` : "Start";
    case "arrive":
      return "Arrive at your destination";
    case "turn":
      return mod === "uturn" ? `Make a U-turn${road}` : `Turn ${mod}${road}`;
    case "roundabout":
    case "rotary":
    case "roundabout turn":
      return `At the roundabout${exit ? `, take exit ${exit}` : ""}${road}`;
    case "merge":
      return `Merge ${mod}${road}`;
    case "fork":
      return `Keep ${mod}${road}`;
    case "end of road":
      return `At the end of the road, turn ${mod}${road}`;
    case "on ramp":
    case "off ramp":
      return `Take the ramp${road}`;
    default:
      return cap(`continue${step.name ? ` on ${step.name}` : ""}`);
  }
}

export async function getRoutes(from, to, signal) {
  const coords = `${from.lng},${from.lat};${to.lng},${to.lat}`;
  const url =
    `${OSRM_URL}/route/v1/driving/${coords}` +
    `?alternatives=true&overview=full&geometries=geojson&steps=true`;

  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("Routing service is unavailable right now.");
  const json = await res.json();
  if (json.code !== "Ok" || !json.routes?.length)
    throw new Error("No driving route found between these two points.");

  return json.routes.map((r) => {
    const rawSteps = r.legs.flatMap((l) => l.steps);
    const via = rawSteps
      .filter((s) => s.name)
      .sort((a, b) => b.distance - a.distance)[0]?.name;
    return {
      distance: r.distance,
      duration: r.duration,
      geometry: r.geometry,
      via: via || "",
      steps: rawSteps.map((s) => ({
        text: stepText(s),
        distance: s.distance,
      })),
    };
  });
}

/* --------------------------- Formatting --------------------------- */

export const fmtDist = (m) =>
  m < 1000
    ? `${Math.max(10, Math.round(m / 10) * 10)} m`
    : `${(m / 1000).toFixed(1)} km`;

export const fmtDur = (s) => {
  const m = Math.max(1, Math.round(s / 60));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
};

/* ------------------- Incidents that touch a route ------------------- */

const flatCoords = (geom) => {
  if (!geom) return [];
  switch (geom.type) {
    case "Point":
      return [geom.coordinates];
    case "LineString":
    case "MultiPoint":
      return geom.coordinates;
    case "MultiLineString":
    case "Polygon":
      return geom.coordinates.flat();
    case "MultiPolygon":
      return geom.coordinates.flat(2);
    default:
      return [];
  }
};

function distToPolyline(px, py, pts) {
  let best = Infinity;
  let idx = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    let t = l2 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    if (d < best) {
      best = d;
      idx = i;
    }
  }
  return { d: best, idx };
}

/**
 * Returns active incidents (point OR affected-road geometry) within
 * `threshold` meters of the route, ordered in travel direction.
 */
export function incidentsAlongRoute(
  routeCoords,
  incidents = [],
  roads = [],
  threshold = 100,
) {
  if (!routeCoords?.length) return [];
  const lat0 = routeCoords[0][1];
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const ky = 110574;
  const toXY = ([lng, lat]) => [lng * kx, lat * ky];
  const line = routeCoords.map(toXY);

  const roadsById = new Map();
  roads.forEach((r) => {
    const id = r.properties?.incident_id;
    if (!roadsById.has(id)) roadsById.set(id, []);
    roadsById.get(id).push(...flatCoords(r.geometry));
  });

  const hits = [];
  incidents.forEach((feature) => {
    const p = feature.properties;
    if (["resolved", "expired"].includes(p.verification_status)) return;
    const candidates = [
      ...flatCoords(feature.geometry),
      ...(roadsById.get(p.id) || []),
    ];
    let best = Infinity;
    let order = 0;
    candidates.forEach((c) => {
      const [x, y] = toXY(c);
      const { d, idx } = distToPolyline(x, y, line);
      if (d < best) {
        best = d;
        order = idx;
      }
    });
    if (best <= threshold) hits.push({ feature, meters: best, order });
  });

  return hits.sort((a, b) => a.order - b.order);
}
