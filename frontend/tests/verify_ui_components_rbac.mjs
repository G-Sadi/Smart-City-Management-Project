import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendRoot = path.resolve(__dirname, '..');

function createStorageMock() {
  const store = new Map();
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, val) {
      store.set(key, String(val));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null;
    },
    get length() {
      return store.size;
    },
  };
}

globalThis.localStorage = createStorageMock();

const vite = await createServer({
  root: frontendRoot,
  server: { middlewareMode: true, watch: null },
  ssr: {
    external: ['react', 'react-dom', 'react-dom/server', 'lucide-react', 'firebase', 'firebase/app', 'firebase/auth', 'firebase/firestore'],
  },
  appType: 'custom',
  logLevel: 'silent',
});

try {
  const { ThemeProvider } = await vite.ssrLoadModule('/src/context/ThemeContext.tsx');
  const { LanguageProvider } = await vite.ssrLoadModule('/src/context/LanguageContext.tsx');
  const { Navbar } = await vite.ssrLoadModule('/src/components/Navbar.tsx');
  const { ProposalCreator } = await vite.ssrLoadModule('/src/components/ProposalCreator.tsx');
  const { ApprovingPortal } = await vite.ssrLoadModule('/src/components/ApprovingPortal.tsx');
  const { ProposalDetailModal } = await vite.ssrLoadModule('/src/components/ProposalDetailModal.tsx');
  const { ProposalEditModal } = await vite.ssrLoadModule('/src/components/ProposalEditModal.tsx');
  const { ProposalRatingWidget } = await vite.ssrLoadModule('/src/components/ProposalRatingWidget.tsx');
  const { QuickLoginModal } = await vite.ssrLoadModule('/src/components/QuickLoginModal.tsx');
  const { GovOpsConsole } = await vite.ssrLoadModule('/src/components/GovOpsConsole.tsx');
  const { AdminAuditConsole } = await vite.ssrLoadModule('/src/components/AdminAuditConsole.tsx');

  const wrap = (node) =>
    renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(LanguageProvider, null, node)
      )
    );

  const guest = null;
  const citizenA = { user_id: 'citizen_a', username: 'citizen', role: 'APP', committee: 'Citizen Public Assessor' };
  const citizenB = { user_id: 'citizen_b', username: 'citizen_b', role: 'APP', committee: 'Citizen Public Assessor (Account B)' };
  const lgd = { user_id: 'lgd_officer', username: 'lgd_officer', role: 'EXEC_LGD', agency: 'LGD' };
  const admin = { user_id: 'admin', username: 'admin', role: 'SYSADMIN', agency: 'ADMIN' };

  const sampleAgencies = [
    { code: 'LGD', name: 'Local Government Division', type: 'EXEC', active_projects_count: 10, active_components_count: 20, total_budget_allocated: 200 },
  ];

  const baseProposal = {
    proposal_id: 'prop_ui_1',
    name: 'Uttara Smart Drainage Corridor',
    location: 'Uttara',
    latitude: 23.8759,
    longitude: 90.3795,
    exec: 'LGD',
    cost: 42.0,
    timespan: 2,
    goal: 'Eliminate monsoon waterlogging across Uttara residential sectors.',
    proposal_date: '2026-04-01',
    status: 'Pending',
    approving_authority: 'MOP',
    suggested_start_date: '2026-07-01',
    suggested_end_date: '2028-07-01',
    components: [],
    average_rating: null,
    rating_count: 0,
    user_rating: null,
  };

  // 1. Navbar RBAC rendering
  const navGuest = wrap(
    React.createElement(Navbar, {
      activeTab: 'proposals',
      setActiveTab: () => {},
      user: guest,
      onOpenQuickLogin: () => {},
      onOpenCommandPalette: () => {},
      onSyncRecalculate: () => {},
      isSyncing: false,
      syncSuccess: false,
    })
  );
  assert.ok(navGuest.includes('Municipal Proposals'));
  assert.ok(navGuest.includes('Guest'));
  assert.ok(!navGuest.includes('Approvals (ECNEC/MOP)'));
  assert.ok(!navGuest.includes('Agency Progress Desk'));
  assert.ok(!navGuest.includes('Admin &amp; Audit') && !navGuest.includes('Admin & Audit'));

  const navCitizenA = wrap(
    React.createElement(Navbar, {
      activeTab: 'proposals',
      setActiveTab: () => {},
      user: citizenA,
      onOpenQuickLogin: () => {},
      onOpenCommandPalette: () => {},
      onSyncRecalculate: () => {},
      isSyncing: false,
      syncSuccess: false,
    })
  );
  assert.ok(navCitizenA.includes('Citizen A'));
  assert.ok(navCitizenA.includes('Municipal Proposals'));
  assert.ok(!navCitizenA.includes('Approvals (ECNEC/MOP)'));
  assert.ok(!navCitizenA.includes('Admin &amp; Audit'));

  const navAdmin = wrap(
    React.createElement(Navbar, {
      activeTab: 'proposals',
      setActiveTab: () => {},
      user: admin,
      onOpenQuickLogin: () => {},
      onOpenCommandPalette: () => {},
      onSyncRecalculate: () => {},
      isSyncing: false,
      syncSuccess: false,
    })
  );
  assert.ok(navAdmin.includes('DPP &amp; RCPSP Lab'));
  assert.ok(navAdmin.includes('Approvals (ECNEC/MOP)'));
  assert.ok(navAdmin.includes('Agency Progress Desk'));
  assert.ok(navAdmin.includes('Admin &amp; Audit'));
  console.log('[PASS] Navbar RBAC tab & role badge rendering verified.');

  // 2. ProposalCreator Read-Only Citizen vs Officer/Admin rendering
  const creatorCitizen = wrap(
    React.createElement(ProposalCreator, {
      user: citizenA,
      proposals: [{ ...baseProposal, average_rating: 4.5, rating_count: 2, user_rating: 5 }],
      agencies: sampleAgencies,
      onProposalCreated: () => {},
      onProposalsChanged: () => {},
      onSelectProposal: () => {},
      onEditProposal: () => {},
      onOpenQuickLogin: () => {},
    })
  );
  assert.ok(creatorCitizen.includes('Municipal Infrastructure Proposals Portal'));
  assert.ok(creatorCitizen.includes('Uttara Smart Drainage Corridor'));
  assert.ok(creatorCitizen.includes('Rated 5★'));
  assert.ok(creatorCitizen.includes('View Proposal'));
  assert.ok(!creatorCitizen.includes('New DPP Proposal'));
  assert.ok(!creatorCitizen.includes('title="Edit proposal"'));
  assert.ok(!creatorCitizen.includes('title="Delete proposal"'));
  assert.ok(!creatorCitizen.includes('Change status for prop_ui_1'));
  assert.ok(!creatorCitizen.includes('Save DPP Proposal'));

  const creatorLgd = wrap(
    React.createElement(ProposalCreator, {
      user: lgd,
      proposals: [baseProposal],
      agencies: sampleAgencies,
      onProposalCreated: () => {},
      onProposalsChanged: () => {},
      onSelectProposal: () => {},
      onEditProposal: () => {},
    })
  );
  assert.ok(creatorLgd.includes('DPP Proposals Workspace'));
  assert.ok(creatorLgd.includes('New DPP Proposal'));
  assert.ok(creatorLgd.includes('title="Edit proposal"'));
  assert.ok(creatorLgd.includes('title="Delete proposal"'));
  assert.ok(creatorLgd.includes('Change status for prop_ui_1'));
  console.log('[PASS] ProposalCreator Citizen read-only vs LGD/Admin controls verified.');

  // 3. ApprovingPortal strict Citizen block
  const portalCitizen = wrap(
    React.createElement(ApprovingPortal, {
      user: citizenA,
      onActionComplete: () => {},
    })
  );
  assert.ok(portalCitizen.includes('Approving Authority Restricted Workspace'));
  assert.ok(!portalCitizen.includes('Approve &amp; Add to Active Portfolio'));
  console.log('[PASS] ApprovingPortal Citizen block verified.');

  // 4. ProposalDetailModal & ProposalEditModal guards + Rating Widget states
  const detailCitizenRated = wrap(
    React.createElement(ProposalDetailModal, {
      proposalId: baseProposal.proposal_id,
      initialProposal: { ...baseProposal, average_rating: 5.0, rating_count: 1, user_rating: 5 },
      user: citizenA,
      onClose: () => {},
      onEditProposal: () => {},
      onProposalMutated: () => {},
    })
  );
  assert.ok(detailCitizenRated.includes('Uttara Smart Drainage Corridor'));
  assert.ok(detailCitizenRated.includes('You have already rated this proposal'));
  assert.ok(detailCitizenRated.includes('5.0'));
  assert.ok(!detailCitizenRated.includes('Officer Controls'));

  const detailAdmin = wrap(
    React.createElement(ProposalDetailModal, {
      proposalId: baseProposal.proposal_id,
      initialProposal: baseProposal,
      user: admin,
      onClose: () => {},
      onEditProposal: () => {},
      onProposalMutated: () => {},
    })
  );
  assert.ok(detailAdmin.includes('Officer Controls'));
  assert.ok(detailAdmin.includes('Edit'));
  assert.ok(detailAdmin.includes('Delete'));

  const editModalCitizen = wrap(
    React.createElement(ProposalEditModal, {
      isOpen: true,
      proposal: baseProposal,
      user: citizenA,
      agencies: sampleAgencies,
      onClose: () => {},
      onUpdated: () => {},
    })
  );
  assert.equal(editModalCitizen, '');

  const editModalLgd = wrap(
    React.createElement(ProposalEditModal, {
      isOpen: true,
      proposal: baseProposal,
      user: lgd,
      agencies: sampleAgencies,
      onClose: () => {},
      onUpdated: () => {},
    })
  );
  assert.ok(editModalLgd.includes('Edit DPP Proposal Details'));

  // Rating Widget states across Guest -> Citizen A (locked) -> Citizen B (unrated)
  const widgetGuest = wrap(
    React.createElement(ProposalRatingWidget, {
      proposal: baseProposal,
      user: guest,
      onRated: () => {},
      onOpenQuickLogin: () => {},
    })
  );
  assert.ok(widgetGuest.includes('Sign in required to rate this proposal'));

  const widgetCitizenBUnrated = wrap(
    React.createElement(ProposalRatingWidget, {
      proposal: { ...baseProposal, average_rating: 5.0, rating_count: 1, user_rating: null },
      user: citizenB,
      onRated: () => {},
    })
  );
  assert.ok(widgetCitizenBUnrated.includes('Submit 5★ Rating'));
  assert.ok(!widgetCitizenBUnrated.includes('You have already rated this proposal'));

  const quickLoginHtml = wrap(
    React.createElement(QuickLoginModal, {
      isOpen: true,
      onClose: () => {},
      currentUser: citizenA,
      onLoginSuccess: () => {},
      onLogout: () => {},
    })
  );
  assert.ok(quickLoginHtml.includes('Citizen A (Public Portal)'));
  assert.ok(quickLoginHtml.includes('Citizen B (Public Portal)'));
  assert.ok(quickLoginHtml.includes('Firebase Live Auth'));
  assert.ok(quickLoginHtml.includes('Demo Quick Role Switcher'));
  assert.ok(quickLoginHtml.includes('Sign Out (Guest View)'));

  // 5. Verify DPP Compliance Gate + Print Button + Nav Supply Tab + GovOpsConsole RBAC + Admin Firebase Directory
  assert.ok(navCitizenA.includes('e-GP &amp; ADP Hub'));
  assert.ok(detailCitizenRated.includes('Pre-Approval Compliance'));
  assert.ok(detailCitizenRated.includes('Print DPP'));
  assert.ok(!detailCitizenRated.includes('Save Compliance Gate'));
  assert.ok(detailAdmin.includes('Save Compliance Gate'));

  const govOpsCitizen = wrap(
    React.createElement(GovOpsConsole, {
      user: citizenA,
      projects: [],
      agencies: sampleAgencies,
    })
  );
  assert.ok(govOpsCitizen.includes('Public Supply Transparency Portal'));
  assert.ok(!govOpsCitizen.includes('Register e-GP Tender Package'));

  const govOpsLgd = wrap(
    React.createElement(GovOpsConsole, {
      user: lgd,
      projects: [],
      agencies: sampleAgencies,
    })
  );
  assert.ok(govOpsLgd.includes('Register e-GP Tender Package'));

  const adminConsoleHtml = wrap(
    React.createElement(AdminAuditConsole, {
      user: admin,
      agencies: sampleAgencies,
      onRefreshNeeded: () => {},
    })
  );
  assert.ok(adminConsoleHtml.includes('Firebase Users &amp; Officer Clearance Directory'));

  console.log('[PASS] ProposalDetailModal, ProposalEditModal, ProposalRatingWidget, QuickLoginModal, GovOpsConsole & AdminAuditConsole UI RBAC verified.');
  console.log('ALL FRONTEND UI COMPONENT RBAC & RATING ASSERTIONS PASSED.');
} finally {
  await vite.close();
}
