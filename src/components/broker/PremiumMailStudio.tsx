import React, { useState } from "react";
import { AlertCircle, CheckCircle2, Eye, FileText, Mail, Plane, RefreshCw, Send, ShieldCheck, UserRound } from "lucide-react";
import { previewPremiumEmail, sendPremiumEmail, type PremiumEmailPreview } from "../../lib/premiumMailer";
import { BrokerSystemDiagnosticsPanel } from "./BrokerSystemDiagnostics";

type MailMode = "INTRODUCTION" | "MISSION_UPDATE";

export interface PremiumMailStudioProps {
  hasVerifiedOperator?: boolean;
  onRequireOperator?: () => void;
}

const parseRecipients = (value: string) => value.split(/[;,]/).map(item => item.trim()).filter(Boolean);

export const PremiumMailStudio: React.FC<PremiumMailStudioProps> = () => {
  const [mode, setMode] = useState<MailMode>("INTRODUCTION");
  const [recipientName, setRecipientName] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [ccInput, setCcInput] = useState("");
  const [bccInput, setBccInput] = useState("");
  const [subject, setSubject] = useState("A private aviation enquiry");
  const [message, setMessage] = useState("");
  const [missionId, setMissionId] = useState("");
  const [preview, setPreview] = useState<PremiumEmailPreview | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const invalidatePreview = () => { setPreview(null); setFeedback(null); };

  const handlePreview = async () => {
    setIsPreviewing(true);
    setFeedback(null);
    try {
      const result = mode === "MISSION_UPDATE"
        ? await previewPremiumEmail({ mode, missionId: missionId.trim() })
        : await previewPremiumEmail({
            mode,
            recipientName: recipientName.trim(),
            recipientEmail: recipientEmail.trim(),
            subject: subject.trim(),
            message: message.trim(),
          });
      setPreview(result);
      setFeedback({ ok: true, text: "Preview ready. Check the message and recipient details before sending." });
    } catch (error: any) {
      setPreview(null);
      setFeedback({ ok: false, text: error?.message || "We could not prepare this email preview." });
    } finally {
      setIsPreviewing(false);
    }
  };

  const handleSend = async () => {
    if (!preview) {
      setFeedback({ ok: false, text: "Preview the email first. This lets you check what your client will receive." });
      return;
    }
    setIsSending(true);
    setFeedback(null);
    try {
      const result = mode === "MISSION_UPDATE"
        ? await sendPremiumEmail({ mode, missionId: missionId.trim() })
        : await sendPremiumEmail({
            mode,
            recipientName: recipientName.trim(),
            recipientEmail: recipientEmail.trim(),
            subject: subject.trim(),
            message: message.trim(),
            cc: parseRecipients(ccInput),
            bcc: parseRecipients(bccInput),
          });
      setFeedback({ ok: true, text: `Email accepted by the mail service. Reference: ${result.requestId || "recorded"}.` });
    } catch (error: any) {
      setFeedback({ ok: false, text: error?.message || "The email was not sent. Check the service connections below." });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="w-full min-w-0 space-y-5 text-left">
      <BrokerSystemDiagnosticsPanel />

      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-purple-800"><Mail className="h-4 w-4" /><span className="text-[11px] font-bold tracking-wide">BROKER COMMUNICATIONS</span></div>
            <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-950">Premium Mail Studio</h2>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-600">Write an email, see exactly how it should look, then send it to your client.</p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-800"><ShieldCheck className="h-4 w-4" /> Protected sending</div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button type="button" onClick={() => { setMode("INTRODUCTION"); invalidatePreview(); }} className={`min-w-0 rounded-2xl border p-4 text-left ${mode === "INTRODUCTION" ? "border-purple-600 bg-purple-50" : "border-slate-200 bg-white"}`}>
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900"><UserRound className="h-4 w-4 text-purple-700" /> New email</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">Introduce your business or send a message to a client.</p>
          </button>
          <button type="button" onClick={() => { setMode("MISSION_UPDATE"); invalidatePreview(); }} className={`min-w-0 rounded-2xl border p-4 text-left ${mode === "MISSION_UPDATE" ? "border-purple-600 bg-purple-50" : "border-slate-200 bg-white"}`}>
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900"><Plane className="h-4 w-4 text-purple-700" /> Flight update</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">Send a progress update about a flight already in your account.</p>
          </button>
        </div>
      </section>

      {mode === "INTRODUCTION" ? (
        <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 space-y-4">
          <div><h3 className="text-sm font-bold text-slate-950">Write your email</h3><p className="mt-1 text-xs text-slate-600">Your name and business name are added automatically.</p></div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="min-w-0 space-y-1"><span className="text-xs font-semibold text-slate-700">Who are you writing to?</span><input value={recipientName} onChange={e => { setRecipientName(e.target.value); invalidatePreview(); }} maxLength={120} className="w-full min-w-0 rounded-xl border border-slate-200 px-3 py-3 text-base outline-none focus:border-purple-500" placeholder="Client's name" /></label>
            <label className="min-w-0 space-y-1"><span className="text-xs font-semibold text-slate-700">Their email address</span><input type="email" value={recipientEmail} onChange={e => { setRecipientEmail(e.target.value); invalidatePreview(); }} maxLength={254} className="w-full min-w-0 rounded-xl border border-slate-200 px-3 py-3 text-base outline-none focus:border-purple-500" placeholder="name@example.com" /></label>
            <label className="min-w-0 space-y-1"><span className="text-xs font-semibold text-slate-700">Copy someone (CC, optional)</span><input value={ccInput} onChange={e => { setCcInput(e.target.value); invalidatePreview(); }} className="w-full min-w-0 rounded-xl border border-slate-200 px-3 py-3 text-base outline-none focus:border-purple-500" placeholder="Email address" /></label>
            <label className="min-w-0 space-y-1"><span className="text-xs font-semibold text-slate-700">Private copy (BCC, optional)</span><input value={bccInput} onChange={e => { setBccInput(e.target.value); invalidatePreview(); }} className="w-full min-w-0 rounded-xl border border-slate-200 px-3 py-3 text-base outline-none focus:border-purple-500" placeholder="Email address" /></label>
          </div>
          <label className="block space-y-1"><span className="text-xs font-semibold text-slate-700">Email subject</span><input value={subject} onChange={e => { setSubject(e.target.value); invalidatePreview(); }} maxLength={180} className="w-full min-w-0 rounded-xl border border-slate-200 px-3 py-3 text-base outline-none focus:border-purple-500" placeholder="What is this email about?" /></label>
          <label className="block space-y-1"><span className="text-xs font-semibold text-slate-700">Your message</span><textarea value={message} onChange={e => { setMessage(e.target.value); invalidatePreview(); }} maxLength={5000} rows={7} className="w-full min-w-0 resize-y rounded-xl border border-slate-200 px-3 py-3 text-base leading-relaxed outline-none focus:border-purple-500" placeholder={"Hello [Name],\n\nI am reaching out to introduce our team and how we help clients arrange private flights.\n\nKind regards,"} /><span className="text-[11px] text-slate-400">{message.length}/5000 characters</span></label>
          <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">Your email will show your business identity and the 15D Wings™ platform disclosure. Do not describe a flight, aircraft or operator as confirmed unless the platform has verified it.</p>
        </section>
      ) : (
        <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 space-y-4">
          <div><h3 className="text-sm font-bold text-slate-950">Choose a flight</h3><p className="mt-1 text-xs leading-relaxed text-slate-600">Enter a mission reference. We will check that it belongs to your broker account and prepare a progress email using the latest verified details.</p></div>
          <label className="block space-y-1"><span className="text-xs font-semibold text-slate-700">Mission reference</span><input value={missionId} onChange={e => { setMissionId(e.target.value); invalidatePreview(); }} maxLength={80} className="w-full min-w-0 rounded-xl border border-slate-200 px-3 py-3 text-base font-mono outline-none focus:border-purple-500" placeholder="15D-XXXXX" /></label>
        </section>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="button" onClick={handlePreview} disabled={isPreviewing || (mode === "INTRODUCTION" ? !recipientName.trim() || !recipientEmail.trim() || !subject.trim() || !message.trim() : !missionId.trim())} className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-purple-200 bg-purple-50 px-5 py-3.5 text-sm font-bold text-purple-900 disabled:opacity-50 sm:w-auto">
          {isPreviewing ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />} Preview email
        </button>
        <button type="button" onClick={handleSend} disabled={isSending || !preview} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 py-3.5 text-sm font-bold text-white hover:bg-purple-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">
          {isSending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} {isSending ? "Sending…" : "Send email"}
        </button>
      </div>

      {feedback && <div role="status" className={`flex items-start gap-2 rounded-xl p-3 text-xs leading-relaxed ${feedback.ok ? "bg-emerald-50 text-emerald-900" : "bg-rose-50 text-rose-900"}`}>{feedback.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}{feedback.text}</div>}

      {preview && (
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 p-4">
            <div><h3 className="text-sm font-bold text-slate-950">Email preview</h3><p className="text-xs text-slate-500">This is the layout your recipient should see.</p></div>
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-800">Preview only · Not sent</span>
          </div>
          <div className="space-y-1 border-b border-slate-100 bg-slate-50 p-4 text-xs text-slate-700">
            <p><strong>To:</strong> {preview.recipientName} &lt;{preview.recipientEmail}&gt;</p>
            {mode === "INTRODUCTION" && ccInput && <p><strong>CC:</strong> {parseRecipients(ccInput).join(", ")}</p>}
            {mode === "INTRODUCTION" && bccInput && <p><strong>BCC:</strong> {parseRecipients(bccInput).join(", ")}</p>}
            <p><strong>Subject:</strong> {preview.subject}</p>
          </div>
          <iframe title="Email appearance preview" srcDoc={preview.htmlPreview} sandbox="" className="block h-[620px] w-full bg-white sm:h-[700px]" />
        </section>
      )}
    </div>
  );
};
