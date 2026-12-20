import { supabase } from "./supabase";
import { BOOKING_API_BASE, calculateQuote, dispatchMission, type ManifestInput, type QuoteRequestPayload } from "./bookingApi";

export const URGENT_BOOKING_BASE = "https://urgent.15dwings.com.ng";

export function toOffsetIso(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error("Choose a valid departure date and time.");
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  const hours = String(Math.floor(Math.abs(offset) / 60)).padStart(2, "0");
  const minutes = String(Math.abs(offset) % 60).padStart(2, "0");
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
  return `${local}${sign}${hours}:${minutes}`;
}

export function createMissionId(prefix = "15D-SUB72") {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return `${prefix}-${Array.from(bytes, byte => alphabet[byte % alphabet.length]).join("")}`;
}

export function createSessionId() {
  return `15D-SESS-${crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

async function urgentRequest(path: string, method = "GET", body?: unknown) {
  const { data, error } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (error || !token) throw new Error("Your broker session has expired. Sign in again.");
  const response = await fetch(`/api/broker/booking/urgent${path}`, {
    method,
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.ok === false) {
    throw new Error(result.message || result.error?.message || result.error || `Urgent booking service returned ${response.status}.`);
  }
  return result;
}

async function brokerAuthenticatedRequest(path: string, method = "GET", body?: unknown) {
  const { data, error } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (error || !token) throw new Error("Your broker session has expired. Sign in again.");
  const response = await fetch(path, {
    method,
    headers: { Accept: "application/json", Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.ok === false) throw new Error(result.message || result.error || `Broker aircraft service returned ${response.status}.`);
  return result;
}

export const brokerBookingApi = {
  standardBase: BOOKING_API_BASE,
  urgentBase: URGENT_BOOKING_BASE,
  aircraftUsage: () => brokerAuthenticatedRequest("/api/broker/aircraft/usage"),
  aircraftSearch: (query: string) => brokerAuthenticatedRequest("/api/broker/aircraft/search?q=" + encodeURIComponent(query)),
  aircraftAirports: (query: string) => brokerAuthenticatedRequest("/api/broker/aircraft/airports?q=" + encodeURIComponent(query)),
  aircraftEstimate: (payload: Record<string, unknown>) => brokerAuthenticatedRequest("/api/broker/aircraft/estimate", "POST", payload),
  consumeMissionCode: (missionCode: string, snapshot: Record<string, unknown> = {}) => brokerAuthenticatedRequest("/api/broker/mission/consume", "POST", { mission_code: missionCode, snapshot }),
  quoteStandard: (payload: QuoteRequestPayload) => calculateQuote(payload),
  dispatchStandard: (payload: Parameters<typeof dispatchMission>[0]) => dispatchMission(payload),
  urgentFleet: () => urgentRequest("/api/v1/fleet"),
  urgentAirportSearch: (query: string) => urgentRequest(`/api/v1/airports/search?q=${encodeURIComponent(query)}`),
  urgentFx: () => urgentRequest("/api/v1/fx/usd-ngn"),
  urgentEstimate: (payload: Record<string, unknown>) => urgentRequest("/api/v1/quotes/estimate", "POST", payload),
  urgentSuitability: (payload: Record<string, unknown>) => urgentRequest("/api/v1/suitability/check", "POST", payload),
  urgentCommit: (payload: Record<string, unknown>) => urgentRequest("/api/v1/suitability/commit", "POST", payload),
  urgentConfirmPayment: (payload: { mission_id: string; session_id: string }) => urgentRequest("/api/v1/suitability/confirm-payment", "POST", payload),
  saveUrgentSession: (sessionId: string, payload: Record<string, unknown>) => urgentRequest(`/api/v1/sessions/${encodeURIComponent(sessionId)}`, "PUT", payload),
};

export async function linkMissionToBroker(missionId: string) {
  const { data, error } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (error || !token) throw new Error("Your broker session has expired. Sign in again.");
  const response = await fetch("/api/broker/mission-link", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ missionId }),
    cache: "no-store",
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.success !== true) {
    if (response.status === 202) return result;
    throw new Error(result.message || result.error || "The mission was created but could not be linked to your broker account.");
  }
  return result;
}

export function makeStandardManifest(input: {
  adults: number; children: number; infants: number; hasPets: boolean; petDetails: string; petWeightKg: number; luggageInfo: string;
}): ManifestInput {
  return {
    adults: input.adults,
    children: input.children,
    infants: input.infants,
    hasPets: input.hasPets,
    petDetails: input.hasPets ? input.petDetails || "Authorized VIP Pets" : "None",
    petWeightKg: input.hasPets ? input.petWeightKg : 0,
    luggageInfo: input.luggageInfo || "Standard VIP Luggage",
    cateringPreference: "STANDARD",
    hazmatDeclaration: "NONE",
    medicalAssistance: "NO",
  };
}
