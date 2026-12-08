import { supabase } from './supabase';

export interface PremiumEmailTemplateData {
  recipientName: string;
  recipientEmail: string;
  subject?: string;
  missionCode?: string;
  origin?: string;
  destination?: string;
  departureDate?: string;
  departureTime?: string;
  aircraftModel?: string;
  tailNumber?: string;
  paxCount?: number | string;
  operatorName?: string;
  aocNumber?: string;
  totalAmount?: string;
  portalUrl?: string;
  customMessage?: string;
  otpCode?: string;
}

export interface PremiumMailPayload {
  recipientName: string;
  recipientEmail: string;
  missionId?: string;
  copyMethod?: 'cc' | 'bcc';
  title?: string;
  subtitle?: string;
  badgeText?: string;
  badgeCode?: string;
  message?: string;
  htmlMessage?: string;
  origin?: string;
  destination?: string;
  schedule?: string;
  totalAmount?: string;
  otpCode?: string;
  showImage?: boolean;
  internalRecipients?: string;
  showButton?: boolean;
  portalUrl?: string;
  subject?: string;
  messagePayload?: string;
  purpose?: string;
  meta?: Record<string, unknown>;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch] as string));
}

/**
 * Preview-only, data-driven email markup.
 * Sending is performed exclusively by the authenticated Worker endpoint.
 * No default mission, aircraft, operator, payment, dispatch or settlement claims are generated.
 */
export function generate15DWingsHtmlEmail(d: PremiumEmailTemplateData): string {
  const fields: Array<[string, string | undefined]> = [
    ['Mission reference', d.missionCode],
    ['Departure', d.origin],
    ['Destination', d.destination],
    ['Departure date', d.departureDate],
    ['Departure time', d.departureTime],
    ['Aircraft', d.aircraftModel],
    ['Registration', d.tailNumber],
    ['Passengers', d.paxCount == null ? undefined : String(d.paxCount)],
    ['Operator', d.operatorName],
    ['AOC', d.aocNumber],
    ['Amount', d.totalAmount]
  ];
  const rows = fields.filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([label, value]) => `<tr><td style="padding:8px;color:#64748b">${escapeHtml(label)}</td><td style="padding:8px;color:#111827">${escapeHtml(value)}</td></tr>`)
    .join('');
  const greeting = d.recipientName ? `Dear ${escapeHtml(d.recipientName)},` : 'Hello,';
  const message = d.customMessage ? escapeHtml(d.customMessage).replace(/\n/g, '<br>') : '';
  return `<!doctype html><html><body style="margin:0;padding:28px;background:#f5f6f8;font-family:Arial,sans-serif;color:#111827"><main style="max-width:640px;margin:auto;padding:28px;background:#fff;border:1px solid #e5e7eb"><div style="font-weight:700;letter-spacing:2px">15D WINGS</div><p>${greeting}</p>${message ? `<p style="line-height:1.6">${message}</p>` : ''}${rows ? `<table style="width:100%;border-collapse:collapse">${rows}</table>` : ''}<p style="font-size:12px;color:#64748b;border-top:1px solid #e5e7eb;padding-top:16px">15D Wings | Architects of Certainty</p></main></body></html>`;
}

/**
 * Secure mail dispatch: requires a live Supabase session and explicit mission ID.
 * The Worker resolves the actual client recipient and the authenticated broker copy address.
 * Client-supplied HTML is allowlist-sanitized by the Worker; sender addresses and recipient lists are server-controlled.
 */
export async function sendPremiumEmail(payload: PremiumMailPayload): Promise<boolean> {
  const missionId = payload.missionId || String(payload.meta?.mission_id || '');
  const message = payload.message || payload.messagePayload || '';
  const htmlMessage = payload.htmlMessage || payload.messagePayload || '';
  if (!missionId || (!message.trim() && !htmlMessage.trim())) {
    console.error('[Premium Mail Studio] Mission reference and message are required.');
    return false;
  }

  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.access_token) {
      console.error('[Premium Mail Studio] An authenticated session is required.', error);
      return false;
    }

    // Stable across a retry of the same send within the same minute.
    // A later intentional resend gets a new key.
    const idempotencyMaterial = JSON.stringify({
      missionId, message: message.trim(), htmlMessage: htmlMessage.trim(), subject: payload.subject || payload.title || '',
      copyMethod: payload.copyMethod === 'cc' ? 'cc' : 'bcc',
      minute: Math.floor(Date.now() / 60000)
    });
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(idempotencyMaterial));
    const requestId = 'm_' + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    const response = await fetch('/api/comms/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${data.session.access_token}`,
        'Idempotency-Key': requestId
      },
      body: JSON.stringify({
        request_id: requestId,
        mission_id: missionId,
        recipient_email: payload.recipientEmail || undefined,
        subject: payload.subject || payload.title || undefined,
        message: message || 'Please view the formatted message below.',
        html_message: htmlMessage || undefined,
        copy_method: payload.copyMethod === 'cc' ? 'cc' : 'bcc'
      })
    });

    const result = await response.json().catch(() => ({})) as {
      success?: boolean; status?: string; error?: string; request_id?: string
    };
    if (!response.ok || result.success !== true || result.status !== 'accepted') {
      console.error('[Premium Mail Studio] Worker rejected the send request.', result);
      return false;
    }
    return true;
  } catch (error) {
    console.error('[Premium Mail Studio] Secure dispatch failed:', error);
    return false;
  }
}

export const sendGasEmail = sendPremiumEmail;


/**
 * Sends a relay test to the currently authenticated broker's own confirmed
 * account email. The Worker derives the recipient from Supabase Auth.
 */
export async function sendPremiumMailTest(): Promise<{ success: boolean; error?: string }> {
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.access_token) {
      return { success: false, error: 'An authenticated session is required.' };
    }
    const minute = Math.floor(Date.now() / 60000);
    const seed = `${data.session.user.id}:mail-test:${minute}`;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(seed));
    const requestId = 't_' + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    const response = await fetch('/api/comms/test', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${data.session.access_token}`,
        'Idempotency-Key': requestId
      },
      body: JSON.stringify({})
    });
    const result = await response.json().catch(() => ({})) as {
      success?: boolean; error?: string; status?: string
    };
    if (!response.ok || result.success !== true || result.status !== 'accepted') {
      return { success: false, error: result.error || 'The mail relay did not accept the test message.' };
    }
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Mail relay test failed.'
    };
  }
}
