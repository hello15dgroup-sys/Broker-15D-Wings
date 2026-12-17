import { useCallback, useEffect, useState, type FormEvent } from "react";
import { RefreshCw, Wallet, Landmark, ShieldCheck, Info, Plus, ArrowDownToLine, Clock3 } from "lucide-react";
import { supabase } from "../../lib/supabase";

type Destination = {
  id: string; destination_type: string; country_code: string; currency_code: string;
  display_name?: string | null; masked_identifier: string; bank_name?: string | null;
  verification_status: string; is_default?: boolean; created_at: string;
};
type FinanceEvent = {
  id: string; mission_id?: string | null; event_type: string; event_status: string;
  amount: number; fee_amount: number; currency_code: string;
  provider_transaction_reference?: string | null; provider_event_reference?: string | null; blockchain_transaction_hash?: string | null; created_at: string;
};
type FinanceData = {
  profile: null | { legal_entity_type: string; legal_name: string; country_code: string; kyc_status: string; aml_status: string; verified_at?: string | null };
  accounts: Array<{ id: string; account_kind: string; currency_code: string; account_status: string; wallet_address?: string | null; bank_name?: string | null; account_number_masked?: string | null; created_at: string }>;
  collection_destinations: Destination[];
  payout_destinations: Destination[];
  wallet_balances: Array<{ currency_code: string; account_code: string; account_name: string; balance: number }>;
  commissions: Array<{ id: string; mission_id: string; earned_commission_amount: number; currency: string; settlement_status: string; created_at?: string }>;
  withdrawals: Array<{ id: string; amount: number; currency_code: string; destination_currency_code: string; withdrawal_status: string; created_at: string }>;
  events: FinanceEvent[];
  mission_payment_instructions: Array<{ id: string; mission_id: string; payment_address?: string | null; destination_tag?: string | null; network_code?: string | null; expected_amount: number; expected_currency_code: string; instruction_status: string; expires_at: string }>;
  bank_payment_instructions: Array<{ id: string; mission_id: string; payment_reference: string; expected_amount: number; currency_code: string; instruction_status: string; expires_at: string }>;
  pricing_snapshots: Array<{ id: string; mission_id?: string | null; markup_percentage: number; markup_amount: number; client_total: number; currency_code: string; created_at: string }>;
};

const statusLabel = (value: string) => value.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
const amount = (value: number, currency: string) => `${Number(value).toLocaleString(undefined, { maximumFractionDigits: 8 })} ${currency}`;

export default function BrokerFinanceDesk({ brokerId }: { brokerId: string }) {
  const [data, setData] = useState<FinanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [scope, setScope] = useState<"COLLECTION" | "PAYOUT">("COLLECTION");
  const [bankName, setBankName] = useState("");
  const [bankCode, setBankCode] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [currency, setCurrency] = useState("NGN");
  const [countryCode, setCountryCode] = useState("NG");
  const [legalName, setLegalName] = useState("");
  const [entityType, setEntityType] = useState<"INDIVIDUAL" | "ORGANIZATION">("INDIVIDUAL");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Your broker session has expired. Sign in again.");
      const response = await fetch("/api/broker/finance/summary", {
        headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.success) throw new Error(payload.message || payload.error || "Broker financial information is unavailable.");
      setData(payload.data as FinanceData);
      if (payload.data?.profile) {
        setCountryCode(payload.data.profile.country_code || "NG");
        setLegalName(payload.data.profile.legal_name || "");
        setEntityType(payload.data.profile.legal_entity_type === "ORGANIZATION" ? "ORGANIZATION" : "INDIVIDUAL");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load broker financial information.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load, brokerId]);


  const submitFinancialProfile = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Your broker session has expired. Sign in again.");
      const response = await fetch("/api/broker/finance/profile", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ country_code: countryCode, legal_name: legalName, legal_entity_type: entityType }),
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.success) throw new Error(payload.message || payload.error || "Financial profile could not be submitted.");
      setNotice(payload.message || "Financial profile submitted for compliance review.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit financial profile.");
    } finally {
      setSaving(false);
    }
  };

  const submitBankDestination = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Your broker session has expired. Sign in again.");
      const response = await fetch("/api/broker/finance/bank-destination", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ scope, bank_name: bankName, bank_code: bankCode, account_name: accountName, account_number: accountNumber, currency_code: currency }),
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.success) throw new Error(payload.message || payload.error || "Bank details could not be saved.");
      setAccountNumber("");
      setNotice("Bank details encrypted and submitted for verification. They cannot be used for collections or withdrawals until approved.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save bank details.");
    } finally {
      setSaving(false);
    }
  };

  const renderDestinations = (items: Destination[], title: string) => (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <h3 className="font-lexend text-sm font-semibold text-slate-900">{title}</h3>
      {items.length ? <div className="mt-4 space-y-3">
        {items.map(item => (
          <div key={item.id} className="flex items-center justify-between gap-4 border-b border-slate-100 pb-3 last:border-0">
            <div className="min-w-0">
              <p className="font-lexend text-xs text-slate-900">{item.bank_name || item.display_name || item.destination_type}</p>
              <p className="font-lexend text-[11px] text-slate-500 mt-1">{item.masked_identifier} · {item.currency_code} · {item.country_code}</p>
            </div>
            <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-lexend ${item.verification_status === "VERIFIED" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{statusLabel(item.verification_status)}</span>
          </div>
        ))}
      </div> : <p className="font-lexend text-xs text-slate-500 mt-3">No bank destination has been registered.</p>}
    </section>
  );

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-sync text-[9px] tracking-[0.2em] text-[#1877F2] uppercase mb-2">Broker finance / account desk</p>
          <h2 className="font-sync text-xl sm:text-2xl uppercase tracking-wide text-[#030507]">Broker Wallet</h2>
          <p className="font-lexend text-sm text-slate-500 mt-2 max-w-xl">Your collection destinations, verified mission receipts, broker earnings and payout records — each tracked separately.</p>
        </div>
        <button onClick={() => void load()} disabled={loading} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-lexend text-slate-700 disabled:opacity-50">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </header>

      <div className="rounded-2xl border border-[#1877F2]/15 bg-[#1877F2]/[0.04] p-4 sm:p-5 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[#1877F2] shrink-0 mt-0.5" />
        <div>
          <p className="font-lexend text-sm font-medium text-slate-900">Financial separation is enforced.</p>
          <p className="font-lexend text-xs leading-5 text-slate-600 mt-1">Client mission receipts are not broker earnings. Markup is recorded against a verified mission quote and shown separately in Payment Trace; it is not counted as withdrawable wallet balance. A payment reference or wallet address is not settlement proof; only verified provider or Finance Ops evidence can confirm receipt.</p>
        </div>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-lexend text-red-700">{error}</div>}
      {notice && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-lexend text-emerald-800">{notice}</div>}


      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#1877F2]/[0.08] flex items-center justify-center text-[#1877F2]"><ShieldCheck className="w-5 h-5" /></div>
          <div><h3 className="font-lexend text-sm font-semibold text-slate-900">Financial identity & country</h3><p className="font-lexend text-[11px] text-slate-500 mt-0.5">Required before payment rails can be enabled</p></div>
        </div>
        <form onSubmit={submitFinancialProfile} className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="font-lexend text-xs text-slate-600 sm:col-span-2">Legal account name
            <input required value={legalName} onChange={e => setLegalName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-900" placeholder="Registered individual or organisation name" />
          </label>
          <label className="font-lexend text-xs text-slate-600">Country code (ISO alpha-2)
            <input required maxLength={2} value={countryCode} onChange={e => setCountryCode(e.target.value.toUpperCase())} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm uppercase text-slate-900" placeholder="NG" />
          </label>
          <label className="font-lexend text-xs text-slate-600">Account type
            <select value={entityType} onChange={e => setEntityType(e.target.value as "INDIVIDUAL" | "ORGANIZATION")} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900">
              <option value="INDIVIDUAL">Individual broker</option><option value="ORGANIZATION">Broker organisation</option>
            </select>
          </label>
          <div className="sm:col-span-2 flex items-center justify-between gap-3">
            <p className="font-lexend text-[10px] text-slate-500">Submitted country and legal identity remain in review until verified by 15D.</p>
            <button type="submit" disabled={saving} className="rounded-xl bg-[#030507] text-white px-5 py-3 text-xs font-lexend disabled:opacity-50">{saving ? "Submitting…" : "Submit identity for review"}</button>
          </div>
          {data?.profile && <p className="sm:col-span-3 font-lexend text-[11px] text-slate-600">Status: {statusLabel(data.profile.kyc_status)} · AML: {statusLabel(data.profile.aml_status)} · Country: {data.profile.country_code}</p>}
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#1877F2]/[0.08] flex items-center justify-center text-[#1877F2]"><Landmark className="w-5 h-5" /></div>
          <div><h3 className="font-lexend text-sm font-semibold text-slate-900">Register bank details</h3><p className="font-lexend text-[11px] text-slate-500 mt-0.5">Collection account or broker payout beneficiary</p></div>
        </div>
        <form onSubmit={submitBankDestination} className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="font-lexend text-xs text-slate-600">Purpose
            <select value={scope} onChange={e => setScope(e.target.value as "COLLECTION" | "PAYOUT")} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900">
              <option value="COLLECTION">Client mission collections</option><option value="PAYOUT">Withdraw broker earnings</option>
            </select>
          </label>
          <label className="font-lexend text-xs text-slate-600">Currency
            <select value={currency} onChange={e => setCurrency(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900">
              <option value="NGN">NGN</option><option value="USD">USD</option>
            </select>
          </label>
          <label className="font-lexend text-xs text-slate-600">Bank name
            <input required value={bankName} onChange={e => setBankName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-900" placeholder="Bank name" />
          </label>
          <label className="font-lexend text-xs text-slate-600">Bank code
            <input required value={bankCode} onChange={e => setBankCode(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-900" placeholder="Provider / bank code" />
          </label>
          <label className="font-lexend text-xs text-slate-600">Account name
            <input required value={accountName} onChange={e => setAccountName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-900" placeholder="Verified beneficiary name" />
          </label>
          <label className="font-lexend text-xs text-slate-600">Account number
            <input required inputMode="numeric" autoComplete="off" value={accountNumber} onChange={e => setAccountNumber(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-900" placeholder="Account number" />
          </label>
          <div className="sm:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <p className="font-lexend text-[10px] leading-5 text-slate-500 max-w-xl">Full account details are encrypted before storage. Only a masked account identifier is shown after submission. Verification is required before use.</p>
            <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#030507] text-white px-5 py-3 text-xs font-lexend disabled:opacity-50"><Plus className="w-4 h-4" />{saving ? "Submitting…" : "Submit for verification"}</button>
          </div>
        </form>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {renderDestinations(data?.collection_destinations || [], "Client collection accounts")}
        {renderDestinations(data?.payout_destinations || [], "Broker payout beneficiaries")}
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex items-center gap-2"><Wallet className="w-5 h-5 text-[#1877F2]" /><h3 className="font-lexend text-sm font-semibold text-slate-900">Stablecoin mission collections · Quidax</h3></div>
        <p className="font-lexend text-xs leading-5 text-slate-500 mt-2">Each stablecoin instruction is unique to a mission and quote. The network and country must be approved before an address can be issued.</p>
        {data?.mission_payment_instructions?.length ? <div className="mt-4 space-y-3">
          {data.mission_payment_instructions.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 last:border-0">
            <div><p className="font-lexend text-xs font-medium text-slate-900">{item.mission_id}</p><p className="font-lexend text-[11px] text-slate-500 mt-1">{amount(item.expected_amount, item.expected_currency_code)} · {item.network_code || "Network pending"} · Expires {new Date(item.expires_at).toLocaleString()}</p>{item.payment_address ? <p className="font-mono text-[10px] text-slate-600 break-all mt-2">{item.payment_address}</p> : <p className="font-lexend text-[10px] text-amber-700 mt-2">Quidax address generation pending — do not send funds yet.</p>}{item.destination_tag && <p className="font-lexend text-[10px] text-slate-500 mt-1">Tag: {item.destination_tag}</p>}</div>
            <span className="text-[10px] font-lexend rounded-full bg-slate-100 text-slate-700 px-2.5 py-1">{statusLabel(item.instruction_status)}</span>
          </div>)}
        </div> : <p className="font-lexend text-xs text-slate-500 mt-4">No mission-specific stablecoin payment instructions have been issued.</p>}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h3 className="font-lexend text-sm font-semibold text-slate-900">Broker markup history</h3>
        <p className="font-lexend text-[11px] leading-5 text-slate-500 mt-1">These are immutable quote snapshots. A quoted markup becomes a confirmed earning only after the related mission payment is verified; it is not automatically withdrawable.</p>
        {data?.pricing_snapshots?.length ? <div className="mt-4 space-y-3">
          {data.pricing_snapshots.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 last:border-0">
            <div><p className="font-lexend text-xs text-slate-900">{item.mission_id || "Mission quote"} · {Number(item.markup_percentage).toFixed(2)}% markup</p><p className="font-lexend text-[10px] text-slate-500 mt-1">Client total {amount(item.client_total, item.currency_code)} · {new Date(item.created_at).toLocaleString()}</p></div>
            <p className="font-lexend text-xs font-semibold text-slate-900">{amount(item.markup_amount, item.currency_code)}</p>
          </div>)}
        </div> : <p className="font-lexend text-xs text-slate-500 mt-3">No broker markup quotes have been recorded.</p>}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex items-center gap-2"><ArrowDownToLine className="w-5 h-5 text-slate-700" /><h3 className="font-lexend text-sm font-semibold text-slate-900">Broker earnings & withdrawals</h3></div>
        <p className="font-lexend text-[11px] text-slate-500 mt-2">Commission entries are shown as recorded. Withdrawals remain disabled until balance reservation, beneficiary verification, provider payout and independent settlement reconciliation are live.</p>
        {data?.wallet_balances?.length ? <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          {data.wallet_balances.map(item => <div key={item.account_code + item.currency_code} className="rounded-xl bg-slate-50 border border-slate-100 p-3">
            <p className="font-lexend text-[10px] uppercase tracking-wider text-slate-500">{statusLabel(item.account_code)}</p>
            <p className="font-lexend text-base font-semibold text-slate-900 mt-2">{amount(item.balance, item.currency_code)}</p>
          </div>)}
        </div> : <p className="font-lexend text-xs text-slate-500 mt-4">No posted broker wallet ledger balances yet. Pending commission records are not available for withdrawal.</p>}
        {data?.commissions?.length ? <div className="mt-4 space-y-2">
          {data.commissions.map(item => <div key={item.id} className="flex justify-between gap-3 border-b border-slate-100 pb-2 last:border-0">
            <div><p className="font-lexend text-xs text-slate-800">{item.mission_id}</p><p className="font-lexend text-[10px] text-slate-500 mt-1">{statusLabel(item.settlement_status)}</p></div>
            <p className="font-lexend text-xs font-medium text-slate-900">{amount(item.earned_commission_amount, item.currency)}</p>
          </div>)}
        </div> : <p className="font-lexend text-xs text-slate-500 mt-4">No commission entries recorded.</p>}
        {data?.withdrawals?.length ? <div className="mt-4 border-t border-slate-100 pt-3 space-y-2">
          {data.withdrawals.map(item => <div key={item.id} className="flex justify-between gap-3 text-xs"><span className="font-lexend text-slate-600">{statusLabel(item.withdrawal_status)}</span><span className="font-lexend text-slate-900">{amount(item.amount, item.currency_code)}</span></div>)}
        </div> : null}
        <div className="mt-4 flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 p-3">
          <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <p className="font-lexend text-[11px] leading-5 text-amber-900">Withdrawal execution is not enabled. A registered bank beneficiary remains pending until verified. No withdrawal request can be submitted from this desk.</p>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex items-center gap-2"><Clock3 className="w-4 h-4 text-[#c5a059]" /><h3 className="font-lexend text-sm font-semibold text-slate-900">Payment trace</h3></div>
        {data?.events?.length ? <div className="mt-4 space-y-3">
          {data.events.map(event => <div key={event.id} className="border-b border-slate-100 pb-3 last:border-0">
            <div className="flex flex-wrap justify-between gap-2"><p className="font-lexend text-xs text-slate-900">{statusLabel(event.event_type)} · {event.mission_id || "Broker account"}</p><span className="font-lexend text-[10px] text-slate-500">{statusLabel(event.event_status)}</span></div>
            <p className="font-lexend text-[11px] text-slate-600 mt-1">{amount(event.amount, event.currency_code)} · {new Date(event.created_at).toLocaleString()}</p>
            {event.blockchain_transaction_hash && <p className="font-mono text-[10px] text-slate-500 break-all mt-1">TX: {event.blockchain_transaction_hash}</p>}
            {event.provider_transaction_reference && <p className="font-mono text-[10px] text-slate-500 mt-1">Provider ref: {event.provider_transaction_reference}</p>}
            {event.provider_event_reference && <p className="font-mono text-[10px] text-slate-500 mt-1">Event ref: {event.provider_event_reference}</p>}
          </div>)}
        </div> : <p className="font-lexend text-xs text-slate-500 mt-3">No provider or reconciliation events recorded.</p>}
      </section>

      <section className="rounded-2xl bg-[#030507] text-white p-5 sm:p-6">
        <div className="flex items-center gap-2"><Clock3 className="w-4 h-4 text-[#c5a059]" /><p className="font-sync text-[9px] tracking-[0.18em] text-[#c5a059]">FINANCIAL CONTROL</p></div>
        <h3 className="font-sync text-sm uppercase tracking-wide mt-3">Every movement has an evidence trail.</h3>
        <p className="font-lexend text-xs leading-6 text-white/65 mt-3 max-w-3xl">Broker markup is snapshotted against the verified mission wholesale quote. Client collections are mapped to mission-specific bank instructions or Quidax deposit addresses. Broker commissions remain separate from mission funds. Payouts will only become available after a verified balance, an approved beneficiary, atomic reservation and confirmed provider settlement.</p>
      </section>
    </div>
  );
}
