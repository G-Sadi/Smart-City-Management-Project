import React, { useState, useEffect, useMemo } from 'react';
import {
  Sparkles, MapPin, Building2, AlertCircle, CheckCircle2, ArrowRight,
  ShieldAlert, Cpu, GitFork, FileText, Search, Star, Eye, Edit3,
  Trash2, Plus, Lock, Filter, Clock, Check, X
} from 'lucide-react';
import { TimeframeSuggestion, Agency, Proposal, User } from '../types';
import { api } from '../api';
import { AlgorithmProofBanner } from './AlgorithmProofBanner';
import { DependencyRiskMatrix } from './DependencyRiskMatrix';
import { EmptyState } from './common/EmptyState';
import {
  isCitizenRole,
  canCreateProposal,
  canEditProposal,
  canDeleteProposal,
  canManageProposalStatus,
  canApproveOrRejectProposal,
  getAllowedStatusTransitions,
} from '../utils/rbac';
import { useLanguage } from '../context/LanguageContext';

interface ProposalCreatorProps {
  user: User | null;
  proposals: Proposal[];
  agencies: Agency[];
  onProposalCreated: () => void;
  onProposalsChanged: () => void;
  onSelectProposal: (proposal: Proposal) => void;
  onEditProposal: (proposal: Proposal) => void;
  onOpenQuickLogin?: () => void;
}

export const ProposalCreator: React.FC<ProposalCreatorProps> = ({
  user,
  proposals = [],
  agencies = [],
  onProposalCreated,
  onProposalsChanged,
  onSelectProposal,
  onEditProposal,
  onOpenQuickLogin,
}) => {
  const { isBn, formatCrTk } = useLanguage();

  const isCitizen = isCitizenRole(user);
  const canCreate = !isCitizen && canCreateProposal(user);
  const canEdit = !isCitizen && canEditProposal(user);
  const canDelete = !isCitizen && canDeleteProposal(user);
  const canManageStatus = !isCitizen && canManageProposalStatus(user);

  // Subtab State: 'browse' | 'formulator' | 'dag'
  const [activeSubTab, setActiveSubTab] = useState<'browse' | 'formulator' | 'dag'>('browse');

  // Strict Route / Subtab Guard on Role Switch
  useEffect(() => {
    if (isCitizen && activeSubTab !== 'browse') {
      setActiveSubTab('browse');
    } else if (!canCreate && activeSubTab === 'formulator') {
      setActiveSubTab('browse');
    }
  }, [isCitizen, canCreate, activeSubTab, user?.role, user?.username]);

  // Browse / Management Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [zoneFilter, setZoneFilter] = useState('ALL');
  const [agencyFilter, setAgencyFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyProposalId, setBusyProposalId] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Reset agency filter appropriately when switching accounts
  useEffect(() => {
    setConfirmDeleteId(null);
    setActionBanner(null);
    if (user?.agency) {
      setExecAgency(user.agency);
    }
  }, [user?.username, user?.role, user?.agency]);

  // DPP Formulator State (Admin / LGD only)
  const [name, setName] = useState('');
  const [location, setLocation] = useState('Daudpur');
  const [latitude, setLatitude] = useState(23.6193);
  const [longitude, setLongitude] = useState(90.5036);
  const [execAgency, setExecAgency] = useState(user?.agency || 'LGD');
  const [cost, setCost] = useState<number>(25.0);
  const [timespan, setTimespan] = useState<number>(3);
  const [goal, setGoal] = useState('');
  const [dependencyId, setDependencyId] = useState('');

  // RCPSP Suggestion State
  const [suggestion, setSuggestion] = useState<TimeframeSuggestion | null>(null);
  const [isSolving, setIsSolving] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const execAgencies = agencies.filter((a) => a.type === 'EXEC');

  const uniqueZones = useMemo(
    () => Array.from(new Set(proposals.map((p) => p.location))).sort(),
    [proposals]
  );
  const uniqueAgencies = useMemo(
    () => Array.from(new Set(proposals.map((p) => p.exec))).sort(),
    [proposals]
  );

  const filteredProposals = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return proposals.filter((p) => {
      if (zoneFilter !== 'ALL' && p.location !== zoneFilter) return false;
      if (agencyFilter !== 'ALL' && p.exec !== agencyFilter) return false;
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (q) {
        return (
          p.name.toLowerCase().includes(q) ||
          p.proposal_id.toLowerCase().includes(q) ||
          p.location.toLowerCase().includes(q) ||
          p.exec.toLowerCase().includes(q) ||
          (p.goal && p.goal.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [proposals, searchQuery, zoneFilter, agencyFilter, statusFilter]);

  const stats = useMemo(() => {
    const total = proposals.length;
    const pending = proposals.filter((p) => p.status === 'Pending' || p.status === 'Under Review').length;
    const approved = proposals.filter((p) => p.status === 'Approved').length;
    const ratedByMe = proposals.filter((p) => p.user_rating !== null && p.user_rating !== undefined).length;
    return { total, pending, approved, ratedByMe };
  }, [proposals]);

  const showBanner = (type: 'success' | 'error', text: string) => {
    setActionBanner({ type, text });
    setTimeout(() => setActionBanner(null), 4000);
  };

  // Trigger RCPSP Solver
  const handleSuggestTimeframe = async () => {
    if (!canCreate) return;
    setIsSolving(true);
    setErrorMessage('');
    try {
      const res = await api.suggestTimeframe(
        cost,
        timespan,
        execAgency,
        location,
        dependencyId.trim() || undefined
      );
      setSuggestion(res);
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to solve RCPSP schedule');
    } finally {
      setIsSolving(false);
    }
  };

  const handleCreateProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreate) {
      setErrorMessage('Forbidden: Citizen accounts cannot create proposals.');
      return;
    }
    if (!name.trim()) {
      setErrorMessage('Project Name is required.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('');
    try {
      await api.createProposal({
        name,
        location,
        latitude,
        longitude,
        exec: execAgency,
        cost,
        timespan,
        goal: goal.trim() || undefined,
        components: [
          { component_type: 'goods', budget_ratio: 0.4, depends_on: dependencyId.trim() || null },
          { component_type: 'works', budget_ratio: 0.6, depends_on: null },
        ],
      });

      setSubmitSuccess(true);
      setName('');
      setGoal('');
      setSuggestion(null);
      setTimeout(() => setSubmitSuccess(false), 4000);
      onProposalCreated();
      setActiveSubTab('browse');
      showBanner('success', 'New DPP proposal submitted cleanly!');
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to submit proposal');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteProposal = async (proposalId: string) => {
    if (!canDelete) return;
    setBusyProposalId(proposalId);
    try {
      const res = await api.deleteProposal(proposalId);
      setConfirmDeleteId(null);
      showBanner('success', res.message);
      onProposalsChanged();
    } catch (err: any) {
      showBanner('error', err?.message || 'Delete failed.');
    } finally {
      setBusyProposalId(null);
    }
  };

  const handleStatusChange = async (proposalId: string, newStatus: string) => {
    if (!canManageStatus) return;
    setBusyProposalId(proposalId);
    try {
      await api.updateProposalStatus(proposalId, newStatus);
      showBanner('success', `Proposal ${proposalId} status updated to ${newStatus}.`);
      onProposalsChanged();
    } catch (err: any) {
      showBanner('error', err?.message || 'Status update failed.');
    } finally {
      setBusyProposalId(null);
    }
  };

  const handleApproveReject = async (prop: Proposal, approve: boolean) => {
    if (!canApproveOrRejectProposal(user, prop.cost)) return;
    setBusyProposalId(prop.proposal_id);
    try {
      if (approve) {
        const res = await api.approveProposal(prop.proposal_id, `Approved by ${user?.username} (${user?.role})`);
        showBanner('success', res.message);
      } else {
        const res = await api.rejectProposal(prop.proposal_id, `Rejected by ${user?.username} (${user?.role})`);
        showBanner('success', res.message);
      }
      onProposalsChanged();
    } catch (err: any) {
      showBanner('error', err?.message || 'Action failed.');
    } finally {
      setBusyProposalId(null);
    }
  };

  const authorityTag = cost <= 50.0 ? 'MOP (<= 50 Cr)' : 'ECNEC (> 50 Cr)';
  const allowedStatusChoices = getAllowedStatusTransitions(user);

  const statusPillClass = (st: string) => {
    switch (st) {
      case 'Approved':
        return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800';
      case 'Rejected':
      case 'Withdrawn':
        return 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300 border-rose-300 dark:border-rose-800';
      case 'Under Review':
        return 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300 border-sky-300 dark:border-sky-800';
      default:
        return 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border-amber-300 dark:border-amber-800';
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Subtab Bar — Strict Role-Based Presentation */}
      {!isCitizen ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setActiveSubTab('browse')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 cursor-pointer ${
                activeSubTab === 'browse'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>1. Proposals Registry ({filteredProposals.length})</span>
            </button>

            {canCreate && (
              <button
                onClick={() => setActiveSubTab('formulator')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 cursor-pointer ${
                  activeSubTab === 'formulator'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>2. Draft DPP & RCPSP Solver</span>
              </button>
            )}

            <button
              onClick={() => setActiveSubTab('dag')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 cursor-pointer ${
                activeSubTab === 'dag'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <GitFork className="w-3.5 h-3.5" />
              <span>3. Dependency DAG & Risk Graph</span>
            </button>
          </div>

          {canCreate && activeSubTab === 'browse' && (
            <button
              onClick={() => setActiveSubTab('formulator')}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition flex items-center space-x-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New DPP Proposal</span>
            </button>
          )}
        </div>
      ) : null}

      {/* View Mode 3: Dependency DAG (Officers Only) */}
      {!isCitizen && activeSubTab === 'dag' ? (
        <DependencyRiskMatrix />
      ) : !isCitizen && activeSubTab === 'formulator' && canCreate ? (
        /* View Mode 2: DPP Formulator & RCPSP Solver (Admin & Executing Officers Only) */
        <>
          <AlgorithmProofBanner />

          <div className="p-6 rounded-2xl bg-gradient-to-r from-emerald-700 to-teal-800 text-white shadow-lg space-y-2">
            <div className="flex items-center space-x-2">
              <span className="p-2 rounded-xl bg-white/10 backdrop-blur-sm">
                <Cpu className="w-5 h-5 text-emerald-300" />
              </span>
              <h2 className="text-xl font-bold tracking-tight">
                DPP Proposal Formulation & RCPSP Optimization Engine
              </h2>
            </div>
            <p className="text-xs text-emerald-100 max-w-2xl leading-relaxed">
              Draft a new Development Project Proforma (DPP). Run the Resource-Constrained Project
              Scheduling (RCPSP) solver to pinpoint the earliest valid start date respecting agency
              capacity, location quotas, and yearly funding allocations.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            <div className="md:col-span-7 bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center space-x-2">
                <span>Project Parameters & Civil Specifications</span>
              </h3>

              <form onSubmit={handleCreateProposal} className="space-y-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Project Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Modern Water Treatment Plant & Supply Extension"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Location / Zone
                    </label>
                    <select
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="Daudpur">Daudpur (Max Limit: 8)</option>
                      <option value="Kanchan">Kanchan (Max Limit: 5)</option>
                      <option value="Pabna">Pabna (Max Limit: 1)</option>
                      <option value="Tarabo">Tarabo</option>
                      <option value="Golakandail">Golakandail</option>
                      <option value="Bhulta">Bhulta</option>
                      <option value="Rupganj">Rupganj</option>
                      <option value="Murapara">Murapara</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Executing Agency
                    </label>
                    <select
                      value={execAgency}
                      onChange={(e) => setExecAgency(e.target.value)}
                      className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      {execAgencies.map((a) => (
                        <option key={a.code} value={a.code}>
                          {a.code} - {a.name}
                        </option>
                      ))}
                      {execAgencies.length === 0 && (
                        <>
                          <option value="LGD">LGD (Limit: 75 components)</option>
                          <option value="MOEDU">MOEDU (Limit: 25 components)</option>
                          <option value="PWD">PWD (Funding: 500 Cr)</option>
                          <option value="LGED">LGED</option>
                          <option value="BBA">BBA</option>
                        </>
                      )}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Estimated Cost (Crore BDT)
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        min="0.5"
                        step="0.5"
                        required
                        value={cost}
                        onChange={(e) => setCost(Number(e.target.value))}
                        className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <span className="absolute right-3 top-2 text-[10px] text-slate-400">Cr Tk</span>
                    </div>
                    <div className="mt-1 text-[10px] text-slate-500">
                      Approval Authority: <strong className="text-emerald-600 dark:text-emerald-400">{authorityTag}</strong>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Timespan (Years)
                    </label>
                    <select
                      value={timespan}
                      onChange={(e) => setTimespan(Number(e.target.value))}
                      className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value={1}>1 Year (Fast Track / Parks)</option>
                      <option value={3}>3 Years (Standard Schools / Facilities)</option>
                      <option value={5}>5 Years (Major Hospitals / Heavy Civil)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Latitude
                    </label>
                    <input
                      type="number"
                      step="0.0001"
                      value={latitude}
                      onChange={(e) => setLatitude(Number(e.target.value))}
                      className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Longitude
                    </label>
                    <input
                      type="number"
                      step="0.0001"
                      value={longitude}
                      onChange={(e) => setLongitude(Number(e.target.value))}
                      className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Predecessor Component ID (DAG Dependency - Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. comp4708 or comp1322"
                    value={dependencyId}
                    onChange={(e) => setDependencyId(e.target.value)}
                    className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Strategic Goal / Justification
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Brief justification for this municipal infrastructure investment..."
                    value={goal}
                    onChange={(e) => setGoal(e.target.value)}
                    className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {errorMessage && (
                  <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center space-x-2">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                {submitSuccess && (
                  <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                    <span>DPP proposal created successfully!</span>
                  </div>
                )}

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleSuggestTimeframe}
                    disabled={isSolving}
                    className="flex-1 py-2.5 px-4 rounded-xl border border-emerald-600 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 font-semibold text-xs transition flex items-center justify-center space-x-2 shadow-sm"
                  >
                    <Sparkles className={`w-4 h-4 text-emerald-500 ${isSolving ? 'animate-spin' : ''}`} />
                    <span>{isSolving ? 'Solving RCPSP...' : 'Suggest Optimal Timeframe'}</span>
                  </button>

                  <button
                    type="submit"
                    disabled={isSubmitting || !name.trim()}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition flex items-center justify-center space-x-2 shadow-sm disabled:opacity-50"
                  >
                    <span>{isSubmitting ? 'Submitting DPP...' : 'Submit DPP Proposal'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </form>
            </div>

            <div className="md:col-span-5 space-y-4">
              <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center space-x-2">
                  <Sparkles className="w-4 h-4 text-emerald-500" />
                  <span>RCPSP Scheduling Advisor Preview</span>
                </h3>

                {suggestion ? (
                  <div className="space-y-4 animate-fade-in">
                    <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-3">
                      <div className="flex items-center justify-between text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                        <span>Algorithm Recommendation</span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-200 dark:bg-emerald-900 text-[10px]">
                          {suggestion.is_immediate ? '⚡ Immediate Slot' : '⏳ Queued / Shifted'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Recommended Start</span>
                          <strong className="text-sm text-slate-900 dark:text-white">{suggestion.optimal_start_date}</strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Projected End</span>
                          <strong className="text-sm text-slate-900 dark:text-white">{suggestion.optimal_end_date}</strong>
                        </div>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        Active Constraint Impact
                      </span>
                      {suggestion.bottleneck_constraint ? (
                        <div className="flex items-start space-x-2">
                          <ShieldAlert className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
                          <div className="text-xs">
                            <span className="font-semibold text-amber-700 dark:text-amber-400 capitalize">
                              {suggestion.bottleneck_constraint.replace('_', ' ')}
                            </span>
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                              {suggestion.earliest_available_slot_reason}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center space-x-2 text-xs text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                          <span>All 4 constraints clear. Immediate start approved.</span>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="p-8 text-center border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl space-y-2 text-slate-400">
                    <Sparkles className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
                    <p className="text-xs">
                      Fill in project parameters and click <strong>"Suggest Optimal Timeframe"</strong> to query the RCPSP solver.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      ) : (
        /* View Mode 1: Clean Proposals Browser & Management Registry */
        <div className="space-y-5">
          {/* Role-Tailored Header */}
          {isCitizen ? (
            <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-r from-emerald-800 via-teal-800 to-slate-900 text-white shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center space-x-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
                    {isBn ? 'জনসাধারণের জন্য পাঠযোগ্য ও রেটিং পোর্টাল' : 'Public Transparency • Read-Only & Single Rating'}
                  </span>
                </div>
                <h2 className="text-lg sm:text-xl font-bold tracking-tight">
                  {isBn
                    ? 'পৌর উন্নয়ন প্রকল্প প্রস্তাবনা ও নাগরিক মতামত'
                    : 'Municipal Infrastructure Proposals Portal'}
                </h2>
                <p className="text-xs text-emerald-100/90 max-w-2xl leading-relaxed">
                  {isBn
                    ? 'আসন্ন সরকারি অবকাঠামো প্রকল্পের প্রস্তাবনা দেখুন এবং প্রতিটি প্রস্তাবে একবার করে রেটিং দিন।'
                    : 'Inspect proposed civic projects across 24 municipal zones, check budget & timelines, and cast one verified public star rating per proposal.'}
                </p>
              </div>

              <div className="flex items-center space-x-3 bg-white/10 backdrop-blur-md px-4 py-2.5 rounded-xl border border-white/15 flex-shrink-0">
                <div className="text-center pr-3 border-r border-white/20">
                  <span className="text-[10px] text-emerald-200 block">{isBn ? 'মোট প্রস্তাব' : 'Proposals'}</span>
                  <strong className="text-base font-extrabold">{stats.total}</strong>
                </div>
                <div className="text-center pr-3 border-r border-white/20">
                  <span className="text-[10px] text-emerald-200 block">{isBn ? 'অনুমোদিত' : 'Approved'}</span>
                  <strong className="text-base font-extrabold text-emerald-300">{stats.approved}</strong>
                </div>
                <div className="text-center">
                  <span className="text-[10px] text-emerald-200 block">{isBn ? 'আমার রেটিং' : 'Rated by You'}</span>
                  <strong className="text-base font-extrabold text-amber-300">{stats.ratedByMe}</strong>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 text-white shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4 border border-slate-700/80">
              <div className="space-y-1">
                <div className="flex items-center space-x-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
                    {user?.role} {user?.agency ? `(${user.agency})` : ''} Management Mode
                  </span>
                </div>
                <h2 className="text-lg sm:text-xl font-bold tracking-tight">
                  DPP Proposals Workspace & Lifecycle Management
                </h2>
                <p className="text-xs text-slate-300 max-w-2xl">
                  Create, edit, inspect public ratings, delete drafts, or manage approval workflow status across municipal proposals.
                </p>
              </div>
              <div className="flex items-center space-x-3 bg-white/10 backdrop-blur-md px-4 py-2.5 rounded-xl border border-white/15 flex-shrink-0 text-xs">
                <div>
                  <span className="text-slate-300 block text-[10px]">Total DPPs</span>
                  <strong className="text-base font-extrabold">{stats.total}</strong>
                </div>
                <span className="h-6 w-[1px] bg-white/20" />
                <div>
                  <span className="text-slate-300 block text-[10px]">Pending</span>
                  <strong className="text-base font-extrabold text-amber-300">{stats.pending}</strong>
                </div>
              </div>
            </div>
          )}

          {/* Action Banner */}
          {actionBanner && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
                actionBanner.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
              }`}
            >
              <div className="flex items-center space-x-2">
                {actionBanner.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                )}
                <span className="font-medium">{actionBanner.text}</span>
              </div>
              <button onClick={() => setActionBanner(null)} className="opacity-70 hover:opacity-100">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Unauthenticated Citizen Reminder Pill */}
          {isCitizen && (!user || user.username === 'guest') && onOpenQuickLogin && (
            <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center space-x-2 text-amber-800 dark:text-amber-200">
                <Lock className="w-4 h-4 flex-shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  {isBn
                    ? 'আপনি অতিথি মোডে আছেন। প্রস্তাবে রেটিং দিতে দয়া করে আপনার নাগরিক অ্যাকাউন্ট (Citizen A / Citizen B) নির্বাচন করুন।'
                    : 'Viewing in Guest mode. Sign in with an active Citizen account (Citizen A or Citizen B) to rate proposals once.'}
                </span>
              </div>
              <button
                onClick={onOpenQuickLogin}
                className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold transition shadow-xs cursor-pointer"
              >
                {isBn ? 'অ্যাকাউন্ট নির্বাচন' : 'Switch / Sign In'}
              </button>
            </div>
          )}

          {/* Search & Filters Bar */}
          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isBn
                    ? 'প্রস্তাব, এলাকা, দপ্তর বা আইডি দিয়ে খুঁজুন...'
                    : 'Search proposals by name, ID, municipal zone, or agency...'
                }
                className="w-full text-xs pl-9 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {!isCitizen && user?.agency && (
                <button
                  onClick={() => setAgencyFilter(agencyFilter === user.agency ? 'ALL' : user.agency!)}
                  className={`px-3 py-1.5 rounded-xl font-semibold border transition cursor-pointer ${
                    agencyFilter === user.agency
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                  }`}
                >
                  My Agency ({user.agency})
                </button>
              )}

              <select
                value={zoneFilter}
                onChange={(e) => setZoneFilter(e.target.value)}
                className="py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="ALL">All Zones ({uniqueZones.length})</option>
                {uniqueZones.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>

              <select
                value={agencyFilter}
                onChange={(e) => setAgencyFilter(e.target.value)}
                className="py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="ALL">All Agencies ({uniqueAgencies.length})</option>
                {uniqueAgencies.map((ag) => (
                  <option key={ag} value={ag}>
                    {ag}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="ALL">All Statuses</option>
                <option value="Pending">Pending</option>
                <option value="Under Review">Under Review</option>
                <option value="Revision Requested">Revision Requested</option>
                <option value="Approved">Approved</option>
                <option value="Rejected">Rejected</option>
                <option value="Withdrawn">Withdrawn</option>
              </select>
            </div>
          </div>

          {/* Proposals Grid */}
          {filteredProposals.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No matching proposals"
              description="Try clearing your search query or adjusting zone, agency, or status filters."
              actionText="Reset Filters"
              onAction={() => {
                setSearchQuery('');
                setZoneFilter('ALL');
                setAgencyFilter('ALL');
                setStatusFilter('ALL');
              }}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredProposals.map((prop) => {
                const isBusy = busyProposalId === prop.proposal_id;
                const avg = prop.average_rating ?? null;
                const rCnt = prop.rating_count ?? 0;
                const myRating = prop.user_rating ?? null;
                const canApprove = !isCitizen && canApproveOrRejectProposal(user, prop.cost);

                return (
                  <div
                    key={prop.proposal_id}
                    className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4 shadow-xs hover:shadow-md transition flex flex-col justify-between space-y-3"
                  >
                    <div className="space-y-2.5">
                      {/* Card Top Badges */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center space-x-1.5 min-w-0">
                          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {prop.proposal_id}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                            {prop.approving_authority}
                          </span>
                        </div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${statusPillClass(prop.status)}`}>
                          {prop.status}
                        </span>
                      </div>

                      {/* Title */}
                      <h3
                        onClick={() => onSelectProposal(prop)}
                        className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2 cursor-pointer hover:text-emerald-600 dark:hover:text-emerald-400 transition"
                      >
                        {prop.name}
                      </h3>

                      {/* Metadata */}
                      <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="flex items-center space-x-1 truncate">
                          <MapPin className="w-3 h-3 text-emerald-500 flex-shrink-0" />
                          <span className="truncate">{prop.location}</span>
                        </span>
                        <span className="flex items-center space-x-1 truncate">
                          <Building2 className="w-3 h-3 text-indigo-500 flex-shrink-0" />
                          <span className="font-semibold text-slate-700 dark:text-slate-200">{prop.exec}</span>
                        </span>
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          💰 {formatCrTk(prop.cost)}
                        </span>
                        <span className="flex items-center space-x-1">
                          <Clock className="w-3 h-3 text-slate-400" />
                          <span>{prop.timespan} {isBn ? 'বছর' : 'Yrs'}</span>
                        </span>
                      </div>

                      {prop.goal && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                          {prop.goal}
                        </p>
                      )}
                    </div>

                    {/* Footer: Rating Summary & Role-Appropriate Controls */}
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                      {/* Rating Indicator Strip */}
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center space-x-1.5">
                          <Star className={`w-3.5 h-3.5 ${avg ? 'text-amber-400 fill-amber-400' : 'text-slate-300 dark:text-slate-600'}`} />
                          <span className="font-bold text-slate-800 dark:text-slate-200 font-mono">
                            {avg !== null ? avg.toFixed(1) : '—'}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            ({rCnt} {rCnt === 1 ? 'rating' : 'ratings'})
                          </span>
                        </div>

                        {myRating !== null ? (
                          <span className="inline-flex items-center space-x-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                            <Check className="w-2.5 h-2.5" />
                            <span>{isBn ? `রেটিং: ${myRating}★` : `Rated ${myRating}★`}</span>
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400">
                            {isCitizen ? (isBn ? 'রেটিং বাকি' : 'Not rated yet') : ''}
                          </span>
                        )}
                      </div>

                      {/* Citizen Action (Strictly Read-Only View & Rate button) */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectProposal(prop)}
                          className="flex-1 py-2 px-3 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-emerald-600 dark:hover:bg-emerald-600 text-white text-xs font-semibold transition flex items-center justify-center space-x-1.5 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>
                            {isCitizen
                              ? myRating !== null
                                ? (isBn ? 'বিস্তারিত দেখুন' : 'View Proposal')
                                : (isBn ? 'দেখুন ও রেটিং দিন' : 'View & Rate')
                              : 'Inspect Dossier'}
                          </span>
                        </button>

                        {/* Admin & LGD Edit / Delete Controls — NEVER rendered for Citizens */}
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => onEditProposal(prop)}
                            disabled={isBusy}
                            title="Edit proposal"
                            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-indigo-500 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {canDelete && (
                          confirmDeleteId === prop.proposal_id ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteProposal(prop.proposal_id)}
                              disabled={isBusy}
                              className="px-2.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold transition cursor-pointer"
                            >
                              {isBusy ? '...' : 'Confirm'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(prop.proposal_id)}
                              disabled={isBusy}
                              title="Delete proposal"
                              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-rose-500 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>

                      {/* Admin / LGD Status Management Row — NEVER rendered for Citizens */}
                      {canManageStatus && (
                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/70">
                          <select
                            aria-label={`Change status for ${prop.proposal_id}`}
                            value={prop.status}
                            disabled={isBusy}
                            onChange={(e) => handleStatusChange(prop.proposal_id, e.target.value)}
                            className="flex-1 text-[11px] px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                          >
                            {!allowedStatusChoices.includes(prop.status) && (
                              <option value={prop.status}>{prop.status}</option>
                            )}
                            {allowedStatusChoices.map((st) => (
                              <option key={st} value={st}>
                                Status: {st}
                              </option>
                            ))}
                          </select>

                          {canApprove && (prop.status === 'Pending' || prop.status === 'Under Review') && (
                            <div className="flex items-center space-x-1">
                              <button
                                type="button"
                                onClick={() => handleApproveReject(prop, true)}
                                disabled={isBusy}
                                title="Approve proposal"
                                className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer"
                              >
                                ✓
                              </button>
                              <button
                                type="button"
                                onClick={() => handleApproveReject(prop, false)}
                                disabled={isBusy}
                                title="Reject proposal"
                                className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold cursor-pointer"
                              >
                                ✕
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
