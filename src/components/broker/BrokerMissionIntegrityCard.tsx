import { useCallback, useEffect, useState } from "react";
import { RefreshCw, ShieldCheck, ShieldAlert, CircleHelp, LockKeyhole, FileCheck2, CreditCard, Plane, Users, Clock3 } from "lucide-react";
import { supabase } from "../../lib/supabase";

type DomainStatus = string;
type IntegrityAssessment = {
  overall_status?: string;
  decision_code?: string;
  decision_summary?: string;
  identity_status?: DomainStatus;
  commercial_status?: DomainStatus;
  payment_status?: DomainStatus;
  aml_status?: DomainStatus;
  mcf_status?: DomainStatus;
  flight_status?: DomainStatus;
  blocked_actions?: string[];
  ruleset_version?: string;
  state_version?: number;
  last_evaluated_at?: string | null;
  assessment_dirty?: boolean | null;
};

const domains = [
  { key: "identity_status", label: "Identity", note: "Broker, principal and relevant parties", icon: Users },
  { key: "commercial_status", label: "Commercial authority", note: "Engagement, mandate and principal confirmation", icon: FileCheck2 },
  { key: "payment_status", label: "Payment evidence", note: "Declared payer, source and transaction reconciliation", icon: CreditCard },
  { key: "aml_status", label: "Compliance screening", note: "Required screening and review controls", icon: ShieldCheck },
  { key: "mcf_status", label: "Financial entitlement", note: "Refund beneficiary and financial controls", icon: LockKeyhole },
  { key: "flight_status", label: "Flight assurance", note: "Operator, aircraft, crew and operational handoff", icon: Plane },
] as const;

const statusText = (value?: string) => {
  if (!value) return "Not assessed";
  return value.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
};

const decisionTone = (value?: string) => {
  switch ((value || "").toUpperCase()) {
    case "GO": return "bg-emerald-50 text-emerald-800 border-emerald-200";
    case "CONDITIONAL": return "bg-amber-50 text-amber-800 border-amber-200";
    case "HOLD": return "bg-orange-50 text-orange-800 border-orange-200";
    case "NO_GO": return "bg-red-50 text-red-800 border-red-200";
    default: return "bg-slate-100 text-slate-700 border-slate-200";
  }
};

export default function BrokerMissionIntegrityCard({ missionId }: { missionId: string }) {
  const [assessment, setAssessment] = useState<IntegrityAssessment | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notReady, setNotReady] = useState(false);

  const load = useCallback(async () => {
    if (!missionId) {
      setAssessment(null);
      setNotReady(false);
      setError("");
      return;
    }
    setLoading(true);
    setError("");
    setNotReady(false);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Your broker session has expired. Sign in again.");
      const response = await fetch(`/api/broker/missions/${encodeURIComponent(missionId)}/integrity`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({}));
      if (response.status === 404) throw new Error("This mission could not be found under your broker account.");
      if (!response.ok || !payload.success) {
        if (response.status === 503 && payload.error === "MISSION_INTEGRITY_NOT_AVAILABLE") {
          setNotReady(true);
          setAssessment(null);
          return;
        }
        throw new Error(payload.message || payload.error || "Mission Integrity status could not be loaded.");
      }
      setAssessment(payload.data?.assessment || null);
      setNotReady(!payload.data?.assessment);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mission Integrity status could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [missionId]);

  useEffect(() => { void load(); }, [load]);

  const decision = assessment?.decision_code || assessment?.overall_status;
  const stale = assessment?.assessment_dirty === true;
  const freshnessUnknown = Boolean(assessment) && assessment?.assessment_dirty == null;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#1877F2]/[0.08] text-[#1877F2] flex items-center justify-center"><ShieldCheck className="w-5 h-5" /></div>
          <div>
            <p className="font-sync text-[9px] tracking-[0.18em] text-[#1877F2]">15D WINGS™ / DECISION ENGINE</p>
            <h3 className="font-sync text-sm uppercase tracking-wide text-[#030507] mt-1">Mission Integrity</h3>
            <p className="font-lexend text-[11px] text-slate-500 mt-1">{missionId ? `Mission ${missionId}` : "Select a mission to view its integrity assessment."}</p>
          </div>
        </div>
        <button type="button" onClick={() => void load()} disabled={!missionId || loading} className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-lexend text-slate-600 hover:bg-slate-50 disabled:opacity-40">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh status
        </button>
      </div>

      {!missionId ? (
        <div className="p-6 flex items-start gap-3"><CircleHelp className="w-5 h-5 text-slate-400 shrink-0" /><p className="font-lexend text-xs leading-6 text-slate-500">Open a mission from your CRM workspace to see the broker-facing integrity status here.</p></div>
      ) : loading ? (
        <div className="p-6 font-lexend text-xs text-slate-500">Loading the server-side mission assessment…</div>
      ) : error ? (
        <div className="p-6 font-lexend text-xs text-red-700 bg-red-50">{error}</div>
      ) : notReady || !assessment ? (
        <div className="p-6 flex items-start gap-3">
          <Clock3 className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div><p className="font-lexend text-sm font-medium text-slate-900">Assessment not yet available</p><p className="font-lexend text-xs leading-6 text-slate-500 mt-1">The Mission Integrity service has not published an assessment for this mission yet. This is not a GO decision or permission to proceed. Keep following the normal mission review process.</p></div>
        </div>
      ) : (
        <>
          <div className="p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div><p className="font-sync text-[9px] tracking-[0.15em] text-slate-500">CURRENT DECISION</p><p className="font-lexend text-sm text-slate-700 mt-2">{assessment.decision_summary || "Assessment returned by the 15D Wings™ Mission Integrity Decision Engine."}</p></div>
              <span className={`inline-flex shrink-0 items-center px-3 py-2 rounded-full border text-xs font-lexend font-semibold ${decisionTone(decision)}`}>{statusText(decision)}</span>
            </div>
            {(stale || freshnessUnknown) && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 flex items-start gap-2"><ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" /><p className="font-lexend text-xs text-amber-900 leading-5">{stale ? "Mission evidence has changed. This assessment is marked for refresh; do not rely on the previous decision until it is recalculated." : "Assessment freshness is not confirmed by the current service response. Treat this status as informational until a fresh assessment is confirmed."}</p></div>}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 border-t border-slate-100">
            {domains.map((domain) => {
              const Icon = domain.icon;
              const value = assessment[domain.key];
              return <div key={domain.key} className="p-4 sm:p-5 border-b sm:border-r border-slate-100 last:border-r-0">
                <div className="flex items-center gap-2"><Icon className="w-4 h-4 text-[#1877F2]" /><p className="font-lexend text-xs font-semibold text-slate-800">{domain.label}</p></div>
                <p className="font-lexend text-sm text-slate-900 mt-3">{statusText(value)}</p>
                <p className="font-lexend text-[10px] leading-4 text-slate-500 mt-1">{domain.note}</p>
              </div>;
            })}
          </div>
          <div className="px-5 sm:px-6 py-4 bg-slate-50 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="font-lexend text-[10px] text-slate-500">Ruleset {assessment.ruleset_version || "—"} · State {assessment.state_version ?? "—"}{assessment.last_evaluated_at ? ` · Updated ${new Date(assessment.last_evaluated_at).toLocaleString()}` : ""}</p>
            <p className="font-lexend text-[10px] text-slate-500">A GO assessment does not replace operator/PIC or licensed dispatcher final authority.</p>
          </div>
        </>
      )}
    </section>
  );
}
