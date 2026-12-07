import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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

// Install global localStorage before importing browserEngine
const localStorageMock = createStorageMock();
globalThis.localStorage = localStorageMock;

const vite = await createServer({
  root: frontendRoot,
  server: { middlewareMode: true, watch: null },
  appType: 'custom',
  logLevel: 'silent',
});

try {
  const rbac = await vite.ssrLoadModule('/src/utils/rbac.ts');
  const { browserEngine } = await vite.ssrLoadModule('/src/browserEngine.ts');

  const guest = { user_id: 'guest', username: 'guest', role: 'APP', committee: 'Guest Public User' };
  const citizenA = { user_id: 'citizen_a', username: 'citizen', role: 'APP', committee: 'Citizen Public Assessor' };
  const citizenB = { user_id: 'citizen_b', username: 'citizen_b', role: 'APP', committee: 'Citizen Public Assessor (Account B)' };
  const lgd = { user_id: 'lgd_officer', username: 'lgd_officer', role: 'EXEC_LGD', agency: 'LGD' };
  const admin = { user_id: 'admin', username: 'admin', role: 'SYSADMIN', agency: 'ADMIN' };
  const ecnec = { user_id: 'ecnec_officer', username: 'ecnec_officer', role: 'ECNEC' };
  const mop = { user_id: 'mop_officer', username: 'mop_officer', role: 'MOP' };

  const setActiveUser = (u) => {
    if (!u) {
      localStorageMock.removeItem('civicgrid_user');
      localStorageMock.removeItem('samurai_user');
    } else {
      localStorageMock.setItem('civicgrid_user', JSON.stringify(u));
    }
  };

  // 1. Verify RBAC policy matrix
  assert.equal(rbac.isCitizenRole(null), true);
  assert.equal(rbac.isCitizenRole(guest), true);
  assert.equal(rbac.isCitizenRole(citizenA), true);
  assert.equal(rbac.isCitizenRole(citizenB), true);
  assert.equal(rbac.canCreateProposal(citizenA), false);
  assert.equal(rbac.canEditProposal(citizenA), false);
  assert.equal(rbac.canDeleteProposal(citizenA), false);
  assert.equal(rbac.canManageProposalStatus(citizenA), false);
  assert.equal(rbac.canApproveOrRejectProposal(citizenA, 10), false);
  assert.equal(rbac.canAccessAdminConsole(citizenA), false);
  assert.equal(rbac.canAccessApprovalsPortal(citizenA), false);
  assert.equal(rbac.canAccessProgressDesk(citizenA), false);

  assert.equal(rbac.canRateProposal(null), false);
  assert.equal(rbac.canRateProposal(guest), false);
  assert.equal(rbac.canRateProposal(citizenA), true);
  assert.equal(rbac.canRateProposal(citizenB), true);

  assert.equal(rbac.canCreateProposal(admin), true);
  assert.equal(rbac.canEditProposal(admin), true);
  assert.equal(rbac.canDeleteProposal(admin), true);
  assert.equal(rbac.canCreateProposal(lgd), true);
  assert.equal(rbac.canEditProposal(lgd), true);
  assert.equal(rbac.canDeleteProposal(lgd), true);
  assert.equal(rbac.canAccessApprovalsPortal(ecnec), true);
  assert.equal(rbac.canApproveOrRejectProposal(ecnec, 120), true);
  assert.equal(rbac.canApproveOrRejectProposal(mop, 35), true);
  assert.equal(rbac.canApproveOrRejectProposal(mop, 120), false);

  console.log('[PASS] RBAC policy helpers verified.');

  // 2. Admin & LGD full proposal lifecycle (create -> edit -> status -> delete)
  setActiveUser(admin);
  const createdByAdmin = browserEngine.createProposal({
    name: 'Admin Flood Embankment Test',
    location: 'Uttara',
    exec: 'LGD',
    cost: 42.5,
    timespan: 2,
    latitude: 23.8759,
    longitude: 90.3795,
    goal: 'Test embankment proposal',
    component_count: 2,
  });
  assert.ok(createdByAdmin.proposal_id);
  assert.equal(createdByAdmin.approving_authority, 'MOP');

  const editedByAdmin = browserEngine.updateProposal(createdByAdmin.proposal_id, {
    name: 'Admin Flood Embankment Updated',
    cost: 68.0,
  });
  assert.equal(editedByAdmin.name, 'Admin Flood Embankment Updated');
  assert.equal(editedByAdmin.approving_authority, 'ECNEC');

  // Switch to LGD & create / edit / status update
  setActiveUser(lgd);
  const createdByLgd = browserEngine.createProposal({
    name: 'LGD Road Corridor Test',
    location: 'Mirpur',
    exec: 'LGD',
    cost: 30.0,
    timespan: 2,
    latitude: 23.8223,
    longitude: 90.3654,
    goal: 'Test LGD road corridor',
    component_count: 1,
  });
  const updatedByLgd = browserEngine.updateProposal(createdByLgd.proposal_id, {
    name: 'LGD Road Corridor Revised',
  });
  assert.equal(updatedByLgd.name, 'LGD Road Corridor Revised');
  const statusUpdatedByLgd = browserEngine.updateProposalStatus(
    createdByLgd.proposal_id,
    'Under Review',
    'Ready for MOP screening'
  );
  assert.equal(statusUpdatedByLgd.status, 'Under Review');

  console.log('[PASS] Admin and LGD proposal creation, editing, and status updates verified.');

  // 3. Citizen & Guest strict mutation blocks in browserEngine
  for (const blockedUser of [null, guest, citizenA]) {
    setActiveUser(blockedUser);
    const expectedPattern = blockedUser && blockedUser.username !== 'guest'
      ? /Forbidden|Access Denied/i
      : /Authentication required|Forbidden|Access Denied/i;

    assert.throws(() => browserEngine.createProposal({
      name: 'Unauthorized Citizen DPP',
      location: 'Gulshan',
      exec: 'LGD',
      cost: 15,
      timespan: 1,
      latitude: 23.79,
      longitude: 90.41,
      goal: 'Should fail',
    }), expectedPattern);

    assert.throws(() => browserEngine.updateProposal(createdByLgd.proposal_id, {
      name: 'Hacked Title',
    }), expectedPattern);

    assert.throws(() => browserEngine.updateProposalStatus(
      createdByLgd.proposal_id,
      'Approved',
      'Self approve'
    ), expectedPattern);

    assert.throws(() => browserEngine.deleteProposal(createdByLgd.proposal_id), expectedPattern);
    assert.throws(() => browserEngine.approveProposal(createdByLgd.proposal_id, 'No'), expectedPattern);
    assert.throws(() => browserEngine.rejectProposal(createdByLgd.proposal_id, 'No'), expectedPattern);
  }

  // Verify title remained intact
  assert.equal(browserEngine.getProposalDetail(createdByLgd.proposal_id).name, 'LGD Road Corridor Revised');
  console.log('[PASS] Guest & Citizen proposal write/delete/approve blocks verified.');

  // 4. Guest voting blocked (401 semantics)
  setActiveUser(guest);
  assert.throws(() => browserEngine.rateProposal(createdByLgd.proposal_id, 5, 'Guest try'), /Authentication required/i);

  // 5. Citizen A single rating -> persistence -> duplicate rejection
  setActiveUser(citizenA);
  const beforeA = browserEngine.getProposalDetail(createdByLgd.proposal_id);
  const baseCount = beforeA.rating_count ?? 0;
  assert.equal(beforeA.user_rating, null);

  const ratingResA = browserEngine.rateProposal(createdByLgd.proposal_id, 5, 'Strong corridor plan');
  assert.equal(ratingResA.user_rating, 5);
  assert.equal(ratingResA.rating_count, baseCount + 1);
  assert.equal(ratingResA.average_rating, 5.0);

  // Duplicate attempt by Citizen A must fail
  assert.throws(() => browserEngine.rateProposal(createdByLgd.proposal_id, 1, 'Duplicate'), /already rated/i);

  // Simulate reload check (re-reading from storage-backed browserEngine)
  const afterReloadA = browserEngine.getProposalDetail(createdByLgd.proposal_id);
  assert.equal(afterReloadA.user_rating, 5);
  assert.equal(afterReloadA.rating_count, baseCount + 1);
  assert.equal(afterReloadA.average_rating, 5.0);

  console.log('[PASS] Citizen A single rating, lock persistence, and duplicate rejection verified.');

  // 6. Switch to Citizen B -> sees unrated, submits 3 -> count=+2, avg=4.0
  setActiveUser(citizenB);
  const detailForB = browserEngine.getProposalDetail(createdByLgd.proposal_id);
  assert.equal(detailForB.user_rating, null);
  assert.equal(detailForB.rating_count, baseCount + 1);
  assert.equal(detailForB.average_rating, 5.0);

  const ratingResB = browserEngine.rateProposal(createdByLgd.proposal_id, 3, 'Fair utility');
  assert.equal(ratingResB.user_rating, 3);
  assert.equal(ratingResB.rating_count, baseCount + 2);
  assert.equal(ratingResB.average_rating, 4.0);

  // Duplicate attempt by Citizen B fails
  assert.throws(() => browserEngine.rateProposal(createdByLgd.proposal_id, 4), /already rated/i);

  // 7. Cross-role state consistency: Citizen A -> Admin -> LGD -> Delete cleanup
  setActiveUser(citizenA);
  const detailBackToA = browserEngine.getProposalDetail(createdByLgd.proposal_id);
  assert.equal(detailBackToA.user_rating, 5);
  assert.equal(detailBackToA.rating_count, baseCount + 2);
  assert.equal(detailBackToA.average_rating, 4.0);

  setActiveUser(admin);
  const deletedLgd = browserEngine.deleteProposal(createdByLgd.proposal_id);
  assert.equal(deletedLgd.proposal_id, createdByLgd.proposal_id);
  const deletedAdmin = browserEngine.deleteProposal(createdByAdmin.proposal_id);
  assert.equal(deletedAdmin.proposal_id, createdByAdmin.proposal_id);
  assert.throws(() => browserEngine.getProposalDetail(createdByLgd.proposal_id), /not found/i);

  console.log('[PASS] Citizen B multi-user rating average/count & Admin delete cleanup verified.');

  // 8. Verify Gov Supply (e-GP Tenders, ADP Releases, DPP Compliance & GRS Dispatch) in browserEngine
  setActiveUser(lgd);
  const compTestProp = browserEngine.createProposal({
    name: 'Supply Gate Test Corridor',
    location: 'Banani',
    exec: 'LGD',
    cost: 48,
    timespan: 2,
    latitude: 23.79,
    longitude: 90.40,
    goal: 'Test pre-approval compliance gate',
  });
  const compUpdated = browserEngine.updateProposalCompliance(compTestProp.proposal_id, {
    eia_clearance: 'Cleared',
    land_acquisition_status: 'Cleared',
    finance_concurrence: true,
    eirr_pct: 17.5,
    bcr_ratio: 1.55,
  });
  assert.equal(compUpdated.eia_clearance, 'Cleared');
  assert.equal(compUpdated.finance_concurrence, true);

  const sampleProjId = browserEngine.getProjects()[0]?.project_id;
  assert.ok(sampleProjId, 'Expected at least one seeded project in browserEngine');
  const sampleIssueId = browserEngine.getCivicIssues()[0]?.id;
  assert.ok(sampleIssueId, 'Expected at least one seeded civic issue in browserEngine');

  const tenderPkg = browserEngine.createTenderPackage({
    package_code: 'LGD/OTM/TEST-01',
    egp_tender_id: 'eGP-555111',
    project_id: sampleProjId,
    agency: 'LGD',
    title: 'Banani Storm Drain Civil Package',
    procurement_method: 'OTM',
    official_estimate_cr: 19.5,
  });
  const tenderUpdated = browserEngine.updateTenderPackage(tenderPkg.id, {
    stage: 'Work Order Active',
    milestone_pct: 32.5,
    ipc_billed_cr: 6.2,
    contractor_name: 'Delta Engineers',
  });
  assert.equal(tenderUpdated.stage, 'Work Order Active');
  assert.equal(tenderUpdated.milestone_pct, 32.5);

  setActiveUser(mop);
  const adpRel = browserEngine.createAdpRelease({
    fiscal_year: 'FY 2025-26',
    project_id: sampleProjId,
    agency: 'LGD',
    adp_allocation_cr: 30,
    fund_released_cr: 24,
    actual_disbursed_cr: 19,
    go_reference: 'GO-TEST-2026',
    tranche_label: 'Q3 Release',
  });
  assert.equal(adpRel.go_reference, 'GO-TEST-2026');

  // Citizen blocked from compliance, tender & ADP writes + GRS status updates
  setActiveUser(citizenA);
  assert.throws(() => browserEngine.updateProposalCompliance(compTestProp.proposal_id, { finance_concurrence: false }), /Forbidden/i);
  assert.throws(() => browserEngine.createTenderPackage({
    package_code: 'CIT/01',
    egp_tender_id: 'eGP-000',
    agency: 'LGD',
    title: 'Unauthorized',
    procurement_method: 'OTM',
    official_estimate_cr: 10,
  }), /Forbidden/i);
  assert.throws(() => browserEngine.createAdpRelease({
    fiscal_year: 'FY 2025-26',
    project_id: sampleProjId,
    agency: 'LGD',
    adp_allocation_cr: 10,
    fund_released_cr: 5,
    actual_disbursed_cr: 2,
    tranche_label: 'Q1',
  }), /Forbidden/i);
  assert.throws(() => browserEngine.updateCivicIssueStatus(sampleIssueId, { status: 'Closed' }), /Forbidden/i);

  // Citizen can escalate SLA; LGD/Admin can update status & clean up
  const escIssue = browserEngine.escalateCivicIssue(sampleIssueId);
  assert.equal(escIssue.escalated, true);

  setActiveUser(admin);
  const resolvedIssue = browserEngine.updateCivicIssueStatus(sampleIssueId, {
    status: 'Under Investigation',
    assigned_agency: 'LGD',
    resolution_notes: 'Barricade dispatched',
  });
  assert.equal(resolvedIssue.status, 'Under Investigation');
  browserEngine.deleteProposal(compTestProp.proposal_id);

  console.log('[PASS] Gov Supply (DPP compliance, e-GP tenders, FY ADP releases & GRS SLA/dispatch) RBAC verified.');
  console.log('ALL FRONTEND RBAC + BROWSER ENGINE TESTS PASSED.');
} finally {
  await vite.close();
}
