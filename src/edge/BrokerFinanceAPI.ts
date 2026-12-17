import { createClient } from "@supabase/supabase-js";

interface FinanceEnv {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  BROKER_PORTAL_ORIGINS?: string;
  QUIDAX_API_SECRET?: string;
  QUIDAX_WEBHOOK_SECRET?: string;
  BROKER_FINANCE_ENCRYPTION_KEY?: string;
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

async function claimMissionPaymentRail(admin: any, brokerId: string, missionId: string, pricingSnapshotId: string, railType: "BANK_TRANSFER" | "STABLECOIN", expiresAt: string) {
  const { data, error } = await admin.rpc("broker_claim_mission_payment_rail", {
    p_broker_id: brokerId, p_mission_id: missionId, p_pricing_snapshot_id: pricingSnapshotId,
    p_rail_type: railType, p_expires_at: expiresAt,
  });
  if (error) throw error;
  if (!data) throw new Error("MISSION_PAYMENT_RAIL_CLAIM_FAILED");
  return String(data);
}

async function updateMissionPaymentClaim(admin: any, claimId: string, claimStatus: string) {
  const { error } = await admin.from("broker_mission_payment_claims")
    .update({ claim_status: claimStatus, updated_at: new Date().toISOString() }).eq("id", claimId);
  if (error) throw error;
}

async function expireStaleMissionInstructions(admin: any, brokerId: string, missionId: string) {
  const now = new Date().toISOString();
  const [cryptoResult, bankResult, claimResult] = await Promise.all([
    admin.from("broker_mission_payment_instructions").update({ instruction_status: "EXPIRED", updated_at: now })
      .eq("broker_id", brokerId).eq("mission_id", missionId).in("instruction_status", ["PROVISIONING","ACTIVE"]).lte("expires_at", now),
    admin.from("broker_mission_bank_payment_instructions").update({ instruction_status: "EXPIRED", updated_at: now })
      .eq("broker_id", brokerId).eq("mission_id", missionId).eq("instruction_status", "ACTIVE").lte("expires_at", now),
    admin.from("broker_mission_payment_claims").update({ claim_status: "EXPIRED", updated_at: now })
      .eq("broker_id", brokerId).eq("mission_id", missionId).in("claim_status", ["CLAIMED","PROVISIONING","ACTIVE"]).lte("expires_at", now),
  ]);
  if (cryptoResult.error) throw cryptoResult.error;
  if (bankResult.error) throw bankResult.error;
  if (claimResult.error) throw claimResult.error;
}

function safeText(value: unknown, max = 120): string {
  return String(value ?? "").trim().slice(0, max);
}

function decimalUnits(value: unknown, decimals: number): bigint | null {
  const raw = String(value ?? "").trim();
  if (!/^\\d+(\\.\\d+)?$/.test(raw)) return null;
  const [whole, fraction = ""] = raw.split(".");
  if (fraction.length > decimals) return null;
  return BigInt((whole + fraction.padEnd(decimals, "0")) || "0");
}

async function handleStablecoinAddress(request: Request, env: FinanceEnv, origin: string) {
  if (!env.QUIDAX_API_SECRET) {
    return json(503, { success: false, error: "QUIDAX_NOT_CONFIGURED", message: "Stablecoin collection is not enabled until Quidax credentials and provider approvals are configured." }, origin);
  }
  const ctx = await resolveBroker(request, env);
  if ("error" in ctx) return ctx.error;
  if (!ctx.canManageFinance) return json(403, { success: false, error: "BROKER_FINANCE_ADMIN_REQUIRED" }, origin);

  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const currency = safeText(body.currency, 12).toUpperCase();
  const networkCode = safeText(body.network, 32).toLowerCase();
  const missionId = safeText(body.mission_id, 64);
  const pricingSnapshotId = safeText(body.pricing_snapshot_id, 64);
  if (!/^[A-Z0-9]{2,12}$/.test(currency) || !/^[a-z0-9_-]{2,32}$/.test(networkCode) || !missionId || !pricingSnapshotId) {
    return json(400, { success: false, error: "MISSION_PAYMENT_DETAILS_REQUIRED" }, origin);
  }

  const [{ data: profile, error: profileError }, { data: mission, error: missionError }, { data: quote, error: quoteError }] = await Promise.all([
    ctx.admin.from("broker_financial_profiles").select("country_code,kyc_status,aml_status").eq("broker_id", ctx.brokerId).maybeSingle(),
    ctx.admin.from("missions").select("id,broker_id").eq("id", missionId).eq("broker_id", ctx.brokerId).maybeSingle(),
    ctx.admin.from("broker_pricing_snapshots").select("id,client_total,currency_code").eq("id", pricingSnapshotId).eq("broker_id", ctx.brokerId).eq("mission_id", missionId).maybeSingle(),
  ]);
  if (profileError) throw profileError;
  if (missionError) throw missionError;
  if (quoteError) throw quoteError;
  if (!profile?.country_code || profile.kyc_status !== "VERIFIED" || profile.aml_status !== "CLEAR") {
    return json(403, { success: false, error: "BROKER_KYC_COUNTRY_NOT_VERIFIED", message: "Stablecoin collection requires a verified broker identity, AML clearance and verified country of operation." }, origin);
  }
  if (!mission) return json(404, { success: false, error: "BROKER_MISSION_NOT_FOUND" }, origin);
  if (!quote || quote.currency_code !== "USD" || Number(quote.client_total) <= 0) {
    return json(422, { success: false, error: "USD_PRICING_SNAPSHOT_REQUIRED", message: "This stablecoin collection route currently supports USD-denominated mission quotes only. Other quote currencies require a verified FX quote first." }, origin);
  }
  const country = String(profile.country_code).toUpperCase();

  const { data: provider, error: providerError } = await ctx.admin.from("financial_providers")
    .select("id,operating_status").eq("provider_code", "QUIDAX").maybeSingle();
  if (providerError) throw providerError;
  if (!provider || provider.operating_status !== "ACTIVE") {
    return json(503, { success: false, error: "QUIDAX_PROVIDER_NOT_ACTIVE" }, origin);
  }

  const [{ data: asset, error: assetError }, { data: network, error: networkError }] = await Promise.all([
    ctx.admin.from("financial_assets").select("id,asset_code,asset_class,asset_status,regulatory_status,enabled_for_deposits,default_decimals")
      .eq("asset_code", currency).maybeSingle(),
    ctx.admin.from("financial_networks").select("id,network_code,network_status")
      .eq("network_code", networkCode).maybeSingle(),
  ]);
  if (assetError) throw assetError;
  if (networkError) throw networkError;
  if (!asset || asset.asset_class !== "STABLECOIN" ||
      asset.asset_status !== "ACTIVE" || asset.regulatory_status !== "APPROVED" ||
      !asset.enabled_for_deposits || !network || network.network_status !== "ACTIVE") {
    return json(403, { success: false, error: "ASSET_OR_NETWORK_NOT_APPROVED" }, origin);
  }

  const { data: pair, error: pairError } = await ctx.admin.from("financial_asset_networks")
    .select("id,regulatory_status,deposit_enabled")
    .eq("asset_id", asset.id).eq("network_id", network.id).maybeSingle();
  if (pairError) throw pairError;
  if (!pair || pair.regulatory_status !== "APPROVED" || !pair.deposit_enabled) {
    return json(403, { success: false, error: "ASSET_NETWORK_NOT_APPROVED" }, origin);
  }

  const now = new Date().toISOString();
  const { data: rail, error: railError } = await ctx.admin.from("broker_payment_rail_rules")
    .select("id").eq("country_code", country).eq("asset_id", asset.id).eq("network_id", network.id)
    .eq("provider_id", provider.id).eq("operation", "COLLECTION")
    .eq("rule_status", "APPROVED").eq("enabled", true)
    .lte("effective_from", now).or("effective_until.is.null,effective_until.gt." + now)
    .maybeSingle();
  if (railError) throw railError;
  if (!rail) return json(403, { success: false, error: "COUNTRY_ROUTE_NOT_APPROVED", message: "This stablecoin and network are not approved for collection in the broker's verified country." }, origin);

  const { data: capabilities, error: capabilityError } = await ctx.admin.from("financial_provider_capabilities")
    .select("capability_code,capability_status,asset_id,network_id,jurisdiction_code")
    .eq("provider_id", provider.id)
    .in("capability_code", ["CREATE_CUSTOMER", "PROVISION_DEPOSIT_ADDRESS", "PROCESS_STABLECOIN_DEPOSIT"])
    .eq("capability_status", "ENABLED");
  if (capabilityError) throw capabilityError;
  const capabilityEnabled = (code: string) => (capabilities || []).some((cap: any) =>
    cap.capability_code === code &&
    (cap.asset_id === null || cap.asset_id === asset.id) &&
    (cap.network_id === null || cap.network_id === network.id) &&
    (cap.jurisdiction_code === "GLOBAL" || cap.jurisdiction_code === country));
  if (!["CREATE_CUSTOMER", "PROVISION_DEPOSIT_ADDRESS", "PROCESS_STABLECOIN_DEPOSIT"].every(capabilityEnabled)) {
    return json(503, { success: false, error: "QUIDAX_CAPABILITY_NOT_ENABLED" }, origin);
  }

  await expireStaleMissionInstructions(ctx.admin, ctx.brokerId, missionId);
  const { data: competingBankInstruction, error: competingBankError } = await ctx.admin.from("broker_mission_bank_payment_instructions")
    .select("id").eq("broker_id", ctx.brokerId).eq("mission_id", missionId)
    .in("instruction_status", ["ACTIVE","PAYMENT_DECLARED","PAYMENT_PENDING_VERIFICATION","REVIEW_REQUIRED","PAID"]).limit(1).maybeSingle();
  if (competingBankError) throw competingBankError;
  if (competingBankInstruction) return json(409, { success: false, error: "MISSION_PAYMENT_RAIL_ALREADY_ISSUED", message: "A bank payment instruction is already active for this mission quote. Cancel or expire it before issuing a different payment rail." }, origin);

  const idem = `broker:${ctx.brokerId}:mission:${missionId}:quote:${pricingSnapshotId}:asset:${asset.id}:network:${network.id}`;
  const { data: priorInstruction, error: priorError } = await ctx.admin.from("broker_mission_payment_instructions")
    .select("id,instruction_status,payment_address,destination_tag,expected_amount,expected_currency_code,expires_at")
    .eq("idempotency_key", idem).maybeSingle();
  if (priorError) throw priorError;
  if (priorInstruction) return json(200, { success: true, data: priorInstruction }, origin);

  const { data: requestRow, error: requestError } = await ctx.admin.from("broker_financial_account_provisioning_requests")
    .insert({
      broker_id: ctx.brokerId, provider_id: provider.id, asset_id: asset.id, network_id: network.id,
      account_kind: "STABLECOIN_COLLECTION", currency_code: currency, jurisdiction_code: country,
      idempotency_key: idem, request_status: "QUEUED", created_by: ctx.user.id,
      request_metadata: { source: "broker_mission_payment", mission_id: missionId, pricing_snapshot_id: pricingSnapshotId },
    }).select("id").single();
  if (requestError) {
    if (requestError.code === "23505") return json(409, { success: false, error: "PROVISIONING_ALREADY_REQUESTED", message: "This mission payment instruction is already being provisioned or requires reconciliation." }, origin);
    throw requestError;
  }

  const email = safeText(ctx.broker.email || ctx.user.email, 180).toLowerCase();
  if (!email || !email.includes("@")) {
    await ctx.admin.from("broker_financial_account_provisioning_requests").update({ request_status: "FAILED", failure_code: "BROKER_EMAIL_MISSING" }).eq("id", requestRow.id);
    return json(422, { success: false, error: "BROKER_EMAIL_REQUIRED_FOR_QUIDAX_SUBACCOUNT" }, origin);
  }

  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  let paymentClaimId = "";
  try {
    paymentClaimId = await claimMissionPaymentRail(ctx.admin, ctx.brokerId, missionId, pricingSnapshotId, "STABLECOIN", expiresAt);
  } catch (claimError) {
    await ctx.admin.from("broker_financial_account_provisioning_requests").update({ request_status: "FAILED", failure_code: "MISSION_PAYMENT_RAIL_ALREADY_CLAIMED" }).eq("id", requestRow.id);
    return json(409, { success: false, error: "MISSION_PAYMENT_RAIL_ALREADY_CLAIMED", message: "Another payment method is already active or being provisioned for this mission." }, origin);
  }

  try {
    const quidaxHeaders = { Authorization: `Bearer ${env.QUIDAX_API_SECRET}`, Accept: "application/json", "Content-Type": "application/json" };
    const [{ data: existingCustomerAccount, error: customerLookupError }, { data: priorProvisioning, error: priorProvisioningError }] = await Promise.all([
      ctx.admin.from("broker_financial_accounts").select("provider_customer_reference")
        .eq("broker_id", ctx.brokerId).eq("provider_id", provider.id)
        .eq("account_kind", "STABLECOIN_COLLECTION").not("provider_customer_reference", "is", null)
        .limit(1).maybeSingle(),
      ctx.admin.from("broker_financial_account_provisioning_requests").select("provider_customer_reference")
        .eq("broker_id", ctx.brokerId).eq("provider_id", provider.id)
        .eq("account_kind", "STABLECOIN_COLLECTION").not("provider_customer_reference", "is", null)
        .order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (customerLookupError) throw customerLookupError;
    if (priorProvisioningError) throw priorProvisioningError;

    let customerId = existingCustomerAccount?.provider_customer_reference || priorProvisioning?.provider_customer_reference || null;
    if (!customerId) {
      const firstName = safeText(ctx.broker.legal_first_name || ctx.broker.first_name, 60);
      const lastName = safeText(ctx.broker.legal_last_name || ctx.broker.last_name, 60);
      if (!firstName || !lastName) throw new Error("QUIDAX_LEGAL_CONTACT_NAME_REQUIRED");
      const customerResponse = await fetch("https://openapi.quidax.io/exchange-open-api/api/v1/users", {
        method: "POST", headers: quidaxHeaders, body: JSON.stringify({ email, first_name: firstName, last_name: lastName }),
      });
      const customerPayload: any = await customerResponse.json().catch(() => ({}));
      customerId = customerPayload?.data?.id || null;
      if (!customerResponse.ok || customerPayload?.status !== "success" || !customerId) {
        throw new Error(`QUIDAX_CUSTOMER_CREATE_FAILED_${customerResponse.status}`);
      }
    }

    const { error: customerReferenceError } = await ctx.admin.from("broker_financial_account_provisioning_requests").update({
      request_status: "PROVISIONING", provider_request_reference: String(customerId), provider_customer_reference: String(customerId),
    }).eq("id", requestRow.id);
    if (customerReferenceError) throw customerReferenceError;

    const walletResponse = await fetch(`https://openapi.quidax.io/exchange-open-api/api/v1/users/${encodeURIComponent(customerId)}/wallets/${encodeURIComponent(currency.toLowerCase())}`, {
      headers: { Authorization: `Bearer ${env.QUIDAX_API_SECRET}`, Accept: "application/json" },
    });
    if (!walletResponse.ok) throw new Error(`QUIDAX_WALLET_LOOKUP_FAILED_${walletResponse.status}`);
    const walletPayload: any = await walletResponse.json().catch(() => ({}));
    const providerNetworks = Array.isArray(walletPayload?.data?.networks) ? walletPayload.data.networks : [];
    const providerNetwork = providerNetworks.find((candidate: any) =>
      String(candidate?.id || "").toLowerCase() === networkCode && candidate?.deposits_enabled === true);
    if (!providerNetwork) throw new Error("QUIDAX_NETWORK_NOT_ENABLED_FOR_BROKER_WALLET");

    const addressUrl = new URL(`https://openapi.quidax.io/exchange-open-api/api/v1/users/${encodeURIComponent(customerId)}/wallets/${encodeURIComponent(currency.toLowerCase())}/addresses`);
    addressUrl.searchParams.set("network", networkCode);
    const addressResponse = await fetch(addressUrl.toString(), { method: "POST", headers: quidaxHeaders });
    const addressPayload: any = await addressResponse.json().catch(() => ({}));
    const walletAddress = addressPayload?.data?.address || null;
    const addressReference = addressPayload?.data?.id;
    if (!addressResponse.ok || addressPayload?.status !== "success" || !addressReference) {
      throw new Error(`QUIDAX_ADDRESS_CREATE_FAILED_${addressResponse.status}`);
    }
    const accountStatus = walletAddress ? "ACTIVE" : "PROVISIONING";
    const instructionStatus = walletAddress ? "ACTIVE" : "PROVISIONING";

    await updateMissionPaymentClaim(ctx.admin, paymentClaimId, instructionStatus);
    const { error: requestStateError } = await ctx.admin.from("broker_financial_account_provisioning_requests").update({
      request_status: instructionStatus, provider_request_reference: String(customerId), provider_customer_reference: String(customerId),
      provider_address_reference: String(addressReference), completed_at: walletAddress ? new Date().toISOString() : null,
    }).eq("id", requestRow.id);
    if (requestStateError) throw requestStateError;

    const { data: account, error: accountError } = await ctx.admin.from("broker_financial_accounts").insert({
      broker_id: ctx.brokerId, provider_id: provider.id, asset_id: asset.id, network_id: network.id,
      account_kind: "STABLECOIN_COLLECTION", provider_customer_reference: customerId,
      provider_account_reference: addressReference, provider_wallet_reference: addressReference,
      currency_code: currency, account_status: accountStatus, wallet_address: walletAddress,
      destination_tag: addressPayload.data.destination_tag || null,
      custody_model: "UNKNOWN", is_default: false,
      provider_metadata: { provider: "QUIDAX", network: networkCode, mission_id: missionId },
    }).select("id").single();
    if (accountError) throw accountError;

    const { data: instruction, error: instructionError } = await ctx.admin.from("broker_mission_payment_instructions").insert({
      broker_id: ctx.brokerId, mission_id: missionId, pricing_snapshot_id: pricingSnapshotId,
      provider_id: provider.id, financial_account_id: account.id, payment_claim_id: paymentClaimId, provisioning_request_id: requestRow.id, asset_id: asset.id,
      country_code: country, provider_customer_reference: customerId, provider_address_reference: addressReference,
      payment_address: walletAddress, destination_tag: addressPayload.data.destination_tag || null,
      expected_amount: quote.client_total, expected_currency_code: currency,
      instruction_status: instructionStatus, idempotency_key: idem, expires_at: expiresAt,
    }).select("id,instruction_status,payment_address,destination_tag,expected_amount,expected_currency_code,expires_at").single();
    if (instructionError) throw instructionError;

    if (walletAddress) {
      const { error: addressEventError } = await ctx.admin.from("broker_financial_events").insert({
        broker_id: ctx.brokerId, mission_id: missionId, provider_id: provider.id,
        provider_account_id: account.id, asset_id: asset.id, network_id: network.id,
        event_type: "COLLECTION_CREATED", event_status: "CONFIRMED", amount: 0, currency_code: currency,
        provider_event_reference: String(addressReference),
        idempotency_key: `quidax:address-generated:${addressReference}`,
        verified_at: new Date().toISOString(), event_metadata: { network: networkCode, source: "provider_response" },
      });
      if (addressEventError && addressEventError.code !== "23505") throw addressEventError;
    }
    await ctx.admin.from("broker_financial_account_provisioning_requests").update({
      request_status: instructionStatus, provider_request_reference: String(customerId), provider_customer_reference: String(customerId), provider_address_reference: String(addressReference), completed_at: walletAddress ? new Date().toISOString() : null,
    }).eq("id", requestRow.id);
    await ctx.admin.from("broker_access_audit").insert({
      broker_id: ctx.brokerId, actor_auth_user_id: ctx.user.id, subject_auth_user_id: ctx.user.id,
      team_member_id: ctx.teamMemberId, event_type: "BROKER_MISSION_STABLECOIN_INSTRUCTION_CREATED",
      event_details: { mission_id: missionId, asset: currency, network: networkCode, country_code: country, instruction_id: instruction.id },
    });
    return json(201, { success: true, data: instruction, message: walletAddress ? "Mission deposit address is ready." : "Quidax is generating the address. Do not send funds until the address is available." }, origin);
  } catch (error: any) {
    await ctx.admin.from("broker_financial_account_provisioning_requests").update({
      request_status: "FAILED", failure_code: "QUIDAX_PROVISIONING_FAILED",
      failure_message: String(error?.message || "Provider request failed").slice(0, 180),
    }).eq("id", requestRow.id);
    return json(502, { success: false, error: "QUIDAX_PROVISIONING_FAILED", message: "The provider did not complete the mission payment address. The request is held for reconciliation; it will not be retried automatically." }, origin);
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

  if (eventName === "wallet.address.generated") {
    const addressUserId = safeText(data?.user?.id, 120);
    const addressReference = safeText(data?.id, 120);
    const addressCurrency = safeText(data?.currency, 12).toUpperCase();
    const generatedAddress = safeText(data?.address, 256);
    const generatedNetwork = safeText(data?.network, 32).toLowerCase();
    if (!addressUserId || !addressReference || !addressCurrency || !generatedAddress || !generatedNetwork) {
      return json(400, { success: false, error: "INCOMPLETE_WALLET_ADDRESS_EVENT" });
    }
    const { data: instruction, error: addressLookupError } = await admin.from("broker_mission_payment_instructions")
      .select("id,broker_id,mission_id,financial_account_id,payment_claim_id,provisioning_request_id,provider_id,asset_id,network_id,expected_currency_code,instruction_status,expires_at")
      .eq("provider_customer_reference", addressUserId).eq("provider_address_reference", addressReference)
      .eq("expected_currency_code", addressCurrency).maybeSingle();
    if (addressLookupError) throw addressLookupError;
    if (!instruction) {
      const { data: pendingBroker, error: pendingBrokerError } = await admin.from("broker_financial_account_provisioning_requests")
        .select("id").eq("provider_customer_reference", addressUserId).eq("account_kind", "STABLECOIN_COLLECTION")
        .in("request_status", ["QUEUED","PROVISIONING"]).limit(1).maybeSingle();
      if (pendingBrokerError) throw pendingBrokerError;
      return pendingBroker
        ? json(503, { success: false, error: "MISSION_ADDRESS_RECORD_NOT_READY" })
        : json(200, { success: true, ignored: true, reason: "UNMAPPED_QUIDAX_ADDRESS" });
    }
    if (instruction.instruction_status === "EXPIRED" || Date.parse(instruction.expires_at) <= Date.now()) {
      await admin.from("broker_mission_payment_instructions").update({ instruction_status: "EXPIRED", updated_at: new Date().toISOString() }).eq("id", instruction.id);
      await updateMissionPaymentClaim(admin, instruction.payment_claim_id, "EXPIRED");
      await admin.from("broker_financial_events").insert({
        broker_id: instruction.broker_id, mission_id: instruction.mission_id, provider_id: instruction.provider_id,
        provider_account_id: instruction.financial_account_id, asset_id: instruction.asset_id, network_id: instruction.network_id,
        event_type: "RECONCILIATION_EXCEPTION", event_status: "REVIEW_REQUIRED", amount: 0, currency_code: addressCurrency,
        provider_event_reference: addressReference, idempotency_key: `quidax:late-address-generated:${addressReference}`,
        event_metadata: { event: eventName, reason: "ADDRESS_GENERATED_AFTER_INSTRUCTION_EXPIRY" },
      });
      return json(200, { success: true, expired: true });
    }
    const { data: network } = await admin.from("financial_networks").select("network_code").eq("id", instruction.network_id).maybeSingle();
    if (!network || String(network.network_code).toLowerCase() !== generatedNetwork) {
      await admin.from("broker_mission_payment_instructions").update({ instruction_status: "REVIEW_REQUIRED", updated_at: new Date().toISOString() }).eq("id", instruction.id);
      await updateMissionPaymentClaim(admin, instruction.payment_claim_id, "REVIEW_REQUIRED");
      await admin.from("broker_financial_events").insert({
        broker_id: instruction.broker_id, mission_id: instruction.mission_id, provider_id: instruction.provider_id,
        provider_account_id: instruction.financial_account_id, asset_id: instruction.asset_id, network_id: instruction.network_id,
        event_type: "RECONCILIATION_EXCEPTION", event_status: "REVIEW_REQUIRED", amount: 0, currency_code: addressCurrency,
        provider_event_reference: addressReference, idempotency_key: `quidax:address-network-exception:${addressReference}`,
        event_metadata: { expected_network: network?.network_code || null, received_network: generatedNetwork },
      });
      return json(200, { success: true, review_required: true });
    }
    await admin.from("broker_mission_payment_instructions").update({
      payment_address: generatedAddress, instruction_status: "ACTIVE", updated_at: new Date().toISOString(),
    }).eq("id", instruction.id);
    await updateMissionPaymentClaim(admin, instruction.payment_claim_id, "ACTIVE");
    await admin.from("broker_financial_accounts").update({
      wallet_address: generatedAddress, account_status: "ACTIVE", updated_at: new Date().toISOString(),
    }).eq("id", instruction.financial_account_id);
    if (instruction.provisioning_request_id) {
      await admin.from("broker_financial_account_provisioning_requests").update({
        request_status: "ACTIVE", completed_at: new Date().toISOString(),
      }).eq("id", instruction.provisioning_request_id);
    }
    const { error: addressEventError } = await admin.from("broker_financial_events").insert({
      broker_id: instruction.broker_id, mission_id: instruction.mission_id, provider_id: instruction.provider_id,
      provider_account_id: instruction.financial_account_id, asset_id: instruction.asset_id, network_id: instruction.network_id,
      event_type: "COLLECTION_CREATED", event_status: "CONFIRMED", amount: 0, currency_code: addressCurrency,
      provider_event_reference: addressReference, idempotency_key: `quidax:address-generated:${addressReference}`,
      verified_at: new Date().toISOString(), event_metadata: { event: eventName, network: generatedNetwork },
    });
    if (addressEventError && addressEventError.code !== "23505") throw addressEventError;
    return json(200, { success: true, address_ready: true });
  }

  if (!eventName.startsWith("deposit.")) return json(200, { success: true, ignored: true });

  const quidaxUserId = safeText(data?.user?.id || data?.payment_address?.user?.id || data?.wallet?.user?.id, 120);
  const depositId = safeText(data?.id, 120);
  const currency = safeText(data?.currency, 12).toUpperCase();
  if (!quidaxUserId || !depositId || !currency) return json(400, { success: false, error: "INCOMPLETE_DEPOSIT_EVENT" });

  const paymentAddressId = safeText(data?.payment_address?.id, 120);
  if (!paymentAddressId) return json(200, { success: true, ignored: true, reason: "DEPOSIT_ADDRESS_REFERENCE_MISSING" });
  const { data: instruction, error: instructionError } = await admin.from("broker_mission_payment_instructions")
    .select("id,broker_id,mission_id,pricing_snapshot_id,financial_account_id,payment_claim_id,asset_id,network_id,provider_id,expected_amount,expected_currency_code,instruction_status,expires_at")
    .eq("provider_customer_reference", quidaxUserId).eq("provider_address_reference", paymentAddressId)
    .eq("expected_currency_code", currency).maybeSingle();
  if (instructionError) throw instructionError;
  if (!instruction) return json(200, { success: true, ignored: true, reason: "UNMAPPED_MISSION_PAYMENT_ADDRESS" });

  if (eventName.startsWith("deposit.failed") || eventName.startsWith("deposit.rejected")) {
    await admin.from("broker_mission_payment_instructions").update({
      instruction_status: "REVIEW_REQUIRED", updated_at: new Date().toISOString(),
    }).eq("id", instruction.id).neq("instruction_status", "PAID");
    const failedClaimStatus = instruction.instruction_status === "EXPIRED" || Date.parse(instruction.expires_at) <= Date.now() ? "EXPIRED" : "REVIEW_REQUIRED";
    await updateMissionPaymentClaim(admin, instruction.payment_claim_id, failedClaimStatus);
    const { data: failureProvider } = await admin.from("financial_providers").select("id").eq("provider_code", "QUIDAX").maybeSingle();
    if (failureProvider) {
      const { error: failedEventError } = await admin.from("broker_financial_events").insert({
        broker_id: instruction.broker_id, mission_id: instruction.mission_id, provider_id: failureProvider.id,
        provider_account_id: instruction.financial_account_id, asset_id: instruction.asset_id, network_id: instruction.network_id,
        event_type: "COLLECTION_FAILED", event_status: "FAILED", amount: Number(data.amount || 0), currency_code: currency,
        provider_event_reference: `${depositId}:${eventName}`,
        idempotency_key: `quidax:deposit-failed:${quidaxUserId}:${depositId}:${eventName}`,
        event_metadata: { event: eventName, provider_status: data.status || null, reason: data.reason || null },
      });
      if (failedEventError && failedEventError.code !== "23505") throw failedEventError;
    }
    return json(200, { success: true, failed: true, instruction_status: "REVIEW_REQUIRED" });
  }

  const { data: provider } = await admin.from("financial_providers").select("id").eq("provider_code", "QUIDAX").maybeSingle();
  if (!provider) return json(503, { success: false, error: "QUIDAX_PROVIDER_RECORD_MISSING" });

  let confirmed = false;
  let verifiedAmount: unknown = data.amount || 0;
  let verifiedStatus = String(data.status || "").toLowerCase();
  const providerSaysFinal = eventName === "deposit.successful" ||
    (eventName === "deposit.transaction.confirmation" && (
      ["confirmed", "accepted", "done", "successful"].includes(verifiedStatus) ||
      ["confirmed", "accepted"].includes(String(data?.payment_transaction?.status || "").toLowerCase())
    ));
  if (providerSaysFinal) {
    if (!env.QUIDAX_API_SECRET) return json(503, { success: false, error: "QUIDAX_API_SECRET_REQUIRED_FOR_DEPOSIT_VERIFICATION" });
    const verifyResponse = await fetch(`https://openapi.quidax.io/exchange-open-api/api/v1/users/${encodeURIComponent(quidaxUserId)}/deposits/${encodeURIComponent(depositId)}`, {
      headers: { Authorization: `Bearer ${env.QUIDAX_API_SECRET}`, Accept: "application/json" },
    });
    if (!verifyResponse.ok) return json(503, { success: false, error: "QUIDAX_DEPOSIT_REQUERY_FAILED" });
    const verifyPayload: any = await verifyResponse.json().catch(() => ({}));
    verifiedStatus = String(verifyPayload?.data?.state || verifyPayload?.data?.status || "").toLowerCase();
    verifiedAmount = verifyPayload?.data?.amount ?? verifiedAmount;
    confirmed = ["accepted", "confirmed", "done", "successful", "completed"].includes(verifiedStatus);
  }

  const { data: asset } = await admin.from("financial_assets").select("default_decimals").eq("id", instruction.asset_id).maybeSingle();
  const decimals = Number(asset?.default_decimals ?? 6);
  const receivedUnits = decimalUnits(verifiedAmount, decimals);
  const expectedUnits = decimalUnits(instruction.expected_amount, decimals);
  const exactAmount = receivedUnits !== null && expectedUnits !== null && receivedUnits === expectedUnits;
  const withinExpiry = instruction.instruction_status !== "EXPIRED" && Date.parse(instruction.expires_at) > Date.now();
  const finalInstructionStatus = confirmed ? (exactAmount && withinExpiry ? "PAID" : "REVIEW_REQUIRED") : (withinExpiry ? "PAYMENT_PENDING" : "REVIEW_REQUIRED");
  if (instruction.instruction_status !== "PAID") {
    await admin.from("broker_mission_payment_instructions").update({
      instruction_status: finalInstructionStatus, updated_at: new Date().toISOString(),
    }).eq("id", instruction.id).neq("instruction_status", "PAID");
  }

  if (confirmed && exactAmount && withinExpiry) {
    const { data: quote } = await admin.from("broker_pricing_snapshots")
      .select("id,markup_amount,platform_fee,base_cost,client_total,currency_code")
      .eq("id", instruction.pricing_snapshot_id).maybeSingle();
    if (quote && Number(quote.markup_amount) > 0) {
      const markupIdem = `broker-markup-earned:${instruction.id}`;
      const { error: markupError } = await admin.from("broker_financial_events").insert({
        broker_id: instruction.broker_id, mission_id: instruction.mission_id,
        provider_id: provider.id, provider_account_id: instruction.financial_account_id,
        asset_id: instruction.asset_id, network_id: instruction.network_id,
        event_type: "BROKER_MARKUP_EARNED", event_status: "CONFIRMED",
        amount: String(quote.markup_amount), currency_code: quote.currency_code,
        provider_transaction_reference: null, idempotency_key: markupIdem,
        verified_at: new Date().toISOString(),
        event_metadata: { pricing_snapshot_id: quote.id, collection_instruction_id: instruction.id, provider_deposit_id: depositId, client_total: quote.client_total, markup_is_not_withdrawable_until_ledger_settlement: true },
      });
      if (markupError && markupError.code !== "23505") throw markupError;
    }
  }

  const idem = `quidax:deposit:${quidaxUserId}:${depositId}:${eventName}:${verifiedStatus || "unknown"}`;
  const { error: insertError } = await admin.from("broker_financial_events").insert({
    broker_id: instruction.broker_id, mission_id: instruction.mission_id, provider_id: provider.id,
    provider_account_id: instruction.financial_account_id, asset_id: instruction.asset_id, network_id: instruction.network_id,
    event_type: confirmed ? "COLLECTION_CONFIRMED" : "COLLECTION_PENDING",
    event_status: confirmed ? (exactAmount && withinExpiry ? "CONFIRMED" : "REVIEW_REQUIRED") : (withinExpiry ? "PENDING" : "REVIEW_REQUIRED"),
    amount: String(verifiedAmount ?? "0"), fee_amount: String(data.fee ?? "0"), currency_code: currency,
    provider_transaction_reference: null, provider_event_reference: `${depositId}:${eventName}:${verifiedStatus || "unknown"}`, blockchain_transaction_hash: data.txid || null,
    idempotency_key: idem, occurred_at: data.created_at || null, verified_at: confirmed ? new Date().toISOString() : null,
    event_metadata: { event: eventName, provider_status: verifiedStatus, expected_amount: instruction.expected_amount, exact_amount_match: exactAmount, within_expiry: withinExpiry, confirmations: data.payment_transaction?.confirmations || null, required_confirmations: data.payment_transaction?.required_confirmations || null },
  });
  if (insertError && insertError.code !== "23505") throw insertError;
  return json(200, { success: true, duplicate: insertError?.code === "23505", confirmed, exact_amount_match: exactAmount, within_expiry: withinExpiry, instruction_status: finalInstructionStatus, posted_to_ledger: false });
}

async function handleFinancialProfile(request: Request, env: FinanceEnv, origin: string) {
  const ctx = await resolveBroker(request, env);
  if ("error" in ctx) return ctx.error;
  if (!ctx.canManageFinance) return json(403, { success: false, error: "BROKER_FINANCE_ADMIN_REQUIRED" }, origin);
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const country = safeText(body.country_code, 2).toUpperCase();
  const legalName = safeText(body.legal_name, 180);
  const entityType = safeText(body.legal_entity_type, 16).toUpperCase();
  if (!/^[A-Z]{2}$/.test(country) || !legalName || !["INDIVIDUAL","ORGANIZATION"].includes(entityType)) {
    return json(400, { success: false, error: "INVALID_BROKER_FINANCIAL_PROFILE" }, origin);
  }
  const expectedType = String(ctx.broker.account_type || "INDIVIDUAL").toUpperCase() === "ORGANIZATION" ? "ORGANIZATION" : "INDIVIDUAL";
  if (entityType !== expectedType) return json(409, { success: false, error: "BROKER_ENTITY_TYPE_MISMATCH" }, origin);
  const { data: existing, error: existingError } = await ctx.admin.from("broker_financial_profiles")
    .select("broker_id,country_code,kyc_status,aml_status").eq("broker_id", ctx.brokerId).maybeSingle();
  if (existingError) throw existingError;
  if (existing && (existing.kyc_status === "VERIFIED" || existing.aml_status === "CLEAR")) {
    if (existing.country_code !== country) {
      return json(409, { success: false, error: "VERIFIED_FINANCIAL_COUNTRY_LOCKED", message: "A verified financial country cannot be changed from the broker portal. Submit a controlled compliance change request." }, origin);
    }
    return json(200, { success: true, data: existing, message: "This financial profile is already under verified compliance control. Changes require a controlled review." }, origin);
  }
  const values = {
    broker_id: ctx.brokerId, legal_entity_type: entityType, legal_name: legalName,
    country_code: country, kyc_status: "PENDING", aml_status: "PENDING",
    verified_at: null, verification_provider: null, provider_customer_reference: null,
    profile_metadata: { submitted_by: ctx.user.id, submission_channel: "BROKER_FINANCE_DESK" },
    updated_at: new Date().toISOString(),
  };
  const { data: profile, error: saveError } = await ctx.admin.from("broker_financial_profiles")
    .upsert(values, { onConflict: "broker_id" })
    .select("broker_id,legal_entity_type,legal_name,country_code,kyc_status,aml_status,updated_at").single();
  if (saveError) throw saveError;
  await ctx.admin.from("broker_access_audit").insert({
    broker_id: ctx.brokerId, actor_auth_user_id: ctx.user.id, subject_auth_user_id: ctx.user.id,
    team_member_id: ctx.teamMemberId, event_type: "BROKER_FINANCIAL_PROFILE_SUBMITTED",
    event_details: { country_code: country, legal_entity_type: entityType },
  });
  return json(202, { success: true, data: profile, message: "Profile submitted. Finance routes remain disabled until identity and country review is completed." }, origin);
}

async function encryptFinancialDetails(secret: string, value: Record<string, string>): Promise<string> {
  const rawKey = Uint8Array.from(atob(secret), (char) => char.charCodeAt(0));
  if (rawKey.length !== 32) throw new Error("BROKER_FINANCE_ENCRYPTION_KEY_MUST_BE_32_BYTES_BASE64");
  const key = await crypto.subtle.importKey("raw", rawKey, { name: "AES-GCM" }, false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(value));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext));
  const combined = new Uint8Array(iv.length + encrypted.length);
  combined.set(iv, 0);
  combined.set(encrypted, iv.length);
  return String.fromCharCode(92) + "x" + Array.from(combined).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function handleBankDestination(request: Request, env: FinanceEnv, origin: string) {
  if (!env.BROKER_FINANCE_ENCRYPTION_KEY) {
    return json(503, { success: false, error: "BROKER_FINANCE_ENCRYPTION_NOT_CONFIGURED" }, origin);
  }
  const ctx = await resolveBroker(request, env);
  if ("error" in ctx) return ctx.error;
  if (!ctx.canManageFinance) return json(403, { success: false, error: "BROKER_FINANCE_ADMIN_REQUIRED" }, origin);
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const scope = safeText(body.scope, 16).toUpperCase();
  const bankName = safeText(body.bank_name, 120);
  const bankCode = safeText(body.bank_code, 40);
  const accountName = safeText(body.account_name, 160);
  const accountNumber = safeText(body.account_number, 32).replace(/\\s/g, "");
  const currency = safeText(body.currency_code, 12).toUpperCase();
  if (!["COLLECTION", "PAYOUT"].includes(scope) || !bankName || !bankCode || !accountName ||
      !/^\\d{6,20}$/.test(accountNumber) || !/^[A-Z]{3}$/.test(currency)) {
    return json(400, { success: false, error: "INVALID_BANK_DESTINATION_DETAILS" }, origin);
  }

  const { data: profile, error: profileError } = await ctx.admin.from("broker_financial_profiles")
    .select("country_code,kyc_status,aml_status").eq("broker_id", ctx.brokerId).maybeSingle();
  if (profileError) throw profileError;
  if (!profile?.country_code || profile.kyc_status !== "VERIFIED" || profile.aml_status !== "CLEAR") {
    return json(403, { success: false, error: "BROKER_KYC_COUNTRY_NOT_VERIFIED" }, origin);
  }
  const country = String(profile.country_code).toUpperCase();
  const { data: asset, error: assetError } = await ctx.admin.from("financial_assets")
    .select("id,asset_class,asset_status").eq("asset_code", currency).maybeSingle();
  if (assetError) throw assetError;
  if (!asset || asset.asset_class !== "FIAT" || asset.asset_status !== "ACTIVE") {
    return json(422, { success: false, error: "FIAT_CURRENCY_NOT_SUPPORTED" }, origin);
  }

  const ciphertext = await encryptFinancialDetails(env.BROKER_FINANCE_ENCRYPTION_KEY, {
    bank_name: bankName, bank_code: bankCode, account_name: accountName,
    account_number: accountNumber, currency_code: currency, country_code: country,
  });
  const row = {
    broker_id: ctx.brokerId, destination_type: "BANK_ACCOUNT", country_code: country,
    currency_code: currency, asset_id: asset.id, details_ciphertext: ciphertext,
    display_name: accountName, bank_name: bankName,
    masked_identifier: `••••${accountNumber.slice(-4)}`, verification_status: "PENDING", is_default: false,
  };
  const table = scope === "COLLECTION" ? "broker_collection_destinations" : "broker_payout_destinations";
  const { data: destination, error: insertError } = await ctx.admin.from(table)
    .insert(row).select("id,destination_type,country_code,currency_code,display_name,bank_name,masked_identifier,verification_status,created_at").single();
  if (insertError) throw insertError;
  await ctx.admin.from("broker_access_audit").insert({
    broker_id: ctx.brokerId, actor_auth_user_id: ctx.user.id, subject_auth_user_id: ctx.user.id,
    team_member_id: ctx.teamMemberId,
    event_type: scope === "COLLECTION" ? "BROKER_COLLECTION_BANK_DESTINATION_SUBMITTED" : "BROKER_PAYOUT_BANK_DESTINATION_SUBMITTED",
    event_details: { destination_id: destination.id, country_code: country, currency_code: currency, masked_identifier: row.masked_identifier },
  });
  return json(201, { success: true, data: destination }, origin);
}

async function decryptFinancialDetails(secret: string, ciphertext: string): Promise<Record<string, string>> {
  const hex = ciphertext.startsWith(String.fromCharCode(92) + "x") ? ciphertext.slice(2) : ciphertext;
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length < 56 || hex.length % 2 !== 0) throw new Error("INVALID_ENCRYPTED_FINANCIAL_DETAILS");
  const bytes = new Uint8Array(hex.match(/.{2}/g)!.map((part) => parseInt(part, 16)));
  const iv = bytes.slice(0, 12);
  const encrypted = bytes.slice(12);
  const rawKey = Uint8Array.from(atob(secret), (char) => char.charCodeAt(0));
  if (rawKey.length !== 32) throw new Error("BROKER_FINANCE_ENCRYPTION_KEY_MUST_BE_32_BYTES_BASE64");
  const key = await crypto.subtle.importKey("raw", rawKey, { name: "AES-GCM" }, false, ["decrypt"]);
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, encrypted);
  return JSON.parse(new TextDecoder().decode(plaintext));
}

async function handleMissionBankInstruction(request: Request, env: FinanceEnv, origin: string) {
  if (!env.BROKER_FINANCE_ENCRYPTION_KEY) return json(503, { success: false, error: "BROKER_FINANCE_ENCRYPTION_NOT_CONFIGURED" }, origin);
  const ctx = await resolveBroker(request, env);
  if ("error" in ctx) return ctx.error;
  if (!ctx.canManageFinance) return json(403, { success: false, error: "BROKER_FINANCE_ADMIN_REQUIRED" }, origin);
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const missionId = safeText(body.mission_id, 64);
  const pricingSnapshotId = safeText(body.pricing_snapshot_id, 64);
  const destinationId = safeText(body.collection_destination_id, 64);
  if (!missionId || !pricingSnapshotId || !destinationId) return json(400, { success: false, error: "MISSION_BANK_INSTRUCTION_DETAILS_REQUIRED" }, origin);

  const [{ data: profile, error: profileError }, { data: quote, error: quoteError }, { data: destination, error: destinationError }] = await Promise.all([
    ctx.admin.from("broker_financial_profiles").select("country_code,kyc_status,aml_status").eq("broker_id", ctx.brokerId).maybeSingle(),
    ctx.admin.from("broker_pricing_snapshots").select("id,client_total,currency_code").eq("id", pricingSnapshotId).eq("broker_id", ctx.brokerId).eq("mission_id", missionId).maybeSingle(),
    ctx.admin.from("broker_collection_destinations").select("id,country_code,currency_code,bank_name,display_name,masked_identifier,verification_status,details_ciphertext")
      .eq("id", destinationId).eq("broker_id", ctx.brokerId).eq("destination_type", "BANK_ACCOUNT").maybeSingle(),
  ]);
  if (profileError) throw profileError;
  if (quoteError) throw quoteError;
  if (destinationError) throw destinationError;
  if (!profile?.country_code || profile.kyc_status !== "VERIFIED" || profile.aml_status !== "CLEAR") {
    return json(403, { success: false, error: "BROKER_KYC_COUNTRY_NOT_VERIFIED" }, origin);
  }
  if (!quote || quote.currency_code !== "USD" || !destination ||
      destination.verification_status !== "VERIFIED" || destination.country_code !== profile.country_code ||
      destination.currency_code !== "USD" || !destination.details_ciphertext) {
    return json(403, { success: false, error: "VERIFIED_USD_COLLECTION_DESTINATION_REQUIRED", message: "A verified USD collection account in the broker's verified country is required. NGN collection requires a verified FX quote, which is not currently connected to this broker flow." }, origin);
  }

  const { data: usdAsset, error: usdAssetError } = await ctx.admin.from("financial_assets")
    .select("id").eq("asset_code", "USD").eq("asset_class", "FIAT").eq("asset_status", "ACTIVE").maybeSingle();
  if (usdAssetError) throw usdAssetError;
  if (!usdAsset) return json(503, { success: false, error: "USD_ASSET_NOT_CONFIGURED" }, origin);
  const now = new Date().toISOString();
  const { data: bankRail, error: bankRailError } = await ctx.admin.from("broker_payment_rail_rules")
    .select("id").eq("country_code", String(profile.country_code).toUpperCase()).eq("asset_id", usdAsset.id)
    .is("network_id", null).is("provider_id", null).eq("operation", "COLLECTION")
    .eq("rule_status", "APPROVED").eq("enabled", true).lte("effective_from", now)
    .or("effective_until.is.null,effective_until.gt." + now).maybeSingle();
  if (bankRailError) throw bankRailError;
  if (!bankRail) return json(403, { success: false, error: "BANK_COLLECTION_COUNTRY_NOT_APPROVED" }, origin);

  await expireStaleMissionInstructions(ctx.admin, ctx.brokerId, missionId);
  const { data: competingCryptoInstruction, error: competingCryptoError } = await ctx.admin.from("broker_mission_payment_instructions")
    .select("id").eq("broker_id", ctx.brokerId).eq("mission_id", missionId)
    .in("instruction_status", ["PROVISIONING","ACTIVE","PAYMENT_PENDING","REVIEW_REQUIRED","PAID"]).limit(1).maybeSingle();
  if (competingCryptoError) throw competingCryptoError;
  if (competingCryptoInstruction) return json(409, { success: false, error: "MISSION_PAYMENT_RAIL_ALREADY_ISSUED", message: "A stablecoin payment address is already active for this mission quote. Cancel or expire it before issuing a different payment rail." }, origin);

  const idempotencyKey = `broker-bank-instruction:${ctx.brokerId}:${missionId}:${pricingSnapshotId}:${destination.id}`;
  const { data: existingInstruction, error: existingInstructionError } = await ctx.admin.from("broker_mission_bank_payment_instructions")
    .select("id,payment_reference,expected_amount,currency_code,instruction_status,expires_at,destination_display_snapshot,destination_snapshot_ciphertext")
    .eq("idempotency_key", idempotencyKey).maybeSingle();
  if (existingInstructionError) throw existingInstructionError;
  if (existingInstruction) {
    const details = await decryptFinancialDetails(env.BROKER_FINANCE_ENCRYPTION_KEY, String(existingInstruction.destination_snapshot_ciphertext));
    const { destination_snapshot_ciphertext: _secret, ...safeInstruction } = existingInstruction;
    return json(200, { success: true, data: { ...safeInstruction, bank_details: details } }, origin);
  }

  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  let paymentClaimId: string;
  try {
    paymentClaimId = await claimMissionPaymentRail(ctx.admin, ctx.brokerId, missionId, pricingSnapshotId, "BANK_TRANSFER", expiresAt);
  } catch {
    return json(409, { success: false, error: "MISSION_PAYMENT_RAIL_ALREADY_CLAIMED", message: "Another payment method is already active or being provisioned for this mission." }, origin);
  }
  const paymentReference = "15D-BNK-" + Array.from(crypto.getRandomValues(new Uint8Array(7))).map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  const displaySnapshot = { bank_name: destination.bank_name, account_name: destination.display_name, masked_identifier: destination.masked_identifier, currency_code: destination.currency_code };
  const { data: instruction, error: insertError } = await ctx.admin.from("broker_mission_bank_payment_instructions").insert({
    broker_id: ctx.brokerId, mission_id: missionId, pricing_snapshot_id: pricingSnapshotId,
    collection_destination_id: destination.id, payment_claim_id: paymentClaimId, payment_reference: paymentReference, idempotency_key: idempotencyKey,
    expected_amount: quote.client_total, currency_code: quote.currency_code,
    instruction_status: "ACTIVE", destination_snapshot_ciphertext: destination.details_ciphertext,
    destination_display_snapshot: displaySnapshot, expires_at: expiresAt,
  }).select("id,payment_reference,expected_amount,currency_code,instruction_status,expires_at,destination_display_snapshot").single();
  if (insertError) {
    await updateMissionPaymentClaim(ctx.admin, paymentClaimId, "FAILED");
    if (insertError.code === "23505") return json(409, { success: false, error: "BANK_INSTRUCTION_ALREADY_CREATED", message: "A bank instruction for this mission quote already exists. Refresh the finance desk." }, origin);
    throw insertError;
  }
  await updateMissionPaymentClaim(ctx.admin, paymentClaimId, "ACTIVE");
  const details = await decryptFinancialDetails(env.BROKER_FINANCE_ENCRYPTION_KEY, String(destination.details_ciphertext));
  await ctx.admin.from("broker_access_audit").insert({
    broker_id: ctx.brokerId, actor_auth_user_id: ctx.user.id, subject_auth_user_id: ctx.user.id,
    team_member_id: ctx.teamMemberId, event_type: "BROKER_MISSION_BANK_PAYMENT_INSTRUCTION_CREATED",
    event_details: { mission_id: missionId, instruction_id: instruction.id, payment_reference: paymentReference },
  });
  return json(201, { success: true, data: { ...instruction, bank_details: details } }, origin);
}

async function handleMissionPricingState(request: Request, env: FinanceEnv, origin: string) {
  if (!env.BROKER_FINANCE_ENCRYPTION_KEY) return json(503, { success: false, error: "BROKER_FINANCE_ENCRYPTION_NOT_CONFIGURED" }, origin);
  const ctx = await resolveBroker(request, env);
  if ("error" in ctx) return ctx.error;
  if (!ctx.canManageFinance) return json(403, { success: false, error: "BROKER_FINANCE_ADMIN_REQUIRED" }, origin);
  const missionId = safeText(new URL(request.url).searchParams.get("mission_id"), 64);
  if (!missionId) return json(400, { success: false, error: "MISSION_ID_REQUIRED" }, origin);
  const { data: mission, error: missionError } = await ctx.admin.from("missions")
    .select("id").eq("id", missionId).eq("broker_id", ctx.brokerId).maybeSingle();
  if (missionError) throw missionError;
  if (!mission) return json(404, { success: false, error: "BROKER_MISSION_NOT_FOUND" }, origin);
  await expireStaleMissionInstructions(ctx.admin, ctx.brokerId, missionId);
  const { data: snapshot, error: snapshotError } = await ctx.admin.from("broker_pricing_snapshots")
    .select("id,mission_id,base_cost,markup_mode,markup_percentage,markup_amount,platform_fee,client_total,currency_code,created_at")
    .eq("broker_id", ctx.brokerId).eq("mission_id", missionId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (snapshotError) throw snapshotError;
  if (!snapshot) return json(200, { success: true, data: null }, origin);

  const [{ data: bankInstruction, error: bankError }, { data: cryptoInstruction, error: cryptoError }, { data: destinations, error: destinationsError }] = await Promise.all([
    ctx.admin.from("broker_mission_bank_payment_instructions")
      .select("id,payment_reference,expected_amount,currency_code,instruction_status,expires_at,destination_display_snapshot,destination_snapshot_ciphertext")
      .eq("broker_id", ctx.brokerId).eq("mission_id", missionId).eq("pricing_snapshot_id", snapshot.id)
      .order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ctx.admin.from("broker_mission_payment_instructions")
      .select("id,asset_id,network_id,payment_address,destination_tag,expected_amount,expected_currency_code,instruction_status,expires_at,created_at")
      .eq("broker_id", ctx.brokerId).eq("mission_id", missionId).eq("pricing_snapshot_id", snapshot.id)
      .order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ctx.admin.from("broker_collection_destinations")
      .select("id,bank_name,display_name,masked_identifier,currency_code,verification_status")
      .eq("broker_id", ctx.brokerId).eq("destination_type", "BANK_ACCOUNT").eq("verification_status", "VERIFIED").eq("currency_code", "USD"),
  ]);
  if (bankError) throw bankError;
  if (cryptoError) throw cryptoError;
  if (destinationsError) throw destinationsError;
  let cryptoData: any = cryptoInstruction || null;
  if (cryptoData) {
    const { data: network } = await ctx.admin.from("financial_networks").select("network_code").eq("id", cryptoData.network_id).maybeSingle();
    cryptoData = { ...cryptoData, network_code: network?.network_code || null };
  }
  let bankData: any = null;
  if (bankInstruction) {
    const details = await decryptFinancialDetails(env.BROKER_FINANCE_ENCRYPTION_KEY, String(bankInstruction.destination_snapshot_ciphertext));
    const { destination_snapshot_ciphertext: _secret, ...safeInstruction } = bankInstruction;
    bankData = { ...safeInstruction, bank_details: details };
  }
  const { error: accessAuditError } = await ctx.admin.from("broker_access_audit").insert({
    broker_id: ctx.brokerId, actor_auth_user_id: ctx.user.id, subject_auth_user_id: ctx.user.id,
    team_member_id: ctx.teamMemberId, event_type: "BROKER_MISSION_PAYMENT_DETAILS_VIEWED",
    event_details: { mission_id: missionId, pricing_snapshot_id: snapshot.id, bank_instruction_id: bankData?.id || null, stablecoin_instruction_id: cryptoData?.id || null },
  });
  if (accessAuditError) throw accessAuditError;
  return json(200, { success: true, data: {
    pricing_snapshot: snapshot, bank_payment_instruction: bankData,
    stablecoin_payment_instruction: cryptoData,
    verified_usd_collection_destinations: destinations || [],
  } }, origin);
}

async function handlePricingSnapshot(request: Request, env: FinanceEnv, origin: string) {
  const ctx = await resolveBroker(request, env);
  if ("error" in ctx) return ctx.error;
  if (!ctx.canCreateMissions) return json(403, { success: false, error: "BROKER_MISSION_PRICING_NOT_AUTHORIZED" }, origin);
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const missionId = safeText(body.mission_id, 64);
  const markupPercentage = Number(body.markup_percentage);
  if (!missionId || !Number.isFinite(markupPercentage) || markupPercentage < 0 || markupPercentage > 1000) {
    return json(400, { success: false, error: "INVALID_BROKER_PRICING_INPUT" }, origin);
  }
  const { data: mission, error: missionError } = await ctx.admin.from("missions")
    .select("id,broker_id,gross_operator_quote,operator_quote,platform_fee,outstanding_balance,upfront_deposit,commitment_activation_fee")
    .eq("id", missionId).eq("broker_id", ctx.brokerId).maybeSingle();
  if (missionError) throw missionError;
  if (!mission) return json(404, { success: false, error: "BROKER_MISSION_NOT_FOUND" }, origin);
  await expireStaleMissionInstructions(ctx.admin, ctx.brokerId, missionId);
  const [{ data: paidOrActiveCrypto, error: cryptoStateError }, { data: paidOrActiveBank, error: bankStateError }, { data: activePaymentClaim, error: paymentClaimError }] = await Promise.all([
    ctx.admin.from("broker_mission_payment_instructions").select("id").eq("broker_id", ctx.brokerId).eq("mission_id", missionId)
      .in("instruction_status", ["PROVISIONING","ACTIVE","PAYMENT_PENDING","PAID","REVIEW_REQUIRED"]).limit(1).maybeSingle(),
    ctx.admin.from("broker_mission_bank_payment_instructions").select("id").eq("broker_id", ctx.brokerId).eq("mission_id", missionId)
      .in("instruction_status", ["ACTIVE","PAYMENT_DECLARED","PAYMENT_PENDING_VERIFICATION","PAID","REVIEW_REQUIRED"]).limit(1).maybeSingle(),
    ctx.admin.from("broker_mission_payment_claims").select("id").eq("broker_id", ctx.brokerId).eq("mission_id", missionId)
      .in("claim_status", ["CLAIMED","PROVISIONING","ACTIVE","PAYMENT_PENDING","PAID","REVIEW_REQUIRED"]).limit(1).maybeSingle(),
  ]);
  if (cryptoStateError) throw cryptoStateError;
  if (bankStateError) throw bankStateError;
  if (paymentClaimError) throw paymentClaimError;
  if (paidOrActiveCrypto || paidOrActiveBank || activePaymentClaim) {
    return json(409, { success: false, error: "MISSION_PAYMENT_INSTRUCTION_ALREADY_ACTIVE", message: "A payment instruction already exists for this mission. Resolve, expire or cancel it before issuing a revised quote." }, origin);
  }
  const grossQuote = Number(mission.gross_operator_quote || 0);
  const fallbackDeposit = Number(mission.upfront_deposit || mission.commitment_activation_fee || 0);
  const fallbackBalance = mission.outstanding_balance !== null && mission.outstanding_balance !== undefined
    ? Number(mission.outstanding_balance)
    : Math.max(0, grossQuote - fallbackDeposit);
  const baseCost = grossQuote > 0 ? grossQuote : fallbackBalance + fallbackDeposit;
  const platformFee = Number(mission.platform_fee ?? 0);
  if (!Number.isFinite(baseCost) || baseCost <= 0 || !Number.isFinite(platformFee) || platformFee < 0) {
    return json(422, { success: false, error: "MISSION_WHOLESALE_COST_NOT_VERIFIED" }, origin);
  }
  if (body.base_cost_displayed !== undefined && Math.abs(Number(body.base_cost_displayed) - baseCost) > 0.01) {
    return json(409, { success: false, error: "MISSION_COST_CHANGED", message: "The mission wholesale cost changed. Refresh the mission before issuing a new proposal." }, origin);
  }
  const markupAmount = Number((baseCost * markupPercentage / 100).toFixed(8));
  const clientTotal = Number((baseCost + markupAmount + platformFee).toFixed(8));
  const { data: snapshot, error: insertError } = await ctx.admin.from("broker_pricing_snapshots").insert({
    broker_id: ctx.brokerId, mission_id: missionId, created_by_auth_user_id: ctx.user.id,
    base_cost: baseCost, markup_mode: "PERCENTAGE", markup_percentage: markupPercentage,
    markup_amount: markupAmount, platform_fee: platformFee, client_total: clientTotal,
    currency_code: "USD", pricing_version: 1,
    pricing_snapshot: { source: "verified_mission_wholesale", platform_fee_source: "missions.platform_fee" },
  }).select("id,mission_id,base_cost,markup_mode,markup_percentage,markup_amount,platform_fee,client_total,currency_code,created_at").single();
  if (insertError) throw insertError;
  await ctx.admin.from("broker_access_audit").insert({
    broker_id: ctx.brokerId, actor_auth_user_id: ctx.user.id, subject_auth_user_id: ctx.user.id,
    team_member_id: ctx.teamMemberId, event_type: "BROKER_MISSION_PRICING_SNAPSHOT_CREATED",
    event_details: { mission_id: missionId, pricing_snapshot_id: snapshot.id, markup_percentage: markupPercentage, client_total: clientTotal, currency: "USD" },
  });
  return json(201, { success: true, data: snapshot }, origin);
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
    if (pathname === "/api/broker/finance/eligible-stablecoin-routes" && request.method === "GET") {
      const ctx = await resolveBroker(request, env);
      if ("error" in ctx) return ctx.error;
      if (!ctx.canManageFinance) return json(403, { success: false, error: "BROKER_FINANCE_ADMIN_REQUIRED" }, origin);
      const { data: profile, error: profileError } = await ctx.admin.from("broker_financial_profiles")
        .select("country_code,kyc_status,aml_status").eq("broker_id", ctx.brokerId).maybeSingle();
      if (profileError) throw profileError;
      if (!profile?.country_code || profile.kyc_status !== "VERIFIED" || profile.aml_status !== "CLEAR") {
        return json(200, { success: true, data: [], eligibility: "BROKER_KYC_COUNTRY_NOT_VERIFIED" }, origin);
      }
      const now = new Date().toISOString();
      const { data: rules, error: rulesError } = await ctx.admin.from("broker_payment_rail_rules")
        .select("id,asset_id,network_id,provider_id")
        .eq("country_code", String(profile.country_code).toUpperCase()).eq("operation", "COLLECTION")
        .eq("rule_status", "APPROVED").eq("enabled", true).lte("effective_from", now)
        .or("effective_until.is.null,effective_until.gt." + now);
      if (rulesError) throw rulesError;
      const routes: any[] = [];
      for (const rule of rules || []) {
        const [{ data: asset }, { data: network }, { data: provider }, { data: pair }, { data: caps }] = await Promise.all([
          ctx.admin.from("financial_assets").select("id,asset_code,display_name,asset_status,regulatory_status,enabled_for_deposits")
            .eq("id", rule.asset_id).maybeSingle(),
          ctx.admin.from("financial_networks").select("id,network_code,network_status")
            .eq("id", rule.network_id).maybeSingle(),
          ctx.admin.from("financial_providers").select("id,provider_code,display_name,operating_status")
            .eq("id", rule.provider_id).maybeSingle(),
          ctx.admin.from("financial_asset_networks").select("regulatory_status,deposit_enabled")
            .eq("asset_id", rule.asset_id).eq("network_id", rule.network_id).maybeSingle(),
          ctx.admin.from("financial_provider_capabilities").select("capability_code,capability_status,asset_id,network_id,jurisdiction_code")
            .eq("provider_id", rule.provider_id).in("capability_code", ["CREATE_CUSTOMER","PROVISION_DEPOSIT_ADDRESS","PROCESS_STABLECOIN_DEPOSIT"])
            .eq("capability_status", "ENABLED").in("jurisdiction_code", ["GLOBAL", String(profile.country_code).toUpperCase()]),
        ]);
        const enabledCaps = new Set((caps || []).filter((x: any) =>
          (x.asset_id === null || x.asset_id === rule.asset_id) &&
          (x.network_id === null || x.network_id === rule.network_id) &&
          (x.jurisdiction_code === "GLOBAL" || x.jurisdiction_code === String(profile.country_code).toUpperCase())
        ).map((x: any) => x.capability_code));
        if (!asset || asset.asset_class !== "STABLECOIN" || asset.asset_status !== "ACTIVE" ||
            asset.regulatory_status !== "APPROVED" || !asset.enabled_for_deposits ||
            !network || network.network_status !== "ACTIVE" ||
            !pair || pair.regulatory_status !== "APPROVED" || !pair.deposit_enabled ||
            !provider || provider.provider_code !== "QUIDAX" || provider.operating_status !== "ACTIVE" ||
            !["CREATE_CUSTOMER","PROVISION_DEPOSIT_ADDRESS","PROCESS_STABLECOIN_DEPOSIT"].every(x => enabledCaps.has(x))) continue;
        routes.push({ currency: asset.asset_code, asset_name: asset.display_name, network: network.network_code, provider: provider.display_name });
      }
      return json(200, { success: true, data: routes, country_code: profile.country_code }, origin);
    }
    if (pathname === "/api/broker/finance/mission-bank-instruction" && request.method === "POST") {
      return await handleMissionBankInstruction(request, env, origin);
    }
    if (pathname === "/api/broker/finance/profile" && request.method === "POST") {
      return await handleFinancialProfile(request, env, origin);
    }
    if (pathname === "/api/broker/finance/bank-destination" && request.method === "POST") {
      return await handleBankDestination(request, env, origin);
    }
    if (pathname === "/api/broker/finance/mission-pricing" && request.method === "GET") {
      return await handleMissionPricingState(request, env, origin);
    }
    if (pathname === "/api/broker/finance/pricing-snapshot" && request.method === "POST") {
      return await handlePricingSnapshot(request, env, origin);
    }
    if (pathname === "/api/broker/finance/stablecoin-instruction" && request.method === "GET") {
      const ctx = await resolveBroker(request, env);
      if ("error" in ctx) return ctx.error;
      const url = new URL(request.url);
      const missionId = safeText(url.searchParams.get("mission_id"), 64);
      const pricingSnapshotId = safeText(url.searchParams.get("pricing_snapshot_id"), 64);
      const currency = safeText(url.searchParams.get("currency"), 12).toUpperCase();
      const networkCode = safeText(url.searchParams.get("network"), 32).toLowerCase();
      if (!missionId || !pricingSnapshotId || !currency || !networkCode) return json(400, { success: false, error: "MISSION_PAYMENT_LOOKUP_DETAILS_REQUIRED" }, origin);
      const [{ data: asset, error: assetError }, { data: network, error: networkError }] = await Promise.all([
        ctx.admin.from("financial_assets").select("id").eq("asset_code", currency).maybeSingle(),
        ctx.admin.from("financial_networks").select("id").eq("network_code", networkCode).maybeSingle(),
      ]);
      if (assetError) throw assetError;
      if (networkError) throw networkError;
      if (!asset || !network) return json(404, { success: false, error: "MISSION_PAYMENT_INSTRUCTION_NOT_FOUND" }, origin);
      const idem = `broker:${ctx.brokerId}:mission:${missionId}:quote:${pricingSnapshotId}:asset:${asset.id}:network:${network.id}`;
      const { data: instruction, error: instructionError } = await ctx.admin.from("broker_mission_payment_instructions")
        .select("id,mission_id,payment_address,destination_tag,expected_amount,expected_currency_code,instruction_status,expires_at,created_at")
        .eq("broker_id", ctx.brokerId).eq("idempotency_key", idem).maybeSingle();
      if (instructionError) throw instructionError;
      if (!instruction) return json(404, { success: false, error: "MISSION_PAYMENT_INSTRUCTION_NOT_FOUND" }, origin);
      return json(200, { success: true, data: instruction }, origin);
    }
    if (pathname === "/api/broker/finance/stablecoin-address" && request.method === "POST") {
      return await handleStablecoinAddress(request, env, origin);
    }
    if (pathname === "/api/broker/finance/summary" && request.method === "GET") {
      const ctx = await resolveBroker(request, env);
      if ("error" in ctx) return ctx.error;
      const [profile, accounts, collectionDestinations, payoutDestinations, walletBalances, commissions, withdrawals, events, missionPayments, bankInstructions, pricingSnapshots] = await Promise.all([
        ctx.admin.from("broker_financial_profiles").select("legal_entity_type,legal_name,country_code,kyc_status,aml_status,verified_at").eq("broker_id", ctx.brokerId).maybeSingle(),
        ctx.admin.from("broker_financial_accounts").select("id,account_kind,currency_code,account_status,account_name,account_number_masked,bank_name,wallet_address,destination_tag,created_at").eq("broker_id", ctx.brokerId).order("created_at", { ascending: false }),
        ctx.admin.from("broker_collection_destinations").select("id,destination_type,country_code,currency_code,display_name,masked_identifier,bank_name,verification_status,is_default,created_at").eq("broker_id", ctx.brokerId).order("created_at", { ascending: false }),
        ctx.admin.from("broker_payout_destinations").select("id,destination_type,country_code,currency_code,display_name,masked_identifier,bank_name,verification_status,is_default,created_at").eq("broker_id", ctx.brokerId).order("created_at", { ascending: false }),
        ctx.admin.from("broker_wallet_balances").select("asset_id,currency_code,account_code,account_name,balance").eq("broker_id", ctx.brokerId),
        ctx.admin.from("broker_commission_ledger").select("id,mission_id,earned_commission_amount,currency,settlement_status,settled_at,created_at").eq("broker_id", ctx.brokerId).order("created_at", { ascending: false }).limit(100),
        ctx.admin.from("broker_withdrawal_requests").select("id,amount,fee_amount,destination_amount,currency_code,destination_currency_code,withdrawal_status,provider_transfer_reference,created_at,settled_at").eq("broker_id", ctx.brokerId).order("created_at", { ascending: false }).limit(100),
        ctx.admin.from("broker_financial_events").select("id,mission_id,event_type,event_status,amount,fee_amount,currency_code,provider_transaction_reference,provider_event_reference,blockchain_transaction_hash,created_at").eq("broker_id", ctx.brokerId).order("created_at", { ascending: false }).limit(100),
        ctx.admin.from("broker_mission_payment_instructions").select("id,mission_id,asset_id,network_id,payment_address,destination_tag,expected_amount,expected_currency_code,instruction_status,expires_at,created_at").eq("broker_id", ctx.brokerId).order("created_at", { ascending: false }).limit(100),
        ctx.admin.from("broker_mission_bank_payment_instructions").select("id,mission_id,payment_reference,expected_amount,currency_code,instruction_status,expires_at,created_at,destination_display_snapshot").eq("broker_id", ctx.brokerId).order("created_at", { ascending: false }).limit(100),
        ctx.admin.from("broker_pricing_snapshots").select("id,mission_id,markup_percentage,markup_amount,client_total,currency_code,created_at").eq("broker_id", ctx.brokerId).order("created_at", { ascending: false }).limit(100),
      ]);
      for (const result of [profile, accounts, collectionDestinations, payoutDestinations, walletBalances, commissions, withdrawals, events, missionPayments, bankInstructions, pricingSnapshots]) {
        if (result.error) throw result.error;
      }
      const missionPaymentRows = missionPayments.data || [];
      let missionPaymentInstructions = missionPaymentRows;
      if (missionPaymentRows.length) {
        const networkIds = [...new Set(missionPaymentRows.map((item: any) => item.network_id).filter(Boolean))];
        const { data: networkRows, error: networkRowsError } = await ctx.admin.from("financial_networks")
          .select("id,network_code").in("id", networkIds);
        if (networkRowsError) throw networkRowsError;
        const networkMap = new Map((networkRows || []).map((item: any) => [item.id, item.network_code]));
        missionPaymentInstructions = missionPaymentRows.map((item: any) => ({ ...item, network_code: networkMap.get(item.network_id) || null }));
      }
      await ctx.admin.from("broker_access_audit").insert({
        broker_id: ctx.brokerId, actor_auth_user_id: ctx.user.id, subject_auth_user_id: ctx.user.id,
        team_member_id: ctx.teamMemberId, event_type: "BROKER_FINANCIAL_DESK_VIEWED",
        event_details: { account_count: accounts.data?.length || 0, collection_destination_count: collectionDestinations.data?.length || 0, payout_destination_count: payoutDestinations.data?.length || 0 },
      });
      return json(200, { success: true, data: { profile: profile.data || null, accounts: accounts.data || [], collection_destinations: collectionDestinations.data || [], payout_destinations: payoutDestinations.data || [], wallet_balances: walletBalances.data || [], commissions: commissions.data || [], withdrawals: withdrawals.data || [], events: events.data || [], mission_payment_instructions: missionPaymentInstructions, bank_payment_instructions: bankInstructions.data || [], pricing_snapshots: pricingSnapshots.data || [] } }, origin);
    }
    return json(404, { success: false, error: "BROKER_FINANCE_ROUTE_NOT_FOUND" }, origin);
  } catch {
    return json(500, { success: false, error: "BROKER_FINANCE_OPERATION_FAILED" }, origin);
  }
}
