import { createClient } from "@supabase/supabase-js";
import type { Env } from "./index";

const reply = (status: number, body: Record<string, unknown>, origin: string) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin",
    ...(origin ? { "Access-Control-Allow-Origin": origin } : {}),
  },
});

export async function handleBrokerMissionLink(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin") || "";
  const allowed = (env.BROKER_PORTAL_ORIGINS || "").split(",").map(value => value.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return reply(403, { success: false, error: "BROKER_PORTAL_ORIGIN_DENIED" }, "");
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return reply(503, { success: false, error: "BROKER_MISSION_BRIDGE_NOT_CONFIGURED", missing_configuration: [ ...(!env.SUPABASE_URL ? ["SUPABASE_URL"] : []), ...(!env.SUPABASE_SERVICE_ROLE_KEY ? ["SUPABASE_SERVICE_ROLE_KEY"] : []) ], message: "The deployed broker-15d-wings Worker is missing required Supabase server configuration. Check secrets on this Worker, not only the frontend project." }, origin);
  }

  const bearer = (request.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!bearer) return reply(401, { success: false, error: "BROKER_AUTH_REQUIRED" }, origin);

  try {
    const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authResult, error: authError } = await admin.auth.getUser(bearer);
    const user = authResult?.user;
    if (authError || !user?.id || !user.email_confirmed_at) {
      return reply(401, { success: false, error: "BROKER_AUTH_INVALID_OR_UNVERIFIED" }, origin);
    }

    const { data: memberships, error: memberError } = await admin.from("broker_team_members")
      .select("id,broker_id,is_active,member_status,password_set_at,can_create_missions")
      .eq("auth_user_id", user.id).limit(2);
    if (memberError) throw new Error("BROKER_MEMBERSHIP_LOOKUP_FAILED");
    if (memberships && memberships.length > 1) return reply(409, { success: false, error: "BROKER_MEMBERSHIP_SELECTION_REQUIRED" }, origin);

    let brokerId: string | null = null;
    let teamMemberId: string | null = null;
    if (memberships?.length === 1) {
      const member = memberships[0];
      if (!member.is_active || member.member_status !== "ACTIVE" || !member.password_set_at) {
        return reply(403, { success: false, error: "BROKER_TEAM_MEMBERSHIP_INACTIVE" }, origin);
      }
      if (member.can_create_missions !== true) return reply(403, { success: false, error: "BROKER_MISSION_CREATION_NOT_AUTHORIZED" }, origin);
      teamMemberId = member.id;
      brokerId = member.broker_id;
    } else {
      const { data: principal, error } = await admin.from("brokers")
        .select("id").eq("auth_user_id", user.id).maybeSingle();
      if (error || !principal?.id) return reply(403, { success: false, error: "BROKER_IDENTITY_NOT_FOUND" }, origin);
      brokerId = principal.id;
    }

    const { data: broker, error: brokerError } = await admin.from("brokers")
      .select("id,platform_access_status").eq("id", brokerId).maybeSingle();
    if (brokerError || !broker || broker.platform_access_status !== "ACTIVE") {
      return reply(403, { success: false, error: "BROKER_ACCOUNT_NOT_ACTIVE" }, origin);
    }

    const body = await request.json() as Record<string, unknown>;
    const missionId = String(body.missionId || "").trim().slice(0, 80);
    if (!missionId) return reply(400, { success: false, error: "MISSION_ID_REQUIRED" }, origin);

    const { data: mission, error: missionError } = await admin.from("missions")
      .select("id,broker_id").eq("id", missionId).maybeSingle();
    if (missionError) throw new Error("BROKER_MISSION_LOOKUP_FAILED");
    if (!mission) {
      return reply(202, { success: false, linked: false, error: "MISSION_NOT_VISIBLE_YET", message: "The booking service accepted the request, but its mission record is not available to link yet. Retry the link shortly." }, origin);
    }
    if (mission.broker_id && mission.broker_id !== brokerId) {
      return reply(409, { success: false, error: "MISSION_ALREADY_LINKED_TO_ANOTHER_BROKER" }, origin);
    }

    if (!mission.broker_id) {
      const { data: updated, error: updateError } = await admin.from("missions")
        .update({ broker_id: brokerId })
        .eq("id", missionId).is("broker_id", null)
        .select("id,broker_id").maybeSingle();
      if (updateError) throw new Error("BROKER_MISSION_LINK_FAILED");
      if (!updated?.id) {
        const { data: latest } = await admin.from("missions").select("id,broker_id").eq("id", missionId).maybeSingle();
        if (latest?.broker_id !== brokerId) return reply(409, { success: false, error: "BROKER_MISSION_LINK_CONFLICT" }, origin);
      }
    }

    await admin.from("broker_access_audit").insert({
      broker_id: brokerId,
      actor_auth_user_id: user.id,
      subject_auth_user_id: user.id,
      team_member_id: teamMemberId,
      event_type: "BROKER_MISSION_LINKED",
      event_details: { mission_id: missionId, source: "broker_native_booking" },
    });

    return reply(200, { success: true, linked: true, missionId, brokerId }, origin);
  } catch (error: any) {
    const code = error?.message || "BROKER_MISSION_LINK_FAILED";
    return reply(500, { success: false, error: code }, origin);
  }
}
