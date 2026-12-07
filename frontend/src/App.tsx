import React, { useState, useEffect, useCallback } from 'react';
import { Navbar } from './components/Navbar';
import { MapView } from './components/MapView';
import { ProjectDetailModal } from './components/ProjectDetailModal';
import { ProposalCreator } from './components/ProposalCreator';
import { ApprovingPortal } from './components/ApprovingPortal';
import { ProgressUpdateDesk } from './components/ProgressUpdateDesk';
import { AdminAuditConsole } from './components/AdminAuditConsole';
import { AnalyticsDashboard } from './components/AnalyticsDashboard';
import { AIAdvisorPanel } from './components/AIAdvisorPanel';
import { GovOpsConsole } from './components/GovOpsConsole';
import { QuickLoginModal } from './components/QuickLoginModal';
import { ProposalDetailModal } from './components/ProposalDetailModal';
import { ProposalEditModal } from './components/ProposalEditModal';
import { ExecutiveKpiRibbon } from './components/ExecutiveKpiRibbon';
import { CommandPalette } from './components/CommandPalette';
import { JudgeStressTestDrawer } from './components/JudgeStressTestDrawer';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { RoleGuidedTour } from './components/common/RoleGuidedTour';
import { Project, Proposal, Agency, AnalyticsOverview, User, ComponentItem } from './types';
import { api, subscribeBackendStatus, checkBackendHealth, subscribeDBChanges } from './api';
import { subscribeFirebaseAuthSession } from './lib/firebaseAuthService';
import {
  canAccessApprovalsPortal,
  canAccessProgressDesk,
  canAccessAdminConsole,
  canEditProposal,
  isCitizenRole,
} from './utils/rbac';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { Sliders, CheckCircle2 } from 'lucide-react';

function loadSavedUser(): User | null {
  try {
    const savedUser = localStorage.getItem('civicgrid_user') || localStorage.getItem('samurai_user');
    if (savedUser) {
      const parsed = JSON.parse(savedUser);
      if (parsed && parsed.username && parsed.username !== 'guest') {
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function isTabAllowedForUser(tab: string, u: User | null): boolean {
  if (tab === 'approvals') return canAccessApprovalsPortal(u);
  if (tab === 'progress') return canAccessProgressDesk(u);
  if (tab === 'admin') return canAccessAdminConsole(u);
  return true;
}

function AppContent() {
  const { isBn, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<string>('map');
  const [projects, setProjects] = useState<Project[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [components, setComponents] = useState<ComponentItem[]>([]);
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [user, setUser] = useState<User | null>(loadSavedUser);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedProposalId, setSelectedProposalId] = useState<string | null>(null);
  const [editingProposal, setEditingProposal] = useState<Proposal | null>(null);
  const [isBackendConnected, setIsBackendConnected] = useState<boolean | null>(null);

  // Modals & UI states
  const [isQuickLoginOpen, setIsQuickLoginOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isStressTestOpen, setIsStressTestOpen] = useState(false);
  const [dbNotification, setDbNotification] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncSuccess, setSyncSuccess] = useState(false);

  // Derived RBAC view state — guarantees zero flash of restricted views/modals across role switches
  const resolvedActiveTab = isTabAllowedForUser(activeTab, user) ? activeTab : 'proposals';
  const resolvedEditingProposal = editingProposal && canEditProposal(user) ? editingProposal : null;

  // Main Data Loader
  const loadCoreData = useCallback(async () => {
    try {
      const [projData, proposalData, agencyData, overviewData, compData] = await Promise.all([
        api.getProjects(),
        api.getProposals(),
        api.getAgencies(),
        api.getAnalyticsOverview(),
        api.getComponents()
      ]);
      setProjects(projData);
      setProposals(proposalData);
      setAgencies(agencyData);
      setOverview(overviewData);
      setComponents(compData);
    } catch (err) {
      console.error('Error loading core dataset:', err);
    }
  }, []);

  // Global Ctrl+K / Cmd+K listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Subscribe to live DB mutations (polling or socket updates)
  useEffect(() => {
    const unsub = subscribeDBChanges(() => {
      setDbNotification(isBn ? 'ডাটাবেজে পরিবর্তন সনাক্ত — সময়রেখা পুনঃগণিত' : 'Direct DB Change Detected — Schedules Recalculated');
      loadCoreData();
      setTimeout(() => setDbNotification(null), 4500);
    });
    return () => unsub();
  }, [isBn, loadCoreData]);

  // Verify current user session & subscribe to Firebase auth session updates
  useEffect(() => {
    api.getMe()
      .then(u => {
        if (u && u.username && u.username !== 'guest') {
          setUser(u);
        } else {
          setUser(null);
        }
      })
      .catch(() => { });

    const unsubFb = subscribeFirebaseAuthSession((fbUser) => {
      if (fbUser) {
        setUser(fbUser);
      }
    });
    return () => unsubFb();
  }, []);

  // Check backend health & subscribe to connection status
  useEffect(() => {
    const unsub = subscribeBackendStatus(status => {
      setIsBackendConnected(status);
    });
    checkBackendHealth();
    return () => unsub();
  }, []);

  useEffect(() => {
    loadCoreData();
  }, [user?.username, user?.role, loadCoreData]);

  const handleNavigateTab = (tab: string) => {
    setActiveTab(isTabAllowedForUser(tab, user) ? tab : 'proposals');
  };

  // Manual "Sync & Recalculate DB" handler
  const handleSyncRecalculate = async () => {
    setIsSyncing(true);
    setSyncSuccess(false);
    try {
      await api.syncAndRecalculate();
      await loadCoreData();
      setSyncSuccess(true);
      setTimeout(() => setSyncSuccess(false), 3000);
    } catch (err: any) {
      alert(`Sync failed: ${err.message}`);
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans transition-colors duration-200 overflow-x-hidden max-w-full">
      {/* Sticky Navigation Bar */}
      <Navbar
        activeTab={resolvedActiveTab}
        setActiveTab={handleNavigateTab}
        user={user}
        onOpenQuickLogin={() => setIsQuickLoginOpen(true)}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        onSyncRecalculate={handleSyncRecalculate}
        isSyncing={isSyncing}
        syncSuccess={syncSuccess}
        isBackendConnected={isBackendConnected}
        onOpenStressTest={() => setIsStressTestOpen(true)}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-12 transition-all">
        {/* Role-Specific Dismissible Guided Onboarding Banner */}
        <RoleGuidedTour
          user={user}
          onNavigateTab={handleNavigateTab}
        />

        {/* Executive Real-Time KPI Ribbon */}
        <ExecutiveKpiRibbon
          overview={overview}
          projects={projects}
        />

        {/* Tab Views wrapped in Error Boundaries */}
        <ErrorBoundary fallbackMessage="Unable to load this view. Click below to recover.">
          {resolvedActiveTab === 'map' && (
            <MapView
              projects={projects}
              components={components}
              user={user}
              onSelectProject={(id) => setSelectedProjectId(id)}
              selectedProjectId={selectedProjectId}
            />
          )}

          {resolvedActiveTab === 'analytics' && (
            <AnalyticsDashboard
              overview={overview}
              agencies={agencies}
              onRefresh={loadCoreData}
            />
          )}

          {resolvedActiveTab === 'proposals' && (
            <ProposalCreator
              user={user}
              proposals={proposals}
              agencies={agencies}
              onProposalCreated={() => {
                loadCoreData();
                if (!isCitizenRole(user)) {
                  handleNavigateTab('proposals');
                }
              }}
              onProposalsChanged={loadCoreData}
              onSelectProposal={(proposal) => setSelectedProposalId(proposal.proposal_id)}
              onEditProposal={(proposal) => {
                if (canEditProposal(user)) {
                  setEditingProposal(proposal);
                }
              }}
              onOpenQuickLogin={() => setIsQuickLoginOpen(true)}
            />
          )}

          {resolvedActiveTab === 'approvals' && (
            <ApprovingPortal
              user={user}
              onActionComplete={loadCoreData}
              onSelectProposal={(proposal) => setSelectedProposalId(proposal.proposal_id)}
              onEditProposal={(proposal) => {
                if (canEditProposal(user)) {
                  setEditingProposal(proposal);
                }
              }}
              onRedirectToPublicProposals={() => handleNavigateTab('proposals')}
            />
          )}

          {resolvedActiveTab === 'progress' && canAccessProgressDesk(user) && (
            <ProgressUpdateDesk
              user={user}
              projects={projects}
              onProgressUpdated={loadCoreData}
              onOpenStressTest={() => setIsStressTestOpen(true)}
            />
          )}

          {resolvedActiveTab === 'admin' && canAccessAdminConsole(user) && (
            <AdminAuditConsole
              user={user}
              agencies={agencies}
              onRefreshNeeded={loadCoreData}
              onOpenStressTest={() => setIsStressTestOpen(true)}
            />
          )}

          {resolvedActiveTab === 'govops' && (
            <GovOpsConsole
              user={user}
              projects={projects}
              agencies={agencies}
              onDataChanged={loadCoreData}
              onSelectProject={(id) => {
                setSelectedProjectId(id);
                handleNavigateTab('map');
              }}
            />
          )}

          {resolvedActiveTab === 'ai' && (
            <AIAdvisorPanel
              projects={projects}
              agencies={agencies}
              overview={overview}
              onSelectProject={(id) => setSelectedProjectId(id)}
              onNavigateTab={handleNavigateTab}
              onOpenStressTest={() => setIsStressTestOpen(true)}
              onRecalculate={handleSyncRecalculate}
            />
          )}
        </ErrorBoundary>
      </main>

      {/* Project Detail Modal */}
      <ProjectDetailModal
        projectId={selectedProjectId}
        onClose={() => setSelectedProjectId(null)}
        onRefreshNeeded={loadCoreData}
      />

      {/* Proposal Detail & Single-Rating Modal */}
      <ProposalDetailModal
        proposalId={selectedProposalId}
        initialProposal={proposals.find(p => p.proposal_id === selectedProposalId) || null}
        user={user}
        onClose={() => setSelectedProposalId(null)}
        onEditProposal={(proposal) => {
          if (canEditProposal(user)) {
            setSelectedProposalId(null);
            setEditingProposal(proposal);
          }
        }}
        onProposalMutated={loadCoreData}
        onOpenQuickLogin={() => setIsQuickLoginOpen(true)}
      />

      {/* Officer Proposal Edit Modal */}
      <ProposalEditModal
        isOpen={Boolean(resolvedEditingProposal)}
        proposal={resolvedEditingProposal}
        user={user}
        agencies={agencies}
        onClose={() => setEditingProposal(null)}
        onUpdated={() => {
          setEditingProposal(null);
          loadCoreData();
        }}
      />

      {/* 1-Click Quick Demo Login Modal */}
      <QuickLoginModal
        isOpen={isQuickLoginOpen}
        onClose={() => setIsQuickLoginOpen(false)}
        currentUser={user}
        onLoginSuccess={(u) => {
          setUser(u);
          // Smart redirect based on role
          if (u.role === 'ECNEC' || u.role === 'MOP') setActiveTab('approvals');
          else if (u.role === 'EXEC' || u.role?.startsWith('EXEC_')) setActiveTab('progress');
          else if (u.role === 'SYSADMIN') setActiveTab('admin');
          else if (activeTab === 'approvals' || activeTab === 'progress' || activeTab === 'admin') {
            setActiveTab('proposals');
          }
        }}
        onLogout={() => {
          setUser(null);
          setEditingProposal(null);
          if (activeTab === 'approvals' || activeTab === 'progress' || activeTab === 'admin') {
            setActiveTab('proposals');
          }
        }}
      />

      {/* Global Command Palette (Ctrl+K) */}
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        user={user}
        projects={projects}
        proposals={proposals}
        agencies={agencies}
        components={components}
        onSelectProject={(id) => {
          setSelectedProjectId(id);
          setActiveTab('map');
        }}
        onSelectProposal={(proposal) => setSelectedProposalId(proposal.proposal_id)}
        onSelectLocation={() => setActiveTab('map')}
        onSelectAgency={() => handleNavigateTab(canAccessProgressDesk(user) ? 'progress' : 'proposals')}
        onNavigateTab={handleNavigateTab}
        onOpenQuickLogin={() => setIsQuickLoginOpen(true)}
        onSyncRecalculate={handleSyncRecalculate}
      />

      {/* Judge Runtime Stress-Test Simulator Drawer (Section 4) */}
      <JudgeStressTestDrawer
        isOpen={isStressTestOpen}
        onClose={() => setIsStressTestOpen(false)}
        projects={projects}
        onRecalculated={loadCoreData}
      />

      {/* Floating Judge Stress-Test Launcher Pill */}
      <button
        onClick={() => setIsStressTestOpen(true)}
        className="hidden md:flex fixed bottom-6 right-6 z-40 px-3.5 py-2 rounded-full bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-xl items-center space-x-2 transition hover:scale-105 cursor-pointer no-print"
        title="Open Judge Stress-Test Simulator (Section 4)"
      >
        <Sliders className="w-4 h-4" />
        <span>{isBn ? 'জাজ সিমুলেটর' : 'Judge Simulator'}</span>
      </button>

      {/* Real-time DB Mutation Toast Notification */}
      {dbNotification && (
        <div className="fixed bottom-20 right-6 z-50 p-4 rounded-2xl bg-emerald-700 text-white shadow-2xl flex items-center space-x-3 text-xs font-bold border border-emerald-400/40 animate-in slide-in-from-bottom duration-300">
          <CheckCircle2 className="w-5 h-5 text-amber-300" />
          <span>{dbNotification}</span>
        </div>
      )}

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>
            <strong>{t('app.name')}</strong> • {t('app.tagline')} • {t('app.subtitle')}
          </span>
          <span className="font-mono text-[11px] text-slate-400">
            {isBn ? 'উৎস ডাটা: /data/*.csv (১৩৪ প্রকল্প, ৫৩৬ কম্পোনেন্ট)' : 'Source: /data/*.csv (134 Projects, 536 Components)'}
          </span>
        </div>
      </footer>
    </div>
  );
}

export function App() {
  return (
    <LanguageProvider>
      <AppContent />
    </LanguageProvider>
  );
}

export default App;
