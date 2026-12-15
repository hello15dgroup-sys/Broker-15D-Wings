import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Lock, MailPlus, RefreshCw, ShieldCheck, UserPlus, Users, XCircle } from "lucide-react";
import { supabase } from "../../lib/supabase";

type BrokerTeamMember = {
  id: string;
  email: string;
  full_name: string;
  role: string;
  team_admin: boolean;
  can_create_missions: boolean;
  is_active: boolean;
  member_status: "INVITED" | "ACTIVE" | "SUSPENDED" | "REVOKED";
  invited_at?: string;
  created_at?: string;
};

const ROLE_OPTIONS = [
  { value: "LEAD_BROKER", label: "Lead Broker" },
  { value: "CHARTER_DISPATCHER", label: "Charter Dispatcher" },
  { value: "JUNIOR_BROKER", label: "Junior Broker" },
  { value: "COMMISSION_ANALYST", label: "Commission Analyst" },
];

export default function BrokerTeamManagement({ brokerId }: { brokerId?: string }) {
  const [members, setMembers] = useState<BrokerTeamMember[]>([]);
  const [accountType, setAccountType] = useState("INDIVIDUAL");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState("JUNIOR_BROKER");
  const [canCreateMissions, setCanCreateMissions] = useState(false);
  const [teamAdmin, setTeamAdmin] = useState(false);

  const request = useCallback(async (body: Record<string, unknown>) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error("Your Broker session has expired. Sign in again.");
    const response = await fetch("/api/broker/team", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      cache: "no-store",
      body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload?.success) {
      throw new Error(payload?.message || payload?.error || "Broker team request failed.");
    }
    return payload;
  }, []);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const payload = await request({ action: "list" });
      setMembers(payload.members || []);
      setAccountType(payload.accountType || "INDIVIDUAL");
    } catch (err: any) {
      setError(err?.message || "Unable to load broker team.");
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers, brokerId]);

  const inviteMember = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request({
        action: "invite",
        email: email.trim().toLowerCase(),
        fullName: fullName.trim(),
        role,
        canCreateMissions,
        teamAdmin,
      });
      setEmail("");
      setFullName("");
      setRole("JUNIOR_BROKER");
      setCanCreateMissions(false);
      setTeamAdmin(false);
      setNotice("Invitation sent. Mission creation remains disabled unless you explicitly grant it.");
      await loadMembers();
    } catch (err: any) {
      setError(err?.message || "Unable to invite employee.");
    } finally {
      setBusy(false);
    }
  };

  const changePermission = async (member: BrokerTeamMember, patch: { teamAdmin?: boolean; canCreateMissions?: boolean; role?: string }) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request({ action: "permissions", memberId: member.id, ...patch });
      setNotice(`Permissions updated for ${member.full_name}.`);
      await loadMembers();
    } catch (err: any) {
      setError(err?.message || "Permission update failed.");
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (member: BrokerTeamMember, action: "revoke" | "reactivate") => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request({ action, memberId: member.id });
      setNotice(action === "revoke" ? `${member.full_name} has been revoked.` : `${member.full_name} has been reactivated.`);
      await loadMembers();
    } catch (err: any) {
      setError(err?.message || "Team access update failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 md:p-6 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-purple-600" />
            <h3 className="text-base font-semibold text-slate-900">Organisation Access & Team Authority</h3>
          </div>
          <button type="button" onClick={loadMembers} disabled={loading || busy} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          Every employee uses their own 15D login. Organisation membership does not automatically grant mission-creation authority. You assign that permission per employee; 15D retains platform suspension and oversight authority.
        </p>
        {error && <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700"><AlertCircle className="w-4 h-4 shrink-0" />{error}</div>}
        {notice && <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"><CheckCircle2 className="w-4 h-4 shrink-0" />{notice}</div>}
      </div>

      {accountType !== "ORGANIZATION" ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center space-y-2">
          <Lock className="w-7 h-7 mx-auto text-slate-500" />
          <h4 className="text-sm font-semibold text-slate-900">Individual Broker Account</h4>
          <p className="mx-auto max-w-lg text-xs text-slate-600">This broker profile is registered as an individual account. 15D Operations must approve conversion to an organisation account before employee invitations can be created.</p>
        </div>
      ) : (
        <>
          <form onSubmit={inviteMember} className="rounded-2xl border border-slate-200 bg-white p-5 md:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-purple-600" />
              <h4 className="text-sm font-semibold text-slate-900">Invite an Employee</h4>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="space-y-1.5 text-xs text-slate-600">
                Employee full name
                <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-purple-500" placeholder="Full legal name" />
              </label>
              <label className="space-y-1.5 text-xs text-slate-600">
                Individual login email
                <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-purple-500" placeholder="employee@company.com" />
              </label>
              <label className="space-y-1.5 text-xs text-slate-600">
                Operational role
                <select value={role} onChange={(e) => setRole(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-purple-500">
                  {ROLE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={canCreateMissions} onChange={(e) => setCanCreateMissions(e.target.checked)} />
                  Can create / authenticate missions
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={teamAdmin} onChange={(e) => setTeamAdmin(e.target.checked)} />
                  Organisation team administrator
                </label>
                <p className="text-[10px] text-slate-500">Both permissions are separate. Team administration does not automatically grant mission creation.</p>
              </div>
            </div>
            <button type="submit" disabled={busy || loading || !email.trim() || fullName.trim().length < 2} className="inline-flex items-center gap-2 rounded-xl bg-purple-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-purple-700 disabled:opacity-50">
              <MailPlus className="w-4 h-4" /> {busy ? "Processing..." : "Send Invitation"}
            </button>
          </form>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 md:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">Authorised Team Members</h4>
                <p className="text-xs text-slate-500">Mission permissions are enforced by the backend, not by this screen.</p>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-medium text-slate-700">{members.length} records</span>
            </div>
            {loading ? (
              <div className="py-8 text-center text-xs text-slate-500">Loading verified team records...</div>
            ) : members.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-xs text-slate-500">No employees have been invited to this organisation.</div>
            ) : (
              <div className="space-y-3">
                {members.map((member) => (
                  <div key={member.id} className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-slate-900">{member.full_name}</span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${member.member_status === "ACTIVE" ? "bg-emerald-50 text-emerald-700" : member.member_status === "INVITED" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-600"}`}>{member.member_status}</span>
                        </div>
                        <p className="text-xs text-slate-500">{member.email} · {ROLE_OPTIONS.find((item) => item.value === member.role)?.label || member.role}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {member.member_status === "INVITED" ? (
                          <span className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800">Invitation pending</span>
                        ) : member.member_status === "REVOKED" || member.member_status === "SUSPENDED" || !member.is_active ? (
                          <button type="button" disabled={busy} onClick={() => changeStatus(member, "reactivate")} className="rounded-lg border border-emerald-200 px-3 py-2 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50">Reactivate</button>
                        ) : (
                          <button type="button" disabled={busy} onClick={() => changeStatus(member, "revoke")} className="rounded-lg border border-red-200 px-3 py-2 text-[11px] font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"><XCircle className="inline w-3.5 h-3.5 mr-1" />Revoke</button>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-slate-100 pt-3">
                      <label className="flex items-center gap-2 text-xs text-slate-700">
                        <input type="checkbox" checked={member.can_create_missions} disabled={busy || member.member_status === "REVOKED"} onChange={(e) => changePermission(member, { canCreateMissions: e.target.checked })} />
                        Mission creation permitted
                      </label>
                      <label className="flex items-center gap-2 text-xs text-slate-700">
                        <input type="checkbox" checked={member.team_admin} disabled={busy || member.member_status === "REVOKED"} onChange={(e) => changePermission(member, { teamAdmin: e.target.checked })} />
                        Team administrator
                      </label>
                      <label className="flex items-center gap-2 text-xs text-slate-700">
                        Role
                        <select value={member.role} disabled={busy || member.member_status === "REVOKED"} onChange={(e) => changePermission(member, { role: e.target.value })} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] text-slate-800">
                          {ROLE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </select>
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
