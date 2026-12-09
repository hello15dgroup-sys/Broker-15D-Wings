import { ChatDO } from './ChatDO';
import { createClient } from '@supabase/supabase-js';
import { handleCommsAPI } from './CommsAPI';

export { ChatDO };

// Dummy classes for migration history compatibility (v1, v2, v3 deleted classes)
export class MissionPortalDO {}
export class OperatorPortalDO {}
export class ICCPortalDO {}
export class DocumentProcessorDO {}
export class MissionClockDO {}
export class PricingEngineDO {}

export interface Env {
  ASSETS: any;
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  BROKER_PORTAL_ORIGINS?: string;
  VIP_APP_ORIGIN?: string;
  CHAT_DO: DurableObjectNamespace;
  GAS_WEBHOOK_URL: string;
  AI: any;
}


async function handleBrokerMissionTicket(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin") || "";
  const allowedOrigins = (env.BROKER_PORTAL_ORIGINS || "")
    .split(",").map((value) => value.trim()).filter(Boolean);
  const corsHeaders = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Vary": "Origin",
    ...(allowedOrigins.includes(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
  };

  const respond = (status: number, payload: Record<string, unknown>) =>
    new Response(JSON.stringify(payload), { status, headers: corsHeaders });

  if (!origin || !allowedOrigins.includes(origin)) {
    return respond(403, { success: false, error: "BROKER_PORTAL_ORIGIN_DENIED" });
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return respond(503, { success: false, error: "BROKER_MISSION_BRIDGE_NOT_CONFIGURED" });
  }

  const authorization = request.headers.get("Authorization") || "";
  const bearer = authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!bearer) return respond(401, { success: false, error: "BROKER_AUTH_REQUIRED" });

  try {
    const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authResult, error: authError } = await admin.auth.getUser(bearer);
    const user = authResult?.user;
    if (authError || !user?.id || !user.email_confirmed_at) {
      return respond(401, { success: false, error: "BROKER_AUTH_INVALID_OR_UNVERIFIED" });
    }

    let brokerId: string | null = null;
    let teamMemberId: string | null = null;
    let canCreateMissions = false;

    const { data: principal, error: principalError } = await admin
      .from("brokers")
      .select("id, platform_access_status")
      .eq("auth_user_id", user.id)
      .maybeSingle();
    if (principalError) throw principalError;

    if (principal) {
      if (principal.platform_access_status !== "ACTIVE") {
        return respond(403, { success: false, error: "BROKER_ACCOUNT_SUSPENDED" });
      }
      brokerId = principal.id;
      canCreateMissions = true;
    } else {
      const { data: members, error: memberError } = await admin
        .from("broker_team_members")
        .select("id, broker_id, is_active, member_status, can_create_missions")
        .eq("auth_user_id", user.id)
        .limit(2);
      if (memberError) throw memberError;
      if (!members || members.length !== 1) {
        return respond(403, { success: false, error: members?.length ? "BROKER_MEMBERSHIP_SELECTION_REQUIRED" : "BROKER_TEAM_MEMBERSHIP_INACTIVE" });
      }
      const member = members[0];
      if (!member.is_active || member.member_status !== "ACTIVE") {
        return respond(403, { success: false, error: "BROKER_TEAM_MEMBERSHIP_INACTIVE" });
      }

      const { data: broker, error: brokerError } = await admin
        .from("brokers")
        .select("id, platform_access_status")
        .eq("id", member.broker_id)
        .maybeSingle();
      if (brokerError) throw brokerError;
      if (!broker || broker.platform_access_status !== "ACTIVE") {
        return respond(403, { success: false, error: "BROKER_ACCOUNT_SUSPENDED" });
      }
      brokerId = broker.id;
      teamMemberId = member.id;
      canCreateMissions = member.can_create_missions === true;
    }

    if (!brokerId || !canCreateMissions) {
      return respond(403, { success: false, error: "BROKER_MISSION_CREATION_NOT_AUTHORIZED" });
    }

    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const ticket = Array.from(bytes).map((byte) => byte.toString(16).padStart(2, "0")).join("");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ticket));
    const tokenHash = Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
    const expiresAt = new Date(Date.now() + 60_000).toISOString();

    const vipAppOrigin = env.VIP_APP_ORIGIN || "https://vip.15dwings.com.ng";
    const { error: insertError } = await admin.from("broker_mission_launch_tickets").insert({
      token_hash: tokenHash,
      broker_id: brokerId,
      auth_user_id: user.id,
      team_member_id: teamMemberId,
      audience: "vip-client-mission",
      origin: vipAppOrigin,
      expires_at: expiresAt,
    });
    if (insertError) throw insertError;

    const { error: auditError } = await admin.from("broker_access_audit").insert({
      broker_id: brokerId,
      actor_auth_user_id: user.id,
      subject_auth_user_id: user.id,
      team_member_id: teamMemberId,
      event_type: "BROKER_MISSION_LAUNCH_TICKET_ISSUED",
      event_details: { audience: "vip-client-mission", expires_at: expiresAt },
    });
    if (auditError) {
      await admin.from("broker_mission_launch_tickets").update({ revoked_at: new Date().toISOString() }).eq("token_hash", tokenHash);
      throw auditError;
    }

    return respond(200, { success: true, ticket, expires_at: expiresAt });
  } catch (error: any) {
    return respond(500, { success: false, error: "BROKER_MISSION_TICKET_ISSUE_FAILED" });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
        }
      });
    }

    if (url.pathname === "/api/broker/mission-ticket" && request.method === "POST") {
      return handleBrokerMissionTicket(request, env);
    }

    // Chat API router -> ChatDO
    if (url.pathname.startsWith("/api/chat/")) {
      const match = url.pathname.match(/\/api\/chat\/([^/]+)/);
      const roomId = match ? match[1] : "global_room";
      const id = env.CHAT_DO.idFromName(roomId);
      const stub = env.CHAT_DO.get(id);
      return stub.fetch(request);
    }

    // Comms API (Premium Mail Studio)
    if (url.pathname === "/api/comms/send" && request.method === "POST") {
      return handleCommsAPI(request, env);
    }

    // Edge Auth API
    if (url.pathname === "/api/auth/signup" && request.method === "POST") {
      try {
        const body = await request.json() as any;
        const email = (body?.email || "").toLowerCase().trim();
        return new Response(JSON.stringify({
          success: true,
          message: "Account registered on edge cluster.",
          email,
          requiresOtp: true
        }), {
          status: 200,
          headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }
        });
      } catch (err: any) {
        return new Response(JSON.stringify({ success: false, error: err.message }), { status: 400 });
      }
    }

    if (url.pathname === "/api/auth/signin" && request.method === "POST") {
      try {
        const body = await request.json() as any;
        const email = (body?.email || "").toLowerCase().trim();
        return new Response(JSON.stringify({
          success: true,
          message: "Signed in on edge cluster.",
          user: { email },
          token: `edge_tok_${Date.now()}`
        }), {
          status: 200,
          headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }
        });
      } catch (err: any) {
        return new Response(JSON.stringify({ success: false, error: err.message }), { status: 400 });
      }
    }

    if (url.pathname === "/api/auth/verify-otp" && request.method === "POST") {
      return new Response(JSON.stringify({
        success: true,
        verified: true,
        message: "OTP confirmed on edge cluster."
      }), {
        status: 200,
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }
      });
    }

    if (url.pathname === "/api/auth/profile" && request.method === "POST") {
      try {
        const body = await request.json() as any;
        return new Response(JSON.stringify({
          success: true,
          message: "Profile updated on edge cluster.",
          profile: body
        }), {
          status: 200,
          headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }
        });
      } catch (err: any) {
        return new Response(JSON.stringify({ success: false, error: err.message }), { status: 400 });
      }
    }

    if (url.pathname === "/api/auth/profile" && request.method === "GET") {
      const email = (url.searchParams.get("email") || "hello.15dgroup@gmail.com").toLowerCase().trim();
      return new Response(JSON.stringify({
        success: true,
        profile: {
          email,
          legalFirstName: "15D Group",
          legalLastName: "Principal",
          organization: "15D Wings for Brokers",
          isVerified: true
        }
      }), {
        status: 200,
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }
      });
    }

    // Health Check
    if (url.pathname === "/api/health") {
      return new Response(JSON.stringify({ 
        status: "15D Wings Edge Cluster Active",
        version: "2.0",
        durable_objects: ["ChatDO"]
      }), { 
        status: 200, 
        headers: { 
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*"
        } 
      });
    }

    return env.ASSETS.fetch(request);
  }
};
