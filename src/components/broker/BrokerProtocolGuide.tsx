import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  ArrowLeft, ArrowRight, BookOpen, CheckCircle2, FileCheck2,
  Landmark, ShieldCheck, Users, Wallet
} from "lucide-react";

type Props = {
  mode?: "modal" | "page";
  onComplete?: () => void;
};

const lessons = [
  {
    eyebrow: "01 / KNOW THE PARTIES",
    title: "One mission. Different responsibilities.",
    body: "The broker, principal, passenger, authorised representative, payer and refund beneficiary may be different people or organisations. Never assume one person's identity or confirmation proves another person's authority.",
    rule: "Declare each party in the capacity they actually hold.",
    icon: Users,
  },
  {
    eyebrow: "02 / CONFIRM THE RELATIONSHIP",
    title: "A booking request is not a mandate.",
    body: "Record the broker–principal engagement, identify the signatory and their authority, and obtain independent principal confirmation for the mission. A contract supplied by the broker is evidence to review, not automatic proof that the principal approved it.",
    rule: "Do not submit a principal or company as your client without authority to act.",
    icon: FileCheck2,
  },
  {
    eyebrow: "03 / DECLARE THE MONEY PATH",
    title: "Who pays matters.",
    body: "Declare the actual payer, source account, recipient, amount, currency and mission reference. If a third party pays, identify that payer, explain the relationship and reason, and provide the authority for the payment. Do not disguise, split or misdescribe payments.",
    rule: "A transfer receipt is evidence of a transaction, not proof of source of funds or payer ownership.",
    icon: Landmark,
  },
  {
    eyebrow: "04 / RESPECT THE INTEGRITY GATES",
    title: "A mission moves when its evidence is ready.",
    body: "15D Wings™ evaluates identity, commercial authority, payment evidence, AML/CTF, financial entitlement and flight assurance. A mission may be GO, CONDITIONAL, HOLD or NO_GO. A hold is a control, not a negotiation prompt.",
    rule: "Never promise activation, aircraft allocation or flight execution while a required gate is unresolved.",
    icon: ShieldCheck,
  },
  {
    eyebrow: "05 / KEEP FUNDS SEPARATE",
    title: "Client money is not broker earnings.",
    body: "Mission funds, operator settlements and your earned commission are separate financial positions. Only commissions confirmed in the broker ledger can be treated as broker earnings. Refund entitlement belongs to the verified entitled party, not automatically to the broker or passenger.",
    rule: "Use the designated collection and payout rails. Never route mission money through a personal account.",
    icon: Wallet,
  },
];

export default function BrokerProtocolGuide({ mode = "modal", onComplete }: Props) {
  const [step, setStep] = useState(0);
  const [acknowledged, setAcknowledged] = useState(false);
  const current = lessons[step];
  const Icon = current.icon;
  const isLast = step === lessons.length - 1;

  const content = (
    <div className={`w-full ${mode === "modal" ? "max-w-2xl max-h-[92vh] overflow-y-auto bg-white rounded-[28px] shadow-2xl" : "max-w-4xl mx-auto bg-white rounded-[28px] border border-slate-200 shadow-sm"}`}>
      <div className="px-6 sm:px-9 pt-7 sm:pt-9">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-[#1877F2]">
            <BookOpen className="w-4 h-4" />
            <span className="font-sync text-[9px] tracking-[0.2em] uppercase">15D Wings™ / School of Brokerage</span>
          </div>
          <span className="text-[11px] text-slate-500 font-lexend tabular-nums">{step + 1} of {lessons.length}</span>
        </div>
        <div className="flex gap-1.5 mt-5" aria-label="Lesson progress">
          {lessons.map((lesson, index) => (
            <div key={lesson.eyebrow} className={`h-1 flex-1 rounded-full ${index <= step ? "bg-[#1877F2]" : "bg-slate-200"}`} />
          ))}
        </div>
      </div>

      <div className="px-6 sm:px-9 py-8 sm:py-10 min-h-[310px]">
        <AnimatePresence mode="wait">
          <motion.div key={step} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
            <div className="w-12 h-12 rounded-2xl bg-[#1877F2]/[0.08] border border-[#1877F2]/15 flex items-center justify-center text-[#1877F2] mb-7">
              <Icon className="w-5 h-5" />
            </div>
            <p className="font-sync text-[9px] tracking-[0.18em] text-[#1877F2] mb-3">{current.eyebrow}</p>
            <h2 className="font-sync text-lg sm:text-xl uppercase leading-snug tracking-wide text-[#030507] max-w-xl">{current.title}</h2>
            <p className="font-lexend text-sm leading-7 text-slate-600 mt-5 max-w-2xl">{current.body}</p>
            <div className="mt-6 p-4 sm:p-5 rounded-2xl bg-slate-50 border-l-[3px] border-[#c5a059]">
              <p className="font-sync text-[9px] tracking-wider text-slate-500 mb-2">THE OPERATING RULE</p>
              <p className="font-lexend text-sm leading-6 text-slate-900">{current.rule}</p>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {isLast && (
        <label className="mx-6 sm:mx-9 mb-2 p-4 rounded-2xl border border-slate-200 flex items-start gap-3 cursor-pointer">
          <input type="checkbox" checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} className="mt-1 accent-[#1877F2]" />
          <span className="font-lexend text-xs leading-5 text-slate-600">I have reviewed these broker operating standards and understand that this tutorial does not replace mission-specific verification, contractual authority or regulatory requirements.</span>
        </label>
      )}

      <div className="px-6 sm:px-9 py-6 border-t border-slate-100 flex items-center justify-between gap-3">
        <button type="button" onClick={() => { setStep(Math.max(0, step - 1)); setAcknowledged(false); }} disabled={step === 0} className="inline-flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-lexend text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed">
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
        {!isLast ? (
          <button type="button" onClick={() => setStep(Math.min(lessons.length - 1, step + 1))} className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#1877F2] hover:bg-[#1266d2] text-white text-xs font-lexend font-medium">
            Continue <ArrowRight className="w-4 h-4" />
          </button>
        ) : (
          <button type="button" onClick={onComplete} disabled={!acknowledged} className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#030507] hover:bg-slate-800 text-white text-xs font-lexend font-medium disabled:opacity-35 disabled:cursor-not-allowed">
            <CheckCircle2 className="w-4 h-4" /> Enter broker workspace
          </button>
        )}
      </div>
    </div>
  );

  if (mode === "page") return <div className="py-4">{content}</div>;
  return <div className="fixed inset-0 z-[260] bg-[#030507]/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">{content}</div>;
}
