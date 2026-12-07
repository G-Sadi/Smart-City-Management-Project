import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  FileSpreadsheet, Landmark, AlertTriangle, CheckCircle2, Clock, Plus,
  RefreshCw, Building2, ChevronUp, ShieldAlert, FileCheck2, Flame,
  TrendingUp, Briefcase, ExternalLink
} from 'lucide-react';
import {
  Project, Agency, User, TenderPackage, AdpRelease, CivicIssue
} from '../types';
import { api } from '../api';
import { canCreateProposal, canManageProposalStatus, isCitizenRole } from '../utils/rbac';
import { useLanguage } from '../context/LanguageContext';

interface GovOpsConsoleProps {
  user: User | null;
  projects: Project[];
  agencies: Agency[];
  onDataChanged?: () => void;
  onSelectProject?: (projectId: string) => void;
}

const TENDER_STAGES = [
  'NIT Published',
  'Evaluation',
  'NOA Issued',
  'Work Order Active',
  'Completed',
  'Terminated',
];

const ISSUE_STATUSES = ['Open', 'Assigned', 'Under Investigation', 'Remediated', 'Closed'];

export const GovOpsConsole: React.FC<GovOpsConsoleProps> = ({
  user,
  projects,
  agencies,
  onDataChanged,
  onSelectProject,
}) => {
  const { isBn, formatCrTk } = useLanguage();
  const [subTab, setSubTab] = useState<'tenders' | 'adp' | 'grs'>('tenders');
  const [loading, setLoading] = useState(true);
  const [tenders, setTenders] = useState<TenderPackage[]>([]);
  const [adpReleases, setAdpReleases] = useState<AdpRelease[]>([]);
  const [issues, setIssues] = useState<CivicIssue[]>([]);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filters
  const [agencyFilter, setAgencyFilter] = useState<string>('ALL');
  const [stageFilter, setStageFilter] = useState<string>('ALL');

  // e-GP Registration Form
  const [showNewTenderForm, setShowNewTenderForm] = useState(false);
  const [pkgCode, setPkgCode] = useState('LGD/OTM/2026-W09');
  const [egpId, setEgpId] = useState('eGP-992104');
  const [tenderProjectId, setTenderProjectId] = useState(projects[0]?.project_id || 'proj0001');
  const [tenderAgency, setTenderAgency] = useState(user?.agency || 'LGD');
  const [tenderTitle, setTenderTitle] = useState('');
  const [procMethod, setProcMethod] = useState('OTM');
  const [officialEst, setOfficialEst] = useState<number>(18.5);
  const [contractorName, setContractorName] = useState('');

  // Inline Tender Edits
  const [editingTenderId, setEditingTenderId] = useState<string | null>(null);
  const [editStage, setEditStage] = useState('Work Order Active');
  const [editMilestone, setEditMilestone] = useState<number>(35);
  const [editIpc, setEditIpc] = useState<number>(4.5);
  const [editContractor, setEditContractor] = useState('');

  // New ADP Release Form
  const [showNewAdpForm, setShowNewAdpForm] = useState(false);
  const [adpFy, setAdpFy] = useState('FY 2025-26');
  const [adpProjectId, setAdpProjectId] = useState(projects[0]?.project_id || 'proj0001');
  const [adpAgency, setAdpAgency] = useState(user?.agency || 'LGD');
  const [adpAlloc, setAdpAlloc] = useState<number>(25.0);
  const [adpReleased, setAdpReleased] = useState<number>(18.0);
  const [adpDisbursed, setAdpDisbursed] = useState<number>(14.2);
  const [adpGoRef, setAdpGoRef] = useState('GO-27.00.0000.041.26-205');
  const [adpTranche, setAdpTranche] = useState('Q3 Release');

  // GRS Ticket Dispatch State
  const [editingIssueId, setEditingIssueId] = useState<string | null>(null);
  const [issueStatusDraft, setIssueStatusDraft] = useState('Assigned');
  const [issueAgencyDraft, setIssueAgencyDraft] = useState('LGD');
  const [issueNotesDraft, setIssueNotesDraft] = useState('');

  const isCitizen = isCitizenRole(user);
  const allowTenderWrite = !isCitizen && canCreateProposal(user);
  const allowSupplyWrite = !isCitizen && canManageProposalStatus(user);

  const showToast = (type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 4500);
  };

  const loadAllSupplyData = useCallback(async () => {
    setLoading(true);
    try {
      const [tData, aData, iData] = await Promise.all([
        api.getTenders(),
        api.getAdpReleases(),
        api.getCivicIssues(),
      ]);
      setTenders(tData);
      setAdpReleases(aData);
      setIssues(iData);
    } catch (err) {
      console.error('Failed loading GovOps data:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAllSupplyData();
  }, [loadAllSupplyData, user?.username, user?.role]);

  const execAgencies = useMemo(() => {
    const execs = agencies.filter(a => a.type === 'EXEC');
    return execs.length > 0 ? execs : [{ code: 'LGD', name: 'Local Government Division', type: 'EXEC' }];
  }, [agencies]);

  const filteredTenders = useMemo(() => {
    return tenders.filter(t => {
      if (agencyFilter !== 'ALL' && t.agency !== agencyFilter) return false;
      if (stageFilter !== 'ALL' && t.stage !== stageFilter) return false;
      return true;
    });
  }, [tenders, agencyFilter, stageFilter]);

  const filteredAdp = useMemo(() => {
    return adpReleases.filter(r => {
      if (agencyFilter !== 'ALL' && r.agency !== agencyFilter) return false;
      return true;
    });
  }, [adpReleases, agencyFilter]);

  const supplyMetrics = useMemo(() => {
    const totalEst = tenders.reduce((s, t) => s + (t.official_estimate_cr || 0), 0);
    const totalBilled = tenders.reduce((s, t) => s + (t.ipc_billed_cr || 0), 0);
    const avgMilestone = tenders.length > 0
      ? tenders.reduce((s, t) => s + (t.milestone_pct || 0), 0) / tenders.length
      : 0;
    const totalAlloc = adpReleases.reduce((s, r) => s + (r.adp_allocation_cr || 0), 0);
    const totalReleased = adpReleases.reduce((s, r) => s + (r.fund_released_cr || 0), 0);
    const totalDisbursed = adpReleases.reduce((s, r) => s + (r.actual_disbursed_cr || 0), 0);
    const rdppAlerts = adpReleases.filter(r => r.rdpp_status !== 'Within DPP Limit').length;
    const breachedSla = issues.filter(i => {
      if (i.status === 'Remediated' || i.status === 'Closed') return false;
      if (i.escalated) return true;
      return i.sla_due_at ? new Date(i.sla_due_at).getTime() < Date.now() : false;
    }).length;
    return {
      totalEst,
      totalBilled,
      avgMilestone,
      totalAlloc,
      totalReleased,
      totalDisbursed,
      rdppAlerts,
      breachedSla,
    };
  }, [tenders, adpReleases, issues]);

  const handleCreateTender = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allowTenderWrite) return;
    try {
      await api.createTender({
        package_code: pkgCode,
        egp_tender_id: egpId,
        project_id: tenderProjectId,
        agency: tenderAgency,
        title: tenderTitle.trim() || `Procurement Lot for ${tenderProjectId}`,
        procurement_method: procMethod,
        official_estimate_cr: officialEst,
        contractor_name: contractorName.trim() || undefined,
      });
      setTenderTitle('');
      setContractorName('');
      setShowNewTenderForm(false);
      await loadAllSupplyData();
      onDataChanged?.();
      showToast('success', 'e-GP procurement package registered cleanly.');
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to register tender.');
    }
  };

  const handleSaveTenderEdit = async (tenderId: string) => {
    if (!allowTenderWrite) return;
    try {
      await api.updateTender(tenderId, {
        stage: editStage,
        milestone_pct: editMilestone,
        ipc_billed_cr: editIpc,
        contractor_name: editContractor.trim() || undefined,
      });
      setEditingTenderId(null);
      await loadAllSupplyData();
      showToast('success', 'Tender stage & IPC billing milestone updated.');
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to update tender.');
    }
  };

  const handleCreateAdpRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allowSupplyWrite) return;
    try {
      await api.createAdpRelease({
        fiscal_year: adpFy,
        project_id: adpProjectId,
        agency: adpAgency,
        adp_allocation_cr: adpAlloc,
        fund_released_cr: adpReleased,
        actual_disbursed_cr: adpDisbursed,
        go_reference: adpGoRef,
        tranche_label: adpTranche,
      });
      setShowNewAdpForm(false);
      await loadAllSupplyData();
      onDataChanged?.();
      showToast('success', 'FY ADP fund release tranche recorded in Treasury Ledger.');
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to record ADP release.');
    }
  };

  const handleUpdateIssueStatus = async (issueId: string) => {
    if (!allowSupplyWrite) return;
    try {
      await api.updateCivicIssueStatus(issueId, {
        status: issueStatusDraft,
        assigned_agency: issueAgencyDraft,
        resolution_notes: issueNotesDraft.trim() || undefined,
      });
      setEditingIssueId(null);
      await loadAllSupplyData();
      showToast('success', 'Citizen GRS ticket updated & logged in immutable ledger.');
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to update GRS ticket.');
    }
  };

  const handleEscalateIssue = async (issueId: string) => {
    try {
      await api.escalateCivicIssue(issueId);
      await loadAllSupplyData();
      showToast('success', 'Issue escalated to Ministerial SLA watch.');
    } catch (err: any) {
      showToast('error', err?.message || 'Escalation failed.');
    }
  };

  const getSlaBadge = (issue: CivicIssue) => {
    if (issue.status === 'Remediated' || issue.status === 'Closed') {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
          ✓ Resolved
        </span>
      );
    }
    const dueMs = issue.sla_due_at ? new Date(issue.sla_due_at).getTime() : Date.now() + 72 * 3600000;
    const hoursLeft = Math.round((dueMs - Date.now()) / 3600000);
    if (hoursLeft <= 0) {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300 border border-rose-300 dark:border-rose-800">
          SLA Breached ({Math.abs(hoursLeft)}h overdue)
        </span>
      );
    }
    if (hoursLeft <= 12) {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
          Urgent: {hoursLeft}h SLA left
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300">
        SLA: {hoursLeft}h remaining
      </span>
    );
  };

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      {/* Banner Header */}
      <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-emerald-950 text-white shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
              {isCitizen
                ? (isBn ? 'জনস্বচ্ছতা পোর্টাল (পাঠযোগ্য)' : 'Public Supply Transparency Portal')
                : `${user?.role || 'OFFICER'} Supply Operations`}
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold tracking-tight flex items-center space-x-2">
            <Briefcase className="w-5 h-5 text-emerald-400" />
            <span>
              {isBn
                ? 'ই-জিপি টেন্ডার, এডিপি তহবিল ও নাগরিক অভিযোগ (GRS) হাব'
                : 'Bangladesh e-GP Procurement, FY ADP Ledger & Citizen GRS Hub'}
            </span>
          </h2>
          <p className="text-xs text-slate-300 max-w-2xl">
            {isBn
              ? 'দরপত্রের অগ্রগতি, অর্থবছরের এডিপি অর্থছাড় ও আরডিপিপি সতর্কতা এবং নাগরিক অভিযোগের SLA ট্র্যাক করুন।'
              : 'Monitor CPTU e-GP tender stages, Ministry ADP fund disbursements & RDPP escalation alerts, and time-bound Citizen Grievance SLAs.'}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="px-3 py-2 rounded-xl bg-white/10 backdrop-blur-sm border border-white/10">
            <span className="text-[10px] text-slate-300 block">e-GP Packages</span>
            <strong className="text-sm font-extrabold">{tenders.length}</strong>
          </div>
          <div className="px-3 py-2 rounded-xl bg-white/10 backdrop-blur-sm border border-white/10">
            <span className="text-[10px] text-slate-300 block">IPC Billed</span>
            <strong className="text-sm font-extrabold text-emerald-300">{formatCrTk(supplyMetrics.totalBilled)}</strong>
          </div>
          <div className="px-3 py-2 rounded-xl bg-white/10 backdrop-blur-sm border border-white/10">
            <span className="text-[10px] text-slate-300 block">RDPP Alerts</span>
            <strong className="text-sm font-extrabold text-amber-300">{supplyMetrics.rdppAlerts}</strong>
          </div>
          <div className="px-3 py-2 rounded-xl bg-white/10 backdrop-blur-sm border border-white/10">
            <span className="text-[10px] text-slate-300 block">SLA Escalations</span>
            <strong className="text-sm font-extrabold text-rose-300">{supplyMetrics.breachedSla}</strong>
          </div>
        </div>
      </div>

      {/* Sub-navigation + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('tenders')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 cursor-pointer ${
              subTab === 'tenders'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{isBn ? 'ই-জিপি টেন্ডার' : `e-GP Tenders (${tenders.length})`}</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('adp')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 cursor-pointer ${
              subTab === 'adp'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Landmark className="w-3.5 h-3.5" />
            <span>{isBn ? 'এডিপি ও আরডিপিপি' : `FY ADP & RDPP Ledger (${adpReleases.length})`}</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('grs')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 cursor-pointer ${
              subTab === 'grs'
                ? 'bg-rose-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>{isBn ? 'নাগরিক অভিযোগ (GRS SLA)' : `Citizen GRS SLA Desk (${issues.length})`}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={loadAllSupplyData}
          className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center space-x-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{isBn ? 'রিফ্রেশ' : 'Sync Ledger'}</span>
        </button>
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center space-x-2 ${
            banner.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
          }`}
        >
          {banner.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          <span className="font-medium">{banner.text}</span>
        </div>
      )}

      {/* SUBTAB 1: e-GP PROCUREMENT TRACKER */}
      {subTab === 'tenders' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={agencyFilter}
                onChange={(e) => setAgencyFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200"
              >
                <option value="ALL">All Agencies</option>
                {execAgencies.map(a => (
                  <option key={a.code} value={a.code}>{a.code}</option>
                ))}
              </select>

              <select
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200"
              >
                <option value="ALL">All Procurement Stages</option>
                {TENDER_STAGES.map(st => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </div>

            {allowTenderWrite && (
              <button
                type="button"
                onClick={() => setShowNewTenderForm(prev => !prev)}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center space-x-1.5 shadow-sm cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Register e-GP Tender Package</span>
              </button>
            )}
          </div>

          {allowTenderWrite && showNewTenderForm && (
            <form
              onSubmit={handleCreateTender}
              className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/60 space-y-3 text-xs"
            >
              <h3 className="font-bold text-slate-900 dark:text-white flex items-center space-x-2">
                <FileCheck2 className="w-4 h-4 text-emerald-500" />
                <span>Register New CPTU e-GP Procurement Package</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input
                  required
                  value={pkgCode}
                  onChange={(e) => setPkgCode(e.target.value)}
                  placeholder="Package Code (e.g. LGD/OTM/2026-W1)"
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <input
                  required
                  value={egpId}
                  onChange={(e) => setEgpId(e.target.value)}
                  placeholder="e-GP ID (e.g. eGP-992104)"
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <select
                  value={tenderProjectId}
                  onChange={(e) => setTenderProjectId(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {projects.slice(0, 40).map(p => (
                    <option key={p.project_id} value={p.project_id}>
                      [{p.project_id}] {p.name.slice(0, 36)}
                    </option>
                  ))}
                </select>
                <select
                  value={tenderAgency}
                  onChange={(e) => setTenderAgency(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {execAgencies.map(a => (
                    <option key={a.code} value={a.code}>{a.code}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input
                  required
                  value={tenderTitle}
                  onChange={(e) => setTenderTitle(e.target.value)}
                  placeholder="Work Package Title *"
                  className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <select
                  value={procMethod}
                  onChange={(e) => setProcMethod(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="OTM">OTM (Open Tendering)</option>
                  <option value="LTM">LTM (Limited Tendering)</option>
                  <option value="RFP">RFP (Consulting)</option>
                  <option value="DPM">DPM (Direct Procurement)</option>
                </select>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  required
                  value={officialEst}
                  onChange={(e) => setOfficialEst(Number(e.target.value))}
                  placeholder="Official Est (Cr Tk)"
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <input
                  value={contractorName}
                  onChange={(e) => setContractorName(e.target.value)}
                  placeholder="Awarded Contractor Firm (Optional if NIT stage)"
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                >
                  Save Tender Package
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredTenders.map((pkg) => {
              const isEditing = editingTenderId === pkg.id;
              return (
                <div
                  key={pkg.id}
                  className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                        {pkg.egp_tender_id}
                      </span>
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {pkg.package_code}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                        {pkg.procurement_method} • {pkg.agency}
                      </span>
                    </div>
                    <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      {pkg.stage}
                    </span>
                  </div>

                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2">{pkg.title}</h4>
                    {pkg.project_id && (
                      <button
                        type="button"
                        onClick={() => onSelectProject?.(pkg.project_id!)}
                        className="text-[11px] font-mono text-cyan-600 dark:text-cyan-400 hover:underline mt-0.5 inline-flex items-center space-x-1 cursor-pointer"
                      >
                        <span>Linked Project: {pkg.project_id}</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-400 block">Estimate / Award</span>
                      <strong className="text-slate-800 dark:text-slate-100">
                        {formatCrTk(pkg.contract_value_cr || pkg.official_estimate_cr)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">IPC Certified</span>
                      <strong className="text-emerald-600 dark:text-emerald-400">
                        {formatCrTk(pkg.ipc_billed_cr)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Work Milestone</span>
                      <strong className="text-indigo-600 dark:text-indigo-400">{pkg.milestone_pct}%</strong>
                    </div>
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 rounded-full transition-all"
                      style={{ width: `${Math.min(100, Math.max(0, pkg.milestone_pct))}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="truncate">
                      Contractor: <strong className="text-slate-700 dark:text-slate-200">{pkg.contractor_name || 'Pending Bidding'}</strong>
                    </span>
                    {allowTenderWrite && (
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditing) {
                            setEditingTenderId(null);
                          } else {
                            setEditingTenderId(pkg.id);
                            setEditStage(pkg.stage);
                            setEditMilestone(pkg.milestone_pct);
                            setEditIpc(pkg.ipc_billed_cr);
                            setEditContractor(pkg.contractor_name || '');
                          }
                        }}
                        className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        {isEditing ? 'Cancel' : 'Update Stage'}
                      </button>
                    )}
                  </div>

                  {allowTenderWrite && isEditing && (
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        <select
                          value={editStage}
                          onChange={(e) => setEditStage(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                        >
                          {TENDER_STAGES.map(st => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={editMilestone}
                          onChange={(e) => setEditMilestone(Number(e.target.value))}
                          placeholder="Milestone %"
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                        />
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          value={editIpc}
                          onChange={(e) => setEditIpc(Number(e.target.value))}
                          placeholder="IPC Cr Tk"
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          value={editContractor}
                          onChange={(e) => setEditContractor(e.target.value)}
                          placeholder="Awarded contractor name"
                          className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveTenderEdit(pkg.id)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SUBTAB 2: FY ADP FUND RELEASE & RDPP LEDGER */}
      {subTab === 'adp' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <span className="text-[11px] text-slate-400 block">FY ADP Allocation Pool</span>
              <strong className="text-lg font-extrabold text-slate-900 dark:text-white">{formatCrTk(supplyMetrics.totalAlloc)}</strong>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <span className="text-[11px] text-slate-400 block">Ministry Fund Released</span>
              <strong className="text-lg font-extrabold text-indigo-600 dark:text-indigo-400">{formatCrTk(supplyMetrics.totalReleased)}</strong>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <span className="text-[11px] text-slate-400 block">Actual Expenditure Disbursed</span>
              <strong className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400">{formatCrTk(supplyMetrics.totalDisbursed)}</strong>
            </div>
          </div>

          {allowSupplyWrite && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowNewAdpForm(prev => !prev)}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center space-x-1.5 shadow-sm cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Record FY ADP Release Tranche</span>
              </button>
            </div>
          )}

          {allowSupplyWrite && showNewAdpForm && (
            <form
              onSubmit={handleCreateAdpRelease}
              className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-indigo-200 dark:border-indigo-900/60 space-y-3 text-xs"
            >
              <h3 className="font-bold text-slate-900 dark:text-white flex items-center space-x-2">
                <TrendingUp className="w-4 h-4 text-indigo-500" />
                <span>Record Ministry / Planning Commission ADP Fund Release</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input
                  value={adpFy}
                  onChange={(e) => setAdpFy(e.target.value)}
                  placeholder="FY 2025-26"
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <select
                  value={adpProjectId}
                  onChange={(e) => setAdpProjectId(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {projects.slice(0, 40).map(p => (
                    <option key={p.project_id} value={p.project_id}>
                      [{p.project_id}] {p.name.slice(0, 36)}
                    </option>
                  ))}
                </select>
                <select
                  value={adpAgency}
                  onChange={(e) => setAdpAgency(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {execAgencies.map(a => (
                    <option key={a.code} value={a.code}>{a.code}</option>
                  ))}
                </select>
                <input
                  value={adpGoRef}
                  onChange={(e) => setAdpGoRef(e.target.value)}
                  placeholder="GO Reference #"
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <input
                  type="number"
                  step="0.1"
                  value={adpAlloc}
                  onChange={(e) => setAdpAlloc(Number(e.target.value))}
                  placeholder="Allocated Cr"
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <input
                  type="number"
                  step="0.1"
                  value={adpReleased}
                  onChange={(e) => setAdpReleased(Number(e.target.value))}
                  placeholder="Released Cr"
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <input
                  type="number"
                  step="0.1"
                  value={adpDisbursed}
                  onChange={(e) => setAdpDisbursed(Number(e.target.value))}
                  placeholder="Disbursed Cr"
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <input
                  value={adpTranche}
                  onChange={(e) => setAdpTranche(e.target.value)}
                  placeholder="Tranche Label"
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
                >
                  Save ADP Tranche Release
                </button>
              </div>
            </form>
          )}

          <div className="space-y-3">
            {filteredAdp.map((rel) => {
              const releasePct = rel.adp_allocation_cr > 0
                ? Math.min(100, Math.round((rel.fund_released_cr / rel.adp_allocation_cr) * 100))
                : 0;
              const isRdpp = rel.rdpp_status !== 'Within DPP Limit';
              return (
                <div
                  key={rel.id}
                  className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                        {rel.fiscal_year} • {rel.tranche_label}
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {rel.go_reference || 'GO-Ref Pending'}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                        <Building2 className="w-3 h-3 inline mr-1" />
                        {rel.agency}
                      </span>
                    </div>

                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                        isRdpp
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300 border border-rose-300 dark:border-rose-800'
                          : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      }`}
                    >
                      {isRdpp ? `⚠ ${rel.rdpp_status}` : `✓ ${rel.rdpp_status}`}
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      {rel.project_name || rel.project_id}
                    </h4>
                    <span className="text-xs font-mono text-slate-500">
                      Release Utilization: <strong className="text-indigo-600 dark:text-indigo-400">{releasePct}%</strong>
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-400 block">ADP Allocation</span>
                      <strong className="text-slate-900 dark:text-white">{formatCrTk(rel.adp_allocation_cr)}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Released</span>
                      <strong className="text-indigo-600 dark:text-indigo-400">{formatCrTk(rel.fund_released_cr)}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Disbursed</span>
                      <strong className="text-emerald-600 dark:text-emerald-400">{formatCrTk(rel.actual_disbursed_cr)}</strong>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SUBTAB 3: CITIZEN GRS SLA & OFFICER DISPATCH DESK */}
      {subTab === 'grs' && (
        <div className="space-y-3">
          {issues.map((issue) => {
            const isEditing = editingIssueId === issue.id;
            return (
              <div
                key={issue.id}
                className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                      {issue.category}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      Status: {issue.status}
                    </span>
                    {issue.assigned_agency && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                        Assigned: {issue.assigned_agency}
                      </span>
                    )}
                    {getSlaBadge(issue)}
                    {issue.escalated && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white inline-flex items-center space-x-1">
                        <Flame className="w-3 h-3" />
                        <span>Ministerial Escalation</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center space-x-2 text-xs">
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold flex items-center space-x-1">
                      <ChevronUp className="w-3.5 h-3.5 text-cyan-500" />
                      <span>{issue.upvotes}</span>
                    </span>
                    {!issue.escalated && issue.status !== 'Remediated' && issue.status !== 'Closed' && (
                      <button
                        type="button"
                        onClick={() => handleEscalateIssue(issue.id)}
                        className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 font-semibold text-[11px] cursor-pointer"
                      >
                        Escalate SLA
                      </button>
                    )}
                    {allowSupplyWrite && (
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditing) {
                            setEditingIssueId(null);
                          } else {
                            setEditingIssueId(issue.id);
                            setIssueStatusDraft(issue.status);
                            setIssueAgencyDraft(issue.assigned_agency || 'LGD');
                            setIssueNotesDraft(issue.resolution_notes || '');
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-[11px] cursor-pointer"
                      >
                        {isEditing ? 'Close' : 'Dispatch / Resolve'}
                      </button>
                    )}
                  </div>
                </div>

                <p className="text-xs text-slate-800 dark:text-slate-200 font-medium">{issue.description}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    <Clock className="w-3 h-3 inline mr-1" />
                    {issue.location_name} • Project {issue.project_id}
                  </span>
                  <span>Reported by {issue.citizen_name}</span>
                </div>

                {issue.resolution_notes && (
                  <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-800 dark:text-emerald-200">
                    <strong>Field Dispatch Note:</strong> {issue.resolution_notes}
                  </div>
                )}

                {allowSupplyWrite && isEditing && (
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={issueStatusDraft}
                        onChange={(e) => setIssueStatusDraft(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      >
                        {ISSUE_STATUSES.map(st => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                      <select
                        value={issueAgencyDraft}
                        onChange={(e) => setIssueAgencyDraft(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      >
                        {execAgencies.map(a => (
                          <option key={a.code} value={a.code}>{a.code}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleUpdateIssueStatus(issue.id)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                      >
                        Save GRS Update
                      </button>
                    </div>
                    <input
                      value={issueNotesDraft}
                      onChange={(e) => setIssueNotesDraft(e.target.value)}
                      placeholder="Field dispatch / contractor remediation notes..."
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
