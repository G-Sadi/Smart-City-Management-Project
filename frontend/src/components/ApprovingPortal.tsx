import React, { useState, useEffect } from 'react';
import {
  CheckCircle2, XCircle, Building2, MapPin, DollarSign, Filter,
  Clock, ShieldCheck, FileCheck, Eye, Edit3, Trash2, Lock, X, AlertCircle, Star
} from 'lucide-react';
import { Proposal, User } from '../types';
import { api } from '../api';
import {
  isCitizenRole,
  canEditProposal,
  canDeleteProposal,
  canApproveOrRejectProposal,
} from '../utils/rbac';

interface ApprovingPortalProps {
  user: User | null;
  onActionComplete: () => void;
  onSelectProposal?: (proposal: Proposal) => void;
  onEditProposal?: (proposal: Proposal) => void;
  onRedirectToPublicProposals?: () => void;
}

export const ApprovingPortal: React.FC<ApprovingPortalProps> = ({
  user,
  onActionComplete,
  onSelectProposal,
  onEditProposal,
  onRedirectToPublicProposals,
}) => {
  const isCitizen = isCitizenRole(user);

  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [authorityFilter, setAuthorityFilter] = useState<'ALL' | 'MOP' | 'ECNEC'>(
    user?.role === 'ECNEC' ? 'ECNEC' : user?.role === 'MOP' ? 'MOP' : 'ALL'
  );
  const [statusFilter, setStatusFilter] = useState('Pending');

  // Action modal / confirmation state (replacing native browser prompt)
  const [decisionModal, setDecisionModal] = useState<{
    proposal: Proposal;
    mode: 'approve' | 'reject';
    notes: string;
  } | null>(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Synchronize authority filter when user role changes
  useEffect(() => {
    if (user?.role === 'ECNEC') setAuthorityFilter('ECNEC');
    else if (user?.role === 'MOP') setAuthorityFilter('MOP');
    else setAuthorityFilter('ALL');
    setDecisionModal(null);
    setConfirmDeleteId(null);
  }, [user?.username, user?.role]);

  const loadProposals = async () => {
    if (isCitizen) return;
    setLoading(true);
    try {
      const auth = authorityFilter === 'ALL' ? undefined : authorityFilter;
      const status = statusFilter === 'ALL' ? undefined : statusFilter;
      const data = await api.getProposals({ authority: auth, status: status });
      setProposals(data);
    } catch (err) {
      console.error('Failed to load proposals:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isCitizen) {
      loadProposals();
    }
  }, [authorityFilter, statusFilter, isCitizen, user?.username, user?.role]);

  // Strict Component-Level Guard against Citizen Access
  if (isCitizen) {
    return (
      <div className="max-w-xl mx-auto my-10 p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg text-center space-y-4">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
          <Lock className="w-6 h-6" />
        </div>
        <h3 className="text-base font-bold text-slate-900 dark:text-white">
          Approving Authority Restricted Workspace
        </h3>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Statutory DPP Approval & Rejection actions are restricted to <strong>ECNEC</strong>, <strong>MOP</strong>, and{' '}
          <strong>System Admin</strong> officials. As a Citizen, you have read-only viewing and single-rating access in the Municipal Proposals Portal.
        </p>
        {onRedirectToPublicProposals && (
          <button
            onClick={onRedirectToPublicProposals}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition shadow-sm cursor-pointer"
          >
            Open Municipal Proposals Portal
          </button>
        )}
      </div>
    );
  }

  const showBanner = (type: 'success' | 'error', text: string) => {
    setActionMessage({ type, text });
    setTimeout(() => setActionMessage(null), 4000);
  };

  const handleConfirmDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decisionModal) return;

    const { proposal, mode, notes } = decisionModal;
    setActionLoadingId(proposal.proposal_id);
    try {
      if (mode === 'approve') {
        const res = await api.approveProposal(
          proposal.proposal_id,
          notes.trim() || 'Approved per statutory DPP review standards.'
        );
        showBanner('success', res.message);
      } else {
        const res = await api.rejectProposal(
          proposal.proposal_id,
          notes.trim() || 'Proposal returned due to budget or schedule conflicts.'
        );
        showBanner('success', res.message);
      }
      setDecisionModal(null);
      loadProposals();
      onActionComplete();
    } catch (err: any) {
      showBanner('error', err?.message || 'Decision failed.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleDelete = async (proposalId: string) => {
    if (!canDeleteProposal(user)) return;
    setActionLoadingId(proposalId);
    try {
      const res = await api.deleteProposal(proposalId);
      setConfirmDeleteId(null);
      showBanner('success', res.message);
      loadProposals();
      onActionComplete();
    } catch (err: any) {
      showBanner('error', err?.message || 'Delete failed.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const allowEdit = canEditProposal(user);
  const allowDelete = canDeleteProposal(user);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="p-6 rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white shadow-lg space-y-2 border border-indigo-900/50">
        <div className="flex items-center space-x-2">
          <span className="p-2 rounded-xl bg-indigo-500/20 text-indigo-400">
            <FileCheck className="w-5 h-5" />
          </span>
          <h2 className="text-xl font-bold tracking-tight">Government / Approving Authority Portal</h2>
        </div>
        <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
          Statutory Development Project Proforma (DPP) Approval Desk. Under National Planning Guidelines:
          projects <strong>≤ 50 Crore BDT</strong> fall under <strong>MOP</strong>;
          projects <strong>&gt; 50 Crore BDT</strong> require approval by <strong>ECNEC</strong>.
        </p>
      </div>

      {/* Filter and Control Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1 flex items-center space-x-1">
            <Filter className="w-3.5 h-3.5" />
            <span>Authority Filter:</span>
          </span>

          <button
            onClick={() => setAuthorityFilter('ALL')}
            className={`text-xs px-3 py-1.5 rounded-lg font-medium transition ${
              authorityFilter === 'ALL'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            All Authorities
          </button>

          <button
            onClick={() => setAuthorityFilter('MOP')}
            className={`text-xs px-3 py-1.5 rounded-lg font-medium transition ${
              authorityFilter === 'MOP'
                ? 'bg-blue-600 text-white'
                : 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100'
            }`}
          >
            MOP (Projects ≤ 50 Cr)
          </button>

          <button
            onClick={() => setAuthorityFilter('ECNEC')}
            className={`text-xs px-3 py-1.5 rounded-lg font-medium transition ${
              authorityFilter === 'ECNEC'
                ? 'bg-rose-600 text-white'
                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 hover:bg-rose-100'
            }`}
          >
            ECNEC (Projects &gt; 50 Cr)
          </button>
        </div>

        <div className="flex items-center space-x-2">
          <span className="text-xs text-slate-500">Status:</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs py-1.5 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <option value="Pending">Pending Review</option>
            <option value="Under Review">Under Review</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
            <option value="ALL">All Statuses</option>
          </select>
        </div>
      </div>

      {actionMessage && (
        <div
          className={`p-4 rounded-xl border text-xs flex items-center space-x-2 animate-fade-in ${
            actionMessage.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
          }`}
        >
          {actionMessage.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
          )}
          <span>{actionMessage.text}</span>
        </div>
      )}

      {/* Proposals List */}
      {loading ? (
        <div className="p-12 text-center text-slate-400 text-sm bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
          <div className="animate-spin w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto mb-2"></div>
          Loading DPP submissions...
        </div>
      ) : proposals.length === 0 ? (
        <div className="p-12 text-center text-slate-400 text-xs bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
          <CheckCircle2 className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
          <p>No proposals matching the current authority or status filter.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {proposals.map((prop) => {
            const isMop = prop.cost <= 50.0;
            const isActing = actionLoadingId === prop.proposal_id;
            const canDecide = canApproveOrRejectProposal(user, prop.cost);

            return (
              <div
                key={prop.proposal_id}
                className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm hover:shadow-md transition space-y-3"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      {prop.proposal_id}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider ${
                        isMop
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700'
                          : 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300 border border-purple-300 dark:border-purple-700'
                      }`}
                    >
                      {isMop ? 'Authority: MOP (≤ 50 Cr)' : 'Authority: ECNEC (> 50 Cr)'}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        prop.status === 'Approved'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                          : prop.status === 'Rejected'
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                      }`}
                    >
                      {prop.status}
                    </span>
                    {prop.rating_count ? (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-300 flex items-center space-x-1">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                        <span>{prop.average_rating} ({prop.rating_count})</span>
                      </span>
                    ) : null}
                  </div>

                  <span className="text-xs text-slate-400">
                    Submission Date: {prop.proposal_date}
                  </span>
                </div>

                {/* Official GOB DPP Pipeline Stage Stepper */}
                <div className="py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
                  <div className="flex items-center justify-between text-[10px] text-slate-400 font-semibold mb-1">
                    <span className="text-slate-500 uppercase tracking-wider">GOB Statutory DPP Workflow:</span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                      {prop.status === 'Approved' ? 'Stage 5/5: Included in ADP' : 'Stage 4/5: Executive Scrutiny'}
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5 text-center text-[10px]">
                    <div className="p-1 rounded bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 font-medium">
                      ✓ 1. Formulated
                    </div>
                    <div className="p-1 rounded bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 font-medium">
                      ✓ 2. Ministry Check
                    </div>
                    <div className="p-1 rounded bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 font-medium">
                      ✓ 3. PEC Review
                    </div>
                    <div
                      className={`p-1 rounded font-bold ${
                        prop.status === 'Approved'
                          ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 ring-1 ring-amber-400'
                      }`}
                    >
                      {prop.status === 'Approved' ? '✓' : '●'} 4. {prop.approving_authority}
                    </div>
                    <div
                      className={`p-1 rounded font-medium ${
                        prop.status === 'Approved'
                          ? 'bg-emerald-600 text-white font-bold'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                      }`}
                    >
                      5. ADP Ready
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                  <div className="md:col-span-7 space-y-1">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {prop.name}
                    </h3>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                      <span className="flex items-center space-x-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        <span>{prop.location}</span>
                      </span>
                      <span>•</span>
                      <span className="flex items-center space-x-1">
                        <Building2 className="w-3.5 h-3.5 text-slate-400" />
                        <span>Agency: <strong>{prop.exec}</strong></span>
                      </span>
                      <span>•</span>
                      <span className="flex items-center space-x-1">
                        <DollarSign className="w-3.5 h-3.5 text-slate-400" />
                        <span>Budget: <strong>{prop.cost} Cr Tk</strong></span>
                      </span>
                      <span>•</span>
                      <span className="flex items-center space-x-1">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        <span>Timespan: {prop.timespan} Yrs</span>
                      </span>
                    </div>

                    {prop.goal && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 pt-1 line-clamp-2">
                        {prop.goal}
                      </p>
                    )}

                    {/* DPP Pre-Approval Compliance Pills */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1.5 text-[10px]">
                      <span className={`px-2 py-0.5 rounded-full font-semibold border ${
                        prop.eia_clearance === 'Cleared'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                          : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                      }`}>
                        EIA: {prop.eia_clearance || 'Pending'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full font-semibold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                        Land: {prop.land_acquisition_status || 'Cleared'}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full font-semibold border ${
                        prop.finance_concurrence
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                          : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                      }`}>
                        Finance: {prop.finance_concurrence ? 'Verified' : 'Awaited'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full font-mono font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                        EIRR {(prop.eirr_pct ?? 14.8).toFixed(1)}% • BCR {(prop.bcr_ratio ?? 1.32).toFixed(2)}x
                      </span>
                    </div>
                  </div>

                  {/* RCPSP Timeframe Insight */}
                  <div className="md:col-span-5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      RCPSP Engine Scheduling Simulation
                    </span>
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-slate-500">Suggested Start:</span>
                      <strong className="text-slate-900 dark:text-white">
                        {prop.suggested_start_date || 'Calculated on approval'}
                      </strong>
                    </div>
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-slate-500">Projected Completion:</span>
                      <strong className="text-slate-900 dark:text-white">
                        {prop.suggested_end_date || 'Per timespan'}
                      </strong>
                    </div>
                    {prop.review_notes && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 italic pt-1 border-t border-slate-200 dark:border-slate-700">
                        "{prop.review_notes}"
                      </p>
                    )}
                  </div>
                </div>

                {/* Action Footer (Role-Enforced) */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center space-x-2">
                    {onSelectProposal && (
                      <button
                        type="button"
                        onClick={() => onSelectProposal(prop)}
                        className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition flex items-center space-x-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Inspect Dossier</span>
                      </button>
                    )}

                    {allowEdit && onEditProposal && (
                      <button
                        type="button"
                        onClick={() => onEditProposal(prop)}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-indigo-500 text-slate-700 dark:text-slate-200 text-xs font-semibold transition flex items-center space-x-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-indigo-500" />
                        <span>Edit</span>
                      </button>
                    )}

                    {allowDelete && (
                      confirmDeleteId === prop.proposal_id ? (
                        <button
                          type="button"
                          onClick={() => handleDelete(prop.proposal_id)}
                          disabled={isActing}
                          className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
                        >
                          {isActing ? 'Deleting...' : 'Confirm Delete'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(prop.proposal_id)}
                          disabled={isActing}
                          className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-rose-500 text-rose-600 dark:text-rose-400 text-xs font-semibold transition flex items-center space-x-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      )
                    )}
                  </div>

                  {/* Statutory Approval Buttons */}
                  {(prop.status === 'Pending' || prop.status === 'Under Review') && (
                    <div className="flex items-center space-x-2">
                      {canDecide ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setDecisionModal({
                                proposal: prop,
                                mode: 'reject',
                                notes: 'Returned due to location saturation or budget allocation review.',
                              })
                            }
                            disabled={isActing}
                            className="px-4 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-rose-200 dark:border-rose-800 transition flex items-center space-x-1.5 disabled:opacity-50 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Reject / Return</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setDecisionModal({
                                proposal: prop,
                                mode: 'approve',
                                notes: 'Approved per statutory DPP review standards.',
                              })
                            }
                            disabled={isActing}
                            className="px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition flex items-center space-x-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Approve as {prop.approving_authority}</span>
                          </button>
                        </>
                      ) : (
                        <span className="text-[11px] font-medium px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center space-x-1">
                          <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                          <span>Requires {prop.approving_authority} / Admin Jurisdiction</span>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Clean React Modal for Approve / Reject Notes (replaces native browser prompt) */}
      {decisionModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in"
          onClick={() => setDecisionModal(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/40">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {decisionModal.mode === 'approve'
                  ? `Confirm Approval (${decisionModal.proposal.approving_authority})`
                  : 'Confirm Rejection / Return'}
              </h3>
              <button
                onClick={() => setDecisionModal(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmDecision} className="p-5 space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <span className="font-mono text-[10px] text-slate-400 block">
                  {decisionModal.proposal.proposal_id}
                </span>
                <strong className="text-slate-900 dark:text-white block mt-0.5">
                  {decisionModal.proposal.name}
                </strong>
                <span className="text-[11px] text-slate-500">
                  Cost: {decisionModal.proposal.cost} Cr Tk • {decisionModal.proposal.exec}
                </span>
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  {decisionModal.mode === 'approve' ? 'Official Approval Notes' : 'Rejection / Return Remarks'}
                </label>
                <textarea
                  rows={3}
                  required
                  value={decisionModal.notes}
                  onChange={(e) =>
                    setDecisionModal({ ...decisionModal, notes: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDecisionModal(null)}
                  className="px-4 py-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoadingId === decisionModal.proposal.proposal_id}
                  className={`px-4 py-2 rounded-xl text-white font-semibold shadow-sm disabled:opacity-50 ${
                    decisionModal.mode === 'approve'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {actionLoadingId === decisionModal.proposal.proposal_id
                    ? 'Processing...'
                    : decisionModal.mode === 'approve'
                    ? 'Confirm Approve'
                    : 'Confirm Reject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
