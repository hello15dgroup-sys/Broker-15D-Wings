import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, Plane, MapPin, Gauge, Users, ArrowRight, Loader2, CheckCircle2 } from "lucide-react";
import { supabase } from "../../lib/supabase";

type AircraftOption = {
  id?: string; model: string; manufacturer?: string; category: string; category_label: string;
  seats: number; range_km: number; speed_kmh: number; hourly_rate_usd: number; image_url?: string | null; rate_source?: string;
};
type Airport = { code: string; name: string; city: string; country: string; lat: number; lon: number };
const SEED_AIRPORTS: Airport[] = [
  { code: "LOS", name: "Murtala Muhammed International Airport", city: "Lagos", country: "Nigeria", lat: 6.57737, lon: 3.32116 },
  { code: "ABV", name: "Nnamdi Azikiwe International Airport", city: "Abuja", country: "Nigeria", lat: 9.0068, lon: 7.2631 },
  { code: "PHC", name: "Port Harcourt International Airport", city: "Port Harcourt", country: "Nigeria", lat: 5.0155, lon: 6.9496 },
  { code: "KAN", name: "Mallam Aminu Kano International Airport", city: "Kano", country: "Nigeria", lat: 12.0476, lon: 8.5246 },
  { code: "ENU", name: "Akanu Ibiam International Airport", city: "Enugu", country: "Nigeria", lat: 6.4743, lon: 7.5619 },
  { code: "AKR", name: "Akure Airport", city: "Akure", country: "Nigeria", lat: 7.2468, lon: 5.301 },
];

async function searchAirports(query: string): Promise<Airport[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  const needle = trimmed.toUpperCase();
  const localMatches = SEED_AIRPORTS.filter(airport =>
    [airport.code, airport.name, airport.city, airport.country]
      .some(value => value.toUpperCase().includes(needle))
  );
  try {
    const response = await fetch(`https://airfields.15d.name.ng/?q=${encodeURIComponent(trimmed)}`, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error(`Airfields service returned HTTP ${response.status}`);
    const payload = await response.json() as Record<string, any>;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new Error("Airfields service returned an invalid response.");
    }
    const networkMatches = Object.entries(payload).map(([code, value]: [string, any]) => ({
      code: code.toUpperCase(),
      name: value?.name || "",
      city: value?.city || "",
      country: value?.country || "",
      lat: Number(value?.lat),
      lon: Number(value?.lon),
    })).filter(airport =>
      airport.code && Number.isFinite(airport.lat) && Number.isFinite(airport.lon)
    );
    const merged = new Map<string, Airport>();
    localMatches.forEach(airport => merged.set(airport.code, airport));
    networkMatches.forEach(airport => merged.set(airport.code, airport));
    return Array.from(merged.values());
  } catch (error) {
    console.warn("[Airfield search] Live lookup unavailable; using local airport matches.", error);
    return localMatches;
  }
}

function useAirportSearch(query: string, selected: Airport | null) {
  const trimmed = query.trim();
  return useQuery({
    queryKey: ["airports", trimmed.toUpperCase()],
    queryFn: () => searchAirports(trimmed),
    enabled: trimmed.length >= 2 && !(selected && trimmed === `${selected.code} | ${selected.name.toUpperCase()}`),
    staleTime: 1000 * 60 * 30,
    gcTime: 1000 * 60 * 60,
    placeholderData: previousData => previousData,
  });
}

type Props = {
  category: string; onCategoryChange: (category: string) => void;
  from: string; to: string; onFromChange: (code: string) => void; onToChange: (code: string) => void;
  onAirportChange: (origin: Airport | null, destination: Airport | null) => void;
  onAircraftChange: (aircraft: AircraftOption | null) => void;
  onUsageChange?: (usage: { used: number; limit: number; remaining: number }) => void;
  usageRefreshKey?: number;
};

const classes = [
  { id: "LIGHT", title: "Light jet", seats: "Up to 6", image: "https://images.unsplash.com/photo-1540962351504-03099e0a754b?auto=format&fit=crop&w=900&q=85", examples: ["Phenom 300", "Citation CJ4", "Citation CJ3", "Learjet 45", "Hawker 400XP", "HondaJet"] },
  { id: "MID", title: "Midsize jet", seats: "Up to 9", image: "https://res.cloudinary.com/dw9m06rgf/image/upload/v1778682411/Website-midsize-JEt-1024x499_exojji.jpg", examples: ["Hawker 800XP", "Hawker 900XP", "Learjet 60XR", "Praetor 500", "Citation XLS+", "Citation Latitude"] },
  { id: "HEAVY", title: "Heavy jet", seats: "Up to 14", image: "https://res.cloudinary.com/dw9m06rgf/image/upload/v1778682756/65bd26a6a22e0c57f5eb0fc8_65134bb72c32636b787adb9d_large-private-jet_icgtng.webp", examples: ["Challenger 605", "Challenger 650", "Legacy 600", "Legacy 650", "Falcon 900", "Gulfstream G450"] },
  { id: "ULTRA", title: "Ultra / regional", seats: "Up to 50*", image: "https://res.cloudinary.com/dw9m06rgf/image/upload/v1778682889/Bombardier_Global_6000_LX-NST_Exterior_4_1600x1200_fnstut.jpg", examples: ["Global 6000", "Global 7500", "G550", "G650ER", "ERJ-135", "ERJ-145"] },
];

async function brokerFetch(path: string, init?: RequestInit) {
  const { data, error } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (error || !token) throw new Error("Please sign in again to use the aircraft catalogue.");
  const response = await fetch(path, { ...init, headers: { Accept: "application/json", Authorization: `Bearer ${token}`, ...(init?.body ? { "Content-Type": "application/json" } : {}), } });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.ok === false) throw new Error(result.message || result.error || "The booking service is temporarily unavailable.");
  return result;
}

export const AircraftDiscoveryPanel: React.FC<Props> = ({ category, onCategoryChange, from, to, onFromChange, onToChange, onAirportChange, onAircraftChange, onUsageChange, usageRefreshKey = 0 }) => {
  const [originQuery, setOriginQuery] = useState(from);
  const [destinationQuery, setDestinationQuery] = useState(to);
  const [origin, setOrigin] = useState<Airport | null>(null);
  const [destination, setDestination] = useState<Airport | null>(null);
  const [originDropdownOpen, setOriginDropdownOpen] = useState(false);
  const [destinationDropdownOpen, setDestinationDropdownOpen] = useState(false);
  const [aircraftQuery, setAircraftQuery] = useState("");
  const [aircraftOptions, setAircraftOptions] = useState<AircraftOption[]>([]);
  const [selectedAircraft, setSelectedAircraft] = useState<AircraftOption | null>(null);
  const [usage, setUsage] = useState({ used: 0, limit: 30, remaining: 30 });
  const [usageError, setUsageError] = useState("");
  const [busy, setBusy] = useState(false);
  const [catalogueError, setCatalogueError] = useState("");

  useEffect(() => {
    let live = true;
    brokerFetch("/api/broker/aircraft/usage").then(v => {
      if (live) { const next = { used: Number(v.used || 0), limit: Number(v.limit || 30), remaining: Number(v.remaining || 0) }; setUsage(next); onUsageChange?.(next); setUsageError(""); }
    }).catch((error: any) => { if (live) setUsageError(error?.message || "Allowance service unavailable"); });
    return () => { live = false; };
  }, [usageRefreshKey]);

  const originAirportSearch = useAirportSearch(originQuery, origin);
  const destinationAirportSearch = useAirportSearch(destinationQuery, destination);
  const originOptions = originAirportSearch.data ?? [];
  const destinationOptions = destinationAirportSearch.data ?? [];
  const originSearchState = originQuery.trim().length < 2 ? "idle"
    : originAirportSearch.isFetching && !originAirportSearch.data ? "searching"
    : originOptions.length ? "results" : "empty";
  const destinationSearchState = destinationQuery.trim().length < 2 ? "idle"
    : destinationAirportSearch.isFetching && !destinationAirportSearch.data ? "searching"
    : destinationOptions.length ? "results" : "empty";
  useEffect(() => {
    if (aircraftQuery.trim().length < 2) { setAircraftOptions([]); setCatalogueError(""); return; }
    let live = true; const timer = window.setTimeout(() => brokerFetch("/api/broker/aircraft/search?q=" + encodeURIComponent(aircraftQuery.trim()))
      .then(v => { if (live) { setAircraftOptions(v.aircraft || []); setCatalogueError(""); } })
      .catch(e => { if (live) setCatalogueError(e.message); }), 300);
    return () => { live = false; window.clearTimeout(timer); };
  }, [aircraftQuery]);

  const activeClass = useMemo(() => classes.find(c => c.id === category) || classes[0], [category]);
  const chooseOrigin = (airport: Airport) => { setOrigin(airport); setOriginQuery(`${airport.code} | ${airport.name.toUpperCase()}`); setOriginDropdownOpen(false); onFromChange(airport.code); onAirportChange(airport, destination); };
  const chooseDestination = (airport: Airport) => { setDestination(airport); setDestinationQuery(`${airport.code} | ${airport.name.toUpperCase()}`); setDestinationDropdownOpen(false); onToChange(airport.code); onAirportChange(origin, airport); };
  const chooseAircraft = (aircraft: AircraftOption) => { setSelectedAircraft(aircraft); onCategoryChange(aircraft.category); onAircraftChange(aircraft); setAircraftQuery(aircraft.model); setAircraftOptions([]); };

  return <section className="space-y-5 rounded-3xl border border-violet-100 bg-white p-4 shadow-sm sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="text-[10px] font-bold uppercase tracking-[.22em] text-violet-600">Aircraft discovery</p><h3 className="mt-1 text-lg font-bold text-slate-950">Build the right flight</h3><p className="mt-1 text-xs text-slate-500">Choose the route first, then find an aircraft that fits.</p></div>
      <div className="rounded-2xl bg-violet-50 px-3 py-2 text-right"><p className="text-[10px] font-semibold uppercase tracking-wider text-violet-700">Mission-code credits</p><p className="text-lg font-bold text-violet-950">{usage.remaining}<span className="text-xs font-medium text-violet-600"> / {usage.limit}</span></p><p className="text-[10px] text-violet-700">{usageError ? "Allowance status unavailable" : "mission codes available"}</p></div>
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="relative min-w-0"><label htmlFor="broker-origin-airport" className="mb-1.5 block text-xs font-semibold text-slate-700">From · airport or city</label><div className="flex items-center gap-2 rounded-xl border border-slate-200 px-3"><MapPin className="h-4 w-4 shrink-0 text-violet-600"/><input id="broker-origin-airport" autoComplete="off" role="combobox" aria-autocomplete="list" aria-expanded={originDropdownOpen && originOptions.length > 0} value={originQuery} onFocus={() => setOriginDropdownOpen(true)} onChange={e => { setOriginDropdownOpen(true); setOriginQuery(e.target.value); setOrigin(null); onFromChange(""); onAirportChange(null, destination); }} onBlur={() => window.setTimeout(() => setOriginDropdownOpen(false), 120)} className="w-full min-w-0 py-3 text-base outline-none" placeholder="Search Lagos, LOS…" /></div>
        {originSearchState === "searching" && <p className="mt-1.5 flex items-center gap-1.5 text-xs text-violet-700"><Loader2 className="h-3.5 w-3.5 animate-spin"/>Searching airports…</p>}
        {originSearchState === "empty" && <p className="mt-1.5 text-xs text-slate-500">No matching airports found. Try a city name or 3-letter code.</p>}
        {originDropdownOpen && originOptions.length > 0 && <div role="listbox" className="absolute left-0 right-0 z-40 mt-1 max-h-60 overflow-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">{originOptions.map(a => <button type="button" role="option" aria-selected={origin?.code === a.code} key={a.code} onClick={() => chooseOrigin(a)} className="flex w-full items-start gap-2 rounded-lg p-3 text-left hover:bg-violet-50 focus:bg-violet-50 focus:outline-none"><strong className="w-10 shrink-0 text-sm text-violet-700">{a.code}</strong><span className="min-w-0"><span className="block text-sm font-semibold text-slate-900">{a.name}</span><span className="block text-xs text-slate-500">{a.city}, {a.country}</span><span className="block text-[10px] text-slate-400">{a.lat.toFixed(2)}° · {a.lon.toFixed(2)}°</span></span></button>)}</div>}
      </div>
      <div className="relative min-w-0"><label htmlFor="broker-destination-airport" className="mb-1.5 block text-xs font-semibold text-slate-700">To · airport or city</label><div className="flex items-center gap-2 rounded-xl border border-slate-200 px-3"><MapPin className="h-4 w-4 shrink-0 text-violet-600"/><input id="broker-destination-airport" autoComplete="off" role="combobox" aria-autocomplete="list" aria-expanded={destinationDropdownOpen && destinationOptions.length > 0} value={destinationQuery} onFocus={() => setDestinationDropdownOpen(true)} onChange={e => { setDestinationDropdownOpen(true); setDestinationQuery(e.target.value); setDestination(null); onToChange(""); onAirportChange(origin, null); }} onBlur={() => window.setTimeout(() => setDestinationDropdownOpen(false), 120)} className="w-full min-w-0 py-3 text-base outline-none" placeholder="Search London, LHR…" /></div>
        {destinationSearchState === "searching" && <p className="mt-1.5 flex items-center gap-1.5 text-xs text-violet-700"><Loader2 className="h-3.5 w-3.5 animate-spin"/>Searching airports…</p>}
        {destinationSearchState === "empty" && <p className="mt-1.5 text-xs text-slate-500">No airports found. Try a city name or IATA code.</p>}
        {destinationDropdownOpen && destinationOptions.length > 0 && <div role="listbox" className="absolute left-0 right-0 z-40 mt-1 max-h-60 overflow-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">{destinationOptions.map(a => <button type="button" role="option" aria-selected={destination?.code === a.code} key={a.code} onClick={() => chooseDestination(a)} className="flex w-full items-start gap-2 rounded-lg p-3 text-left hover:bg-violet-50 focus:bg-violet-50 focus:outline-none"><strong className="w-10 shrink-0 text-sm text-violet-700">{a.code}</strong><span className="min-w-0"><span className="block text-sm font-semibold text-slate-900">{a.name}</span><span className="block text-xs text-slate-500">{a.city}, {a.country}</span><span className="block text-[10px] text-slate-400">{a.lat.toFixed(2)}° · {a.lon.toFixed(2)}°</span></span></button>)}</div>}
      </div>
    </div>
    <div><div className="mb-2 flex items-center justify-between gap-2"><div><p className="text-sm font-bold text-slate-900">Choose an aircraft class</p><p className="text-[11px] text-slate-500">Examples help you compare. Live availability is checked separately.</p></div><span className="text-[10px] text-slate-400">4 classes</span></div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">{classes.map(c => <button type="button" key={c.id} onClick={() => { onCategoryChange(c.id); setSelectedAircraft(null); onAircraftChange(null); }} className={`overflow-hidden rounded-2xl border text-left transition ${category === c.id ? "border-violet-600 ring-2 ring-violet-100" : "border-slate-200 hover:border-violet-300"}`}><img src={c.image} alt={c.title} loading="lazy" className="h-24 w-full object-cover sm:h-28"/><span className="block p-2.5"><strong className="block text-xs text-slate-900">{c.title}</strong><span className="mt-0.5 block text-[10px] text-slate-500">{c.seats} passengers</span></span></button>)}</div>
      <div className="mt-3 rounded-2xl bg-slate-50 p-3"><p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">Common {activeClass.title} examples · select to search</p><div className="flex flex-wrap gap-1.5">{activeClass.examples.map(model => <button key={model} type="button" onClick={() => setAircraftQuery(model)} className="rounded-full border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:border-violet-400 hover:text-violet-700">{model}</button>)}</div></div>
    </div>
    <div><label className="mb-1.5 block text-xs font-semibold text-slate-700">Search exact aircraft model in the 15D aircraft catalogue</label><div className="flex items-center gap-2 rounded-xl border border-slate-200 px-3"><Search className="h-4 w-4 text-slate-400"/><input value={aircraftQuery} onChange={e => setAircraftQuery(e.target.value)} className="w-full min-w-0 py-3 text-base outline-none" placeholder="Type a model, e.g. Challenger 650"/></div>
      {catalogueError && <p className="mt-2 text-xs text-rose-700">{catalogueError}</p>}
      {aircraftOptions.length > 0 && <div className="mt-2 max-h-64 overflow-auto rounded-xl border border-slate-200 bg-white p-1 shadow-sm">{aircraftOptions.map((a, i) => <button type="button" key={a.id || a.model + i} onClick={() => chooseAircraft(a)} className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-violet-50"><img src={a.image_url || activeClass.image} alt="" className="h-12 w-16 rounded-lg object-cover"/><span className="min-w-0 flex-1"><strong className="block truncate text-xs text-slate-900">{a.manufacturer ? a.manufacturer + " " : ""}{a.model}</strong><span className="block text-[10px] text-slate-500">{a.category_label} · up to {a.seats} passengers</span></span><ArrowRight className="h-4 w-4 text-violet-600"/></button>)}</div>}
      {selectedAircraft && <div className="mt-3 flex items-center gap-3 rounded-2xl border border-violet-200 bg-violet-50 p-3"><img src={selectedAircraft.image_url || activeClass.image} alt="" className="h-16 w-20 rounded-xl object-cover"/><div className="min-w-0 flex-1"><p className="text-[10px] font-semibold uppercase tracking-wider text-violet-700">Selected aircraft</p><strong className="block text-sm text-slate-950">{selectedAircraft.manufacturer} {selectedAircraft.model}</strong><p className="text-[10px] text-slate-600">{selectedAircraft.speed_kmh.toLocaleString()} km/h · {selectedAircraft.range_km.toLocaleString()} km range · {selectedAircraft.seats} seats</p></div><CheckCircle2 className="h-5 w-5 shrink-0 text-violet-700"/></div>}
      {!selectedAircraft && <p className="mt-1.5 text-[10px] text-slate-500">You can continue with the aircraft class alone, or choose an exact model from the catalogue.</p>}
    </div>
    <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-[10px] leading-relaxed text-amber-900"><Gauge className="mt-0.5 h-4 w-4 shrink-0"/><span>Aircraft examples are educational references, not availability confirmations. Final suitability and operator availability must be verified before a mission is confirmed. *Passenger capacity varies by aircraft configuration.</span></div>
  </section>;
};
