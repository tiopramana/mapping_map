import { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  Activity,
  AlertOctagon,
  CarFront,
  CheckCircle2,
  Construction,
  Database,
  FileWarning,
  Layers,
  LayoutDashboard,
  Map as MapIcon,
  Menu,
  Navigation,
  PanelLeftClose,
  PanelLeftOpen,
  Radar,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Waves,
  X,
  ExternalLink,
} from "lucide-react";
import { loadMapData } from "./api";
import { SEVERITY, TYPES, VERIFICATION, METHOD } from "./data/meta";
import RoutePanel from "./components/RoutePanel";
import { reverseGeocode } from "./hooks/route";

const NAV = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "live-map", label: "Live Map", icon: MapIcon },
  { id: "reports", label: "Incident Reports", icon: FileWarning },
  { id: "sources", label: "Data Sources", icon: Database },
  { id: "monitoring", label: "Monitoring", icon: Activity },
  { id: "settings", label: "Settings", icon: SlidersHorizontal },
];

const NONE = [];

const ago = (iso) => {
  const minutes = Math.max(1, Math.round((Date.now() - new Date(iso)) / 60000));
  return minutes < 60
    ? `${minutes} menit lalu`
    : `${Math.round(minutes / 60)} jam lalu`;
};

const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

/* ------------------------------------------------------------------ */
/* MapLibre + CARTO Positron + OpenStreetMap                           */
/* ------------------------------------------------------------------ */
const INITIAL_VIEW = { center: [115.1889, -8.7235], zoom: 12.2 };

const CARTO_VECTOR_STYLE =
  "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";

const CARTO_RASTER_STYLE = {
  version: 8,
  name: "Positron Clean Light Raster",
  glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
  sources: {
    "carto-positron": {
      type: "raster",
      tiles: [
        "https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}@2x.png",
        "https://b.basemaps.cartocdn.com/light_all/{z}/{x}/{y}@2x.png",
        "https://c.basemaps.cartocdn.com/light_all/{z}/{x}/{y}@2x.png",
      ],
      tileSize: 256,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions" target="_blank">CARTO</a>',
    },
  },
  layers: [
    {
      id: "carto-positron-layer",
      type: "raster",
      source: "carto-positron",
      minzoom: 0,
      maxzoom: 20,
    },
  ],
};

const EMPTY_FC = { type: "FeatureCollection", features: [] };
const isSel = ["boolean", ["get", "is_selected"], false];
const isRes = ["boolean", ["get", "is_resolved"], false];

function setupLayers(map) {
  const addSource = (id, extra = {}) => {
    if (!map.getSource(id))
      map.addSource(id, { type: "geojson", data: EMPTY_FC, ...extra });
  };
  addSource("route-alt-src");
  addSource("route-main-src");
  addSource("impact-polygons-src");
  addSource("uncertainty-zones-src");
  addSource("affected-roads-src");
  addSource("incidents-markers-src", {
    cluster: true,
    clusterMaxZoom: 12,
    clusterRadius: 48,
  });

  const add = (layer) => {
    if (!map.getLayer(layer.id)) map.addLayer(layer);
  };

  /* ---- Route layers (drawn first so incidents stay on top) ---- */
  add({
    id: "route-alt",
    type: "line",
    source: "route-alt-src",
    layout: { "line-join": "round", "line-cap": "round" },
    paint: {
      "line-color": "#94A3B8",
      "line-width": 7,
      "line-opacity": 0.85,
    },
  });
  add({
    id: "route-main-casing",
    type: "line",
    source: "route-main-src",
    layout: { "line-join": "round", "line-cap": "round" },
    paint: { "line-color": "#FFFFFF", "line-width": 11 },
  });
  add({
    id: "route-main",
    type: "line",
    source: "route-main-src",
    layout: { "line-join": "round", "line-cap": "round" },
    paint: { "line-color": "#2563EB", "line-width": 6.5 },
  });

  add({
    id: "impact-polygons-fill",
    type: "fill",
    source: "impact-polygons-src",
    paint: {
      "fill-color": ["get", "color"],
      "fill-opacity": ["case", isRes, 0.08, isSel, 0.28, 0.16],
    },
  });
  add({
    id: "impact-polygons-outline",
    type: "line",
    source: "impact-polygons-src",
    paint: {
      "line-color": ["get", "color"],
      "line-width": ["case", isSel, 2, 1.2],
      "line-opacity": ["case", isRes, 0.3, 0.55],
      "line-dasharray": [3, 2],
    },
  });
  add({
    id: "uncertainty-zones-fill",
    type: "fill",
    source: "uncertainty-zones-src",
    paint: {
      "fill-color": "#F59E0B",
      "fill-opacity": ["case", isSel, 0.22, 0.1],
    },
  });
  add({
    id: "uncertainty-zones-outline",
    type: "line",
    source: "uncertainty-zones-src",
    paint: {
      "line-color": "#D97706",
      "line-width": 1.6,
      "line-dasharray": [4, 3],
      "line-opacity": 0.85,
    },
  });
  add({
    id: "affected-roads-glow",
    type: "line",
    source: "affected-roads-src",
    layout: { "line-join": "round", "line-cap": "round" },
    paint: {
      "line-color": ["get", "color"],
      "line-width": ["case", isSel, 18, 13],
      "line-opacity": ["case", isRes, 0.12, 0.26],
      "line-blur": 4,
    },
  });
  add({
    id: "affected-roads-core",
    type: "line",
    source: "affected-roads-src",
    layout: { "line-join": "round", "line-cap": "round" },
    paint: {
      "line-color": ["get", "color"],
      "line-width": ["case", isSel, 7, 5],
      "line-opacity": ["case", isRes, 0.55, 0.95],
    },
  });
  add({
    id: "clusters",
    type: "circle",
    source: "incidents-markers-src",
    filter: ["has", "point_count"],
    paint: {
      "circle-color": "#0F172A",
      "circle-radius": ["step", ["get", "point_count"], 18, 4, 22, 8, 26],
      "circle-stroke-width": 3,
      "circle-stroke-color": "#FFFFFF",
      "circle-opacity": 0.94,
    },
  });
  add({
    id: "cluster-count",
    type: "symbol",
    source: "incidents-markers-src",
    filter: ["has", "point_count"],
    layout: {
      "text-field": ["get", "point_count_abbreviated"],
      "text-font": ["Open Sans Bold"],
      "text-size": 12,
    },
    paint: { "text-color": "#FFFFFF" },
  });
  add({
    id: "unclustered-halo",
    type: "circle",
    source: "incidents-markers-src",
    filter: ["!", ["has", "point_count"]],
    paint: {
      "circle-radius": ["case", isSel, 17, 13],
      "circle-color": ["get", "color"],
      "circle-opacity": ["case", isSel, 0.3, 0.16],
    },
  });
  add({
    id: "unclustered-point",
    type: "circle",
    source: "incidents-markers-src",
    filter: ["!", ["has", "point_count"]],
    paint: {
      "circle-radius": ["case", isSel, 10, 8],
      "circle-color": ["get", "color"],
      "circle-stroke-width": 2.5,
      "circle-stroke-color": "#FFFFFF",
    },
  });
}

const LAYER_GROUPS = {
  roads: ["affected-roads-glow", "affected-roads-core"],
  impacts: ["impact-polygons-fill", "impact-polygons-outline"],
  uncertainty: ["uncertainty-zones-fill", "uncertainty-zones-outline"],
  markers: [
    "clusters",
    "cluster-count",
    "unclustered-halo",
    "unclustered-point",
  ],
};

const LAYER_ITEMS = [
  {
    key: "roads",
    label: "Affected Road Segments",
    swatch: (
      <span className="w-3.5 h-1.5 rounded-full bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.6)]" />
    ),
  },
  {
    key: "impacts",
    label: "Impact Corridors (Polygons)",
    swatch: (
      <span className="w-3.5 h-3 rounded bg-red-500/25 border border-red-500/60" />
    ),
  },
  {
    key: "uncertainty",
    label: "Uncertainty Zones",
    swatch: (
      <span className="w-3.5 h-3 rounded-full bg-amber-400/20 border border-dashed border-amber-600" />
    ),
  },
  {
    key: "markers",
    label: "Clustered Markers",
    swatch: (
      <span className="w-3.5 h-3.5 rounded-full bg-slate-900 text-white text-[8px] flex items-center justify-center font-bold">
        3
      </span>
    ),
  },
];

export default function App() {
  const mapEl = useRef(null);
  const mapRef = useRef(null);
  const pickModeRef = useRef(null);
  const onMapPickRef = useRef(() => {});
  const onSelectRouteRef = useRef(() => {});

  const [mapReady, setMapReady] = useState(false);
  const [styleVersion, setStyleVersion] = useState(0);
  const [data, setData] = useState(null);
  const [nav, setNav] = useState("live-map");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [panel, setPanel] = useState("feed"); // "feed" | "route"
  const [layerOpen, setLayerOpen] = useState(
    () => typeof window === "undefined" || window.innerWidth >= 640,
  );
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState("all");
  const [severity, setSeverity] = useState("all");
  const [timeRange, setTimeRange] = useState("24h");
  const [layers, setLayers] = useState({
    roads: true,
    impacts: true,
    uncertainty: true,
    markers: true,
  });

  // Route search state
  const [routeState, setRouteState] = useState({
    from: null,
    to: null,
    routes: [],
    active: 0,
  });
  const [pickMode, setPickMode] = useState(null); // "from" | "to" | null

  useEffect(() => {
    loadMapData().then(setData);
  }, []);

  const filtered = useMemo(() => {
    if (!data) return [];
    const maxAge = timeRange === "all" ? null : parseInt(timeRange) * 3600000;
    const cutoff = maxAge ? Date.now() - maxAge : null;
    return data.incidents.features.filter((feature) => {
      const p = feature.properties;
      const haystack =
        `${p.title} ${p.road_name} ${p.description}`.toLowerCase();
      return (
        (!search || haystack.includes(search.toLowerCase())) &&
        (category === "all" || p.incident_type === category) &&
        (status === "all" || p.verification_status === status) &&
        (severity === "all" || p.severity === severity) &&
        (!cutoff || new Date(p.last_seen_at).getTime() >= cutoff)
      );
    });
  }, [data, search, category, status, severity, timeRange]);

  const openDetail = (id) => {
    setSelectedId(id);
    setDetailOpen(true);
  };

  /* ---- Route: pick a point on the map ---- */
  const handleMapPick = async (which, { lng, lat }) => {
    setPickMode(null);
    setPanel("route");
    setLeftCollapsed(false);
    setRouteState((s) => ({
      ...s,
      [which]: { label: "Dropped pin", sub: "", lng, lat },
    }));
    const label = await reverseGeocode(lng, lat);
    if (!label) return;
    setRouteState((s) =>
      s[which]?.lng === lng && s[which]?.lat === lat
        ? { ...s, [which]: { ...s[which], label } }
        : s,
    );
  };

  pickModeRef.current = pickMode;
  onMapPickRef.current = handleMapPick;
  onSelectRouteRef.current = (index) =>
    setRouteState((s) => ({ ...s, active: index }));

  const fitRoute = (coords) => {
    const map = mapRef.current;
    if (!map || !coords?.length) return;
    const bounds = coords.reduce(
      (b, c) => b.extend(c),
      new maplibregl.LngLatBounds(coords[0], coords[0]),
    );
    const wide = window.innerWidth >= 640;
    map.fitBounds(bounds, {
      padding: {
        top: 90,
        bottom: 90,
        left: wide && !leftCollapsed ? 380 : 50,
        right: wide && detailOpen ? 440 : 60,
      },
      maxZoom: 16,
      duration: 800,
    });
  };

  /* ---- Create the MapLibre map (re-created whenever Live Map mounts) ---- */
  useEffect(() => {
    if (nav !== "live-map" || !mapEl.current) return;
    let fellBack = false;

    const map = new maplibregl.Map({
      container: mapEl.current,
      style: CARTO_VECTOR_STYLE,
      center: INITIAL_VIEW.center,
      zoom: INITIAL_VIEW.zoom,
      minZoom: 9.5,
      maxZoom: 18,
      attributionControl: false,
    });

    map.addControl(
      new maplibregl.AttributionControl({
        compact: false,
        customAttribution:
          "© OpenStreetMap contributors · Traffic Intelligence Engine",
      }),
      "bottom-left",
    );
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: true }),
      "top-right",
    );

    const popup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 12,
    });

    map.on("error", (e) => {
      const msg = String(e?.error?.message || "").toLowerCase();
      if (!fellBack && msg.includes("fetch")) {
        fellBack = true;
        map.setStyle(CARTO_RASTER_STYLE);
      }
    });

    map.on("style.load", () => {
      setupLayers(map);
      setMapReady(true);
      setStyleVersion((v) => v + 1);
    });

    // Plain map click -> set route point while in "pick" mode
    map.on("click", (e) => {
      if (pickModeRef.current)
        onMapPickRef.current(pickModeRef.current, e.lngLat);
    });

    map.on("click", "clusters", async (e) => {
      if (pickModeRef.current) return;
      const f = map.queryRenderedFeatures(e.point, { layers: ["clusters"] })[0];
      if (!f) return;
      try {
        const zoom = await map
          .getSource("incidents-markers-src")
          .getClusterExpansionZoom(f.properties.cluster_id);
        map.easeTo({
          center: f.geometry.coordinates,
          zoom: Math.min(zoom + 0.8, 15),
        });
      } catch {
        /* ignore */
      }
    });
    map.on("mouseenter", "clusters", () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", "clusters", () => {
      map.getCanvas().style.cursor = "";
    });

    // Click an alternative route to make it the active one
    map.on("click", "route-alt", (e) => {
      if (pickModeRef.current) return;
      const i = e.features?.[0]?.properties?.index;
      if (i !== undefined) onSelectRouteRef.current(Number(i));
    });
    map.on("mouseenter", "route-alt", () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", "route-alt", () => {
      map.getCanvas().style.cursor = "";
    });

    [
      "unclustered-point",
      "affected-roads-core",
      "impact-polygons-fill",
      "uncertainty-zones-fill",
    ].forEach((layerId) => {
      map.on("click", layerId, (e) => {
        if (pickModeRef.current) return;
        const id = e.features?.[0]?.properties?.id;
        if (id) openDetail(id);
      });
      map.on("mouseenter", layerId, (e) => {
        if (pickModeRef.current) return;
        map.getCanvas().style.cursor = "pointer";
        const p = e.features?.[0]?.properties;
        if (!p) return;
        popup
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="max-width:230px;font-family:Inter,sans-serif">
              <div style="display:flex;align-items:center;gap:6px">
                <span style="width:8px;height:8px;border-radius:9999px;background:${esc(p.color)}"></span>
                <span style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#64748b">${esc(p.category_label)}</span>
              </div>
              <div style="font-size:12px;font-weight:700;color:#0f172a;margin-top:2px">${esc(p.road_name)}</div>
              <div style="font-size:11px;color:#475569">${esc(p.title)}</div>
              <div style="font-size:10px;color:#94a3b8;margin-top:2px">Klik untuk melihat detail</div>
            </div>`,
          )
          .addTo(map);
      });
      map.on("mouseleave", layerId, () => {
        map.getCanvas().style.cursor = "";
        popup.remove();
      });
    });

    mapRef.current = map;
    return () => {
      popup.remove();
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, [nav]);

  /* ---- Push GeoJSON ke source MapLibre ---- */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !data || !map.getSource("incidents-markers-src"))
      return;

    const byId = new Map(filtered.map((f) => [f.properties.id, f.properties]));
    const decorate = (feature, incidentId) => {
      const inc = byId.get(incidentId);
      if (!inc) return null;
      const resolved = ["resolved", "expired"].includes(
        inc.verification_status,
      );
      return {
        type: "Feature",
        geometry: feature.geometry,
        properties: {
          ...feature.properties,
          id: incidentId,
          title: inc.title,
          road_name: inc.road_name,
          category_label: TYPES[inc.incident_type] || inc.incident_type,
          color: resolved
            ? "#64748B"
            : SEVERITY[inc.severity]?.color || "#ef4444",
          is_resolved: resolved,
          is_selected: incidentId === selectedId,
        },
      };
    };
    const collect = (features, idKey) => ({
      type: "FeatureCollection",
      features: features
        .map((f) => decorate(f, f.properties[idKey]))
        .filter(Boolean),
    });

    const impacts = collect(data.impacts.features, "incident_id");
    map.getSource("incidents-markers-src").setData(collect(filtered, "id"));
    map
      .getSource("affected-roads-src")
      .setData(collect(data.roads.features, "incident_id"));
    map.getSource("impact-polygons-src").setData(impacts);
    map.getSource("uncertainty-zones-src").setData(impacts);
  }, [data, filtered, selectedId, mapReady, styleVersion]);

  /* ---- Push route lines ---- */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.getSource("route-main-src")) return;
    const { routes, active } = routeState;
    const feat = (r, index) => ({
      type: "Feature",
      properties: { index },
      geometry: r.geometry,
    });
    map.getSource("route-main-src").setData(
      routes[active]
        ? {
            type: "FeatureCollection",
            features: [feat(routes[active], active)],
          }
        : EMPTY_FC,
    );
    map.getSource("route-alt-src").setData({
      type: "FeatureCollection",
      features: routes.map(feat).filter((_, i) => i !== active),
    });
  }, [routeState.routes, routeState.active, mapReady, styleVersion]);

  /* ---- Route start / destination pins ---- */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const markers = [];
    const pin = (point, text, color) => {
      const el = document.createElement("div");
      el.textContent = text;
      el.style.cssText = `width:26px;height:26px;border-radius:9999px;background:${color};color:#fff;font:700 12px Inter,sans-serif;display:flex;align-items:center;justify-content:center;border:3px solid #fff;box-shadow:0 2px 8px rgba(15,23,42,.4)`;
      markers.push(
        new maplibregl.Marker({ element: el })
          .setLngLat([point.lng, point.lat])
          .addTo(map),
      );
    };
    if (routeState.from) pin(routeState.from, "A", "#16a34a");
    if (routeState.to) pin(routeState.to, "B", "#dc2626");
    return () => markers.forEach((m) => m.remove());
  }, [routeState.from, routeState.to, mapReady]);

  /* ---- Toggle visibilitas layer ---- */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    Object.entries(LAYER_GROUPS).forEach(([key, ids]) => {
      ids.forEach((id) => {
        if (map.getLayer(id))
          map.setLayoutProperty(
            id,
            "visibility",
            layers[key] ? "visible" : "none",
          );
      });
    });
  }, [layers, mapReady, styleVersion]);

  // Esc cancels map-pick mode
  useEffect(() => {
    if (!pickMode) return;
    const onKey = (e) => e.key === "Escape" && setPickMode(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pickMode]);

  const selectedFeature = data?.incidents.features.find(
    (feature) => feature.properties.id === selectedId,
  );
  const selectedRoad = data?.roads.features.find(
    (feature) => feature.properties.incident_id === selectedId,
  );

  const activeCount = filtered.filter(
    (feature) =>
      !["resolved", "expired"].includes(feature.properties.verification_status),
  ).length;

  const jumpToIncident = (feature) => {
    setNav("live-map");
    openDetail(feature.properties.id);
    const [lng, lat] = feature.geometry.coordinates;
    setTimeout(
      () =>
        mapRef.current?.flyTo({
          center: [lng, lat],
          zoom: 14,
          speed: 1.35,
          essential: true,
        }),
      400,
    );
  };

  return (
    <div className="h-screen flex flex-col bg-slate-50 text-slate-900">
      <header className="h-16 shrink-0 z-50 px-3 sm:px-5 bg-white/95 backdrop-blur border-b border-slate-200 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shadow-sm shrink-0">
            <Radar className="w-5 h-5 text-sky-400" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-[15px] font-bold tracking-tight truncate">
              Traffic Intelligence
            </h1>
            <div className="flex items-center gap-2 text-[11px] text-slate-500 font-medium">
              <span className="inline-flex items-center gap-1.5 text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-full">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping"></span>
                  <span className="relative rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                {data?.live
                  ? "Live Feed · Backend connected"
                  : "Live Feed · Demo data"}
              </span>
              <span className="hidden md:inline text-slate-400">
                South Bali Corridor · OSM Spatial
              </span>
            </div>
          </div>
        </div>

        <nav className="hidden xl:flex items-center gap-1 bg-slate-100/90 p-1 rounded-xl border border-slate-200/80">
          {NAV.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setNav(id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                nav === id
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Icon
                className={`w-3.5 h-3.5 ${nav === id ? "text-blue-600" : ""}`}
              />
              {label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => loadMapData().then(setData)}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Sync Feed
          </button>
          <button
            onClick={() => setMobileMenu((value) => !value)}
            className="xl:hidden p-2 rounded-lg border border-slate-200 bg-white text-slate-700"
            aria-label="Toggle navigation"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {mobileMenu && (
        <div className="xl:hidden bg-white border-b border-slate-200 px-3 py-2.5 z-40 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {NAV.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => {
                setNav(id);
                setMobileMenu(false);
              }}
              className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
                nav === id
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 bg-slate-50 border border-slate-200"
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>
      )}

      <main className="flex-1 relative overflow-hidden">
        {nav === "live-map" ? (
          <section
            className={`absolute inset-0 flex overflow-hidden ${pickMode ? "picking" : ""}`}
          >
            <div
              ref={mapEl}
              className="absolute inset-0 w-full h-full bg-slate-100"
            />

            {/* Banner while picking a point on the map */}
            {pickMode && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 px-4 py-2 rounded-full bg-slate-900 text-white text-xs font-semibold shadow-xl">
                {pickMode === "from"
                  ? "Click the map to set the starting point"
                  : "Click the map to set the destination"}
                <button
                  onClick={() => setPickMode(null)}
                  className="px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25"
                >
                  Cancel
                </button>
              </div>
            )}

            {/* Left panel: incidents feed + directions.
                Hidden (not unmounted) when collapsed so route state survives. */}
            <aside
              className={`absolute top-2 bottom-3 left-3 z-20 w-[calc(100vw-24px)] sm:w-[340px] max-w-[360px] flex-col bg-white/95 backdrop-blur border border-slate-200 rounded-2xl shadow-xl overflow-hidden ${
                leftCollapsed ? "hidden" : "flex"
              }`}
            >
              <div className="px-3 py-2.5 border-b border-slate-200/80 flex items-center justify-between gap-2 bg-white">
                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                  {[
                    ["feed", "Incidents", Activity],
                    ["route", "Directions", Navigation],
                  ].map(([id, label, Icon]) => (
                    <button
                      key={id}
                      onClick={() => setPanel(id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                        panel === id
                          ? "bg-white text-slate-900 shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <Icon
                        className={`w-3.5 h-3.5 ${panel === id ? "text-blue-600" : ""}`}
                      />
                      {label}
                      {id === "feed" && (
                        <span className="text-[10px] px-1.5 rounded-full bg-slate-200 text-slate-700">
                          {filtered.length}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setLeftCollapsed(true)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                  title="Collapse panel"
                >
                  <PanelLeftClose className="w-4 h-4" />
                </button>
              </div>

              {/* ---- Incident feed ---- */}
              {panel === "feed" && (
                <>
                  <div className="p-3 border-b border-slate-200/80 bg-slate-50/80 space-y-2.5">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search road, landmark, or incident..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="text-[11px] font-medium bg-white border border-slate-200 rounded-xl px-2.5 py-1.5"
                      >
                        <option value="all">All Categories</option>
                        {Object.entries(TYPES).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                      <select
                        value={status}
                        onChange={(e) => setStatus(e.target.value)}
                        className="text-[11px] font-medium bg-white border border-slate-200 rounded-xl px-2.5 py-1.5"
                      >
                        <option value="all">All Statuses</option>
                        {Object.entries(VERIFICATION).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 flex-wrap">
                        {["all", "critical", "high", "medium", "low"].map(
                          (value) => (
                            <button
                              key={value}
                              onClick={() => setSeverity(value)}
                              className={`px-2 py-1 rounded-lg text-[10px] font-semibold transition-all ${severity === value ? "bg-slate-900 text-white" : "bg-white border border-slate-200 text-slate-600"}`}
                            >
                              {value === "all" ? "All" : SEVERITY[value].label}
                            </button>
                          ),
                        )}
                      </div>
                      <select
                        value={timeRange}
                        onChange={(e) => setTimeRange(e.target.value)}
                        className="text-[10px] font-medium bg-white border border-slate-200 rounded-lg px-2 py-1 shrink-0"
                      >
                        <option value="all">Any Time</option>
                        <option value="1">Last 1h</option>
                        <option value="6">Last 6h</option>
                        <option value="24">Last 24h</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-2.5 space-y-2 bg-slate-50/40">
                    {[...filtered]
                      .sort(
                        (a, b) =>
                          new Date(b.properties.last_seen_at) -
                          new Date(a.properties.last_seen_at),
                      )
                      .map((feature) => {
                        const p = feature.properties;
                        return (
                          <button
                            key={p.id}
                            onClick={() => jumpToIncident(feature)}
                            className={`w-full text-left bg-white border rounded-xl p-3 hover:shadow-sm transition-all ${
                              p.id === selectedId
                                ? "border-blue-500 ring-2 ring-blue-500/15"
                                : "border-slate-200 hover:border-slate-300"
                            }`}
                          >
                            <div className="flex items-start gap-2.5">
                              <span
                                className="mt-1 w-2.5 h-2.5 rounded-full shrink-0"
                                style={{
                                  background: SEVERITY[p.severity].color,
                                }}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex justify-between gap-2">
                                  <h3 className="text-xs font-bold text-slate-900 truncate">
                                    {p.title}
                                  </h3>
                                  <span className="text-[10px] text-slate-400 shrink-0">
                                    {ago(p.last_seen_at)}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500 mt-1 truncate">
                                  {p.road_name}
                                </p>
                                <div className="mt-2 flex items-center justify-between">
                                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                                    {TYPES[p.incident_type]}
                                  </span>
                                  <span className="text-[10px] text-slate-500">
                                    {Math.round(p.confidence_score * 100)}%
                                    confidence
                                  </span>
                                </div>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    {filtered.length === 0 && (
                      <p className="text-xs text-slate-500 p-3">
                        No incidents match the current filters.
                      </p>
                    )}
                  </div>
                </>
              )}

              {/* ---- Directions (kept mounted so inputs + route survive tab switches) ---- */}
              <div
                className={
                  panel === "route" ? "flex-1 min-h-0 flex flex-col" : "hidden"
                }
              >
                <RoutePanel
                  state={routeState}
                  setState={setRouteState}
                  incidents={data?.incidents.features ?? NONE}
                  roads={data?.roads.features ?? NONE}
                  pickMode={pickMode}
                  setPickMode={setPickMode}
                  onFit={fitRoute}
                  onOpenIncident={jumpToIncident}
                />
              </div>
            </aside>

            {leftCollapsed && (
              <button
                onClick={() => setLeftCollapsed(false)}
                className="absolute top-2 left-3 z-20 flex items-center gap-2 px-3 py-2 rounded-xl bg-white/95 border border-slate-200 shadow-lg text-xs font-semibold"
              >
                <PanelLeftOpen className="w-4 h-4 text-blue-600" /> Open panel
              </button>
            )}

            {/* Map Layers & Legend: full panel when open, small button when closed */}
            <div
              className={`absolute bottom-8 z-20 transition-all duration-300 ${
                detailOpen
                  ? "right-3 sm:right-[424px] max-sm:hidden"
                  : "right-3"
              }`}
            >
              {layerOpen ? (
                <div className="w-64 bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl shadow-xl p-3.5 text-xs">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-3">
                    <span className="flex items-center gap-1.5 font-bold text-slate-800">
                      <Layers className="w-3.5 h-3.5 text-blue-600" />
                      Map Layers &amp; Legend
                    </span>
                    <button
                      type="button"
                      onClick={() => setLayerOpen(false)}
                      aria-label="Close legend"
                      title="Close"
                      className="p-1 rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-2">
                      {LAYER_ITEMS.map(({ key, label, swatch }) => (
                        <label
                          key={key}
                          className="flex items-center justify-between cursor-pointer select-none"
                        >
                          <span className="flex items-center gap-2 text-[11px] font-medium text-slate-700">
                            {swatch}
                            {label}
                          </span>
                          <input
                            type="checkbox"
                            checked={layers[key]}
                            onChange={() =>
                              setLayers((value) => ({
                                ...value,
                                [key]: !value[key],
                              }))
                            }
                            className="w-3.5 h-3.5 accent-slate-900 cursor-pointer"
                          />
                        </label>
                      ))}
                    </div>

                    <div className="pt-2 border-t border-slate-100">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                        Severity Scale
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                        {Object.entries(SEVERITY).map(([key, value]) => (
                          <span
                            key={key}
                            className="flex items-center gap-1.5 text-slate-700"
                          >
                            <i
                              className="w-2.5 h-2.5 rounded-full"
                              style={{ background: value.color }}
                            />
                            {value.label}
                          </span>
                        ))}
                      </div>
                      <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400">
                        <span>OSM GeoJSON Engine</span>
                        <button
                          onClick={() =>
                            mapRef.current?.flyTo({
                              center: INITIAL_VIEW.center,
                              zoom: INITIAL_VIEW.zoom,
                              speed: 1.4,
                            })
                          }
                          className="text-blue-600 hover:underline font-semibold"
                        >
                          Reset Bali View
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setLayerOpen(true)}
                  aria-label="Open map layers and legend"
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/95 backdrop-blur border border-slate-200 shadow-lg text-xs font-semibold text-slate-800 hover:bg-white"
                >
                  <Layers className="w-4 h-4 text-blue-600" /> Legend
                </button>
              )}
            </div>

            {detailOpen && (
              <aside className="absolute top-16 bottom-3 right-3 z-30 w-[calc(100vw-24px)] sm:w-[400px] bg-white rounded-2xl shadow-xl overflow-hidden">
                {selectedFeature ? (
                  <IncidentDetail
                    feature={selectedFeature}
                    road={selectedRoad}
                    onClose={() => {
                      setDetailOpen(false);
                      setSelectedId(null);
                    }}
                  />
                ) : (
                  <div className="p-5">
                    <button onClick={() => setDetailOpen(false)}>Close</button>
                    <p>Incident data is unavailable.</p>
                  </div>
                )}
              </aside>
            )}
          </section>
        ) : nav === "overview" ? (
          <Overview
            data={filtered}
            onOpen={(feature) => jumpToIncident(feature)}
          />
        ) : nav === "reports" ? (
          <Reports
            data={filtered}
            onOpen={(feature) => jumpToIncident(feature)}
          />
        ) : (
          <SimpleView title={NAV.find((item) => item.id === nav)?.label} />
        )}
      </main>
    </div>
  );
}

function IncidentDetail({ feature, road, onClose }) {
  const p = feature.properties;
  return (
    <div className="h-full overflow-y-auto">
      <div className="p-4 border-b border-slate-100 flex items-start justify-between gap-3">
        <div>
          <span
            className="text-[10px] font-bold uppercase tracking-wider"
            style={{ color: SEVERITY[p.severity].color }}
          >
            {SEVERITY[p.severity].label} · {TYPES[p.incident_type]}
          </span>
          <h2 className="mt-1 text-base font-bold text-slate-900 leading-snug">
            {p.title}
          </h2>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg hover:bg-slate-100"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-4 space-y-4">
        <p className="text-sm text-slate-600">{p.description}</p>
        {road && (
          <div
            className="rounded-xl border-l-4 bg-slate-50 p-3"
            style={{ borderColor: SEVERITY[p.severity].color }}
          >
            <p className="text-sm font-semibold">
              Perkiraan panjang terdampak:{" "}
              {(road.properties.estimated_length_meters / 1000).toFixed(1)} km
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Metode: {METHOD[road.properties.estimation_method]}
            </p>
          </div>
        )}
        <dl className="divide-y divide-slate-100 text-sm">
          {[
            ["Jalan", p.road_name],
            ["Arah", p.direction],
            ["Status", VERIFICATION[p.verification_status]],
            ["Pembaruan", ago(p.last_seen_at)],
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 py-2">
              <dt className="text-slate-500">{label}</dt>
              <dd className="text-right font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        <div>
          <div className="flex justify-between text-xs">
            <span className="text-slate-500">Keyakinan</span>
            <span className="font-semibold">
              {Math.round(p.confidence_score * 100)}% · {p.source_count} sumber
            </span>
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-emerald-500"
              style={{ width: `${p.confidence_score * 100}%` }}
            />
          </div>
        </div>
        <div>
          <h3 className="text-xs font-bold mb-2">Sumber asli</h3>
          <div className="space-y-1.5">
            {(p.sources || []).map((source) => (
              <a
                key={source.url}
                href={source.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs hover:bg-slate-50"
              >
                <span>
                  {source.platform === "instagram" ? "Instagram" : "Berita"} ·{" "}
                  {source.author}
                </span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Overview({ data, onOpen }) {
  const active = data.filter(
    (feature) =>
      !["resolved", "expired"].includes(feature.properties.verification_status),
  ).length;
  const resolved = data.filter(
    (feature) => feature.properties.verification_status === "resolved",
  ).length;
  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      <div>
        <h2 className="text-xl font-bold">Traffic Intelligence Overview</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Real-time incident aggregation mapped to OpenStreetMap road segments.
        </p>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          ["Total", data.length],
          ["Active", active],
          [
            "Congestion",
            data.filter(
              (f) => f.properties.incident_type === "traffic_congestion",
            ).length,
          ],
          [
            "Accidents",
            data.filter((f) => f.properties.incident_type === "accident")
              .length,
          ],
          [
            "Floods",
            data.filter((f) => f.properties.incident_type === "flooding")
              .length,
          ],
          ["Resolved", resolved],
        ].map(([label, value]) => (
          <div
            key={label}
            className="bg-white border border-slate-200 rounded-2xl p-4"
          >
            <p className="text-2xl font-bold">{value}</p>
            <p className="text-xs text-slate-500 mt-1">{label}</p>
          </div>
        ))}
      </div>
      <Reports data={data} onOpen={onOpen} compact />
    </div>
  );
}

function Reports({ data, onOpen, compact = false }) {
  return (
    <div
      className={`${compact ? "" : "h-full overflow-y-auto p-4 sm:p-6"} space-y-5`}
    >
      {!compact && (
        <div>
          <h2 className="text-xl font-bold">Incident Reports Registry</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Structured incident records with OSM road geometries and
            verification logs.
          </p>
        </div>
      )}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                {[
                  "Incident & Road",
                  "Category",
                  "Severity",
                  "Verification",
                  "Confidence",
                  "Action",
                ].map((label) => (
                  <th key={label} className="py-3 px-4">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.map((feature) => {
                const p = feature.properties;
                return (
                  <tr key={p.id}>
                    <td className="py-3 px-4">
                      <div className="font-semibold">{p.title}</div>
                      <div className="text-slate-500">{p.road_name}</div>
                    </td>
                    <td className="py-3 px-4">{TYPES[p.incident_type]}</td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1.5">
                        <i
                          className="w-2 h-2 rounded-full"
                          style={{ background: SEVERITY[p.severity].color }}
                        />
                        {SEVERITY[p.severity].label}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {VERIFICATION[p.verification_status]}
                    </td>
                    <td className="py-3 px-4">
                      {Math.round(p.confidence_score * 100)}%
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => onOpen(feature)}
                        className="text-blue-600 font-semibold"
                      >
                        Open on map
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function SimpleView({ title }) {
  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6 max-w-7xl mx-auto">
      <h2 className="text-xl font-bold">{title}</h2>
      <p className="mt-1 text-xs text-slate-500">
        This module is ready to be connected to your backend services.
      </p>
    </div>
  );
}
