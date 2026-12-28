import { createClient } from "@supabase/supabase-js";
import type { Env } from "./index";

const LIMIT = 30;
const AIRCRAFT_TABLES = ["aircraft", "aircrafts"];
const fallback = {
  LIGHT: { label: "Light Jet", speed: 700, range: 3333, seats: 6, rate: 2800 },
  MID: { label: "Midsize Jet", speed: 780, range: 5185, seats: 9, rate: 4000 },
  HEAVY: { label: "Heavy Jet", speed: 850, range: 7408, seats: 14, rate: 6000 },
  ULTRA: { label: "Ultra / Regional", speed: 920, range: 12038, seats: 50, rate: 9000 },
} as const;

const pick = (row: Record<string, any>, keys: string[], defaultValue: any = null) => {
  for (const key of keys) {
    const value = row?.[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return defaultValue;
};
const numeric = (value: unknown, fallbackValue: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallbackValue;
};
const clean = (value: unknown) => String(value ?? "").trim();
const send = (status: number, body: unknown, origin: string) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Vary": "Origin", ...(origin ? { "Access-Control-Allow-Origin": origin } : {}) },
});

async function identity(request: Request, env: Env, origin: string) {
  const allowed = (env.BROKER_PORTAL_ORIGINS || "").split(",").map(v => v.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) throw Object.assign(new Error("BROKER_PORTAL_ORIGIN_DENIED"), { status: 403 });
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw Object.assign(new Error("BROKER_MISSION_BRIDGE_NOT_CONFIGURED"), { status: 503 });
  const token = (request.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) throw Object.assign(new Error("BROKER_AUTH_REQUIRED"), { status: 401 });
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await admin.auth.getUser(token);
  const user = data?.user;
  if (error || !user?.id || !user.email_confirmed_at) throw Object.assign(new Error("BROKER_AUTH_INVALID_OR_UNVERIFIED"), { status: 401 });
  const { data: members, error: memberError } = await admin.from("broker_team_members")
    .select("id,broker_id,is_active,member_status,password_set_at,can_create_missions,team_admin")
    .eq("auth_user_id", user.id).limit(2);
  if (memberError) throw memberError;
  if (members && members.length > 1) throw Object.assign(new Error("BROKER_MEMBERSHIP_SELECTION_REQUIRED"), { status: 409 });
  let brokerId: string | null = null;
  let allowedToQuote = true;
  if (members?.length === 1) {
    const member = members[0];
    if (!member.is_active || member.member_status !== "ACTIVE" || !member.password_set_at) throw Object.assign(new Error("BROKER_TEAM_MEMBERSHIP_INACTIVE"), { status: 403 });
    brokerId = member.broker_id;
    allowedToQuote = member.team_admin === true || member.can_create_missions === true;
  } else {
    const { data: principal, error: principalError } = await admin.from("brokers").select("id,platform_access_status").eq("auth_user_id", user.id).maybeSingle();
    if (principalError || !principal?.id) throw Object.assign(new Error("BROKER_IDENTITY_NOT_FOUND"), { status: 403 });
    if (principal.platform_access_status !== "ACTIVE") throw Object.assign(new Error("BROKER_ACCOUNT_NOT_ACTIVE"), { status: 403 });
    brokerId = principal.id;
  }
  const { data: broker, error: brokerError } = await admin.from("brokers").select("id,platform_access_status").eq("id", brokerId).maybeSingle();
  if (brokerError || !broker || broker.platform_access_status !== "ACTIVE") throw Object.assign(new Error("BROKER_ACCOUNT_NOT_ACTIVE"), { status: 403 });
  if (!allowedToQuote) throw Object.assign(new Error("BROKER_QUOTE_PERMISSION_REQUIRED"), { status: 403 });
  return { admin, user, brokerId: brokerId!, allowedToQuote };
}

function aircraftView(row: Record<string, any>) {
  const categoryRaw = clean(pick(row, ["category", "aircraft_category", "class", "fleet_category"], "LIGHT")).toUpperCase();
  const category = categoryRaw.includes("ULTRA") || categoryRaw.includes("REGIONAL") ? "ULTRA"
    : categoryRaw.includes("HEAVY") ? "HEAVY"
    : categoryRaw.includes("MID") ? "MID" : "LIGHT";
  const base = fallback[category];
  return {
    id: pick(row, ["id", "uuid", "aircraft_id", "tail_number"]),
    model: clean(pick(row, ["model", "aircraft_model", "model_name", "name", "title", "type"], "Aircraft model")),
    manufacturer: clean(pick(row, ["manufacturer", "make", "brand"], "")),
    category,
    category_label: base.label,
    seats: numeric(pick(row, ["max_pax", "passenger_capacity", "seats", "capacity"]), base.seats),
    range_km: (() => { const km = pick(row, ["range_km", "max_range_km"], null); const nm = pick(row, ["range_nm"], null); return km !== null ? numeric(km, base.range) : nm !== null ? Math.round(numeric(nm, base.range / 1.852) * 1.852) : numeric(pick(row, ["range"], null), base.range); })(),
    speed_kmh: (() => { const kmh = pick(row, ["speed_kmh", "cruise_speed_kmh"], null); const knots = pick(row, ["cruise_speed_kt", "cruise_speed_kts"], null); return kmh !== null ? numeric(kmh, base.speed) : knots !== null ? Math.round(numeric(knots, base.speed / 1.852) * 1.852) : base.speed; })(),
    hourly_rate_usd: numeric(pick(row, ["hourly_rate_usd", "rate_usd_per_hour", "charter_hourly_rate", "hourly_rate", "market_rate_usd"], null), base.rate),
    image_url: pick(row, ["image_url", "cover_image_url", "photo_url", "image", "thumbnail_url"], Array.isArray(row.images) ? row.images[0] : null),
    rate_source: pick(row, ["hourly_rate_usd", "rate_usd_per_hour", "charter_hourly_rate", "hourly_rate", "market_rate_usd"], null) ? "AIRCRAFT_RECORD" : "CATEGORY_REFERENCE",
  };
}

async function loadAircraft(admin: any, query: string) {
  let data: any[] = [];
  let lastError: any = null;
  for (const table of AIRCRAFT_TABLES) {
    const result = await admin.from(table).select("*").limit(500);
    if (!result.error && Array.isArray(result.data) && result.data.length) { data = result.data; break; }
    if (result.error) lastError = result.error;
  }
  if (!data.length && lastError) throw Object.assign(new Error("AIRCRAFT_CATALOG_UNAVAILABLE"), { status: 503, detail: lastError.message });
  const rows = data.map(aircraftView).filter((a: any) => a.model && a.model !== "Aircraft model");
  const needle = query.toLowerCase();
  return rows.filter((a: any) => !needle || [a.model, a.manufacturer, a.category, a.category_label].join(" ").toLowerCase().includes(needle));
}

async function airportSearch(query: string) {
  const q = clean(query);
  if (q.length < 2) return [];
  const endpoint = new URL("https://airfields.15d.name.ng/");
  endpoint.searchParams.set("q", q);
  const response = await fetch(endpoint.toString(), {
    method: "GET",
    headers: { Accept: "application/json" },
    cf: { cacheTtl: 1800, cacheEverything: true },
  } as any);
  if (!response.ok) throw Object.assign(new Error("AIRFIELD_SEARCH_UNAVAILABLE"), { status: 502, detail: `Airfields service returned ${response.status}` });
  const raw = await response.json() as Record<string, any>;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw Object.assign(new Error("AIRFIELD_RESPONSE_INVALID"), { status: 502 });
  return Object.entries(raw).map(([code, value]: [string, any]) => ({
    code: code.toUpperCase(),
    name: clean(value?.name),
    city: clean(value?.city),
    country: clean(value?.country),
    lat: Number(value?.lat),
    lon: Number(value?.lon),
  })).filter(a => a.code && Number.isFinite(a.lat) && a.lat >= -90 && a.lat <= 90 && Number.isFinite(a.lon) && a.lon >= -180 && a.lon <= 180);
}
const radians = (v: number) => v * Math.PI / 180;
function haversine(a: any, b: any) {
  const dLat = radians(b.lat - a.lat), dLon = radians(b.lon - a.lon);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

export async function handleBrokerAircraftAPI(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin") || "";
  try {
    const { admin, user, brokerId } = await identity(request, env, origin);
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/api/broker/aircraft/usage") {
      const { data, error } = await admin.from("broker_quote_usage").select("quotes_used,quote_limit").eq("broker_id", brokerId).maybeSingle();
      if (error) throw Object.assign(new Error("QUOTE_USAGE_UNAVAILABLE"), { status: 503 });
      const used = Number(data?.quotes_used || 0);
      return send(200, { ok: true, used, limit: Number(data?.quote_limit || LIMIT), remaining: Math.max(0, Number(data?.quote_limit || LIMIT) - used) }, origin);
    }
    if (request.method === "GET" && url.pathname === "/api/broker/aircraft/search") {
      const q = clean(url.searchParams.get("q"));
      if (q.length < 2) return send(200, { ok: true, aircraft: [] }, origin);
      const aircraft = await loadAircraft(admin, q);
      return send(200, { ok: true, aircraft: aircraft.slice(0, 30) }, origin);
    }
    if (request.method === "GET" && url.pathname === "/api/broker/aircraft/airports") {
      const q = clean(url.searchParams.get("q"));
      if (q.length < 2) return send(200, { ok: true, airports: [] }, origin);
      const airports = await airportSearch(q);
      const needle = q.toLowerCase();
      return send(200, { ok: true, airports: airports.filter(a => [a.code,a.name,a.city,a.country].join(" ").toLowerCase().includes(needle)).slice(0, 12) }, origin);
    }
    if (request.method === "POST" && url.pathname === "/api/broker/mission/consume") {
      const body = await request.json() as any;
      const missionCode = clean(body.mission_code || body.missionCode).slice(0, 80);
      if (!missionCode || !/^[A-Za-z0-9-]{5,80}$/.test(missionCode)) {
        return send(400, { ok: false, error: "MISSION_CODE_REQUIRED" }, origin);
      }
      const quoteId = crypto.randomUUID();
      const snapshot = {
        ...(body.snapshot && typeof body.snapshot === "object" ? body.snapshot : {}),
        mission_code: missionCode,
        source: "MISSION_ACCESS_CODE_ISSUED",
      };
      const { data: consumed, error } = await admin.rpc("broker_consume_quote_credit", {
        p_broker_id: brokerId, p_actor_auth_user_id: user.id, p_quote_id: quoteId,
        p_quote_snapshot: snapshot,
      });
      if (error) {
        if (String(error.message || "").includes("BROKER_QUOTE_LIMIT_REACHED")) return send(429, { ok: false, error: "BROKER_MISSION_CODE_LIMIT_REACHED", message: "This broker account has used all mission-code credits." }, origin);
        throw Object.assign(new Error("MISSION_CODE_CREDIT_COUNTER_NOT_CONFIGURED"), { status: 503, detail: error.message });
      }
      const row = Array.isArray(consumed) ? consumed[0] : consumed;
      const used = Number(row?.quotes_used || 0), limit = Number(row?.quote_limit || LIMIT);
      return send(200, { ok: true, mission_code: missionCode, usage: { used, limit, remaining: Math.max(0, limit - used) } }, origin);
    }
    if (request.method === "POST" && url.pathname === "/api/broker/aircraft/estimate") {
      const body = await request.json() as any;
      const requestedOriginCode = clean(body.origin?.code).toUpperCase();
      const requestedDestinationCode = clean(body.destination?.code).toUpperCase();
      const departure = new Date(body.departure_timestamptz);
      const pax = Math.max(1, Math.floor(Number(body.passengers || 1)));
      if (!requestedOriginCode || !requestedDestinationCode || !Number.isFinite(departure.getTime())) {
        return send(400, { ok: false, error: "ROUTE_AND_DEPARTURE_REQUIRED" }, origin);
      }
      if (requestedOriginCode === requestedDestinationCode) {
        return send(400, { ok: false, error: "ORIGIN_AND_DESTINATION_MUST_DIFFER" }, origin);
      }
      // Browser coordinates are display/selection data only. Resolve both codes
      // again from the authoritative Airfields registry before any calculation.
      const [originMatches, destinationMatches] = await Promise.all([
        airportSearch(requestedOriginCode),
        airportSearch(requestedDestinationCode),
      ]);
      const originAirport = originMatches.find(airport => airport.code === requestedOriginCode);
      const destinationAirport = destinationMatches.find(airport => airport.code === requestedDestinationCode);
      if (!originAirport || !destinationAirport) {
        return send(422, { ok: false, error: "AIRPORT_CODE_UNRESOLVED", message: "One or both selected airports could not be verified by the airfields registry." }, origin);
      }
      const { data: usage, error: usageError } = await admin.from("broker_quote_usage").select("quotes_used,quote_limit").eq("broker_id", brokerId).maybeSingle();
      if (usageError) throw Object.assign(new Error("QUOTE_USAGE_UNAVAILABLE"), { status: 503 });
      const usedBefore = Number(usage?.quotes_used || 0);
      const limit = Number(usage?.quote_limit || LIMIT);

      let aircraft: any = null;
      if (body.aircraft_id || body.aircraft_model) {
        const results = await loadAircraft(admin, clean(body.aircraft_model));
        aircraft = results.find((a: any) => body.aircraft_id && String(a.id) === String(body.aircraft_id))
          || results.find((a: any) => a.model.toLowerCase() === clean(body.aircraft_model).toLowerCase())
          || results[0];
      }
      const category = String(body.aircraft_category || aircraft?.category || "LIGHT").toUpperCase();
      const reference = fallback[category as keyof typeof fallback] || fallback.LIGHT;
      aircraft = aircraft || { model: reference.label, category, category_label: reference.label, seats: reference.seats, range_km: reference.range, speed_kmh: reference.speed, hourly_rate_usd: reference.rate, rate_source: "CATEGORY_REFERENCE", image_url: null };
      if (pax > aircraft.seats) return send(422, { ok: false, error: "CAPACITY_EXCEEDED", message: "This aircraft is not large enough for the passenger count.", aircraft_capacity: aircraft.seats }, origin);
      const hoursAhead = (departure.getTime() - Date.now()) / 3600000;
      if (hoursAhead < 72) return send(422, { ok: false, error: "NOTICE_UNDER_72_HOURS", message: "This estimate tool is for departures at least 72 hours away. Use the urgent booking lane for earlier departures." }, origin);
      const distanceKm = Math.round(haversine(originAirport, destinationAirport));
      const directHours = distanceKm / aircraft.speed_kmh;
      const techStops = Math.max(0, Math.ceil(distanceKm / aircraft.range_km) - 1);
      const flightHours = directHours + techStops * 0.75;
      const base = flightHours * aircraft.hourly_rate_usd;
      const stopCost = techStops * 1200;
      const adjusted = (base + stopCost) * (1 + pax * 0.01);
      const logistics = clean(originAirport.country) !== clean(destinationAirport.country) ? 3500 : 1500;
      const oneWay = Math.round(adjusted + logistics);
      const total = body.trip_type === "ROUND_TRIP" ? oneWay * 2 : oneWay;
      const requestId = crypto.randomUUID();
      return send(200, {
        ok: true, quote_id: requestId, aircraft, route: { from: originAirport, to: destinationAirport, distance_km: distanceKm },
        flight_hours: Number(flightHours.toFixed(2)), technical_stops: techStops, passengers: pax,
        estimate_lower: total, estimate_upper: total + 4566, currency: "USD", is_preliminary: true,
        pricing_source: aircraft.rate_source,
        usage: { used: usedBefore, limit, remaining: Math.max(0, limit - usedBefore) },
        disclaimer: "Preliminary broker estimate only. No mission-code credit is consumed by an estimate. Final operator pricing may change with aircraft availability, repositioning, permits, fuel, handling, taxes and market conditions."
      }, origin);
    }
    return send(404, { ok: false, error: "BROKER_AIRCRAFT_ROUTE_NOT_FOUND" }, origin);
  } catch (error: any) {
    return send(Number(error?.status || 500), { ok: false, error: error?.message || "BROKER_AIRCRAFT_SERVICE_FAILED", ...(error?.detail ? { detail: error.detail } : {}) }, origin);
  }
}
