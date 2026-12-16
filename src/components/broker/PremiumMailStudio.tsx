import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Mail,
  Plane,
  RefreshCw,
  Send,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { previewPremiumMission, sendPremiumEmail, type PremiumMissionPreview } from "../../lib/premiumMailer";

type MailMode = "INTRODUCTION" | "MISSION_UPDATE";

export interface PremiumMailStudioProps {
  hasVerifiedOperator?: boolean;
  onRequireOperator?: () => void;
}

export const PremiumMailStudio: React.FC<PremiumMailStudioProps> = () => {
  const [mode, setMode] = useState<MailMode>("INTRODUCTION");
  const [recipientName, setRecipientName] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [ccInput, setCcInput] = useState("");
  const [bccInput, setBccInput] = useState("");
  const [subject, setSubject] = useState("An introduction from your aviation coordination partner");
  const [message, setMessage] = useState("");
  const [missionId, setMissionId] = useState("");
  const [preview, setPreview] = useState<PremiumMissionPreview | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handlePreviewMission = async () => {
    if (!missionId.trim()) return;
    setIsLoadingPreview(true);
    setFeedback(null);
    setPreview(null);
    try {
      const result = await previewPremiumMission(missionId.trim());
      setPreview(result);
      setFeedback({ ok: true, text: "Mission record retrieved and checked against your organisation's broker access." });
    } catch (error: any) {
      setFeedback({ ok: false, text: error?.message || "The mission could not be verified." });
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const handleSend = async () => {
    setIsSending(true);
    setFeedback(null);
    try {
      if (mode === "MISSION_UPDATE") {
        if (!preview || preview.mission.id !== missionId.trim()) {
          throw new Error("Load and verify the mission before sending its update.");
        }
        const result = await sendPremiumEmail({ mode, missionId: preview.mission.id });
        setFeedback({ ok: true, text: `Mission update accepted by the mail relay. Reference: ${result.requestId || "recorded"}.` });
      } else {
        if (!recipientName.trim() || !recipientEmail.trim() || !subject.trim() || !message.trim()) {
          throw new Error("Complete the recipient, subject and message before sending.");
        }
        const result = await sendPremiumEmail({
          mode,
          recipientName: recipientName.trim(),
          recipientEmail: recipientEmail.trim(),
          subject: subject.trim(),
          message: message.trim(),
          cc: ccInput.split(/[;,]/).map(value => value.trim()).filter(Boolean),
          bcc: bccInput.split(/[;,]/).map(value => value.trim()).filter(Boolean),
        });
        setFeedback({ ok: true, text: `Your branded introduction was accepted by the mail relay. Reference: ${result.requestId || "recorded"}.` });
      }
    } catch (error: any) {
      setFeedback({ ok: false, text: error?.message || "The email could not be sent." });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="w-full space-y-6 text-left">
      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm md:p-7 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-blue-800">
              <Mail className="h-4 w-4" />
              <span className="text-xs font-semibold tracking-wide">BROKER CORRESPONDENCE</span>
            </div>
            <h2 className="text-xl font-bold tracking-tight text-slate-950">Premium Mail Studio</h2>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-600">
              Send introductions under your broker organisation's identity, or issue a mission update using records verified by 15D Wings™.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Server-verified sending
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => { setMode("INTRODUCTION"); setFeedback(null); }}
            className={`rounded-2xl border p-4 text-left transition-colors ${mode === "INTRODUCTION" ? "border-blue-600 bg-blue-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}
          >
            <div className="mb-2 flex items-center gap-2 text-slate-900"><UserRound className="h-4 w-4" /><strong className="text-sm">Introduction / Custom Mail</strong></div>
            <p className="text-xs leading-relaxed text-slate-600">Introduce your organisation, contact a prospect or send general broker correspondence using your organisation name and signature.</p>
          </button>
          <button
            type="button"
            onClick={() => { setMode("MISSION_UPDATE"); setFeedback(null); }}
            className={`rounded-2xl border p-4 text-left transition-colors ${mode === "MISSION_UPDATE" ? "border-blue-600 bg-blue-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}
          >
            <div className="mb-2 flex items-center gap-2 text-slate-900"><Plane className="h-4 w-4" /><strong className="text-sm">Mission Update</strong></div>
            <p className="text-xs leading-relaxed text-slate-600">Send an update for a mission owned by your broker organisation. Flight credentials are populated only from independently verified records.</p>
          </button>
        </div>
      </section>

      {mode === "INTRODUCTION" ? (
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm md:p-7 space-y-5">
          <div>
            <h3 className="text-sm font-bold text-slate-950">Create a branded introduction</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">Your broker identity is resolved from your authenticated account. The recipient sees your organisation and the mandatory 15D Wings™ platform disclosure.</p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-700">Recipient name</span>
              <input value={recipientName} onChange={e => setRecipientName(e.target.value)} maxLength={120} className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-blue-500" placeholder="Recipient's name" />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-700">Recipient email</span>
              <input type="email" value={recipientEmail} onChange={e => setRecipientEmail(e.target.value)} maxLength={254} className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-blue-500" placeholder="name@company.com" />
            </label>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-700">CC (optional)</span>
              <input value={ccInput} onChange={e => setCcInput(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-blue-500" placeholder="name@company.com, another@company.com" />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-700">BCC (optional)</span>
              <input value={bccInput} onChange={e => setBccInput(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-blue-500" placeholder="name@company.com" />
            </label>
          </div>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-slate-700">Subject</span>
            <input value={subject} onChange={e => setSubject(e.target.value)} maxLength={180} className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-blue-500" />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-slate-700">Message</span>
            <textarea value={message} onChange={e => setMessage(e.target.value)} maxLength={5000} rows={9} className="w-full resize-y rounded-xl border border-slate-200 px-3.5 py-3 text-sm leading-relaxed outline-none focus:border-blue-500" placeholder={"Hello [Name],\n\nI would like to introduce our organisation and explain how we support clients with private aviation coordination..."} />
            <span className="text-[11px] text-slate-400">{message.length}/5000 characters</span>
          </label>
          <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-xs leading-relaxed text-blue-950">
            <strong>Brand and sender:</strong> Your organisation name and authenticated broker identity appear in the message. The platform-managed sender and reply handling remain in place until a custom domain has passed ownership, SPF, DKIM, DMARC and mail-provider sender verification.
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
            Custom introductions cannot declare an aircraft, operator, AOC, registration or flight as confirmed. Those details can only be generated through the mission workflow after server-side verification.
          </div>
          <button type="button" onClick={handleSend} disabled={isSending} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">
            {isSending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {isSending ? "Sending..." : "Send branded email"}
          </button>
        </section>
      ) : (
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm md:p-7 space-y-5">
          <div>
            <h3 className="text-sm font-bold text-slate-950">Mission correspondence</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">The server checks mission ownership and independently verified operator and aircraft records. You cannot edit flight credentials in the email composer.</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <input value={missionId} onChange={e => { setMissionId(e.target.value); setPreview(null); }} maxLength={80} className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3.5 py-3 text-sm font-mono outline-none focus:border-blue-500" placeholder="Enter 15D mission reference" />
            <button type="button" onClick={handlePreviewMission} disabled={isLoadingPreview || !missionId.trim()} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50">
              {isLoadingPreview ? <RefreshCw className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
              Load mission
            </button>
          </div>

          {preview && (
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-mono text-sm font-bold text-slate-950">{preview.mission.id}</div>
                <span className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700">{preview.mission.status || "Status unavailable"}</span>
              </div>
              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div><span className="block text-slate-500">Principal</span><strong className="text-slate-900">{preview.mission.clientName}</strong><span className="block text-slate-600">{preview.mission.clientEmail}</span></div>
                <div><span className="block text-slate-500">Route</span><strong className="text-slate-900">{preview.mission.route}</strong></div>
                <div><span className="block text-slate-500">Schedule</span><strong className="text-slate-900">{preview.mission.schedule}</strong></div>
                <div><span className="block text-slate-500">Passengers</span><strong className="text-slate-900">{preview.mission.passengers ?? "Not specified"}</strong></div>
              </div>
              {preview.credentials?.ready ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-950">
                  <div className="mb-2 flex items-center gap-2 font-bold"><CheckCircle2 className="h-4 w-4" /> Operator and aircraft credentials independently verified</div>
                  <div><strong>Operator:</strong> {preview.credentials.operatorName}</div>
                  <div><strong>AOC holder:</strong> {preview.credentials.aocHolderName}</div>
                  <div><strong>AOC number:</strong> {preview.credentials.aocNumber}</div>
                  <div><strong>Aircraft:</strong> {preview.credentials.aircraftModel} ({preview.credentials.tailNumber})</div>
                </div>
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">
                  <div className="mb-1 flex items-center gap-2 font-bold"><AlertCircle className="h-4 w-4" /> Flight credentials are not cleared for external confirmation</div>
                  The email will contain the mission coordination details only. It will not invent or display an operator name, AOC number, aircraft model or registration. It will clearly state that the message is not a flight confirmation.
                </div>
              )}
              <button type="button" onClick={handleSend} disabled={isSending || !preview} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">
                {isSending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {isSending ? "Sending..." : "Send mission update"}
              </button>
            </div>
          )}
        </section>
      )}

      {feedback && (
        <div className={`flex items-start gap-2 rounded-2xl border p-4 text-xs leading-relaxed ${feedback.ok ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-rose-200 bg-rose-50 text-rose-900"}`}>
          {feedback.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-600">
        <strong className="text-slate-900">15D Wings™ correspondence standard.</strong> 15D Wings™ is an aerotech and digital aviation coordination platform, not an aircraft operator or executive brokerage firm. The platform does not represent an unverified operator, aircraft or flight as confirmed.
      </div>
    </div>
  );
};

export default PremiumMailStudio;
