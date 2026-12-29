import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Users,
  FileText,
  CreditCard,
  Radar,
  Database,
  Plane,
  ShieldCheck,
  Calendar,
  Sparkles,
  CheckSquare,
  Kanban,
  TrendingUp,
  Briefcase,
  Lock,
  LogOut,
  ChevronRight,
  ShieldAlert,
  Compass,
  ArrowUpRight,
  Code,
  Mail,
  Calculator,
  Wallet,
  BookOpen
} from 'lucide-react';

export type BrokerTabType = 
  | 'crm_workspace' 
  | 'empty_legs'
  | 'proposal_builder' 
  | 'checkout_engine' 
  | 'operational_radar' 
  | 'team_management'
  | 'customization' 
  | 'manifest'
  | 'wallet'
  | 'school'
  | 'integrity';

export type CrmSubTabType = 
  | 'tasks' 
  | 'settlement'
  | 'kyc'
  | 'pipeline' 
  | 'clients' 
  | 'proposals' 
  | 'history' 
  | 'analytics' 
  | 'directory' 
  | 'team'
  | 'email_studio';

interface BrokerIOSNavigationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: BrokerTabType;
  onSelectTab: (tab: BrokerTabType) => void;
  activeCrmSubTab?: CrmSubTabType;
  onSelectCrmSubTab?: (subTab: CrmSubTabType) => void;
  hasVerifiedOperator: boolean;
  showTeamManagement?: boolean;
  showFinanceDesk?: boolean;
  brokerCompanyName?: string;
  brokerEmail?: string;
  brokerName?: string;
  pendingTasksCount?: number;
  activeDealsCount?: number;
  onOpenBookFlight: () => void;
  onOpenOperatorVerification: () => void;
  onOpenReschedule?: () => void;
  onOpenExperiences?: () => void;
  onOpenProfile?: () => void;
  onSignOut: () => void;
}

export const BrokerIOSNavigationDrawer: React.FC<BrokerIOSNavigationDrawerProps> = ({
  isOpen,
  onClose,
  activeTab,
  onSelectTab,
  activeCrmSubTab,
  onSelectCrmSubTab,
  hasVerifiedOperator,
  showTeamManagement = false,
  showFinanceDesk = false,
  brokerCompanyName = '15D Wings for Brokers',
  brokerEmail,
  brokerName,
  pendingTasksCount = 2,
  activeDealsCount = 3,
  onOpenBookFlight,
  onOpenOperatorVerification,
  onOpenReschedule,
  onOpenExperiences,
  onOpenProfile,
  onSignOut
}) => {
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleTabClick = (tab: BrokerTabType) => {
    onSelectTab(tab);
    onClose();
  };

  const handleCrmSubTabClick = (subTab: CrmSubTabType) => {
    onSelectTab('crm_workspace');
    if (onSelectCrmSubTab) {
      onSelectCrmSubTab(subTab);
    }
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex pt-[72px] pointer-events-none">
          {/* Frosted Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            onClick={onClose}
            className="fixed inset-0 top-[72px] bg-slate-950/60 backdrop-blur-sm cursor-pointer pointer-events-auto"
          />

          {/* Clean Executive Drawer */}
          <motion.aside
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 350 }}
            className="relative w-full max-w-sm sm:max-w-md bg-white h-[calc(100vh-72px)] shadow-2xl flex flex-col z-20 overflow-hidden border-r border-slate-200 select-none text-slate-900 pointer-events-auto"
          >
            {/* Header */}
            <div className="px-6 py-4 bg-white border-b border-slate-100 flex items-center justify-between shrink-0 shadow-2xs">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-purple-600 flex items-center justify-center text-white shadow-sm shrink-0">
                  <Compass className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900 leading-tight">
                    Feature Directory
                  </h2>
                  <p className="text-xs text-slate-500 font-normal">
                    15D Wings Broker Suite
                  </p>
                </div>
              </div>

              <button
                onClick={onClose}
                aria-label="Close menu"
                className="w-11 h-11 rounded-full bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 hover:text-slate-950 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
              
              {/* Primary Action Card: Direct Booking */}
              <div className="p-4 rounded-2xl bg-purple-50 border border-purple-100 text-purple-950 flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-semibold text-purple-950">
                    Flight Booking Desk
                  </h3>
                  <p className="text-xs text-purple-700">
                    Launch direct charter request portal
                  </p>
                </div>
                <button
                  onClick={() => {
                    onOpenBookFlight();
                    onClose();
                  }}
                  className="px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-sm"
                >
                  <span>Book Flight</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Operator Verification Status */}
              <div className={`p-4 rounded-2xl border transition-all ${
                hasVerifiedOperator
                  ? 'bg-emerald-50/60 border-emerald-200 text-emerald-950'
                  : 'bg-amber-50/60 border-amber-200 text-amber-950'
              }`}>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    {hasVerifiedOperator ? (
                      <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                    ) : (
                      <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />
                    )}
                    <div>
                      <h4 className="text-xs font-semibold">
                        {hasVerifiedOperator ? 'Operator Clearance Active' : 'Operator Verification Required'}
                      </h4>
                      <p className="text-[11px] text-slate-600">
                        {hasVerifiedOperator
                          ? 'AOC carrier linked & verified'
                          : 'Verify to unlock white-label proposals'}
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      onOpenOperatorVerification();
                      onClose();
                    }}
                    className="px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-900 rounded-xl text-xs font-medium transition-colors shadow-xs shrink-0 cursor-pointer"
                  >
                    {hasVerifiedOperator ? 'View AOC' : 'Verify'}
                  </button>
                </div>
              </div>

              {/* Section 1: Main Desks */}
              <div className="space-y-2.5">
                <h3 className="px-1 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Main Desks
                </h3>

                <div className="bg-slate-50 rounded-2xl border border-slate-200/80 overflow-hidden divide-y divide-slate-200/60">
                  <button
                    onClick={() => handleTabClick('crm_workspace')}
                    className={`w-full p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer ${
                      activeTab === 'crm_workspace' ? 'bg-purple-50/80 text-purple-900 font-medium' : 'hover:bg-white text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Users className="w-4 h-4 text-purple-600" />
                      <div>
                        <span className="text-xs font-medium">CRM & Sales Desk</span>
                        <p className="text-[11px] text-slate-500">Pipeline, clients, deals, and tasks</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </button>

                  <button
                    onClick={() => handleCrmSubTabClick('email_studio')}
                    className="w-full p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer hover:bg-white text-slate-800"
                  >
                    <div className="flex items-center gap-3">
                      <Mail className="w-4 h-4 text-purple-600" />
                      <div>
                        <span className="text-xs font-medium">Premium Mail Studio</span>
                        <p className="text-[11px] text-slate-500">Write, preview and send client emails</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </button>

                  <button
                    onClick={() => handleTabClick('empty_legs')}
                    className={`w-full p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer ${
                      activeTab === 'empty_legs' ? 'bg-purple-50/80 text-purple-900 font-medium' : 'hover:bg-white text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Plane className="w-4 h-4 text-purple-600" />
                      <div>
                        <span className="text-xs font-medium">Published Empty Legs</span>
                        <p className="text-[11px] text-slate-500">System-published opportunities; operator reconfirmation required</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </button>

                  {showFinanceDesk && (
                  <button
                    onClick={() => handleTabClick('wallet')}
                    className={`w-full p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer ${
                      activeTab === 'wallet' ? 'bg-blue-50/80 text-blue-900 font-medium' : 'hover:bg-white text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Wallet className="w-4 h-4 text-[#1877F2]" />
                      <div>
                        <span className="text-xs font-medium">Broker Wallet</span>
                        <p className="text-[11px] text-slate-500">Commission records, collection and payouts</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </button>

                  )}
                  <button
                    onClick={() => handleTabClick('integrity')}
                    className={`w-full p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer ${
                      activeTab === 'integrity' ? 'bg-blue-50/80 text-blue-900 font-medium' : 'hover:bg-white text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <ShieldCheck className="w-4 h-4 text-[#1877F2]" />
                      <div>
                        <span className="text-xs font-medium">Mission Integrity</span>
                        <p className="text-[11px] text-slate-500">Decision status and evidence gates</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </button>

                  <button
                    onClick={() => handleTabClick('school')}
                    className={`w-full p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer ${
                      activeTab === 'school' ? 'bg-blue-50/80 text-blue-900 font-medium' : 'hover:bg-white text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <BookOpen className="w-4 h-4 text-[#1877F2]" />
                      <div>
                        <span className="text-xs font-medium">School of Brokerage</span>
                        <p className="text-[11px] text-slate-500">Mission Integrity and broker standards</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </button>

                  {showTeamManagement && (
                    <button
                      onClick={() => handleTabClick('team_management')}
                      className={`w-full p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer ${
                        activeTab === 'team_management' ? 'bg-purple-50/80 text-purple-900 font-medium' : 'hover:bg-white text-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <Users className="w-4 h-4 text-purple-600" />
                        <div>
                          <span className="text-xs font-medium">Organisation Team</span>
                          <p className="text-[11px] text-slate-500">Employees, roles and mission permissions</p>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </button>
                  )}

                  <button
                    onClick={() => handleTabClick('proposal_builder')}
                    className={`w-full p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer ${
                      activeTab === 'proposal_builder' ? 'bg-purple-50/80 text-purple-900 font-medium' : 'hover:bg-white text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <FileText className="w-4 h-4 text-indigo-600" />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-medium">Proposal Designer</span>
                          {!hasVerifiedOperator && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 text-[10px] font-medium flex items-center gap-0.5">
                              <Lock className="w-2.5 h-2.5" /> Locked
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500">Custom branded PDF quotes</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </button>

                  <button
                    onClick={() => handleTabClick('checkout_engine')}
                    className={`w-full p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer ${
                      activeTab === 'checkout_engine' ? 'bg-purple-50/80 text-purple-900 font-medium' : 'hover:bg-white text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <CreditCard className="w-4 h-4 text-emerald-600" />
                      <div>
                        <span className="text-xs font-medium">Escrow & Settlements</span>
                        <p className="text-[11px] text-slate-500">Protected payments & funds release</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </button>

                  <button
                    onClick={() => handleTabClick('operational_radar')}
                    className={`w-full p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer ${
                      activeTab === 'operational_radar' ? 'bg-purple-50/80 text-purple-900 font-medium' : 'hover:bg-white text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Radar className="w-4 h-4 text-sky-600" />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-medium">Live Fleet Radar</span>
                          {!hasVerifiedOperator && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 text-[10px] font-medium flex items-center gap-0.5">
                              <Lock className="w-2.5 h-2.5" /> Locked
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500">Active flights and operator network</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </button>
                </div>
              </div>

              {/* Section 2: Quick CRM Tools */}
              <div className="space-y-2.5">
                <h3 className="px-1 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Quick Actions
                </h3>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => handleTabClick('checkout_engine')}
                    className="p-3 rounded-xl border border-slate-200 bg-white hover:bg-purple-50/50 text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <Calculator className="w-4 h-4 text-purple-600" />
                      <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-emerald-100 text-emerald-900 font-medium">
                        Active
                      </span>
                    </div>
                    <span className="text-xs font-medium text-slate-900">Escrow & Settle</span>
                  </button>

                  <button
                    onClick={() => handleCrmSubTabClick('pipeline')}
                    className="p-3 rounded-xl border border-slate-200 bg-white hover:bg-purple-50/50 text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <Kanban className="w-4 h-4 text-purple-600" />
                      <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-purple-100 text-purple-900 font-medium">
                        {activeDealsCount}
                      </span>
                    </div>
                    <span className="text-xs font-medium text-slate-900">Sales Pipeline</span>
                  </button>

                  <button
                    onClick={() => handleCrmSubTabClick('clients')}
                    className="p-3 rounded-xl border border-slate-200 bg-white hover:bg-purple-50/50 text-left transition-colors cursor-pointer"
                  >
                    <Users className="w-4 h-4 text-purple-600 mb-1.5" />
                    <span className="text-xs font-medium text-slate-900">HNWI Clients</span>
                  </button>

                  <button
                    onClick={() => handleCrmSubTabClick('team')}
                    className="p-3 rounded-xl border border-slate-200 bg-white hover:bg-purple-50/50 text-left transition-colors cursor-pointer"
                  >
                    <Briefcase className="w-4 h-4 text-purple-600 mb-1.5" />
                    <span className="text-xs font-medium text-slate-900">Broker Team</span>
                  </button>

                  <button
                    onClick={() => handleCrmSubTabClick('kyc')}
                    className="p-3 rounded-xl border border-slate-200 bg-white hover:bg-purple-50/50 text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <ShieldCheck className="w-4 h-4 text-purple-600" />
                      <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-purple-100 text-purple-900 font-medium">
                        v3.2
                      </span>
                    </div>
                    <span className="text-xs font-medium text-slate-900">Broker KYC Hub</span>
                  </button>

                  <button
                    onClick={() => handleCrmSubTabClick('email_studio')}
                    className="p-3 rounded-xl border border-purple-200 bg-purple-50 hover:bg-purple-100 text-left transition-colors cursor-pointer"
                  >
                    <Mail className="w-4 h-4 text-purple-600 mb-1.5" />
                    <span className="text-xs font-medium text-purple-950">Premium Mail Studio</span>
                  </button>

                </div>
              </div>

            </div>

            {/* Footer Profile & Sign Out */}
            <div className="p-4 bg-slate-50 border-t border-slate-200/80 shrink-0 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  if (onOpenProfile) {
                    onClose();
                    onOpenProfile();
                  }
                }}
                className="space-y-0.5 max-w-[200px] text-left hover:opacity-80 transition-opacity cursor-pointer group"
                title="Click to view or edit broker legal credentials"
              >
                <p className="text-xs font-semibold text-slate-900 truncate group-hover:text-purple-700">
                  {brokerName ? `${brokerName} • ${brokerCompanyName}` : brokerCompanyName}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {brokerEmail || 'Authenticated Broker'}
                </p>
              </button>
              <button
                onClick={onSignOut}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-red-50 text-red-600 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-200 hover:border-red-200"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
};
