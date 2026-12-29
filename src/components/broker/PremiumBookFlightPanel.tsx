import React, { useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Clock3, Plane, RefreshCw, ShieldCheck, X } from "lucide-react";
import { brokerBookingApi, createMissionId, createSessionId, linkMissionToBroker, makeStandardManifest, toOffsetIso } from "../../lib/brokerBookingApi";
import type { ManifestInput } from "../../lib/bookingApi";
import { AircraftDiscoveryPanel } from "./AircraftDiscoveryPanel";
import BrokerWeatherIntelligence from "./BrokerWeatherIntelligence";

interface PremiumBookFlightPanelProps {
  onClose: () => void;
  onSuccess?: (requestId: string) => void;
  sessionVerified?: boolean;
  onLoginRequest?: () => void;
}

type BookingLane = "CHARTER" | "EXPERIENCE";
type Notice = { ok: boolean; text: string };

export const PremiumBookFlightPanel: React.FC<PremiumBookFlightPanelProps> = ({ onClose, onSuccess, sessionVerified = true, onLoginRequest }) => {
  const [lane, setLane] = useState<BookingLane>("CHARTER");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [from, setFrom] = useState("LOS");
  const [to, setTo] = useState("");
  const [departure, setDeparture] = useState("");
  const [returnDeparture, setReturnDeparture] = useState("");
  const [roundTrip, setRoundTrip] = useState(false);
  const [aircraftCategory, setAircraftCategory] = useState("LIGHT");
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);
  const [infants, setInfants] = useState(0);
  const [hasPets, setHasPets] = useState(false);
  const [petDetails, setPetDetails] = useState("");
  const [petWeightKg, setPetWeightKg] = useState("0");
  const [luggageInfo, setLuggageInfo] = useState("");
  const [quote, setQuote] = useState<any>(null);
  const [selectedOrigin, setSelectedOrigin] = useState<any>(null);
  const [selectedDestination, setSelectedDestination] = useState<any>(null);
  const [selectedAircraft, setSelectedAircraft] = useState<any>(null);
  const [quoteUsage, setQuoteUsage] = useState<any>({ used: 0, limit: 30, remaining: 30 });
  const [usageRefreshKey, setUsageRefreshKey] = useState(0);
  const [assessment, setAssessment] = useState<any>(null);
  const [commitResult, setCommitResult] = useState<any>(null);
  const [missionId, setMissionId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  const hoursToDeparture = useMemo(() => departure ? (new Date(departure).getTime() - Date.now()) / 3600000 : null, [departure]);
  const isUrgent = hoursToDeparture !== null && hoursToDeparture < 72;
  const canQuote = Boolean(name.trim() && email.includes("@") && phone.trim() && from.trim().length >= 3 && to.trim().length >= 3 && from.toUpperCase() !== to.toUpperCase() && selectedOrigin && selectedDestination && departure && Number.isFinite(new Date(departure).getTime()) && new Date(departure).getTime() > Date.now() && (!roundTrip || (returnDeparture && new Date(returnDeparture).getTime() > new Date(departure).getTime())));

  const manifest = (): ManifestInput => makeStandardManifest({
    adults: Math.max(1, adults), children: Math.max(0, children), infants: Math.max(0, infants),
    hasPets, petDetails, petWeightKg: Number(petWeightKg) || 0, luggageInfo,
  });

  const resetResults = () => { setQuote(null); setAssessment(null); setCommitResult(null); setMissionId(""); setSessionId(""); setNotice(null); };

  const handleQuote = async () => {
    if (!sessionVerified) { onLoginRequest?.(); return; }
    if (!canQuote) { setNotice({ ok: false, text: "Please complete the contact, route, passenger and departure details first." }); return; }
    setLoading(true); resetResults();
    try {
      const manifestData = manifest();
      if (isUrgent) {
        const id = createMissionId();
        // The access code is the mission reference. Charge one credit at issuance,
        // before any downstream urgent workflow can expose or persist the code.
        const currentUsage = await brokerBookingApi.aircraftUsage();
        if (Number(currentUsage.remaining ?? 0) <= 0) throw new Error("Your broker account has no mission-code credits remaining.");
        const issued = await brokerBookingApi.consumeMissionCode(id, { lane: "URGENT" });
        if (issued.usage) setQuoteUsage(issued.usage);
        setUsageRefreshKey(value => value + 1);
        const session = createSessionId();
        const departureIso = toOffsetIso(departure);
        const returnIso = roundTrip ? toOffsetIso(returnDeparture) : undefined;
        // Use the exact airport records selected from the AIRFIELDS Worker autocomplete.
        // This preserves authoritative name/city/country/lat/lon and avoids a second,
        // potentially divergent lookup against the urgent API's separate airport registry.
        const originAirport = selectedOrigin;
        const destinationAirport = selectedDestination;
        if (!originAirport || !destinationAirport) throw new Error("Choose both departure and destination airports from the airport search results.");
        const legs = [{
          from: String(originAirport.code).toUpperCase(),
          to: String(destinationAirport.code).toUpperCase(),
          departure_timestamptz: departureIso,
          ...(returnIso ? { return_timestamptz: returnIso } : {}),
          date: new Date(departure).toLocaleString(),
          time: departureIso.slice(11),
          fromFull: originAirport.name,
          toFull: destinationAirport.name,
          origin: originAirport,
          destination: destinationAirport,
        }];
        const estimate = await brokerBookingApi.urgentEstimate({ aircraftCategory, isRoundTrip: roundTrip, legs });
        const result = await brokerBookingApi.urgentSuitability({
          mission_id: id,
          executive: { name: name.trim(), email: email.trim(), phone: phone.trim() },
          aircraftCategory,
          legs,
          manifest: {
            adults: manifestData.adults, children: manifestData.children, infants: manifestData.infants,
            totalPax: manifestData.adults + manifestData.children + manifestData.infants,
            hasPets: manifestData.hasPets, petDetails: manifestData.petDetails || "None",
            petWeightKg: String(manifestData.petWeightKg ?? 0), luggageInfo: manifestData.luggageInfo || "Standard VIP Luggage",
            cateringPreference: "STANDARD", hazmatDeclaration: "NONE", medicalAssistance: "NO",
          },
        });
        await brokerBookingApi.saveUrgentSession(session, {
          mission_id: id,
          executive: { name: name.trim(), email: email.trim(), phone: phone.trim() },
          booking_state: { aircraftCategory, legs, manifest: manifestData, estimate },
          suitability_result: result,
          payment_status: "NOT_STARTED",
          event_type: "SUITABILITY_CHECKED",
          event_detail: { decision: result.decision || "UNKNOWN" },
        });
        setMissionId(id); setSessionId(session); setQuote(estimate); setAssessment(result);
        setNotice({ ok: result.decision === "GO", text: result.decision === "GO" ? "Good news: the route passed the first feasibility check. You can now commit the sourcing request." : result.summary || "The route needs a review. Read the reason below before proceeding." });
      } else {
        const result = await brokerBookingApi.aircraftEstimate({
          origin: selectedOrigin,
          destination: selectedDestination,
          departure_timestamptz: toOffsetIso(departure),
          passengers: manifestData.adults + manifestData.children + manifestData.infants,
          aircraft_category: aircraftCategory,
          ...(selectedAircraft?.id ? { aircraft_id: selectedAircraft.id } : {}),
          ...(selectedAircraft?.model ? { aircraft_model: selectedAircraft.model } : {}),
          trip_type: roundTrip ? "ROUND_TRIP" : "ONE_WAY",
        });
        setQuote(result);
        setQuoteUsage(result.usage || quoteUsage);
        setNotice({ ok: true, text: "Your preliminary aircraft estimate is ready. The final booking service will recheck the route and price when you submit." });
      }
    } catch (error: any) {
      setNotice({ ok: false, text: error?.message || "We could not check this flight. Please review the details and try again." });
    } finally { setLoading(false); }
  };

  const handleSubmit = async () => {
    if (!quote) return;
    setLoading(true); setNotice(null);
    try {
      if (isUrgent) {
        if (assessment?.decision !== "GO" || !assessment?.assessment_run_id || !missionId || !sessionId) {
          throw new Error("This urgent route has not passed the free feasibility check. It cannot move to the next step.");
        }
        const committed = await brokerBookingApi.urgentCommit({
          assessment_run_id: assessment.assessment_run_id,
          mission_id: missionId,
          executive: { name: name.trim(), email: email.trim(), phone: phone.trim() },
          settlement_rail: "BANK_TRANSFER",
        });
        setCommitResult(committed);
        await brokerBookingApi.saveUrgentSession(sessionId, {
          mission_id: missionId,
          sourcing_request_id: committed.sourcing_request_id,
          executive: { name: name.trim(), email: email.trim(), phone: phone.trim() },
          booking_state: { aircraftCategory, from, to, departure, roundTrip },
          suitability_result: assessment,
          payment_status: "AWAITING_PAYMENT",
          event_type: "SOURCING_REQUEST_COMMITTED",
          event_detail: { sourcing_request_id: committed.sourcing_request_id },
        });
        let linkText = "Mission link is waiting for the mission record to appear.";
        try {
          const linked = await linkMissionToBroker(missionId);
          linkText = linked.linked ? "The mission is now linked to your broker account." : linkText;
        } catch { /* Keep the accepted sourcing request visible; linking can be retried. */ }
        setNotice({ ok: true, text: `Sourcing request created. The USD 160 search fee is a payment request, not proof of settlement. ${linkText}` });
      } else {
        const payload = {
          name: name.trim(), email: email.trim(), phone: phone.trim(),
          aircraft: ({ LIGHT: "Light Jet", MID: "Midsize Jet", HEAVY: "Heavy Jet", ULTRA: "Ultra/Regional" } as Record<string,string>)[aircraftCategory] || aircraftCategory,
          trip_type: roundTrip ? "ROUND_TRIP" as const : "ONE_WAY" as const,
          manifest: manifest(),
          legs: [{ from: from.trim().toUpperCase(), to: to.trim().toUpperCase(), date: toOffsetIso(departure) }],
        };
        const currentUsage = await brokerBookingApi.aircraftUsage();
        if (Number(currentUsage.remaining ?? 0) <= 0) throw new Error("Your broker account has no mission-code credits remaining.");
        const result = await brokerBookingApi.dispatchStandard(payload);
        if (!result.ok || !result.request_id) throw new Error(result.message || result.error || "The booking request was not accepted.");
        // Charge only after the booking service has issued its official mission code.
        const issued = await brokerBookingApi.consumeMissionCode(result.request_id, { lane: "STANDARD" });
        if (issued.usage) setQuoteUsage(issued.usage);
        setUsageRefreshKey(value => value + 1);
        setMissionId(result.request_id);
        let linked = false;
        try {
          const linkResult = await linkMissionToBroker(result.request_id);
          linked = linkResult.linked === true;
        } catch { /* The accepted booking remains visible and can be linked again. */ }
        setCommitResult({ requestId: result.request_id, linkPending: !linked });
        setNotice({ ok: true, text: linked
          ? `Booking request ${result.request_id} was received and linked to your broker account.`
          : `Booking request ${result.request_id} was received. The mission record is still arriving; retry the broker link below.` });
        if (linked) onSuccess?.(result.request_id);
      }
    } catch (error: any) {
      setNotice({ ok: false, text: error?.message || "We could not submit this booking request." });
    } finally { setLoading(false); }
  };

  const handleConfirmPayment = async () => {
    if (!missionId || !sessionId) return;
    setLoading(true);
    try {
      const result = await brokerBookingApi.urgentConfirmPayment({ mission_id: missionId, session_id: sessionId });
      if (result.payment_verified === true) {
        await brokerBookingApi.saveUrgentSession(sessionId, { mission_id: missionId, payment_status: "VERIFIED", event_type: "PAYMENT_VERIFIED", event_detail: { pdf_unlocked: result.pdf_unlocked, email_released: result.email_released } });
        try { await linkMissionToBroker(missionId); } catch {}
        setNotice({ ok: true, text: "Payment was verified by the payment authority. The itinerary release status is shown below." });
        if (result.pdf_unlocked) onSuccess?.(missionId);
      } else {
        setNotice({ ok: false, text: "We have not received confirmation of payment yet. No itinerary has been released." });
      }
      setCommitResult((previous: any) => ({ ...previous, paymentCheck: result }));
    } catch (error: any) {
      setNotice({ ok: false, text: error?.message || "We could not check the payment status." });
    } finally { setLoading(false); }
  };

  const money = (value: unknown) => typeof value === "number" ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value) : "Awaiting estimate";

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/80 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[100dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-h-[94dvh] sm:rounded-3xl">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-slate-950 px-4 py-4 text-white sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-500/20 text-purple-300"><Plane className="h-5 w-5" /></div>
            <div className="min-w-0"><h2 className="truncate text-sm font-bold tracking-wide">15D WINGS™ BOOKING DESK</h2><p className="mt-0.5 text-[11px] text-slate-300">Prepare a flight request without leaving this app.</p></div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close booking" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"><X className="h-5 w-5" /></button>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button type="button" onClick={() => { setLane("CHARTER"); resetResults(); }} className={`rounded-2xl border p-3 text-left ${lane === "CHARTER" ? "border-purple-600 bg-purple-50" : "border-slate-200"}`}>
              <strong className="block text-sm text-slate-900">Charter a private flight</strong><span className="mt-1 block text-xs text-slate-600">Standard or urgent, based on the departure time.</span>
            </button>
            <button type="button" onClick={() => { setLane("EXPERIENCE"); resetResults(); }} className={`rounded-2xl border p-3 text-left ${lane === "EXPERIENCE" ? "border-purple-600 bg-purple-50" : "border-slate-200"}`}>
              <strong className="block text-sm text-slate-900">Experience flight</strong><span className="mt-1 block text-xs text-slate-600">Special flight experiences and packages.</span>
            </button>
          </div>

          {lane === "EXPERIENCE" ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950">
              <strong>Experience booking connection is not ready yet.</strong>
              <p className="mt-2 text-xs">The current Experience portal is separate, and its booking API contract has not yet been supplied. We will not send made-up API requests or put another iframe here. The Experience API needs to define product availability, pricing, booking, payment and mission-link callbacks before this option can accept bookings.</p>
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-purple-100 bg-purple-50/70 p-3">
                <div className="flex items-center gap-2 text-xs font-bold text-purple-950"><Clock3 className="h-4 w-4" /> {departure && Number.isFinite(hoursToDeparture) ? (isUrgent ? "URGENT BOOKING · LESS THAN 72 HOURS" : "STANDARD BOOKING · MORE THAN 72 HOURS") : "CHOOSE A DEPARTURE TIME"}</div>
                <p className="mt-1 text-xs leading-relaxed text-purple-900">The app selects the right booking service from the time between now and departure. Urgent requests must pass a free route check before a sourcing request can be created.</p>
              </div>

              <section className="space-y-3">
                <h3 className="text-sm font-bold text-slate-950">1. Who is travelling?</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="space-y-1"><span className="text-xs font-semibold text-slate-700">Client full name</span><input value={name} onChange={e => { setName(e.target.value); resetResults(); }} className="w-full rounded-xl border border-slate-200 px-3 py-3 text-base" placeholder="Full name" /></label>
                  <label className="space-y-1"><span className="text-xs font-semibold text-slate-700">Email address</span><input type="email" value={email} onChange={e => { setEmail(e.target.value); resetResults(); }} className="w-full rounded-xl border border-slate-200 px-3 py-3 text-base" placeholder="name@example.com" /></label>
                  <label className="space-y-1"><span className="text-xs font-semibold text-slate-700">Phone number</span><input value={phone} onChange={e => { setPhone(e.target.value); resetResults(); }} className="w-full rounded-xl border border-slate-200 px-3 py-3 text-base" placeholder="+234…" /></label>
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="text-sm font-bold text-slate-950">2. Where and when?</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  
                  
                  <label className="space-y-1"><span className="text-xs font-semibold text-slate-700">Departure date and time</span><input type="datetime-local" value={departure} onChange={e => { setDeparture(e.target.value); resetResults(); }} className="w-full min-w-0 rounded-xl border border-slate-200 px-3 py-3 text-base" /></label>
                  <label className="space-y-1"><span className="text-xs font-semibold text-slate-700">Return date and time (optional)</span><input type="datetime-local" value={returnDeparture} disabled={!roundTrip} onChange={e => { setReturnDeparture(e.target.value); resetResults(); }} className="w-full min-w-0 rounded-xl border border-slate-200 px-3 py-3 text-base disabled:bg-slate-100" /></label>
                </div>
                <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={roundTrip} onChange={e => { setRoundTrip(e.target.checked); resetResults(); }} className="h-4 w-4 accent-purple-600" /> This is a return flight</label>
              </section>

              <AircraftDiscoveryPanel category={aircraftCategory} onCategoryChange={value => { setAircraftCategory(value); resetResults(); }} from={from} to={to} onFromChange={value => { setFrom(value); resetResults(); }} onToChange={value => { setTo(value); resetResults(); }} onAirportChange={(origin, destination) => { setSelectedOrigin(origin); setSelectedDestination(destination); resetResults(); }} onAircraftChange={aircraft => { setSelectedAircraft(aircraft); resetResults(); }} onUsageChange={setQuoteUsage} usageRefreshKey={usageRefreshKey} />
              <BrokerWeatherIntelligence origin={selectedOrigin} destination={selectedDestination} departure={departure} />

              <section className="space-y-3">
                <h3 className="text-sm font-bold text-slate-950">3. How many people and what type of aircraft?</h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <label className="space-y-1"><span className="text-xs font-semibold text-slate-700">Adults</span><input type="number" min={1} max={50} value={adults} onChange={e => { setAdults(Number(e.target.value)); resetResults(); }} className="w-full rounded-xl border border-slate-200 px-3 py-3 text-base" /></label>
                  <label className="space-y-1"><span className="text-xs font-semibold text-slate-700">Children</span><input type="number" min={0} max={50} value={children} onChange={e => { setChildren(Number(e.target.value)); resetResults(); }} className="w-full rounded-xl border border-slate-200 px-3 py-3 text-base" /></label>
                  <label className="space-y-1"><span className="text-xs font-semibold text-slate-700">Infants</span><input type="number" min={0} max={50} value={infants} onChange={e => { setInfants(Number(e.target.value)); resetResults(); }} className="w-full rounded-xl border border-slate-200 px-3 py-3 text-base" /></label>
                  
                </div>
                <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={hasPets} onChange={e => { setHasPets(e.target.checked); resetResults(); }} className="h-4 w-4 accent-purple-600" /> Travelling with a pet</label>
                {hasPets && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input value={petDetails} onChange={e => setPetDetails(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-3 text-base" placeholder="Pet type and breed" /><input type="number" min={0} value={petWeightKg} onChange={e => setPetWeightKg(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-3 text-base" placeholder="Pet weight in kg" /></div>}
                <label className="block space-y-1"><span className="text-xs font-semibold text-slate-700">Luggage (optional)</span><input value={luggageInfo} onChange={e => setLuggageInfo(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-3 text-base" placeholder="For example: 4 suitcases" /></label>
              </section>

              <div className="flex flex-col gap-2 sm:flex-row">
                <button type="button" onClick={handleQuote} disabled={loading || !canQuote} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-purple-700 px-5 py-3.5 text-sm font-bold text-white hover:bg-purple-800 disabled:opacity-50 sm:w-auto">
                  {loading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />} Check route and price
                </button>
                <button type="button" onClick={onClose} className="w-full rounded-xl border border-slate-200 px-5 py-3.5 text-sm font-semibold text-slate-700 sm:w-auto">Close</button>
              </div>

              {quote && (
                <section className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                  <h3 className="text-sm font-bold text-slate-950">Your flight estimate</h3>
                  {isUrgent ? (
                    <>
                      <p className="text-sm text-slate-700">{assessment?.summary || "Urgent route assessment received."}</p>
                      <p className="text-xs text-slate-600">Decision: <strong>{assessment?.decision || "Pending"}</strong></p>
                      {Array.isArray(assessment?.reason_codes) && assessment.reason_codes.length > 0 && <ul className="list-disc space-y-1 pl-5 text-xs text-rose-800">{assessment.reason_codes.map((reason: string) => <li key={reason}>{reason.replace(/_/g, " ").toLowerCase()}</li>)}</ul>}
                      {assessment?.decision === "GO" && <p className="text-xs text-slate-600">This is a feasibility result, not a flight confirmation. The next step creates a sourcing request and a USD 160 search-fee payment intent.</p>}
                    </>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3"><div><span className="text-[11px] text-slate-500">Estimated from</span><strong className="block text-lg text-slate-950">{money(quote.estimate_lower)}</strong></div><div><span className="text-[11px] text-slate-500">Estimated up to</span><strong className="block text-lg text-slate-950">{money(quote.estimate_upper)}</strong></div></div>
                      <div className="grid grid-cols-3 gap-2 rounded-xl bg-white p-3 text-center"><div><strong className="block text-sm text-slate-900">{Number(quote.route?.distance_km || 0).toLocaleString()} km</strong><span className="text-[10px] text-slate-500">Great-circle distance</span></div><div><strong className="block text-sm text-slate-900">{quote.flight_hours || "—"} hrs</strong><span className="text-[10px] text-slate-500">Estimated flight time</span></div><div><strong className="block text-sm text-slate-900">{quote.technical_stops ?? "—"}</strong><span className="text-[10px] text-slate-500">Technical stops</span></div></div>
                      <p className="text-xs leading-relaxed text-slate-600">{quote.disclaimer || "This is a preliminary broker estimate, not an operator-confirmed flight price."}</p>
                      <p className="text-[10px] text-violet-700">Mission-code credits: {quoteUsage.used} of {quoteUsage.limit} used · {quoteUsage.remaining} remaining.</p>
                    </>
                  )}
                  {missionId && <p className="break-all text-[11px] text-slate-500">Mission reference: {missionId}</p>}
                  {!isUrgent && !commitResult && <button type="button" onClick={handleSubmit} disabled={loading} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 py-3.5 text-sm font-bold text-white hover:bg-purple-700 disabled:opacity-50">{loading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Plane className="h-4 w-4" />} Submit booking request</button>}
                  {!isUrgent && commitResult?.linkPending && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3"><p className="text-xs text-amber-900">Booking accepted: {commitResult.requestId}. The mission record is still arriving.</p><button type="button" onClick={async () => { setLoading(true); try { const linked = await linkMissionToBroker(commitResult.requestId); if (linked.linked) { setCommitResult((value: any) => ({ ...value, linkPending: false })); setNotice({ ok: true, text: "Mission linked to your broker account." }); onSuccess?.(commitResult.requestId); } else setNotice({ ok: false, text: "The mission record has not appeared yet. Retry shortly." }); } catch (error: any) { setNotice({ ok: false, text: error?.message || "Mission link is still pending." }); } finally { setLoading(false); } }} disabled={loading} className="mt-2 rounded-lg bg-amber-900 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Retry mission link</button></div>}
                  {isUrgent && assessment?.decision === "GO" && !commitResult && <button type="button" onClick={handleSubmit} disabled={loading} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 py-3.5 text-sm font-bold text-white hover:bg-purple-700 disabled:opacity-50">{loading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Plane className="h-4 w-4" />} Create sourcing request</button>}
                  {commitResult && <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3"><p className="text-xs font-semibold text-emerald-900">Sourcing request created. Reference: {commitResult.sourcing_request_id || missionId || commitResult.requestId}</p><p className="text-xs text-emerald-800">The search fee is a payment request, not proof of payment. Use the payment check only after the client has sent the fee.</p>{commitResult.linkPending && <button type="button" onClick={async () => { setLoading(true); try { const linked = await linkMissionToBroker(missionId); if (linked.linked) { setCommitResult((value: any) => ({ ...value, linkPending: false })); setNotice({ ok: true, text: "Mission successfully linked to your broker account." }); } else setNotice({ ok: false, text: "The mission record has not appeared yet. Please retry shortly." }); } catch (error: any) { setNotice({ ok: false, text: error?.message || "Mission link is still pending." }); } finally { setLoading(false); } }} disabled={loading} className="rounded-lg border border-emerald-700 px-4 py-2.5 text-xs font-bold text-emerald-900 disabled:opacity-50">Retry mission link</button>}<button type="button" onClick={handleConfirmPayment} disabled={loading} className="rounded-lg bg-emerald-800 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Check payment confirmation</button>{commitResult.paymentCheck && <p className="text-xs text-emerald-900">Payment verified: {String(commitResult.paymentCheck.payment_verified === true ? "Yes" : "Not yet")}</p>}</div>}
                </section>
              )}

              {notice && <div role="status" className={`flex items-start gap-2 rounded-xl p-3 text-xs leading-relaxed ${notice.ok ? "bg-emerald-50 text-emerald-900" : "bg-rose-50 text-rose-900"}`}>{notice.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}{notice.text}</div>}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
