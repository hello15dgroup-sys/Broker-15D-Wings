import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Wallet, Landmark, ArrowDownToLine, ArrowUpRight, ShieldCheck, Clock3, Info } from "lucide-react";
import { supabase } from "../../lib/supabase";

type Commission = {
  id: string;
  mission_id: string;
  earned_commission_amount: number;
  currency: string;
  settlement_status: string;
  settled_at?: string | null;
  created_at?: string | null;
};

type Summary = {
  commissions: Commission[];
  totals: Array<{ currency: string; status: string; amount: number; count: number }>;
  collection_account: null | {
    status: string; currency: string; account_name?: string; account_number?: string;
    bank_name?: string; provider_name?: string;
  };
  withdrawals: { enabled: boolean; message: string };
};

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);

const statusLabel = (status: string) => status.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase());

export default function BrokerFinanceDesk({ brokerId }: { brokerId: string }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Your broker session has expired. Sign in again.");
      const response = await fetch("/api/broker/financial/summary", {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.success) {
        throw new Error(payload.message || payload.error || "Broker financial information is unavailable.");
      }
      setSummary(payload.data as Summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load broker financial information.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load, brokerId]);

  const totalFor = (status: string, currency: string) =>
    summary?.totals.find(item => item.status === status && item.currency === currency)?.amount || 0;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-sync text-[9px] tracking-[0.2em] text-[#1877F2] uppercase mb-2">Broker finance / account desk</p>
          <h2 className="font-sync text-xl sm:text-2xl uppercase tracking-wide text-[#030507]">Broker Wallet</h2>
          <p className="font-lexend text-sm text-slate-500 mt-2 max-w-xl">Your commission records, collection account and payout access — separate from every client mission account.</p>
        </div>
        <button onClick={() => void load()} disabled={loading} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-lexend text-slate-700 disabled:opacity-50">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </header>

      <div className="rounded-2xl border border-[#1877F2]/15 bg-[#1877F2]/[0.04] p-4 sm:p-5 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[#1877F2] shrink-0 mt-0.5" />
        <div>
          <p className="font-lexend text-sm font-medium text-slate-900">Financial separation is active by design.</p>
          <p className="font-lexend text-xs leading-5 text-slate-600 mt-1">This desk shows broker commission records only. Client mission funds, operator settlements, refunds and broker earnings are not interchangeable balances.</p>
        </div>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-lexend text-red-700">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-[#1877F2]/[0.08] flex items-center justify-center text-[#1877F2]"><Landmark className="w-5 h-5" /></div>
              <div><h3 className="font-lexend text-sm font-semibold text-slate-900">NGN collection account</h3><p className="font-lexend text-[11px] text-slate-500 mt-0.5">Dedicated broker collection rail</p></div>
            </div>
            <span className="text-[10px] font-lexend px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800">Not provisioned</span>
          </div>
          {summary?.collection_account?.status === "ACTIVE" && summary.collection_account.account_number ? (
            <div className="mt-6 space-y-3">
              <div><p className="text-[10px] font-lexend uppercase tracking-wider text-slate-500">Account number</p><p className="font-lexend text-2xl tracking-wider text-slate-900 mt-1">{summary.collection_account.account_number}</p></div>
              <div className="grid grid-cols-2 gap-3 text-xs font-lexend"><div><p className="text-slate-500">Account name</p><p className="text-slate-900 mt-1">{summary.collection_account.account_name || "—"}</p></div><div><p className="text-slate-500">Bank</p><p className="text-slate-900 mt-1">{summary.collection_account.bank_name || "—"}</p></div></div>
            </div>
          ) : (
            <div className="mt-6 rounded-xl bg-slate-50 border border-slate-100 p-4">
              <p className="font-lexend text-sm text-slate-800">Your dedicated NGN account has not been issued.</p>
              <p className="font-lexend text-xs text-slate-500 leading-5 mt-2">Broker-owned virtual accounts require the broker financial-account and provider-provisioning connection to be enabled. We will display verified account details here once issued — no placeholder account numbers.</p>
            </div>
          )}
          <p className="font-lexend text-[11px] leading-5 text-slate-500 mt-4">Use only an account issued and confirmed inside this portal for declared mission collections. Do not substitute a personal account.</p>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#c5a059]/[0.12] flex items-center justify-center text-[#9a7737]"><Wallet className="w-5 h-5" /></div>
            <div><h3 className="font-lexend text-sm font-semibold text-slate-900">Commission position</h3><p className="font-lexend text-[11px] text-slate-500 mt-0.5">From the broker commission ledger</p></div>
          </div>
          {loading ? <div className="mt-7 text-xs font-lexend text-slate-400">Loading verified commission records…</div> : (
            <div className="mt-6 space-y-3">
              {summary?.totals?.length ? summary.totals.map((item) => (
                <div key={item.currency + item.status} className="flex items-center justify-between gap-4 py-2 border-b border-slate-100 last:border-0">
                  <div><p className="font-lexend text-xs text-slate-700">{statusLabel(item.status)}</p><p className="font-lexend text-[10px] text-slate-400 mt-1">{item.count} commission record{item.count === 1 ? "" : "s"}</p></div>
                  <p className="font-lexend text-sm tabular-nums font-medium text-slate-900">{money(item.amount, item.currency)}</p>
                </div>
              )) : <p className="font-lexend text-xs leading-5 text-slate-500">No commission entries have been recorded against this broker account yet.</p>}
            </div>
          )}
          <p className="font-lexend text-[11px] leading-5 text-slate-500 mt-4">Ledger status is shown as recorded. A settled commission is not automatically proof that a withdrawal has been paid or that funds are currently available to withdraw.</p>
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700"><ArrowDownToLine className="w-5 h-5" /></div>
            <div><h3 className="font-lexend text-sm font-semibold text-slate-900">Withdrawals & payout destinations</h3><p className="font-lexend text-[11px] text-slate-500 mt-0.5">Broker earnings only</p></div>
          </div>
          <span className="text-[10px] font-lexend px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800">{summary?.withdrawals?.enabled ? "Available" : "Being connected"}</span>
        </div>
        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-4">
            <p className="font-lexend text-xs font-medium text-slate-900">Nigerian bank payout</p>
            <p className="font-lexend text-xs text-slate-500 leading-5 mt-2">The intended first payout route is NGN to a verified Nigerian bank beneficiary through an enabled payout provider.</p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-4">
            <p className="font-lexend text-xs font-medium text-slate-900">International bank payout</p>
            <p className="font-lexend text-xs text-slate-500 leading-5 mt-2">Where supported, the portal will show the FX rate, conversion amount, provider fees and destination currency before you confirm. Cross-border delivery remains subject to provider coverage and checks.</p>
          </div>
        </div>
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
          <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <p className="font-lexend text-xs leading-5 text-amber-900">{summary?.withdrawals?.message || "Withdrawal requests are not enabled for broker accounts yet. Payout destinations, available-balance reservation and provider settlement must be connected before a withdrawal can be submitted."}</p>
        </div>
        <button type="button" disabled className="mt-5 w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-slate-200 text-slate-500 cursor-not-allowed text-xs font-lexend" title="Broker withdrawal workflow is not enabled yet">
          Request withdrawal <ArrowUpRight className="w-4 h-4" />
        </button>
      </section>

      <section className="rounded-2xl bg-[#030507] text-white p-5 sm:p-6">
        <div className="flex items-center gap-2"><Clock3 className="w-4 h-4 text-[#c5a059]" /><p className="font-sync text-[9px] tracking-[0.18em] text-[#c5a059]">PAYOUT DESIGN</p></div>
        <h3 className="font-sync text-sm uppercase tracking-wide mt-3">Your money. Your destination.</h3>
        <p className="font-lexend text-xs leading-6 text-white/65 mt-3 max-w-3xl">The planned flow is: verified broker earnings → available-balance check → beneficiary verification → live FX quote where conversion is required → explicit broker confirmation → payout provider execution → settlement confirmation. The provider may deliver funds into the beneficiary's own bank or wallet in the supported local currency. The broker remains responsible for the receiving provider's account and terms.</p>
      </section>
    </div>
  );
}
