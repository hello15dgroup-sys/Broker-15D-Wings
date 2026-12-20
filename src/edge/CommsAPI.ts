import { createClient } from "@supabase/supabase-js";
import type { Env } from "./index";

type MailMode = "INTRODUCTION" | "MISSION_UPDATE" | "INTERNAL_AUDIT" | "OPERATOR_INVITATION";

const json = (status: number, body: Record<string, unknown>, origin = "") =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Vary": "Origin",
      ...(origin ? { "Access-Control-Allow-Origin": origin } : {}),
    },
  });

const clean = (value: unknown, max = 4000) =>
  String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);

const escapeHtml = (value: unknown) => String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").slice(0, 12000)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const textToHtml = (value: string) => escapeHtml(value).replace(/\r?\n/g, "<br>");

const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

function buildEmailHtml(args: {
  brokerBrand: string;
  senderName: string;
  subject: string;
  message: string;
  mission?: any;
  credentials?: any;
}) {
  const mission = args.mission;
  const credentials = args.credentials;
  const missionBlock = mission ? `
    <section style="margin:24px 0;padding:20px;border:1px solid #dbe3ed;border-radius:14px;background:#f8fafc">
      <div style="font-size:11px;letter-spacing:1.4px;font-weight:700;color:#64748b">MISSION REFERENCE</div>
      <div style="font:700 18px monospace;color:#111827;margin:5px 0 14px">${escapeHtml(mission.id)}</div>
      <div style="font-size:13px;line-height:1.8;color:#334155">
        <strong>Route:</strong> ${escapeHtml(mission.route || "Pending")}<br>
        <strong>Schedule:</strong> ${escapeHtml(mission.schedule || "Pending")}<br>
        <strong>Passengers:</strong> ${escapeHtml(mission.passengers ?? "Not specified")}<br>
        <strong>Mission stage:</strong> ${escapeHtml(mission.status || "In progress")}
      </div>
      ${credentials?.ready ? `
        <div style="border-top:1px solid #dbe3ed;margin-top:14px;padding-top:14px;font-size:13px;line-height:1.8;color:#334155">
          <strong>Operating carrier:</strong> ${escapeHtml(credentials.operatorName)}<br>
          <strong>AOC holder:</strong> ${escapeHtml(credentials.aocHolderName)}<br>
          <strong>AOC number:</strong> ${escapeHtml(credentials.aocNumber)}<br>
          <strong>Authorised aircraft:</strong> ${escapeHtml(credentials.aircraftModel)} (${escapeHtml(credentials.tailNumber)})
        </div>` : `
        <div style="border-top:1px solid #dbe3ed;margin-top:14px;padding-top:14px;font-size:12px;line-height:1.6;color:#92400e">
          Operator and aircraft credentials have not passed the required independent verification checks. This is a mission coordination update, not a flight confirmation.
        </div>`}
    </section>` : "";

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
  <body style="margin:0;background:#f4f6f8;font-family:Arial,Helvetica,sans-serif;color:#172033">
    <div style="max-width:640px;margin:24px auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden">
      <header style="background:#080b10;padding:25px 30px;border-bottom:2px solid #1877f2">
        <div style="font-size:20px;font-weight:800;letter-spacing:2px;color:#fff">15D WINGS™</div>
        <div style="font-size:10px;letter-spacing:1.5px;color:#b8c5d6;margin-top:6px">DIGITAL AVIATION COORDINATION</div>
      </header>
      <main style="padding:30px">
        <div style="font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:#64748b;font-weight:700">Correspondence from ${escapeHtml(args.brokerBrand)}</div>
        <h1 style="font-size:22px;line-height:1.35;margin:12px 0 20px;color:#111827">${escapeHtml(args.subject)}</h1>
        <div style="font-size:14px;line-height:1.8;color:#334155">${textToHtml(args.message)}</div>
        ${missionBlock}
        <div style="margin-top:28px;padding-top:18px;border-top:1px solid #e2e8f0;font-size:13px;line-height:1.7;color:#334155">
          Regards,<br><strong>${escapeHtml(args.senderName)}</strong><br>${escapeHtml(args.brokerBrand)}
        </div>
      </main>
      <footer style="background:#f8fafc;padding:22px 30px;border-top:1px solid #e2e8f0;font-size:11px;line-height:1.65;color:#64748b">
        <strong style="color:#172033">15D Wings™</strong> is an aerotech and digital aviation coordination platform. It is not the aircraft operator. Any flight is operated by the appropriately authorised operating carrier.<br>
        This correspondence is sent through the 15D Wings™ platform on behalf of the identified broker.
      </footer>
    </div>
  </body></html>`;
}

async function resolveBrokerActor(request: Request, env: Env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = (env.BROKER_PORTAL_ORIGINS || "").split(",").map(v => v.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) throw new Error("BROKER_PORTAL_ORIGIN_DENIED");
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("MAIL_SERVICE_NOT_CONFIGURED");
  const bearer = (request.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!bearer) throw new Error("BROKER_AUTH_REQUIRED");

  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authResult, error: authError } = await admin.auth.getUser(bearer);
  const user = authResult?.user;
  if (authError || !user?.id || !user.email_confirmed_at || !user.email) throw new Error("BROKER_AUTH_INVALID_OR_UNVERIFIED");

  const { data: memberships, error: memberError } = await admin.from("broker_team_members")
    .select("id,broker_id,is_active,member_status,password_set_at,team_admin,can_create_missions,full_name")
    .eq("auth_user_id", user.id).limit(2);
  if (memberError) throw new Error("BROKER_MEMBERSHIP_LOOKUP_FAILED");
  if (memberships && memberships.length > 1) throw new Error("BROKER_MEMBERSHIP_AMBIGUOUS");

  let brokerId: string | null = null;
  let teamMemberId: string | null = null;
  let senderName = clean(user.user_metadata?.full_name || user.email.split("@")[0], 120);
  if (memberships?.length === 1) {
    const member = memberships[0];
    if (!member.is_active || member.member_status !== "ACTIVE" || !member.password_set_at) throw new Error("BROKER_TEAM_MEMBERSHIP_INACTIVE");
    if (member.team_admin !== true && member.can_create_missions !== true) throw new Error("BROKER_MAIL_NOT_AUTHORIZED");
    brokerId = member.broker_id;
    teamMemberId = member.id;
    senderName = clean(member.full_name || senderName, 120);
  } else {
    const { data: principal, error: principalError } = await admin.from("brokers")
      .select("id").eq("auth_user_id", user.id).maybeSingle();
    if (principalError || !principal?.id) throw new Error("BROKER_IDENTITY_NOT_FOUND");
    brokerId = principal.id;
  }

  const { data: broker, error: brokerError } = await admin.from("brokers")
    .select("id,email,full_name,company_name,organization,agency_name,referral_code,platform_access_status,account_type")
    .eq("id", brokerId).maybeSingle();
  if (brokerError || !broker || broker.platform_access_status !== "ACTIVE") throw new Error("BROKER_ACCOUNT_NOT_ACTIVE");

  const candidates = [broker.organization, broker.company_name, broker.agency_name]
    .map((v: unknown) => clean(v, 120))
    .filter((v: string) => v && !/^15d wings for brokers$/i.test(v));
  const profileName = clean(broker.full_name, 120);
  const brokerBrand = candidates[0] || (/^(15d group principal|15d wings for brokers)$/i.test(profileName) ? senderName : profileName) || senderName;
  return { admin, user, broker, brokerId, teamMemberId, senderName, brokerBrand, origin };
}

async function loadMission(admin: any, brokerId: string, missionId: string) {
  const { data: mission, error } = await admin.from("missions")
    .select("id,broker_id,client_name,client_email,status,legs,departure_airport,destination_airport,etd,pax,adults,children,infants,operator_id,created_at")
    .eq("id", missionId).maybeSingle();
  if (error || !mission || mission.broker_id !== brokerId) throw new Error("MISSION_NOT_FOUND_OR_NOT_OWNED");

  const legs = Array.isArray(mission.legs) ? mission.legs : [];
  const firstLeg = legs[0] || {};
  const route = `${mission.departure_airport || firstLeg.origin || firstLeg.from || "Pending"} → ${mission.destination_airport || firstLeg.destination || firstLeg.to || "Pending"}`;
  const scheduleValue = mission.etd || firstLeg.departure_time || firstLeg.date || null;
  const schedule = scheduleValue ? (new Date(scheduleValue).toString() === "Invalid Date" ? clean(scheduleValue, 120) : new Date(scheduleValue).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC") : "Pending";
  const passengers = Number(mission.pax ?? ((mission.adults || 0) + (mission.children || 0) + (mission.infants || 0))) || null;

  let credentials: any = { ready: false };
  const operatorId = clean(mission.operator_id, 100);
  if (operatorId) {
    const [{ data: operator }, { data: aocDocs }, { data: missionAircraft }, { data: assuranceRows }] = await Promise.all([
      admin.from("operators").select("operator_id,company_name,is_verified,is_active,status,compliance_status")
        .eq("operator_id", operatorId).maybeSingle(),
      admin.from("operator_document_records").select("organisation_id,document_number,expires_at,status,authenticity_status")
        .eq("stakeholder_id", operatorId).eq("stakeholder_type", "operator").eq("scope", "operator").eq("document_type", "AIR_OPERATOR_CERTIFICATE")
        .eq("status", "VERIFIED").in("authenticity_status", ["VERIFIED", "INDEPENDENTLY_VERIFIED"])
        .gt("expires_at", new Date().toISOString().slice(0, 10)).limit(1),
      admin.from("mission_aircraft").select("tail_number,model").eq("mission_id", missionId).limit(1),
      admin.from("mission_operator_assurance").select("pillar,assurance_status,verified_at,verified_by")
        .eq("mission_id", missionId).eq("operator_id", operatorId).in("pillar", ["AIRCRAFT", "SOURCE_CONFIDENCE"]),
    ]);

    const missionAssuranceReady = ["AIRCRAFT", "SOURCE_CONFIDENCE"].every(pillar =>
      (assuranceRows || []).some((row: any) => row.pillar === pillar && row.assurance_status === "VERIFIED" && Boolean(row.verified_at) && Boolean(row.verified_by))
    );
    const aocDoc = aocDocs?.[0] || null;
    let aocOrganisation: any = null;
    if (aocDoc?.organisation_id) {
      const { data } = await admin.from("organisations")
        .select("id,legal_name,trading_name,aoc_number,standing,closure_status,orm_operator_id")
        .eq("id", aocDoc.organisation_id).maybeSingle();
      aocOrganisation = data;
    }
    const organisationReady = Boolean(operator && aocDoc && aocOrganisation
      && aocOrganisation.orm_operator_id === operator.id
      && aocOrganisation.standing === "ACTIVE"
      && aocOrganisation.closure_status === "NONE"
      && Boolean(clean(aocOrganisation.legal_name, 180))
      && Boolean(clean(aocOrganisation.aoc_number, 100))
      && Boolean(clean(aocDoc.document_number, 100))
      && String(aocOrganisation.aoc_number || "").trim().toUpperCase() === String(aocDoc.document_number || "").trim().toUpperCase());
    const operatorReady = Boolean(operator && Boolean(clean(operator.company_name, 160)) && operator.is_verified === true && operator.is_active === true
      && operator.status === "ACTIVE"
      && ["VERIFIED", "APPROVED", "COMPLIANT"].includes(String(operator.compliance_status || "").toUpperCase())
      && aocDoc && organisationReady && missionAssuranceReady);

    if (operatorReady && missionAircraft?.[0]?.tail_number) {
      const { data: authorisations } = await admin.from("operator_aircraft_authorizations")
        .select("aircraft_id,verification_status,valid_from,valid_until,verified_at,verified_by")
        .eq("operator_id", operatorId).eq("verification_status", "VERIFIED")
        .not("verified_at", "is", null).not("verified_by", "is", null)
        .lte("valid_from", new Date().toISOString())
        .or(`valid_until.is.null,valid_until.gte.${new Date().toISOString()}`);
      const aircraftIds = (authorisations || []).map((a: any) => a.aircraft_id);
      if (aircraftIds.length) {
        const { data: fleet } = await admin.from("fleet_aircraft")
          .select("id,tail_number,model,operator_name,aoc_number,is_verified_aoc")
          .in("id", aircraftIds).eq("is_verified_aoc", true);
        const selected = (fleet || []).find((a: any) =>
          String(a.tail_number).trim().toUpperCase() === String(missionAircraft[0].tail_number).trim().toUpperCase()
          && (!missionAircraft[0].model || String(a.model).trim().toLowerCase() === String(missionAircraft[0].model).trim().toLowerCase())
          && String(a.operator_name).trim().toLowerCase() === String(operator.company_name).trim().toLowerCase()
          && String(a.aoc_number).trim().toUpperCase() === String(aocDoc.document_number).trim().toUpperCase()
          && String(a.aoc_number).trim().toUpperCase() === String(aocOrganisation.aoc_number).trim().toUpperCase()
        );
        if (selected) {
          const doc = aocDoc;
          credentials = {
            ready: true,
            operatorName: clean(operator.company_name, 160),
            aocHolderName: clean(aocOrganisation.legal_name, 180),
            aocNumber: clean(doc.document_number, 100),
            aircraftModel: clean(selected.model, 120),
            tailNumber: clean(selected.tail_number, 40),
          };
        }
      }
    }
  }

  return {
    mission: {
      id: mission.id,
      clientName: mission.client_name,
      clientEmail: mission.client_email,
      status: clean(mission.status, 80),
      route,
      schedule,
      passengers,
    },
    credentials,
  };
}

async function respondError(error: unknown, origin: string) {
  const code = error instanceof Error ? error.message : "MAIL_OPERATION_FAILED";
  const status =
    code === "BROKER_PORTAL_ORIGIN_DENIED" ? 403 :
    code === "BROKER_AUTH_REQUIRED" || code === "BROKER_AUTH_INVALID_OR_UNVERIFIED" ? 401 :
    code === "MISSION_NOT_FOUND_OR_NOT_OWNED" || code === "OPERATOR_INVITATION_NOT_FOUND" ? 404 :
    code === "BROKER_MAIL_NOT_AUTHORIZED" || code === "BROKER_TEAM_MEMBERSHIP_INACTIVE" || code === "BROKER_ACCOUNT_NOT_ACTIVE" || code === "OPERATOR_INVITATION_NOT_ALLOWED" || code === "INTERNAL_AUDIT_RECIPIENT_DENIED" ? 403 :
    code === "MAIL_SERVICE_NOT_CONFIGURED" || code === "MAIL_PROVIDER_NOT_CONFIGURED" ? 503 :
    code === "MAIL_PROVIDER_REJECTED" ? 502 :
    code === "MAIL_RATE_LIMIT_EXCEEDED" ? 429 :
    code === "DUPLICATE_EMAIL_RECENTLY_SENT" ? 409 :
    ["MAIL_OUTBOX_WRITE_FAILED", "MAIL_AUDIT_WRITE_FAILED", "MAIL_RATE_LIMIT_CHECK_FAILED", "BROKER_MEMBERSHIP_LOOKUP_FAILED", "OPERATOR_INVITATION_LOOKUP_FAILED"].includes(code) ? 500 : 400;
  return json(status, { success: false, error: code }, code === "BROKER_PORTAL_ORIGIN_DENIED" ? "" : origin);
}

export async function handleCommsAPI(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin") || "";
  try {
    const actor = await resolveBrokerActor(request, env);
    const body = await request.json() as Record<string, any>;
    const action = clean(body.action || "send", 30).toLowerCase();

    if (action === "preview") {
      const mode = clean(body.mode || "MISSION_UPDATE", 30).toUpperCase();
      if (mode === "INTRODUCTION") {
        const recipientName = clean(body.recipientName, 120);
        const recipientEmail = clean(body.recipientEmail, 254).toLowerCase();
        const subject = clean(body.subject, 180);
        const message = String(body.message ?? "").replace(/\\r\\n?/g, "\\n")
          .replace(/[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f]/g, "").trim().slice(0, 5000);
        if (!recipientName || !isEmail(recipientEmail) || !subject || !message) {
          return json(400, { success: false, error: "RECIPIENT_SUBJECT_AND_MESSAGE_REQUIRED" }, origin);
        }
        const htmlPreview = buildEmailHtml({
          brokerBrand: actor.brokerBrand,
          senderName: actor.senderName,
          subject,
          message,
        });
        return json(200, { success: true, recipientName, recipientEmail, subject, htmlPreview, brokerBrand: actor.brokerBrand }, origin);
      }

      const missionId = clean(body.missionId, 80);
      if (!missionId) return json(400, { success: false, error: "MISSION_ID_REQUIRED" }, origin);
      const result = await loadMission(actor.admin, actor.brokerId, missionId);
      const mission = result.mission;
      const credentials = result.credentials;
      const subject = `15D Wings™ Mission Update | ${missionId}`;
      const message = credentials.ready
        ? `Hello ${mission.clientName},\\n\\nThis is a coordination update about your 15D Wings™ mission ${missionId}.\\n\\nYour mission details are shown below. Operator and aircraft details are included only when independently verified.\\n\\nFor questions, reply to this email and reference ${missionId}.`
        : `Hello ${mission.clientName},\\n\\nThis is a progress update about your 15D Wings™ mission ${missionId}.\\n\\nYour flight is still being coordinated. Operator and aircraft details are not yet verified, so this message is not a flight confirmation.\\n\\nFor questions, reply to this email and reference ${missionId}.`;
      const htmlPreview = buildEmailHtml({
        brokerBrand: actor.brokerBrand,
        senderName: actor.senderName,
        subject,
        message,
        mission,
        credentials,
      });
      return json(200, {
        success: true,
        ...result,
        brokerBrand: actor.brokerBrand,
        recipientName: mission.clientName,
        recipientEmail: mission.clientEmail,
        subject,
        message,
        htmlPreview,
      }, origin);
    }

    if (action !== "send") return json(400, { success: false, error: "UNKNOWN_MAIL_ACTION" }, origin);
    if (!env.GAS_WEBHOOK_URL) return json(503, { success: false, error: "MAIL_PROVIDER_NOT_CONFIGURED" }, origin);

    const mode = clean(body.mode, 30).toUpperCase() as MailMode;
    if (!["INTRODUCTION", "MISSION_UPDATE", "INTERNAL_AUDIT", "OPERATOR_INVITATION"].includes(mode)) return json(400, { success: false, error: "INVALID_MAIL_MODE" }, origin);

    let recipientName = clean(body.recipientName, 120);
    let recipientEmail = clean(body.recipientEmail, 254).toLowerCase();
    let subject = clean(body.subject, 180);
    let message = String(body.message ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, 5000);
    const parseRecipients = (value: unknown) => Array.isArray(value) ? value.map(v => clean(v, 254).toLowerCase()).filter(Boolean) : [];
    let cc = parseRecipients(body.cc);
    let bcc = parseRecipients(body.bcc);
    let mission: any = null;
    let credentials: any = null;
    let missionId: string | null = null;

    if (mode === "MISSION_UPDATE") {
      missionId = clean(body.missionId, 80);
      if (!missionId) return json(400, { success: false, error: "MISSION_ID_REQUIRED" }, origin);
      const result = await loadMission(actor.admin, actor.brokerId, missionId);
      mission = result.mission;
      credentials = result.credentials;
      cc = [];
      bcc = [];
      recipientName = clean(mission.clientName, 120);
      recipientEmail = clean(mission.clientEmail, 254).toLowerCase();
      subject = `15D Wings™ Mission Update | ${missionId}`;
      message = credentials.ready
        ? `Hello ${recipientName},\n\nThis is a coordination update concerning your 15D Wings™ mission ${missionId}.\n\nYour mission details are shown below. Operator and aircraft details are included only where the corresponding records have passed the platform's independent verification checks.\n\nFor any questions, please reply to this email and reference ${missionId}.`
        : `Hello ${recipientName},\n\nThis is a coordination update concerning your 15D Wings™ mission ${missionId}.\n\nYour mission details are shown below. Operator and aircraft credentials have not yet passed the required independent verification checks, so no operator, AOC or aircraft registration is being represented as confirmed. This message is not a flight confirmation.\n\nFor any questions, please reply to this email and reference ${missionId}.`;
    } else if (mode === "INTERNAL_AUDIT") {
      const auditType = clean(body.auditType, 40).toUpperCase();
      const allowedRecipient = auditType === "SECURITY_AUDIT" ? "security@15dwings.internal"
        : auditType === "KYC_AUDIT" ? "ops@15dwings.com.ng" : null;
      if (!allowedRecipient || (body.recipientEmail && clean(body.recipientEmail, 254).toLowerCase() !== allowedRecipient)) {
        return json(403, { success: false, error: "INTERNAL_AUDIT_RECIPIENT_DENIED" }, origin);
      }
      recipientEmail = allowedRecipient;
      recipientName = auditType === "SECURITY_AUDIT" ? "15D Wings™ Security Desk" : "15D Wings™ Operations Desk";
      subject = clean(body.subject || body.title, 180);
      message = String(body.message ?? body.messagePayload ?? "").replace(/\r\n?/g, "\n")
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, 5000);
      cc = [];
      bcc = [];
      if (!subject || !message) return json(400, { success: false, error: "INTERNAL_AUDIT_CONTENT_REQUIRED" }, origin);
    } else if (mode === "OPERATOR_INVITATION") {
      const operatorRecordId = clean(body.operatorRecordId, 80);
      if (!operatorRecordId) return json(400, { success: false, error: "OPERATOR_RECORD_ID_REQUIRED" }, origin);
      const { data: operator, error: operatorError } = await actor.admin.from("operators")
        .select("id,company_name,contact_email,onboarded_by_broker_id,is_verified")
        .eq("id", operatorRecordId).eq("onboarded_by_broker_id", actor.brokerId).maybeSingle();
      if (operatorError) throw new Error("OPERATOR_INVITATION_LOOKUP_FAILED");
      if (!operator) throw new Error("OPERATOR_INVITATION_NOT_FOUND");
      if (operator.is_verified === true) throw new Error("OPERATOR_INVITATION_NOT_ALLOWED");
      if (!actor.broker.referral_code) throw new Error("BROKER_REFERRAL_CODE_MISSING");
      recipientEmail = clean(operator.contact_email, 254).toLowerCase();
      recipientName = clean(operator.company_name, 120);
      subject = "Invitation to complete operator onboarding | 15D Wings™";
      const portalUrl = `https://airlines.15dwings.com.ng/onboard?ref=${encodeURIComponent(actor.broker.referral_code)}&broker=${encodeURIComponent(actor.brokerId)}`;
      message = `Hello ${recipientName},\n\nYour organisation has been invited by ${actor.brokerBrand} to complete its operator onboarding with 15D Wings™.\n\nPlease use the secure onboarding page below to submit the required organisation, AOC and fleet information for independent verification:\n${portalUrl}\n\n15D Wings™ is an aerotech and digital aviation coordination platform. This invitation does not mean that your organisation, AOC, aircraft or operating authority has already been verified or approved.`;
      cc = [];
      bcc = [];
    } else {
      if (!isEmail(recipientEmail) || !recipientName || !subject || !message) return json(400, { success: false, error: "RECIPIENT_SUBJECT_AND_MESSAGE_REQUIRED" }, origin);
      if (cc.length > 10 || bcc.length > 10 || [...cc, ...bcc].some(email => !isEmail(email)) || new Set([recipientEmail, ...cc, ...bcc]).size !== 1 + cc.length + bcc.length) return json(400, { success: false, error: "INVALID_CC_BCC_RECIPIENTS" }, origin);
      const credentialClaim = /\b(AOC(?:\s*(?:no\.?|number|#))?|tail[ -]?number|aircraft registration|dispatch (?:is )?(?:cleared|confirmed)|flight (?:is )?confirmed|aircraft (?:is )?(?:confirmed|locked|assigned)|operator (?:is )?(?:confirmed|assigned))\b/i;
      if (credentialClaim.test(message)) return json(422, { success: false, error: "FLIGHT_CREDENTIALS_REQUIRE_VERIFIED_MISSION", message: "Use a mission update. Flight credentials and confirmation language can only be generated from verified mission records." }, origin);
    }

    if (!isEmail(recipientEmail)) return json(400, { success: false, error: "INVALID_RECIPIENT_EMAIL" });

    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count: recentCount, error: rateError } = await actor.admin.from("premium_mail_outbox")
      .select("request_id", { count: "exact", head: true })
      .eq("user_id", actor.user.id).gte("created_at", oneHourAgo);
    if (rateError) throw new Error("MAIL_RATE_LIMIT_CHECK_FAILED");
    if ((recentCount || 0) >= 30) return json(429, { success: false, error: "MAIL_RATE_LIMIT_EXCEEDED" }, origin);

    const payloadHashInput = JSON.stringify({ mode, recipientEmail, cc, bcc, subject, message, missionId, brokerId: actor.brokerId });
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payloadHashInput));
    const payloadHash = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, "0")).join("");
    const duplicateSince = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const { data: duplicate } = await actor.admin.from("premium_mail_outbox").select("request_id,status")
      .eq("user_id", actor.user.id).eq("payload_hash", payloadHash).gte("created_at", duplicateSince)
      .in("status", ["processing", "accepted"]).limit(1);
    if (duplicate?.length) return json(409, { success: false, error: "DUPLICATE_EMAIL_RECENTLY_SENT" }, origin);

    const requestId = crypto.randomUUID();
    const { error: outboxError } = await actor.admin.from("premium_mail_outbox").insert({
      request_id: requestId,
      user_id: actor.user.id,
      broker_id: actor.brokerId,
      mission_id: missionId,
      recipient_email: recipientEmail,
      payload_hash: payloadHash,
      mail_type: mode === "MISSION_UPDATE" ? "mission" : mode === "INTRODUCTION" ? "broker_intro" : mode === "INTERNAL_AUDIT" ? "internal_audit" : "operator_invitation",
    });
    if (outboxError) throw new Error("MAIL_OUTBOX_WRITE_FAILED");

    const htmlBody = buildEmailHtml({
      brokerBrand: mode === "INTERNAL_AUDIT" ? "15D Wings™ Internal Operations" : actor.brokerBrand,
      senderName: mode === "INTERNAL_AUDIT" ? "15D Wings™ Operations" : actor.senderName,
      subject,
      message,
      mission,
      credentials,
    });
    const providerPayload = {
      recipientEmail,
      cc,
      bcc,
      recipientName,
      subject,
      title: subject,
      subtitle: "15D Wings™ | Digital Aviation Coordination",
      badgeText: mode === "MISSION_UPDATE" ? "MISSION COORDINATION UPDATE" : mode === "INTRODUCTION" ? "BROKER INTRODUCTION" : mode === "INTERNAL_AUDIT" ? "INTERNAL AUDIT NOTICE" : "OPERATOR ONBOARDING INVITATION",
      badgeCode: missionId || (mode === "OPERATOR_INVITATION" ? "OPERATOR-INVITATION" : "15D WINGS™"),
      message: htmlBody,
      htmlBody,
      body: message,
      replyToEmail: mode === "INTERNAL_AUDIT" ? "ops@15dwings.com.ng" : clean(actor.user.email, 254),
      senderDisplayName: mode === "INTERNAL_AUDIT" ? "15D Wings™ Internal Operations" : `${actor.senderName} via 15D Wings™`,
      purpose: mode === "MISSION_UPDATE" ? "MISSION_UPDATE" : mode === "INTRODUCTION" ? "BROKER_INTRODUCTION" : mode === "INTERNAL_AUDIT" ? "INTERNAL_AUDIT" : "OPERATOR_INVITATION",
      showImage: false,
      showButton: false,
      internalRecipients: "",
    };

    const { error: auditError } = await actor.admin.from("broker_access_audit").insert({
      broker_id: actor.brokerId,
      actor_auth_user_id: actor.user.id,
      subject_auth_user_id: actor.user.id,
      team_member_id: actor.teamMemberId,
      event_type: "BROKER_EMAIL_DISPATCH_REQUESTED",
      event_details: { request_id: requestId, mail_type: mode, mission_id: missionId, recipient_domain: recipientEmail.split("@")[1], cc_count: cc.length, bcc_count: bcc.length },
    });
    if (auditError) {
      await actor.admin.from("premium_mail_outbox").update({ status: "rejected", provider_response: { reason: "AUDIT_WRITE_FAILED" } }).eq("request_id", requestId);
      throw new Error("MAIL_AUDIT_WRITE_FAILED");
    }

    try {
      const providerResponse = await fetch(env.GAS_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(providerPayload),
      });
      const providerText = await providerResponse.text();
      if (!providerResponse.ok || /"success"\s*:\s*false|"error"\s*:/i.test(providerText.slice(0, 2000))) {
        throw new Error("MAIL_PROVIDER_REJECTED");
      }
      await actor.admin.from("premium_mail_outbox").update({
        status: "accepted",
        provider_response: { http_status: providerResponse.status, response_excerpt: providerText.slice(0, 500) },
        updated_at: new Date().toISOString(),
      }).eq("request_id", requestId);
      await actor.admin.from("broker_access_audit").insert({
        broker_id: actor.brokerId,
        actor_auth_user_id: actor.user.id,
        subject_auth_user_id: actor.user.id,
        team_member_id: actor.teamMemberId,
        event_type: "BROKER_EMAIL_DISPATCHED",
        event_details: { request_id: requestId, mail_type: mode, mission_id: missionId, recipient_domain: recipientEmail.split("@")[1], cc_count: cc.length, bcc_count: bcc.length },
      });
      return json(200, { success: true, requestId, brokerBrand: actor.brokerBrand, message: "Email accepted by the configured mail relay." }, origin);
    } catch (providerError) {
      await actor.admin.from("premium_mail_outbox").update({
        status: "failed",
        provider_response: { error: "MAIL_PROVIDER_REJECTED" },
        updated_at: new Date().toISOString(),
      }).eq("request_id", requestId);
      throw new Error("MAIL_PROVIDER_REJECTED");
    }
  } catch (error) {
    return respondError(error, origin);
  }
}
