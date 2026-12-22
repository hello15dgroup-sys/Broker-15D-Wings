import { ChatDO } from './ChatDO';
import { createClient } from '@supabase/supabase-js';
import { handleCommsAPI } from './CommsAPI';
import { handleBrokerMissionLink } from './BrokerMissionLinkAPI';
import { handleBrokerUrgentBookingProxy } from './BrokerBookingAPI';
import { handleBrokerAircraftAPI } from './BrokerAircraftAPI';
import { handleBrokerEvidenceUpload, handleBrokerIccEvidence, type DocumentIntelligenceBinding, type PrivateEvidenceBucket } from './BrokerComplianceAPI';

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
  OPERATOR_DOCS: PrivateEvidenceBucket;
  DOCUMENT_INTELLIGENCE?: DocumentIntelligenceBinding;
  BROKER_COMPLIANCE_SHARED_SECRET?: string;
  URGENT_BOOKING_API_URL?: string;
  AIRFIELDS_API_URL?: string;
  AIRFIELDS: { fetch(request: Request): Promise<Response> };
}


async function handleBrokerMissionTicket(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin") || "";
  const allowedOrigins = (env.BROKER_PORTAL_ORIGINS || "https://broker.15dwings.com.ng")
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

    const { data: members, error: memberError } = await admin
      .from("broker_team_members")
      .select("id, broker_id, is_active, member_status, can_create_missions, password_set_at")
      .eq("auth_user_id", user.id)
      .limit(2);
    if (memberError) throw memberError;

    // Membership takes precedence over any legacy broker principal row.
    // A revoked/inactive membership must never fall through to individual-broker access.
    if (members && members.length > 1) {
      return respond(403, { success: false, error: "BROKER_MEMBERSHIP_SELECTION_REQUIRED" });
    }

    if (members?.length === 1) {
      let member = members[0];
      if (!member.is_active || member.member_status !== "ACTIVE") {
        return respond(403, { success: false, error: "BROKER_TEAM_MEMBERSHIP_INACTIVE" });
      }
      if (!member.password_set_at) {
        return respond(403, { success: false, error: "BROKER_EMPLOYEE_PASSWORD_SETUP_REQUIRED" });
      }

      const { data: parentBroker, error: parentError } = await admin
        .from("brokers")
        .select("id, platform_access_status")
        .eq("id", member.broker_id)
        .maybeSingle();
      if (parentError) throw parentError;
      if (!parentBroker || parentBroker.platform_access_status !== "ACTIVE") {
        return respond(403, { success: false, error: "BROKER_ACCOUNT_SUSPENDED" });
      }

      brokerId = parentBroker.id;
      teamMemberId = member.id;
      canCreateMissions = member.can_create_missions === true;
    } else {
      const { data: principal, error: principalError } = await admin
        .from("brokers")
        .select("id, platform_access_status")
        .eq("auth_user_id", user.id)
        .maybeSingle();
      if (principalError) throw principalError;
      if (!principal) return respond(403, { success: false, error: "BROKER_IDENTITY_NOT_FOUND" });
      if (principal.platform_access_status !== "ACTIVE") {
        return respond(403, { success: false, error: "BROKER_ACCOUNT_SUSPENDED" });
      }
      brokerId = principal.id;
      canCreateMissions = true;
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


async function handleBrokerTeamManagement(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin") || "";
  const allowedOrigins = (env.BROKER_PORTAL_ORIGINS || "https://broker.15dwings.com.ng").split(",").map((v) => v.trim()).filter(Boolean);
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Vary": "Origin",
    ...(allowedOrigins.includes(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
  };
  const respond = (status: number, payload: Record<string, unknown>) =>
    new Response(JSON.stringify(payload), { status, headers });

  if (!origin || !allowedOrigins.includes(origin)) {
    return respond(403, { success: false, error: "BROKER_PORTAL_ORIGIN_DENIED" });
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return respond(503, { success: false, error: "BROKER_TEAM_SERVICE_NOT_CONFIGURED" });
  }

  const bearer = (request.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!bearer) return respond(401, { success: false, error: "BROKER_AUTH_REQUIRED" });

  try {
    const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authResult, error: authError } = await admin.auth.getUser(bearer);
    const actor = authResult?.user;
    if (authError || !actor?.id || !actor.email_confirmed_at) {
      return respond(401, { success: false, error: "BROKER_AUTH_INVALID_OR_UNVERIFIED" });
    }

    const body = await request.json() as Record<string, any>;
    const action = String(body?.action || "");

    // An invited employee activates only their own membership after Supabase has
    // confirmed the invited email. This is not an administrator-controlled shortcut.
    if (action === "activate_invitation") {
      const { data: memberships, error: membershipError } = await admin.from("broker_team_members")
        .select("id, broker_id, is_active, member_status")
        .eq("auth_user_id", actor.id).limit(2);
      if (membershipError) throw membershipError;
      if (!memberships?.length) return respond(404, { success: false, error: "BROKER_INVITATION_NOT_FOUND" });
      if (memberships.length !== 1) return respond(409, { success: false, error: "BROKER_MEMBERSHIP_SELECTION_REQUIRED" });
      const member = memberships[0];
      if (member.member_status === "ACTIVE" && member.is_active) {
        return respond(200, { success: true, activated: false });
      }
      if (member.member_status !== "INVITED" || !actor.email_confirmed_at) {
        return respond(403, { success: false, error: "BROKER_INVITATION_NOT_VERIFIED" });
      }
      const { data: parentBroker, error: parentError } = await admin.from("brokers")
        .select("id, platform_access_status").eq("id", member.broker_id).maybeSingle();
      if (parentError) throw parentError;
      if (!parentBroker || parentBroker.platform_access_status !== "ACTIVE") {
        return respond(403, { success: false, error: "BROKER_ACCOUNT_SUSPENDED" });
      }
      const { error: activateError } = await admin.from("broker_team_members").update({
        is_active: true, member_status: "ACTIVE", updated_at: new Date().toISOString(),
      }).eq("id", member.id).eq("auth_user_id", actor.id).eq("member_status", "INVITED");
      if (activateError) throw activateError;
      const { error: auditError } = await admin.from("broker_access_audit").insert({
        broker_id: member.broker_id, actor_auth_user_id: actor.id,
        subject_auth_user_id: actor.id, team_member_id: member.id,
        event_type: "BROKER_TEAM_INVITATION_ACCEPTED",
        event_details: { verified_email: true },
      });
      if (auditError) throw auditError;
      return respond(200, { success: true, activated: true });
    }

    // Invitation links establish a temporary verified session. Each employee must
    // set a private password before the organisation account can be used normally.
    if (action === "set_password") {
      const password = String(body.password || "");
      if (password.length < 12 || password.length > 128 || /\s/.test(password)) {
        return respond(400, { success: false, error: "PASSWORD_POLICY_FAILED", message: "Use a password of 12–128 characters without spaces." });
      }

      const { data: memberships, error: membershipError } = await admin.from("broker_team_members")
        .select("id, broker_id, is_active, member_status, password_set_at")
        .eq("auth_user_id", actor.id).limit(2);
      if (membershipError) throw membershipError;
      if (!memberships?.length) return respond(404, { success: false, error: "BROKER_TEAM_MEMBERSHIP_NOT_FOUND" });
      if (memberships.length !== 1) return respond(409, { success: false, error: "BROKER_MEMBERSHIP_SELECTION_REQUIRED" });
      const member = memberships[0];
      if (!member.is_active || member.member_status !== "ACTIVE") {
        return respond(403, { success: false, error: "BROKER_TEAM_MEMBERSHIP_INACTIVE" });
      }
      if (member.password_set_at) {
        return respond(409, { success: false, error: "BROKER_PASSWORD_ALREADY_INITIALISED" });
      }

      const { error: passwordError } = await admin.auth.admin.updateUserById(actor.id, { password });
      if (passwordError) throw passwordError;

      const passwordSetAt = new Date().toISOString();
      const { data: passwordUpdate, error: updateError } = await admin.from("broker_team_members")
        .update({ password_set_at: passwordSetAt, updated_at: passwordSetAt })
        .eq("id", member.id).eq("auth_user_id", actor.id)
        .is("password_set_at", null)
        .select("id").maybeSingle();
      if (updateError) throw updateError;
      if (!passwordUpdate?.id) {
        return respond(409, { success: false, error: "BROKER_PASSWORD_SETUP_STATE_CHANGED", message: "The employee credential state changed. Sign in again and retry." });
      }

      const { error: auditError } = await admin.from("broker_access_audit").insert({
        broker_id: member.broker_id,
        actor_auth_user_id: actor.id,
        subject_auth_user_id: actor.id,
        team_member_id: member.id,
        event_type: "BROKER_TEAM_MEMBER_PASSWORD_INITIALISED",
        event_details: { method: "verified_invitation" },
      });
      if (auditError) throw auditError;

      return respond(200, { success: true });
    }

    const { data: platformAdmin } = await admin.from("broker_platform_admins")
      .select("auth_user_id").eq("auth_user_id", actor.id).eq("is_active", true).maybeSingle();
    const isPlatformAdmin = Boolean(platformAdmin);

    let broker: any = null;
    let isOrganisationAdmin = false;

    const { data: memberships, error: membershipError } = await admin.from("broker_team_members")
      .select("id, broker_id, team_admin, is_active, member_status, password_set_at")
      .eq("auth_user_id", actor.id).limit(2);
    if (membershipError) throw membershipError;

    // If this identity belongs to an organisation, never fall back to a
    // separate broker principal (including any legacy shadow profile).
    if (memberships && memberships.length > 1) {
      return respond(403, { success: false, error: "BROKER_MEMBERSHIP_SELECTION_REQUIRED" });
    }

    if (memberships?.length === 1) {
      const membership = memberships[0];
      if (membership.is_active && membership.member_status === "ACTIVE" && membership.password_set_at && membership.team_admin) {
        const { data: parentBroker, error: parentError } = await admin.from("brokers")
          .select("id, account_type, platform_access_status, auth_user_id")
          .eq("id", membership.broker_id).maybeSingle();
        if (parentError) throw parentError;
        if (parentBroker?.platform_access_status === "ACTIVE") {
          broker = parentBroker;
          isOrganisationAdmin = true;
        }
      }
    } else {
      const { data: principal, error: principalError } = await admin.from("brokers")
        .select("id, account_type, platform_access_status, auth_user_id")
        .eq("auth_user_id", actor.id).maybeSingle();
      if (principalError) throw principalError;
      if (principal) {
        broker = principal;
        isOrganisationAdmin = true;
      }
    }

    if (isPlatformAdmin && body.brokerId) {
      const { data: selectedBroker, error: selectedError } = await admin.from("brokers")
        .select("id, account_type, platform_access_status, auth_user_id")
        .eq("id", String(body.brokerId)).maybeSingle();
      if (selectedError) throw selectedError;
      if (!selectedBroker) return respond(404, { success: false, error: "BROKER_NOT_FOUND" });
      broker = selectedBroker;
    }

    if (!broker) return respond(403, { success: false, error: "BROKER_ORGANISATION_ADMIN_REQUIRED" });
    if (!isPlatformAdmin && broker.platform_access_status !== "ACTIVE") {
      return respond(403, { success: false, error: "BROKER_ACCOUNT_SUSPENDED" });
    }
    if (!isPlatformAdmin && !isOrganisationAdmin) {
      return respond(403, { success: false, error: "BROKER_ORGANISATION_ADMIN_REQUIRED" });
    }

    const brokerId = broker.id as string;
    const audit = async (eventType: string, subjectUserId?: string | null, memberId?: string | null, details: Record<string, unknown> = {}) => {
      const { error } = await admin.from("broker_access_audit").insert({
        broker_id: brokerId,
        actor_auth_user_id: actor.id,
        subject_auth_user_id: subjectUserId || null,
        team_member_id: memberId || null,
        event_type: eventType,
        event_details: details,
      });
      if (error) throw error;
    };

    if (action === "list") {
      const { data, error } = await admin.from("broker_team_members")
        .select("id, email, full_name, role, team_admin, can_create_missions, is_active, member_status, invited_at, created_at")
        .eq("broker_id", brokerId).order("created_at", { ascending: true });
      if (error) throw error;
      return respond(200, { success: true, brokerId, accountType: broker.account_type, members: data || [] });
    }

    if (action === "invite") {
      if (broker.account_type !== "ORGANIZATION") {
        return respond(409, { success: false, error: "TEAM_MEMBERS_REQUIRE_ORGANISATION_ACCOUNT" });
      }
      const email = String(body.email || "").trim().toLowerCase();
      const fullName = String(body.fullName || "").trim();
      const allowedRoles = ["LEAD_BROKER", "CHARTER_DISPATCHER", "JUNIOR_BROKER", "COMMISSION_ANALYST"];
      const role = allowedRoles.includes(String(body.role || "")) ? String(body.role) : "JUNIOR_BROKER";
      if (!email.includes("@") || fullName.length < 2) {
        return respond(400, { success: false, error: "VALIDATION_ERROR", message: "A valid employee email and full name are required." });
      }
      const { data: existing } = await admin.from("broker_team_members")
        .select("id").eq("broker_id", brokerId).ilike("email", email).maybeSingle();
      if (existing) return respond(409, { success: false, error: "TEAM_MEMBER_ALREADY_EXISTS" });

      const { data: inviteResult, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
        redirectTo: "https://broker.15dwings.com.ng",
        data: { full_name: fullName, broker_invitation: true, broker_id: brokerId },
      });
      if (inviteError || !inviteResult?.user?.id) {
        return respond(409, {
          success: false,
          error: "EMPLOYEE_INVITATION_FAILED",
          message: inviteError?.message || "The invitation could not be issued. The email may already belong to an existing 15D account.",
        });
      }

      const { data: member, error: insertError } = await admin.from("broker_team_members").insert({
        broker_id: brokerId,
        auth_user_id: inviteResult.user.id,
        email,
        full_name: fullName,
        role,
        team_admin: body.teamAdmin === true,
        can_create_missions: body.canCreateMissions === true,
        is_active: false,
        member_status: "INVITED",
        invited_by_auth_user_id: actor.id,
      }).select("id, email, full_name, role, team_admin, can_create_missions, is_active, member_status, invited_at").single();
      if (insertError) {
        await admin.auth.admin.deleteUser(inviteResult.user.id).catch(() => undefined);
        throw insertError;
      }
      await audit("BROKER_TEAM_MEMBER_INVITED", inviteResult.user.id, member.id, {
        role, team_admin: member.team_admin, can_create_missions: member.can_create_missions,
      });
      return respond(200, { success: true, member });
    }

    if (action === "permissions" || action === "revoke" || action === "reactivate") {
      if (broker.account_type !== "ORGANIZATION" && !isPlatformAdmin) {
        return respond(409, { success: false, error: "TEAM_MEMBERS_REQUIRE_ORGANISATION_ACCOUNT" });
      }
      const memberId = String(body.memberId || "");
      if (!memberId) return respond(400, { success: false, error: "TEAM_MEMBER_ID_REQUIRED" });
      const { data: member, error: memberError } = await admin.from("broker_team_members")
        .select("id, broker_id, auth_user_id, team_admin, can_create_missions, is_active, member_status")
        .eq("id", memberId).eq("broker_id", brokerId).maybeSingle();
      if (memberError) throw memberError;
      if (!member) return respond(404, { success: false, error: "TEAM_MEMBER_NOT_FOUND" });

      if (action === "permissions") {
        if (member.team_admin === true && body.teamAdmin === false) {
          const { count, error: adminCountError } = await admin.from("broker_team_members")
            .select("id", { count: "exact", head: true })
            .eq("broker_id", brokerId)
            .eq("team_admin", true)
            .eq("is_active", true)
            .eq("member_status", "ACTIVE")
            .neq("id", memberId);
          if (adminCountError) throw adminCountError;
          if ((count || 0) === 0) {
            return respond(409, { success: false, error: "LAST_ORGANISATION_ADMIN_REQUIRED" });
          }
        }
        const patch: Record<string, unknown> = {};
        if (typeof body.teamAdmin === "boolean") patch.team_admin = body.teamAdmin;
        if (typeof body.canCreateMissions === "boolean") patch.can_create_missions = body.canCreateMissions;
        if (typeof body.role === "string") {
          const allowedRoles = ["LEAD_BROKER", "CHARTER_DISPATCHER", "JUNIOR_BROKER", "COMMISSION_ANALYST"];
          if (!allowedRoles.includes(body.role)) return respond(400, { success: false, error: "INVALID_TEAM_ROLE" });
          patch.role = body.role;
        }
        if (!Object.keys(patch).length) return respond(400, { success: false, error: "NO_PERMISSION_CHANGES_SUPPLIED" });
        const { data: updated, error: updateError } = await admin.from("broker_team_members")
          .update({ ...patch, updated_at: new Date().toISOString() })
          .eq("id", memberId).eq("broker_id", brokerId)
          .select("id, email, full_name, role, team_admin, can_create_missions, is_active, member_status").single();
        if (updateError) throw updateError;
        await audit("BROKER_TEAM_MEMBER_PERMISSIONS_CHANGED", member.auth_user_id, memberId, patch);
        return respond(200, { success: true, member: updated });
      }

      if (action === "revoke") {
        if (member.team_admin === true && member.is_active && member.member_status === "ACTIVE") {
          const { count, error: adminCountError } = await admin.from("broker_team_members")
            .select("id", { count: "exact", head: true })
            .eq("broker_id", brokerId)
            .eq("team_admin", true)
            .eq("is_active", true)
            .eq("member_status", "ACTIVE")
            .neq("id", memberId);
          if (adminCountError) throw adminCountError;
          if ((count || 0) === 0) {
            return respond(409, { success: false, error: "LAST_ORGANISATION_ADMIN_REQUIRED" });
          }
        }
        const { error: updateError } = await admin.from("broker_team_members").update({
          is_active: false, member_status: "REVOKED",
          revoked_at: new Date().toISOString(), revoked_by_auth_user_id: actor.id,
          updated_at: new Date().toISOString(),
        }).eq("id", memberId).eq("broker_id", brokerId);
        if (updateError) throw updateError;
        await audit("BROKER_TEAM_MEMBER_REVOKED", member.auth_user_id, memberId);
        return respond(200, { success: true });
      }

      if (member.member_status === "INVITED") {
        return respond(409, { success: false, error: "BROKER_INVITATION_STILL_PENDING" });
      }
      if (!["REVOKED", "SUSPENDED"].includes(member.member_status) || !member.auth_user_id) {
        return respond(409, { success: false, error: "BROKER_TEAM_MEMBER_REINVITATION_REQUIRED" });
      }
      const { data: invitedUser, error: invitedUserError } = await admin.auth.admin.getUserById(member.auth_user_id);
      if (invitedUserError) throw invitedUserError;
      if (!invitedUser?.user?.email_confirmed_at) {
        return respond(409, { success: false, error: "BROKER_TEAM_MEMBER_EMAIL_NOT_VERIFIED" });
      }
      const { error: updateError } = await admin.from("broker_team_members").update({
        is_active: true, member_status: "ACTIVE", revoked_at: null,
        revoked_by_auth_user_id: null, updated_at: new Date().toISOString(),
      }).eq("id", memberId).eq("broker_id", brokerId);
      if (updateError) throw updateError;
      await audit("BROKER_TEAM_MEMBER_REACTIVATED", member.auth_user_id, memberId);
      return respond(200, { success: true });
    }

    if (action === "set_account_type") {
      if (!isPlatformAdmin) return respond(403, { success: false, error: "15D_PLATFORM_ADMIN_REQUIRED" });
      const accountType = String(body.accountType || "");
      if (!["INDIVIDUAL", "ORGANIZATION"].includes(accountType)) {
        return respond(400, { success: false, error: "INVALID_BROKER_ACCOUNT_TYPE" });
      }
      if (accountType === "INDIVIDUAL") {
        const { count, error: countError } = await admin.from("broker_team_members")
          .select("id", { count: "exact", head: true })
          .eq("broker_id", brokerId)
          .not("member_status", "in", '("REVOKED","SUSPENDED")');
        if (countError) throw countError;
        if ((count || 0) > 0) {
          return respond(409, {
            success: false,
            error: "ACTIVE_OR_PENDING_TEAM_MEMBERS_PREVENT_INDIVIDUAL_CONVERSION",
            message: "Revoke or resolve every active and pending employee membership before converting this organisation to an individual broker account.",
          });
        }
      }
      const { error } = await admin.from("brokers").update({ account_type: accountType }).eq("id", brokerId);
      if (error) throw error;
      await audit("BROKER_ACCOUNT_TYPE_CHANGED", broker.auth_user_id, null, { account_type: accountType });
      return respond(200, { success: true, accountType });
    }

    if (action === "suspend" || action === "reinstate") {
      if (!isPlatformAdmin) return respond(403, { success: false, error: "15D_PLATFORM_ADMIN_REQUIRED" });
      const status = action === "suspend" ? "SUSPENDED" : "ACTIVE";
      const { error } = await admin.from("brokers").update({
        platform_access_status: status,
        platform_status_changed_at: new Date().toISOString(),
        platform_status_changed_by: actor.id,
      }).eq("id", brokerId);
      if (error) throw error;

      // Existing Supabase JWTs cannot be forcibly invalidated by user ID alone.
      // Platform status is checked on every sensitive server action, so suspended
      // accounts lose broker capabilities immediately while their JWTs expire normally.
      await audit(action === "suspend" ? "BROKER_PLATFORM_SUSPENDED" : "BROKER_PLATFORM_REINSTATED", broker.auth_user_id, null, { status });
      return respond(200, { success: true, platformAccessStatus: status });
    }

    return respond(400, { success: false, error: "UNKNOWN_BROKER_TEAM_ACTION" });
  } catch (error: any) {
    return respond(500, { success: false, error: "BROKER_TEAM_OPERATION_FAILED" });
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

    if (url.pathname === "/api/broker/compliance/documents" && request.method === "POST") {
      return handleBrokerEvidenceUpload(request, env);
    }

    if (url.pathname.startsWith("/api/icc/compliance/brokers/")) {
      return handleBrokerIccEvidence(request, env);
    }

    if (url.pathname.startsWith("/api/broker/booking/urgent/")) {
      return handleBrokerUrgentBookingProxy(request, env);
    }

    if (url.pathname.startsWith("/api/broker/aircraft/")) {
      return handleBrokerAircraftAPI(request, env);
    }

    if (url.pathname === "/api/broker/mission-link" && request.method === "POST") {
      return handleBrokerMissionLink(request, env);
    }

    if (url.pathname === "/api/broker/mission-ticket" && request.method === "POST") {
      return handleBrokerMissionTicket(request, env);
    }

    if (url.pathname === "/api/broker/team" && request.method === "POST") {
      return handleBrokerTeamManagement(request, env);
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

    // Legacy backend auth/profile stubs are disabled. Supabase Auth is authoritative.
    if (url.pathname.startsWith("/api/auth/") || url.pathname === "/api/brokers/active") {
      return new Response(JSON.stringify({
        success: false,
        error: "LEGACY_AUTH_ENDPOINT_DISABLED",
        message: "Use verified Supabase Auth and broker identity resolution.",
      }), {
        status: 410,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
      });
    }

    // Public, non-secret configuration status for the authenticated broker dashboard.
    // This endpoint exposes only booleans and fixed API base URLs, never secret values.
    if (url.pathname === "/api/system/config" && request.method === "GET") {
      const origin = request.headers.get("Origin") || "";
      const allowedOrigins = (env.BROKER_PORTAL_ORIGINS || "https://broker.15dwings.com.ng").split(",").map(value => value.trim()).filter(Boolean);
      const headers = {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Vary": "Origin",
        ...(allowedOrigins.includes(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
      };
      if (!origin || !allowedOrigins.includes(origin)) {
        return new Response(JSON.stringify({ ok: false, error: "BROKER_PORTAL_ORIGIN_DENIED" }), { status: 403, headers });
      }
      const supabaseUrlReady = Boolean(env.SUPABASE_URL);
      const supabaseKeyReady = Boolean(env.SUPABASE_SERVICE_ROLE_KEY);
      const mailRelayReady = Boolean(env.GAS_WEBHOOK_URL);
      const missing: string[] = [];
      if (!supabaseUrlReady) missing.push("SUPABASE_URL");
      if (!supabaseKeyReady) missing.push("SUPABASE_SERVICE_ROLE_KEY");
      const mailMissing = [...missing];
      if (!mailRelayReady) mailMissing.push("GAS_WEBHOOK_URL");
      return new Response(JSON.stringify({
        ok: true,
        checkedAt: new Date().toISOString(),
        services: {
          missionBridge: { ready: supabaseUrlReady && supabaseKeyReady, missing },
          premiumMailer: {
            identityReady: supabaseUrlReady && supabaseKeyReady,
            deliveryReady: supabaseUrlReady && supabaseKeyReady && mailRelayReady,
            missing: mailMissing,
          },
          standardBooking: { configured: true, baseUrl: "https://bookingapi.15dwingsltd.workers.dev" },
          urgentBooking: { configured: true, baseUrl: "https://urgent.15dwings.com.ng" },
        },
      }), { status: 200, headers });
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
