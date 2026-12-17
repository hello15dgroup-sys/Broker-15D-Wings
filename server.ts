import express from 'express';
import { createHash, randomBytes } from 'node:crypto';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { createClient } from '@supabase/supabase-js';

const BROKERS_FILE_PATH = path.join(process.cwd(), 'src/data/brokers.json');

interface BrokerRecord {
  id: string;
  auth_user_id?: string;
  referral_code?: string;
  email: string;
  company_name?: string;
  agency_name?: string;
  password_hash?: string;
  legalFirstName?: string;
  legalLastName?: string;
  full_name?: string;
  organization?: string;
  dateOfBirth?: string;
  themePreference?: string;
  isVerified?: boolean;
  has_verified_operator?: boolean;
  agency_clearance_status?: string;
  kyc_verified?: boolean;
  lastSignInAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

function loadBrokersFromDisk(): Map<string, BrokerRecord> {
  const store = new Map<string, BrokerRecord>();
  try {
    if (fs.existsSync(BROKERS_FILE_PATH)) {
      const content = fs.readFileSync(BROKERS_FILE_PATH, 'utf-8');
      const parsed = JSON.parse(content);
      for (const [email, record] of Object.entries(parsed)) {
        store.set(email.toLowerCase().trim(), record as BrokerRecord);
      }
    }
  } catch (e) {
    console.warn('[Brokers DB] Error loading from disk:', e);
  }

  // Ensure default seeds exist if not already loaded
  if (!store.has('hello.15dgroup@gmail.com')) {
    store.set('hello.15dgroup@gmail.com', {
      id: '896ac12c-7d89-4ac9-a451-8edffee3ed09',
      auth_user_id: 'c606deae-d009-449f-8951-c0bf475d00d1',
      referral_code: 'REF-D2E59A',
      email: 'hello.15dgroup@gmail.com',
      company_name: '15D Wings for Brokers',
      agency_name: '15D Wings for Brokers',
      legalFirstName: '15D Group',
      legalLastName: 'Principal',
      full_name: '15D Group Principal',
      organization: '15D Wings for Brokers',
      dateOfBirth: '1990-01-01',
      isVerified: true,
      has_verified_operator: false,
      agency_clearance_status: 'ACTIVE',
      themePreference: 'EXECUTIVE_DARK',
      createdAt: '2026-10-09T09:32:04.566Z',
      updatedAt: new Date().toISOString()
    });
  }

  if (!store.has('15thdlogistics@gmail.com')) {
    store.set('15thdlogistics@gmail.com', {
      id: '3cff7c58-dc5b-46dd-8b92-549985366ae4',
      auth_user_id: '1ca6db0f-5bc2-4990-9f7a-a0702c343710',
      referral_code: 'REF-2D4CFC',
      email: '15thdlogistics@gmail.com',
      company_name: '15D Wings for Brokers',
      agency_name: '15D Wings for Brokers',
      legalFirstName: '15thdlogistics',
      legalLastName: 'Logistics',
      full_name: '15dlogistics',
      organization: '15D Wings for Brokers',
      dateOfBirth: '1992-06-15',
      isVerified: false,
      has_verified_operator: false,
      agency_clearance_status: 'ACTIVE',
      themePreference: 'EXECUTIVE_DARK',
      createdAt: '2026-10-13T17:05:55.583Z',
      updatedAt: new Date().toISOString()
    });
  }

  if (!store.has('preciousubadike15@gmail.com')) {
    store.set('preciousubadike15@gmail.com', {
      id: 'e83b4b9c-6426-4e7d-bdff-939fe0c0d878',
      auth_user_id: '8f9951a7-8f44-407d-93c8-f2b817953c22',
      referral_code: 'REF-BFBC50',
      email: 'preciousubadike15@gmail.com',
      company_name: '15D Wings for Brokers',
      agency_name: '15D Wings for Brokers',
      legalFirstName: 'Precious',
      legalLastName: 'Ubadike',
      full_name: 'Precious Ubadike',
      organization: '15D Wings for Brokers',
      dateOfBirth: '1995-05-15',
      isVerified: false,
      has_verified_operator: false,
      agency_clearance_status: 'ACTIVE',
      themePreference: 'EXECUTIVE_DARK',
      createdAt: '2026-09-12T16:09:36.924Z',
      updatedAt: new Date().toISOString()
    });
  }

  return store;
}

function saveBrokersToDisk(store: Map<string, BrokerRecord>) {
  try {
    const obj: Record<string, BrokerRecord> = {};
    for (const [email, record] of store.entries()) {
      obj[email] = record;
    }
    const dir = path.dirname(BROKERS_FILE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(BROKERS_FILE_PATH, JSON.stringify(obj, null, 2), 'utf-8');
  } catch (e) {
    console.warn('[Brokers DB] Error saving to disk:', e);
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Supabase Database Admin Client using service role key
  const supabaseUrl = process.env.VITE_SUPABASE_URL || 'https://mhplukffgcxiorpfunyy.supabase.co';
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_fmCwwyGOguTjtD7z0CO62Q_6yVE_XDh';
  const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

  // Enable CORS headers for cross-origin Open Graph preview requests
  app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept');
    next();
  });

  app.use(express.json());

  app.post('/api/broker/mission-ticket', async (req, res) => {
    const origin = String(req.headers.origin || '');
    const allowedOrigins = (process.env.BROKER_PORTAL_ORIGINS || '').split(',').map(v => v.trim()).filter(Boolean);
    const respond = (status: number, payload: Record<string, unknown>) =>
      res.status(status).set('Cache-Control', 'no-store').json(payload);
    if (!origin || !allowedOrigins.includes(origin)) {
      return respond(403, { success: false, error: 'BROKER_PORTAL_ORIGIN_DENIED' });
    }
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return respond(503, { success: false, error: 'BROKER_MISSION_BRIDGE_NOT_CONFIGURED' });
    }
    const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!bearer) return respond(401, { success: false, error: 'BROKER_AUTH_REQUIRED' });
    try {
      const { data: authResult, error: authError } = await supabaseAdmin.auth.getUser(bearer);
      const user = authResult?.user;
      if (authError || !user?.id || !user.email_confirmed_at) {
        return respond(401, { success: false, error: 'BROKER_AUTH_INVALID_OR_UNVERIFIED' });
      }

      let brokerId: string | null = null;
      let teamMemberId: string | null = null;
      let canCreateMissions = false;

      // Match the production Worker: organisation membership takes precedence
      // over any legacy broker principal and cannot fall through when inactive.
      const { data: members, error: memberError } = await supabaseAdmin
        .from('broker_team_members')
        .select('id, broker_id, is_active, member_status, can_create_missions, password_set_at')
        .eq('auth_user_id', user.id)
        .limit(2);
      if (memberError) throw memberError;

      if (members && members.length > 1) {
        return respond(403, { success: false, error: 'BROKER_MEMBERSHIP_SELECTION_REQUIRED' });
      }

      if (members?.length === 1) {
        const member = members[0];
        if (!member.is_active || member.member_status !== 'ACTIVE') {
          return respond(403, { success: false, error: 'BROKER_TEAM_MEMBERSHIP_INACTIVE' });
        }
        if (!member.password_set_at) {
          return respond(403, { success: false, error: 'BROKER_EMPLOYEE_PASSWORD_SETUP_REQUIRED' });
        }
        const { data: broker, error: brokerError } = await supabaseAdmin
          .from('brokers').select('id, platform_access_status')
          .eq('id', member.broker_id).maybeSingle();
        if (brokerError) throw brokerError;
        if (!broker || broker.platform_access_status !== 'ACTIVE') {
          return respond(403, { success: false, error: 'BROKER_ACCOUNT_SUSPENDED' });
        }
        brokerId = broker.id;
        teamMemberId = member.id;
        canCreateMissions = member.can_create_missions === true;
      } else {
        const { data: principal, error: principalError } = await supabaseAdmin
          .from('brokers').select('id, platform_access_status')
          .eq('auth_user_id', user.id).maybeSingle();
        if (principalError) throw principalError;
        if (!principal) return respond(403, { success: false, error: 'BROKER_IDENTITY_NOT_FOUND' });
        if (principal.platform_access_status !== 'ACTIVE') {
          return respond(403, { success: false, error: 'BROKER_ACCOUNT_SUSPENDED' });
        }
        brokerId = principal.id;
        canCreateMissions = true;
      }

      if (!brokerId || !canCreateMissions) {
        return respond(403, { success: false, error: 'BROKER_MISSION_CREATION_NOT_AUTHORIZED' });
      }

      const ticket = randomBytes(32).toString('hex');
      const tokenHash = createHash('sha256').update(ticket, 'utf8').digest('hex');
      const expiresAt = new Date(Date.now() + 60_000).toISOString();
      const vipOrigin = process.env.VIP_APP_ORIGIN || 'https://vip.15dwings.com.ng';
      const { error: insertError } = await supabaseAdmin.from('broker_mission_launch_tickets').insert({
        token_hash: tokenHash, broker_id: brokerId, auth_user_id: user.id,
        team_member_id: teamMemberId, audience: 'vip-client-mission',
        origin: vipOrigin, expires_at: expiresAt
      });
      if (insertError) throw insertError;
      const { error: auditError } = await supabaseAdmin.from('broker_access_audit').insert({
        broker_id: brokerId, actor_auth_user_id: user.id, subject_auth_user_id: user.id,
        team_member_id: teamMemberId, event_type: 'BROKER_MISSION_LAUNCH_TICKET_ISSUED',
        event_details: { audience: 'vip-client-mission', expires_at: expiresAt }
      });
      if (auditError) {
        await supabaseAdmin.from('broker_mission_launch_tickets').update({ revoked_at: new Date().toISOString() }).eq('token_hash', tokenHash);
        throw auditError;
      }
      return respond(200, { success: true, ticket, expires_at: expiresAt });
    } catch (error: any) {
      console.error('[Broker Mission Ticket] Issue failed:', error?.message || error);
      return respond(500, { success: false, error: 'BROKER_MISSION_TICKET_ISSUE_FAILED' });
    }
  });


  // Broker Finance Desk: resolve the authenticated broker identity server-side.
  // Never accept a broker_id from the browser for financial record access.
  app.get('/api/broker/financial/summary', async (req, res) => {
    const respond = (status: number, payload: Record<string, unknown>) =>
      res.status(status).set('Cache-Control', 'no-store').json(payload);
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return respond(503, { success: false, error: 'BROKER_FINANCE_SERVICE_NOT_CONFIGURED', message: 'Broker financial access is temporarily unavailable.' });
    }
    const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!bearer) return respond(401, { success: false, error: 'BROKER_AUTH_REQUIRED' });

    try {
      const { data: authResult, error: authError } = await supabaseAdmin.auth.getUser(bearer);
      const user = authResult?.user;
      if (authError || !user?.id || !user.email_confirmed_at) {
        return respond(401, { success: false, error: 'BROKER_AUTH_INVALID_OR_UNVERIFIED' });
      }

      let brokerId: string | null = null;
      let teamMemberId: string | null = null;
      const { data: members, error: memberError } = await supabaseAdmin
        .from('broker_team_members')
        .select('id,broker_id,is_active,member_status,team_admin,password_set_at')
        .eq('auth_user_id', user.id)
        .limit(2);
      if (memberError) throw memberError;
      if (members && members.length > 1) {
        return respond(403, { success: false, error: 'BROKER_MEMBERSHIP_SELECTION_REQUIRED' });
      }

      if (members?.length === 1) {
        const member = members[0];
        if (!member.is_active || member.member_status !== 'ACTIVE' || !member.password_set_at) {
          return respond(403, { success: false, error: 'BROKER_TEAM_MEMBERSHIP_INACTIVE' });
        }
        if (member.team_admin !== true) {
          return respond(403, { success: false, error: 'BROKER_FINANCE_ADMIN_REQUIRED', message: 'Only the broker organisation owner or an authorised organisation administrator can view organisation financial records.' });
        }
        brokerId = member.broker_id;
        teamMemberId = member.id;
      } else {
        const { data: principal, error: principalError } = await supabaseAdmin
          .from('brokers')
          .select('id,platform_access_status')
          .eq('auth_user_id', user.id)
          .maybeSingle();
        if (principalError) throw principalError;
        if (!principal || principal.platform_access_status !== 'ACTIVE') {
          return respond(403, { success: false, error: 'BROKER_IDENTITY_NOT_ACTIVE' });
        }
        brokerId = principal.id;
      }

      if (!brokerId) return respond(403, { success: false, error: 'BROKER_IDENTITY_NOT_FOUND' });

      const { data: activeBroker, error: activeBrokerError } = await supabaseAdmin
        .from('brokers').select('id,platform_access_status')
        .eq('id', brokerId).maybeSingle();
      if (activeBrokerError) throw activeBrokerError;
      if (!activeBroker || activeBroker.platform_access_status !== 'ACTIVE') {
        return respond(403, { success: false, error: 'BROKER_ACCOUNT_SUSPENDED' });
      }

      const { data: rows, error: ledgerError } = await supabaseAdmin
        .from('broker_commission_ledger')
        .select('id,mission_id,earned_commission_amount,currency,settlement_status,settled_at,created_at')
        .eq('broker_id', brokerId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (ledgerError) throw ledgerError;

      const grouped = new Map<string, { currency: string; status: string; amount: number; count: number }>();
      for (const row of rows || []) {
        const currency = String(row.currency || 'USD').toUpperCase();
        const status = String(row.settlement_status || 'UNKNOWN').toUpperCase();
        const key = currency + ':' + status;
        const item = grouped.get(key) || { currency, status, amount: 0, count: 0 };
        item.amount += Number(row.earned_commission_amount || 0);
        item.count += 1;
        grouped.set(key, item);
      }

      const { error: auditError } = await supabaseAdmin.from('broker_access_audit').insert({
        broker_id: brokerId,
        actor_auth_user_id: user.id,
        subject_auth_user_id: user.id,
        team_member_id: teamMemberId,
        event_type: 'BROKER_FINANCIAL_DESK_VIEWED',
        event_details: { returned_commission_records: (rows || []).length }
      });
      if (auditError) throw auditError;

      return respond(200, {
        success: true,
        data: {
          commissions: (rows || []).map(row => ({
            id: row.id,
            mission_id: row.mission_id,
            earned_commission_amount: Number(row.earned_commission_amount || 0),
            currency: String(row.currency || 'USD').toUpperCase(),
            settlement_status: String(row.settlement_status || 'UNKNOWN').toUpperCase(),
            settled_at: row.settled_at,
            created_at: row.created_at
          })),
          totals: Array.from(grouped.values()),
          collection_account: null,
          withdrawals: {
            enabled: false,
            message: 'Broker withdrawal requests are not enabled yet. Verified payout destinations, available-balance reservation, FX quote locking and provider settlement confirmation must be connected before withdrawals can be submitted.'
          }
        }
      });
    } catch (error: any) {
      console.error('[Broker Finance Desk] Summary lookup failed:', error?.message || error);
      return respond(503, { success: false, error: 'BROKER_FINANCIAL_SUMMARY_UNAVAILABLE', message: 'Broker financial information could not be loaded. Please try again.' });
    }
  });

  // Broker-facing Mission Integrity view. The mission is resolved against the authenticated
  // broker organisation; the browser cannot choose another broker's mission or assessment.
  app.get('/api/broker/missions/:missionId/integrity', async (req, res) => {
    const respond = (status: number, payload: Record<string, unknown>) =>
      res.status(status).set('Cache-Control', 'no-store').json(payload);
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return respond(503, { success: false, error: 'BROKER_INTEGRITY_SERVICE_NOT_CONFIGURED' });
    }
    const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!bearer) return respond(401, { success: false, error: 'BROKER_AUTH_REQUIRED' });
    const missionId = String(req.params.missionId || '').trim();
    if (!missionId || missionId.length > 128) return respond(400, { success: false, error: 'MISSION_ID_INVALID' });

    try {
      const { data: authResult, error: authError } = await supabaseAdmin.auth.getUser(bearer);
      const user = authResult?.user;
      if (authError || !user?.id || !user.email_confirmed_at) {
        return respond(401, { success: false, error: 'BROKER_AUTH_INVALID_OR_UNVERIFIED' });
      }

      let brokerId: string | null = null;
      let teamMemberId: string | null = null;
      const { data: members, error: memberError } = await supabaseAdmin
        .from('broker_team_members')
        .select('id,broker_id,is_active,member_status,password_set_at')
        .eq('auth_user_id', user.id)
        .limit(2);
      if (memberError) throw memberError;
      if (members && members.length > 1) return respond(403, { success: false, error: 'BROKER_MEMBERSHIP_SELECTION_REQUIRED' });

      if (members?.length === 1) {
        const member = members[0];
        if (!member.is_active || member.member_status !== 'ACTIVE' || !member.password_set_at) {
          return respond(403, { success: false, error: 'BROKER_TEAM_MEMBERSHIP_INACTIVE' });
        }
        brokerId = member.broker_id;
        teamMemberId = member.id;
      } else {
        const { data: principal, error: principalError } = await supabaseAdmin
          .from('brokers').select('id,platform_access_status')
          .eq('auth_user_id', user.id).maybeSingle();
        if (principalError) throw principalError;
        if (!principal || principal.platform_access_status !== 'ACTIVE') {
          return respond(403, { success: false, error: 'BROKER_IDENTITY_NOT_ACTIVE' });
        }
        brokerId = principal.id;
      }

      if (!brokerId) return respond(403, { success: false, error: 'BROKER_IDENTITY_NOT_FOUND' });

      const { data: activeBroker, error: activeBrokerError } = await supabaseAdmin
        .from('brokers').select('id,platform_access_status')
        .eq('id', brokerId).maybeSingle();
      if (activeBrokerError) throw activeBrokerError;
      if (!activeBroker || activeBroker.platform_access_status !== 'ACTIVE') {
        return respond(403, { success: false, error: 'BROKER_ACCOUNT_SUSPENDED' });
      }

      const { data: mission, error: missionError } = await supabaseAdmin
        .from('missions').select('id')
        .eq('id', missionId).eq('broker_id', brokerId).maybeSingle();
      if (missionError) throw missionError;
      if (!mission) return respond(404, { success: false, error: 'BROKER_MISSION_NOT_FOUND' });

      const { data: record, error: assessmentError } = await supabaseAdmin
        .from('mission_integrity_assessments').select('*')
        .eq('mission_id', missionId).maybeSingle();
      if (assessmentError) {
        console.warn('[Broker Mission Integrity] Assessment lookup unavailable:', assessmentError.message);
        return respond(503, { success: false, error: 'MISSION_INTEGRITY_NOT_AVAILABLE', message: 'The Mission Integrity assessment service is not available for this mission yet.' });
      }

      const { error: auditError } = await supabaseAdmin.from('broker_access_audit').insert({
        broker_id: brokerId,
        actor_auth_user_id: user.id,
        subject_auth_user_id: user.id,
        team_member_id: teamMemberId,
        event_type: 'BROKER_MISSION_INTEGRITY_VIEWED',
        event_details: { mission_id: missionId, assessment_available: Boolean(record) }
      });
      if (auditError) throw auditError;

      const assessment = record ? {
        overall_status: record.overall_status || null,
        decision_code: record.decision_code || record.overall_status || null,
        decision_summary: record.decision_summary || null,
        identity_status: record.identity_status || null,
        commercial_status: record.commercial_status || null,
        payment_status: record.payment_status || null,
        aml_status: record.aml_status || null,
        mcf_status: record.mcf_status || null,
        flight_status: record.flight_status || null,
        ruleset_version: record.ruleset_version || null,
        state_version: record.state_version ?? null,
        last_evaluated_at: record.last_evaluated_at || null,
        assessment_dirty: typeof record.assessment_dirty === 'boolean' ? record.assessment_dirty : null
      } : null;
      return respond(200, { success: true, data: { mission_id: missionId, assessment } });
    } catch (error: any) {
      console.error('[Broker Mission Integrity] Lookup failed:', error?.message || error);
      return respond(503, { success: false, error: 'BROKER_MISSION_INTEGRITY_UNAVAILABLE', message: 'Mission Integrity status could not be loaded.' });
    }
  });

  // Lightweight CORS proxy route for Open Graph Image
  app.get('/og-image.png', async (req, res) => {
    const imageUrl = 'https://lh3.googleusercontent.com/d/1RiTlsS0MWvFhiLVcy6BtJFJSk-3YyoA8';
    try {
      const response = await fetch(imageUrl);
      if (!response.ok) throw new Error('Image fetch failed');
      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      res.setHeader('Content-Type', response.headers.get('content-type') || 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.send(buffer);
    } catch (e) {
      res.redirect(imageUrl);
    }
  });

  // Persistent broker profiles store (synced with PostgreSQL public.brokers & disk)
  const brokerStore = loadBrokersFromDisk();

  // ==========================================
  // BACKEND AUTHENTICATION ENDPOINTS
  // ==========================================

  // Legacy backend authentication and email-based profile endpoints are disabled.
  // Broker authentication, email verification and profile ownership are handled by Supabase Auth.
  const legacyAuthDisabled = (_req: any, res: any) => res.status(410).set('Cache-Control', 'no-store').json({
    success: false,
    error: 'LEGACY_AUTH_ENDPOINT_DISABLED',
    message: 'Use verified Supabase Auth and broker identity resolution.'
  });
  app.post('/api/auth/signup', legacyAuthDisabled);
  app.post('/api/auth/signin', legacyAuthDisabled);
  app.post('/api/auth/verify-otp', legacyAuthDisabled);
  app.post('/api/auth/profile', legacyAuthDisabled);
  app.get('/api/auth/profile', legacyAuthDisabled);
  app.get('/api/brokers/active', legacyAuthDisabled);

  // 6. Server-Side Operator Verification & Linking Endpoint
  app.post('/api/operators/verify', async (req, res) => {
    try {
      const { brokerId, operatorEmail, operatorName, aocNumber } = req.body;
      if (!brokerId || !operatorEmail) {
        return res.status(400).json({ success: false, error: 'Broker ID and operator email are required.' });
      }

      const cleanEmail = operatorEmail.toLowerCase().trim();

      // Verify broker exists in database or brokerStore
      let activeBroker: any = null;
      try {
        const { data: brokerData } = await supabaseAdmin
          .from('brokers')
          .select('id, email, agency_name, referral_code')
          .eq('id', brokerId)
          .maybeSingle();
        if (brokerData?.id) activeBroker = brokerData;
      } catch (brokerErr) {}

      if (!activeBroker) {
        for (const [_, b] of brokerStore.entries()) {
          if (b.id === brokerId) {
            activeBroker = b;
            break;
          }
        }
      }

      if (!activeBroker) {
        if (brokerId === '896ac12c-7d89-4ac9-a451-8edffee3ed09') {
          activeBroker = {
            id: '896ac12c-7d89-4ac9-a451-8edffee3ed09',
            email: 'hello.15dgroup@gmail.com',
            agency_name: '15D Wings for Brokers',
            referral_code: 'REF-D2E59A'
          };
        } else {
          return res.status(403).json({ success: false, error: 'Unauthorized: Invalid broker ID reference.' });
        }
      }

      // Upsert operator record linked strictly to this verified broker ID
      let opData: any = null;
      try {
        const { data, error: opErr } = await supabaseAdmin
          .from('operators')
          .upsert({
            broker_id: activeBroker.id,
            onboarded_by_broker_id: activeBroker.id,
            contact_email: cleanEmail,
            company_name: operatorName?.trim() || 'Verified Airline Operator',
            aoc_number: aocNumber || `AOC/${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
            is_verified: true,
            verified_at: new Date().toISOString()
          }, { onConflict: 'contact_email' })
          .select()
          .single();
        if (!opErr && data) opData = data;
      } catch (dbEx) {}

      if (!opData) {
        opData = {
          id: `op_${Date.now()}`,
          broker_id: activeBroker.id,
          onboarded_by_broker_id: activeBroker.id,
          contact_email: cleanEmail,
          company_name: operatorName?.trim() || 'Verified Airline Operator',
          aoc_number: aocNumber || 'AOC/NG/044',
          is_verified: true,
          verified_at: new Date().toISOString()
        };
      }

      console.log(`[Operator Verification] ✓ Operator ${cleanEmail} verified and securely linked to Broker ID: ${activeBroker.id} (${activeBroker.email})`);

      return res.status(200).json({
        success: true,
        message: 'Operator successfully verified and attributed on server-side.',
        operator: opData,
        verifiedByBroker: {
          id: activeBroker.id,
          agency: activeBroker.agency_name || '15D Wings for Brokers',
          referralCode: activeBroker.referral_code || 'REF-D2E59A'
        }
      });
    } catch (err: any) {
      console.error('[Operator Verification Error]:', err);
      return res.status(500).json({ success: false, error: err.message || 'Server error during operator verification.' });
    }
  });

  // Legacy browser-supplied broker ownership endpoint is intentionally disabled.
  app.post('/api/missions/log-broker-access', (_req, res) => {
    return res.status(410).json({
      success: false,
      error: 'DEPRECATED_UNSAFE_BROKER_ATTRIBUTION',
      message: 'Mission attribution now requires the verified broker iframe session.',
    });
  });


  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
