import React, { useState, useEffect } from 'react';
import {
  X, Building2, Calendar, Clock,
  GitFork, ShieldCheck, Edit3, Trash2, CheckCircle2,
  XCircle, AlertCircle, Lock, Printer, FileCheck2
} from 'lucide-react';
import { Proposal, User } from '../types';
import { api } from '../api';
import { ProposalRatingWidget } from './ProposalRatingWidget';
import {
  isCitizenRole,
  canEditProposal,
  canDeleteProposal,
  canApproveOrRejectProposal,
  canManageProposalStatus,
} from '../utils/rbac';
import { useLanguage } from '../context/LanguageContext';

interface ProposalDetailModalProps {
  proposalId: string | null;
  initialProposal?: Proposal | null;
  user: User | null;
  onClose: () => void;
  onEditProposal?: (proposal: Proposal) => void;
  onProposalMutated?: () => void;
  onOpenQuickLogin?: () => void;
}

export const ProposalDetailModal: React.FC<ProposalDetailModalProps> = ({
  proposalId,
  initialProposal,
  user,
  onClose,
  onEditProposal,
  onProposalMutated,
  onOpenQuickLogin,
}) => {
  const { isBn, formatCrTk, formatBDDate } = useLanguage();
  const [fetchedProposal, setFetchedProposal] = useState<Proposal | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const fetchKey = `${proposalId || ''}::${user?.username || 'guest'}::${user?.role || ''}`;
  const [prevFetchKey, setPrevFetchKey] = useState(fetchKey);
  if (prevFetchKey !== fetchKey) {
    setPrevFetchKey(fetchKey);
    setFetchedProposal(null);
    setConfirmDelete(false);
    setActionError(null);
    setLoading(Boolean(proposalId));
  }

  useEffect(() => {
    if (!proposalId) return;
    let cancelled = false;
    api.getProposalDetail(proposalId)
      .then((fresh) => {
        if (!cancelled) setFetchedProposal(fresh);
      })
      .catch((err) => {
        console.error('Failed to fetch proposal detail:', err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [proposalId, user?.username, user?.role]);

  const proposal =
    proposalId && fetchedProposal && fetchedProposal.proposal_id === proposalId
      ? fetchedProposal
      : proposalId && initialProposal && initialProposal.proposal_id === proposalId
      ? initialProposal
      : null;

  const [eiaDraft, setEiaDraft] = useState(proposal?.eia_clearance || 'Pending');
  const [landDraft, setLandDraft] = useState(proposal?.land_acquisition_status || 'Cleared');
  const [finDraft, setFinDraft] = useState(Boolean(proposal?.finance_concurrence));
  const [eirrDraft, setEirrDraft] = useState<number>(proposal?.eirr_pct ?? 14.8);
  const [bcrDraft, setBcrDraft] = useState<number>(proposal?.bcr_ratio ?? 1.32);

  const compKey = `${proposal?.proposal_id || ''}::${proposal?.eia_clearance || ''}::${proposal?.finance_concurrence}`;
  const [prevCompKey, setPrevCompKey] = useState(compKey);
  if (prevCompKey !== compKey) {
    setPrevCompKey(compKey);
    if (proposal) {
      setEiaDraft(proposal.eia_clearance || 'Pending');
      setLandDraft(proposal.land_acquisition_status || 'Cleared');
      setFinDraft(Boolean(proposal.finance_concurrence));
      setEirrDraft(proposal.eirr_pct ?? 14.8);
      setBcrDraft(proposal.bcr_ratio ?? 1.32);
    }
  }

  if (!proposalId) return null;

  const isCitizen = isCitizenRole(user);
  const allowEdit = !isCitizen && canEditProposal(user);
  const allowDelete = !isCitizen && canDeleteProposal(user);
  const allowCompliance = !isCitizen && canManageProposalStatus(user);
  const allowApproveReject = !isCitizen && proposal && canApproveOrRejectProposal(user, proposal.cost);

  const handleSaveCompliance = async () => {
    if (!proposal || !allowCompliance) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const updated = await api.updateProposalCompliance(proposal.proposal_id, {
        eia_clearance: eiaDraft,
        land_acquisition_status: landDraft,
        finance_concurrence: finDraft,
        eirr_pct: eirrDraft,
        bcr_ratio: bcrDraft,
      });
      setFetchedProposal(updated);
      onProposalMutated?.();
    } catch (err: any) {
      setActionError(err?.message || 'Compliance update failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!proposal || !allowDelete) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await api.deleteProposal(proposal.proposal_id);
      onProposalMutated?.();
      onClose();
    } catch (err: any) {
      setActionError(err?.message || 'Delete failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleQuickApprove = async () => {
    if (!proposal || !allowApproveReject) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await api.approveProposal(proposal.proposal_id, `Approved by ${user?.username} (${user?.role})`);
      const fresh = await api.getProposalDetail(proposal.proposal_id);
      setFetchedProposal(fresh);
      onProposalMutated?.();
    } catch (err: any) {
      setActionError(err?.message || 'Approval failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleQuickReject = async () => {
    if (!proposal || !allowApproveReject) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await api.rejectProposal(proposal.proposal_id, `Returned / rejected by ${user?.username} (${user?.role})`);
      const fresh = await api.getProposalDetail(proposal.proposal_id);
      setFetchedProposal(fresh);
      onProposalMutated?.();
    } catch (err: any) {
      setActionError(err?.message || 'Rejection failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const statusBadgeClass = (st?: string) => {
    switch (st) {
      case 'Approved':
        return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800';
      case 'Rejected':
      case 'Withdrawn':
        return 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 border-rose-300 dark:border-rose-800';
      case 'Under Review':
        return 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300 border-sky-300 dark:border-sky-800';
      default:
        return 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300 border-amber-300 dark:border-amber-800';
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      <div
        className="absolute inset-0 bg-slate-950/65 backdrop-blur-xs transition-opacity animate-fade-in"
        onClick={onClose}
      />

      <div className="fixed inset-x-0 bottom-0 max-h-[92dvh] sm:max-h-full sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex sm:pl-10 z-50">
        <div
          className="w-full sm:w-screen sm:max-w-2xl bg-white dark:bg-slate-900 shadow-2xl rounded-t-3xl sm:rounded-none border-t sm:border-t-0 border-l-0 sm:border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden animate-slide-up sm:animate-slide-left"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="w-12 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto my-2.5 sm:hidden flex-shrink-0" />

          {/* Header */}
          <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 bg-slate-50/70 dark:bg-slate-800/40">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-800">
                  {proposal?.proposal_id || proposalId}
                </span>
                {proposal && (
                  <>
                    <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${statusBadgeClass(proposal.status)}`}>
                      ● {proposal.status}
                    </span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      {proposal.approving_authority}
                    </span>
                  </>
                )}
                {isCitizen && (
                  <span className="inline-flex items-center space-x-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    <Lock className="w-2.5 h-2.5" />
                    <span>{isBn ? 'পাঠযোগ্য মোড' : 'Public Read-Only'}</span>
                  </span>
                )}
              </div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug">
                {proposal?.name || 'Loading proposal dossier...'}
              </h2>
            </div>

            <div className="flex items-center space-x-2 flex-shrink-0">
              <button
                type="button"
                onClick={() => window.print()}
                className="hidden sm:flex items-center space-x-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition cursor-pointer no-print"
                title="Print Official DPP Brief"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print DPP</span>
              </button>
              <button
                onClick={onClose}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 transition flex-shrink-0"
                aria-label="Close proposal modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5 safe-bottom">
            {loading && !proposal ? (
              <div className="p-12 text-center text-xs text-slate-400 space-y-2">
                <div className="w-8 h-8 mx-auto border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
                <p>Loading municipal proposal record...</p>
              </div>
            ) : proposal ? (
              <>
                {/* Officer Management Action Bar — STRICTLY HIDDEN FOR CITIZENS */}
                {(allowEdit || allowDelete || allowApproveReject) && (
                  <div className="p-3 rounded-xl bg-slate-100/80 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center space-x-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Officer Controls ({user?.role}{user?.agency ? ` - ${user.agency}` : ''})</span>
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      {allowEdit && onEditProposal && (
                        <button
                          type="button"
                          onClick={() => onEditProposal(proposal)}
                          disabled={actionBusy}
                          className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-200 hover:border-indigo-500 text-xs font-semibold flex items-center space-x-1.5 transition"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-indigo-500" />
                          <span>Edit</span>
                        </button>
                      )}

                      {allowApproveReject && proposal.status !== 'Approved' && (
                        <>
                          <button
                            type="button"
                            onClick={handleQuickApprove}
                            disabled={actionBusy}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center space-x-1 transition disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Approve</span>
                          </button>
                          {proposal.status !== 'Rejected' && (
                            <button
                              type="button"
                              onClick={handleQuickReject}
                              disabled={actionBusy}
                              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center space-x-1 transition disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Reject</span>
                            </button>
                          )}
                        </>
                      )}

                      {allowDelete && (
                        !confirmDelete ? (
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(true)}
                            disabled={actionBusy}
                            className="px-3 py-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-semibold flex items-center space-x-1 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        ) : (
                          <div className="flex items-center space-x-1.5">
                            <button
                              type="button"
                              onClick={handleDelete}
                              disabled={actionBusy}
                              className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold hover:bg-rose-700"
                            >
                              {actionBusy ? 'Deleting...' : 'Confirm Delete'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDelete(false)}
                              className="px-2 py-1.5 rounded-lg text-xs text-slate-500 hover:text-slate-700"
                            >
                              Cancel
                            </button>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                )}

                {actionError && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center space-x-2">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    <span>{actionError}</span>
                  </div>
                )}

                {/* Key Metadata Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-slate-400 block mb-0.5">
                      {isBn ? 'প্রস্তাবিত বাজেট' : 'Estimated Cost'}
                    </span>
                    <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {formatCrTk(proposal.cost)}
                    </span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">
                      {proposal.cost <= 50 ? 'MOP Tier (≤ 50 Cr)' : 'ECNEC Tier (> 50 Cr)'}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-slate-400 block mb-0.5">
                      {isBn ? 'বাস্তবায়ন দপ্তর' : 'Executing Agency'}
                    </span>
                    <span className="text-sm font-extrabold text-indigo-600 dark:text-indigo-400 flex items-center space-x-1">
                      <Building2 className="w-3.5 h-3.5" />
                      <span>{proposal.exec}</span>
                    </span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">
                      {isBn ? 'অঞ্চল:' : 'Zone:'} {proposal.location}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-slate-400 block mb-0.5">
                      {isBn ? 'সময়কাল' : 'Duration'}
                    </span>
                    <span className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center space-x-1">
                      <Clock className="w-3.5 h-3.5 text-emerald-500" />
                      <span>{proposal.timespan} {isBn ? 'বছর' : 'Years'}</span>
                    </span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">
                      {isBn ? 'জমা:' : 'Filed:'} {formatBDDate(proposal.proposal_date)}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-slate-400 block mb-0.5">
                      {isBn ? 'অবস্থান' : 'Coordinates'}
                    </span>
                    <span className="text-xs font-mono font-bold text-slate-800 dark:text-slate-200 block mt-1">
                      {proposal.latitude.toFixed(4)}°N, {proposal.longitude.toFixed(4)}°E
                    </span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">
                      {proposal.location}
                    </span>
                  </div>
                </div>

                {/* Citizen Rating Widget (Tamper-Proof 1-Per-User) */}
                <ProposalRatingWidget
                  proposal={proposal}
                  user={user}
                  onOpenQuickLogin={onOpenQuickLogin}
                  onRated={(stats) => {
                    const base = proposal;
                    setFetchedProposal({
                      ...base,
                      average_rating: stats.average_rating,
                      rating_count: stats.rating_count,
                      user_rating: stats.user_rating,
                    });
                    onProposalMutated?.();
                  }}
                />

                {/* Goal & Justification */}
                {proposal.goal && (
                  <div className="p-4 rounded-xl bg-white dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 space-y-1">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      {isBn ? 'প্রকল্পের উদ্দেশ্য ও জনগুরুত্ব' : 'Project Justification & Public Benefit'}
                    </h4>
                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                      {proposal.goal}
                    </p>
                  </div>
                )}

                {/* Pre-Approval Compliance & Economic Feasibility Checklist */}
                <div className="p-4 rounded-xl bg-white dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center space-x-1.5">
                      <FileCheck2 className="w-4 h-4 text-emerald-500" />
                      <span>Pre-Approval Compliance &amp; Economic Appraisal</span>
                    </h4>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                        eiaDraft === 'Cleared' && landDraft !== 'DC NOC Pending' && finDraft
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300'
                      }`}
                    >
                      {eiaDraft === 'Cleared' && landDraft !== 'DC NOC Pending' && finDraft
                        ? '✓ PEC Clearance Ready'
                        : 'Clearances Pending'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
                      <span className="text-[10px] text-slate-400 block">EIA / DoE</span>
                      {allowCompliance ? (
                        <select
                          value={eiaDraft}
                          onChange={(e) => setEiaDraft(e.target.value)}
                          className="mt-0.5 w-full font-bold bg-transparent text-slate-900 dark:text-white focus:outline-none"
                        >
                          <option value="Cleared">Cleared</option>
                          <option value="In Review">In Review</option>
                          <option value="Pending">Pending</option>
                          <option value="Exempt">Exempt</option>
                        </select>
                      ) : (
                        <strong className="text-slate-800 dark:text-slate-200">{eiaDraft}</strong>
                      )}
                    </div>

                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
                      <span className="text-[10px] text-slate-400 block">Land NOC</span>
                      {allowCompliance ? (
                        <select
                          value={landDraft}
                          onChange={(e) => setLandDraft(e.target.value)}
                          className="mt-0.5 w-full font-bold bg-transparent text-slate-900 dark:text-white focus:outline-none"
                        >
                          <option value="Cleared">Cleared</option>
                          <option value="DC NOC Pending">DC NOC Pending</option>
                          <option value="Not Required">Not Required</option>
                        </select>
                      ) : (
                        <strong className="text-slate-800 dark:text-slate-200">{landDraft}</strong>
                      )}
                    </div>

                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
                      <span className="text-[10px] text-slate-400 block">Finance Concur.</span>
                      {allowCompliance ? (
                        <label className="mt-1 flex items-center space-x-1.5 font-bold cursor-pointer">
                          <input
                            type="checkbox"
                            checked={finDraft}
                            onChange={(e) => setFinDraft(e.target.checked)}
                            className="accent-emerald-600"
                          />
                          <span>{finDraft ? 'Obtained' : 'Pending'}</span>
                        </label>
                      ) : (
                        <strong className={finDraft ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}>
                          {finDraft ? 'Obtained' : 'Pending'}
                        </strong>
                      )}
                    </div>

                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
                      <span className="text-[10px] text-slate-400 block">EIRR (%)</span>
                      {allowCompliance ? (
                        <input
                          type="number"
                          step="0.1"
                          value={eirrDraft}
                          onChange={(e) => setEirrDraft(Number(e.target.value))}
                          className="mt-0.5 w-full font-mono font-bold bg-transparent text-slate-900 dark:text-white focus:outline-none"
                        />
                      ) : (
                        <strong className="font-mono text-emerald-600 dark:text-emerald-400">{eirrDraft}%</strong>
                      )}
                    </div>

                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
                      <span className="text-[10px] text-slate-400 block">BCR Ratio</span>
                      {allowCompliance ? (
                        <input
                          type="number"
                          step="0.05"
                          value={bcrDraft}
                          onChange={(e) => setBcrDraft(Number(e.target.value))}
                          className="mt-0.5 w-full font-mono font-bold bg-transparent text-slate-900 dark:text-white focus:outline-none"
                        />
                      ) : (
                        <strong className="font-mono text-indigo-600 dark:text-indigo-400">{bcrDraft}x</strong>
                      )}
                    </div>
                  </div>

                  {allowCompliance && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={handleSaveCompliance}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition cursor-pointer disabled:opacity-50"
                      >
                        Save Compliance Gate
                      </button>
                    </div>
                  )}
                </div>

                {/* RCPSP Recommended Schedule */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center space-x-1.5">
                      <Calendar className="w-3.5 h-3.5 text-emerald-500" />
                      <span>{isBn ? 'প্রস্তাবিত সময়সূচি (RCPSP)' : 'RCPSP Recommended Execution Window'}</span>
                    </span>
                    <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                      {proposal.approving_authority} Review
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <span className="text-[10px] text-slate-400 block">{isBn ? 'সম্ভাব্য শুরু' : 'Estimated Start Date'}</span>
                      <strong className="text-slate-900 dark:text-white font-mono">
                        {proposal.suggested_start_date ? formatBDDate(proposal.suggested_start_date) : 'Upon approval'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">{isBn ? 'সম্ভাব্য সমাপ্তি' : 'Projected End Date'}</span>
                      <strong className="text-slate-900 dark:text-white font-mono">
                        {proposal.suggested_end_date ? formatBDDate(proposal.suggested_end_date) : 'Calculated'}
                      </strong>
                    </div>
                  </div>
                  {proposal.review_notes && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 italic pt-2 border-t border-slate-200 dark:border-slate-700">
                      "{proposal.review_notes}"
                    </p>
                  )}
                </div>

                {/* Components Breakdown */}
                <div className="space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center space-x-1.5">
                    <GitFork className="w-4 h-4 text-emerald-500" />
                    <span>
                      {isBn
                        ? `প্রকল্পের অঙ্গসমূহ (${proposal.components?.length || 0})`
                        : `Planned Infrastructure Components (${proposal.components?.length || 0})`}
                    </span>
                  </h4>

                  {proposal.components && proposal.components.length > 0 ? (
                    <div className="space-y-2">
                      {proposal.components.map((c) => (
                        <div
                          key={c.component_id}
                          className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 text-xs flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="flex items-center space-x-2">
                            <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                              {c.component_id}
                            </span>
                            <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300">
                              {c.component_type}
                            </span>
                            <span className="text-[11px] text-slate-400">{c.ececuting_agency}</span>
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 font-mono">
                            Ratio: <strong>{Math.round((c.budget_ratio || 0) * 100)}%</strong> •{' '}
                            <strong>{c.allocated_cost ?? (proposal.cost * c.budget_ratio).toFixed(2)} Cr Tk</strong>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 italic">
                      Standard civil infrastructure package (Goods & Works).
                    </p>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};
