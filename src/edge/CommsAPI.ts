import { Env } from './index';

type SupabaseUser = {
  id: string;
  email?: string;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
};

type BrokerProfile = { id: string; auth_user_id: string; email?: string | null };
type Mission = { id: string; broker_id: string | null; client_email: string | null; client_name?: string | null };


const EMAIL_TAGS = new Set([
  'html','head','body','main','div','p','span','strong','b','em','i','u','br','hr',
  'table','thead','tbody','tfoot','tr','td','th','h1','h2','h3','ul','ol','li','a'
]);
const EMAIL_STYLE_PROPERTIES = new Set([
  'color','background','background-color','font-family','font-size','font-weight','font-style',
  'line-height','letter-spacing','text-align','text-decoration','vertical-align','white-space',
  'display','width','max-width','min-width','margin','margin-top','margin-bottom','padding',
  'padding-top','padding-right','padding-bottom','padding-left','border','border-top',
  'border-right','border-bottom','border-left','border-collapse','border-radius'
]);

async function sanitizeEmailHtml(input: string): Promise<string> {
  if (!input || input.length > 50000) throw new Error('HTML_MESSAGE_REQUIRED_OR_TOO_LONG');
  const rewriter = new HTMLRewriter().on('*', {
    element(element) {
      const tag = element.tagName.toLowerCase();
      if (!EMAIL_TAGS.has(tag)) {
        if (['script','style','iframe','object','embed','svg','math','form','input','button','textarea','select','video','audio'].includes(tag)) {
          element.remove();
        } else {
          element.removeAndKeepContent();
        }
        return;
      }

      for (const attribute of Array.from(element.attributes)) {
        const name = attribute.name.toLowerCase();
        if (name === 'style') {
          const declarations = attribute.value.split(';').map(part => part.trim()).filter(Boolean);
          const safe = declarations.flatMap(declaration => {
            const split = declaration.indexOf(':');
            if (split < 1) return [];
            const property = declaration.slice(0, split).trim().toLowerCase();
            const value = declaration.slice(split + 1).trim();
            if (!EMAIL_STYLE_PROPERTIES.has(property) ||
                !value || value.length > 160 ||
                /url\s*\(|expression\s*\(|javascript:|@import|behavior\s*:/i.test(value) ||
                !/^[a-zA-Z0-9#(),.%\s"'_-]+$/.test(value)) return [];
            return [`${property}:${value}`];
          });
          if (safe.length) element.setAttribute('style', safe.join(';'));
          else element.removeAttribute('style');
        } else if (name === 'href' && tag === 'a') {
          if (!/^https:\/\//i.test(attribute.value)) element.removeAttribute('href');
          else element.setAttribute('rel', 'noopener noreferrer');
        } else if (!['href','alt','width','height'].includes(name)) {
          element.removeAttribute(name);
        }
      }
    }
  });
  const transformed = rewriter.transform(new Response(input, {
    headers: { 'Content-Type': 'text/html; charset=utf-8' }
  }));
  return await transformed.text();
}

const JSON_HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const SENDER = 'ops@15dwings.com.ng';

function json(status: number, body: Record<string, unknown>, origin?: string | null, env?: Env): Response {
  const headers = new Headers(JSON_HEADERS);
  if (origin && env && isAllowedOrigin(origin, env)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Vary', 'Origin');
    headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, Idempotency-Key');
    headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function isAllowedOrigin(origin: string, env: Env): boolean {
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(v => v.trim()).filter(Boolean);
  return allowed.includes(origin);
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch] as string));
}

function validEmail(value: string): boolean {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

async function hmacHex(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature), b => b.toString(16).padStart(2, '0')).join('');
}

async function supabaseRequest(env: Env, path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  headers.set('apikey', env.SUPABASE_SERVICE_ROLE_KEY);
  headers.set('Authorization', `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`);
  headers.set('Accept', 'application/json');
  return fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/${path}`, { ...init, headers });
}

async function authenticate(request: Request, env: Env): Promise<SupabaseUser> {
  const authorization = request.headers.get('Authorization') || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) throw new Error('AUTH_REQUIRED');

  const response = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1/user`, {
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${match[1]}`
    }
  });
  if (!response.ok) throw new Error('INVALID_SESSION');
  const user = await response.json() as SupabaseUser;
  if (!user.id || !user.email || !(user.email_confirmed_at || user.confirmed_at)) {
    throw new Error('VERIFIED_ACCOUNT_EMAIL_REQUIRED');
  }
  return user;
}

async function getBroker(env: Env, user: SupabaseUser): Promise<BrokerProfile> {
  const query = new URLSearchParams({
    select: 'id,auth_user_id,email',
    auth_user_id: `eq.${user.id}`,
    limit: '2'
  });
  const response = await supabaseRequest(env, `brokers?${query.toString()}`);
  if (!response.ok) throw new Error('BROKER_PROFILE_LOOKUP_FAILED');
  const rows = await response.json() as BrokerProfile[];
  if (rows.length !== 1 || !rows[0].id) throw new Error('BROKER_PROFILE_NOT_UNIQUE');
  if (rows[0].email && rows[0].email.toLowerCase() !== user.email!.toLowerCase()) {
    throw new Error('BROKER_EMAIL_MISMATCH');
  }
  return rows[0];
}

async function getAuthorizedMission(env: Env, broker: BrokerProfile, missionId: string, recipient?: string): Promise<Mission> {
  // Ownership is deliberately checked against the broker UUID stored in missions.broker_id.
  // Legacy rows with NULL broker_id are not accessible until an audited ownership migration exists.
  const query = new URLSearchParams({
    select: 'id,broker_id,client_email,client_name',
    id: `eq.${missionId}`,
    broker_id: `eq.${broker.id}`,
    limit: '2'
  });
  const response = await supabaseRequest(env, `missions?${query.toString()}`);
  if (!response.ok) throw new Error('MISSION_LOOKUP_FAILED');
  const rows = await response.json() as Mission[];
  if (rows.length !== 1) throw new Error('MISSION_OWNERSHIP_NOT_ESTABLISHED');
  const mission = rows[0];
  if (!mission.client_email || !validEmail(mission.client_email)) throw new Error('MISSION_RECIPIENT_NOT_REGISTERED');
  if (recipient && recipient.toLowerCase() !== mission.client_email.toLowerCase()) {
    throw new Error('RECIPIENT_DOES_NOT_MATCH_MISSION');
  }
  return mission;
}

async function signAndSendGas(env: Env, mail: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!env.GAS_WEBHOOK_URL || !env.GAS_HMAC_SECRET || env.GAS_HMAC_SECRET.length < 32) {
    throw new Error('GAS_RELAY_NOT_CONFIGURED');
  }
  const payload = JSON.stringify(mail);
  const timestamp = String(Date.now());
  const nonceBytes = crypto.getRandomValues(new Uint8Array(24));
  const nonce = Array.from(nonceBytes, b => b.toString(16).padStart(2, '0')).join('');
  const signature = await hmacHex(env.GAS_HMAC_SECRET, `${timestamp}\n${nonce}\n${payload}`);

  const response = await fetch(env.GAS_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ timestamp, nonce, payload, signature })
  });
  const responseText = await response.text();
  let result: Record<string, unknown>;
  try { result = JSON.parse(responseText) as Record<string, unknown>; }
  catch { throw new Error(`GAS_INVALID_RESPONSE_${response.status}`); }

  if (response.ok && result.result === 'deferred') {
    const code = typeof result.code === 'string' ? result.code : 'PROVIDER_DEFERRED';
    throw new Error(`GAS_DEFERRED_${code}`);
  }
  if (!response.ok || result.result !== 'accepted') {
    const code = typeof result.code === 'string' ? result.code : `HTTP_${response.status}`;
    throw new Error(`GAS_REJECTED_${code}`);
  }
  return result;
}

async function writeOutbox(env: Env, record: Record<string, unknown>): Promise<void> {
  const response = await supabaseRequest(env, 'premium_mail_outbox', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify(record)
  });
  if (response.status === 409) throw new Error('IDEMPOTENCY_CONFLICT');
  if (!response.ok) throw new Error('OUTBOX_WRITE_FAILED');
}

async function updateOutbox(env: Env, requestId: string, patch: Record<string, unknown>): Promise<void> {
  const query = new URLSearchParams({ request_id: `eq.${requestId}` });
  const response = await supabaseRequest(env, `premium_mail_outbox?${query.toString()}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() })
  });
  if (!response.ok) throw new Error('OUTBOX_UPDATE_FAILED');
}

async function existingOutbox(env: Env, requestId: string): Promise<Record<string, unknown> | null> {
  const query = new URLSearchParams({ select: 'request_id,user_id,payload_hash,status,provider_response', request_id: `eq.${requestId}`, limit: '1' });
  const response = await supabaseRequest(env, `premium_mail_outbox?${query.toString()}`);
  if (!response.ok) throw new Error('OUTBOX_LOOKUP_FAILED');
  const rows = await response.json() as Record<string, unknown>[];
  return rows[0] || null;
}

export async function handleCommsAPI(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get('Origin');
  if (!origin || !isAllowedOrigin(origin, env)) return json(403, { error: 'ORIGIN_NOT_ALLOWED' });
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key',
      'Access-Control-Max-Age': '600',
      'Vary': 'Origin'
    }});
  }

  try {
    const user = await authenticate(request, env);
    const broker = await getBroker(env, user);
    const body = await request.json() as {
      mission_id?: string; recipient_email?: string; subject?: string; message?: string; html_message?: string;
      copy_method?: 'cc' | 'bcc'; request_id?: string;
    };

    const missionId = String(body.mission_id || '').trim();
    const message = String(body.message || '').trim();
    const requestId = String(request.headers.get('Idempotency-Key') || body.request_id || '').trim();
    if (!/^[A-Za-z0-9_-]{12,120}$/.test(requestId)) return json(400, { error: 'VALID_IDEMPOTENCY_KEY_REQUIRED' }, origin, env);
    if (!/^[A-Za-z0-9-]{3,80}$/.test(missionId)) return json(400, { error: 'INVALID_MISSION_ID' }, origin, env);
    const suppliedHtml = typeof body.html_message === 'string' ? body.html_message : '';
    if ((!message && !suppliedHtml) || message.length > 20000) return json(400, { error: 'MESSAGE_REQUIRED_OR_TOO_LONG' }, origin, env);
    const html = suppliedHtml ? await sanitizeEmailHtml(suppliedHtml) : '';
    const plainText = message || 'Please view the formatted message in an HTML-compatible email client.';
    const copyMethod = body.copy_method === 'cc' ? 'cc' : 'bcc';

    const recipientInput = typeof body.recipient_email === 'string' ? body.recipient_email.trim() : undefined;
    const mission = await getAuthorizedMission(env, broker, missionId, recipientInput);
    const recipient = mission.client_email!;
    const subject = String(body.subject || `15D Wings | Mission ${mission.id}`).trim().slice(0, 240);
    const finalHtml = html || `<!doctype html><html><body style="margin:0;padding:32px;background:#f5f6f8;font-family:Arial,sans-serif;color:#111827"><div style="max-width:640px;margin:auto;background:#fff;border:1px solid #e5e7eb;padding:28px"><div style="font-weight:700;letter-spacing:2px">15D WINGS</div><p style="font-size:12px;color:#64748b">MISSION COMMUNICATION</p><p>Dear ${escapeHtml(mission.client_name || 'Client')},</p><p style="white-space:pre-wrap;line-height:1.6">${escapeHtml(message)}</p><p style="font-size:12px;color:#64748b;border-top:1px solid #e5e7eb;padding-top:16px">Mission reference: ${escapeHtml(mission.id)}</p><p style="font-size:12px;color:#64748b">15D Wings | Architects of Certainty</p></div></body></html>`;
    const mail = {
      request_id: requestId,
      mission_id: mission.id,
      to: [recipient],
      cc: copyMethod === 'cc' ? [user.email!] : [],
      bcc: copyMethod === 'bcc' ? [user.email!] : [],
      subject,
      html_body: finalHtml,
      text_body: `Dear ${mission.client_name || 'Client'},\n\n${plainText}\n\nMission reference: ${mission.id}\n15D Wings`,
      from_address: SENDER
    };
    const payloadHash = await sha256Hex(JSON.stringify({ user_id: user.id, mission_id: mission.id, mail }));
    const record = {
      request_id: requestId, user_id: user.id, broker_id: broker.id, mission_id: mission.id,
      recipient_email: recipient, payload_hash: payloadHash, status: 'processing',
      provider_response: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString()
    };

    try {
      await writeOutbox(env, record);
    } catch (error) {
      if (!(error instanceof Error) || error.message !== 'IDEMPOTENCY_CONFLICT') throw error;
      const existing = await existingOutbox(env, requestId);
      if (!existing || existing.user_id !== user.id || existing.payload_hash !== payloadHash) {
        return json(409, { error: 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_REQUEST' }, origin, env);
      }
      if (existing.status === 'accepted') return json(200, { success: true, duplicate: true, status: 'accepted', request_id: requestId }, origin, env);
      return json(409, { error: 'REQUEST_ALREADY_IN_PROGRESS_OR_NOT_ACCEPTED', status: existing.status }, origin, env);
    }

    try {
      const provider = await signAndSendGas(env, mail);
      await updateOutbox(env, requestId, { status: 'accepted', provider_response: provider });
      return json(200, { success: true, status: 'accepted', request_id: requestId, sender: SENDER }, origin, env);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'UNKNOWN_RELAY_ERROR';
      const deferred = reason.startsWith('GAS_DEFERRED_');
      await updateOutbox(env, requestId, { status: deferred ? 'deferred' : 'rejected', provider_response: { error: reason } });
      return json(deferred ? 503 : 502, { success: false, status: deferred ? 'deferred' : 'rejected', error: reason, request_id: requestId }, origin, env);
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'UNKNOWN_ERROR';
    const status = reason === 'AUTH_REQUIRED' || reason === 'INVALID_SESSION' ? 401 :
      reason === 'MISSION_OWNERSHIP_NOT_ESTABLISHED' || reason === 'MISSION_RECIPIENT_NOT_REGISTERED' ? 403 :
      reason === 'VERIFIED_ACCOUNT_EMAIL_REQUIRED' || reason === 'BROKER_PROFILE_NOT_UNIQUE' ? 403 :
      reason === 'GAS_RELAY_NOT_CONFIGURED' ? 503 : 400;
    return json(status, { success: false, error: reason }, origin, env);
  }
}


/**
 * Sends a signed relay smoke-test only to the authenticated broker's own
 * confirmed Supabase account email. It never accepts a client-supplied recipient.
 */
export async function handleCommsTestAPI(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get('Origin');
  if (!origin || !isAllowedOrigin(origin, env)) return json(403, { error: 'ORIGIN_NOT_ALLOWED' });
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key',
      'Access-Control-Max-Age': '600',
      'Vary': 'Origin'
    }});
  }

  try {
    const user = await authenticate(request, env);
    const broker = await getBroker(env, user);
    const requestId = String(request.headers.get('Idempotency-Key') || '').trim();
    if (!/^[A-Za-z0-9_-]{12,120}$/.test(requestId)) {
      return json(400, { error: 'VALID_IDEMPOTENCY_KEY_REQUIRED' }, origin, env);
    }
    const recipient = user.email!;
    const subject = '15D Wings | Mail Relay Test';
    const html = `<!doctype html><html><body style="margin:0;padding:32px;background:#f5f6f8;font-family:Arial,sans-serif;color:#111827"><main style="max-width:600px;margin:auto;background:#fff;border:1px solid #e5e7eb;padding:28px"><div style="font-weight:700;letter-spacing:2px">15D WINGS</div><p style="font-size:12px;color:#64748b">MAIL RELAY VERIFICATION</p><h2 style="font-size:20px">Your mail test was accepted</h2><p>This message confirms that the authenticated broker portal successfully submitted a test message through the 15D Wings mail relay.</p><p style="font-size:12px;color:#64748b">Sender: ${escapeHtml(SENDER)}</p><p style="font-size:12px;color:#64748b;border-top:1px solid #e5e7eb;padding-top:16px">15D Wings | Architects of Certainty</p></main></body></html>`;
    const mail = {
      request_id: requestId,
      to: [recipient],
      cc: [],
      bcc: [],
      subject,
      html_body: html,
      text_body: '15D Wings mail relay test. The authenticated broker portal submitted this test message.',
      from_address: SENDER
    };
    const payloadHash = await sha256Hex(JSON.stringify({ user_id: user.id, mail }));
    const record = {
      request_id: requestId, user_id: user.id, broker_id: broker.id, mission_id: null,
      mail_type: 'test', recipient_email: recipient, payload_hash: payloadHash,
      status: 'processing', provider_response: null,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString()
    };

    try {
      await writeOutbox(env, record);
    } catch (error) {
      if (!(error instanceof Error) || error.message !== 'IDEMPOTENCY_CONFLICT') throw error;
      const existing = await existingOutbox(env, requestId);
      if (!existing || existing.user_id !== user.id || existing.payload_hash !== payloadHash) {
        return json(409, { error: 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_REQUEST' }, origin, env);
      }
      if (existing.status === 'accepted') return json(200, { success: true, duplicate: true, status: 'accepted', request_id: requestId }, origin, env);
      return json(409, { error: 'REQUEST_ALREADY_IN_PROGRESS_OR_NOT_ACCEPTED', status: existing.status }, origin, env);
    }

    try {
      const provider = await signAndSendGas(env, mail);
      await updateOutbox(env, requestId, { status: 'accepted', provider_response: provider });
      return json(200, { success: true, status: 'accepted', request_id: requestId, recipient, sender: SENDER }, origin, env);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'UNKNOWN_RELAY_ERROR';
      const deferred = reason.startsWith('GAS_DEFERRED_');
      await updateOutbox(env, requestId, { status: deferred ? 'deferred' : 'rejected', provider_response: { error: reason } });
      return json(deferred ? 503 : 502, { success: false, status: deferred ? 'deferred' : 'rejected', error: reason, request_id: requestId }, origin, env);
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'UNKNOWN_ERROR';
    const status = reason === 'AUTH_REQUIRED' || reason === 'INVALID_SESSION' ? 401 :
      reason === 'VERIFIED_ACCOUNT_EMAIL_REQUIRED' || reason === 'BROKER_PROFILE_NOT_UNIQUE' ? 403 :
      reason === 'GAS_RELAY_NOT_CONFIGURED' ? 503 : 400;
    return json(status, { success: false, error: reason }, origin, env);
  }
}
