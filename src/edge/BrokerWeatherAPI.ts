import type { Env } from "./index";

const json = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});

export async function handleBrokerWeather(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const airportCode = String(url.searchParams.get("airport_code") || "").trim().toUpperCase() || null;
  const lat = Number(url.searchParams.get("lat"));
  const lon = Number(url.searchParams.get("lon"));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return json(400, { error: { code: "INVALID_COORDINATES", message: "Provide valid latitude and longitude." } });
  }
  if (!env.WEATHER_INTELLIGENCE || typeof env.WEATHER_INTELLIGENCE.fetch !== "function") {
    return json(503, { error: { code: "WEATHER_INTELLIGENCE_NOT_BOUND", message: "The central weather intelligence service is not connected to the Broker Worker." } });
  }
  const centralUrl = new URL("https://15d-weather-intelligence.internal/v1/point");
  centralUrl.searchParams.set("lat", String(lat));
  centralUrl.searchParams.set("lon", String(lon));
  const icao = String(url.searchParams.get("icao") || "").trim().toUpperCase();
  if (/^[A-Z]{4}$/.test(icao)) centralUrl.searchParams.set("icao", icao);
  let upstream: Response;
  try {
    upstream = await env.WEATHER_INTELLIGENCE.fetch(new Request(centralUrl.toString(), { headers: { Accept: "application/json" } }));
  } catch {
    return json(502, { error: { code: "WEATHER_INTELLIGENCE_UPSTREAM_ERROR", message: "The central weather service could not be reached." } });
  }
  const payload: any = await upstream.json().catch(() => null);
  if (!upstream.ok || !payload?.general_weather) {
    return json(502, { error: { code: "WEATHER_INTELLIGENCE_UPSTREAM_ERROR", message: payload?.error || "The central weather service returned an invalid response." } });
  }
  const general = payload.general_weather || {};
  const current = general.current ? {
    ...general.current,
    condition_text: general.current.condition || null,
    observed_at: general.current.time || null,
    is_day: general.current.is_daytime,
  } : null;
  return json(200, {
    airport_code: airportCode,
    coordinates: { lat, lon },
    source_priority: payload.source_priority || ["AVIATIONWEATHER_GOV", "GOOGLE_WEATHER_API"],
    current,
    daily_forecasts: Array.isArray(general.daily) ? general.daily : [],
    provider_status: { general: general.status || "UNAVAILABLE", aviation: payload.aviation?.status || "UNAVAILABLE" },
    aviation_weather: payload.aviation || null,
    time_zone: general.time_zone || null,
    freshness: payload.freshness || null,
    limitations: payload.limitations || [],
  });
}
