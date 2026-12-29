import React, { useEffect, useState } from "react";
import { CloudSun, RefreshCw, Wind, Eye, Thermometer, PlaneTakeoff, PlaneLanding } from "lucide-react";

type Airport = { code: string; name: string; city?: string; lat: number; lon: number; icao_code?: string };
type WeatherPayload = {
  current?: { temperature_c?: number | null; feels_like_c?: number | null; condition_text?: string; wind_speed_kmh?: number | null; wind_direction_deg?: number | null; visibility_km?: number | null; thermal?: { label?: string; category?: string } | null; observed_at?: string | null } | null;
  daily_forecasts?: Array<{ date: string; temp_min_c?: number | null; temp_max_c?: number | null; condition_text?: string; max_wind_speed_kmh?: number | null }>;
  aviation_weather?: { status?: string; station?: string | null; metar_status?: string; taf_status?: string } | null;
  provider_status?: { general?: string; aviation?: string };
  time_zone?: string | null;
  error?: { code?: string; message?: string };
};
function temperature(value?: number | null) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "Unavailable";
  const n = Math.round(value * 10) / 10;
  return `${n > 0 ? "+" : ""}${n}°C`;
}
function AirportWeatherCard({ airport, date, label, icon: Icon }: { airport: Airport; date: string; label: string; icon: React.ElementType }) {
  const [data, setData] = useState<WeatherPayload | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    const params = new URLSearchParams({ lat: String(airport.lat), lon: String(airport.lon), airport_code: airport.code });
    if (airport.icao_code && /^[A-Z]{4}$/i.test(airport.icao_code)) params.set("icao", airport.icao_code.toUpperCase());
    fetch(`/api/v1/weather?${params.toString()}`, { headers: { Accept: "application/json" }, cache: "no-store" })
      .then(async response => {
        const payload = await response.json().catch(() => null);
        if (!response.ok) throw new Error(payload?.error?.message || payload?.error?.code || `Weather service returned HTTP ${response.status}`);
        return payload as WeatherPayload;
      })
      .then(payload => { if (active) setData(payload); })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : "Weather unavailable"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [airport.code, airport.lat, airport.lon, airport.icao_code]);
  const current = data?.current;
  const forecast = data?.daily_forecasts?.find(day => day.date === date);
  return <article className="rounded-2xl border border-slate-200 bg-white p-3">
    <div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2 text-xs font-bold text-slate-800"><Icon className="h-4 w-4 text-violet-600"/>{label} · {airport.code}</div>{loading && <RefreshCw className="h-3.5 w-3.5 animate-spin text-slate-400"/>}</div>
    {error ? <p className="mt-2 text-xs text-amber-700">Weather unavailable: {error}</p> : current ? <>
      <div className="mt-2 flex items-center gap-2"><Thermometer className="h-4 w-4 text-slate-500"/><strong className="text-xl tabular-nums text-slate-950">{temperature(current.temperature_c)}</strong><span className="text-xs text-slate-500">{current.thermal?.label || current.condition_text || "Conditions unavailable"}</span></div>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-600"><span>{current.condition_text || "Sky conditions unavailable"}</span><span className="inline-flex items-center gap-1"><Wind className="h-3 w-3"/>{typeof current.wind_speed_kmh === "number" ? `${(current.wind_speed_kmh / 1.852).toFixed(0)} kt` : "Wind unavailable"}</span><span className="inline-flex items-center gap-1"><Eye className="h-3 w-3"/>Visibility {typeof current.visibility_km === "number" ? `${current.visibility_km.toFixed(1)} km` : "unavailable"}</span></div>
    </> : <p className="mt-2 text-xs text-slate-500">{loading ? "Retrieving current conditions…" : "Current conditions unavailable."}</p>}
    <div className="mt-2 border-t border-slate-100 pt-2 text-[10px] text-slate-600"><strong>MISSION-DATE FORECAST · {date || "DATE NOT SET"}</strong>{forecast ? <p className="mt-1">{temperature(forecast.temp_min_c)} to {temperature(forecast.temp_max_c)} · {forecast.condition_text || "Forecast available"}</p> : <p className="mt-1 text-slate-500">No forecast returned for this date. No conditions inferred.</p>}</div>
    <p className="mt-1 text-[9px] text-slate-400">Aviation weather: {data?.aviation_weather?.status || "Status unavailable"}{data?.aviation_weather?.station ? ` · ${data.aviation_weather.station}` : ""}</p>
  </article>;
}
export default function BrokerWeatherIntelligence({ origin, destination, departure }: { origin: Airport | null; destination: Airport | null; departure: string }) {
  if (!origin || !destination) return <div className="rounded-2xl border border-dashed border-violet-200 bg-violet-50/50 p-3 text-xs text-slate-600"><CloudSun className="mr-2 inline h-4 w-4 text-violet-600"/>Select departure and arrival airports to load central weather intelligence.</div>;
  const date = departure ? new Date(departure).toISOString().slice(0, 10) : "";
  return <section className="space-y-3 rounded-2xl border border-violet-100 bg-violet-50/40 p-3">
    <div><h3 className="text-xs font-bold tracking-wider text-slate-900">WEATHER INTELLIGENCE</h3><p className="mt-1 text-[10px] text-slate-500">Central 15D weather service · Celsius · current conditions and mission-date forecast</p></div>
    <div className="grid gap-3 sm:grid-cols-2"><AirportWeatherCard airport={origin} date={date} label="DEPARTURE" icon={PlaneTakeoff}/><AirportWeatherCard airport={destination} date={date} label="ARRIVAL" icon={PlaneLanding}/></div>
  </section>;
}
