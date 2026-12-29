import { createClient } from "@supabase/supabase-js";
import type { Env } from "./index";

const send = (status: number, payload: unknown, origin: string) => new Response(JSON.stringify(payload), {
  status,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin",
    ...(origin ? { "Access-Control-Allow-Origin": origin } : {}),
  },
});

function isAllowedPath(method: string, path: string): boolean {
  if (method === "GET" && [
    "/api/v1/health", "/api/v1/fleet", "/api/v1/fx/usd-ngn",
    "/api/v1/airports/search", "/api/v1/weather", "/api/v1/sessions",
    "/api/v1/sessions/resolve",
  ].includes(path)) return true;
  if (method === "GET" && /^\/api\/v1\/sessions\/[A-Za-z0-9_-]{6,64}$/.test(path)) return true;
  if (method === "GET" && /^\/api\/v1\/missions\/[A-Za-z0-9_-]{4,80}\/relationship$/.test(path)) return true;
  if (method === "POST" && [
    "/api/v1/quotes/estimate", "/api/v1/suitability/check",
    "/api/v1/suitability/commit", "/api/v1/suitability/confirm-payment",
  ].includes(path)) return true;
  if (method === "PUT" && /^\/api\/v1\/sessions\/[A-Za-z0-9_-]{6,64}$/.test(path)) return true;
  return false;
}

export async function handleBrokerUrgentBookingProxy(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin") || "";
  const allowedOrigins = (env.BROKER_PORTAL_ORIGINS || "").split(",").map(value => value.trim()).filter(Boolean);
  if (!origin || !allowedOrigins.includes(origin)) return send(403, { ok: false, error: "BROKER_PORTAL_ORIGIN_DENIED" }, "");
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return send(503, { ok: false, error: "BROKER_MISSION_BRIDGE_NOT_CONFIGURED", missing_configuration: [ ...(!env.SUPABASE_URL ? ["SUPABASE_URL"] : []), ...(!env.SUPABASE_SERVICE_ROLE_KEY ? ["SUPABASE_SERVICE_ROLE_KEY"] : []) ], message: "The deployed broker-15d-wings Worker is missing required Supabase server configuration. Check secrets on this Worker, not only the frontend project." }, origin);
  }

  const bearer = (request.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!bearer) return send(401, { ok: false, error: "BROKER_AUTH_REQUIRED" }, origin);

  try {
    const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authResult, error: authError } = await admin.auth.getUser(bearer);
    const user = authResult?.user;
    if (authError || !user?.id || !user.email_confirmed_at) return send(401, { ok: false, error: "BROKER_AUTH_INVALID_OR_UNVERIFIED" }, origin);

    const { data: memberships, error: memberError } = await admin.from("broker_team_members")
      .select("id,broker_id,is_active,member_status,password_set_at,can_create_missions,team_admin")
      .eq("auth_user_id", user.id).limit(2);
    if (memberError) throw new Error("BROKER_MEMBERSHIP_LOOKUP_FAILED");
    if (memberships && memberships.length > 1) return send(409, { ok: false, error: "BROKER_MEMBERSHIP_SELECTION_REQUIRED" }, origin);

    let brokerId: string | null = null;
    let canCreate = true;
    if (memberships?.length === 1) {
      const member = memberships[0];
      if (!member.is_active || member.member_status !== "ACTIVE" || !member.password_set_at) {
        return send(403, { ok: false, error: "BROKER_TEAM_MEMBERSHIP_INACTIVE" }, origin);
      }
      brokerId = member.broker_id;
      canCreate = member.team_admin === true || member.can_create_missions === true;
    } else {
      const { data: principal, error } = await admin.from("brokers").select("id").eq("auth_user_id", user.id).maybeSingle();
      if (error || !principal?.id) return send(403, { ok: false, error: "BROKER_IDENTITY_NOT_FOUND" }, origin);
      brokerId = principal.id;
    }

    const { data: broker, error: brokerError } = await admin.from("brokers")
      .select("id,platform_access_status").eq("id", brokerId).maybeSingle();
    if (brokerError || !broker || broker.platform_access_status !== "ACTIVE") return send(403, { ok: false, error: "BROKER_ACCOUNT_NOT_ACTIVE" }, origin);

    const incomingUrl = new URL(request.url);
    const prefix = "/api/broker/booking/urgent";
    const upstreamPath = incomingUrl.pathname.slice(prefix.length) || "/";
    if (!isAllowedPath(request.method, upstreamPath)) return send(404, { ok: false, error: "URGENT_BOOKING_ROUTE_NOT_ALLOWED" }, origin);
    if (request.method !== "GET" && !canCreate) return send(403, { ok: false, error: "BROKER_MISSION_CREATION_NOT_AUTHORIZED" }, origin);

    const base = (env.URGENT_BOOKING_API_URL || "https://urgent.15dwings.com.ng").replace(/\/$/, "");
    const target = new URL(`${base}${upstreamPath}`);
    target.search = incomingUrl.search;
    const headers = new Headers({ Accept: "application/json" });
    const body = request.method === "GET" || request.method === "HEAD" ? undefined : await request.text();
    if (body) headers.set("Content-Type", request.headers.get("Content-Type") || "application/json");

    const upstream = await fetch(target.toString(), { method: request.method, headers, body, redirect: "manual" });
    const responseText = await upstream.text();
    return new Response(responseText, {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("Content-Type") || "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Vary": "Origin",
        "Access-Control-Allow-Origin": origin,
      },
    });
  } catch (error: any) {
    return send(502, { ok: false, error: error?.message || "URGENT_BOOKING_UPSTREAM_FAILED" }, origin);
  }
}
