import React, { useState, useEffect } from 'react';
import { CivicIssue, User } from '../types';
import { api } from '../api';
import {
  ChevronUp, AlertCircle, MapPin, Clock, RefreshCw,
  AlertTriangle, ShieldCheck, CheckCircle2, ArrowUpRight
} from 'lucide-react';
import { canUpdateCivicIssueStatus } from '../utils/rbac';

interface CommunityIssueFeedProps {
  projectId?: string | null;
  user?: User | null;
  onOpenReportModal: () => void;
  onSelectProject?: (projectId: string) => void;
}

function getSlaBadgeInfo(issue: CivicIssue): { label: string; isOverdue: boolean } {
  const closed = ['Remediated', 'Closed'].includes(issue.status);
  if (closed) return { label: `Resolved (${issue.sla_hours || 72}h SLA)`, isOverdue: false };
  if (!issue.sla_due_at) return { label: `${issue.sla_hours || 72}h SLA`, isOverdue: false };
  const diffHours = Math.round((new Date(issue.sla_due_at).getTime() - Date.now()) / 3600000);
  if (diffHours < 0) return { label: `Overdue ${Math.abs(diffHours)}h`, isOverdue: true };
  return { label: `SLA: ${diffHours}h left`, isOverdue: false };
}

export const CommunityIssueFeed: React.FC<CommunityIssueFeedProps> = ({
  projectId,
  user = null,
  onOpenReportModal,
  onSelectProject,
}) => {
  const [issues, setIssues] = useState<CivicIssue[]>([]);
  const [upvotedMap, setUpvotedMap] = useState<Record<string, boolean>>({});
  const [filterCategory, setFilterCategory] = useState<string>('All');
  const [isLoading, setIsLoading] = useState(false);

  // Officer GRS dispatch editing
  const [editingIssueId, setEditingIssueId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<string>('Assigned');
  const [editAgency, setEditAgency] = useState<string>('LGD');
  const [editNotes, setEditNotes] = useState<string>('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const allowOfficerDispatch = canUpdateCivicIssueStatus(user);

  const loadIssues = async () => {
    setIsLoading(true);
    try {
      const data = await api.getCivicIssues(projectId || undefined);
      setIssues(data);
    } catch (err) {
      console.error('Failed to load civic issues:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadIssues();
    const saved = localStorage.getItem('civicgrid_user_upvotes');
    if (saved) {
      try {
        setUpvotedMap(JSON.parse(saved));
      } catch {
        // ignore
      }
    }
  }, [projectId]);

  const handleUpvote = async (issueId: string) => {
    if (upvotedMap[issueId]) return;

    setIssues((prev) =>
      prev.map((issue) => (issue.id === issueId ? { ...issue, upvotes: issue.upvotes + 1 } : issue))
    );

    const newMap = { ...upvotedMap, [issueId]: true };
    setUpvotedMap(newMap);
    localStorage.setItem('civicgrid_user_upvotes', JSON.stringify(newMap));

    try {
      await api.upvoteCivicIssue(issueId);
    } catch (err) {
      console.warn('Backend upvote sync failed, persisted locally', err);
    }
  };

  const handleEscalate = async (issueId: string) => {
    setBusyId(issueId);
    try {
      const updated = await api.escalateCivicIssue(issueId);
      setIssues((prev) => prev.map((it) => (it.id === issueId ? updated : it)));
    } catch (err) {
      console.error('Failed to escalate civic issue:', err);
    } finally {
      setBusyId(null);
    }
  };

  const handleDispatchSave = async (issueId: string) => {
    if (!allowOfficerDispatch) return;
    setBusyId(issueId);
    try {
      const updated = await api.updateCivicIssueStatus(issueId, {
        status: editStatus,
        assigned_agency: editAgency,
        resolution_notes: editNotes.trim() || undefined,
      });
      setIssues((prev) => prev.map((it) => (it.id === issueId ? updated : it)));
      setEditingIssueId(null);
    } catch (err) {
      console.error('Failed to dispatch GRS update:', err);
    } finally {
      setBusyId(null);
    }
  };

  const filteredIssues = issues.filter((i) => {
    if (filterCategory === 'All') return true;
    return i.category === filterCategory;
  });

  const statusColor = (st: string) => {
    switch (st) {
      case 'Remediated':
      case 'Closed':
        return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
      case 'Under Investigation':
      case 'Assigned':
        return 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 border-sky-200 dark:border-sky-800';
      default:
        return 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800';
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4 shadow-sm">
      {/* Header & Report Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 text-rose-500" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Citizen Disruption & GRS SLA Feed
            </h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/40">
              {issues.length} Active Reports
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Public ground observations with agency dispatch, SLA countdown & escalation
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={loadIssues}
            title="Refresh Feed"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={onOpenReportModal}
            className="px-3 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-500 hover:to-amber-500 rounded-lg shadow-sm transition-all flex items-center space-x-1.5 cursor-pointer"
          >
            <span>+ Report Civic Issue</span>
          </button>
        </div>
      </div>

      {/* Filter Chips */}
      <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 text-xs scrollbar-none">
        {['All', 'Traffic Bottleneck', 'Waterlogging', 'Safety Hazard', 'Work Stalled', 'Road Damage'].map((cat) => (
          <button
            key={cat}
            onClick={() => setFilterCategory(cat)}
            className={`px-2.5 py-1 rounded-full whitespace-nowrap text-[11px] font-medium transition-colors cursor-pointer ${
              filterCategory === cat
                ? 'bg-cyan-500 text-white font-semibold'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Issues List */}
      <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
        {filteredIssues.length === 0 ? (
          <div className="text-center py-8 text-xs text-slate-400">
            No civic issues reported matching the current filter.
          </div>
        ) : (
          filteredIssues.map((issue) => {
            const hasUpvoted = !!upvotedMap[issue.id];
            const sla = getSlaBadgeInfo(issue);
            const isClosed = ['Remediated', 'Closed'].includes(issue.status);
            const isEditing = editingIssueId === issue.id;

            return (
              <div
                key={issue.id}
                className="p-3 rounded-lg border border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-800/30 hover:border-slate-200 dark:hover:border-slate-700 transition-colors space-y-2"
              >
                <div className="flex items-start gap-3">
                  {/* Upvote Button Column */}
                  <button
                    onClick={() => handleUpvote(issue.id)}
                    disabled={hasUpvoted}
                    className={`flex flex-col items-center justify-center min-w-[42px] px-2 py-1.5 rounded-lg border transition-all cursor-pointer ${
                      hasUpvoted
                        ? 'border-cyan-500 bg-cyan-50 dark:bg-cyan-950/40 text-cyan-600 dark:text-cyan-400'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-cyan-400 hover:text-cyan-500'
                    }`}
                    title={hasUpvoted ? 'You upvoted this issue' : 'Upvote this issue to raise predictive risk weighting'}
                  >
                    <ChevronUp className={`w-4 h-4 ${hasUpvoted ? 'stroke-[2.5]' : ''}`} />
                    <span className="text-xs font-bold font-mono">{issue.upvotes}</span>
                  </button>

                  {/* Issue Details */}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                        {issue.category}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusColor(issue.status)}`}>
                        {issue.status}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold flex items-center space-x-1 ${
                          sla.isOverdue
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        <Clock className="w-2.5 h-2.5" />
                        <span>{sla.label}</span>
                      </span>
                      {issue.escalated && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white flex items-center space-x-1">
                          <AlertTriangle className="w-2.5 h-2.5" />
                          <span>ESCALATED</span>
                        </span>
                      )}
                      {issue.project_id && (
                        <button
                          onClick={() => onSelectProject && onSelectProject(issue.project_id)}
                          className="text-[10px] font-mono text-cyan-600 dark:text-cyan-400 hover:underline font-semibold"
                        >
                          [{issue.project_id}]
                        </button>
                      )}
                    </div>

                    <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed font-medium">
                      {issue.description}
                    </p>

                    {issue.resolution_notes && (
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 px-2.5 py-1 rounded-md border border-emerald-200/70 dark:border-emerald-800/60">
                        <strong>Official Action:</strong> {issue.resolution_notes}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400 pt-0.5">
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-slate-400" />
                        {issue.location_name} • Assigned: <strong>{issue.assigned_agency || 'LGD'}</strong>
                      </span>
                      <div className="flex items-center space-x-2">
                        {!issue.escalated && !isClosed && (
                          <button
                            type="button"
                            disabled={busyId === issue.id}
                            onClick={() => handleEscalate(issue.id)}
                            className="px-2 py-0.5 rounded bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800 font-bold flex items-center space-x-1 cursor-pointer"
                          >
                            <ArrowUpRight className="w-2.5 h-2.5" />
                            <span>Escalate</span>
                          </button>
                        )}
                        {allowOfficerDispatch && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingIssueId(isEditing ? null : issue.id);
                              setEditStatus(issue.status);
                              setEditAgency(issue.assigned_agency || 'LGD');
                              setEditNotes(issue.resolution_notes || '');
                            }}
                            className="px-2 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 font-bold flex items-center space-x-1 cursor-pointer"
                          >
                            <ShieldCheck className="w-2.5 h-2.5" />
                            <span>Dispatch</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Photo Thumbnail */}
                  {issue.photo_url && (
                    <div className="w-14 h-14 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 flex-shrink-0">
                      <img
                        src={issue.photo_url}
                        alt="Civic issue evidence"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                </div>

                {/* Officer GRS Dispatch Controls */}
                {allowOfficerDispatch && isEditing && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value)}
                      className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900"
                    >
                      <option value="Open">Open</option>
                      <option value="Assigned">Assigned</option>
                      <option value="Under Investigation">Under Investigation</option>
                      <option value="Remediated">Remediated</option>
                      <option value="Closed">Closed</option>
                    </select>
                    <select
                      value={editAgency}
                      onChange={(e) => setEditAgency(e.target.value)}
                      className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900"
                    >
                      <option value="LGD">LGD</option>
                      <option value="PWD">PWD</option>
                      <option value="MOEDU">MOEDU</option>
                      <option value="LGED">LGED</option>
                      <option value="BBA">BBA</option>
                    </select>
                    <div className="flex items-center space-x-1">
                      <input
                        type="text"
                        placeholder="Field action note..."
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        className="flex-1 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        disabled={busyId === issue.id}
                        onClick={() => handleDispatchSave(issue.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center space-x-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Save</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default CommunityIssueFeed;
