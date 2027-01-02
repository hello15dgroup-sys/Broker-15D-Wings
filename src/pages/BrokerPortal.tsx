import { useState, useEffect, Suspense, lazy, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";
import { motion, AnimatePresence } from "framer-motion";
import {
  MapPin,
  Calendar,
  Users,
  Plane,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  ChevronDown,
  Upload,
  Clock,
  X,
  AlertCircle,
  Bell,
  ArrowLeft,
  LogOut,
  ExternalLink,
  Lock,
  FileText,
  CreditCard,
  Radar,
  Database,
  Menu,
  Wallet,
  BookOpen,
} from "lucide-react";
import {
  formatCurrency,
  calculateFlightTime,
  formatToLocalDate,
} from "../lib/utils";
const Spline = lazy(() => import("@splinetool/react-spline"));

import RegulatoryDisclaimer from "../components/RegulatoryDisclaimer";
import PassengerManifestForm from "../components/PassengerManifestForm";
import AircraftSelectionForm from "../components/AircraftSelectionForm";
import MissionCustomizationForm from "../components/MissionCustomizationForm";
import { sendPremiumEmail as sendGasEmail } from "../lib/premiumMailer";
import RescheduleFlightForm from "../components/RescheduleFlightForm";
import UserMenu from "../components/UserMenu";
import { UserProfileModal } from "../components/UserProfileModal";
import MissionChat from "../components/chat/MissionChat";
import { MissionClockWidget } from "../components/MissionClockWidget";
import { FlightTracker } from "../components/FlightTracker";

import { DecisionEngineCard } from "../components/broker/DecisionEngineCard";
import BrokerProtocolGuide from "../components/broker/BrokerProtocolGuide";
import BrokerSchool from "../components/broker/BrokerSchool";
import BrokerFinanceDesk from "../components/broker/BrokerFinanceDesk";
import BrokerMissionIntegrityCard from "../components/broker/BrokerMissionIntegrityCard";
import BrokerComplianceEvidence from "../components/broker/BrokerComplianceEvidence";
import { WhiteLabelProposalBuilder } from "../components/broker/WhiteLabelProposalBuilder";
import { OperatorOnboardingModal } from "../components/broker/OperatorOnboardingModal";
import { SystemizedCheckoutEngine } from "../components/broker/SystemizedCheckoutEngine";
import { VipEscrowIframe } from "../components/broker/VipEscrowIframe";
import BrokerTeamManagement from "../components/broker/BrokerTeamManagement";
import { OperationalIntegrityIndex } from "../components/broker/OperationalIntegrityIndex";
import { BrokerCRMWorkspace } from "../components/broker/BrokerCRMWorkspace";
import { PremiumBookFlightPanel } from "../components/broker/PremiumBookFlightPanel";
import BrokerEmptyLegs from "../components/broker/BrokerEmptyLegs";
import {
  BrokerIOSNavigationDrawer,
  BrokerTabType,
  CrmSubTabType,
} from "../components/broker/BrokerIOSNavigationDrawer";

import heavyJetImg from "../assets/images/heavy_challenger_650_1780611482208.png";
import vljImg from "../assets/images/vlj_phenom_100_1780611441744.png";
import lightJetImg from "../assets/images/light_citation_cj4_1780611454957.png";
import midsizeImg from "../assets/images/midsize_hawker_900_1780611469263.png";
import ultraImg from "../assets/images/ultra_g650er_1780611495733.png";
import jetIllustration from "../assets/images/jet_illustration_friendly_1787553630770.jpg";

const AIRPORT_MAP: Record<string, { name: string; lat: number; lon: number }> =
  {
    LOS: {
      name: "Lagos — Murtala Muhammed International",
      lat: 6.5774,
      lon: 3.3215,
    },
    DNMM: {
      name: "Lagos — Murtala Muhammed International",
      lat: 6.5774,
      lon: 3.3215,
    },
    ABV: {
      name: "Abuja — Nnamdi Azikiwe International",
      lat: 9.0068,
      lon: 7.2631,
    },
    DNAA: {
      name: "Abuja — Nnamdi Azikiwe International",
      lat: 9.0068,
      lon: 7.2631,
    },
    PHC: {
      name: "Port Harcourt — International Airport",
      lat: 5.0155,
      lon: 6.9496,
    },
    DNPO: {
      name: "Port Harcourt — International Airport",
      lat: 5.0155,
      lon: 6.9496,
    },
    KAN: {
      name: "Kano — Mallam Aminu Kano International",
      lat: 12.0476,
      lon: 8.5246,
    },
    DNKN: {
      name: "Kano — Mallam Aminu Kano International",
      lat: 12.0476,
      lon: 8.5246,
    },
    ENU: {
      name: "Enugu — Akanu Ibiam International",
      lat: 6.4743,
      lon: 7.5619,
    },
    DNEN: {
      name: "Enugu — Akanu Ibiam International",
      lat: 6.4743,
      lon: 7.5619,
    },
    AKR: {
      name: "Akure — Akure Airport",
      lat: 7.2468,
      lon: 5.301,
    },
    DNAN: {
      name: "Akure — Akure Airport",
      lat: 7.2468,
      lon: 5.301,
    },
  };

import PaymentReceiptForm from "../components/PaymentReceiptForm";

export const getAircraftDisplayDetails = (
  classOrModel: string | null | undefined,
) => {
  if (!classOrModel)
    return {
      name: "Category Pending",
      class: "Plane Allocation Pending",
      image: heavyJetImg,
      specs: { range: "4,000 NM", speed: "470 KTAS", pax: 12 },
    };

  const nameUpper = classOrModel.toUpperCase();

  // Very Light Jets
  if (
    nameUpper.includes("PHENOM 100") ||
    nameUpper.includes("M2") ||
    nameUpper.includes("SF50") ||
    nameUpper.includes("HONDAJET") ||
    nameUpper.includes("VLJ") ||
    nameUpper.includes("VERY LIGHT")
  ) {
    const specificName =
      nameUpper === "VLJ" ||
      nameUpper === "VERY LIGHT" ||
      nameUpper.includes("VERY LIGHT")
        ? "Embraer Phenom 100"
        : classOrModel;
    return {
      name: specificName,
      class: "Very Light Jet (VLJ)",
      image: vljImg,
      specs: { range: "1,178 - 1,550 NM", speed: "422 KTAS", pax: 5 },
    };
  }

  // Light Jets
  if (
    nameUpper.includes("PHENOM 300") ||
    nameUpper.includes("CJ3") ||
    nameUpper.includes("CJ4") ||
    nameUpper.includes("LEARJET 75") ||
    nameUpper.includes("LIGHT")
  ) {
    const specificName =
      nameUpper === "LIGHT" || nameUpper === "LIGHT JET"
        ? "Cessna Citation CJ4"
        : classOrModel;
    return {
      name: specificName,
      class: "Light Jet",
      image: lightJetImg,
      specs: { range: "2,010 - 2,165 NM", speed: "464 KTAS", pax: 9 },
    };
  }

  // Midsize & Super Midsize Jets
  if (
    nameUpper.includes("LATITUDE") ||
    nameUpper.includes("LEARJET 60") ||
    nameUpper.includes("HAWKER") ||
    nameUpper.includes("CHALLENGER 3500") ||
    nameUpper.includes("PRAETOR 600") ||
    nameUpper.includes("LONGITUDE") ||
    nameUpper.includes("G280") ||
    nameUpper.includes("MID") ||
    nameUpper.includes("MIDSIZE")
  ) {
    const isSuperMid =
      nameUpper.includes("CHALLENGER 3500") ||
      nameUpper.includes("PRAETOR 600") ||
      nameUpper.includes("LONGITUDE") ||
      nameUpper.includes("G280");
    const specificName =
      nameUpper === "MID" ||
      nameUpper === "MIDSIZE" ||
      nameUpper === "MIDSIZE JET"
        ? "Hawker 900XP"
        : classOrModel;
    return {
      name: specificName,
      class: isSuperMid ? "Super Midsize Jet" : "Midsize Jet",
      image: midsizeImg,
      specs: {
        range: isSuperMid ? "3,200 - 4,018 NM" : "2,405 - 2,929 NM",
        speed: "483 KTAS",
        pax: isSuperMid ? 12 : 9,
      },
    };
  }

  // Heavy Jets
  if (
    nameUpper.includes("CHALLENGER 6") ||
    nameUpper.includes("650") ||
    nameUpper.includes("605") ||
    nameUpper.includes("G450") ||
    nameUpper.includes("FALCON 2000") ||
    nameUpper.includes("FALCON 900") ||
    nameUpper.includes("HEAVY") ||
    nameUpper.includes("HEAVY JET")
  ) {
    const specificName =
      nameUpper === "HEAVY" || nameUpper === "HEAVY JET"
        ? "Bombardier Challenger 650"
        : classOrModel;
    return {
      name: specificName,
      class: "Large / Heavy Jet",
      image: heavyJetImg,
      specs: { range: "4,000 - 4,350 NM", speed: "478 KTAS", pax: 14 },
    };
  }

  // Ultra Long Range
  if (
    nameUpper.includes("G650") ||
    nameUpper.includes("G700") ||
    nameUpper.includes("GLOBAL 6000") ||
    nameUpper.includes("ULTRA") ||
    nameUpper.includes("REGIONAL") ||
    nameUpper.includes("RANGE") ||
    nameUpper.includes("LONG RANGE")
  ) {
    const specificName =
      nameUpper === "ULTRA" ||
      nameUpper === "ULTRA LONG RANGE" ||
      nameUpper === "LONG RANGE"
        ? "Gulfstream G650ER"
        : classOrModel;
    return {
      name: specificName,
      class: "Ultra Long Range",
      image: ultraImg,
      specs: { range: "7,500 - 7,750 NM", speed: "516 KTAS", pax: 19 },
    };
  }

  // Generic Fallback
  return {
    name: classOrModel,
    class: "Premium Jet",
    image: heavyJetImg,
    specs: { range: "3,500 NM", speed: "470 KTAS", pax: 12 },
  };
};

function getFullAirportName(code: string, fullName?: string) {
  if (fullName) return fullName;
  if (!code) return "Airport Pending";
  const c = code.toUpperCase();
  if (AIRPORT_MAP[c]) return AIRPORT_MAP[c].name;
  return `${code} Airport`;
}

function estimateFlightTime(departure: string, arrival: string) {
  if (!departure || !arrival) return null;
  const dep = AIRPORT_MAP[departure.toUpperCase()];
  const arr = AIRPORT_MAP[arrival.toUpperCase()];
  if (!dep || !arr) return null;
  return calculateFlightTime(dep.lat, dep.lon, arr.lat, arr.lon, 450);
}

function translateStatus(status: string) {
  const map: Record<string, string> = {
    ACCEPTED: "Reviewing Flight",
    INTAKE_SUBMITTED: "Checking Options",
    DECISION_REVIEW: "Reviewing Details",
    CONFIRMATION_LOCKED: "Flight Locked",
    AWAITING_CONFIRMATION: "Waiting for Confirmation",
    OPERATOR_REVIEW: "Finding a Plane",
    DEPOSIT_CONFIRMED: "Payment Received",
    PRE_ACTIVATION: "Preparing Plane",
    ACTIVATED: "Plane Confirmed",
    EXECUTING: "In Progress",
    COMPLETED: "Flight Complete",
    ROTATING: "Updating Details",
    HOLD_STATE: "Action Required",
    CANCELLED: "Flight Cancelled",
    ABORTED: "Flight Cancelled",
  };
  return map[status?.toUpperCase()] || "Awaiting Status";
}

function parseLegs(mission: any) {
  if (mission?.departure_airport && mission?.destination_airport) {
    return {
      dep: getFullAirportName(mission.departure_airport),
      dest: getFullAirportName(mission.destination_airport),
    };
  }
  const arr = Array.isArray(mission?.legs)
    ? mission.legs
    : Array.isArray(mission?.raw_payload?.legs)
      ? mission.raw_payload.legs
      : [];
  if (arr.length === 0) {
    if (
      (mission?.raw_payload?.departure || mission?.raw_payload?.from) &&
      (mission?.raw_payload?.destination || mission?.raw_payload?.to)
    ) {
      return {
        dep: getFullAirportName(
          mission?.raw_payload?.departure || mission?.raw_payload?.from,
          mission?.raw_payload?.fromFull || mission?.raw_payload?.departureFull,
        ),
        dest: getFullAirportName(
          mission?.raw_payload?.destination || mission?.raw_payload?.to,
          mission?.raw_payload?.toFull || mission?.raw_payload?.destinationFull,
        ),
      };
    }
    return { dep: "Routing Pending", dest: "Generation" };
  }
  const first = arr[0];
  const last = arr[arr.length - 1];
  return {
    dep: getFullAirportName(
      first?.departure ||
        first?.from ||
        mission?.raw_payload?.departure ||
        mission?.raw_payload?.from,
      first?.fromFull || first?.departureFull || mission?.raw_payload?.fromFull,
    ),
    dest: getFullAirportName(
      last?.arrival ||
        last?.to ||
        mission?.raw_payload?.destination ||
        mission?.raw_payload?.to,
      last?.toFull || last?.arrivalFull || mission?.raw_payload?.toFull,
    ),
  };
}

function parseDate(mission: any) {
  const arr = Array.isArray(mission?.legs)
    ? mission.legs
    : Array.isArray(mission?.raw_payload?.legs)
      ? mission.raw_payload.legs
      : [];
  let dateStr =
    mission?.raw_payload?.executionDate || mission?.raw_payload?.date;
  let timeStr = mission?.raw_payload?.time;

  if (arr.length > 0) {
    if (arr[0]?.date && arr[0]?.time) {
      dateStr = arr[0].date;
      timeStr = arr[0].time;
    } else {
      dateStr = arr[0]?.date || arr[0]?.departureTime || dateStr;
    }
  }
  if (!dateStr) return "Flexible Sequence";

  try {
    const combinedStr = timeStr ? `${dateStr} ${timeStr}` : dateStr;
    const d = new Date(combinedStr);
    if (isNaN(d.getTime())) {
      const backupDate = new Date(dateStr);
      if (isNaN(backupDate.getTime())) return combinedStr;
      return formatToLocalDate(dateStr) + (timeStr ? ` ${timeStr}` : "");
    }
    return formatToLocalDate(combinedStr, true);
  } catch {
    return "Timeline Establishing";
  }
}

function getFlightTargetTime(mission: any, dateStr: string): number {
  if (mission) {
    const arr = Array.isArray(mission.legs) ? mission.legs : [];
    let dateVal =
      mission.raw_payload?.executionDate || mission.raw_payload?.date;
    let timeVal = mission.raw_payload?.time;
    if (arr.length > 0) {
      if (arr[0]?.date) {
        dateVal = arr[0].date;
        timeVal = arr[0].time || timeVal;
      }
    }
    if (dateVal) {
      const combined = timeVal ? `${dateVal} ${timeVal}` : dateVal;
      const t = Date.parse(combined);
      if (!isNaN(t)) return t;
    }
  }

  if (dateStr) {
    const t = Date.parse(dateStr);
    if (!isNaN(t)) return t;
    try {
      const cleaned = dateStr.replace(",", "").replace(" at ", " ");
      const t2 = Date.parse(cleaned);
      if (!isNaN(t2)) return t2;
    } catch {
      // ignore
    }
  }
  return Date.now() + 4 * 24 * 60 * 60 * 1000 + 12 * 60 * 60 * 1000;
}

function FlightCountdown({
  dateStr,
  mission,
}: {
  dateStr: string;
  mission?: any;
}) {
  const [timeLeft, setTimeLeft] = useState<{
    days: number;
    hours: number;
    minutes: number;
    seconds: number;
    isOver: boolean;
  }>({
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
    isOver: false,
  });

  useEffect(() => {
    const targetTime = getFlightTargetTime(mission, dateStr);

    const interval = setInterval(() => {
      const now = Date.now();
      const diff = targetTime - now;

      if (diff <= 0) {
        setTimeLeft({
          days: 0,
          hours: 0,
          minutes: 0,
          seconds: 0,
          isOver: true,
        });
        clearInterval(interval);
      } else {
        const days = Math.floor(diff / (1000 * 60 * 60 * 24));
        const hours = Math.floor(
          (diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60),
        );
        const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((diff % (1000 * 60)) / 1000);
        setTimeLeft({ days, hours, minutes, seconds, isOver: false });
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [dateStr, mission]);

  if (timeLeft.isOver) {
    return (
      <span className="text-red-500    text-[10px]  font-bold">EXPIRED</span>
    );
  }

  const pad = (num: number) => String(num).padStart(2, "0");

  return (
    <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-purple-100 border border-purple-500/20 rounded-lg text-xs font-mono text-gray-900 mt-2 select-none shadow-[0_0_10px_rgba(24,119,242,0.1)]">
      <div className="flex gap-1 items-center font-bold   text-xs">
        <span className="text-gray-900 font-mono">{pad(timeLeft.days)}</span>
        <span className="text-gray-500 text-[9px]  font-sans">d</span>
        <span className="text-gray-900/20">:</span>
        <span className="text-gray-900 font-mono">{pad(timeLeft.hours)}</span>
        <span className="text-gray-500 text-[9px]  font-sans">h</span>
        <span className="text-gray-900/20">:</span>
        <span className="text-gray-900 font-mono">{pad(timeLeft.minutes)}</span>
        <span className="text-gray-500 text-[9px]  font-sans">m</span>
        <span className="text-gray-900/20">:</span>
        <span className="text-purple-600 font-mono animate-pulse">
          {pad(timeLeft.seconds)}
        </span>
        <span className="text-purple-600/50 text-[9px]  font-sans">s</span>
      </div>
    </div>
  );
}

interface ToastState {
  message: string;
  type: "success" | "info" | "warning" | "error";
  id: string;
}

interface NotificationItem {
  id: string;
  type: "system" | "icc" | "chat";
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
}

const countriesList = [
  { name: "Nigeria", code: "+234", flag: "🇳🇬" },
  { name: "United Kingdom", code: "+44", flag: "🇬🇧" },
  { name: "United States", code: "+1", flag: "🇺🇸" },
  { name: "United Arab Emirates", code: "+971", flag: "🇦🇪" },
  { name: "South Africa", code: "+27", flag: "🇿🇦" },
  { name: "France", code: "+33", flag: "🇫🇷" },
  { name: "Germany", code: "+49", flag: "🇩🇪" },
  { name: "Canada", code: "+1", flag: "🇨🇦" },
  { name: "Australia", code: "+61", flag: "🇦🇺" },
  { name: "Saudi Arabia", code: "+966", flag: "🇸🇦" },
  { name: "Qatar", code: "+974", flag: "🇶🇦" },
  { name: "Singapore", code: "+65", flag: "🇸🇬" },
  { name: "Switzerland", code: "+41", flag: "🇨🇭" },
  { name: "Netherlands", code: "+31", flag: "🇳🇱" },
  { name: "China", code: "+86", flag: "🇨🇳" },
  { name: "Japan", code: "+81", flag: "🇯🇵" },
  { name: "India", code: "+91", flag: "🇮🇳" },
  { name: "Brazil", code: "+55", flag: "🇧🇷" },
  { name: "Egypt", code: "+20", flag: "🇪🇬" },
  { name: "Ghana", code: "+233", flag: "🇬🇭" },
  { name: "Kenya", code: "+254", flag: "🇰🇪" },
  { name: "Rwanda", code: "+250", flag: "🇷🇼" },
  { name: "Ethiopia", code: "+251", flag: "🇪🇹" },
  { name: "Mali", code: "+223", flag: "🇲🇱" },
  { name: "Morocco", code: "+212", flag: "🇲🇦" },
  { name: "Uganda", code: "+256", flag: "🇺🇬" },
  { name: "Cameroon", code: "+237", flag: "🇨🇲" },
  { name: "Gambia", code: "+220", flag: "🇬🇲" },
  { name: "Sierra Leone", code: "+232", flag: "🇸🇱" },
  { name: "Senegal", code: "+221", flag: "🇸🇳" },
  { name: "Ivory Coast", code: "+225", flag: "🇨🇮" },
  { name: "Liberia", code: "+231", flag: "🇱🇷" },
  { name: "Angola", code: "+244", flag: "🇦🇴" },
  { name: "Tanzania", code: "+255", flag: "🇹🇿" },
  { name: "Zambia", code: "+260", flag: "🇿🇲" },
  { name: "Zimbabwe", code: "+263", flag: "🇿🇼" },
  { name: "Turkey", code: "+90", flag: "🇹🇷" },
  { name: "Belgium", code: "+32", flag: "🇧🇪" },
  { name: "Italy", code: "+39", flag: "🇮🇹" },
  { name: "Spain", code: "+34", flag: "🇪🇸" },
  { name: "Sweden", code: "+46", flag: "🇸🇪" },
  { name: "Norway", code: "+47", flag: "🇳🇴" },
  { name: "Denmark", code: "+45", flag: "🇩🇰" },
  { name: "Finland", code: "+358", flag: "🇫🇮" },
  { name: "Russia", code: "+7", flag: "🇷🇺" },
  { name: "Ukraine", code: "+380", flag: "🇺🇦" },
  { name: "Ireland", code: "+353", flag: "🇮🇪" },
  { name: "Austria", code: "+43", flag: "🇦🇹" },
  { name: "Greece", code: "+30", flag: "🇬🇷" },
  { name: "Portugal", code: "+351", flag: "🇵🇹" },
  { name: "Mexico", code: "+52", flag: "🇲🇽" },
  { name: "Argentina", code: "+54", flag: "🇦🇷" },
  { name: "Colombia", code: "+57", flag: "🇨🇴" },
  { name: "Chile", code: "+56", flag: "🇨🇱" },
  { name: "Peru", code: "+51", flag: "🇵🇪" },
  { name: "Indonesia", code: "+62", flag: "🇮🇩" },
  { name: "Malaysia", code: "+60", flag: "🇲🇾" },
  { name: "Thailand", code: "+66", flag: "🇹🇭" },
  { name: "Philippines", code: "+63", flag: "🇵🇭" },
  { name: "Vietnam", code: "+84", flag: "🇻🇳" },
  { name: "New Zealand", code: "+64", flag: "🇳🇿" },
  { name: "Pakistan", code: "+92", flag: "🇵🇰" },
  { name: "Bangladesh", code: "+880", flag: "🇧🇩" },
  { name: "Kuwait", code: "+965", flag: "🇰🇼" },
  { name: "Oman", code: "+968", flag: "🇴🇲" },
  { name: "Bahrain", code: "+973", flag: "🇧🇭" },
  { name: "Jordan", code: "+962", flag: "🇯🇴" },
  { name: "Lebanon", code: "+961", flag: "🇱🇧" },
  { name: "Iraq", code: "+964", flag: "🇮🇶" },
].sort((a, b) => a.name.localeCompare(b.name));

export default function BrokerPortal() {
  const [searchParams, setSearchParams] = useSearchParams();
  const missionId = searchParams.get("missionId");
  const [sessionVerified, setSessionVerified] = useState(false);
  const [hasVerifiedOperator, setHasVerifiedOperator] = useState(false);
  const [brokerDbRecord, setBrokerDbRecord] = useState<{
    id: string;
    referral_code?: string;
    company_name?: string;
    agency_name?: string;
    email?: string;
    is_verified?: boolean;
    legal_first_name?: string;
    legal_last_name?: string;
    full_name?: string;
    organization?: string;
    date_of_birth?: string;
    account_type?: string;
    platform_access_status?: string;
    team_member_id?: string | null;
    team_role?: string | null;
    team_admin?: boolean;
    can_create_missions?: boolean;
  }>(() => {
    try {
      const stored = localStorage.getItem("15d_broker_profile");
      if (stored) {
        const parsed = JSON.parse(stored);
        return {
          id: parsed.brokerId || parsed.id || "",
          referral_code: parsed.referralCode || parsed.referral_code || "",
          company_name: parsed.organization || parsed.company_name || "15D Wings for Brokers",
          agency_name: parsed.organization || parsed.agency_name || "15D Wings for Brokers",
          email: parsed.email || "",
          is_verified: Boolean(parsed.isVerified),
          legal_first_name: parsed.legalFirstName || "",
          legal_last_name: parsed.legalLastName || "",
          full_name: `${parsed.legalFirstName || ""} ${parsed.legalLastName || ""}`.trim(),
          organization: parsed.organization || "15D Wings for Brokers",
          date_of_birth: parsed.dateOfBirth || "",
          team_member_id: parsed.teamMemberId || null,
          team_role: parsed.teamRole || null,
          team_admin: parsed.teamAdmin === true,
          can_create_missions: parsed.canCreateMissions === true
        };
      }
    } catch {}
    return {
      id: "",
      referral_code: "",
      company_name: "15D Wings for Brokers",
      agency_name: "15D Wings for Brokers",
      email: "",
      is_verified: false,
      legal_first_name: "",
      legal_last_name: "",
      full_name: "",
      organization: "15D Wings for Brokers",
      date_of_birth: ""
    };
  });

  const [authStep, setAuthStep] = useState<"LOGIN" | "SIGNUP" | "EMAIL_OTP" | "PROFILE_SETUP" | "FORGOT_PASSWORD" | "SET_TEAM_PASSWORD" | "RESET_PASSWORD">(
    "LOGIN",
  );
  const [inputId, setInputId] = useState(missionId || "");
  const [inputEmail, setInputEmail] = useState("");
  const [inputPassword, setInputPassword] = useState("");
  const [teamPassword, setTeamPassword] = useState("");
  const [teamPasswordConfirm, setTeamPasswordConfirm] = useState("");
  const [recoveryPassword, setRecoveryPassword] = useState("");
  const [recoveryPasswordConfirm, setRecoveryPasswordConfirm] = useState("");
  const [inputPhone, setInputPhone] = useState("");
  const [countryCode, setCountryCode] = useState("+234");
  const [countrySearch, setCountrySearch] = useState("");
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [legalFirstName, setLegalFirstName] = useState<string>(() => {
    try {
      const stored = localStorage.getItem("15d_broker_profile");
      if (stored) {
        const parsed = JSON.parse(stored);
        return parsed.legalFirstName || parsed.first_name || "";
      }
    } catch {}
    return "";
  });
  const [legalLastName, setLegalLastName] = useState<string>(() => {
    try {
      const stored = localStorage.getItem("15d_broker_profile");
      if (stored) {
        const parsed = JSON.parse(stored);
        return parsed.legalLastName || parsed.last_name || "";
      }
    } catch {}
    return "";
  });
  const [organization, setOrganization] = useState<string>(() => {
    try {
      const stored = localStorage.getItem("15d_broker_profile");
      if (stored) {
        const parsed = JSON.parse(stored);
        return parsed.organization || parsed.company_name || parsed.agency_name || "";
      }
    } catch {}
    return "15D Wings for Brokers";
  });
  const [dateOfBirth, setDateOfBirth] = useState<string>(() => {
    try {
      const stored = localStorage.getItem("15d_broker_profile");
      if (stored) {
        const parsed = JSON.parse(stored);
        return parsed.dateOfBirth || parsed.date_of_birth || "";
      }
    } catch {}
    return "";
  });
  const [dashboardTheme, setDashboardTheme] = useState("EXECUTIVE_DARK");
  const [otpDigits, setOtpDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [authError, setAuthError] = useState("");
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [showUserProfileModal, setShowUserProfileModal] = useState(false);

  useEffect(() => {
    let syncGeneration = 0;
    async function syncBrokerSession(session: any) {
      const generation = ++syncGeneration;
      const isCurrentSync = () => generation === syncGeneration;
      // Close the workspace immediately while identity, membership and password gates resolve.
      setSessionVerified(false);
      if (!session) {
        if (!isCurrentSync()) return;
        setSessionVerified(false);
        return;
      }

      const authId = session.user.id;
      const email = session.user.email || "";

      // Enforce administrative password-change flags before any broker workspace data is loaded.
      if (session.user.user_metadata?.force_password_change === true || session.user.user_metadata?.password_change_required === true) {
        if (!isCurrentSync()) return;
        setSessionVerified(false);
        setAuthStep("RESET_PASSWORD");
        setAuthError("Your administrator requires a password change before you can access the broker workspace.");
        return;
      }

      if (!session.user.email_confirmed_at) {
        if (!isCurrentSync()) return;
        setSessionVerified(false);
        await supabase.auth.signOut();
        setAuthError("Verify your email address before accessing the 15D Broker portal.");
        return;
      }

      // Resolve organisation membership first. A team employee must never
      // fall through to an individual broker profile, even if a legacy shadow row exists.
      let broker: any = null;
      let teamMembership: any = null;
      const { data: memberships, error: membershipError } = await supabase
        .from("broker_team_members")
        .select("id, broker_id, email, full_name, role, is_active, member_status, team_admin, can_create_missions, password_set_at")
        .eq("auth_user_id", authId)
        .limit(2);
      if (membershipError) throw membershipError;

      if (memberships && memberships.length > 1) {
        if (!isCurrentSync()) return;
        setSessionVerified(false);
        await supabase.auth.signOut();
        setAuthError("This login is linked to more than one broker organisation. Contact 15D Operations to resolve the account assignment.");
        return;
      }

      if (memberships?.length === 1) {
        teamMembership = memberships[0];

        if (teamMembership.member_status === "INVITED") {
          const activationResponse = await fetch("/api/broker/team", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${session.access_token}`,
            },
            cache: "no-store",
            body: JSON.stringify({ action: "activate_invitation" }),
          });
          const activationPayload = await activationResponse.json().catch(() => ({}));
          if (!activationResponse.ok || !activationPayload?.success) {
            if (!isCurrentSync()) return;
        setSessionVerified(false);
            await supabase.auth.signOut();
            setAuthError("Your organisation invitation has not been verified or activated. Use the invitation email, then sign in again.");
            return;
          }
          const { data: refreshedMemberships, error: refreshError } = await supabase
            .from("broker_team_members")
            .select("id, broker_id, email, full_name, role, is_active, member_status, team_admin, can_create_missions")
            .eq("auth_user_id", authId)
            .limit(2);
          if (refreshError || refreshedMemberships?.length !== 1) {
            if (!isCurrentSync()) return;
        setSessionVerified(false);
            await supabase.auth.signOut();
            setAuthError("The organisation membership could not be confirmed. Contact 15D Operations.");
            return;
          }
          teamMembership = refreshedMemberships[0];
        }

        if (teamMembership.member_status !== "ACTIVE" || !teamMembership.is_active) {
          if (!isCurrentSync()) return;
        setSessionVerified(false);
          await supabase.auth.signOut();
          setAuthError("Your broker organisation access is inactive. Contact your organisation administrator.");
          return;
        }

        if (!teamMembership.password_set_at) {
          if (!isCurrentSync()) return;
        setSessionVerified(false);
          setAuthStep("SET_TEAM_PASSWORD");
          setAuthError("Your invitation is verified. Create your own private password before entering the organisation workspace.");
          return;
        }

        const { data: parentBroker, error: parentError } = await supabase
          .from("brokers")
          .select("*")
          .eq("id", teamMembership.broker_id)
          .maybeSingle();
        if (parentError || !parentBroker || parentBroker.platform_access_status !== "ACTIVE") {
          if (!isCurrentSync()) return;
        setSessionVerified(false);
          await supabase.auth.signOut();
          setAuthError("The broker organisation is unavailable or suspended by 15D.");
          return;
        }
        broker = parentBroker;
      } else {
        const { data: principalBroker, error: principalError } = await supabase
          .from("brokers")
          .select("*")
          .eq("auth_user_id", authId)
          .maybeSingle();
        if (principalError) throw principalError;
        broker = principalBroker;
      }

      if (!broker && !teamMembership && email) {
        // A genuinely new, authenticated user receives an individual broker profile.
        // Existing broker rows are never claimed by matching email alone.
        const defaultName = session.user.user_metadata?.full_name || email.split("@")[0] || "Executive Broker";
        const firstName = defaultName.split(" ")[0] || "Executive";
        const lastName = defaultName.split(" ").slice(1).join(" ") || "Broker";
        const { data: newBroker, error: createError } = await supabase
          .from("brokers")
          .insert({
            auth_user_id: authId,
            email: email.toLowerCase(),
            full_name: defaultName,
            company_name: "15D Wings for Brokers",
            agency_name: "15D Wings for Brokers",
            organization: "15D Wings for Brokers",
            legal_first_name: firstName,
            legal_last_name: lastName,
            agency_clearance_status: "ACTIVE",
            account_type: "INDIVIDUAL",
          })
          .select()
          .single();
        if (createError && !String(createError.message || "").toLowerCase().includes("duplicate")) {
          console.warn("[Broker Identity] Profile creation failed:", createError.message);
        }
        broker = newBroker;
      }

      if (broker && broker.platform_access_status !== "ACTIVE") {
        if (!isCurrentSync()) return;
        setSessionVerified(false);
        await supabase.auth.signOut();
        setAuthError("This broker account is suspended by 15D Operations.");
        return;
      }

      if (broker) {
        if (!isCurrentSync()) return;
        setSessionVerified(true);
        setBrokerDbRecord({
          id: broker.id,
          referral_code: broker.referral_code,
          company_name: broker.company_name || broker.organization,
          email: teamMembership?.email || email || broker.email,
          team_member_id: teamMembership?.id || null,
          team_role: teamMembership?.role || null,
          team_admin: teamMembership?.team_admin === true,
          can_create_missions: teamMembership?.can_create_missions === true,
          is_verified: broker.is_verified,
          legal_first_name: broker.legal_first_name,
          legal_last_name: broker.legal_last_name,
          organization: broker.organization,
          date_of_birth: broker.date_of_birth,
          account_type: broker.account_type || "INDIVIDUAL",
          platform_access_status: broker.platform_access_status || "ACTIVE"
        });
        if (broker.legal_first_name) setLegalFirstName(broker.legal_first_name);
        if (broker.legal_last_name) setLegalLastName(broker.legal_last_name);
        if (broker.date_of_birth) setDateOfBirth(broker.date_of_birth);
        if (broker.organization) setOrganization(broker.organization);

        // Persist only display hints locally; authorisation always comes from Supabase.
        localStorage.setItem("15d_broker_profile", JSON.stringify({
          email,
          brokerId: broker.id,
          legalFirstName: broker.legal_first_name || "",
          legalLastName: broker.legal_last_name || "",
          organization: broker.organization || broker.company_name || "",
          dateOfBirth: broker.date_of_birth || "",
          isVerified: Boolean(broker.is_verified),
          accountType: broker.account_type || "INDIVIDUAL",
          isTeamMember: Boolean(teamMembership),
          teamMemberId: teamMembership?.id || null,
          teamRole: teamMembership?.role || null,
          teamAdmin: teamMembership?.team_admin === true,
          canCreateMissions: teamMembership?.can_create_missions === true,
        }));
        // Only show modal if legal_first_name is missing or placeholder AND not previously completed
        const profileCompleted = localStorage.getItem("15d_profile_completed");
        if (!teamMembership && (!broker.legal_first_name || broker.legal_first_name === "Executive") && !profileCompleted) {
          setShowUserProfileModal(true);
        }
      } else {
        if (!isCurrentSync()) return;
        setSessionVerified(false);
        await supabase.auth.signOut();
        setAuthError("This authenticated user is not linked to an active 15D broker account or organisation team.");
      }
    }

    let passwordRecoveryActive = false;
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session && !passwordRecoveryActive) syncBrokerSession(session);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (passwordRecoveryActive && event !== "SIGNED_OUT") return;
      if (event === "SIGNED_OUT") { passwordRecoveryActive = false; syncGeneration += 1; }
      if (event === "PASSWORD_RECOVERY") {
        passwordRecoveryActive = true;
        syncGeneration += 1;
        setSessionVerified(false);
        setAuthStep("RESET_PASSWORD");
        setAuthError("");
        return;
      }
      if (session) {
        syncBrokerSession(session);
      } else {
        syncGeneration += 1;
        setSessionVerified(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    async function checkOperator() {
      if (!sessionVerified) {
        setHasVerifiedOperator(false);
        return;
      }
      try {
        const { data: user } = await supabase.auth.getUser();
        const storedEmail = (() => {
          try {
            return JSON.parse(localStorage.getItem("15d_broker_profile") || "{}").email || "";
          } catch {
            return "";
          }
        })();
        const activeEmail = user.user?.email || inputEmail || storedEmail;
        if (!activeEmail && !user.user?.id) {
          setHasVerifiedOperator(false);
          return;
        }

        // Resolve only by the authenticated Supabase user ID or an explicit team membership.
        // Email matching and legacy backend profile lookups are not identity proofs.
        if (!user.user?.id) {
          setHasVerifiedOperator(false);
          return;
        }

        let broker: any = null;
        const { data: memberships, error: membershipError } = await supabase
          .from("broker_team_members")
          .select("id, broker_id, is_active, member_status")
          .eq("auth_user_id", user.user.id)
          .limit(2);
        if (membershipError) throw membershipError;

        if (memberships && memberships.length > 1) {
          setHasVerifiedOperator(false);
          return;
        }

        if (memberships?.length === 1) {
          const member = memberships[0];
          if (member.is_active && member.member_status === "ACTIVE") {
            const { data: parentBroker, error: parentError } = await supabase
              .from("brokers")
              .select("*")
              .eq("id", member.broker_id)
              .maybeSingle();
            if (parentError) throw parentError;
            if (parentBroker?.platform_access_status === "ACTIVE") broker = parentBroker;
          }
        } else {
          const { data: principalBroker, error: principalError } = await supabase
            .from("brokers")
            .select("*")
            .eq("auth_user_id", user.user.id)
            .maybeSingle();
          if (principalError) throw principalError;
          broker = principalBroker;
        }

        if (broker) {
          setBrokerDbRecord(broker);
          const fname = broker.legal_first_name || (broker.full_name ? broker.full_name.split(' ')[0] : '');
          if (fname) {
            setLegalFirstName(fname);
          }
          if (broker.legal_last_name) setLegalLastName(broker.legal_last_name);
          if (broker.date_of_birth) setDateOfBirth(broker.date_of_birth);
          if (broker.organization || broker.company_name || broker.agency_name) {
            setOrganization(broker.organization || broker.company_name || broker.agency_name);
          }

          try {
            const stored = localStorage.getItem("15d_broker_profile");
            const existing = stored ? JSON.parse(stored) : {};
            localStorage.setItem("15d_broker_profile", JSON.stringify({
              ...existing,
              legalFirstName: fname || existing.legalFirstName || '',
              legalLastName: broker.legal_last_name || existing.legalLastName || '',
              dateOfBirth: broker.date_of_birth || existing.dateOfBirth || '',
              organization: broker.organization || broker.company_name || existing.organization || '15D Wings for Brokers',
              email: broker.email || activeEmail,
              isVerified: Boolean(broker.is_verified)
            }));
          } catch {}
        }

        // Having a broker account ID is NOT the same as having a verified airline operator
        if (broker?.has_verified_operator === true) {
          setHasVerifiedOperator(true);
          return;
        }

        if (broker?.id) {
          const { data: operators } = await supabase
            .from("operators")
            .select("id, is_verified")
            .eq("onboarded_by_broker_id", broker.id);

          if (
            operators &&
            operators.length > 0 &&
            operators.some((o) => o.is_verified)
          ) {
            setHasVerifiedOperator(true);
            return;
          }
        }

        setHasVerifiedOperator(false);
      } catch (e) {
        console.error("Error checking operator verification status:", e);
        setHasVerifiedOperator(false);
      }
    }
    checkOperator();
  }, [sessionVerified, inputEmail]);

  /* First-Time Broker Onboarding State */
  const [isBrokerOnboarded, setIsBrokerOnboarded] = useState<boolean>(() => {
    try {
      return (
        typeof localStorage !== "undefined" &&
        localStorage.getItem("15d_broker_onboarded") === "true"
      );
    } catch {
      return false;
    }
  });
  const [onboardingPhase, setOnboardingPhase] = useState<1 | 2>(1);
  const [brokerFirstName, setBrokerFirstName] = useState("");
  const [brokerSurname, setBrokerSurname] = useState("");
  const [brokerCompany, setBrokerCompany] = useState("");
  const [operatorName, setOperatorName] = useState("");
  const [operatorAocNumber, setOperatorAocNumber] = useState("");
  const [operatorEmail, setOperatorEmail] = useState("");

  const [activeTab, setActiveTab] = useState<BrokerTabType>("crm_workspace");

  const [activeCrmSubTab, setActiveCrmSubTab] =
    useState<CrmSubTabType>("tasks");
  const [showIOSMenu, setShowIOSMenu] = useState(false);
  const [showAOCModal, setShowAOCModal] = useState(false);

  /* Notifications & APV lock states */
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);

  /* UI Modal and Interaction States */
  const [showBrokerProtocol, setShowBrokerProtocol] = useState(false);
  const [showExperienceIframe, setShowExperienceIframe] = useState(false);
  const [showBookFlightIframe, setShowBookFlightIframe] = useState(false);
  const [isAdjustingFlight, setIsAdjustingFlight] = useState(false);
  const [newFlightDate, setNewFlightDate] = useState("");
  const [manifestUploaded, setManifestUploaded] = useState(false);
  const [isUploadingManifest, setIsUploadingManifest] = useState(false);
  const [showRescheduleIframe, setShowRescheduleIframe] = useState(false);
  const [showAircraftIframe, setShowAircraftIframe] = useState(false);
  const [showManifestIframe, setShowManifestIframe] = useState(false);
  const [showCustomizationModal, setShowCustomizationModal] = useState(false);
  const [showReceiptUpload, setShowReceiptUpload] = useState(false);
  const [isConfigLocked, setIsConfigLocked] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const [isAgreed, setIsAgreed] = useState(false);

  /* Overrides for local optimistic state triggers */
  const [localStatus, setLocalStatus] = useState<string | null>(null);
  const [localPaymentStatus, setLocalPaymentStatus] = useState<string | null>(
    null,
  );

  /* Modern floating toast message array for executive UI consistency */
  const [toasts, setToasts] = useState<ToastState[]>([]);
  const queryClient = useQueryClient();

  const showToast = (message: string, type: ToastState["type"] = "success") => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    setToasts((prev) => [...prev, { message, type, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  };

  const {
    data: rawFlight,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["mission", missionId],
    queryFn: async () => {
      const email = sessionStorage.getItem(`15d_email_${missionId}`);
      if (email) {
        try {
          // Dynamic edge cluster fetch eagerly matching transactional states
          const res = await fetch(`/api/mission/${missionId}/init`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ missionId }),
          });
          const json = (await res.json()) as { success?: boolean; state?: any };
          if (json.success && json.state) {
            return json.state;
          }
        } catch (e) {
          console.warn("Edge sync failed, falling back to database", e);
        }

        const { data, error } = await supabase.rpc(
          "get_mission_by_credentials",
          {
            p_mission_id: missionId!,
            p_email: email,
          },
        );
        if (error) throw error;
        return Array.isArray(data) ? data[0] : data;
      } else {
        const { data, error } = await supabase
          .from("missions")
          .select("*")
          .eq("id", missionId!)
          .single();
        if (error) throw error;
        return data;
      }
    },
    enabled: !!missionId && sessionVerified,
    refetchInterval: 5000,
    staleTime: 0,
  });

  // Fetch specific aircraft tail & model from plural or singular database entities
  const { data: dbFlightAircraft } = useQuery({
    queryKey: ["mission_aircraft_portal", missionId],
    queryFn: async () => {
      try {
        const { data: pluralData, error: pluralErr } = await supabase
          .from("mission_aircrafts")
          .select("*")
          .eq("mission_id", missionId!)
          .maybeSingle();

        if (!pluralErr && pluralData) {
          return {
            ...pluralData,
            aircraft_name: pluralData.aircraft_name,
            tail_number: pluralData.tail_number,
            model: pluralData.model || pluralData.aircraft_name,
            category: pluralData.category,
          };
        }

        const { data, error } = await supabase
          .from("mission_aircraft")
          .select("*")
          .eq("mission_id", missionId!)
          .maybeSingle();
        if (error) return null;
        return data;
      } catch (e) {
        return null;
      }
    },
    enabled: !!missionId && sessionVerified,
    refetchInterval: 5000,
  });

  const activeEmailForFilter = brokerDbRecord?.email || inputEmail || sessionStorage.getItem(`15d_email_${missionId}`) || "";
  const isAuthorizedMission = Boolean(
    rawFlight &&
    (activeEmailForFilter || brokerDbRecord?.id) &&
    (
      (activeEmailForFilter && rawFlight.client_email && rawFlight.client_email.toLowerCase() === activeEmailForFilter.toLowerCase()) ||
      (activeEmailForFilter && rawFlight.broker_email && rawFlight.broker_email.toLowerCase() === activeEmailForFilter.toLowerCase()) ||
      (brokerDbRecord?.id && rawFlight.broker_id === brokerDbRecord.id)
    )
  );

  const mission = isAuthorizedMission
    ? {
        ...rawFlight,
        status: localStatus || rawFlight.status,
        payment_status: localPaymentStatus || rawFlight.payment_status,
        mission_aircraft: dbFlightAircraft || rawFlight.mission_aircraft,
      }
    : null;

  // Fetch global fleet inventory for specifications parsing
  const { data: dbAircrafts } = useQuery({
    queryKey: ["aircrafts_portal", mission?.id],
    queryFn: async () => {
      try {
        const { data, error } = await supabase.from("aircrafts").select("*");
        if (error) return [];
        return data || [];
      } catch (e) {
        return [];
      }
    },
    enabled: !!mission,
    initialData: [],
  });

  const aircraftListForPortal = useMemo(() => {
    return dbAircrafts && dbAircrafts.length > 0 ? dbAircrafts : [];
  }, [dbAircrafts]);

  const matchingAircraft = useMemo(() => {
    if (!mission) return null;
    const selectedAircraftText =
      mission?.operator_aircraft || mission?.aircraft_class || "";
    if (!selectedAircraftText) return null;

    if (aircraftListForPortal.length > 0) {
      const matched = aircraftListForPortal.find((ac: any) => {
        const brand = (ac.Manufacturer || ac.manufacturer || "")
          .trim()
          .toLowerCase();
        const modelName = (ac.Model || ac.model || "").trim().toLowerCase();
        const specificName = `${brand} ${modelName}`.trim().toLowerCase();
        const typeLower = (
          ac.Type ||
          ac.type ||
          ac.Category ||
          ac.category ||
          ""
        ).toLowerCase();
        const tailLower = (ac.tail_number || "").toLowerCase();
        const selectionLower = selectedAircraftText.toLowerCase();

        return (
          selectionLower.includes(specificName) ||
          specificName.includes(selectionLower) ||
          (typeLower && selectionLower.includes(typeLower)) ||
          (typeLower && typeLower.includes(selectionLower)) ||
          (tailLower && selectionLower.includes(tailLower))
        );
      });
      if (matched) return matched;
    }

    return null;
  }, [mission, aircraftListForPortal]);

  const specificAircraftName = useMemo(() => {
    if (!mission) return "Category Pending";
    if (!matchingAircraft)
      return (
        mission.operator_aircraft ||
        mission.aircraft_class ||
        "Category Pending"
      );
    const brand =
      matchingAircraft.Manufacturer || matchingAircraft.manufacturer || "";
    const model =
      matchingAircraft.Model ||
      matchingAircraft.model ||
      matchingAircraft.label ||
      "";
    if (brand && model) return `${brand} ${model}`;
    return (
      model ||
      brand ||
      mission.operator_aircraft ||
      mission.aircraft_class ||
      "Category Pending"
    );
  }, [matchingAircraft, mission]);

  useEffect(() => {
    // ONLY clear the optimistic front-end flags if raw database has reached verification state
    if (
      rawFlight?.status === "AWAITING_CONFIRMATION" ||
      rawFlight?.status === "OPERATOR_REVIEW" ||
      rawFlight?.status === "ACTIVATED"
    ) {
      setLocalStatus(null);
      setLocalPaymentStatus(null);
    }
  }, [rawFlight?.status, rawFlight?.payment_status]);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    if (
      mission?.payment_status === "AWAITING_VERIFICATION" &&
      activeTab !== "checkout_engine"
    ) {
      setActiveTab("checkout_engine");
    }
  }, [mission?.payment_status, activeTab]);

  useEffect(() => {
    if (!mission?.id) return;
    const storageKey = `notifications_${mission.id}`;
    let loaded: NotificationItem[] = [];
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored) {
        loaded = JSON.parse(stored);
      }
    } catch (e) {
      console.error(e);
    }

    const defaultAlerts: NotificationItem[] = [
      {
        id: "broker-welcome",
        type: "system",
        title: "Welcome to Broker Command",
        message:
          "Your CRM is active. Access live market rates, manage verified operators, and generate white-labeled proposals directly from this unified workspace.",
        timestamp: new Date().toISOString(),
        read: false,
      },
      {
        id: "margin-directive",
        type: "icc",
        title: "Margin & Yield Control",
        message:
          "Pricing Directive: You have full control to mark up margins on generated proposals based on your own discretion to maximize your yield per deal.",
        timestamp: new Date().toISOString(),
        read: false,
      },
      {
        id: "settlement-engine",
        type: "system",
        title: "Guaranteed Certainty",
        message:
          "All flights booked through this ecosystem benefit from our same-day payment settlement engine, guaranteeing certainty and protecting your operator network.",
        timestamp: new Date().toISOString(),
        read: false,
      },
    ];

    let updated = loaded.length > 0 ? [...loaded] : [...defaultAlerts];

    const addIfNew = (
      id: string,
      type: "system" | "icc" | "chat",
      title: string,
      message: string,
    ) => {
      if (!updated.some((n) => n.id === id)) {
        updated.unshift({
          id,
          type,
          title,
          message,
          timestamp: new Date().toISOString(),
          read: false,
        });
      }
    };

    if (
      mission.payment_status === "AWAITING_VERIFICATION" ||
      mission.payment_status === "CONFIRMING"
    ) {
      addIfNew(
        `pay-verif-${mission.payment_status}`,
        "system",
        "Payment Verification Active",
        "Database Alert: Payment verification initiated. The security audit team is currently confirming your wire receipt.",
      );
    } else if (
      mission.payment_status === "CONFIRMED" ||
      mission.payment_status === "SETTLED"
    ) {
      addIfNew(
        `pay-confirmed-${mission.payment_status}`,
        "system",
        "Commitment Payment Secured",
        "Database Alert: Commitment deposit verified successfully. Aircraft dispatch and flight crews have been locked.",
      );
    } else if (
      mission.payment_status === "REJECTED" ||
      mission.payment_status === "FAILED"
    ) {
      addIfNew(
        `pay-rejected-${mission.payment_status}`,
        "system",
        "Payment Settlement Exception",
        "Database Alert: Transaction Settlement Exception. Mismatch detected. Please re-upload proof of payment.",
      );
    }

    if (mission.status === "ROTATING") {
      addIfNew(
        "status-rotating",
        "icc",
        "ICC Refinement Directive",
        "Strategic Directive: Flight is currently in ROTATING status for operational corridor refinement.",
      );
    }

    localStorage.setItem(storageKey, JSON.stringify(updated));
    setNotifications(updated);
  }, [mission?.id, mission?.status, mission?.payment_status]);

  useEffect(() => {
    const handleMessage = (e: MessageEvent) => {
      if (
        e.data?.type === "RESCHEDULE_SUCCESS" &&
        e.data?.missionId === missionId
      ) {
        setShowRescheduleIframe(false);
        refetch();
        showToast(
          "Flight successfully rescheduled! Your timeline & specifications have been updated.",
          "success",
        );
      }
      if (
        e.data?.type === "AIRCRAFT_SUCCESS" &&
        e.data?.missionId === missionId
      ) {
        setShowAircraftIframe(false);
        refetch();
        showToast("Aircraft category updated.", "success");
      }
      if (
        e.data?.type === "MANIFEST_SUCCESS" &&
        e.data?.missionId === missionId
      ) {
        setShowManifestIframe(false);
        setManifestUploaded(true);
        refetch();
        showToast("Passenger manifest successfully uploaded.", "success");
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [missionId, refetch]);

  useEffect(() => {
    if (!missionId) return;
    const subscription = supabase
      .channel("payment-status-updates")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "payment_states",
          filter: `mission_id=eq.${missionId}`,
        },
        (payload) => {
          refetch();
          if (payload.new && (payload.new as any).status === "active") {
            setLocalStatus("ACTIVATED");
            setLocalPaymentStatus("SETTLED");
          }
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(subscription);
    };
  }, [missionId, refetch]);

  useEffect(() => {
    if (missionId && sessionVerified && !inputEmail) {
      const stored = sessionStorage.getItem(`15d_email_${missionId}`);
      if (stored) setInputEmail(stored);
    }
  }, [missionId, sessionVerified]);

  const handleCompleteBrokerProtocol = () => {
    try {
      localStorage.setItem(`15d_broker_protocol_intro_v1_seen:${brokerDbRecord?.id || "broker"}`, "true");
    } catch {}
    setShowBrokerProtocol(false);
  };

  const handleGoogleSignIn = async () => {
    setAuthError("");
    setIsAuthenticating(true);
    try {
      let redirectUrl = window.location.origin + window.location.pathname;
      // Guarantee that Google OAuth returns to broker.15dwings.com.ng instead of 15dwings.com.ng
      if (
        window.location.hostname.includes("15dwings.com.ng") ||
        window.location.hostname.includes("15dwings")
      ) {
        redirectUrl = "https://broker.15dwings.com.ng" + window.location.pathname;
      }

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: redirectUrl,
          queryParams: {
            access_type: "offline",
            prompt: "consent",
          },
        },
      });
      if (error) throw error;
      if (data?.url) {
        window.location.href = data.url;
      }
    } catch (err: any) {
      setAuthError(err.message || "Failed to authenticate with Google.");
      setIsAuthenticating(false);
    }
  };

  const handleDirectSignIn = async () => {
    if (!inputEmail || !inputPassword) {
      setAuthError("Email and password are required.");
      return;
    }
    setAuthError("");
    setIsAuthenticating(true);
    try {
      // Supabase Auth is the sole credential authority. The broker record is resolved
      // from the verified auth user ID by syncBrokerSession after sign-in.
      const { data: supaData, error } = await supabase.auth.signInWithPassword({
        email: inputEmail,
        password: inputPassword,
      });

      if (error || !supaData?.session) {
        throw new Error(error?.message || "Invalid Supabase authentication credentials.");
      }

      // The auth-state listener confirms broker identity before exposing the dashboard.
    } catch (err: any) {
      setAuthError(err.message || "Access Denied: Unauthorized executive credential.");
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleSetTeamPassword = async () => {
    setAuthError("");
    if (teamPassword.length < 12 || teamPassword.length > 128 || /\s/.test(teamPassword)) {
      setAuthError("Use a password of 12–128 characters without spaces.");
      return;
    }
    if (teamPassword !== teamPasswordConfirm) {
      setAuthError("The password confirmation does not match.");
      return;
    }

    setIsAuthenticating(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        throw new Error("Your verified invitation session has expired. Open the latest invitation email again.");
      }

      const response = await fetch("/api/broker/team", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        cache: "no-store",
        body: JSON.stringify({ action: "set_password", password: teamPassword }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.message || payload?.error || "Your private password could not be established.");
      }

      setTeamPassword("");
      setTeamPasswordConfirm("");
      setInputPassword("");
      await supabase.auth.signOut();
      setAuthStep("LOGIN");
      setAuthError("Your private password is ready. Sign in with your individual work email and password.");
    } catch (err: any) {
      setAuthError(err?.message || "Unable to establish your employee password.");
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handlePasswordRecovery = async () => {
    const cleanEmail = inputEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setAuthError("Enter the work email address registered to your Broker account.");
      return;
    }
    setAuthError("");
    setIsAuthenticating(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: window.location.origin,
      });
      if (error) throw error;
      setAuthError("If this work email is registered, Supabase Auth has sent a secure password-recovery link.");
    } catch (err: any) {
      setAuthError(err?.message || "Password recovery could not be started.");
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleCompletePasswordRecovery = async () => {
    setAuthError("");
    if (recoveryPassword.length < 12 || recoveryPassword.length > 128 || /\s/.test(recoveryPassword)) {
      setAuthError("Use a password of 12–128 characters without spaces.");
      return;
    }
    if (recoveryPassword !== recoveryPasswordConfirm) {
      setAuthError("The password confirmation does not match.");
      return;
    }
    setIsAuthenticating(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: recoveryPassword, data: { force_password_change: false, password_change_required: false } });
      if (error) throw error;
      setRecoveryPassword("");
      setRecoveryPasswordConfirm("");
      await supabase.auth.signOut();
      setAuthStep("LOGIN");
      setAuthError("Your password has been reset. Sign in with your new credentials.");
    } catch (err: any) {
      setAuthError(err?.message || "Your password could not be reset.");
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleEmailSignUp = async () => {
    const cleanEmail = inputEmail.trim().toLowerCase();
    if (!cleanEmail || !inputPassword) {
      setAuthError("Email and password are required.");
      return;
    }
    if (inputPassword.length < 12 || inputPassword.length > 128 || /\s/.test(inputPassword)) {
      setAuthError("Use a password of 12–128 characters without spaces.");
      return;
    }
    setAuthError("");
    setIsAuthenticating(true);
    try {
      // Supabase Auth is the only registration and email-verification authority.
      // No browser-generated OTP, fallback token, or unauthenticated broker row is created.
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password: inputPassword,
        options: {
          data: { full_name: cleanEmail.split("@")[0] || "Broker" },
        },
      });
      if (error) throw error;

      if (data.session) {
        setAuthStep("PROFILE_SETUP");
      } else {
        setOtpDigits(["", "", "", "", "", ""]);
        setAuthStep("EMAIL_OTP");
        setAuthError("A verification code has been sent by Supabase Auth. Enter that code to activate your account.");
      }
    } catch (err: any) {
      setAuthError(err?.message || "Unable to create the broker account.");
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleProceedToOtp = () => {
    setAuthError("");
    if (!inputEmail) {
      setAuthError(
        "Email address is required for email verification during account creation.",
      );
      return;
    }
    setAuthStep("EMAIL_OTP");
  };

  const handleEmailOtpVerify = async () => {
    setAuthError("");
    const typedCode = otpDigits.join("").trim();
    const cleanEmail = inputEmail.trim().toLowerCase();
    if (!cleanEmail || !/^\d{6}$/.test(typedCode)) {
      setAuthError("Enter the six-digit verification code sent by Supabase Auth.");
      return;
    }
    setIsAuthenticating(true);
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: typedCode,
        type: "signup",
      });
      if (error || !data.session) {
        throw new Error(error?.message || "Supabase email verification did not establish an authenticated session.");
      }
      setAuthStep("PROFILE_SETUP");
    } catch (err: any) {
      setAuthError(err?.message || "Email verification failed.");
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleCompleteProfile = async () => {
    setAuthError("");
    if (!legalFirstName.trim() || !legalLastName.trim() || !organization.trim() || !dateOfBirth) {
      setAuthError("All profile fields (Legal First Name, Last Name, Organization, and Date of Birth) are required.");
      return;
    }

    const dob = new Date(dateOfBirth);
    const today = new Date();
    let age = today.getFullYear() - dob.getFullYear();
    const monthDifference = today.getMonth() - dob.getMonth();
    if (monthDifference < 0 || (monthDifference === 0 && today.getDate() < dob.getDate())) age--;
    if (age < 18) {
      setAuthError("Age verification failed: You must be at least 18 years of age to operate as an aviation broker.");
      return;
    }

    setIsAuthenticating(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user?.id) {
        throw new Error("Your verified Supabase session is missing. Sign in again before completing your profile.");
      }

      const { data: updatedBroker, error: updateError } = await supabase
        .from("brokers")
        .update({
          legal_first_name: legalFirstName.trim(),
          legal_last_name: legalLastName.trim(),
          full_name: `${legalFirstName.trim()} ${legalLastName.trim()}`,
          organization: organization.trim(),
          agency_name: organization.trim(),
          date_of_birth: dateOfBirth,
          theme_preference: dashboardTheme,
        })
        .eq("auth_user_id", session.user.id)
        .select("id")
        .maybeSingle();

      if (updateError || !updatedBroker?.id) {
        throw new Error(updateError?.message || "The authenticated broker profile could not be updated.");
      }

      localStorage.setItem("15d_broker_profile", JSON.stringify({
        email: session.user.email || inputEmail,
        brokerId: updatedBroker.id,
        legalFirstName: legalFirstName.trim(),
        legalLastName: legalLastName.trim(),
        organization: organization.trim(),
        dateOfBirth,
        themePreference: dashboardTheme,
        accountType: "INDIVIDUAL",
      }));
      localStorage.setItem("15d_profile_completed", "true");
      setBrokerDbRecord((prev) => ({
        ...prev,
        id: updatedBroker.id,
        email: session.user.email || inputEmail,
        legal_first_name: legalFirstName.trim(),
        legal_last_name: legalLastName.trim(),
        full_name: `${legalFirstName.trim()} ${legalLastName.trim()}`,
        organization: organization.trim(),
        company_name: organization.trim(),
        date_of_birth: dateOfBirth,
      }));
      setShowUserProfileModal(false);
    } catch (err: any) {
      setAuthError(err?.message || "Error saving profile details.");
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleCompleteBrokerOnboarding = () => {
    if (!brokerFirstName || !brokerSurname || !brokerCompany) {
      showToast(
        "Please complete all required broker verification fields.",
        "warning",
      );
      return;
    }
    try {
      localStorage.setItem("15d_broker_onboarded", "true");
      localStorage.setItem("15d_broker_company", brokerCompany);
    } catch {}
    setIsBrokerOnboarded(true);
    showToast(
      "Broker identity & carrier proof verified successfully!",
      "success",
    );
  };

  const handleOtpDigitChange = (index: number, val: string) => {
    const updated = [...otpDigits];
    updated[index] = val.slice(-1);
    setOtpDigits(updated);
    if (val && index < 5) {
      const nextEl = document.getElementById(`otp-input-${index + 1}`);
      if (nextEl) nextEl.focus();
    }
  };

  useEffect(() => {
    if (!sessionVerified) return;
    try {
      const hasCompletedProtocolIntro = localStorage.getItem(`15d_broker_protocol_intro_v1_seen:${brokerDbRecord?.id || "broker"}`);
      if (!hasCompletedProtocolIntro) setShowBrokerProtocol(true);
    } catch {
      setShowBrokerProtocol(true);
    }
  }, [sessionVerified, brokerDbRecord?.id]);

  useEffect(() => {
    if (!missionId || !sessionVerified) return;

    const syncWithEdge = async () => {
      try {
        await fetch(`/api/mission/${missionId}/init`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ missionId }),
        });
      } catch (e) {
        console.warn("Dynamic state synchronization heartbeat offline:", e);
      }
    };

    syncWithEdge();
    const interval = setInterval(syncWithEdge, 5000);
    return () => clearInterval(interval);
  }, [missionId, sessionVerified]);

  useEffect(() => {
    if (mission) {
      // Auto-lock configurations if not in setup phase
      if (!["ACCEPTED", "INTAKE_SUBMITTED"].includes(mission.status)) {
        setIsConfigLocked(true);
      } else if (mission.is_config_locked) {
        setIsConfigLocked(true);
      } else {
        setIsConfigLocked(isConfigLocked);
      }

      const checkManifest = async () => {
        try {
          const { data } = await supabase
            .from("passenger_manifest")
            .select("id")
            .eq("mission_id", mission.id);
          if (data && data.length > 0) {
            setManifestUploaded(true);
          }
        } catch (e) {}
      };
      checkManifest();
    }
  }, [mission]);

  const handleUpdateFlight = async () => {
    const depDateStr = parseDate(mission);
    let isWithin72Hours = false;
    if (
      depDateStr !== "Flexible Sequence" &&
      depDateStr !== "Timeline Establishing"
    ) {
      const depDate = new Date(depDateStr).getTime();
      const now = new Date().getTime();
      if (depDate - now < 72 * 60 * 60 * 1000) {
        isWithin72Hours = true;
      }
    }

    if (isWithin72Hours) {
      showToast(
        "Your flight is within 72 hours. Details are now locked. Please contact support.",
        "warning",
      );
      return;
    }

    showToast("Details submitted for review.", "info");
  };

  const handlePaymentAlert = async () => {
    if (!manifestUploaded) {
      showToast(
        "The passenger manifest has not been completed. Please complete Step 2 first.",
        "warning",
      );
      setActiveTab("manifest");
      return;
    }
    setShowReceiptUpload(true);
  };

  if (!sessionVerified) {
    return (
      <div className="relative min-h-screen bg-gradient-to-br from-purple-50 via-white to-purple-100 text-gray-900 flex items-center justify-center p-4 md:p-6 overflow-hidden">
        {/* Ambient Swirl Animation */}
        <div
          className="bg-swirl animate-orb-1"
          style={{
            left: "25%",
            top: "30%",
            width: "55vw",
            height: "55vw",
            background:
              "radial-gradient(circle, rgba(147, 51, 234, 0.15) 0%, rgba(24, 119, 242, 0.08) 60%, transparent 80%)",
          }}
        />
        <div
          className="bg-swirl animate-orb-2"
          style={{
            left: "75%",
            top: "65%",
            width: "50vw",
            height: "50vw",
            background:
              "radial-gradient(circle, rgba(24, 119, 242, 0.12) 0%, rgba(147, 51, 234, 0.08) 60%, transparent 80%)",
          }}
        />

        {/* Aviation Micro-Animation Background Layer */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden z-0">
          {/* Gliding Private Jet 1 */}
          <motion.div
            initial={{ x: "-10vw", y: "20vh", opacity: 0 }}
            animate={{ x: "110vw", y: "15vh", opacity: [0, 0.6, 0.6, 0] }}
            transition={{ duration: 18, repeat: Infinity, ease: "linear" }}
            className="absolute flex items-center gap-2 text-purple-700/30"
          >
            <Plane className="w-5 h-5 transform -rotate-12" />
            <div className="w-24 h-[1px] bg-gradient-to-r from-purple-600/40 to-transparent dashed" />
          </motion.div>

          {/* Gliding Private Jet 2 */}
          <motion.div
            initial={{ x: "110vw", y: "75vh", opacity: 0 }}
            animate={{ x: "-10vw", y: "70vh", opacity: [0, 0.5, 0.5, 0] }}
            transition={{ duration: 24, repeat: Infinity, ease: "linear", delay: 5 }}
            className="absolute flex items-center gap-2 text-blue-600/30 transform scale-x-[-1]"
          >
            <Plane className="w-6 h-6 transform rotate-6" />
            <div className="w-32 h-[1px] bg-gradient-to-r from-blue-600/40 to-transparent" />
          </motion.div>

          {/* Radar Sweep Arc */}
          <div className="absolute -top-32 -right-32 w-96 h-96 rounded-full border border-purple-300/30 flex items-center justify-center animate-spin" style={{ animationDuration: '30s' }}>
            <div className="w-full h-[1px] bg-purple-400/20" />
            <div className="absolute w-72 h-72 rounded-full border border-purple-200/20" />
          </div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 30, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="z-10 w-full max-w-md flex flex-col items-center pt-8 md:pt-14 pb-12"
        >
          {/* Header branding above card */}
          <div className="text-center space-y-3 mb-8 md:mb-12">
            <span className="hidden md:block font-sync uppercase text-[11px] text-purple-700 tracking-[0.35em] font-bold">
              15D WINGS
            </span>
            <h2 className="font-sync uppercase font-bold text-2xl md:text-3xl tracking-[0.22em] text-gray-950 pt-1">
              {authStep === "LOGIN"
                ? "FLIGHT BROKER"
                : authStep === "SIGNUP"
                  ? "CREATE BROKER ACCOUNT"
                  : authStep === "SET_TEAM_PASSWORD"
                    ? "SECURE YOUR ACCOUNT"
                    : authStep === "RESET_PASSWORD"
                      ? "SET NEW PASSWORD"
                      : authStep === "FORGOT_PASSWORD"
                        ? "PASSWORD RECOVERY"
                        : "EMAIL VERIFICATION"}
            </h2>
            <p className="font-sync uppercase text-purple-700 tracking-[0.3em] text-[10px] font-bold pt-1">
              {authStep === "LOGIN"
                ? "BROKER PORTAL LOGIN"
                : authStep === "SIGNUP"
                  ? "PHASE 1 REGISTRATION"
                  : authStep === "SET_TEAM_PASSWORD"
                    ? "INDIVIDUAL EMPLOYEE CREDENTIALS"
                    : authStep === "RESET_PASSWORD"
                      ? "SECURE CREDENTIAL RESET"
                      : authStep === "FORGOT_PASSWORD"
                        ? "RESET YOUR PASSWORD"
                        : "EMAIL OTP VERIFICATION"}
            </p>
          </div>

          <div className="p-8 md:p-10 rounded-[2.5rem] w-full space-y-6 border border-purple-200/90 bg-white/95 shadow-[0_25px_60px_-15px_rgba(100,50,200,0.12),0_0_0_1px_rgba(147,51,234,0.1)] backdrop-blur-xl relative overflow-hidden mt-2">
            <AnimatePresence mode="wait">
              {authStep === "LOGIN" ? (
                <motion.div
                  key="login-step"
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 10 }}
                  className="space-y-5"
                >
                  {/* Google Sign In Button */}
                  <button
                    onClick={handleGoogleSignIn}
                    className="w-full py-3.5 px-4 bg-white hover:bg-purple-50/80 border border-purple-200 rounded-2xl flex items-center justify-center gap-3 text-xs md:text-sm font-semibold text-gray-900 transition-all shadow-sm hover:shadow active:scale-[0.98] group cursor-pointer"
                  >
                    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                      />
                    </svg>
                    <span>Sign in with Google</span>
                  </button>

                  {/* Divider */}
                  <div className="relative flex items-center justify-center my-3">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-purple-200" />
                    </div>
                    <span className="relative bg-white px-4 text-[10px] text-gray-700 font-sync uppercase   font-bold">
                      ─── OR SIGN IN WITH EMAIL ───
                    </span>
                  </div>

                  {/* Email & Password Fields */}
                  <div className="space-y-4 text-left">
                    <div className="space-y-1.5">
                      <label className="font-sync uppercase text-[9px] text-gray-950 block ml-1   font-bold">
                        EMAIL ADDRESS
                      </label>
                      <input
                        type="email"
                        value={inputEmail}
                        onChange={(e) => setInputEmail(e.target.value)}
                        className="w-full border-2 border-purple-100 rounded-2xl px-4 py-3.5 font-lexend text-sm outline-none transition-all bg-purple-50/40 text-gray-950 font-medium focus:border-purple-600 focus:bg-white focus:ring-4 focus:ring-purple-100 placeholder:text-gray-400 shadow-sm"
                        placeholder="broker@charterdesk.com"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-sync uppercase text-[9px] text-gray-950 block ml-1   font-bold">
                        PASSWORD
                      </label>
                      <input
                        type="password"
                        value={inputPassword}
                        onChange={(e) => setInputPassword(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleDirectSignIn();
                        }}
                        className="w-full border-2 border-purple-100 rounded-2xl px-4 py-3.5 font-lexend text-sm outline-none transition-all bg-purple-50/40 text-gray-950 font-medium focus:border-purple-600 focus:bg-white focus:ring-4 focus:ring-purple-100 placeholder:text-gray-400 shadow-sm"
                        placeholder="••••••••••••••••"
                      />
                    </div>
                  </div>

                  {authError && (
                    <motion.p
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="text-xs text-center w-full text-red-600 font-semibold"
                    >
                      {authError}
                    </motion.p>
                  )}

                  <button
                    onClick={handleDirectSignIn}
                    disabled={isAuthenticating}
                    className="w-full py-4 rounded-2xl text-xs font-sync uppercase tracking-[0.25em] font-bold bg-purple-600 text-white hover:bg-purple-700 transition-all shadow-[0_10px_25px_rgba(147,51,234,0.35)] active:scale-[0.98] cursor-pointer"
                  >
                    {isAuthenticating ? "AUTHENTICATING..." : "SIGN IN"}
                  </button>

                  <div className="text-center">
                    <button
                      onClick={() => setAuthStep("FORGOT_PASSWORD")}
                      className="text-[10px] text-gray-500 hover:text-gray-900 font-medium transition-colors tracking-wide"
                    >
                      Forgot password?
                    </button>
                  </div>

                  <div className="pt-2 text-center">
                    <button
                      onClick={() => {
                        setAuthError("");
                        setAuthStep("SIGNUP");
                      }}
                      className="text-xs text-gray-700 hover:text-gray-950 font-medium transition-colors tracking-wide"
                    >
                      Don't have a broker account?{" "}
                      <span className="text-purple-700 font-bold underline decoration-purple-300 underline-offset-4">
                        Sign Up
                      </span>
                    </button>
                  </div>
                </motion.div>
              ) : authStep === "SIGNUP" ? (
                <motion.div
                  key="signup-step"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  className="space-y-5 text-left"
                >
                  <div className="space-y-4">
                    {/* Google Sign Up Button */}
                    <button
                      onClick={handleGoogleSignIn}
                      className="w-full py-3.5 px-4 bg-white hover:bg-purple-50/80 border border-purple-200 rounded-2xl flex items-center justify-center gap-3 text-xs md:text-sm font-semibold text-gray-900 transition-all shadow-sm hover:shadow active:scale-[0.98] group cursor-pointer"
                    >
                      <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                        />
                      </svg>
                      <span>Sign up with Google</span>
                    </button>

                    {/* Divider */}
                    <div className="relative flex items-center justify-center my-3">
                      <div className="absolute inset-0 flex items-center">
                        <div className="w-full border-t border-purple-200" />
                      </div>
                      <span className="relative bg-white px-4 text-[10px] text-gray-700 font-sync uppercase   font-bold">
                        ─── OR SIGN UP WITH EMAIL ───
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-sync uppercase text-[9px] text-gray-950 block ml-1   font-bold">
                        WORK EMAIL ADDRESS
                      </label>
                      <input
                        type="email"
                        value={inputEmail}
                        onChange={(e) => setInputEmail(e.target.value)}
                        className="w-full border-2 border-purple-100 rounded-2xl px-4 py-3.5 font-lexend text-sm outline-none transition-all bg-purple-50/40 text-gray-950 font-medium focus:border-purple-600 focus:bg-white focus:ring-4 focus:ring-purple-100 placeholder:text-gray-400 shadow-sm"
                        placeholder="broker@charterdesk.com"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-sync uppercase text-[9px] text-gray-950 block ml-1   font-bold">
                        PASSWORD
                      </label>
                      <input
                        type="password"
                        value={inputPassword}
                        onChange={(e) => setInputPassword(e.target.value)}
                        className="w-full border-2 border-purple-100 rounded-2xl px-4 py-3.5 font-lexend text-sm outline-none transition-all bg-purple-50/40 text-gray-950 font-medium focus:border-purple-600 focus:bg-white focus:ring-4 focus:ring-purple-100 placeholder:text-gray-400 shadow-sm"
                        placeholder="••••••••••••••••"
                      />
                    </div>
                  </div>

                  {authError && (
                    <motion.p
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="text-xs text-center w-full text-red-600 font-semibold"
                    >
                      {authError}
                    </motion.p>
                  )}

                  <div className="space-y-2 pt-2">
                    <button
                      onClick={handleEmailSignUp}
                      disabled={isAuthenticating}
                      className="w-full py-4 rounded-2xl text-xs font-sync uppercase tracking-[0.25em] font-bold bg-purple-600 text-white hover:bg-purple-700 transition-all shadow-[0_10px_25px_rgba(147,51,234,0.35)] active:scale-[0.98] cursor-pointer"
                    >
                      {isAuthenticating
                        ? "CREATING ACCOUNT..."
                        : "CREATE ACCOUNT"}
                    </button>

                    <button
                      onClick={() => setAuthStep("LOGIN")}
                      className="w-full py-2 text-xs font-sync uppercase   text-gray-700 hover:text-gray-950 transition-colors text-center font-semibold"
                    >
                      ← BACK TO SIGN IN
                    </button>
                  </div>
                </motion.div>
               ) : authStep === "EMAIL_OTP" ? (
                <motion.div
                  key="email-otp-step"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  className="space-y-5 text-left"
                >
                  <div className="space-y-1.5">
                    <label className="font-sync uppercase text-[9px] text-gray-950 block ml-1   font-bold">
                      {inputEmail ? `EMAIL ADDRESS (${inputEmail})` : `PHONE NUMBER (${countryCode} ${inputPhone || "801 234 5678"})`}
                    </label>
                  </div>

                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <label className="font-sync uppercase text-[9px] text-gray-950 block ml-1   font-bold">
                        {inputEmail ? "EMAIL VERIFICATION CODE (OTP)" : "SMS VERIFICATION CODE"}
                      </label>
                    </div>

                    <div className="grid grid-cols-6 gap-2 my-2">
                      {otpDigits.map((digit, idx) => (
                        <input
                          key={idx}
                          id={`otp-input-${idx}`}
                          type="text"
                          maxLength={1}
                          value={digit}
                          onChange={(e) =>
                            handleOtpDigitChange(idx, e.target.value)
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Backspace" && !digit && idx > 0) {
                              const prevInput = document.getElementById(
                                `otp-input-${idx - 1}`,
                              );
                              if (prevInput) prevInput.focus();
                            }
                          }}
                          className="w-full h-12 text-center bg-purple-50/40 border-2 border-purple-200 rounded-xl text-lg font-mono font-bold text-purple-700 focus:border-purple-600 focus:bg-white focus:ring-4 focus:ring-purple-100 outline-none transition-all shadow-inner"
                        />
                      ))}
                    </div>
                  </div>

                  {authError && (
                    <motion.p
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="text-xs text-center w-full text-red-600 font-semibold"
                    >
                      {authError}
                    </motion.p>
                  )}

                  <div className="space-y-2 pt-2">
                    <button
                      onClick={handleEmailOtpVerify}
                      disabled={isAuthenticating}
                      className="w-full py-4 rounded-2xl text-xs font-sync uppercase tracking-[0.25em] font-bold bg-purple-600 text-white hover:bg-purple-700 transition-all shadow-[0_10px_25px_rgba(147,51,234,0.35)] active:scale-[0.98] cursor-pointer"
                    >
                      {isAuthenticating ? "VERIFYING..." : "VERIFY & PROCEED"}
                    </button>

                    <button
                      onClick={() => setAuthStep("SIGNUP")}
                      className="w-full py-2 text-xs font-sync uppercase   text-gray-700 hover:text-gray-950 transition-colors text-center font-semibold"
                    >
                      ← EDIT REGISTRATION INFO
                    </button>
                  </div>
                </motion.div>
              ) : authStep === "FORGOT_PASSWORD" ? (
                <motion.div
                  key="forgot-password-step"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  className="space-y-5 text-left"
                >
                  <div className="space-y-1.5">
                    <label className="font-sync uppercase text-[9px] text-gray-950 block ml-1 font-bold">
                      WORK EMAIL ADDRESS
                    </label>
                    <input
                      type="email"
                      value={inputEmail}
                      onChange={(e) => setInputEmail(e.target.value)}
                      className="w-full border-2 border-purple-100 rounded-2xl px-4 py-3.5 font-lexend text-sm outline-none transition-all bg-purple-50/40 text-gray-950 font-medium focus:border-purple-600 focus:bg-white focus:ring-4 focus:ring-purple-100 placeholder:text-gray-400 shadow-sm"
                      placeholder="broker@charterdesk.com"
                    />
                  </div>
                  
                  {authError && (
                    <motion.p
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="text-xs text-center w-full text-red-600 font-semibold"
                    >
                      {authError}
                    </motion.p>
                  )}

                  <div className="space-y-2 pt-2">
                    <button
                      onClick={handlePasswordRecovery}
                      disabled={isAuthenticating}
                      className="w-full py-4 rounded-2xl text-xs font-sync uppercase tracking-[0.25em] font-bold bg-purple-600 text-white hover:bg-purple-700 transition-all shadow-[0_10px_25px_rgba(147,51,234,0.35)] active:scale-[0.98] cursor-pointer"
                    >
                      {isAuthenticating ? "SENDING..." : "SEND RECOVERY LINK"}
                    </button>

                    <button
                      onClick={() => setAuthStep("LOGIN")}
                      className="w-full py-2 text-xs font-sync uppercase text-gray-700 hover:text-gray-950 transition-colors text-center font-semibold"
                    >
                      ← BACK TO LOGIN
                    </button>
                  </div>
                </motion.div>
              ) : authStep === "RESET_PASSWORD" ? (
                <motion.div
                  key="reset-password-step"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  className="space-y-5 text-left"
                >
                  <div className="space-y-1">
                    <h3 className="font-sync uppercase text-[11px] font-bold tracking-wider text-gray-950">Choose a new password</h3>
                    <p className="font-lexend text-xs leading-relaxed text-gray-600">Use a private password that is not shared with another broker or employee.</p>
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-sync uppercase text-[9px] text-gray-950 block ml-1 font-bold">NEW PASSWORD</label>
                    <input type="password" autoComplete="new-password" value={recoveryPassword} onChange={(e) => setRecoveryPassword(e.target.value)} className="w-full border-2 border-purple-100 rounded-2xl px-4 py-3.5 font-lexend text-sm outline-none bg-purple-50/40 text-gray-950 font-medium focus:border-purple-600 focus:bg-white" placeholder="At least 12 characters" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-sync uppercase text-[9px] text-gray-950 block ml-1 font-bold">CONFIRM PASSWORD</label>
                    <input type="password" autoComplete="new-password" value={recoveryPasswordConfirm} onChange={(e) => setRecoveryPasswordConfirm(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") handleCompletePasswordRecovery(); }} className="w-full border-2 border-purple-100 rounded-2xl px-4 py-3.5 font-lexend text-sm outline-none bg-purple-50/40 text-gray-950 font-medium focus:border-purple-600 focus:bg-white" placeholder="Repeat your new password" />
                  </div>
                  {authError && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-xs text-center w-full text-red-600 font-semibold">{authError}</motion.p>}
                  <button type="button" onClick={handleCompletePasswordRecovery} disabled={isAuthenticating || recoveryPassword.length < 12 || recoveryPassword !== recoveryPasswordConfirm} className="w-full py-4 rounded-2xl text-xs font-sync uppercase tracking-[0.25em] font-bold bg-purple-600 text-white hover:bg-purple-700 transition-all shadow-[0_10px_25px_rgba(147,51,234,0.35)] active:scale-[0.98] disabled:opacity-50">
                    {isAuthenticating ? "UPDATING PASSWORD..." : "UPDATE PASSWORD"}
                  </button>
                </motion.div>
              ) : authStep === "SET_TEAM_PASSWORD" ? (
                <motion.div
                  key="set-team-password-step"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  className="space-y-5 text-left"
                >
                  <div className="space-y-1">
                    <h3 className="font-sync uppercase text-[11px] font-bold tracking-wider text-gray-950">Create your individual password</h3>
                    <p className="font-lexend text-xs leading-relaxed text-gray-600">
                      This account belongs to you, not to the organisation administrator. Do not share this password with another broker or employee.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-sync uppercase text-[9px] text-gray-950 block ml-1 font-bold">NEW PASSWORD</label>
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={teamPassword}
                      onChange={(e) => setTeamPassword(e.target.value)}
                      className="w-full border-2 border-purple-100 rounded-2xl px-4 py-3.5 font-lexend text-sm outline-none bg-purple-50/40 text-gray-950 font-medium focus:border-purple-600 focus:bg-white"
                      placeholder="At least 12 characters"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-sync uppercase text-[9px] text-gray-950 block ml-1 font-bold">CONFIRM PASSWORD</label>
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={teamPasswordConfirm}
                      onChange={(e) => setTeamPasswordConfirm(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") handleSetTeamPassword(); }}
                      className="w-full border-2 border-purple-100 rounded-2xl px-4 py-3.5 font-lexend text-sm outline-none bg-purple-50/40 text-gray-950 font-medium focus:border-purple-600 focus:bg-white"
                      placeholder="Repeat your new password"
                    />
                  </div>
                  {authError && (
                    <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-xs text-center w-full text-red-600 font-semibold">
                      {authError}
                    </motion.p>
                  )}
                  <button
                    type="button"
                    onClick={handleSetTeamPassword}
                    disabled={isAuthenticating || teamPassword.length < 12 || teamPassword !== teamPasswordConfirm}
                    className="w-full py-4 rounded-2xl text-xs font-sync uppercase tracking-[0.25em] font-bold bg-purple-600 text-white hover:bg-purple-700 transition-all shadow-[0_10px_25px_rgba(147,51,234,0.35)] active:scale-[0.98] disabled:opacity-50"
                  >
                    {isAuthenticating ? "SECURING ACCOUNT..." : "SET PASSWORD & CONTINUE"}
                  </button>
                </motion.div>
              ) : (
                <motion.div
                  key="profile-step"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  className="space-y-4 text-left"
                >
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="font-sync uppercase text-[9px] text-gray-950 block ml-1 font-bold">
                        LEGAL FIRST NAME *
                      </label>
                      <input
                        type="text"
                        value={legalFirstName}
                        onChange={(e) => setLegalFirstName(e.target.value)}
                        placeholder="Precious"
                        className="w-full border-2 border-purple-100 rounded-xl px-3 py-2.5 font-lexend text-xs outline-none bg-purple-50/40 text-gray-950 font-medium focus:border-purple-600 focus:bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="font-sync uppercase text-[9px] text-gray-950 block ml-1 font-bold">
                        LEGAL LAST NAME *
                      </label>
                      <input
                        type="text"
                        value={legalLastName}
                        onChange={(e) => setLegalLastName(e.target.value)}
                        placeholder="Ubadike"
                        className="w-full border-2 border-purple-100 rounded-xl px-3 py-2.5 font-lexend text-xs outline-none bg-purple-50/40 text-gray-950 font-medium focus:border-purple-600 focus:bg-white"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="font-sync uppercase text-[9px] text-gray-950 block ml-1 font-bold">
                      ORGANIZATION / AGENCY *
                    </label>
                    <input
                      type="text"
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                      placeholder="15D Executive Aviation Ltd"
                      className="w-full border-2 border-purple-100 rounded-xl px-3.5 py-2.5 font-lexend text-xs outline-none bg-purple-50/40 text-gray-950 font-medium focus:border-purple-600 focus:bg-white"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-sync uppercase text-[9px] text-gray-950 block ml-1 font-bold">
                      DATE OF BIRTH (MUST BE 18+) *
                    </label>
                    <input
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className="w-full border-2 border-purple-100 rounded-xl px-3.5 py-2.5 font-lexend text-xs outline-none bg-purple-50/40 text-gray-950 font-medium focus:border-purple-600 focus:bg-white"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-sync uppercase text-[9px] text-gray-950 block ml-1 font-bold">
                      DASHBOARD & TEMPLATE THEME
                    </label>
                    <select
                      value={dashboardTheme}
                      onChange={(e) => setDashboardTheme(e.target.value)}
                      className="w-full border-2 border-purple-100 rounded-xl px-3.5 py-2.5 font-lexend text-xs outline-none bg-purple-50/40 text-gray-950 font-medium focus:border-purple-600 focus:bg-white"
                    >
                      <option value="EXECUTIVE_DARK">Executive Dark (Default 15D Wings)</option>
                      <option value="ULTRA_LUXURY_GOLD">Ultra Luxury Gold & Purple</option>
                      <option value="CORPORATE_PLATINUM">Corporate Platinum White</option>
                    </select>
                  </div>

                  {authError && (
                    <motion.p
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="text-xs text-center w-full text-red-600 font-semibold pt-1"
                    >
                      {authError}
                    </motion.p>
                  )}

                  <div className="space-y-2 pt-2">
                    <button
                      onClick={handleCompleteProfile}
                      disabled={isAuthenticating}
                      className="w-full py-4 rounded-2xl text-xs font-sync uppercase tracking-[0.25em] font-bold bg-purple-600 text-white hover:bg-purple-700 transition-all shadow-[0_10px_25px_rgba(147,51,234,0.35)] active:scale-[0.98] cursor-pointer"
                    >
                      {isAuthenticating ? "SAVING & LAUNCHING..." : "COMPLETE PROFILE & LAUNCH WORKSPACE"}
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <RegulatoryDisclaimer />
          
          <div className="flex items-center justify-center gap-6 mt-6 text-xs text-purple-600/70 font-mono">
            <a href="/tos" className="hover:text-purple-600 underline underline-offset-4 transition-colors">
              Terms of Service (ToS)
            </a>
            <span>•</span>
            <a href="/privacy" className="hover:text-purple-600 underline underline-offset-4 transition-colors">
              Privacy Policy
            </a>
          </div>
        </motion.div>
      </div>
    );
  }

  const { dep, dest } = parseLegs(mission || {});
  const statusText = translateStatus(mission?.status);
  const isSetupPhase = ["ACCEPTED", "INTAKE_SUBMITTED"].includes(
    mission?.status || "",
  );

  const handleManifestUpload = () => {
    if (manifestUploaded || isUploadingManifest) return;
    setShowManifestIframe(true);
  };

  const dynamicDeposit = mission?.upfront_deposit
    ? Number(mission.upfront_deposit)
    : mission?.commitment_activation_fee
      ? Number(mission.commitment_activation_fee)
      : 0;
  const remainingBalance =
    mission?.outstanding_balance !== undefined &&
    mission?.outstanding_balance !== null
      ? Number(mission.outstanding_balance)
      : mission?.gross_operator_quote
        ? Number(mission.gross_operator_quote) - dynamicDeposit
        : 0;

  const totalVerifiedCost = mission?.gross_operator_quote
    ? Number(mission.gross_operator_quote)
    : remainingBalance + dynamicDeposit;

  let isWithin72Hours = false;
  const depDateStr = parseDate(mission || {});
  if (
    depDateStr !== "Flexible Sequence" &&
    depDateStr !== "Timeline Establishing"
  ) {
    const depDate = new Date(depDateStr).getTime();
    const now = new Date().getTime();
    if (depDate - now < 72 * 60 * 60 * 1000) {
      isWithin72Hours = true;
    }
  }

  if (mission?.status === "COMPLETED") {
    return (
      <div className="min-h-screen bg-[#0a0a0a] text-gray-900 font-lexend flex flex-col items-center justify-center p-6 text-center">
        <div className="w-16 h-16 bg-purple-600/20 rounded-full flex items-center justify-center mb-6">
          <CheckCircle2 className="w-8 h-8 text-purple-600" />
        </div>
        <h1 className="text-3xl md:text-4xl font-light mb-4 text-gray-900/90">
          Flight Completed
        </h1>
        <p className="text-gray-600 font-light mb-12 max-w-md mx-auto leading-relaxed text-sm">
          Your flight was a success! Create an account to save your history and
          preferences for future bookings.
        </p>

        <div className="w-full max-w-sm space-y-4 bg-white/[0.02] p-8 rounded-[2rem] border border-purple-100">
          <button
            onClick={() =>
              showToast(
                "Google Auth not fully implemented in preview environment",
                "info",
              )
            }
            className="w-full bg-white text-black py-4 rounded-xl text-xs font-light hover:bg-gray-200 transition-all flex items-center justify-center gap-3"
          >
            <img
              src="https://www.svgrepo.com/show/475656/google-color.svg"
              className="w-4 h-4"
              alt="Google"
            />
            Continue with Google
          </button>

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-purple-200"></div>
            </div>
            <div className="relative flex justify-center text-[10px] font-lexend  ">
              <span className="bg-[#111] px-2 text-gray-500">OR</span>
            </div>
          </div>

          <button
            onClick={() =>
              showToast(
                "Password creation not fully implemented in preview environment",
                "info",
              )
            }
            className="w-full bg-white/90 text-gray-900 border border-purple-200 py-4 rounded-xl text-xs font-light hover:bg-purple-100 transition-all"
          >
            Create Password
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-gradient-to-br from-purple-50 via-white to-purple-100 text-gray-900  pt-24 pb-20 px-4 md:px-8">
      {/* Background jet interior overlay (subtle) */}
      <div
        className="fixed inset-0 z-0 opacity-[0.03] pointer-events-none bg-cover bg-center mix-blend-multiply"
        style={{
          backgroundImage:
            "url('/src/assets/images/private_jet_interior_light_1787553612955.jpg')",
        }}
      />
      <div className="relative z-10">
        {/* Premium Toast Overlays */}
        <div className="fixed top-6 right-6 z-[300] flex flex-col gap-3 max-w-md w-full pointer-events-none">
          <AnimatePresence>
            {toasts.map((t) => (
              <motion.div
                key={t.id}
                initial={{ opacity: 0, y: -20, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{
                  opacity: 0,
                  scale: 0.95,
                  transition: { duration: 0.2 },
                }}
                className="pointer-events-auto w-full p-4 rounded-2xl glass-vip border shadow-2xl flex items-start gap-3 backdrop-blur-[10px]"
                style={{
                  borderColor:
                    t.type === "success"
                      ? "rgba(16, 185, 129, 0.2)"
                      : t.type === "error"
                        ? "rgba(239, 68, 68, 0.2)"
                        : t.type === "warning"
                          ? "rgba(245, 158, 11, 0.2)"
                          : "rgba(59, 130, 246, 0.2)",
                  background:
                    "linear-gradient(135deg, rgba(10,10,10,0.9) 0%, rgba(20,20,20,0.95) 100%)",
                }}
              >
                {t.type === "success" && (
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                )}
                {t.type === "error" && (
                  <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
                )}
                {t.type === "warning" && (
                  <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                )}
                {t.type === "info" && (
                  <Clock className="w-5 h-5 text-purple-600 shrink-0 mt-0.5" />
                )}

                <div className="flex-1">
                  <p className="text-xs text-gray-900/90 font-light leading-relaxed">
                    {t.message}
                  </p>
                </div>
                <button
                  onClick={() =>
                    setToasts((prev) => prev.filter((item) => item.id !== t.id))
                  }
                  className="text-gray-900/40 hover:text-gray-900/80 transition-colors p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        <div className="relative z-10 w-full h-full">
          <AnimatePresence>
            {showBrokerProtocol && (
              <BrokerProtocolGuide mode="modal" onComplete={handleCompleteBrokerProtocol} />
            )}

            {showExperienceIframe && (
              <motion.div
                key="modal-experiences-portal"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[200] bg-white/40 backdrop-blur-[10px] flex flex-col"
              >
                <div className="flex justify-between items-center p-4 md:px-8 border-b border-purple-200 bg-white">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => setShowExperienceIframe(false)}
                      className="p-2.5 bg-purple-100 hover:bg-white/20 text-gray-900 rounded-xl flex items-center gap-2 text-xs    transition-all border border-white/15 cursor-pointer active:scale-95 shadow-md"
                      title="Back to Broker Portal"
                    >
                      <ArrowLeft className="w-4 h-4 text-gray-900" />
                      <span className="hidden sm:inline">BACK</span>
                    </button>
                    <h3 className="text-gray-900    text-sm ">
                      15D EXPERIENCES PORTAL
                    </h3>
                  </div>
                  <button
                    onClick={() => setShowExperienceIframe(false)}
                    className="p-3 bg-purple-50 hover:bg-purple-100 rounded-full transition-colors cursor-pointer"
                    title="Close"
                  >
                    <X className="w-5 h-5 text-gray-900" />
                  </button>
                </div>
                <div className="flex-1 w-full bg-white">
                  <iframe
                    src="https://experience.15dwings.com.ng"
                    className="w-full h-full border-none"
                    title="15D Experiences"
                  />
                </div>
              </motion.div>
            )}

            {showBookFlightIframe && (
              <PremiumBookFlightPanel
                key="modal-book-flight-panel"
                onClose={() => setShowBookFlightIframe(false)}
                sessionVerified={sessionVerified}
                onLoginRequest={() => {
                  setShowBookFlightIframe(false);
                  setAuthStep("LOGIN");
                  setSessionVerified(false);
                }}
                onSuccess={(reqId) => {
                  setShowBookFlightIframe(false);
                  setSearchParams({ missionId: reqId });
                  refetch();
                }}
              />
            )}

            {showRescheduleIframe && (
              <motion.div
                key="modal-reschedule-flight"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[200] bg-white/40 backdrop-blur-[10px] flex flex-col items-center justify-center p-4 overflow-y-auto"
              >
                <div className="w-full max-w-2xl max-h-[95vh] overflow-y-auto bg-white rounded-3xl border border-purple-200 shadow-2xl flex flex-col my-auto scrollbar-hide">
                  <div className="flex justify-between items-center p-6 border-b border-purple-200 bg-white sticky top-0 z-10">
                    <h3 className="text-gray-900  font-bold   text-sm ">
                      Reschedule Flight
                    </h3>
                    <button
                      onClick={() => setShowRescheduleIframe(false)}
                      className="p-2 bg-purple-50 hover:bg-purple-100 rounded-full transition-colors"
                    >
                      <X className="w-4 h-4 text-gray-900" />
                    </button>
                  </div>
                  <div className="flex-1 w-full bg-white relative">
                    <RescheduleFlightForm
                      mission={mission}
                      onSuccess={() => {
                        setShowRescheduleIframe(false);
                        showToast(
                          "Flight successfully rescheduled! Your timeline & specifications have been updated.",
                          "success",
                        );
                      }}
                    />
                  </div>
                </div>
              </motion.div>
            )}

            {showAircraftIframe && (
              <motion.div
                key="modal-aircraft-selection"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[200] bg-white/40 backdrop-blur-[10px] flex flex-col items-center justify-center p-4 overflow-y-auto"
              >
                <div className="w-full max-w-2xl max-h-[95vh] overflow-y-auto bg-white rounded-3xl border border-purple-200 shadow-2xl flex flex-col my-auto scrollbar-hide">
                  <div className="flex justify-between items-center p-6 border-b border-purple-200 bg-white sticky top-0 z-10">
                    <h3 className="text-gray-900  font-bold   text-sm ">
                      Select Aircraft
                    </h3>
                    <button
                      onClick={() => setShowAircraftIframe(false)}
                      className="p-2 bg-purple-50 hover:bg-purple-100 rounded-full transition-colors"
                    >
                      <X className="w-4 h-4 text-gray-900" />
                    </button>
                  </div>
                  <div className="flex-1 w-full bg-white relative">
                    <AircraftSelectionForm
                      mission={mission}
                      onSuccess={() => {
                        setShowAircraftIframe(false);
                        refetch();
                        // @ts-ignore
                        queryClient.invalidateQueries([
                          "mission_aircraft_portal",
                          missionId,
                        ]);
                      }}
                    />
                  </div>
                </div>
              </motion.div>
            )}

            {showManifestIframe && (
              <motion.div
                key="modal-manifest-upload"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[200] bg-white/40 backdrop-blur-[10px] flex flex-col items-center justify-center p-4 overflow-y-auto"
              >
                <div className="w-full max-w-2xl max-h-[95vh] overflow-y-auto bg-white rounded-3xl border border-purple-200 shadow-2xl flex flex-col my-auto scrollbar-hide">
                  <div className="flex justify-between items-center p-6 border-b border-purple-200 bg-white sticky top-0 z-10">
                    <h3 className="text-gray-900  font-bold   text-sm ">
                      Passenger Manifest
                    </h3>
                    <button
                      onClick={() => setShowManifestIframe(false)}
                      className="p-2 bg-purple-50 hover:bg-purple-100 rounded-full transition-colors"
                    >
                      <X className="w-4 h-4 text-gray-900" />
                    </button>
                  </div>
                  <div className="flex-1 w-full bg-white relative">
                    <PassengerManifestForm
                      missionId={missionId!}
                      onSuccess={() => {
                        setShowManifestIframe(false);
                        refetch();
                        setManifestUploaded(true);
                        showToast(
                          "Passenger manifest successfully uploaded.",
                          "success",
                        );
                      }}
                    />
                  </div>
                </div>
              </motion.div>
            )}

            {showReceiptUpload && (
              <motion.div
                key="modal-receipt-upload"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[200] bg-white/40 backdrop-blur-[10px] flex flex-col items-center justify-center p-4"
              >
                <div className="w-full max-w-lg glass-vip rounded-3xl overflow-hidden border border-purple-200 shadow-2xl">
                  <div className="flex justify-end p-4">
                    <button
                      onClick={() => setShowReceiptUpload(false)}
                      className="p-2 bg-purple-50 hover:bg-purple-100 rounded-full transition-colors"
                    >
                      <X className="w-4 h-4 text-gray-900" />
                    </button>
                  </div>
                  <PaymentReceiptForm
                    missionId={missionId!}
                    onSuccess={() => {
                      setLocalStatus("AWAITING_CONFIRMATION");
                      setLocalPaymentStatus("CONFIRMING");
                      setShowReceiptUpload(false);
                      refetch();
                      showToast(
                        "Payment receipt uploaded. We are reviewing your booking.",
                        "success",
                      );
                    }}
                    onSkip={async () => {
                      setLocalStatus("AWAITING_CONFIRMATION");
                      setLocalPaymentStatus("CONFIRMING");
                      setShowReceiptUpload(false);
                      try {
                        const { error } = await supabase
                          .from("missions")
                          .update({
                            payment_status: "CONFIRMING",
                            status: "AWAITING_CONFIRMATION",
                          })
                          .eq("id", missionId);

                        await supabase.from("payment_states").upsert(
                          {
                            mission_id: missionId,
                            status: "awaiting_payment",
                            updated_at: new Date().toISOString(),
                          },
                          { onConflict: "mission_id" },
                        );

                        try {
                          await fetch("/api/mail/send-funding-notice", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ missionId }),
                          });
                        } catch (mailErr) {
                          console.warn("Mail dispatch deferred:", mailErr);
                        }

                        if (error) {
                          console.warn(
                            "Supabase RLS Error during status update:",
                            error.message,
                          );
                        }
                      } catch (err: any) {
                        console.error(
                          "Failed to update status on skip:",
                          err.message,
                        );
                      }
                      refetch();
                      showToast("We are reviewing your booking.", "info");
                    }}
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {}
          <div className="max-w-4xl mx-auto space-y-12">
            <header className="flex flex-col items-start justify-start gap-8 pt-4 w-full">
              {/* Top Navigation Row: Hamburger + Profile Menu */}
              <div className="flex items-center justify-between w-full">
                <button
                  onClick={() => setShowIOSMenu(true)}
                  className="px-3.5 py-2.5 rounded-2xl bg-white border border-purple-200 hover:border-purple-400 hover:bg-purple-50 text-gray-900 text-xs font-sync uppercase font-bold transition-all shadow-sm flex items-center gap-2 cursor-pointer active:scale-95 group shrink-0"
                  title="Open Complete Feature Menu"
                >
                  <Menu className="w-4 h-4 text-purple-600 group-hover:scale-110 transition-transform" />
                  <span className="hidden sm:inline">ALL FEATURES</span>
                  <span className="sm:hidden">MENU</span>
                </button>

                <div className="flex items-center gap-3">
                  <UserMenu
                    userEmail={brokerDbRecord?.email || inputEmail || ""}
                    onOpenProfile={() => setShowUserProfileModal(true)}
                  />
                </div>
              </div>

              <div className="space-y-1 text-left flex flex-col sm:flex-row sm:items-center justify-between w-full gap-4">
                <h1 className=" text-2xl sm:text-4xl md:text-5xl font-bold tracking-tight text-gray-900  flex items-center gap-2 sm:gap-4">
                  flight concierge desk ✨
                </h1>
                {/* Visual verification status badge indicating when the fleet and empty legs data has been successfully verified */}
                <div className="flex items-center">
                  <button
                    type="button"
                    onClick={() => setShowAOCModal(true)}
                    className="cursor-pointer hover:opacity-90 transition-all active:scale-95"
                    title="Click to view broker clearance and operator verification"
                  >
                    {hasVerifiedOperator ? (
                      <span className="px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-medium flex items-center gap-1.5 shadow-xs">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        <span>Fleet Radar Verified</span>
                      </span>
                    ) : (
                      <span className="px-3 py-1.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-xs font-medium flex items-center gap-1.5 shadow-xs">
                        <ShieldAlert className="w-4 h-4 text-amber-600" />
                        <span>Pending Fleet Verification • Check Status</span>
                      </span>
                    )}
                  </button>
                </div>
              </div>
            </header>

            {/* Welcome Graphic Card */}
            <div
              className="w-full rounded-[2rem] bg-white shadow-xl border border-purple-100 overflow-hidden flex flex-col md:flex-row relative mt-8"
              style={{ backgroundColor: "#ffffff" }}
            >
              <div
                className="p-8 md:p-12 flex-1 flex flex-col justify-center z-10 bg-white"
                style={{ backgroundColor: "#ffffff" }}
              >
                <h2 className="text-3xl font-bold text-gray-900 tracking-tight mb-4">
                  {legalFirstName
                    ? `Welcome back, ${legalFirstName}, to your luxury command center.`
                    : "Welcome back to your luxury command center."}
                </h2>
                <p className="text-gray-600 text-lg leading-relaxed max-w-lg">
                  Everything you need to orchestrate seamless, world-class
                  aviation experiences for your clients in one vibrant place.
                </p>
              </div>
              <div
                className="w-full md:w-1/3 aspect-square md:aspect-auto relative min-h-[250px] bg-white"
                style={{ backgroundColor: "#ffffff" }}
              >
                <img
                  src={jetIllustration}
                  alt="Luxury Jet Graphic"
                  className="absolute inset-0 w-full h-full object-cover object-center mix-blend-multiply"
                />
              </div>
            </div>

            {/* UNIFIED NOTIFICATION CENTER DRAWER */}
            <AnimatePresence>
              {showNotifications && (
                <div key="unified-notification-drawer-container">
                  {/* Backdrop overlay */}
                  <motion.div
                    key="notif-backdrop"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => setShowNotifications(false)}
                    className="fixed inset-0 z-[150] bg-white/80 backdrop-blur-md backdrop-blur-[10px]"
                  />

                  {/* Sidebar Panel */}
                  <motion.div
                    key="notif-sidebar"
                    initial={{ x: "100%" }}
                    animate={{ x: 0 }}
                    exit={{ x: "100%" }}
                    transition={{ type: "spring", damping: 25, stiffness: 200 }}
                    className="fixed right-0 top-0 bottom-0 w-full max-w-md z-[160] bg-white border-l border-purple-200 shadow-2xl p-6 flex flex-col justify-between"
                  >
                    <div className="flex flex-col h-full">
                      {/* Header */}
                      <div className="flex items-center justify-between pb-6 border-b border-purple-100">
                        <div className="space-y-1">
                          <h3 className="text-lg font-light tracking-tight text-gray-900 flex items-center gap-2">
                            <Bell className="w-4 h-4 text-purple-600" />
                            Unified Alerts
                          </h3>
                          <p className=" text-[8px] text-gray-500 tracking-[0.2em] ">
                            System Alerts • Directives • Chat
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => {
                              const updated = notifications.map((n) => ({
                                ...n,
                                read: true,
                              }));
                              setNotifications(updated);
                              localStorage.setItem(
                                `notifications_${mission?.id || missionId || 'general'}`,
                                JSON.stringify(updated),
                              );
                            }}
                            className="px-3 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-[9px]     text-gray-600 hover:text-gray-900 transition-all cursor-pointer"
                          >
                            Mark all read
                          </button>
                          <button
                            onClick={() => setShowNotifications(false)}
                            className="p-2 bg-purple-50 hover:bg-purple-100 rounded-full transition-colors cursor-pointer"
                          >
                            <X className="w-4 h-4 text-gray-900" />
                          </button>
                        </div>
                      </div>

                      {/* Alert list - Persistent Log Scroll */}
                      <div className="flex-1 overflow-y-auto py-6 space-y-4 pr-1 custom-scrollbar">
                        {notifications.length === 0 ? (
                          <div className="text-center py-12 space-y-2">
                            <p className="text-gray-500 text-xs">
                              No notifications recorded.
                            </p>
                          </div>
                        ) : (
                          notifications.map((notif, nIdx) => (
                            <div
                              key={`${notif.id}_${nIdx}`}
                              className={`p-4 rounded-2xl border transition-all relative overflow-hidden ${
                                notif.read
                                  ? "bg-white/[0.01] border-purple-100 opacity-70"
                                  : "bg-gradient-to-br from-fbblue/5 to-white/[0.02] border-purple-200 shadow-md"
                              }`}
                            >
                              {!notif.read && (
                                <div className="absolute top-3 right-3 w-1.5 h-1.5 bg-purple-600 rounded-full" />
                              )}

                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  {notif.type === "system" && (
                                    <span className="px-2 py-0.5 rounded text-[7px]    bg-purple-600/20 text-purple-600 border border-purple-500/30 ">
                                      System
                                    </span>
                                  )}
                                  {notif.type === "icc" && (
                                    <span className="px-2 py-0.5 rounded text-[7px]    bg-gold/20 text-gold border border-gold/30 ">
                                      ICC Directive
                                    </span>
                                  )}
                                  {notif.type === "chat" && (
                                    <span className="px-2 py-0.5 rounded text-[7px]    bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 ">
                                      Chat Feed
                                    </span>
                                  )}
                                  <span className="text-[8px] text-gray-500 font-mono">
                                    {new Date(notif.timestamp)
                                      .toUTCString()
                                      .replace("GMT", "UTC")}
                                  </span>
                                </div>
                                <h4 className="text-xs font-semibold text-gray-900 pt-1">
                                  {notif.title}
                                </h4>
                                <p className="text-xs text-gray-600 leading-relaxed font-light">
                                  {notif.message}
                                </p>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>

            {!mission ? (
              <div className="p-8 md:p-12 rounded-3xl bg-white border border-purple-100 shadow-xl text-center space-y-5 my-6">
                <div className="w-14 h-14 rounded-2xl bg-purple-50 border border-purple-200 flex items-center justify-center mx-auto text-purple-700">
                  <Plane className="w-7 h-7" />
                </div>
                <div className="max-w-md mx-auto space-y-2">
                  <span className="px-3 py-1 rounded-full bg-purple-100 text-purple-800 border border-purple-200 text-xs font-mono font-bold inline-flex items-center gap-1.5">
                    <Lock className="w-3 h-3 text-purple-600" /> Confidential Broker Ledger
                  </span>
                  <h3 className="text-xl font-bold text-gray-900">
                    No Active Flight Missions Registered
                  </h3>
                  <p className="text-xs md:text-sm text-gray-600 leading-relaxed">
                    Flight charters and live escrow manifests registered to your verified broker credentials will appear here securely. No unassociated missions are displayed to protect client privacy.
                  </p>
                </div>
                <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    onClick={() => setShowBookFlightIframe(true)}
                    className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-medium shadow-md transition-all flex items-center gap-2 cursor-pointer active:scale-95"
                  >
                    <Plane className="w-4 h-4" />
                    <span>Book a Flight Charter</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                {mission.status === "ROTATING" && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="p-6 rounded-2xl border transition-all bg-amber-500/10 border-amber-500/20 mb-8"
                  >
                    <h4 className="text-amber-500 text-sm mb-2">
                      Operational refinement in progress.
                    </h4>
                    <p className="text-gray-600 text-xs font-light leading-relaxed">
                      Execution pathway being adjusted to preserve integrity.
                      Buffers exist to protect execution against airspace and crew
                      volatility. No action required on your part.
                    </p>
                  </motion.div>
                )}

                <MissionClockWidget mission={mission} />
              </>
            )}

            {/* BROKER COMMAND NAVIGATION - CLEAN EXECUTIVE DESK SWITCHER WITH MOBILE HORIZONTAL SLIDE CUE */}
            <div className="bg-white rounded-2xl p-2.5 md:p-3 border border-slate-200 shadow-sm mb-6 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5 overflow-hidden">
              <div className="flex items-center gap-2 shrink-0">
                {/* Directory Trigger */}
                <button
                  onClick={() => setShowIOSMenu(true)}
                  className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-medium transition-colors shadow-sm flex items-center justify-center gap-2 cursor-pointer active:scale-95 shrink-0"
                  title="Open Complete Feature Menu"
                >
                  <Menu className="w-4 h-4" />
                  <span>Feature Directory</span>
                </button>
              </div>

              {/* Horizontally Scrollable Segmented Desk Switcher with Mount Slide Visual Cue */}
              <div className="w-full md:w-auto overflow-x-auto no-scrollbar scroll-smooth py-0.5">
                <motion.div
                  initial={{ x: 0 }}
                  animate={{ x: [0, -35, 12, -4, 0] }}
                  transition={{ duration: 1.6, delay: 0.4, ease: "easeInOut" }}
                  className="flex items-center gap-1.5 min-w-max"
                >
                  <button
                    onClick={() => setActiveTab("crm_workspace")}
                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
                      activeTab === "crm_workspace"
                        ? "bg-purple-600 text-white shadow-xs"
                        : "bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>CRM & Deals</span>
                  </button>
                  <button
                    onClick={() => setActiveTab("empty_legs")}
                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
                      activeTab === "empty_legs"
                        ? "bg-purple-600 text-white shadow-xs"
                        : "bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    <Plane className="w-3.5 h-3.5" />
                    <span>Empty Legs</span>
                  </button>
                  {(!brokerDbRecord?.team_member_id || brokerDbRecord?.team_admin === true) && (
                  <button
                    onClick={() => setActiveTab("wallet")}
                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
                      activeTab === "wallet"
                        ? "bg-[#1877F2] text-white shadow-xs"
                        : "bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    <span>Broker Wallet</span>
                  </button>
                  )}
                  <button
                    onClick={() => setActiveTab("integrity")}
                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
                      activeTab === "integrity"
                        ? "bg-[#1877F2] text-white shadow-xs"
                        : "bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Mission Integrity</span>
                  </button>
                  <button
                    onClick={() => setActiveTab("school")}
                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
                      activeTab === "school"
                        ? "bg-[#7C00FF] text-white shadow-xs"
                        : "bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Broker School</span>
                  </button>
                  {brokerDbRecord?.account_type === "ORGANIZATION" &&
                    (!brokerDbRecord?.team_member_id || brokerDbRecord?.team_admin === true) && (
                    <button
                      onClick={() => setActiveTab("team_management")}
                      className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
                        activeTab === "team_management"
                          ? "bg-purple-600 text-white shadow-xs"
                          : "bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Organisation Team</span>
                    </button>
                  )}
                  <button
                    onClick={() => {
                      if (!hasVerifiedOperator) {
                        showToast(
                          "Access Restricted: Operator verification required from backend to use Proposal Designer.",
                          "warning",
                        );
                      }
                      setActiveTab("proposal_builder");
                    }}
                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
                      activeTab === "proposal_builder"
                        ? "bg-purple-600 text-white shadow-xs"
                        : "bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Proposals</span>
                    {!hasVerifiedOperator && (
                      <span className="ml-1 px-1.5 py-0.5 rounded text-[10px] bg-amber-100 text-amber-900 border border-amber-200">
                        Locked
                      </span>
                    )}
                  </button>
                  <button
                    onClick={() => setActiveTab("checkout_engine")}
                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
                      activeTab === "checkout_engine"
                        ? "bg-purple-600 text-white shadow-xs"
                        : "bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>Escrow Vault</span>
                  </button>
                  <button
                    onClick={() => {
                      if (!hasVerifiedOperator) {
                        showToast(
                          "Access Restricted: Operator verification required from backend to view Live Fleet Radar.",
                          "warning",
                        );
                      }
                      setActiveTab("operational_radar");
                    }}
                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
                      activeTab === "operational_radar"
                        ? "bg-purple-600 text-white shadow-xs"
                        : "bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    <Radar className="w-3.5 h-3.5" />
                    <span>Live Fleet Radar</span>
                    {!hasVerifiedOperator && (
                      <span className="ml-1 px-1.5 py-0.5 rounded text-[10px] bg-amber-100 text-amber-900 border border-amber-200">
                        Locked
                      </span>
                    )}
                  </button>

                  <button
                    onClick={async () => {
                      await supabase.auth.signOut();
                      setSessionVerified(false);
                      showToast(
                        "Signed out successfully. Returning to login portal.",
                        "info",
                      );
                    }}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap cursor-pointer border bg-slate-50 text-red-600 border-slate-200 hover:bg-red-50 shadow-2xs shrink-0"
                    title="Sign out of Broker Suite"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Exit</span>
                  </button>
                </motion.div>
              </div>
            </div>

            {/* ACTIVE BROKER MODULE RENDERER */}
            <AnimatePresence mode="wait">
              {activeTab === "crm_workspace" && (
                <motion.div
                  key="broker-tab-crm_workspace"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.3, ease: "easeInOut" }}
                >
                  <BrokerCRMWorkspace
                    missionId={mission?.id || missionId || ""}
                    brokerId={brokerDbRecord?.id || ""}
                    brokerEmail={brokerDbRecord?.email || inputEmail || ""}
                    brokerCompanyName={
                      brokerCompany || "15D Wings for Brokers"
                    }
                    hasVerifiedOperator={hasVerifiedOperator}
                    onRequireOperator={() => setShowAOCModal(true)}
                    onBookFlight={() => setShowBookFlightIframe(true)}
                    activeSubTab={activeCrmSubTab}
                    onSubTabChange={setActiveCrmSubTab}
                    onSignOut={async () => {
                      await supabase.auth.signOut();
                      sessionStorage.removeItem("broker_verified");
                      setSessionVerified(false);
                      showToast(
                        "Signed out successfully. Returning to login portal.",
                        "info",
                      );
                    }}
                  />
                </motion.div>
              )}

              {activeTab === "empty_legs" && (
                <motion.div
                  key="broker-tab-empty_legs"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.3, ease: "easeInOut" }}
                >
                  <BrokerEmptyLegs />
                </motion.div>
              )}

              {activeTab === "wallet" && (
                <motion.div
                  key="broker-tab-wallet"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.3, ease: "easeInOut" }}
                >
                  <BrokerFinanceDesk brokerId={brokerDbRecord?.id || ""} />
                </motion.div>
              )}

              {activeTab === "integrity" && (
                <motion.div
                  key="broker-tab-integrity"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.3, ease: "easeInOut" }}
                >
                  <BrokerMissionIntegrityCard missionId={mission?.id || missionId || ""} />
                  <BrokerComplianceEvidence accountType={brokerDbRecord?.account_type} />
                </motion.div>
              )}

              {activeTab === "school" && (
                <motion.div
                  key="broker-tab-school"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.3, ease: "easeInOut" }}
                >
                  <BrokerSchool brokerId={brokerDbRecord?.id || ""} />
                </motion.div>
              )}

              {activeTab === "team_management" && (
                <motion.div
                  key="broker-tab-team_management"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.3, ease: "easeInOut" }}
                >
                  <BrokerTeamManagement brokerId={brokerDbRecord?.id || ""} />
                </motion.div>
              )}

              {activeTab === "proposal_builder" && (
                <motion.div
                  key="broker-tab-proposal_builder"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.3, ease: "easeInOut" }}
                >
                  {hasVerifiedOperator ? (
                    <WhiteLabelProposalBuilder
                      missionId={mission?.id || missionId || "15D-001"}
                      originCode={dep.substring(0, 3)}
                      destCode={dest.substring(0, 3)}
                      aircraftName={
                        mission?.operator_aircraft ||
                        mission?.aircraft_class ||
                        "Midsize Jet (Hawker 900XP)"
                      }
                      baselineWholesaleCostUsd={totalVerifiedCost || 16250}
                    />
                  ) : (
                    <div className="max-w-2xl mx-auto my-8 p-8 md:p-12 rounded-3xl border border-amber-200 bg-white shadow-lg text-center space-y-5">
                      <div className="w-14 h-14 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto text-amber-600">
                        <ShieldAlert className="w-7 h-7" />
                      </div>
                      <div className="space-y-2">
                        <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-200 text-xs font-medium inline-flex items-center gap-1.5">
                          <Lock className="w-3 h-3 text-amber-700" /> Carrier
                          AOC Verification Required
                        </span>
                        <h3 className="text-xl font-semibold text-slate-900">
                          Proposal Designer Access Locked
                        </h3>
                        <p className="text-xs md:text-sm text-slate-600 leading-relaxed max-w-lg mx-auto">
                          To safeguard air charter transactions, 15D Wings
                          requires an active verified airline operator partner.
                          Send your custom onboarding link to your partner
                          airline to register on airlines.15dwings.com.ng to
                          unlock your white-label proposal suite.
                        </p>
                      </div>
                      <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                        <button
                          onClick={() => setShowAOCModal(true)}
                          className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-medium shadow-sm transition-all flex items-center gap-2 cursor-pointer active:scale-95"
                        >
                          <ShieldCheck className="w-4 h-4" />
                          <span>Invite Carrier Operator</span>
                        </button>
                      </div>
                    </div>
                  )}
                </motion.div>
              )}

              {activeTab === "checkout_engine" && (
                <motion.div
                  key="broker-tab-checkout_engine"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.3, ease: "easeInOut" }}
                >
                  <VipEscrowIframe
                    amountUsd={totalVerifiedCost || 0}
                    hoursToDeparture={isWithin72Hours ? 36 : 120}
                    initialMissionId=""
                    initialEmail=""
                  />
                </motion.div>
              )}

              {activeTab === "operational_radar" && (
                <motion.div
                  key="broker-tab-operational_radar"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.3, ease: "easeInOut" }}
                >
                  {hasVerifiedOperator ? (
                    <OperationalIntegrityIndex
                      missionId={mission?.id || missionId || ""}
                      hasVerifiedOperator={hasVerifiedOperator}
                      brokerId={brokerDbRecord?.id || ""}
                      brokerEmail={brokerDbRecord?.email || inputEmail || ""}
                      onRequireOperator={() => setShowAOCModal(true)}
                    />
                  ) : (
                    <div className="max-w-2xl mx-auto my-8 p-8 md:p-12 rounded-3xl border border-amber-200 bg-white shadow-lg text-center space-y-5">
                      <div className="w-14 h-14 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto text-amber-600">
                        <Lock className="w-7 h-7" />
                      </div>
                      <div className="space-y-2">
                        <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-200 text-xs font-medium inline-flex items-center gap-1.5">
                          <ShieldAlert className="w-3.5 h-3.5 text-amber-700" /> Carrier AOC Verification Required
                        </span>
                        <h3 className="text-xl font-semibold text-slate-900">
                          Live Fleet Radar Access Locked
                        </h3>
                        <p className="text-xs md:text-sm text-slate-600 leading-relaxed max-w-lg mx-auto">
                          To protect principal privacy, aircraft fleet telemetry, and wholesale empty leg availability, 15D Wings requires an active verified airline operator partner before unlocking live radar access.
                        </p>
                      </div>
                      <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                        <button
                          onClick={() => setShowAOCModal(true)}
                          className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-medium shadow-sm transition-all flex items-center gap-2 cursor-pointer active:scale-95"
                        >
                          <ShieldCheck className="w-4 h-4" />
                          <span>Verify Partner Operator</span>
                        </button>
                      </div>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
            {mission && [
              "ACTIVATED",
              "EXECUTING",
              "DEPARTED",
              "ARRIVED",
              "IN_FLIGHT",
            ].includes(mission.status?.toUpperCase()) && (
              <MissionChat
                missionId={missionId || ""}
                role="CLIENT"
                senderId={mission.client_name || "Client"}
              />
            )}
          </div>
        </div>

        {}
        <AnimatePresence>
          {showCustomizationModal && mission && (
            <motion.div
              key="modal-customization-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[200] flex flex-col items-center justify-center bg-white/80 backdrop-blur-md backdrop-blur-[10px] p-4"
            >
              <motion.div
                key="modal-customization-content"
                initial={{ scale: 0.95 }}
                animate={{ scale: 1 }}
                exit={{ scale: 0.95 }}
                className="w-full max-w-2xl max-h-[95vh] overflow-y-auto rounded-[2rem] scrollbar-hide"
              >
                <MissionCustomizationForm
                  missionId={mission.id}
                  currentCustomizations={mission.mission_customizations}
                  onSuccess={() => {
                    setShowCustomizationModal(false);
                    refetch();
                    showToast(
                      "Flight details confirmed. Payment details updated.",
                      "success",
                    );
                  }}
                  onClose={() => setShowCustomizationModal(false)}
                />
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <OperatorOnboardingModal
          isOpen={showAOCModal}
          onClose={() => setShowAOCModal(false)}
          brokerId={brokerDbRecord?.id}
          brokerReferralCode={brokerDbRecord?.referral_code}
          brokerEmail={brokerDbRecord?.email || inputEmail}
          brokerCompany={brokerDbRecord?.company_name || brokerCompany}
          onVerificationSuccess={() => {
            setHasVerifiedOperator(true);
            showToast(
              "Licensed operator clearance verified on backend! Proposal tools unlocked.",
              "success",
            );
          }}
        />

        {/* Mobile & iOS Hamburger Drawer Navigation */}
        <BrokerIOSNavigationDrawer
          isOpen={showIOSMenu}
          onClose={() => setShowIOSMenu(false)}
          activeTab={activeTab}
          onSelectTab={(tab) => {
            if ((tab === "proposal_builder" || tab === "operational_radar") && !hasVerifiedOperator) {
              showToast(
                `Access Restricted: Operator verification required from backend to view ${tab === "operational_radar" ? "Live Live Fleet Radar" : "Proposal Designer"}.`,
                "warning",
              );
              setShowAOCModal(true);
              return; // Prevent navigating to the tab
            }
            setActiveTab(tab);
          }}
          activeCrmSubTab={activeCrmSubTab}
          onSelectCrmSubTab={(subTab) => {
            setActiveTab("crm_workspace");
            setActiveCrmSubTab(subTab);
          }}
          hasVerifiedOperator={hasVerifiedOperator}
          showTeamManagement={brokerDbRecord?.account_type === "ORGANIZATION" &&
            (!brokerDbRecord?.team_member_id || brokerDbRecord?.team_admin === true)}
          showFinanceDesk={!brokerDbRecord?.team_member_id || brokerDbRecord?.team_admin === true}
          onOpenOperatorVerification={() => setShowAOCModal(true)}
          onOpenBookFlight={() => setShowBookFlightIframe(true)}
          onOpenReschedule={() => setShowRescheduleIframe(true)}
          onOpenExperiences={() => setShowExperienceIframe(true)}
          onOpenProfile={() => setShowUserProfileModal(true)}
          onSignOut={async () => {
            await supabase.auth.signOut();
            sessionStorage.removeItem("broker_verified");
            setSessionVerified(false);
            showToast(
              "Signed out successfully. Returning to login portal.",
              "info",
            );
          }}
          brokerName={legalFirstName}
          brokerCompanyName={
            brokerCompany || "15D Wings for Brokers"
          }
          brokerEmail={
            brokerDbRecord?.email || inputEmail || ""
          }
        />

        <UserProfileModal
          isOpen={showUserProfileModal}
          onClose={() => setShowUserProfileModal(false)}
          userEmail={brokerDbRecord?.email || inputEmail || ""}
          onProfileUpdated={(p) => {
            setLegalFirstName(p.legalFirstName);
            setLegalLastName(p.legalLastName);
            setOrganization(p.organization);
            if (p.dateOfBirth) setDateOfBirth(p.dateOfBirth);
            setBrokerDbRecord(prev => ({
              ...prev,
              legal_first_name: p.legalFirstName,
              legal_last_name: p.legalLastName,
              full_name: `${p.legalFirstName} ${p.legalLastName}`.trim(),
              organization: p.organization,
              company_name: p.organization,
              date_of_birth: p.dateOfBirth
            }));
            showToast("Profile credentials synchronized.", "success");
          }}
        />
      </div>
    </div>
  );
}
