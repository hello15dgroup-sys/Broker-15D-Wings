import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Copy, RefreshCw, ShieldCheck, Wrench } from "lucide-react";
import { getBrokerSystemDiagnostics, type BrokerSystemDiagnostics } from "../../lib/systemDiagnostics";

const steps = [
  { key: "SUPABASE_URL", label: "Supabase project URL", command: "npx wrangler secret put SUPABASE_URL" },
  { key: "SUPABASE_SERVICE_ROLE_KEY", label: "Supabase service-role key", command: "npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY" },
  { key: "GAS_WEBHOOK_URL", label: "Premium mail relay URL", command: "npx wrangler secret put GAS_WEBHOOK_URL" },
];

export const BrokerSystemDiagnosticsPanel: React.FC = () => {
  const [data, setData] = useState<BrokerSystemDiagnostics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");

  const refresh = async () => {
    setLoading(true);
    setError("");
    try { setData(await getBrokerSystemDiagnostics()); }
    catch (e: any) { setError(e?.message || "Service check failed."); }
    finally { setLoading(false); }
  };

  useEffect(() => { void refresh(); }, []);

  const copy = async (value: string) => {
    try { await navigator.clipboard.writeText(value); setCopied(value); }
    catch { setError("Clipboard access was blocked. Copy the command manually."); }
  };

  const Status = ({ ready, label }: { ready: boolean; label: string }) => (
    <div className="flex items-center gap-2 text-xs">
      {ready ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <AlertTriangle className="h-4 w-4 text-amber-600" />}
      <span className={ready ? "text-emerald-800" : "text-amber-900"}>{label}: {ready ? "Connected" : "Needs setup"}</span>
    </div>
  );

  return (
    <section className="rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="rounded-xl bg-purple-100 p-2 text-purple-700"><Wrench className="h-4 w-4" /></div>
          <div>
            <h3 className="text-sm font-bold text-slate-950">Service connections</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">Check the services that power broker missions and email. Secret values are never shown here.</p>
          </div>
        </div>
        <button type="button" onClick={refresh} disabled={loading} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-60">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Check again
        </button>
      </div>

      {loading && <p className="text-xs text-slate-500">Checking service configuration…</p>}
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs text-rose-800">{error}</p>}
      {data && (
        <>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Status ready={data.services.missionBridge.ready} label="Broker mission connection" />
            <Status ready={data.services.premiumMailer.identityReady} label="Mailer account access" />
            <Status ready={data.services.premiumMailer.deliveryReady} label="Email delivery relay" />
            <Status ready={data.services.standardBooking.configured} label="Standard booking API" />
            <Status ready={data.services.urgentBooking.configured} label="Urgent booking API" />
          </div>
          {(!data.services.missionBridge.ready || !data.services.premiumMailer.identityReady || !data.services.premiumMailer.deliveryReady) && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-3">
              <div className="flex items-start gap-2 text-xs leading-relaxed text-amber-950">
                <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
                <p><strong>Administrator action required.</strong> These values must be added as Cloudflare Worker secrets. This dashboard can identify missing settings, but it cannot safely create or reveal server secrets.</p>
              </div>
              <div className="space-y-2">
                {steps.filter(step => data.services.missionBridge.missing.includes(step.key) || data.services.premiumMailer.missing.includes(step.key)).map(step => (
                  <div key={step.key} className="flex flex-col gap-2 rounded-lg border border-amber-200/80 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0"><p className="text-xs font-semibold text-slate-900">{step.label}</p><code className="mt-1 block break-all text-[10px] text-slate-600">{step.command}</code></div>
                    <button type="button" onClick={() => copy(step.command)} className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-slate-950 px-3 py-2 text-xs font-semibold text-white"><Copy className="h-3.5 w-3.5" />{copied === step.command ? "Copied" : "Copy command"}</button>
                  </div>
                ))}
              </div>
              <p className="text-[11px] leading-relaxed text-amber-900">Run each command from the Broker-15D-Wings project and enter the real value when Wrangler prompts you. Then deploy the Worker and check again. Never paste a service-role key into this dashboard or frontend.</p>
            </div>
          )}
          <p className="text-[10px] text-slate-400">Last checked: {new Date(data.checkedAt).toLocaleString()}</p>
        </>
      )}
    </section>
  );
};
