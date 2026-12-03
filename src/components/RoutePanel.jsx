import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpDown,
  Clock,
  Crosshair,
  Loader2,
  LocateFixed,
  X,
} from "lucide-react";
import { SEVERITY, TYPES } from "../data/meta";
import {
  fmtDist,
  fmtDur,
  getRoutes,
  incidentsAlongRoute,
  searchPlaces,
} from "../hooks/route";

/* ------------------------- Place autocomplete ------------------------- */
function PlaceInput({
  dot,
  placeholder,
  value,
  onSelect,
  onPick,
  picking,
  onLocate,
  locating,
}) {
  const [text, setText] = useState(value?.label ?? "");
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setText(value?.label ?? "");
    setDirty(false);
  }, [value?.label]);

  useEffect(() => {
    const q = text.trim();
    if (!dirty || q.length < 3) {
      setResults([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        setResults(await searchPlaces(q, ctrl.signal));
        setOpen(true);
      } catch (e) {
        if (e.name !== "AbortError") setResults([]);
      } finally {
        setBusy(false);
      }
    }, 350);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [text, dirty]);

  const choose = (place) => {
    onSelect(place);
    setOpen(false);
    setDirty(false);
    setText(place.label);
  };

  return (
    <div className="relative">
      <div
        className={`flex items-center gap-2 bg-white border rounded-xl pl-2.5 pr-1 ${
          picking
            ? "border-blue-500 ring-2 ring-blue-500/20"
            : "border-slate-200 focus-within:ring-2 focus-within:ring-blue-500/20"
        }`}
      >
        <span
          className="w-3 h-3 rounded-full shrink-0 border-2 border-white shadow ring-1 ring-slate-300"
          style={{ background: dot }}
        />
        <input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setDirty(true);
            setOpen(true);
          }}
          onFocus={() => results.length && setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && results[0]) choose(results[0]);
            if (e.key === "Escape") setOpen(false);
          }}
          placeholder={placeholder}
          className="flex-1 min-w-0 py-2 text-xs bg-transparent focus:outline-none"
        />
        {busy && (
          <Loader2 className="w-3.5 h-3.5 text-slate-400 animate-spin" />
        )}
        {text && !busy && (
          <button
            type="button"
            onClick={() => {
              onSelect(null);
              setText("");
            }}
            className="p-1 rounded-md text-slate-400 hover:bg-slate-100"
            aria-label="Clear"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        {onLocate && (
          <button
            type="button"
            onClick={onLocate}
            title="Use my location"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          >
            {locating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <LocateFixed className="w-3.5 h-3.5" />
            )}
          </button>
        )}
        <button
          type="button"
          onClick={onPick}
          title="Choose on map"
          className={`p-1.5 rounded-lg ${picking ? "bg-blue-600 text-white" : "text-slate-500 hover:bg-slate-100"}`}
        >
          <Crosshair className="w-3.5 h-3.5" />
        </button>
      </div>

      {open && results.length > 0 && (
        <ul className="absolute left-0 right-0 top-full mt-1 z-40 max-h-64 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl py-1">
          {results.map((r) => (
            <li key={`${r.label}${r.lng}${r.lat}`}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(r);
                }}
                className="w-full text-left px-3 py-2 hover:bg-slate-50"
              >
                <div className="text-xs font-semibold text-slate-900 truncate">
                  {r.label}
                </div>
                {r.sub && (
                  <div className="text-[11px] text-slate-500 truncate">
                    {r.sub}
                  </div>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------ Panel ------------------------------ */
export default function RoutePanel({
  state,
  setState,
  incidents,
  roads,
  pickMode,
  setPickMode,
  onFit,
  onOpenIncident,
}) {
  const { from, to, routes, active } = state;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [locating, setLocating] = useState(false);

  // Auto-calculate whenever both points are set
  useEffect(() => {
    if (!from || !to) {
      setState((s) => (s.routes.length ? { ...s, routes: [], active: 0 } : s));
      setError("");
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    setError("");
    getRoutes(from, to, ctrl.signal)
      .then((r) => {
        setState((s) => ({ ...s, routes: r, active: 0 }));
        onFit(r[0].geometry.coordinates);
      })
      .catch((e) => {
        if (e.name === "AbortError") return;
        setError(e.message || "Could not calculate a route.");
        setState((s) => ({ ...s, routes: [], active: 0 }));
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from?.lng, from?.lat, to?.lng, to?.lat]);

  const annotated = useMemo(
    () =>
      routes.map((r) => ({
        ...r,
        hits: incidentsAlongRoute(r.geometry.coordinates, incidents, roads),
      })),
    [routes, incidents, roads],
  );

  const fastest = annotated.reduce(
    (best, r, i) =>
      r.duration < (annotated[best]?.duration ?? Infinity) ? i : best,
    0,
  );
  const minHits = Math.min(...annotated.map((r) => r.hits.length));
  const hasCleaner =
    annotated.length > 1 && annotated.some((r) => r.hits.length > minHits);

  const locate = () => {
    if (!navigator.geolocation) {
      setError("Location is not available in this browser.");
      return;
    }
    setError("");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setState((s) => ({
          ...s,
          from: {
            label: "My location",
            sub: "",
            lng: pos.coords.longitude,
            lat: pos.coords.latitude,
          },
        }));
      },
      () => {
        setLocating(false);
        setError("Location permission was denied.");
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const swap = () => setState((s) => ({ ...s, from: s.to, to: s.from }));
  const clearAll = () => {
    setPickMode(null);
    setState({ from: null, to: null, routes: [], active: 0 });
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="p-3 border-b border-slate-200/80 bg-slate-50/80">
        <div className="flex items-stretch gap-2">
          <div className="flex-1 min-w-0 space-y-2">
            <PlaceInput
              dot="#16a34a"
              placeholder="Choose starting point"
              value={from}
              onSelect={(p) => setState((s) => ({ ...s, from: p }))}
              onPick={() => setPickMode(pickMode === "from" ? null : "from")}
              picking={pickMode === "from"}
              onLocate={locate}
              locating={locating}
            />
            <PlaceInput
              dot="#dc2626"
              placeholder="Choose destination"
              value={to}
              onSelect={(p) => setState((s) => ({ ...s, to: p }))}
              onPick={() => setPickMode(pickMode === "to" ? null : "to")}
              picking={pickMode === "to"}
            />
          </div>
          <button
            type="button"
            onClick={swap}
            title="Swap start and destination"
            className="self-center p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
          >
            <ArrowUpDown className="w-4 h-4" />
          </button>
        </div>
        {(from || to) && (
          <button
            type="button"
            onClick={clearAll}
            className="mt-2 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
          >
            Clear route
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-2 bg-slate-50/40">
        {!from && !to && (
          <p className="text-xs text-slate-500 p-3 leading-relaxed">
            Search for a place or tap the crosshair to pick a point on the map.
            Routes are checked against active incidents on your feed.
          </p>
        )}
        {loading && (
          <div className="flex items-center gap-2 text-xs text-slate-500 p-3">
            <Loader2 className="w-4 h-4 animate-spin" /> Finding routes…
          </div>
        )}
        {error && (
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl p-3">
            {error}
          </p>
        )}

        {annotated.map((r, i) => {
          const isActive = i === active;
          return (
            <div
              key={i}
              className={`bg-white border rounded-xl transition-all ${
                isActive
                  ? "border-blue-500 ring-2 ring-blue-500/15"
                  : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <button
                type="button"
                onClick={() => setState((s) => ({ ...s, active: i }))}
                className="w-full text-left p-3"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-base font-bold text-slate-900">
                    {fmtDur(r.duration)}
                  </span>
                  <span className="text-xs text-slate-500">
                    {fmtDist(r.distance)}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500 truncate">
                  {r.via ? `via ${r.via}` : "Direct route"}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {i === fastest && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Fastest
                    </span>
                  )}
                  {hasCleaner && r.hits.length === minHits && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
                      Fewer incidents
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                      r.hits.length
                        ? "bg-amber-50 text-amber-700 border-amber-200"
                        : "bg-slate-50 text-slate-500 border-slate-200"
                    }`}
                  >
                    {r.hits.length ? (
                      <AlertTriangle className="w-3 h-3" />
                    ) : (
                      <Clock className="w-3 h-3" />
                    )}
                    {r.hits.length
                      ? `${r.hits.length} incident${r.hits.length > 1 ? "s" : ""} on route`
                      : "No reported incidents"}
                  </span>
                </div>
              </button>

              {isActive && (
                <div className="px-3 pb-3 space-y-3 border-t border-slate-100 pt-3">
                  {r.hits.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold text-slate-700">
                        Along this route
                      </div>
                      {r.hits.map(({ feature }) => {
                        const p = feature.properties;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => onOpenIncident(feature)}
                            className="w-full flex items-start gap-2 text-left rounded-lg border border-slate-200 px-2.5 py-2 hover:bg-slate-50"
                          >
                            <span
                              className="mt-1 w-2 h-2 rounded-full shrink-0"
                              style={{
                                background: SEVERITY[p.severity]?.color,
                              }}
                            />
                            <span className="min-w-0">
                              <span className="block text-[11px] font-semibold text-slate-900 truncate">
                                {p.title}
                              </span>
                              <span className="block text-[10px] text-slate-500 truncate">
                                {TYPES[p.incident_type]} · {p.road_name}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <details className="group">
                    <summary className="cursor-pointer text-[11px] font-bold text-slate-700 select-none">
                      Turn-by-turn ({r.steps.length} steps)
                    </summary>
                    <ol className="mt-2 space-y-1.5">
                      {r.steps.map((s, k) => (
                        <li
                          key={k}
                          className="flex justify-between gap-3 text-[11px] text-slate-700"
                        >
                          <span>{s.text}</span>
                          <span className="text-slate-400 shrink-0">
                            {s.distance ? fmtDist(s.distance) : ""}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </details>
                </div>
              )}
            </div>
          );
        })}

        {annotated.length > 0 && (
          <p className="text-[10px] text-slate-400 px-1 pb-1">
            Travel time is based on road speed limits and does not include live
            traffic. Incidents come from your feed.
          </p>
        )}
      </div>
    </div>
  );
}
