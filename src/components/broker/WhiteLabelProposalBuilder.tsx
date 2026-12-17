import { supabase } from '../../lib/supabase';
import { ShieldAlert, Lock } from 'lucide-react';
import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FileText, Share2, Download, CheckCircle, Copy, QrCode, Sliders, ShieldCheck, X, Image as ImageIcon, Type, Sparkles } from 'lucide-react';
import { formatCurrency, copyToClipboard } from '../../lib/utils';

export interface GoogleFontSpec {
  name: string;
  family: string;
  category: 'Modern' | 'Serif' | 'Luxury' | 'Display' | 'Mono';
}

export const GOOGLE_FONTS: GoogleFontSpec[] = [
  { name: 'Plus Jakarta Sans', family: 'Plus Jakarta Sans, sans-serif', category: 'Modern' },
  { name: 'Playfair Display', family: 'Playfair Display, serif', category: 'Luxury' },
  { name: 'Montserrat', family: 'Montserrat, sans-serif', category: 'Modern' },
  { name: 'Cinzel', family: 'Cinzel, serif', category: 'Luxury' },
  { name: 'Syne', family: 'Syne, sans-serif', category: 'Display' },
  { name: 'Cormorant Garamond', family: 'Cormorant Garamond, serif', category: 'Luxury' },
  { name: 'Bodoni Moda', family: 'Bodoni Moda, serif', category: 'Luxury' },
  { name: 'Marcellus', family: 'Marcellus, serif', category: 'Luxury' },
  { name: 'Italiana', family: 'Italiana, serif', category: 'Luxury' },
  { name: 'Tenor Sans', family: 'Tenor Sans, sans-serif', category: 'Modern' },
  { name: 'Lora', family: 'Lora, serif', category: 'Serif' },
  { name: 'Space Grotesk', family: 'Space Grotesk, sans-serif', category: 'Modern' },
];

interface WhiteLabelProposalBuilderProps {
  missionId?: string;
  originCode?: string;
  destCode?: string;
  aircraftName?: string;
  baselineWholesaleCostUsd?: number;
  isVerified?: boolean;
  onProposalGenerated?: (proposal: {
    agencyName: string;
    markupPercent: number;
    brokerProfitUsd: number;
    totalClientPriceUsd: number;
    proposalLink: string;
    fontFamily: string;
    logoUrl?: string;
  }) => void;
}

export const WhiteLabelProposalBuilder: React.FC<WhiteLabelProposalBuilderProps> = ({
  missionId = '15D-892',
  originCode = 'LOS',
  destCode = 'ABV',
  aircraftName = 'Midsize Jet (Hawker 900XP)',
  baselineWholesaleCostUsd = 16250,
  isVerified,
  onProposalGenerated
}) => {
  const [isBackendVerified, setIsBackendVerified] = useState<boolean | null>(isVerified !== undefined ? isVerified : null);

  useEffect(() => {
    if (isVerified !== undefined) {
      setIsBackendVerified(isVerified);
      return;
    }
    async function checkVerification() {
      try {
        const { data: user } = await supabase.auth.getUser();
        if (!user?.user) {
          setIsBackendVerified(false);
          return;
        }
        const { data: broker } = await supabase
          .from('brokers')
          .select('id, is_verified')
          .eq('auth_user_id', user.user.id)
          .maybeSingle();

        if (broker?.is_verified) {
          setIsBackendVerified(true);
          return;
        }

        if (broker?.id) {
          const { data: operators } = await supabase
            .from('operators')
            .select('id, is_verified')
            .eq('onboarded_by_broker_id', broker.id);

          if (operators && operators.length > 0 && operators.some(o => o.is_verified)) {
            setIsBackendVerified(true);
            return;
          }
        }
        setIsBackendVerified(false);
      } catch (e) {
        console.error('Error verifying broker in ProposalBuilder:', e);
        setIsBackendVerified(false);
      }
    }
    checkVerification();
  }, [isVerified]);
  const [agencyName, setAgencyName] = useState('Vanguard Executive Aviation');
  const [markupPercent, setMarkupPercent] = useState<number>(15);
  const [selectedFont, setSelectedFont] = useState<string>('Plus Jakarta Sans');
  const [customLogoUrl, setCustomLogoUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [savingPricing, setSavingPricing] = useState(false);
  const [pricingError, setPricingError] = useState("");
  const [pricingSnapshotId, setPricingSnapshotId] = useState<string | null>(null);
  const [savedPricing, setSavedPricing] = useState<{ base_cost: number; markup_amount: number; platform_fee: number; client_total: number } | null>(null);
  const [stablecoinRoutes, setStablecoinRoutes] = useState<Array<{ currency: string; asset_name: string; network: string; provider: string }>>([]);
  const [selectedStablecoinRoute, setSelectedStablecoinRoute] = useState("");
  const [creatingPaymentInstruction, setCreatingPaymentInstruction] = useState(false);
  const [paymentInstruction, setPaymentInstruction] = useState<{ id: string; payment_address?: string | null; expected_amount: number; expected_currency_code: string; instruction_status: string; expires_at: string; destination_tag?: string | null } | null>(null);
  const [paymentInstructionError, setPaymentInstructionError] = useState("");
  const [bankCollectionDestinations, setBankCollectionDestinations] = useState<Array<{ id: string; bank_name?: string; display_name?: string; masked_identifier: string; currency_code: string }>>([]);
  const [selectedBankDestination, setSelectedBankDestination] = useState("");
  const [creatingBankInstruction, setCreatingBankInstruction] = useState(false);
  const [bankPaymentInstruction, setBankPaymentInstruction] = useState<any>(null);
  const [bankInstructionError, setBankInstructionError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setPricingSnapshotId(null);
    setSavedPricing(null);
    setBankPaymentInstruction(null);
    setPaymentInstruction(null);
    setBankCollectionDestinations([]);
    setSelectedBankDestination("");
    setStablecoinRoutes([]);
    setSelectedStablecoinRoute("");
    const restoreMissionFinance = async () => {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData.session?.access_token;
        if (!token) return;
        const headers = { Authorization: `Bearer ${token}` };
        const [pricingResponse, routesResponse] = await Promise.all([
          fetch(`/api/broker/finance/mission-pricing?mission_id=${encodeURIComponent(missionId)}`, { headers, cache: "no-store" }),
          fetch("/api/broker/finance/eligible-stablecoin-routes", { headers, cache: "no-store" }),
        ]);
        const pricingPayload = await pricingResponse.json().catch(() => ({}));
        const routesPayload = await routesResponse.json().catch(() => ({}));
        if (cancelled) return;
        if (routesResponse.ok && routesPayload.success && Array.isArray(routesPayload.data)) {
          setStablecoinRoutes(routesPayload.data);
        }
        if (!pricingResponse.ok || !pricingPayload.success || !pricingPayload.data) return;
        const restored = pricingPayload.data;
        const snapshot = restored.pricing_snapshot;
        setPricingSnapshotId(snapshot.id);
        setMarkupPercent(Number(snapshot.markup_percentage));
        setSavedPricing({
          base_cost: Number(snapshot.base_cost), markup_amount: Number(snapshot.markup_amount),
          platform_fee: Number(snapshot.platform_fee), client_total: Number(snapshot.client_total),
        });
        setBankCollectionDestinations(restored.verified_usd_collection_destinations || []);
        if (restored.verified_usd_collection_destinations?.length) {
          setSelectedBankDestination(restored.verified_usd_collection_destinations[0].id);
        }
        if (restored.bank_payment_instruction) setBankPaymentInstruction(restored.bank_payment_instruction);
        if (restored.stablecoin_payment_instruction) {
          setPaymentInstruction(restored.stablecoin_payment_instruction);
          if (restored.stablecoin_payment_instruction.network_code) {
            setSelectedStablecoinRoute(`${restored.stablecoin_payment_instruction.expected_currency_code}:${restored.stablecoin_payment_instruction.network_code}`);
          }
        }
      } catch (error) {
        if (!cancelled) setPricingError(error instanceof Error ? error.message : "Could not restore mission payment details.");
      }
    };
    void restoreMissionFinance();
    return () => { cancelled = true; };
  }, [missionId]);

  const brokerProfitUsd = savedPricing?.markup_amount ?? Math.round((baselineWholesaleCostUsd * markupPercent) / 100);
  const totalClientPriceUsd = savedPricing?.client_total ?? baselineWholesaleCostUsd + brokerProfitUsd;
  const activeBankInstruction = Boolean(bankPaymentInstruction?.instruction_status === "ACTIVE" && Date.parse(bankPaymentInstruction?.expires_at || "") > Date.now());
  const activeCryptoInstruction = Boolean(paymentInstruction?.instruction_status === "ACTIVE" && paymentInstruction?.payment_address && Date.parse(paymentInstruction?.expires_at || "") > Date.now());

  const fontSpec = GOOGLE_FONTS.find(f => f.name === selectedFont) || GOOGLE_FONTS[0];

  // Dynamically load selected Google Font in head
  useEffect(() => {
    const fontQuery = selectedFont.replace(/ /g, '+');
    const linkId = 'google-font-proposal-dynamic';
    let link = document.getElementById(linkId) as HTMLLinkElement;
    if (!link) {
      link = document.createElement('link');
      link.id = linkId;
      link.rel = 'stylesheet';
      document.head.appendChild(link);
    }
    link.href = `https://fonts.googleapis.com/css2?family=${fontQuery}:wght@300;400;600;700;800&display=swap`;
  }, [selectedFont]);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          setCustomLogoUrl(event.target.result as string);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const baseOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const proposalLink = `${baseOrigin}/verify/${missionId}?concierge=${encodeURIComponent(agencyName)}`;

  const handleCopyLink = async () => {
    await copyToClipboard(proposalLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  const handleGenerate = async () => {
    setSavingPricing(true);
    setPricingError("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Your broker session has expired. Sign in again.");

      const response = await fetch("/api/broker/finance/pricing-snapshot", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ mission_id: missionId, markup_percentage: markupPercent, base_cost_displayed: baselineWholesaleCostUsd }),
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.success || !payload.data?.id) {
        throw new Error(payload.message || payload.error || "The broker's price could not be recorded against the verified mission quote.");
      }

      const saved = payload.data;
      setPricingSnapshotId(saved.id);
      setBankPaymentInstruction(null);
      setPaymentInstruction(null);
      setSavedPricing({ base_cost: Number(saved.base_cost), markup_amount: Number(saved.markup_amount), platform_fee: Number(saved.platform_fee), client_total: Number(saved.client_total) });
      const routesResponse = await fetch("/api/broker/finance/eligible-stablecoin-routes", {
        headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
      });
      const routesPayload = await routesResponse.json().catch(() => ({}));
      if (routesResponse.ok && routesPayload.success && Array.isArray(routesPayload.data)) {
        setStablecoinRoutes(routesPayload.data);
        if (routesPayload.data.length) setSelectedStablecoinRoute(`${routesPayload.data[0].currency}:${routesPayload.data[0].network}`);
      }
      const financeResponse = await fetch("/api/broker/finance/summary", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      const financePayload = await financeResponse.json().catch(() => ({}));
      if (financeResponse.ok && financePayload.success) {
        const eligibleBanks = (financePayload.data?.collection_destinations || []).filter((d: any) => d.verification_status === "VERIFIED" && d.currency_code === "USD");
        setBankCollectionDestinations(eligibleBanks);
        if (eligibleBanks.length) setSelectedBankDestination(eligibleBanks[0].id);
      }
      if (onProposalGenerated) {
        onProposalGenerated({
          agencyName,
          markupPercent: Number(saved.markup_percentage),
          brokerProfitUsd: Number(saved.markup_amount),
          totalClientPriceUsd: Number(saved.client_total),
          proposalLink,
          fontFamily: fontSpec.family,
          logoUrl: customLogoUrl
        });
      }
    } catch (error) {
      setPricingError(error instanceof Error ? error.message : "Could not record this broker price.");
    } finally {
      setSavingPricing(false);
    }
  };


  const handleCreateStablecoinInstruction = async () => {
    if (!pricingSnapshotId || !selectedStablecoinRoute) return;
    setCreatingPaymentInstruction(true);
    setPaymentInstructionError("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Your broker session has expired. Sign in again.");
      const [currency, network] = selectedStablecoinRoute.split(":");
      const response = await fetch("/api/broker/finance/stablecoin-address", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ mission_id: missionId, pricing_snapshot_id: pricingSnapshotId, currency, network }),
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.success || !payload.data?.id) {
        throw new Error(payload.message || payload.error || "A stablecoin payment instruction could not be created.");
      }
      setPaymentInstruction(payload.data);
    } catch (error) {
      setPaymentInstructionError(error instanceof Error ? error.message : "Could not create the payment instruction.");
    } finally {
      setCreatingPaymentInstruction(false);
    }
  };



  const handleRefreshStablecoinInstruction = async () => {
    if (!pricingSnapshotId || !selectedStablecoinRoute) return;
    setCreatingPaymentInstruction(true);
    setPaymentInstructionError("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Your broker session has expired. Sign in again.");
      const [currency, network] = selectedStablecoinRoute.split(":");
      const query = new URLSearchParams({ mission_id: missionId, pricing_snapshot_id: pricingSnapshotId, currency, network });
      const response = await fetch(`/api/broker/finance/stablecoin-instruction?${query.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.success || !payload.data?.id) {
        throw new Error(payload.message || payload.error || "The mission payment instruction could not be found.");
      }
      setPaymentInstruction(payload.data);
    } catch (error) {
      setPaymentInstructionError(error instanceof Error ? error.message : "Could not refresh the payment address.");
    } finally {
      setCreatingPaymentInstruction(false);
    }
  };

  const handleCreateBankInstruction = async () => {
    if (!pricingSnapshotId || !selectedBankDestination) return;
    setCreatingBankInstruction(true);
    setBankInstructionError("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Your broker session has expired. Sign in again.");
      const response = await fetch("/api/broker/finance/mission-bank-instruction", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ mission_id: missionId, pricing_snapshot_id: pricingSnapshotId, collection_destination_id: selectedBankDestination }),
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.success || !payload.data?.payment_reference) {
        throw new Error(payload.message || payload.error || "A bank payment instruction could not be created.");
      }
      setBankPaymentInstruction(payload.data);
    } catch (error) {
      setBankInstructionError(error instanceof Error ? error.message : "Could not create the bank payment instruction.");
    } finally {
      setCreatingBankInstruction(false);
    }
  };

  if (isBackendVerified === false) {
    return (
      <div className="max-w-2xl mx-auto my-8 p-8 md:p-12 rounded-[2.5rem] border border-amber-200 bg-white/95 shadow-2xl text-center space-y-6">
        <div className="w-16 h-16 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto text-amber-600 shadow-inner">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-sync font-bold tracking-widest uppercase inline-flex items-center gap-1.5">
            <Lock className="w-3 h-3 text-amber-700" /> Charlatan Protection Active • Clearance Required
          </span>
          <h3 className="font-space font-bold text-xl md:text-2xl text-gray-900 uppercase tracking-tight">
            Proposal Designer Restricted
          </h3>
          <p className="font-lexend text-xs md:text-sm text-gray-700 leading-relaxed max-w-lg mx-auto">
            This tool is strictly locked. No pricing proposals can be generated or downloaded without verified broker clearance from the 15D Wings compliance registry.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 rounded-[2rem] border border-purple-200 glass-vip shadow-2xl relative overflow-hidden bg-white/80">
      <div className="absolute top-0 right-0 w-64 h-64 bg-purple-100 blur-3xl pointer-events-none rounded-full opacity-50" />
      
      {/* Concierge Image Card */}
      <div className="w-full h-48 md:h-64 rounded-3xl overflow-hidden mb-8 relative border border-purple-100 shadow-sm">
        <img 
          src="/src/assets/images/luxury_concierge_card_1787553910396.jpg" 
          alt="Luxury Concierge Lifestyle" 
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-white/90 via-white/20 to-transparent" />
        <div className="absolute bottom-6 left-6 max-w-sm">
          <h4 className="font-space font-bold text-gray-900 text-2xl lowercase tracking-tight">white-label studio</h4>
          <p className="font-space text-gray-800 text-sm lowercase mt-1">craft beautiful proposals with custom branding.</p>
        </div>
      </div>

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-purple-200">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-purple-600 animate-pulse" />
            <span className="font-space lowercase text-[9px] text-purple-600 tracking-[0.25em] font-bold lowercase">
              MODULE 2 — WHITE-LABEL PROPOSAL DESIGNER
            </span>
          </div>
          <h3 className="font-space lowercase text-lg md:text-xl font-bold tracking-wider text-gray-900 lowercase">
            Custom VIP Proposal Designer
          </h3>
          <p className="text-xs text-gray-600 font-light">
            Design custom proposal documents with 20 Google Fonts & uploaded broker agency logo.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-full bg-purple-100 border border-purple-500/20 text-purple-600 text-[9px] font-mono tracking-wider lowercase font-semibold flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-purple-600" /> Blind Supply Chain Disguise
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 py-6">
        {/* Left Column: Branding, Logo & 20 Google Fonts */}
        <div className="space-y-5">
          {/* Agency Name */}
          <div className="space-y-2">
            <label className="font-space lowercase text-[9px] text-gray-600 tracking-widest lowercase block">
              YOUR AGENCY / BRAND NAME
            </label>
            <input
              type="text"
              value={agencyName}
              onChange={(e) => setAgencyName(e.target.value)}
              placeholder="e.g. Executive Air Charter Ltd"
              className="w-full bg-white/80 backdrop-blur-md border border-purple-200 rounded-2xl px-4 py-3.5 text-sm font-lexend text-gray-900 focus:border-purple-500 outline-none transition-all placeholder:text-gray-600"
            />
          </div>

          {/* Logo Upload */}
          <div className="space-y-2">
            <label className="font-space lowercase text-[9px] text-gray-600 tracking-widest lowercase block flex items-center gap-1">
              <ImageIcon className="w-3.5 h-3.5 text-purple-600" /> AGENCY LOGO UPLOAD
            </label>
            <div className="flex items-center gap-3">
              {customLogoUrl ? (
                <div className="w-14 h-14 rounded-2xl bg-purple-100 border border-purple-300 p-1 flex items-center justify-center relative overflow-hidden shrink-0">
                  <img src={customLogoUrl} alt="Agency Logo" className="max-w-full max-h-full object-contain" />
                  <button
                    onClick={() => setCustomLogoUrl('')}
                    className="absolute top-0 right-0 bg-red-600 text-gray-900 p-0.5 text-[8px] rounded-bl"
                  >
                    ×
                  </button>
                </div>
              ) : (
                <div className="w-14 h-14 rounded-2xl bg-purple-50 border border-dashed border-purple-300 flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5 text-gray-500" />
                </div>
              )}
              <div className="flex-1 space-y-1">
                <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-purple-100 hover:bg-white/15 border border-purple-200 text-gray-900 text-xs font-mono font-medium transition-all">
                  <span>{customLogoUrl ? 'Change Logo Image' : 'Upload Agency Logo (PNG/JPG)'}</span>
                  <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                </label>
                <p className="text-[10px] text-gray-500 font-mono">Will be rendered at top of proposal document</p>
              </div>
            </div>
          </div>

          {/* 20 Google Fonts Selector */}
          <div className="space-y-2">
            <label className="font-space lowercase text-[9px] text-gray-600 tracking-widest lowercase block flex items-center justify-between">
              <span className="flex items-center gap-1">
                <Type className="w-3.5 h-3.5 text-purple-600" /> PROPOSAL TYPOGRAPHY (20 GOOGLE FONTS)
              </span>
              <span className="text-purple-600 font-mono font-bold text-[10px]">{selectedFont}</span>
            </label>

            <div className="relative">
              <select
                value={selectedFont}
                onChange={(e) => setSelectedFont(e.target.value)}
                className="w-full bg-white/80 backdrop-blur-md border border-purple-200 rounded-2xl px-4 py-3.5 text-xs text-gray-900 font-mono focus:border-purple-500 outline-none transition-all cursor-pointer"
              >
                {GOOGLE_FONTS.map((f, i) => (
                  <option key={f.name} value={f.name}>
                    {i + 1}. {f.name} ({f.category})
                  </option>
                ))}
              </select>
            </div>

            {/* Live Font Preview Box */}
            <div
              className="p-3.5 rounded-xl bg-white/80 backdrop-blur-md border border-purple-200 text-xs text-gray-700"
              style={{ fontFamily: fontSpec.family }}
            >
              Preview: &quot;{agencyName || 'Your Agency'} — Executive Flight Proposal ({originCode} → {destCode})&quot;
            </div>
          </div>

          {/* Broker Markup Slider */}
          <div className="space-y-3 bg-white/80 backdrop-blur-md p-5 rounded-2xl border border-purple-200">
            <div className="flex justify-between items-center">
              <label className="font-space lowercase text-[9px] text-gray-600 tracking-widest lowercase block flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-purple-600" /> BROKER MARKUP (%)
              </label>
              <span className="text-sm font-mono font-bold text-purple-600">
                +{markupPercent}%
              </span>
            </div>

            <input
              type="range"
              min="0"
              max="50"
              step="1"
              value={markupPercent}
              onChange={(e) => { setMarkupPercent(Number(e.target.value)); setPricingSnapshotId(null); setSavedPricing(null); setBankPaymentInstruction(null); setPaymentInstruction(null); }}
              className="w-full accent-fbblue cursor-pointer h-2 bg-purple-100 rounded-lg appearance-none"
            />

            <div className="flex justify-between text-[10px] text-gray-500 font-mono">
              <span>0% (Wholesale)</span>
              <span>15% (Standard)</span>
              <span>50% (Max)</span>
            </div>
          </div>
        </div>

        {/* Right Column: Pricing Breakdown & Generate Button */}
        <div className="space-y-4 bg-white/80 backdrop-blur-md p-6 rounded-2xl border border-purple-200 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex justify-between items-center text-xs text-gray-600 pb-2 border-b border-purple-200">
              <span>Baseline Wholesale Aircraft Cost:</span>
              <span className="font-mono text-gray-900">
                ${baselineWholesaleCostUsd.toLocaleString()}
              </span>
            </div>

            <div className="flex justify-between items-center text-xs text-purple-600 py-1">
              <span>Your Broker Earnings (+{markupPercent}%):</span>
              <span className="font-mono font-bold">
                +${brokerProfitUsd.toLocaleString()}
              </span>
            </div>

            {savedPricing && savedPricing.platform_fee > 0 && <div className="flex justify-between items-center text-xs text-slate-600"><span>15D platform fee:</span><span className="font-mono">${savedPricing.platform_fee.toLocaleString()}</span></div>}
            <div className="flex justify-between items-center pt-3 border-t border-purple-200">
              <span className="font-lexend text-xs font-bold text-gray-900 tracking-wider">
                END-CLIENT QUOTE TOTAL:
              </span>
              <span className="text-2xl font-mono font-bold text-purple-600">
                ${totalClientPriceUsd.toLocaleString()}
              </span>
            </div>
            

          </div>


          {pricingSnapshotId && (
            <>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div>
              <p className="font-lexend text-xs font-semibold text-slate-900">Bank transfer instruction</p>
              <p className="font-lexend text-[10px] leading-5 text-slate-500 mt-1">Only a verified USD collection account can be attached to this USD quote. NGN conversion will remain unavailable until the live FX quote contract is connected.</p>
            </div>
            {bankCollectionDestinations.length ? (
              <>
                <select value={selectedBankDestination} onChange={(e) => { setSelectedBankDestination(e.target.value); setBankPaymentInstruction(null); }} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-lexend text-slate-800">
                  {bankCollectionDestinations.map((d) => <option key={d.id} value={d.id}>{d.bank_name || "Bank"} · {d.masked_identifier} · {d.currency_code}</option>)}
                </select>
                <button type="button" onClick={handleCreateBankInstruction} disabled={creatingBankInstruction || Boolean(bankPaymentInstruction)} className="w-full rounded-lg bg-[#030507] text-white px-4 py-2.5 text-xs font-lexend disabled:opacity-50">
                  {creatingBankInstruction ? "Creating bank instruction…" : bankPaymentInstruction ? "Bank instruction created" : "Create bank payment reference"}
                </button>
              </>
            ) : (
              <p className="font-lexend text-[11px] leading-5 text-amber-800">No verified USD collection bank account is available for this broker. Register an account in Broker Wallet and complete verification first.</p>
            )}
            {bankInstructionError && <p className="font-lexend text-[11px] text-red-700">{bankInstructionError}</p>}
            {bankPaymentInstruction && (
              <div className="rounded-lg bg-white border border-slate-200 p-3">
                <p className="font-lexend text-[10px] uppercase tracking-wider text-slate-500">Transfer amount</p>
                <p className="font-lexend text-lg font-semibold text-slate-900 mt-1">{bankPaymentInstruction.expected_amount} {bankPaymentInstruction.currency_code}</p>
                <p className="font-lexend text-[10px] uppercase tracking-wider text-slate-500 mt-3">Bank</p>
                <p className="font-lexend text-xs text-slate-900 mt-1">{bankPaymentInstruction.bank_details?.bank_name}</p>
                <p className="font-lexend text-xs text-slate-900">{bankPaymentInstruction.bank_details?.account_name}</p>
                <p className="font-mono text-sm text-slate-900 mt-1">{bankPaymentInstruction.bank_details?.account_number}</p>
                <p className="font-lexend text-[10px] uppercase tracking-wider text-slate-500 mt-3">Mission payment reference</p>
                <p className="font-mono text-xs text-slate-900 mt-1">{bankPaymentInstruction.payment_reference}</p>
                <p className="font-lexend text-[10px] leading-5 text-slate-500 mt-2">The reference must accompany the transfer. Payment remains pending until Finance Ops verifies settlement evidence.</p>
              </div>
            )}
          </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div>
                <p className="font-lexend text-xs font-semibold text-slate-900">Mission payment instruction</p>
                <p className="font-lexend text-[10px] leading-5 text-slate-500 mt-1">A unique address is generated for this mission and quote. Only country-approved assets and networks appear here.</p>
              </div>
              {stablecoinRoutes.length > 0 ? (
                <>
                  <select
                    value={selectedStablecoinRoute}
                    onChange={(e) => { setSelectedStablecoinRoute(e.target.value); setPaymentInstruction(null); }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-lexend text-slate-800"
                  >
                    {stablecoinRoutes.map((route) => (
                      <option key={route.currency + route.network} value={route.currency + ":" + route.network}>
                        {route.currency} · {route.network} · {route.provider}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleCreateStablecoinInstruction}
                    disabled={creatingPaymentInstruction || Boolean(paymentInstruction)}
                    className="w-full rounded-lg bg-[#030507] text-white px-4 py-2.5 text-xs font-lexend disabled:opacity-50"
                  >
                    {creatingPaymentInstruction ? "Creating mission address…" : paymentInstruction ? "Mission address created" : "Create stablecoin payment address"}
                  </button>
                </>
              ) : (
                <p className="font-lexend text-[11px] leading-5 text-amber-800">No stablecoin route is currently approved for the broker's verified country. No address or payment instruction has been fabricated.</p>
              )}
              {paymentInstructionError && <p className="font-lexend text-[11px] text-red-700">{paymentInstructionError}</p>}
              {paymentInstruction && (
                <div className="rounded-lg bg-white border border-slate-200 p-3">
                  <p className="font-lexend text-[10px] uppercase tracking-wider text-slate-500">Send exactly</p>
                  <p className="font-lexend text-lg font-semibold text-slate-900 mt-1">{paymentInstruction.expected_amount} {paymentInstruction.expected_currency_code}</p>
                  {paymentInstruction.payment_address ? <>
                    <p className="font-lexend text-[10px] uppercase tracking-wider text-slate-500 mt-3">Mission payment address</p>
                    <p className="font-mono text-xs text-slate-900 break-all mt-1">{paymentInstruction.payment_address}</p>
                    {paymentInstruction.destination_tag && <p className="font-lexend text-[10px] text-slate-600 mt-2">Destination tag: {paymentInstruction.destination_tag}</p>}
                    <p className="font-lexend text-[10px] leading-5 text-slate-500 mt-2">15D verifies the provider transaction and amount before the mission payment can be treated as confirmed.</p>
                  </> : <>
                    <p className="font-lexend text-[11px] text-amber-800 mt-3">Quidax is generating this address. Do not send funds until the address appears.</p>
                    <button type="button" onClick={handleRefreshStablecoinInstruction} disabled={creatingPaymentInstruction} className="mt-3 rounded-lg border border-slate-200 px-3 py-2 text-[11px] font-lexend text-slate-700 disabled:opacity-50">{creatingPaymentInstruction ? "Checking…" : "Check address status"}</button>
                  </>}
                </div>
              )}
            </div>
            </>
          )}
          {pricingSnapshotId && (
            <div className="pt-2 space-y-2">
              <button type="button" onClick={() => setShowPreviewModal(true)}
                disabled={!activeBankInstruction && !activeCryptoInstruction}
                className="w-full py-3.5 rounded-xl bg-[#1877F2] text-white font-lexend text-xs font-semibold tracking-wide disabled:opacity-40 disabled:cursor-not-allowed">
                Preview / Print Customer Proposal
              </button>
              {!activeBankInstruction && !activeCryptoInstruction &&
                <p className="font-lexend text-[10px] text-slate-500 text-center">Issue and verify one mission-specific bank or stablecoin payment instruction before printing the customer proposal.</p>}
            </div>
          )}
          {pricingError && <p className="text-[11px] leading-5 text-red-700 font-lexend">{pricingError}</p>}
          {pricingSnapshotId && <p className="text-[10px] text-emerald-700 font-lexend">Price recorded · {pricingSnapshotId}</p>}
          <div className="pt-4 flex gap-3">
            <button
              onClick={handleGenerate}
              disabled={savingPricing}
              className="flex-1 py-3.5 rounded-xl bg-purple-600 hover:bg-purple-600/90 text-gray-900 font-space lowercase text-xs font-bold tracking-wider lowercase transition-all shadow-[0_0_20px_rgba(24,119,242,0.4)] flex items-center justify-center gap-2 active:scale-95"
            >
              <FileText className="w-4 h-4" />
              <span>{savingPricing ? "Recording verified price…" : "Record mission pricing"}</span>
            </button>

            <button
              onClick={handleCopyLink}
              className="px-4 py-3.5 rounded-xl bg-purple-100 hover:bg-white/15 border border-purple-200 text-gray-900 font-mono text-xs font-semibold transition-all flex items-center justify-center gap-2"
            >
              {copied ? <CheckCircle className="w-4 h-4 text-purple-600" /> : <Share2 className="w-4 h-4" />}
              <span>{copied ? 'Link Copied!' : 'Share Link'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Proposal Preview Modal */}
      <AnimatePresence>
        {showPreviewModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[250] bg-white/40 backdrop-blur-[10px] flex items-center justify-center p-4 overflow-y-auto"
          >
            <motion.div
              initial={{ scale: 0.95, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 20 }}
              className="w-full max-w-2xl bg-[#080d1a] rounded-3xl border border-purple-300 shadow-2xl p-6 md:p-8 space-y-6 relative"
            >
              <button
                onClick={() => setShowPreviewModal(false)}
                className="absolute top-6 right-6 p-2 rounded-full bg-purple-50 hover:bg-purple-100 text-gray-600 hover:text-gray-900"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="space-y-1">
                <span className="font-lexend text-[9px] text-purple-600 tracking-[0.3em] font-bold block">
                  WHITE-LABEL PROPOSAL DOCUMENT PREVIEW
                </span>
                <h3 className="font-space lowercase text-xl font-bold text-gray-900 lowercase">
                  Flight Concierge Itinerary
                </h3>
              </div>

              {/* White Label Proposal Document Styled with Selected Font */}
              <style>{`@media print { body * { visibility: hidden !important; } .proposal-print-area, .proposal-print-area * { visibility: visible !important; } .proposal-print-area { position: absolute !important; left: 0 !important; top: 0 !important; width: 100% !important; box-shadow: none !important; border: 0 !important; } }`}</style>
              <div
                className="proposal-print-area p-6 md:p-8 rounded-2xl bg-white border border-purple-200 space-y-6 text-left shadow-xl relative overflow-hidden"
                style={{ fontFamily: fontSpec.family }}
              >
                {/* Proposal Header with Logo */}
                <div className="flex justify-between items-start pb-5 border-b border-purple-200">
                  <div className="space-y-1">
                    {customLogoUrl ? (
                      <img src={customLogoUrl} alt={agencyName} className="h-10 max-w-[180px] object-contain mb-2" />
                    ) : (
                      <div className="flex items-center gap-2 mb-1">
                        <span className="w-3 h-3 rounded-full bg-purple-600" />
                        <span className="font-bold text-lg text-gray-900 tracking-tight">{agencyName}</span>
                      </div>
                    )}
                    <p className="text-xs text-gray-600">Official Flight Concierge Proposal</p>
                  </div>

                  <div className="text-right space-y-0.5">
                    <span className="text-xs font-mono text-purple-600 font-bold block">REF: {missionId}</span>
                    <span className="text-[10px] text-gray-500 font-mono">STATUS: CONFIRMED ROUTE</span>
                    <span className="text-[9px] text-gray-600 block pt-1 font-mono">Font: {selectedFont}</span>
                  </div>
                </div>

                {/* Routing & Aircraft Details */}
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div className="p-3 rounded-xl bg-white/90 border border-purple-200">
                    <span className="text-gray-600 block text-[10px] lowercase font-mono mb-1">ROUTING PATTERN</span>
                    <span className="font-mono text-gray-900 font-bold text-sm">{originCode} → {destCode}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-white/90 border border-purple-200">
                    <span className="text-gray-600 block text-[10px] lowercase font-mono mb-1">AIRCRAFT CATEGORY</span>
                    <span className="font-mono text-gray-900 font-bold text-xs">{aircraftName}</span>
                  </div>
                </div>

                {/* Pricing Box */}
                <div className="p-5 rounded-2xl bg-purple-100 border border-purple-500/30 flex justify-between items-center">
                  <div>
                    <span className="text-xs text-gray-700 block font-medium">Total Executive Charter Fee:</span>
                    <span className="text-[10px] text-gray-600 font-mono">Includes fuel, landing fees & ground transport</span>
                  </div>
                  <span className="text-2xl font-mono font-bold text-purple-600">
                    ${totalClientPriceUsd.toLocaleString()}
                  </span>
                </div>

                {(bankPaymentInstruction || paymentInstruction) && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                    <p className="text-[10px] uppercase tracking-[0.18em] text-slate-500 font-bold">Mission payment instructions</p>
                    <p className="text-xs text-slate-700">Reference: {bankPaymentInstruction?.payment_reference || missionId}</p>
                    <p className="text-lg font-bold text-slate-900">
                      {bankPaymentInstruction ? `${Number(bankPaymentInstruction.expected_amount).toLocaleString()} ${bankPaymentInstruction.currency_code}` : `${Number(paymentInstruction?.expected_amount).toLocaleString()} ${paymentInstruction?.expected_currency_code}`}
                    </p>
                    {bankPaymentInstruction && (
                      <div className="text-xs text-slate-700 space-y-1">
                        <p>{bankPaymentInstruction.bank_details?.bank_name}</p>
                        <p>{bankPaymentInstruction.bank_details?.account_name}</p>
                        <p className="font-mono text-sm">{bankPaymentInstruction.bank_details?.account_number}</p>
                        <p className="font-mono text-xs pt-1">Transfer reference: {bankPaymentInstruction.payment_reference}</p>
                      </div>
                    )}
                    {paymentInstruction && (
                      <div className="text-xs text-slate-700 space-y-1">
                        <p>Stablecoin: {selectedStablecoinRoute.replace(":", " · ")}</p>
                        {paymentInstruction.payment_address ? <p className="font-mono break-all">{paymentInstruction.payment_address}</p> : <p className="text-amber-700">Address generation is pending. Do not send funds yet.</p>}
                        {paymentInstruction.destination_tag && <p>Destination tag: {paymentInstruction.destination_tag}</p>}
                      </div>
                    )}
                    <p className="text-[10px] leading-5 text-slate-500">Payment is subject to 15D verification. A transfer receipt, reference or wallet address alone does not confirm settlement.</p>
                  </div>
                )}
                {!bankPaymentInstruction && !paymentInstruction && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <p className="text-[10px] uppercase tracking-[0.18em] text-slate-500 font-bold">Payment instructions</p>
                    <p className="text-xs text-slate-600 mt-2">A mission-specific payment method has not yet been issued. Do not transfer funds to unverified account details.</p>
                  </div>
                )}

                {/* Verification Footer */}
                <div className="flex items-center gap-3 pt-2 text-[10px] text-gray-600 font-mono border-t border-purple-200">
                  <QrCode className="w-8 h-8 text-purple-600 shrink-0" />
                  <div>
                    <p className="text-gray-700">Mission reference: {missionId}</p>
                    <p className="text-gray-500">Payment verification is recorded by 15D after independent settlement evidence.</p>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex gap-3">
                <button
                  onClick={() => window.print()}
                  className="flex-1 py-3.5 rounded-xl bg-purple-600 text-gray-900 font-space lowercase text-xs font-bold tracking-wider lowercase hover:bg-purple-600/90 transition-all flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(24,119,242,0.4)]"
                >
                  <Download className="w-4 h-4" />
                  <span>Print / Save PDF</span>
                </button>
                <button
                  onClick={handleCopyLink}
                  className="px-6 py-3.5 rounded-xl bg-purple-100 text-gray-900 font-mono text-xs font-semibold hover:bg-white/15 transition-all flex items-center justify-center gap-2"
                >
                  <Copy className="w-4 h-4" />
                  <span>Copy Web Link</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

