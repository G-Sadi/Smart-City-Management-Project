import React, { useState } from 'react';
import { X, Save, AlertCircle, Building2, MapPin, DollarSign, Clock } from 'lucide-react';
import { Proposal, Agency, User } from '../types';
import { api } from '../api';
import { canEditProposal, getAllowedStatusTransitions } from '../utils/rbac';

interface ProposalEditModalProps {
  isOpen: boolean;
  proposal: Proposal | null;
  user: User | null;
  agencies: Agency[];
  onClose: () => void;
  onUpdated: (updated: Proposal) => void;
}

export const ProposalEditModal: React.FC<ProposalEditModalProps> = ({
  isOpen,
  proposal,
  user,
  agencies,
  onClose,
  onUpdated,
}) => {
  const syncKey = `${proposal?.proposal_id || ''}::${isOpen}`;
  const [prevSyncKey, setPrevSyncKey] = useState(syncKey);
  const [name, setName] = useState(proposal?.name || '');
  const [location, setLocation] = useState(proposal?.location || '');
  const [execAgency, setExecAgency] = useState(proposal?.exec || 'LGD');
  const [cost, setCost] = useState<number>(proposal?.cost || 10);
  const [timespan, setTimespan] = useState<number>(proposal?.timespan || 1);
  const [latitude, setLatitude] = useState<number>(proposal?.latitude || 23.75);
  const [longitude, setLongitude] = useState<number>(proposal?.longitude || 90.52);
  const [goal, setGoal] = useState(proposal?.goal || '');
  const [status, setStatus] = useState(proposal?.status || 'Pending');
  const [reviewNotes, setReviewNotes] = useState(proposal?.review_notes || '');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (prevSyncKey !== syncKey) {
    setPrevSyncKey(syncKey);
    if (proposal) {
      setName(proposal.name || '');
      setLocation(proposal.location || '');
      setExecAgency(proposal.exec || 'LGD');
      setCost(proposal.cost || 1);
      setTimespan(proposal.timespan || 1);
      setLatitude(proposal.latitude || 23.75);
      setLongitude(proposal.longitude || 90.52);
      setGoal(proposal.goal || '');
      setStatus(proposal.status || 'Pending');
      setReviewNotes(proposal.review_notes || '');
      setErrorMsg(null);
    }
  }

  // Strict Component-Level RBAC Guard: NEVER mount or render edit modal for Citizens / unauthenticated users
  if (!isOpen || !proposal || !canEditProposal(user)) {
    return null;
  }

  const execAgencies = agencies.filter((a) => a.type === 'EXEC');
  const allowedStatuses = getAllowedStatusTransitions(user);
  const statusOptions = allowedStatuses.includes(status)
    ? allowedStatuses
    : [status, ...allowedStatuses];

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditProposal(user)) {
      setErrorMsg('Forbidden: Your current role cannot edit proposals.');
      return;
    }
    if (!name.trim()) {
      setErrorMsg('Proposal name is required.');
      return;
    }
    if (cost <= 0) {
      setErrorMsg('Budget cost must be greater than 0.');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const updated = await api.updateProposal(proposal.proposal_id, {
        name: name.trim(),
        location: location.trim(),
        exec: execAgency,
        cost: Number(cost),
        timespan: Number(timespan),
        latitude: Number(latitude),
        longitude: Number(longitude),
        goal: goal.trim() || undefined,
        status: status !== proposal.status ? status : undefined,
        review_notes: reviewNotes.trim() || undefined,
      });
      onUpdated(updated);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update proposal.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 w-full max-w-xl max-h-[90vh] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/40">
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300">
                {proposal.proposal_id}
              </span>
              <span className="text-[10px] font-semibold text-slate-500">
                {user?.role} Edit Mode
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mt-0.5">
              Edit DPP Proposal Details
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 overflow-y-auto space-y-4 text-xs">
          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
              Proposal Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1 flex items-center space-x-1">
                <MapPin className="w-3.5 h-3.5 text-slate-400" />
                <span>Municipal Zone *</span>
              </label>
              <input
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1 flex items-center space-x-1">
                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                <span>Executing Agency</span>
              </label>
              <select
                value={execAgency}
                onChange={(e) => setExecAgency(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {execAgencies.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} - {a.name}
                  </option>
                ))}
                {execAgencies.length === 0 && (
                  <>
                    <option value="LGD">LGD</option>
                    <option value="MOEDU">MOEDU</option>
                    <option value="PWD">PWD</option>
                    <option value="LGED">LGED</option>
                    <option value="BBA">BBA</option>
                  </>
                )}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1 flex items-center space-x-1">
                <DollarSign className="w-3.5 h-3.5 text-slate-400" />
                <span>Cost (Cr Tk)</span>
              </label>
              <input
                type="number"
                min="0.5"
                step="0.5"
                required
                value={cost}
                onChange={(e) => setCost(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1 flex items-center space-x-1">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span>Timespan (Yrs)</span>
              </label>
              <input
                type="number"
                min="1"
                max="15"
                required
                value={timespan}
                onChange={(e) => setTimespan(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Workflow Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {statusOptions.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Latitude
              </label>
              <input
                type="number"
                step="0.0001"
                value={latitude}
                onChange={(e) => setLatitude(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Longitude
              </label>
              <input
                type="number"
                step="0.0001"
                value={longitude}
                onChange={(e) => setLongitude(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
              Strategic Goal / Purpose
            </label>
            <textarea
              rows={2}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
              Review / Audit Remarks
            </label>
            <input
              type="text"
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition flex items-center space-x-1.5 shadow-sm disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Saving Changes...' : 'Save Proposal'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
