import { supabase } from "./supabase";

export interface PremiumMailPayload {
  mode: "INTRODUCTION" | "MISSION_UPDATE";
  missionId?: string;
  recipientName?: string;
  recipientEmail?: string;
  subject?: string;
  message?: string;
  cc?: string[];
  bcc?: string[];
}

export interface PremiumMissionPreview {
  mission: {
    id: string;
    clientName: string;
    clientEmail: string;
    status: string;
    route: string;
    schedule: string;
    passengers: number | null;
  };
  credentials: {
    ready: boolean;
    operatorName?: string;
    aocHolderName?: string;
    aocNumber?: string;
    aircraftModel?: string;
    tailNumber?: string;
  };
  brokerBrand: string;
}

async function authenticatedMailRequest(body: Record<string, unknown>) {
  const { data, error } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token;
  if (error || !accessToken) {
    throw new Error("Your authenticated broker session has expired. Sign in again.");
  }

  const response = await fetch("/api/comms/send", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.success !== true) {
    const message = typeof result.message === "string" ? result.message : "";
    throw new Error(message || result.error || "The mail service rejected this request.");
  }
  return result;
}

export interface PremiumEmailPreview {
  recipientName: string;
  recipientEmail: string;
  subject: string;
  htmlPreview: string;
  brokerBrand: string;
  mission?: PremiumMissionPreview["mission"];
  credentials?: PremiumMissionPreview["credentials"];
}

export async function previewPremiumEmail(payload: {
  mode: "INTRODUCTION" | "MISSION_UPDATE";
  missionId?: string;
  recipientName?: string;
  recipientEmail?: string;
  subject?: string;
  message?: string;
}): Promise<PremiumEmailPreview> {
  return authenticatedMailRequest({ action: "preview", ...payload }) as Promise<PremiumEmailPreview>;
}

export async function previewPremiumMission(missionId: string): Promise<PremiumMissionPreview> {
  const result = await authenticatedMailRequest({ action: "preview", missionId });
  return result as PremiumMissionPreview;
}

export async function sendPremiumEmail(payload: PremiumMailPayload) {
  return authenticatedMailRequest({ action: "send", ...payload });
}

export async function sendInternalAuditEmail(payload: {
  auditType: "SECURITY_AUDIT" | "KYC_AUDIT";
  subject: string;
  message: string;
}) {
  return authenticatedMailRequest({
    action: "send",
    mode: "INTERNAL_AUDIT",
    auditType: payload.auditType,
    recipientEmail: payload.auditType === "SECURITY_AUDIT" ? "security@15dwings.internal" : "ops@15dwings.com.ng",
    subject: payload.subject,
    message: payload.message,
  });
}

export async function sendOperatorInvitation(operatorRecordId: string) {
  return authenticatedMailRequest({
    action: "send",
    mode: "OPERATOR_INVITATION",
    operatorRecordId,
  });
}

// Compatibility alias for older internal audit callers. It does not expose a
// client-controlled recipient or a direct Google Apps Script webhook.
export const sendGasEmail = sendInternalAuditEmail;

// Kept as a compatibility helper for any older preview consumer. It deliberately
// contains no operator, AOC, registration, dispatch-clearance or payment claims.
export function generate15DWingsHtmlEmail(data: {
  recipientName?: string;
  subject?: string;
  customMessage?: string;
}): string {
  const escape = (value: unknown) => String(value ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const message = escape(data.customMessage || "Your broker is contacting you through the 15D Wings™ digital aviation coordination platform.")
    .replace(/\r?\n/g, "<br>");
  return `<!doctype html><html><body style="margin:0;background:#f4f6f8;font-family:Arial,sans-serif;color:#172033">
    <main style="max-width:640px;margin:24px auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden">
      <header style="background:#080b10;padding:24px;color:#fff;border-bottom:2px solid #1877f2">
        <strong style="font-size:20px;letter-spacing:2px">15D WINGS™</strong>
        <div style="font-size:10px;color:#b8c5d6;margin-top:6px">DIGITAL AVIATION COORDINATION</div>
      </header>
      <section style="padding:28px">
        <h1 style="font-size:21px">${escape(data.subject || "A message from your broker")}</h1>
        <p style="font-size:14px;line-height:1.8">${message}</p>
      </section>
      <footer style="padding:20px;background:#f8fafc;font-size:11px;line-height:1.6;color:#64748b">
        15D Wings™ is an aerotech and digital aviation coordination platform. It is not the aircraft operator.
      </footer>
    </main></body></html>`;
}
