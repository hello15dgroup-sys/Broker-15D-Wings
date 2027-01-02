import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  ArrowLeft, ArrowRight, BookOpen, CheckCircle2, ChevronRight,
  CirclePlay, ExternalLink, GraduationCap, RotateCcw, ShieldCheck,
  Target, Trophy
} from "lucide-react";

type Lesson = { title: string; body: string[]; guide?: string };
type Question = { prompt: string; options: string[]; answer: number; explanation: string };
type Module = {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  description: string;
  lessons: Lesson[];
  quiz: Question[];
};

const HELP = "https://help.15dwings.com.ng/brokers/";

const modules: Module[] = [
  {
    id: "foundations", number: "01", title: "Brokerage Foundations",
    subtitle: "Understand the business and the parties.",
    description: "Establish the professional foundations of private aviation brokerage and understand the responsibilities that sit around every mission.",
    lessons: [
      { title: "The broker's role", body: ["A broker identifies a client's travel requirement, establishes the commercial relationship, coordinates suitable options and supports the transaction through the agreed workflow.", "The broker does not become the aircraft operator simply by arranging a flight. Operational responsibilities remain with the licensed operator and its authorised personnel.", "Professional brokerage depends on accurate information, clear representation, traceable communications and respect for the authority of every party."], guide: "broker-roles-principal-passenger-payer" },
      { title: "One mission, different parties", body: ["The broker, principal, passenger, authorised representative, payer and refund beneficiary can be different people or organisations.", "A person may hold more than one role, but never assume that identity in one capacity proves authority or entitlement in another.", "Record each party's legal identity and actual capacity. This is the foundation for reliable commercial, payment and refund controls."], guide: "broker-roles-principal-passenger-payer" },
      { title: "Professional standards", body: ["Represent aircraft availability, operator status, pricing and mission readiness accurately. Never turn an estimate into a confirmed quote or a submitted request into a confirmed flight.", "Do not conceal material facts, misstate the payer, share account credentials or route mission funds through personal accounts.", "When evidence is incomplete or a mission is on hold, explain the next required action without promising an outcome."], guide: "quotes-proposals-and-commercial-protection" },
    ],
    quiz: [
      { prompt: "Does arranging a charter make the broker the aircraft operator?", options: ["Yes, automatically", "No. The licensed operator retains operational responsibility", "Only when the broker sourced the aircraft"], answer: 1, explanation: "Commercial coordination does not transfer the licensed operator's operational responsibilities." },
      { prompt: "Which statement about mission parties is correct?", options: ["The passenger is always the payer", "The broker is always the principal", "Each party's actual capacity must be recorded"], answer: 2, explanation: "Principal, passenger, payer, broker and refund beneficiary may be different parties." },
    ],
  },
  {
    id: "commercial", number: "02", title: "Commercial Intelligence",
    subtitle: "Build authority. Protect the relationship.",
    description: "Learn how to establish the broker–principal relationship, work with operators and present commercial offers responsibly.",
    lessons: [
      { title: "Engagement and mandate", body: ["A flight enquiry is not automatically a mandate. Establish who the principal is, what authority you hold and what work your engagement covers.", "Use the 15D Wings™ Broker–Principal Engagement Agreement where available, or submit an existing agreement for review. The existence of a document does not by itself prove that it is authentic or authorised.", "The principal's confirmation should be independently established. Material changes to the mission or commercial arrangement may require renewed confirmation."], guide: "broker-principal-engagement-and-mandate" },
      { title: "Operator network and suitability", body: ["An operator's registration identifies the organisation; it does not mean the operator is suitable for every aircraft, route or mission.", "ORM links operator identity and verified records. Eligibility is ongoing and depends on current documents, aircraft, crew, permits, maintenance and mission-specific requirements.", "Use current platform information and avoid describing an operator as cleared for a mission when the relevant evidence is unresolved."], guide: "operator-onboarding-and-orm" },
      { title: "Quotes and proposals", body: ["A preliminary estimate, an operator quote, a principal's acceptance and final flight confirmation are different stages.", "A proposal should clearly state currency, validity, inclusions, exclusions, schedule assumptions and conditions. Present broker fees separately from operator charges and platform fees.", "Use current mission-linked information and do not invent aircraft availability, tail assignment, permit status or operational guarantees."], guide: "quotes-proposals-and-commercial-protection" },
    ],
    quiz: [
      { prompt: "A broker uploads a signed engagement agreement. Is the principal relationship automatically verified?", options: ["Yes, the document is enough", "No. The document and signatory authority require assessment and independent confirmation", "Only if the broker is an organisation"], answer: 1, explanation: "A contract is evidence to assess; authority and independent principal confirmation still matter." },
      { prompt: "What does ORM establish?", options: ["Permanent permission for every mission", "Operator identity and relevant verified records that inform ongoing eligibility", "The Pilot in Command's decision"], answer: 1, explanation: "ORM is an identity and eligibility foundation, not universal mission permission." },
    ],
  },
  {
    id: "financial", number: "03", title: "Financial Integrity & Compliance",
    subtitle: "Know the money path. Protect entitlement.",
    description: "Understand payer declarations, transaction evidence, AML controls, commission separation and refund entitlement.",
    lessons: [
      { title: "Declare the real payer", body: ["The payer may be different from the principal, passenger or broker. Declare the actual payer, originating account or wallet, recipient, amount, currency, purpose and mission reference.", "Third-party payments are not automatically prohibited, but the payer, relationship, reason and authority must be disclosed and assessed.", "Never disguise the payer, split payments to avoid review or change a payment description to make records appear consistent."], guide: "payment-declarations-and-transaction-evidence" },
      { title: "Evidence and source of funds", body: ["Transaction evidence should show the material details needed to reconcile the transfer: payer or originating account where available, recipient, amount, currency, date and reference.", "A receipt or transaction hash can evidence a transaction event. It does not by itself prove account ownership, lawful source of funds or final settlement.", "Unrelated transactions and balances may be redacted where permitted, but the material transaction details must remain visible. Provide further evidence when requested through the authorised process."], guide: "payment-declarations-and-transaction-evidence" },
      { title: "Commissions and refund rights", body: ["Mission funds, operator settlement, platform charges, contingency reserves and broker commissions are separate financial positions.", "Treat commission as earnings only when the authorised ledger records the entitlement. Do not promise an unconfirmed settlement date.", "Refund entitlement is not automatically held by the passenger or broker. It must be established from verified identity, payment provenance and the applicable contract."], guide: "commissions-settlement-and-refund-entitlement" },
    ],
    quiz: [
      { prompt: "A transfer receipt proves the lawful source of funds. True or false?", options: ["True", "False. It helps evidence a transaction but does not by itself establish source of funds"], answer: 1, explanation: "Transaction evidence and source-of-funds assessment are separate controls." },
      { prompt: "Who is automatically entitled to receive a refund?", options: ["The broker", "The passenger", "No role automatically; entitlement must be verified"], answer: 2, explanation: "Refund rights depend on verified entitlement, payment provenance and contractual terms." },
    ],
  },
  {
    id: "mission", number: "04", title: "Mission Management & Flight Execution",
    subtitle: "Move the mission without skipping controls.",
    description: "Prepare mission information, manage urgent requests and understand the boundary between coordination and flight operations.",
    lessons: [
      { title: "Create a complete mission brief", body: ["Confirm principal authority and gather the route, schedule, passenger count, baggage and payload information, aircraft preferences and service requirements.", "Use accurate airport identifiers and local dates. Distinguish a preferred schedule from a fixed requirement.", "Update the authorised mission record when the route, date, passenger list, payer or principal instruction materially changes."], guide: "creating-and-managing-a-broker-mission" },
      { title: "Urgent missions", body: ["Requests with less than 72 hours before departure use the urgent workflow. Confirm the departure time and time zone before classifying the request.", "Urgent handling is a feasibility process. It does not promise aircraft allocation, dispatch release or departure.", "Complete information early helps the team assess feasibility. Urgency does not lower identity, payment, compliance or operational evidence standards."], guide: "urgent-mission-workflow" },
      { title: "Operator acceptance and PIC authority", body: ["15D Wings™ coordinates the commercial and mission journey. The licensed operator remains responsible for operational acceptance under its approvals and procedures.", "The Pilot in Command retains final authority over the safe conduct of the flight, including whether to accept, delay, divert or refuse a flight.", "Never describe a platform status as dispatch release or override a licensed dispatcher or PIC decision."], guide: "flight-execution-and-pic-authority" },
    ],
    quiz: [
      { prompt: "Does an urgent request bypass required mission-integrity checks?", options: ["Yes, because time is short", "No. Urgency changes coordination pace, not evidence standards", "Only for repeat clients"], answer: 1, explanation: "Urgency does not bypass identity, commercial, financial or operational controls." },
      { prompt: "Who has final authority over the safe conduct of the flight?", options: ["The broker", "15D Wings™ platform", "The Pilot in Command"], answer: 2, explanation: "The Pilot in Command retains final authority over the safe conduct of the flight." },
    ],
  },
  {
    id: "ground", number: "05", title: "Ground Intelligence & Welcome Protocol",
    subtitle: "Coordinate the ground experience.",
    description: "Understand how departure intelligence and arrival coordination support the mission.",
    lessons: [
      { title: "Ground Intelligence at departure", body: ["Ground Intelligence Officers support practical departure readiness through relevant airport context, coordination, passenger movement and local information.", "Their observations improve situational awareness and help reduce avoidable friction. Record who supplied an observation and whether it is confirmed or unverified.", "Ground intelligence does not replace identity verification, immigration clearance, airport security, operator acceptance or air traffic control."], guide: "ground-intelligence-and-welcome-protocol" },
      { title: "Welcome Protocol at arrival", body: ["The Welcome Protocol supports arrival-side coordination and destination handoff, within the service scope agreed for the mission.", "Local assistance and passenger coordination are distinct from immigration, customs, security and other official decisions.", "Communicate destination changes through the authorised mission channel and preserve the relevant event history."], guide: "ground-intelligence-and-welcome-protocol" },
      { title: "Escalation and evidence", body: ["Distinguish an observation, a reported update and a confirmed operational decision.", "If airport access, passenger movement, ground arrangements or destination conditions change, communicate promptly through the mission channel.", "Never present a local coordination update as an official clearance or a flight-safety decision."], guide: "ground-intelligence-and-welcome-protocol" },
    ],
    quiz: [
      { prompt: "Can GIO replace operator acceptance or PIC authority?", options: ["Yes", "No. GIO supports ground coordination only", "Only at domestic airports"], answer: 1, explanation: "Ground coordination is supplemental and does not replace aviation or regulatory authority." },
      { prompt: "How should an unverified local observation be recorded?", options: ["As a confirmed clearance", "As an attributed observation with its verification status", "It should be omitted"], answer: 1, explanation: "Record provenance and distinguish observations from confirmed decisions." },
    ],
  },
  {
    id: "platform", number: "06", title: "Mastering the 15D Wings™ Platform",
    subtitle: "Use the tools with confidence and discipline.",
    description: "Navigate broker workspace tools, team permissions, mission states and the platform's operating controls.",
    lessons: [
      { title: "Broker identity and organisation teams", body: ["An organisation account represents the brokerage. Each employee must use their own verified identity and act only within assigned permissions.", "Organisation administrators can manage team access and, where enabled, restrict mission creation to selected employees.", "Never share passwords or access codes, act under another employee's identity or bypass a team restriction."], guide: "organisation-teams-and-employee-permissions" },
      { title: "Mission Integrity states", body: ["GO, CONDITIONAL, HOLD and NO-GO describe the current decision for a particular controlled action. They are not guarantees of aircraft availability or flight execution.", "A hold requires the outstanding evidence or review to be resolved. A conditional state does not authorise bypassing its conditions.", "New payer details, beneficiary changes, expired evidence or material mission changes can require reassessment. Always rely on the current server-side status."], guide: "understanding-mission-integrity-statuses" },
      { title: "Use each workspace tool for its purpose", body: ["Use mission-linked workflows for booking, proposals, operator onboarding, communication and financial records. Keep evidence and instructions attached to the correct mission.", "Some features may be restricted by account role, verification status or operator eligibility. A visible tool does not override its server-side permission checks.", "When unsure, consult the Broker Help Centre or contact the authorised support channel rather than creating an informal workaround."], guide: "creating-and-managing-a-broker-mission" },
    ],
    quiz: [
      { prompt: "Does GO mean the flight is guaranteed to depart?", options: ["Yes", "No. It authorises a particular action under the current assessment, not flight execution", "Only for empty legs"], answer: 1, explanation: "Mission Integrity and operational flight go/no-go are separate." },
      { prompt: "Can an organisation employee use an administrator's login?", options: ["Yes, for convenience", "Only for urgent missions", "No. Each employee must use their own identity and assigned permissions"], answer: 2, explanation: "Individual identity and least-privilege access preserve accountability." },
    ],
  },
];

type Progress = Record<string, { completed: boolean; bestScore: number }>;

export default function BrokerSchool({ brokerId = "" }: { brokerId?: string }) {
  const storageKey = `15d_broker_school_learning_v1:${brokerId || "account"}`;
  const [progress, setProgress] = useState<Progress>({});
  const [progressLoaded, setProgressLoaded] = useState(false);
  const [activeModule, setActiveModule] = useState(0);
  const [activeLesson, setActiveLesson] = useState(0);
  const [showQuiz, setShowQuiz] = useState(false);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) setProgress(JSON.parse(saved) as Progress);
    } catch {
      setProgress({});
    } finally {
      setProgressLoaded(true);
    }
  }, [storageKey]);

  useEffect(() => {
    if (!progressLoaded) return;
    try { window.localStorage.setItem(storageKey, JSON.stringify(progress)); } catch { /* storage may be unavailable */ }
  }, [progress, progressLoaded, storageKey]);

  const current = modules[activeModule];
  const completedCount = modules.filter((item) => progress[item.id]?.completed).length;
  const lessonCount = modules.reduce((sum, item) => sum + item.lessons.length, 0);
  const overallProgress = Math.round((completedCount / modules.length) * 100);
  const score = useMemo(() => current.quiz.reduce((sum, q, index) => sum + (answers[index] === q.answer ? 1 : 0), 0), [answers, current]);
  const isLastLesson = activeLesson === current.lessons.length - 1;
  const allAnswered = current.quiz.every((_q, index) => answers[index] !== undefined);
  const moduleDone = Boolean(progress[current.id]?.completed);

  const selectModule = (index: number) => {
    setActiveModule(index);
    setActiveLesson(0);
    setShowQuiz(false);
    setAnswers({});
    setSubmitted(false);
  };
  const gradeQuiz = () => {
    setSubmitted(true);
    const nextScore = current.quiz.reduce((sum, q, index) => sum + (answers[index] === q.answer ? 1 : 0), 0);
    setProgress((old) => ({
      ...old,
      [current.id]: {
        completed: nextScore === current.quiz.length || Boolean(old[current.id]?.completed),
        bestScore: Math.max(old[current.id]?.bestScore || 0, nextScore),
      },
    }));
  };
  const resetProgress = () => {
    setProgress({});
    setActiveModule(0);
    setActiveLesson(0);
    setShowQuiz(false);
    setAnswers({});
    setSubmitted(false);
  };

  return (
    <div className="w-full max-w-7xl mx-auto space-y-5 pb-10">
      <section className="relative overflow-hidden rounded-2xl bg-[#262230] text-white border border-[#3b3448]">
        <div className="absolute inset-0 opacity-25 pointer-events-none" style={{ backgroundImage: "radial-gradient(rgba(255,255,255,.12) 1px, transparent 1px)", backgroundSize: "4px 4px" }} />
        <div className="absolute inset-0 opacity-30 pointer-events-none" style={{ backgroundImage: "linear-gradient(90deg,rgba(38,34,48,.96),rgba(38,34,48,.38)),url(https://raw.githubusercontent.com/hello15dgroup-sys/free-brokers/main/public/stills/broker-desk.webp)", backgroundPosition: "center", backgroundSize: "cover" }} />
        <div className="relative z-10 p-6 sm:p-9 lg:p-11">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-[#D4BEFF]">
              <GraduationCap className="w-4 h-4" />
              <span className="font-sync text-[9px] tracking-[.2em] uppercase">15D Wings™ / School of Brokerage</span>
            </div>
            <a href={HELP} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-xs text-white/85 hover:text-white border border-white/20 rounded-lg px-3 py-2">
              Broker Help Centre <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
          <div className="max-w-3xl pt-9">
            <p className="font-sync text-[9px] tracking-[.2em] text-[#D4BEFF]">THE BROKER LEARNING PROGRAMME</p>
            <h1 className="font-sync text-2xl sm:text-3xl lg:text-4xl uppercase leading-[1.35] tracking-wide mt-4">Knowledge is part of the operating system.</h1>
            <p className="font-lexend text-sm sm:text-base text-white/75 leading-7 mt-4 max-w-2xl">A structured programme for understanding the commercial, financial and operational responsibilities behind every 15D Wings™ mission.</p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-8 max-w-3xl">
            <div className="rounded-xl bg-white/[.08] border border-white/10 p-3"><p className="font-sync text-lg text-white">{modules.length}</p><p className="font-lexend text-[10px] text-white/65 mt-1">Learning modules</p></div>
            <div className="rounded-xl bg-white/[.08] border border-white/10 p-3"><p className="font-sync text-lg text-white">{lessonCount}</p><p className="font-lexend text-[10px] text-white/65 mt-1">Short lessons</p></div>
            <div className="rounded-xl bg-white/[.08] border border-white/10 p-3"><p className="font-sync text-lg text-white">{completedCount}/{modules.length}</p><p className="font-lexend text-[10px] text-white/65 mt-1">Modules completed</p></div>
            <div className="rounded-xl bg-white/[.08] border border-white/10 p-3"><p className="font-sync text-lg text-white">{overallProgress}%</p><p className="font-lexend text-[10px] text-white/65 mt-1">Learning progress</p></div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)] gap-5 items-start">
        <aside className="bg-white rounded-2xl border border-[#E6DCF8] shadow-sm overflow-hidden">
          <div className="p-5 border-b border-[#EFE8FE]">
            <p className="font-sync text-[9px] tracking-[.18em] text-[#6D0DF2]">CURRICULUM</p>
            <h2 className="font-sync text-sm uppercase text-[#110F18] mt-2">Learning tracks</h2>
            <div className="h-1.5 bg-[#F0EAFB] rounded-full overflow-hidden mt-4"><div className="h-full bg-[#7C00FF] rounded-full transition-all" style={{ width: `${overallProgress}%` }} /></div>
          </div>
          <div className="p-2">
            {modules.map((item, index) => {
              const active = activeModule === index;
              const done = Boolean(progress[item.id]?.completed);
              return (
                <button key={item.id} type="button" onClick={() => selectModule(index)} className={`w-full text-left p-3 rounded-xl flex items-start gap-3 transition-colors ${active ? "bg-[#F3ECFF] border border-[#DCC8FF]" : "hover:bg-slate-50 border border-transparent"}`}>
                  <span className={`font-sync text-[10px] mt-1 ${active ? "text-[#6D0DF2]" : "text-slate-400"}`}>{item.number}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-lexend text-xs font-semibold text-[#171321]">{item.title}</span>
                    <span className="block font-lexend text-[10px] text-slate-500 mt-1 leading-4">{item.subtitle}</span>
                  </span>
                  {done ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-1" /> : <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-1" />}
                </button>
              );
            })}
          </div>
          <div className="p-4 border-t border-[#EFE8FE]">
            <button type="button" onClick={resetProgress} className="inline-flex items-center gap-2 text-[10px] text-slate-500 hover:text-slate-800"><RotateCcw className="w-3 h-3" /> Reset learning progress</button>
          </div>
        </aside>

        <section className="bg-white rounded-2xl border border-[#E6DCF8] shadow-sm overflow-hidden">
          <div className="p-5 sm:p-7 border-b border-[#EFE8FE]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><p className="font-sync text-[9px] tracking-[.18em] text-[#6D0DF2]">MODULE {current.number} / 06</p><h2 className="font-sync text-lg sm:text-xl uppercase text-[#110F18] leading-relaxed mt-2">{current.title}</h2></div>
              {moduleDone && <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 px-3 py-1.5 text-[10px] font-semibold"><CheckCircle2 className="w-3.5 h-3.5" /> Completed</span>}
            </div>
            <p className="font-lexend text-xs sm:text-sm text-slate-600 mt-3 leading-6">{current.description}</p>
          </div>

          <div className="p-5 sm:p-7">
            {!showQuiz ? (
              <>
                <div className="flex items-center justify-between gap-3 mb-5">
                  <p className="font-sync text-[9px] tracking-[.16em] text-slate-500">LESSON {activeLesson + 1} OF {current.lessons.length}</p>
                  <div className="flex gap-1.5">{current.lessons.map((lesson, index) => <button key={lesson.title} type="button" aria-label={`Open lesson ${index + 1}`} onClick={() => setActiveLesson(index)} className={`h-1.5 w-8 rounded-full ${index === activeLesson ? "bg-[#7C00FF]" : "bg-[#E8E1F2]"}`} />)}</div>
                </div>
                <AnimatePresence mode="wait">
                  <motion.article key={`${current.id}-${activeLesson}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: .18 }}>
                    <div className="w-11 h-11 rounded-xl bg-[#F2EAFE] text-[#6D0DF2] flex items-center justify-center mb-5"><BookOpen className="w-5 h-5" /></div>
                    <h3 className="font-sync text-base sm:text-lg uppercase leading-relaxed text-[#110F18]">{current.lessons[activeLesson].title}</h3>
                    <div className="mt-5 space-y-4 max-w-3xl">{current.lessons[activeLesson].body.map((paragraph, index) => <p key={index} className="font-lexend text-sm text-slate-600 leading-7">{paragraph}</p>)}</div>
                    {current.lessons[activeLesson].guide && <a href={HELP + current.lessons[activeLesson].guide + "/"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 mt-6 text-xs font-semibold text-[#6D0DF2] hover:text-[#4e00a8]">Read the full operating guide <ExternalLink className="w-3.5 h-3.5" /></a>}
                  </motion.article>
                </AnimatePresence>
                <div className="mt-8 pt-5 border-t border-slate-100 flex items-center justify-between gap-3">
                  <button type="button" onClick={() => setActiveLesson(Math.max(0, activeLesson - 1))} disabled={activeLesson === 0} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs text-slate-600 hover:bg-slate-100 disabled:opacity-30"><ArrowLeft className="w-4 h-4" /> Previous</button>
                  {!isLastLesson ? <button type="button" onClick={() => setActiveLesson(Math.min(current.lessons.length - 1, activeLesson + 1))} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#7C00FF] hover:bg-[#6400D6] text-white text-xs font-semibold">Next lesson <ArrowRight className="w-4 h-4" /></button> : <button type="button" onClick={() => { setShowQuiz(true); setAnswers({}); setSubmitted(false); }} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#7C00FF] hover:bg-[#6400D6] text-white text-xs font-semibold">Take module quiz <Target className="w-4 h-4" /></button>}
                </div>
              </>
            ) : (
              <div>
                <div className="flex items-center gap-2 text-[#6D0DF2]"><Target className="w-4 h-4" /><p className="font-sync text-[9px] tracking-[.16em]">MODULE KNOWLEDGE CHECK</p></div>
                <h3 className="font-sync text-base uppercase text-[#110F18] mt-3">Test your understanding.</h3>
                <p className="font-lexend text-xs text-slate-500 mt-2">Answer each question. You need all answers correct to mark this module complete. You can retry as often as needed.</p>
                <div className="mt-6 space-y-6">{current.quiz.map((q, index) => (
                  <fieldset key={index} className="border-b border-slate-100 pb-5">
                    <legend className="font-lexend text-sm font-semibold text-slate-800 leading-6">{index + 1}. {q.prompt}</legend>
                    <div className="mt-3 grid gap-2">{q.options.map((option, optionIndex) => {
                      const selected = answers[index] === optionIndex;
                      const correct = submitted && optionIndex === q.answer;
                      const wrong = submitted && selected && optionIndex !== q.answer;
                      return <button key={option} type="button" disabled={submitted} onClick={() => setAnswers((old) => ({ ...old, [index]: optionIndex }))} className={`w-full text-left rounded-lg border px-3.5 py-3 text-xs font-lexend transition-colors ${correct ? "border-emerald-300 bg-emerald-50 text-emerald-800" : wrong ? "border-red-300 bg-red-50 text-red-700" : selected ? "border-[#7C00FF] bg-[#F5EEFF] text-[#38106D]" : "border-slate-200 hover:border-[#C7A8F5] text-slate-600"}`}>{option}</button>;
                    })}</div>
                    {submitted && <p className="font-lexend text-[11px] text-slate-500 mt-2">{q.explanation}</p>}
                  </fieldset>
                ))}</div>
                {submitted ? (
                  <div className="mt-6 rounded-xl border border-[#E6DCF8] bg-[#FAF8FF] p-4">
                    <div className="flex items-center gap-2">{score === current.quiz.length ? <Trophy className="w-5 h-5 text-emerald-600" /> : <ShieldCheck className="w-5 h-5 text-[#6D0DF2]" />}<p className="font-lexend text-sm font-semibold text-[#171321]">You scored {score} of {current.quiz.length}.</p></div>
                    <p className="font-lexend text-xs text-slate-600 mt-2">{score === current.quiz.length ? "Module completed. You can continue to another learning track." : "Review the explanations and retry the knowledge check."}</p>
                    <div className="flex flex-wrap gap-2 mt-4">
                      {score !== current.quiz.length && <button type="button" onClick={() => { setAnswers({}); setSubmitted(false); }} className="px-4 py-2 rounded-lg border border-[#DCC8FF] text-xs text-[#5A20A3]">Retry quiz</button>}
                      <button type="button" onClick={() => { const next = Math.min(modules.length - 1, activeModule + 1); selectModule(next); }} disabled={score !== current.quiz.length || activeModule === modules.length - 1} className="px-4 py-2 rounded-lg bg-[#7C00FF] text-white text-xs disabled:opacity-35">Next module <ArrowRight className="inline w-3.5 h-3.5 ml-1" /></button>
                      <button type="button" onClick={() => { setShowQuiz(false); setActiveLesson(0); }} className="px-4 py-2 rounded-lg text-xs text-slate-600 hover:bg-slate-100">Back to lessons</button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3 mt-6">
                    <button type="button" onClick={() => setShowQuiz(false)} className="text-xs text-slate-500 hover:text-slate-800">Back to lessons</button>
                    <button type="button" disabled={!allAnswered} onClick={gradeQuiz} className="px-5 py-2.5 rounded-lg bg-[#7C00FF] text-white text-xs font-semibold disabled:opacity-35">Submit answers</button>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex items-start gap-3">
        <ShieldCheck className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
        <div><p className="font-lexend text-xs font-semibold text-amber-900">Learning progress is saved in this browser.</p><p className="font-lexend text-[11px] leading-5 text-amber-800 mt-1">This first release is a learning aid, not an official certification or eligibility decision. Quiz results are not yet submitted to the server and do not change OII, mission readiness, account permissions or Mission Integrity decisions.</p></div>
      </div>
    </div>
  );
}
