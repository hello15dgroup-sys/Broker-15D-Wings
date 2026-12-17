import { createClient } from "@supabase/supabase-js";

interface FinanceEnv {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  BROKER_PORTAL_ORIGINS?: string;
  QUIDAX_API_SECRET?: string;
  QUIDAX_WEBHOOK_SECRET?: string;
}

const json = (status: number, body: Record<string, unknown>, origin?: string) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Vary": "Origin",
      ...(origin ? { "Access-Control-Allow-Origin": origin } : {}),
    },
  });

async function resolveBroker(request: Request, env: FinanceEnv) {
  const bearer = (request.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!bearer) return { error: json(401, { success: false, error: "BROKER_AUTH_REQUIRED" }) };

  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: auth, error: authError } = await admin.auth.getUser(bearer);
  const user = auth?.user;
  if (authError || !user?.id || !user.email_confirmed_at) {
    return { error: json(401, { success: false, error: "BROKER_AUTH_INVALID_OR_UNVERIFIED" }) };
  }

  const { data: memberships, error: memberError } = await admin.from("broker_team_members")
    .select("id,broker_id,is_active,member_status,team_admin,can_create_missions,password_set_at")
    .eq("auth_user_id", user.id).limit(2);
  if (memberError) throw memberError;
  if (memberships && memberships.length > 1) {
    return { error: json(403, { success: false, error: "BROKER_MEMBERSHIP_SELECTION_REQUIRED" }) };
  }

  let brokerId: string | null = null;
  let teamMemberId: string | null = null;
  let canManageFinance = false;
  let canCreateMissions = false;

  if (memberships?.length === 1) {
    const member = memberships[0];
    if (!member.is_active || member.member_status !== "ACTIVE" || !member.password_set_at) {
      return { error: json(403, { success: false, error: "BROKER_TEAM_MEMBERSHIP_INACTIVE" }) };
    }
    brokerId = member.broker_id;
    teamMemberId = member.id;
    canManageFinance = member.team_admin === true;
    canCreateMissions = member.can_create_missions === true;
  } else {
    const { data: principal, error: principalError } = await admin.from("brokers")
      .select("id,platform_access_status").eq("auth_user_id", user.id).maybeSingle();
    if (principalError) throw principalError;
    if (!principal || principal.platform_access_status !== "ACTIVE") {
      return { error: json(403, { success: false, error: "BROKER_IDENTITY_NOT_ACTIVE" }) };
    }
    brokerId = principal.id;
    canManageFinance = true;
    canCreateMissions = true;
  }

  const { data: broker, error: brokerError } = await admin.from("brokers")
    .select("id,email,first_name,last_name,legal_first_name,legal_last_name,company_name,account_type,platform_access_status")
    .eq("id", brokerId).maybeSingle();
  if (brokerError) throw brokerError;
  if (!broker || broker.platform_access_status !== "ACTIVE") {
    return { error: json(403, { success: false, error: "BROKER_ACCOUNT_SUSPENDED" }) };
  }
  return { admin, user, broker, brokerId: broker.id, teamMemberId, canManageFinance, canCreateMissions };
}

function safeText(value: unknown, max = 120): string {
  return String(value ?? "").trim().slice(0, max);
}

async function handleStablecoinAddress(request: Request, env: FinanceEnv, origin: string) {
  if (!env.QUIDAX_API_SECRET) {
    return json(503, { success: false, error: "QUIDAX_NOT_CONFIGURED", message: "Stablecoin address provisioning is not enabled until Quidax credentials and provider approvals are configured." }, origin);
  }
  const ctx = await resolveBroker(request, env);
  if ("error" in ctx) return ctx.error;
  if (!ctx.canManageFinance) return json(403, { success: false, error: "BROKER_FINANCE_ADMIN_REQUIRED" }, origin);

  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const currency = safeText(body.currency, 12).toUpperCase();
  const networkCode = safeText(body.network, 32).toLowerCase();
  const country = safeText(body.country_code, 2).toUpperCase();
  if (!/^[A-Z0-9]{2,12}$/.test(currency) || !/^[a-z0-9_-]{2,32}$/.test(networkCode) || !/^[A-Z]{2}$/.test(country)) {
    return json(400, { success: false, error: "INVALID_STABLECOIN_ROUTE" }, origin);
  }

  const { data: provider, error: providerError } = await ctx.admin.from("financial_providers")
    .select("id,operating_status").eq("provider_code", "QUIDAX").maybeSingle();
  if (providerError) throw providerError;
  if (!provider || provider.operating_status !== "ACTIVE") {
    return json(503, { success: false, error: "QUIDAX_PROVIDER_NOT_ACTIVE" }, origin);
  }

  const [{ data: asset, error: assetError }, { data: network, error: networkError }] = await Promise.all([
    ctx.admin.from("financial_assets").select("id,asset_code,asset_class,asset_status,regulatory_status,enabled_for_deposits")
      .eq("asset_code", currency).maybeSingle(),
    ctx.admin.from("financial_networks").select("id,network_code,network_status")
      .eq("network_code", networkCode).maybeSingle(),
  ]);
  if (assetError) throw assetError;
  if (networkError) throw networkError;
  if (!asset || asset.asset_class !== "STABLECOIN" || asset.asset_status !== "ACTIVE" ||
      asset.regulatory_status !== "APPROVED" || !asset.enabled_for_deposits || !network || network.network_status !== "ACTIVE") {
    return json(403, { success: false, error: "ASSET_OR_NETWORK_NOT_APPROVED" }, origin);
  }

  const { data: pair, error: pairError } = await ctx.admin.from("financial_asset_networks")
    .select("id,regulatory_status,deposit_enabled,provider_asset_code")
    .eq("asset_id", asset.id).eq("network_id", network.id).maybeSingle();
  if (pairError) throw pairError;
  if (!pair || pair.regulatory_status !== "APPROVED" || !pair.deposit_enabled) {
    return json(403, { success: false, error: "ASSET_NETWORK_NOT_APPROVED" }, origin);
  }

  const { data: rail, error: railError } = await ctx.admin.from("broker_payment_rail_rules")
    .select("id").eq("country_code", country).eq("asset_id", asset.id).eq("network_id", network.id)
    .eq("provider_id", provider.id).eq("operation", "COLLECTION")
    .eq("rule_status", "APPROVED").eq("enabled", true)
    .lte("effective_from", new Date().toISOString()).or("effective_until.is.null,effective_until.gt." + new Date().toISOString())
    .maybeSingle();
  if (railError) throw railError;
  if (!rail) return json(403, { success: false, error: "COUNTRY_ROUTE_NOT_APPROVED", message: "This asset and network are not enabled for collection in the selected country." }, origin);

  const { data: capabilities, error: capabilityError } = await ctx.admin.from("financial_provider_capabilities")
    .select("capability_code,capability_status,asset_id,network_id,jurisdiction_code")
    .eq("provider_id", provider.id)
    .in("capability_code", ["CREATE_CUSTOMER", "PROVISION_DEPOSIT_ADDRESS", "PROCESS_STABLECOIN_DEPOSIT"])
    .eq("capability_status", "ENABLED");
  if (capabilityError) throw capabilityError;
  const capabilityEnabled = (code: string) => (capabilities || []).some((c: any) =>
    c.capability_code === code &&
    (c.asset_id === null || c.asset_id === asset.id) &&
    (c.network_id === null || c.network_id === network.id) &&
    (c.jurisdiction_code === "GLOBAL" || c.jurisdiction_code === country));
  if (!["CREATE_CUSTOMER", "PROVISION_DEPOSIT_ADDRESS", "PROCESS_STABLECOIN_DEPOSIT"].every(capabilityEnabled)) {
    return json(503, { success: false, error: "QUIDAX_CAPABILITY_NOT_ENABLED" }, origin);
  }

  const idem = `broker:${ctx.brokerId}:asset:${asset.id}:network:${network.id}:country:${country}`;
  const { data: priorAccount, error: priorError } = await ctx.admin.from("broker_financial_accounts")
    .select("id,account_status,currency_code,network_id,wallet_address,destination_tag,provider_customer_reference")
    .eq("broker_id", ctx.brokerId).eq("provider_id", provider.id).eq("asset_id", asset.id)
    .eq("network_id", network.id).eq("account_kind", "STABLECOIN_COLLECTION").maybeSingle();
  if (priorError) throw priorError;
  if (priorAccount?.account_status === "ACTIVE" && priorAccount.wallet_address) {
    return json(200, { success: true, data: priorAccount }, origin);
  }

  const { data: requestRow, error: requestError } = await ctx.admin.from("broker_financial_account_provisioning_requests")
    .insert({
      broker_id: ctx.brokerId, provider_id: provider.id, asset_id: asset.id, network_id: network.id,
      account_kind: "STABLECOIN_COLLECTION", currency_code: currency, jurisdiction_code: country,
      idempotency_key: idem, request_status: "QUEUED", created_by: ctx.user.id,
      request_metadata: { source: "broker_finance_desk" },
    }).select("id").single();
  if (requestError) {
    if (requestError.code === "23505") {
      return json(409, { success: false, error: "PROVISIONING_ALREADY_REQUESTED", message: "A provisioning request already exists. It must be reconciled before another Quidax account is created." }, origin);
    }
    throw requestError;
  }

  const firstName = safeText(ctx.broker.legal_first_name || ctx.broker.first_name || ctx.broker.company_name || "Broker", 60);
  const lastName = safeText(ctx.broker.legal_last_name || ctx.broker.last_name || "Account", 60);
  const email = safeText(ctx.broker.email, 180).toLowerCase();
  if (!email || !email.includes("@")) {
    await ctx.admin.from("broker_financial_account_provisioning_requests").update({ request_status: "FAILED", failure_code: "BROKER_EMAIL_MISSING" }).eq("id", requestRow.id);
    return json(422, { success: false, error: "BROKER_EMAIL_REQUIRED_FOR_QUIDAX_SUBACCOUNT" }, origin);
  }

  try {
    const quidaxHeaders = { Authorization: `Bearer ${env.QUIDAX_API_SECRET}`, Accept: "application/json", "Content-Type": "application/json" };
    const { data: existingCustomerAccount, error: customerLookupError } = await ctx.admin.from("broker_financial_accounts")
      .select("provider_customer_reference")
      .eq("broker_id", ctx.brokerId).eq("provider_id", provider.id)
      .eq("account_kind", "STABLECOIN_COLLECTION")
      .not("provider_customer_reference", "is", null)
      .limit(1).maybeSingle();
    if (customerLookupError) throw customerLookupError;

    let customerId = existingCustomerAccount?.provider_customer_reference || null;
    if (!customerId) {
      const customerResponse = await fetch("https://openapi.quidax.io/exchange-open-api/api/v1/users", {
        method: "POST", headers: quidaxHeaders, body: JSON.stringify({ email, first_name: firstName, last_name: lastName }),
      });
      const customerPayload: any = await customerResponse.json().catch(() => ({}));
      customerId = customerPayload?.data?.id || null;
      if (!customerResponse.ok || customerPayload?.status !== "success" || !customerId) {
        throw new Error(`QUIDAX_CUSTOMER_CREATE_FAILED_${customerResponse.status}`);
      }
    }

    const addressUrl = new URL(`https://openapi.quidax.io/exchange-open-api/api/v1/users/${encodeURIComponent(customerId)}/wallets/${encodeURIComponent(currency.toLowerCase())}/addresses`);
    addressUrl.searchParams.set("network", networkCode);
    const addressResponse = await fetch(addressUrl.toString(), { method: "POST", headers: quidaxHeaders });
    const addressPayload: any = await addressResponse.json().catch(() => ({}));
    const walletAddress = addressPayload?.data?.address;
    if (!addressResponse.ok || addressPayload?.status !== "success" || !walletAddress) {
      throw new Error(`QUIDAX_ADDRESS_CREATE_FAILED_${addressResponse.status}`);
    }

    const { data: account, error: accountError } = await ctx.admin.from("broker_financial_accounts").insert({
      broker_id: ctx.brokerId, provider_id: provider.id, asset_id: asset.id, network_id: network.id,
      account_kind: "STABLECOIN_COLLECTION", provider_customer_reference: customerId,
      provider_account_reference: addressPayload.data.id || null, provider_wallet_reference: addressPayload.data.id || null,
      currency_code: currency, account_status: "ACTIVE", wallet_address: walletAddress,
      destination_tag: addressPayload.data.destination_tag || null,
      custody_model: "INDIVIDUAL_SUBACCOUNT", is_default: false,
      provider_metadata: { provider: "QUIDAX", network: networkCode, address_id: addressPayload.data.id || null },
    }).select("id,account_status,currency_code,network_id,wallet_address,destination_tag,provider_customer_reference").single();
    if (accountError) throw accountError;

    await ctx.admin.from("broker_financial_account_provisioning_requests").update({
      request_status: "ACTIVE", provider_request_reference: String(customerId), completed_at: new Date().toISOString(),
    }).eq("id", requestRow.id);
    await ctx.admin.from("broker_access_audit").insert({
      broker_id: ctx.brokerId, actor_auth_user_id: ctx.user.id, subject_auth_user_id: ctx.user.id,
      team_member_id: ctx.teamMemberId, event_type: "BROKER_STABLECOIN_COLLECTION_ADDRESS_PROVISIONED",
      event_details: { asset: currency, network: networkCode, country_code: country, account_id: account.id },
    });
    return json(201, { success: true, data: account }, origin);
  } catch (error: any) {
    await ctx.admin.from("broker_financial_account_provisioning_requests").update({
      request_status: "FAILED", failure_code: "QUIDAX_PROVISIONING_FAILED",
      failure_message: String(error?.message || "Provider request failed").slice(0, 180),
    }).eq("id", requestRow.id);
    return json(502, { success: false, error: "QUIDAX_PROVISIONING_FAILED", message: "The provider did not complete wallet provisioning. The request is held for reconciliation; it will not be retried automatically." }, origin);
  }
}

async function handleQuidaxWebhook(request: Request, env: FinanceEnv) {
  if (!env.QUIDAX_WEBHOOK_SECRET) return json(503, { success: false, error: "QUIDAX_WEBHOOK_NOT_CONFIGURED" });
  const raw = await request.text();
  const signatureHeader = request.headers.get("quidax-signature") || "";
  const parts = Object.fromEntries(signatureHeader.split(",").map((part) => {
    const [key, value] = part.trim().split("=");
    return [key, value];
  }));
  const timestamp = parts.t || parts.timestamp;
  const signature = parts.v1 || parts.signature;
  if (!timestamp || !signature || !/^\d+$/.test(timestamp)) return json(401, { success: false, error: "INVALID_QUIDAX_SIGNATURE" });

  const body = JSON.parse(raw);
  const signedPayload = `${timestamp}.${JSON.stringify(body)}`;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.QUIDAX_WEBHOOK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(signedPayload));
  const expected = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
  if (expected.length !== signature.length) return json(401, { success: false, error: "INVALID_QUIDAX_SIGNATURE" });
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  if (mismatch !== 0) return json(401, { success: false, error: "INVALID_QUIDAX_SIGNATURE" });

  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json(503, { success: false, error: "FINANCE_DATABASE_NOT_CONFIGURED" });
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const eventName = safeText(body?.event, 80).toLowerCase();
  const data = body?.data || {};
  if (!eventName.startsWith("deposit.")) return json(200, { success: true, ignored: true });

  const quidaxUserId = safeText(data?.wallet?.user?.id, 120);
  const depositId = safeText(data?.id, 120);
  const currency = safeText(data?.currency, 12).toUpperCase();
  if (!quidaxUserId || !depositId || !currency) return json(400, { success: false, error: "INCOMPLETE_DEPOSIT_EVENT" });

  const paymentAddressId = safeText(data?.payment_address?.id, 120);
  if (!paymentAddressId) return json(200, { success: true, ignored: true, reason: "DEPOSIT_ADDRESS_REFERENCE_MISSING" });
  const { data: account, error: accountError } = await admin.from("broker_financial_accounts")
    .select("id,broker_id,provider_id,asset_id,network_id,currency_code")
    .eq("provider_customer_reference", quidaxUserId).eq("provider_wallet_reference", paymentAddressId)
    .eq("currency_code", currency).eq("account_kind", "STABLECOIN_COLLECTION").maybeSingle();
  if (accountError) throw accountError;
  if (!account) return json(200, { success: true, ignored: true, reason: "UNMAPPED_QUIdAX_ACCOUNT" });

  const { data: provider } = await admin.from("financial_providers").select("id").eq("provider_code", "QUIDAX").maybeSingle();
  if (!provider) return json(503, { success: false, error: "QUIDAX_PROVIDER_RECORD_MISSING" });

  let confirmed = false;
  if (env.QUIDAX_API_SECRET && (eventName === "deposit.successful" || (eventName === "deposit.transaction.confirmation" && ["confirmed", "accepted", "done", "successful"].includes(String(data.status || "").toLowerCase())))) {
    const verifyResponse = await fetch(`https://openapi.quidax.io/exchange-open-api/api/v1/users/${encodeURIComponent(quidaxUserId)}/deposits/${encodeURIComponent(depositId)}`, {
      headers: { Authorization: `Bearer ${env.QUIDAX_API_SECRET}`, Accept: "application/json" },
    });
    const verifyPayload: any = await verifyResponse.json().catch(() => ({}));
    const providerStatus = String(verifyPayload?.data?.state || verifyPayload?.data?.status || "").toLowerCase();
    confirmed = verifyResponse.ok && ["accepted", "confirmed", "done", "successful", "completed"].includes(providerStatus);
  }

  const idem = `quidax:deposit:${quidaxUserId}:${depositId}`;
  const { error: insertError } = await admin.from("broker_financial_events").insert({
    broker_id: account.broker_id, provider_id: provider.id, provider_account_id: account.id,
    asset_id: account.asset_id, network_id: account.network_id,
    event_type: confirmed ? "COLLECTION_CONFIRMED" : "COLLECTION_PENDING",
    event_status: confirmed ? "CONFIRMED" : "PENDING",
    amount: Number(data.amount || 0), fee_amount: Number(data.fee || 0), currency_code: currency,
    provider_transaction_reference: depositId, blockchain_transaction_hash: data.txid || null,
    idempotency_key: idem, occurred_at: data.created_at || null, verified_at: confirmed ? new Date().toISOString() : null,
    event_metadata: { event: eventName, provider_status: data.status || null, confirmations: data.payment_transaction?.confirmations || null, required_confirmations: data.payment_transaction?.required_confirmations || null },
  });
  if (insertError && insertError.code !== "23505") throw insertError;
  return json(200, { success: true, duplicate: insertError?.code === "23505", confirmed, posted_to_wallet: false });
}

export async function handleBrokerFinanceAPI(request: Request, env: FinanceEnv, pathname: string): Promise<Response> {
  const origin = request.headers.get("Origin") || "";
  const allowed = (env.BROKER_PORTAL_ORIGINS || "").split(",").map((v) => v.trim()).filter(Boolean);
  if (pathname === "/api/broker/finance/quidax/webhook" && request.method === "POST") {
    try { return await handleQuidaxWebhook(request, env); }
    catch { return json(500, { success: false, error: "QUIDAX_WEBHOOK_PROCESSING_FAILED" }); }
  }
  if (!origin || !allowed.includes(origin)) return json(403, { success: false, error: "BROKER_PORTAL_ORIGIN_DENIED" });
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json(503, { success: false, error: "BROKER_FINANCE_SERVICE_NOT_CONFIGURED" }, origin);

  try {
    if (pathname === "/api/broker/finance/stablecoin-address" && request.method === "POST") {
      return await handleStablecoinAddress(request, env, origin);
    }
    if (pathname === "/api/broker/finance/summary" && request.method === "GET") {
      const ctx = await resolveBroker(request, env);
      if ("error" in ctx) return ctx.error;
      const [accounts, commissions, withdrawals] = await Promise.all([
        ctx.admin.from("broker_financial_accounts").select("id,account_kind,currency_code,account_status,account_name,account_number_masked,bank_name,wallet_address,destination_tag,created_at").eq("broker_id", ctx.brokerId).order("created_at", { ascending: false }),
        ctx.admin.from("broker_commission_ledger").select("id,mission_id,earned_commission_amount,currency,settlement_status,settled_at,created_at").eq("broker_id", ctx.brokerId).order("created_at", { ascending: false }).limit(100),
        ctx.admin.from("broker_withdrawal_requests").select("id,amount,fee_amount,destination_amount,currency_code,destination_currency_code,withdrawal_status,provider_transfer_reference,created_at,settled_at").eq("broker_id", ctx.brokerId).order("created_at", { ascending: false }).limit(100),
      ]);
      if (accounts.error) throw accounts.error;
      if (commissions.error) throw commissions.error;
      if (withdrawals.error) throw withdrawals.error;
      await ctx.admin.from("broker_access_audit").insert({
        broker_id: ctx.brokerId, actor_auth_user_id: ctx.user.id, subject_auth_user_id: ctx.user.id,
        team_member_id: ctx.teamMemberId, event_type: "BROKER_FINANCIAL_DESK_VIEWED",
        event_details: { account_count: accounts.data?.length || 0 },
      });
      return json(200, { success: true, data: { accounts: accounts.data || [], commissions: commissions.data || [], withdrawals: withdrawals.data || [] } }, origin);
    }
    return json(404, { success: false, error: "BROKER_FINANCE_ROUTE_NOT_FOUND" }, origin);
  } catch {
    return json(500, { success: false, error: "BROKER_FINANCE_OPERATION_FAILED" }, origin);
  }
}
